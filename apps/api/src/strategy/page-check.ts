/** What one page needs in order to answer one search better. Reads the page only: no AI. */
import * as cheerio from 'cheerio';
import { words } from './find-page';

export type PageCheckId = 'title' | 'h1' | 'intro' | 'subheading' | 'description' | 'length';

/** Below this a page rarely says enough to rank for a search people compete for. */
const ENOUGH_WORDS = 600;
const INTRO_WORDS = 100;

export function checkPage(html: string, query: string) {
  const $ = cheerio.load(html);
  const title = $('title').first().text();
  const description = $('meta[name="description"]').attr('content') ?? '';
  $('script, style, noscript, template, nav, footer, header, aside').remove();
  $('p, h1, h2, h3, li, div, br, td').append(' ');
  const text = $('body').text().split(/\s+/).filter(Boolean);
  const wanted = words(query);
  const answers = (s: string) => {
    const have = new Set(words(s));
    return wanted.every((w) => have.has(w));
  };
  const checks: { id: PageCheckId; ok: boolean }[] = [
    { id: 'title', ok: answers(title) },
    { id: 'h1', ok: answers($('h1').first().text()) },
    { id: 'intro', ok: answers(text.slice(0, INTRO_WORDS).join(' ')) },
    {
      id: 'subheading',
      ok: $('h2, h3')
        .toArray()
        .some((el) => answers($(el).text())),
    },
    { id: 'description', ok: answers(description) },
    { id: 'length', ok: text.length >= ENOUGH_WORDS },
  ];
  return { checks, words: text.length };
}
