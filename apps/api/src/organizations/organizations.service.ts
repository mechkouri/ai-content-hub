import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { STORAGE, StorageProvider } from '../storage/storage';
import { ACCOUNT_REMOVER, AccountRemover } from './account-remover';

export function slugify(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base || 'org'}-${randomBytes(3).toString('hex')}`;
}

/** What each organization holds, so people can tell them apart before deleting one. */
const COUNTED = { memberships: true, contentPieces: true, sources: true, mediaAssets: true };

@Injectable()
export class OrganizationsService {
  private readonly logger = new Logger('Organizations');

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE) private readonly storage: StorageProvider,
    @Inject(ACCOUNT_REMOVER) private readonly accounts: AccountRemover,
  ) {}

  create(userId: string, name: string, defaultLanguage?: string) {
    return this.prisma.organization.create({
      data: {
        name,
        slug: slugify(name),
        ...(defaultLanguage ? { defaultLanguage } : {}),
        memberships: { create: { userId, role: Role.OWNER } },
      },
    });
  }

  listForUser(userId: string) {
    return this.prisma.membership.findMany({
      where: { userId },
      // The size tells the app whether leaving is possible at all.
      include: { organization: { include: { _count: { select: COUNTED } } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async get(orgId: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new NotFoundException('Organization not found');
    return org;
  }

  update(orgId: string, data: { name?: string; defaultLanguage?: string }) {
    return this.prisma.organization.update({ where: { id: orgId }, data });
  }

  async profile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { name: true },
    });
    return { name: user?.name ?? null };
  }

  rename(userId: string, name: string) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { name },
      select: { name: true },
    });
  }

  /** A readable copy of the organization's work. Saved logins and keys are never included. */
  async export(orgId: string) {
    const where = { organizationId: orgId };
    const organization = await this.get(orgId);
    const [members, brandKits, sources, content, campaigns, channels, designs, automations, files] =
      await Promise.all([
        this.prisma.membership.findMany({
          where,
          select: { role: true, user: { select: { email: true, name: true } } },
        }),
        this.prisma.brandKit.findMany({ where }),
        this.prisma.source.findMany({ where, include: { facts: true } }),
        this.prisma.contentPiece.findMany({ where }),
        this.prisma.campaign.findMany({ where }),
        this.prisma.channel.findMany({
          where,
          select: { id: true, provider: true, name: true, status: true, createdAt: true },
        }),
        this.prisma.designTemplate.findMany({ where }),
        this.prisma.automationRule.findMany({ where }),
        this.prisma.mediaAsset.findMany({
          where,
          select: { id: true, filename: true, mimeType: true, sizeBytes: true, createdAt: true },
        }),
      ]);
    return {
      exportedAt: new Date().toISOString(),
      organization,
      members,
      brandKits,
      sources,
      content,
      campaigns,
      channels,
      designs,
      automations,
      files,
    };
  }

  /** Permanent. The database removes everything the workspace owns; its files are removed after. */
  async remove(orgId: string, confirmName: string) {
    const org = await this.get(orgId);
    if (confirmName.trim() !== org.name.trim()) {
      throw new BadRequestException('Type the workspace name exactly to delete it');
    }
    const [media, sources] = await Promise.all([
      this.prisma.mediaAsset.findMany({
        where: { organizationId: orgId },
        select: { storageKey: true },
      }),
      this.prisma.source.findMany({
        where: { organizationId: orgId, storageKey: { not: null } },
        select: { storageKey: true },
      }),
    ]);
    await this.prisma.organization.delete({ where: { id: orgId } });
    for (const { storageKey } of [...media, ...sources]) {
      try {
        await this.storage.delete(storageKey!);
      } catch (e) {
        this.logger.warn(`Could not remove a file of a deleted workspace: ${String(e)}`);
      }
    }
    return { deleted: true };
  }

  /**
   * Permanent. Workspaces where the person is alone are deleted with everything in them; in the others they just leave.
   * It stops, changing nothing, when they are the only owner of a workspace that has other people.
   */
  async removeAccount(userId: string, confirmEmail: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Account not found');
    if (confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
      throw new BadRequestException('Type your email address exactly to delete your account');
    }
    if (!this.accounts.available()) {
      throw new ServiceUnavailableException({
        code: 'ACCOUNT_DELETE_UNAVAILABLE',
        message: 'Deleting an account is not available on this server yet.',
      });
    }
    const mine = await this.prisma.membership.findMany({
      where: { userId },
      select: {
        organizationId: true,
        role: true,
        organization: { select: { id: true, name: true } },
      },
    });
    const alone: { id: string; name: string }[] = [];
    const blocked: string[] = [];
    for (const m of mine) {
      const others = await this.prisma.membership.count({
        where: { organizationId: m.organizationId, userId: { not: userId } },
      });
      if (others === 0) {
        alone.push(m.organization);
        continue;
      }
      if (m.role !== Role.OWNER) continue;
      const otherOwners = await this.prisma.membership.count({
        where: { organizationId: m.organizationId, userId: { not: userId }, role: Role.OWNER },
      });
      if (otherOwners === 0) blocked.push(m.organization.name);
    }
    if (blocked.length) {
      throw new ConflictException({
        code: 'ACCOUNT_OWNS_SHARED',
        message:
          'You are the only owner of a workspace that has other people. Make someone else an owner, or delete that workspace, first.',
        organizations: blocked,
      });
    }
    for (const org of alone) await this.remove(org.id, org.name);
    await this.prisma.user.delete({ where: { id: userId } }); // their memberships go with them
    await this.accounts.remove(userId);
    return { deleted: true };
  }
}
