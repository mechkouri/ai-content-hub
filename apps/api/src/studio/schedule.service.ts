import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ApprovalStatus, Prisma } from '@prisma/client';
import { PublishingService } from '../channels/publishing.service';
import { PrismaService } from '../prisma/prisma.service';
import { postedAt } from './posted';

const MAX_AHEAD_MS = 366 * 24 * 60 * 60 * 1000;

/**
 * Content calendar: only approved content can be planned for a date. This stores the plan;
 * nothing is published yet. Editing the content later voids its approval and clears the date.
 */
@Injectable()
export class ScheduleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly publishing: PublishingService,
  ) {}

  private async find(orgId: string, id: string) {
    const piece = await this.prisma.contentPiece.findFirst({
      where: { id, organizationId: orgId },
    });
    if (!piece) throw new NotFoundException('Content not found');
    return piece;
  }

  async schedule(orgId: string, id: string, actorId: string, when: Date, now = new Date()) {
    const piece = await this.find(orgId, id);
    if (piece.approvalStatus !== ApprovalStatus.APPROVED) {
      throw new ConflictException('Only approved content can be scheduled');
    }
    if (postedAt(piece.options)) {
      throw new ConflictException('This content is marked as posted. Undo that first.');
    }
    if (when.getTime() <= now.getTime()) {
      throw new BadRequestException('Choose a date and time in the future');
    }
    if (when.getTime() - now.getTime() > MAX_AHEAD_MS) {
      throw new BadRequestException('Schedule at most one year ahead');
    }
    const updated = await this.prisma.contentPiece.update({
      where: { id: piece.id },
      data: { scheduledFor: when, scheduledById: actorId },
    });
    // Posts queued "at the scheduled time" move with the date.
    await this.publishing.rescheduleForContent(piece.id, when);
    // Channels with automatic publishing take it from here.
    const auto = await this.publishing.queueAuto(orgId, actorId, piece.id, now);
    return { ...updated, auto };
  }

  /**
   * Remembers that a person posted this text themselves. Anything still waiting to go out on the planned date is
   * cancelled, so it cannot be published a second time.
   */
  async markPosted(orgId: string, id: string, posted: boolean, now = new Date()) {
    const piece = await this.find(orgId, id);
    if (posted && piece.approvalStatus !== ApprovalStatus.APPROVED) {
      throw new ConflictException('Only approved content can be marked as posted');
    }
    const options = { ...((piece.options ?? {}) as Prisma.JsonObject) };
    if (posted) options.postedAt = now.toISOString();
    else delete options.postedAt;
    const updated = await this.prisma.contentPiece.update({
      where: { id: piece.id },
      data: { options },
    });
    if (posted) await this.publishing.cancelScheduledForContent(piece.id);
    return updated;
  }

  async unschedule(orgId: string, id: string) {
    const piece = await this.find(orgId, id);
    if (!piece.scheduledFor) throw new ConflictException('This content is not scheduled');
    const updated = await this.prisma.contentPiece.update({
      where: { id: piece.id },
      data: { scheduledFor: null, scheduledById: null },
    });
    await this.publishing.cancelScheduledForContent(piece.id);
    return updated;
  }
}
