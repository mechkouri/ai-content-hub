/** Your page beside the page that is above you, for one search. Reads the two pages only: no AI. */
import * as cheerio from 'cheerio';
import { words } from './find-page';
import { checkPage } from './page-check';
import { auditPage } from './site-audit';

const MAX_TOPICS = 10;
/** Headings every website has, which are not topics. */
const NOT_A_TOPIC =
  /^(contact|contactez|menu|accueil|home|newsletter|follow us|suivez|related|articles? (similaires|recents)|recent posts|commentaires?|comments?|leave a|laisser un|اتصل|تواصل)/i;

function describe(html: string, query: string) {
  const { checks, words: count } = checkPage(html, query);
  const audit = auditPage(html, 'https://page.invalid/').checks;
  const ok = (id: string) => checks.find((c) => c.id === id)!.ok;
  return {
    words: count,
    title: ok('title'),
    h1: ok('h1'),
    subheading: ok('subheading'),
    questions: audit.find((c) => c.id === 'questions')!.ok,
    schema: audit.find((c) => c.id === 'schema')!.ok,
  };
}

/** Subheadings of the other page whose words are mostly absent from yours. */
function missingTopics(mine: string | null, theirs: string): string[] {
  const text = (html: string) => {
    const $ = cheerio.load(html);
    $('script, style, noscript, template').remove();
    $('p, h1, h2, h3, li, div, br, td').append(' ');
    return $('body').text();
  };
  const have = new Set(words(mine ? text(mine) : ''));
  const $ = cheerio.load(theirs);
  $('nav, footer, header, aside').remove();
  const headings = $('h2, h3')
    .toArray()
    .map((el) => $(el).text().replace(/\s+/g, ' ').trim())
    .filter((h) => h.length >= 4 && h.length <= 120 && !NOT_A_TOPIC.test(h));
  return [...new Set(headings)]
    .filter((h) => {
      const wanted = words(h);
      return wanted.length > 0 && wanted.filter((w) => have.has(w)).length / wanted.length < 0.6;
    })
    .slice(0, MAX_TOPICS);
}

export function comparePages(mine: string | null, theirs: string, query: string) {
  return {
    mine: mine ? describe(mine, query) : null,
    theirs: describe(theirs, query),
    topics: missingTopics(mine, theirs),
  };
}
