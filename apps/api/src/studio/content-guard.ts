import { imageBlocksIn, removeImages, stripInline } from '../common/inline';
import { articleTarget, ArticleContent, articleWordCount, slugify } from './content-schemas';

export interface ClaimWarning {
  type: 'number' | 'url' | 'email';
  value: string;
  message: string;
}

/** Converts Arabic-Indic digits (U+0660..U+0669 and U+06F0..U+06F9) to ASCII so numbers compare equal. */
export function normalizeDigits(text: string): string {
  let out = '';
  for (const ch of text) {
    const n = ch.codePointAt(0)!;
    if (n >= 0x660 && n <= 0x669) out += String(n - 0x660);
    else if (n >= 0x6f0 && n <= 0x6f9) out += String(n - 0x6f0);
    else out += ch;
  }
  return out;
}

/** Every string value in the content (skipping the slug, which is derived and ASCII-only). */
export function flattenStrings(value: unknown, skipKeys: string[] = ['slug']): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap((v) => flattenStrings(v, skipKeys));
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .filter(([k]) => !skipKeys.includes(k))
      .flatMap(([, v]) => flattenStrings(v, skipKeys));
  }
  return [];
}

const URL_RE = /(?:https?:\/\/|www\.)[^\s)>"'\]]+/gi;
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const NUMBER_RE = /\d+(?:[.,:]\d+)*/g;

const cleanUrl = (u: string) =>
  u
    .toLowerCase()
    .replace(/[.,;:!?]+$/, '')
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/+$/, '');
const stripSeparators = (n: string) => n.replace(/[.,]/g, '');

/**
 * Finds links, emails and numbers (dates, prices, years, times...) in generated text that do not
 * appear anywhere in the allowed corpus (verified facts, brand data, the user's own instructions).
 * These are the claims most likely to be invented, so a human must check them.
 */
export function findUnsupportedClaims(content: unknown, allowedParts: string[]): ClaimWarning[] {
  const corpus = normalizeDigits(allowedParts.join('\n')).toLowerCase();
  const corpusUrls = new Set((corpus.match(URL_RE) ?? []).map(cleanUrl));
  const corpusNoUrls = corpus.replace(URL_RE, ' ');
  const corpusEmails = new Set(corpusNoUrls.match(EMAIL_RE) ?? []);
  const corpusNumbers = new Set(corpusNoUrls.replace(EMAIL_RE, ' ').match(NUMBER_RE) ?? []);
  const corpusPlain = new Set([...corpusNumbers].map(stripSeparators));

  // Pictures (their ids, captions and credits) are not claims about the facts.
  const text = normalizeDigits(flattenStrings(content).map(removeImages).join('\n')).toLowerCase();
  const warnings: ClaimWarning[] = [];
  const seen = new Set<string>();
  const add = (w: ClaimWarning) => {
    const key = `${w.type}|${w.value}`;
    if (!seen.has(key)) {
      seen.add(key);
      warnings.push(w);
    }
  };

  for (const url of text.match(URL_RE) ?? []) {
    const norm = cleanUrl(url);
    // Allowed when it matches a known link, or is a path under a known link/domain given in the facts.
    const known = [...corpusUrls].some((c) => c === norm || norm.startsWith(`${c}/`));
    if (!known && !corpus.includes(norm)) {
      const shown = url.replace(/[.,;:!?]+$/, ''); // do not report sentence punctuation as part of the link
      add({
        type: 'url',
        value: shown,
        message: `The link "${shown}" is not in the verified facts.`,
      });
    }
  }
  const noUrls = text.replace(URL_RE, ' ');
  for (const email of noUrls.match(EMAIL_RE) ?? []) {
    if (!corpusEmails.has(email) && !corpus.includes(email)) {
      add({
        type: 'email',
        value: email,
        message: `The email "${email}" is not in the verified facts.`,
      });
    }
  }
  const noEmails = noUrls.replace(EMAIL_RE, ' ');
  for (const num of noEmails.match(NUMBER_RE) ?? []) {
    const plain = stripSeparators(num);
    if (plain.length < 2) continue; // single digits ("5 steps", "1 March") are too common to flag
    if (corpusNumbers.has(num) || corpusPlain.has(plain)) continue;
    add({
      type: 'number',
      value: num,
      message: `The number or date "${num}" is not in the verified facts.`,
    });
  }
  return warnings;
}

export interface SeoCheck {
  id: string;
  ok: boolean;
  /** English text, kept for callers that show it as is. The web app translates by `id` and `params`. */
  message: string;
  /** The numbers and words the message mentions, so a translation can use them. */
  params?: Record<string, string | number>;
}

