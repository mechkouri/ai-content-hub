import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';

const KEYS = [
  'searches.google',
  'searches.bing',
  'searches.google.changed',
  'searches.bing.changed',
  'siteReport',
  'seoPlan',
  'written',
] as const;

export const savedInput = z.object({ key: z.enum(KEYS), value: z.string().max(900_000) });

@Injectable()
export class SavedService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string) {
    const rows = await this.prisma.seoSaved.findMany({ where: { organizationId } });
    return Object.fromEntries(
      rows.map((r) => [r.key, { value: r.value, at: r.updatedAt.toISOString() }]),
    );
  }

  async put(organizationId: string, key: string, value: string) {
    const row = await this.prisma.seoSaved.upsert({
      where: { organizationId_key: { organizationId, key } },
      create: { organizationId, key, value },
      update: { value },
    });
    return { at: row.updatedAt.toISOString() };
  }
}
