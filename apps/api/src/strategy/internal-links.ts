import * as cheerio from 'cheerio';
import { words } from './find-page';

/** The same page, however its address is written. */
export const pageKey = (url: string) => {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/$/, '')}${u.search}`;
  } catch {
    return '';
  }
};

/**
 * Whether a page's own text already links to the target, and if not, the sentence where a link would fit.
 * Menus and footers do not count: search engines learn most from links inside the text.
 */
export function linkChance(html: string, pageUrl: string, target: string, query: string) {
  const $ = cheerio.load(html);
  $('script, style, noscript, template, nav, footer, header, aside').remove();
  const wanted = pageKey(target);
  const linked = $('a[href]')
    .toArray()
    .some((a) => {
      try {
        return pageKey(new URL($(a).attr('href')!, pageUrl).href) === wanted;
      } catch {
        return false;
      }
    });
  const asked = words(query);
  let sentence: string | null = null;
  for (const block of $('p, li').toArray()) {
    const text = $(block).text().replace(/\s+/g, ' ').trim();
    sentence =
      text.split(/(?<=[.!?؟])\s+/).find((s) => {
        const have = new Set(words(s));
        return asked.length > 0 && asked.filter((w) => have.has(w)).length / asked.length >= 2 / 3;
      }) ?? null;
    if (sentence) break;
  }
  return { linked, sentence: sentence && sentence.slice(0, 300) };
}
