import { Controller, Get, Injectable, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { OrgAccessGuard, RequirePermission } from '../organizations/org-access.guard';
import { PrismaService } from '../prisma/prisma.service';

/** An article not touched for this many days is worth a second look. */
const STALE_DAYS = 90;
/** Older than this, it is urgent. */
const URGENT_DAYS = 365;
const MAX_ITEMS = 50;
const DAY = 86_400_000;

export interface StaleArticle {
  id: string;
  title: string;
  language: string;
  ageDays: number;
  urgency: 'medium' | 'high';
}

interface Row {
  id: string;
  title: string;
  language: string;
  updatedAt: Date;
}

/** Approved articles that have not been changed for a while, oldest first. */
export function staleArticles(rows: Row[], now: Date = new Date()): StaleArticle[] {
  return rows
    .map((r) => ({
      id: r.id,
      title: r.title,
      language: r.language,
      ageDays: Math.floor((now.getTime() - r.updatedAt.getTime()) / DAY),
    }))
    .filter((r) => r.ageDays >= STALE_DAYS)
    .sort((a, b) => b.ageDays - a.ageDays)
    .slice(0, MAX_ITEMS)
    .map((r) => ({
      ...r,
      urgency: r.ageDays >= URGENT_DAYS ? ('high' as const) : ('medium' as const),
    }));
}

@Injectable()
export class RefreshListService {
  constructor(private readonly prisma: PrismaService) {}

  async list(orgId: string, now: Date = new Date()): Promise<StaleArticle[]> {
    const rows = await this.prisma.contentPiece.findMany({
      where: {
        organizationId: orgId,
        kind: 'ARTICLE',
        approvalStatus: 'APPROVED',
        updatedAt: { lte: new Date(now.getTime() - STALE_DAYS * DAY) },
      },
      orderBy: { updatedAt: 'asc' },
      take: MAX_ITEMS,
      select: { id: true, title: true, language: true, updatedAt: true },
    });
    return staleArticles(rows, now);
  }
}

@Controller('organizations/:orgId/refresh-list')
@UseGuards(AuthGuard, OrgAccessGuard)
export class RefreshListController {
  constructor(private readonly refresh: RefreshListService) {}

  /** Articles that may need updating. Reads only; changes nothing. */
  @Get()
  @RequirePermission('content:read')
  list(@Param('orgId') orgId: string) {
    return this.refresh.list(orgId);
  }
}