const make = (
  id: string,
  ok: boolean,
  message: string,
  params?: Record<string, string | number>,
): SeoCheck => ({ id, ok, message, ...(params ? { params } : {}) });

const round1 = (n: number) => Math.round(n * 10) / 10;

/** All the running text of an article (not headings), as separate blocks. */
function bodyBlocks(a: ArticleContent, withFaq = true): string[] {
  const out = [a.introduction, a.conclusion];
  for (const s of a.sections) out.push(s.body, ...(s.subsections ?? []).map((x) => x.body));
  if (withFaq) out.push(...a.faq.map((f) => f.answer));
  // Readability and keyword checks look at the words people read, not the formatting marks.
  return out.map(stripInline).filter((b) => b.trim());
}

/** Sentences, for Latin and Arabic text alike (full stop, "!", "?", Arabic question mark, line breaks). */
function sentences(blocks: string[]): string[] {
  return blocks
    .flatMap((b) => b.split(/[.!?؟…]+(?:\s+|$)|\n+/))
    .map((x) => x.trim())
    .filter((x) => x.split(/\s+/).filter(Boolean).length >= 2);
}

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** Words and short phrases that link one idea to the next, in English and French. */
const TRANSITIONS = [
  'however',
  'therefore',
  'moreover',
  'furthermore',
  'also',
  'besides',
  'instead',
  'meanwhile',
  'finally',
  'first',
  'second',
  'third',
  'next',
  'then',
  'because',
  'since',
  'although',
  'while',
  'but',
  'so',
  'thus',
  'hence',
  'for example',
  'for instance',
  'in addition',
  'as a result',
  'in fact',
  'still',
  'yet',
  'once',
  'after',
  'before',
  'if',
  'when',
  'otherwise',
  'similarly',
  'likewise',
  'in short',
  'overall',
  'pourtant',
  'cependant',
  'toutefois',
  'ainsi',
  'donc',
  'car',
  'mais',
  'puis',
  'ensuite',
  'enfin',
  "d'abord",
  'aussi',
  'de plus',
  'en effet',
  'par exemple',
  'par contre',
  'alors',
  'parce que',
  'comme',
  'lorsque',
  'quand',
  'si',
  'sinon',
  'également',
  "d'ailleurs",
  'en revanche',
  'bref',
  'après',
  'avant',
];
const TRANSITION_RE = new RegExp(
  `(?<![\\p{L}])(?:${TRANSITIONS.map((t) => t.replace(/ /g, '\\s+')).join('|')})(?![\\p{L}])`,
  'iu',
);

/** The share of letters that are Arabic: the word list above is not for that script. */
const arabicShare = (text: string) => {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  return letters ? (text.match(/[\u0600-\u06FF]/g)?.length ?? 0) / letters : 0;
};

/** How many sentences come back almost word for word (a fact said again in another section). */
function repeatedIdeas(sent: string[]): number {
  const sets = sent
    .map(
      (s) =>
        new Set(
          s
            .toLowerCase()
            .split(/[^\p{L}\p{N}]+/u)
            .filter((w) => w.length >= 3),
        ),
    )
    .filter((s) => s.size >= 5);
  let repeats = 0;
  sets.forEach((s, i) => {
    const again = sets.slice(0, i).some((earlier) => {
      let shared = 0;
      for (const w of s) if (earlier.has(w)) shared++;
      return shared / (s.size + earlier.size - shared) >= 0.6;
    });
    if (again) repeats++;
  });
  return repeats;
}

/** How often the keyword appears in the running text, and its share of all words. */
function keywordUse(blocks: string[], kw: string) {
  const text = blocks.join(' ').toLowerCase();
  let count = 0;
  for (let at = text.indexOf(kw); at !== -1; at = text.indexOf(kw, at + kw.length)) count++;
  const total = words(text);
  return { count, density: total ? round1(((count * words(kw)) / total) * 100) : 0 };
}

