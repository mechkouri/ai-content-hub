import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { SecretsService } from '../channels/secrets.service';
import { PrismaService } from '../prisma/prisma.service';
import { Connection, CustomAiClient, Protocol } from './custom-client';

/** The parts of the workflow that can each use their own model. */
export const AI_STEPS = ['read', 'write', 'translate', 'image'] as const;
export type AiStep = (typeof AI_STEPS)[number];

export interface StepChoice {
  providerId: string;
  model: string;
}
export type StepChoices = Partial<Record<AiStep, StepChoice>>;

const MAX_PROVIDERS = 10;

@Injectable()
export class AiProvidersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly secrets: SecretsService,
    private readonly client: CustomAiClient,
  ) {}

  /** What the screen may see: never the key. */
  private view(p: { id: string; name: string; protocol: string; baseUrl: string }) {
    return { id: p.id, name: p.name, protocol: p.protocol as Protocol, baseUrl: p.baseUrl };
  }

  async list(orgId: string) {
    const rows = await this.prisma.aiProvider.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((p) => this.view(p));
  }

  async create(
    orgId: string,
    dto: { name: string; protocol: Protocol; baseUrl: string; apiKey: string },
  ) {
    if (!this.secrets.configured)
      throw new BadRequestException('The server cannot store keys yet (missing ENCRYPTION_KEY).');
    await this.client.checkAddress(dto.baseUrl);
    if ((await this.prisma.aiProvider.count({ where: { organizationId: orgId } })) >= MAX_PROVIDERS)
      throw new BadRequestException('You can add at most 10 AI platforms.');
    const row = await this.prisma.aiProvider.create({
      data: {
        organizationId: orgId,
        name: dto.name,
        protocol: dto.protocol,
        baseUrl: dto.baseUrl,
        secret: this.secrets.encrypt({ apiKey: dto.apiKey }),
      },
    });
    return this.view(row);
  }

  private async find(orgId: string, id: string) {
    const row = await this.prisma.aiProvider.findFirst({ where: { id, organizationId: orgId } });
    if (!row) throw new NotFoundException('AI platform not found');
    return row;
  }

  async connection(orgId: string, id: string): Promise<{ name: string; connection: Connection }> {
    const row = await this.find(orgId, id);
    return {
      name: row.name,
      connection: {
        protocol: row.protocol as Protocol,
        baseUrl: row.baseUrl,
        apiKey: this.secrets.decrypt(row.secret).apiKey,
      },
    };
  }

  async steps(orgId: string): Promise<StepChoices> {
    const settings = await this.prisma.aiSetting.findUnique({ where: { organizationId: orgId } });
    return (settings?.stepModels as StepChoices | null) ?? {};
  }

  private async saveSteps(orgId: string, steps: StepChoices) {
    const stepModels = steps as unknown as Prisma.InputJsonValue;
    await this.prisma.aiSetting.upsert({
      where: { organizationId: orgId },
      update: { stepModels },
      create: { organizationId: orgId, stepModels },
    });
    return steps;
  }

  /** A step set to null goes back to the free models; a step left out is not changed. */
  async setSteps(orgId: string, changes: Partial<Record<AiStep, StepChoice | null>>) {
    const next = await this.steps(orgId);
    for (const step of AI_STEPS) {
      const choice = changes[step];
      if (choice === undefined) continue;
      if (choice === null) {
        delete next[step];
        continue;
      }
      const provider = await this.find(orgId, choice.providerId);
      if (step === 'image' && provider.protocol !== 'openai')
        throw new BadRequestException('Pictures need an OpenAI-compatible platform.');
      next[step] = { providerId: choice.providerId, model: choice.model };
    }
    return this.saveSteps(orgId, next);
  }

  async remove(orgId: string, id: string) {
    await this.find(orgId, id);
    const steps = await this.steps(orgId);
    for (const step of AI_STEPS) if (steps[step]?.providerId === id) delete steps[step];
    await this.saveSteps(orgId, steps);
    await this.prisma.aiProvider.delete({ where: { id } });
  }

  /** The platform and model chosen for a step, or null to use the free models. */
  async choice(orgId: string, step: AiStep) {
    const chosen = (await this.steps(orgId))[step];
    if (!chosen) return null;
    return { ...(await this.connection(orgId, chosen.providerId)), model: chosen.model };
  }
}
