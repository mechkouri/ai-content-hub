import {
  ConflictException,
  Injectable,
  NotFoundException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { MediaService } from '../brand/media.service';
import { PrismaService } from '../prisma/prisma.service';
import { ApprovalsService } from './approvals.service';

const TOKEN = /^[A-Za-z0-9_-]{32}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A link that lets anyone holding it read one finished article, until it is switched off. The token is random
 * (192 bits), so it cannot be guessed. A reader gets the article text and its pictures, nothing else.
 */
@Injectable()
export class ShareService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
    @Optional() private readonly approvals?: ApprovalsService,
  ) {}

  private async own(orgId: string, id: string) {
    const piece = await this.prisma.contentPiece.findFirst({
      where: { id, organizationId: orgId },
    });
    if (!piece) throw new NotFoundException('Content not found');
    if (piece.kind !== 'ARTICLE')
      throw new BadRequestException('Only articles can be shared with a link.');
    return piece;
  }

  async enable(orgId: string, id: string): Promise<{ shareToken: string }> {
    const piece = await this.own(orgId, id);
    if (piece.shareToken) return { shareToken: piece.shareToken };
    const shareToken = randomBytes(24).toString('base64url');
    await this.prisma.contentPiece.update({ where: { id: piece.id }, data: { shareToken } });
    return { shareToken };
  }

  async disable(orgId: string, id: string) {
    const piece = await this.own(orgId, id);
    await this.prisma.contentPiece.update({ where: { id: piece.id }, data: { shareToken: null } });
    return { shareToken: null };
  }

  private async shared(token: string) {
    const piece = TOKEN.test(token)
      ? await this.prisma.contentPiece.findUnique({ where: { shareToken: token } })
      : null;
    if (!piece || piece.kind !== 'ARTICLE')
      throw new NotFoundException('This link no longer works.');
    return piece;
  }

  async read(token: string) {
    const piece = await this.shared(token);
    const a = piece.content as Record<string, unknown>;
    return {
      language: piece.language,
      content: {
        h1: a.h1,
        excerpt: a.excerpt,
        introduction: a.introduction,
        sections: a.sections,
        conclusion: a.conclusion,
        faq: a.faq,
      },
    };
  }

  /** Only a picture written in the shared article, never another one of the library. */
  async picture(token: string, assetId: string) {
    const piece = await this.shared(token);
    if (!UUID.test(assetId) || !JSON.stringify(piece.content).includes(`](media:${assetId}`))
      throw new NotFoundException('This link no longer works.');
    return this.media.content(piece.organizationId, assetId);
  }

  /** Whether the article is waiting for the client's answer: only after the team sent it for review. */
  async review(token: string) {
    const piece = await this.shared(token);
    return { status: piece.approvalStatus, canDecide: piece.approvalStatus === 'IN_REVIEW' };
  }

  /**
   * The client's answer. It is recorded as the person who sent the article for review (the client has no account),
   * with the client's name in the comment, and only while the article is in review: the team chose to ask.
   */
  async decide(
    token: string,
    input: { decision: 'approve' | 'changes'; name: string; comment?: string },
  ) {
    const piece = await this.shared(token);
    if (!this.approvals) throw new ConflictException('Answers are not available right now.');
    if (piece.approvalStatus !== 'IN_REVIEW' || !piece.submittedById) {
      throw new ConflictException('This article is not waiting for an answer.');
    }
    const comment = input.comment?.trim();
    const note = `Client "${input.name.trim()}"${comment ? `: ${comment}` : ''}`;
    if (input.decision === 'approve') {
      await this.approvals.approve(piece.organizationId, piece.id, piece.submittedById, note);
    } else {
      await this.approvals.requestChanges(
        piece.organizationId,
        piece.id,
        piece.submittedById,
        note,
      );
    }
    return { ok: true };
  }
}