/** Deterministic on-page SEO checks (no AI involved). */
export function seoChecks(
  a: ArticleContent,
  opts: {
    primaryKeyword?: string;
    length: 'short' | 'medium' | 'long';
    voice?: 'natural';
    /** The organization's website: with it, links really in the text are counted instead of link ideas. */
    websiteUrl?: string | null;
  },
): SeoCheck[] {
  const checks: SeoCheck[] = [];
  const t = a.seoTitle.length;
  checks.push(
    make('title-length', t >= 30 && t <= 60, `SEO title is ${t} characters (aim for 30 to 60).`, {
      n: t,
    }),
  );
  const m = a.metaDescription.length;
  checks.push(
    make(
      'meta-length',
      m >= 70 && m <= 160,
      `Meta description is ${m} characters (aim for 70 to 160).`,
      { n: m },
    ),
  );
  checks.push(
    make(
      'structure',
      a.sections.length >= 2,
      `${a.sections.length} section(s) under the main heading (aim for at least 2).`,
      { n: a.sections.length },
    ),
  );

  const wc = articleWordCount(a);
  const target = articleTarget(opts);
  checks.push(
    make(
      'word-count',
      wc >= target * 0.65 && wc <= target * 1.5,
      `${wc} words (target for a ${opts.length} article is about ${target}).`,
      { n: wc, target, length: opts.length },
    ),
  );
  checks.push(
    make(
      'faq',
      a.faq.length > 0,
      a.faq.length ? `${a.faq.length} FAQ item(s).` : 'No FAQ section.',
      { n: a.faq.length },
    ),
  );
  checks.push(make('alt-text', a.imageAltText.length > 0, 'Featured image has alt text.'));

  const kw = opts.primaryKeyword?.trim().toLowerCase();
  if (kw) {
    const has = (x: string) => x.toLowerCase().includes(kw);
    const kwp = { keyword: opts.primaryKeyword!.trim() };
    checks.push(
      make(
        'keyword-title',
        has(a.seoTitle),
        `Primary keyword "${kwp.keyword}" in the SEO title.`,
        kwp,
      ),
    );
    checks.push(
      make('keyword-meta', has(a.metaDescription), 'Primary keyword in the meta description.'),
    );
    checks.push(make('keyword-h1', has(a.h1), 'Primary keyword in the main heading (H1).'));
    checks.push(make('keyword-intro', has(a.introduction), 'Primary keyword in the introduction.'));
    const at = a.seoTitle.toLowerCase().indexOf(kw);
    checks.push(
      make(
        'keyword-start',
        at !== -1 && at <= a.seoTitle.length / 2,
        'Primary keyword near the start of the SEO title.',
      ),
    );
    const kwPictures = rawBlocks(a).flatMap(imageBlocksIn);
    if (kwPictures.length > 0) {
      checks.push(
        make(
          'keyword-image-alt',
          kwPictures.some((p) => p.alt.toLowerCase().includes(kw)),
          'Primary keyword in the description of at least one picture.',
        ),
      );
    }
    const kwSlug = slugify(kw);
    if (kwSlug)
      checks.push(
        make('keyword-slug', a.slug.includes(kwSlug), 'Primary keyword in the URL slug.'),
      );
    const subs = a.sections.flatMap((s) => [
      s.heading,
      ...(s.subsections ?? []).map((x) => x.heading),
    ]);
    checks.push(
      make(
        'keyword-subheading',
        subs.some(has),
        'Primary keyword in at least one subheading (H2 or H3).',
      ),
    );
    const use = keywordUse(bodyBlocks(a), kw);
    checks.push(
      make(
        'keyword-density',
        use.density >= 0.4 && use.density <= 2.5,
        `The keyword makes up ${use.density}% of the text, ${use.count} time(s) (aim for 0.4% to 2.5%, more reads as keyword stuffing).`,
        { density: use.density, count: use.count },
      ),
    );
  }

  // ----- readability and structure
  const sent = sentences(bodyBlocks(a));
  const lens = sent.map(words);
  const avg = lens.length ? round1(lens.reduce((x, y) => x + y, 0) / lens.length) : 0;
  const longSentences = lens.filter((n) => n > 35).length;
  checks.push(
    make(
      'sentence-length',
      avg <= 22 && longSentences <= Math.max(1, Math.floor(lens.length * 0.1)),
      `Sentences average ${avg} words, ${longSentences} over 35 words (aim for an average under 22).`,
      { avg, long: longSentences },
    ),
  );

  // Leading blogs keep under 5% of sentences this short. A run of tiny sentences reads as choppy and robotic.
  if (lens.length >= 8) {
    const tiny = Math.round((lens.filter((n) => n <= 6).length / lens.length) * 100);
    checks.push(
      make(
        'choppy-text',
        tiny <= 20,
        `${tiny}% of the sentences have 6 words or fewer (aim for 20% or less). A run of tiny sentences is hard to read: join related ideas into one sentence.`,
        { n: tiny, max: 20 },
      ),
    );
  }

  // A FAQ answer is meant to stand alone, so it may restate a fact from the text.
  const fullText = sent.join(' ');
  if (sent.length >= 5 && arabicShare(fullText) < 0.3) {
    const linkedCount = sent.filter((s) => TRANSITION_RE.test(s.replace(/[’]/g, "'"))).length;
    const share = Math.round((linkedCount / sent.length) * 100);
    checks.push(
      make(
        'transition-words',
        share >= 25,
        `${share}% of the sentences use a word that links ideas, like "however" or "then" (aim for 25% or more).`,
        { n: share, min: 25 },
      ),
    );
  }
  const introWords = words(stripInline(a.introduction));
  checks.push(
    make(
      'intro-length',
      introWords <= 120,
      `The introduction has ${introWords} words (aim for 120 or fewer, so readers reach the point quickly).`,
      { n: introWords, max: 120 },
    ),
  );

  const again = repeatedIdeas(sentences(bodyBlocks(a, false)));
  checks.push(
    make(
      'repeated-ideas',
      again === 0,
      again
        ? `${again} sentence(s) say almost the same thing as an earlier one (say each fact once).`
        : 'No sentence repeats an earlier one.',
      { n: again },
    ),
  );

  const paragraphs = bodyBlocks(a).flatMap((b) => b.split(/\n{2,}/));
  const longest = paragraphs.reduce((n, p) => Math.max(n, words(p)), 0);
  checks.push(
    make(
      'paragraph-length',
      longest <= 160,
      `The longest paragraph has ${longest} words (aim for 160 or fewer, split long blocks).`,
      { n: longest },
    ),
  );

  const headings = [
    a.h1,
    ...a.sections.flatMap((s) => [s.heading, ...(s.subsections ?? []).map((x) => x.heading)]),
  ];
  const tooLong = headings.filter((h) => h.length > 70).length;
  checks.push(
    make(
      'heading-length',
      tooLong === 0,
      tooLong
        ? `${tooLong} heading(s) over 70 characters.`
        : 'All headings are 70 characters or fewer.',
      { n: tooLong },
    ),
  );
  const seen = new Set<string>();
  let dup = 0;
  for (const h of headings.map((x) => x.trim().toLowerCase()).filter(Boolean)) {
    if (seen.has(h)) dup++;
    seen.add(h);
  }
  checks.push(
    make(
      'heading-unique',
      dup === 0,
      dup ? `${dup} heading(s) repeat another heading.` : 'Every heading is different.',
      { n: dup },
    ),
  );

  // ----- links, address and markup
  const host = hostOf(opts.websiteUrl);
  const linked = linkHosts(a);
  const own = host ? linked.filter((h) => h === host).length : 0;
  checks.push(
    host
      ? make(
          'site-links',
          own >= 2,
          `${own} link(s) to your own website in the text (aim for at least 2).`,
          { n: own },
        )
      : make(
          'internal-links',
          a.internalLinkSuggestions.length >= 2,
          `${a.internalLinkSuggestions.length} internal link idea(s) (aim for at least 2).`,
          { n: a.internalLinkSuggestions.length },
        ),
  );
  checks.push(
    make(
      'slug-length',
      a.slug.length > 0 && a.slug.length <= 75,
      `The URL slug is ${a.slug.length} characters (aim for 75 or fewer).`,
      { n: a.slug.length },
    ),
  );
  checks.push(
    make(
      'structured-data',
      a.structuredData.type !== 'Other',
      `Structured data type: ${a.structuredData.type}.`,
      { type: a.structuredData.type },
    ),
  );
  checks.push(...pictureAndGeoChecks(a, host));
  return checks;
}

