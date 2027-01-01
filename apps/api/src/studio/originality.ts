import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** Word runs this long that appear in two texts count as shared wording. */
const RUN = 7;
/** Below this share of an article's wording, a shared text is not worth mentioning. */
const MIN_SHARE = 0.1;
const SIMILAR = 0.2;
const COPIED = 0.5;
const MAX_MATCHES = 5;

/** Keys whose text is not part of what a reader reads. */
const SKIPPED = new Set([
  'slug',
  'seoTitle',
  'metaDescription',
  'url',
  'imageAlt',
  'altText',
  'hashtags',
  'schemaType',
  'keyword',
  'externalLinks',
]);

/** Lowercase words without accents or punctuation (letters of any alphabet are kept). */
export function wordsOf(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** All the readable text of an article or post, in order. */
export function articleText(content: unknown): string {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) if (!SKIPPED.has(k)) walk(x);
  };
  walk(content);
  return out.join('\n');
}

function shingles(words: string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (let i = 0; i + RUN <= words.length; i++) {
    const key = words.slice(i, i + RUN).join(' ');
    if (!out.has(key)) out.set(key, i);
  }
  return out;
}

export interface Candidate {
  id: string;
  title: string;
  text: string;
}
export interface Match {
  id: string;
  title: string;
  /** Share of this text's wording (0–1) that also appears in the other text. */
  share: number;
  /** One shared run of words, as an example. */
  sample: string;
}
export type Verdict = 'original' | 'similar' | 'copied';
export interface Originality {
  words: number;
  verdict: Verdict;
  matches: Match[];
  /** Share of the wording taken from the source text (0–1); 0 when none was given. */
  sourceShare: number;
}

function shareIn(mine: Map<string, number>, words: string[]) {
  if (!mine.size) return { share: 0, sample: '' };
  const theirs = shingles(words);
  let shared = 0;
  let first = -1;
  for (const [key, at] of mine) {
    if (!theirs.has(key)) continue;
    shared++;
    if (first < 0 || at < first) first = at;
  }
  return { share: shared / mine.size, first };
}

/** How much of `text` is also found in other texts (other articles, and optionally its source). No AI involved. */
export function compareText(text: string, others: Candidate[], source?: string): Originality {
  const words = wordsOf(text);
  const mine = shingles(words);
  const matches: Match[] = [];
  for (const o of others) {
    const { share, first } = shareIn(mine, wordsOf(o.text)) as { share: number; first?: number };
    if (share < MIN_SHARE) continue;
    const at = first ?? 0;
    matches.push({
      id: o.id,
      title: o.title,
      share: Math.round(share * 100) / 100,
      sample: words.slice(at, at + RUN + 3).join(' '),
    });
  }
  matches.sort((a, b) => b.share - a.share);
  const top = matches[0]?.share ?? 0;
  const sourceShare = source ? shareIn(mine, wordsOf(source)).share : 0;
  return {
    words: words.length,
    verdict: top >= COPIED ? 'copied' : top >= SIMILAR ? 'similar' : 'original',
    matches: matches.slice(0, MAX_MATCHES),
    sourceShare: Math.round(sourceShare * 100) / 100,
  };
}

/** The most recent other pieces of the same kind and language that are compared. */
const MAX_OTHERS = 200;

@Injectable()
export class OriginalityService {
  constructor(private readonly prisma: PrismaService) {}

  /** Compares a piece (or its unsaved draft) with the organization's other pieces and its source text. */
  async check(orgId: string, id: string, draft?: unknown): Promise<Originality> {
    const piece = await this.prisma.contentPiece.findFirst({
      where: { id, organizationId: orgId },
      select: {
        kind: true,
        language: true,
        content: true,
        source: { select: { originalText: true } },
      },
    });
    if (!piece) throw new NotFoundException('Content not found');
    const others = await this.prisma.contentPiece.findMany({
      where: { organizationId: orgId, kind: piece.kind, language: piece.language, id: { not: id } },
      orderBy: { updatedAt: 'desc' },
      take: MAX_OTHERS,
      select: { id: true, title: true, content: true },
    });
    return compareText(
      articleText(draft ?? piece.content),
      others.map((o) => ({ id: o.id, title: o.title, text: articleText(o.content) })),
      piece.source.originalText,
    );
  }
}
