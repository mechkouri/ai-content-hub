import { linkMention } from './article-sources';

/**
 * Internal links. The addresses come from the organization's own sitemap, so every one exists; the writer only chooses
 * which words of the article should lead to which page.
 */
export interface InternalLink {
  url: string;
  anchorText: string;
}

export type TextFetch = (url: string) => Promise<string | null>;

const MAX_PAGES = 60;
const MAX_CHILD_SITEMAPS = 4;
export const MAX_INTERNAL = 5;
const MAX_PER_SECTION = 2;

const NOT_A_PAGE = /\.(jpe?g|png|gif|webp|svg|pdf|xml|zip|mp4)$/i;
const ARCHIVE = /\/(category|tag|author|page|feed|wp-content|cart|checkout|my-account)(\/|$)/i;

const locs = (xml: string) =>
  [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi)].map((m) =>
    m[1].replace(/&amp;/g, '&'),
  );

const sameSite = (url: string, host: string) => {
  try {
    const u = new URL(url);
    return u.host.replace(/^www\./, '') === host && /^https?:$/.test(u.protocol);
  } catch {
    return false;
  }
};

/** The pages listed in a website's sitemap. Empty when there is no website or it cannot be read. */
export async function sitePages(
  websiteUrl: string | null | undefined,
  fetchText: TextFetch,
): Promise<string[]> {
  let origin: string;
  let host: string;
  try {
    const u = new URL(websiteUrl ?? '');
    origin = u.origin;
    host = u.host.replace(/^www\./, '');
  } catch {
    return [];
  }
  try {
    let xml = await fetchText(`${origin}/sitemap.xml`);
    if (!xml?.includes('<loc>')) xml = await fetchText(`${origin}/sitemap_index.xml`);
    if (!xml) return [];
    let found: string[];
    if (/<sitemapindex/i.test(xml)) {
      // Fixed pages are better link targets than posts, so their list is read first.
      const rank = (u: string) => (/page/i.test(u) ? 0 : /post/i.test(u) ? 1 : 2);
      const children = locs(xml)
        .filter((u) => sameSite(u, host))
        .sort((a, b) => rank(a) - rank(b))
        .slice(0, MAX_CHILD_SITEMAPS);
      found = [];
      for (const child of children) found.push(...locs((await fetchText(child)) ?? ''));
    } else {
      found = locs(xml);
    }
    return [...new Set(found)]
      .filter((u) => {
        if (!sameSite(u, host)) return false;
        const { pathname } = new URL(u);
        return pathname !== '/' && !NOT_A_PAGE.test(pathname) && !ARCHIVE.test(pathname);
      })
      .filter((u) => !/[\s()<>"']/.test(u) && u.length <= 300)
      .slice(0, MAX_PAGES);
  } catch {
    return [];
  }
}

const bare = (u: string) => u.replace(/\/+$/, '').toLowerCase();

/** The writer's choices whose address really is one of the site's pages. */
export function parseInternalLinks(raw: unknown, pages: string[]): InternalLink[] {
  if (!Array.isArray(raw)) return [];
  const real = new Map(pages.map((p) => [bare(p), p]));
  const out: InternalLink[] = [];
  for (const item of raw) {
    const { url, anchorText } = (item ?? {}) as Record<string, unknown>;
    if (typeof url !== 'string' || typeof anchorText !== 'string') continue;
    const address = real.get(bare(url.trim()));
    const words = anchorText.trim();
    if (!address || words.length < 3 || words.length > 80) continue;
    if (out.some((o) => o.url === address)) continue;
    out.push({ url: address, anchorText: words });
    if (out.length === MAX_INTERNAL) break;
  }
  return out;
}

/**
 * Links words that are already in the section texts (never adding any), at most two per section. Answer boxes are left
 * as plain text. The original article is not changed.
 */
export function insertInternalLinks<T extends { sections: { heading: string; body: string }[] }>(
  article: T,
  links: InternalLink[],
): T {
  const out = { ...article, sections: article.sections.map((s) => ({ ...s })) };
  const used = out.sections.map(() => 0);
  for (const link of links) {
    for (let i = 0; i < out.sections.length; i++) {
      if (used[i] >= MAX_PER_SECTION) continue;
      const linked = linkMention(out.sections[i].body, link.anchorText, link.url);
      if (linked === null) continue;
      out.sections[i].body = linked;
      used[i] += 1;
      break;
    }
  }
  return out;
}