/** The article's text blocks exactly as written, pictures and links included. */
function rawBlocks(a: ArticleContent): string[] {
  const out = [a.introduction, a.conclusion];
  for (const sec of a.sections) out.push(sec.body, ...(sec.subsections ?? []).map((x) => x.body));
  out.push(...a.faq.map((f) => f.answer));
  return out.filter((b) => b.trim());
}

/** A heading or FAQ question phrased as a question, in English, French or Arabic. */
const QUESTION =
  /[?؟]\s*$|^\s*(what|how|why|when|where|who|which|can|do|does|is|are|should|will|comment|pourquoi|quand|où|qui|quel|quelle|quels|quelles|que|quoi|est-ce|ما|ماذا|كيف|لماذا|متى|أين|من|هل)(?=\s|$|['’])/i;

const MD_LINK = /(?<!!)\[[^\]\n]{1,200}\]\((https?:\/\/[^\s)]{1,500})\)/g;

/** The website's name without "www.", or null when the address is not a web address. */
function hostOf(url: string | null | undefined): string | null {
  try {
    return new URL(url ?? '').host.replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

/** The website each link in the text leads to. */
const linkHosts = (a: ArticleContent) =>
  [...rawBlocks(a).join('\n').matchAll(MD_LINK)].map((m) => hostOf(m[1]));

/**
 * Checks for being found and quoted by AI search (Generative Engine Optimization) and for pictures. AI answer engines
 * favour pages that answer first and briefly, use questions people really ask, give short complete answers
 * and cite their sources. Pictures need a description (alt text) so they count for search and for screen readers.
 */
function pictureAndGeoChecks(a: ArticleContent, ownHost: string | null): SeoCheck[] {
  const checks: SeoCheck[] = [];
  const raw = rawBlocks(a);

  const pictures = raw.flatMap(imageBlocksIn);
  const text = words(bodyBlocks(a).join(' '));
  checks.push(
    make(
      'images',
      pictures.length >= 1 || text < 300,
      `${pictures.length} picture(s) in the text (an article of 300 words or more should have at least one).`,
      { n: pictures.length },
    ),
  );
  if (pictures.length > 0) {
    const bad = pictures.filter((p) => !p.alt.trim() || p.alt.length > 125).length;
    checks.push(
      make(
        'images-alt',
        bad === 0,
        bad
          ? `${bad} picture(s) have no description, or one over 125 characters.`
          : 'Every picture has a description (alt text).',
        { n: bad },
      ),
    );
  }

  // Answer first: the opening paragraph should already give the answer, in a few sentences.
  const firstPara =
    a.introduction
      .split(/\n{2,}/)
      .map(stripInline)
      .find((p) => p.trim()) ?? '';
  const firstWords = words(firstPara);
  checks.push(
    make(
      'geo-answer',
      firstWords > 0 && firstWords <= 60,
      `The opening paragraph has ${firstWords} words (aim for 60 or fewer, so it can stand alone as the answer).`,
      { n: firstWords },
    ),
  );

  const questionTexts = [
    ...a.sections.flatMap((s) => [s.heading, ...(s.subsections ?? []).map((x) => x.heading)]),
    ...a.faq.map((f) => f.question),
  ];
  const questions = questionTexts.filter((q) => QUESTION.test(q.trim())).length;
  checks.push(
    make(
      'geo-questions',
      questions >= 2,
      `${questions} heading(s) or FAQ question(s) are phrased as a question (aim for at least 2).`,
      { n: questions },
    ),
  );

  if (a.faq.length > 0) {
    const long = a.faq.filter((f) => words(stripInline(f.answer)) > 80).length;
    checks.push(
      make(
        'geo-faq-concise',
        long === 0,
        long
          ? `${long} FAQ answer(s) are over 80 words (short, complete answers are quoted more often).`
          : 'Every FAQ answer is 80 words or fewer.',
        { n: long },
      ),
    );
  }

  // A link to your own website is not a source.
  const links = linkHosts(a).filter((h) => !ownHost || h !== ownHost).length;
  checks.push(
    make(
      'geo-citations',
      links >= 1,
      `${links} link(s) to a source in the text (cite at least one, answer engines trust cited pages).`,
      { n: links },
    ),
  );

  // Answer boxes: "> " blocks short enough to be quoted whole.
  const blocks = raw.flatMap((b) => b.split(/\n{2,}/)).map((b) => b.trim().split('\n'));
  const boxes = blocks.filter(
    (lines) =>
      lines.every((l) => l.trim().startsWith('>')) && words(lines.map(stripInline).join(' ')) <= 60,
  ).length;
  checks.push(
    make(
      'geo-boxes',
      boxes >= Math.max(1, Math.min(2, a.sections.length)),
      `${boxes} short answer box(es) (aim for at least 2: a line starting with ">", 60 words or fewer).`,
      { n: boxes },
    ),
  );

  const scannable = blocks.filter((lines) =>
    lines.some((l) => /^\s*([-•]\s|\d{1,2}[.)]\s|\|.*\|\s*$)/.test(l)),
  ).length;
  checks.push(
    make(
      'geo-scannable',
      scannable > 0 || text < 300,
      `${scannable} list(s) or table(s) (an article of 300 words or more should have at least one).`,
      { n: scannable },
    ),
  );
  return checks;
}

/** 0 to 100: the share of checks that pass. */
export function seoScore(checks: SeoCheck[]): number {
  return checks.length ? Math.round((checks.filter((c) => c.ok).length / checks.length) * 100) : 0;
}
