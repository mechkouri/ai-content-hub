import * as cheerio from 'cheerio';

/** What a business website tells us about its brand, to fill the brand kit form. Suggestions only. */
export type SocialKey = 'facebook' | 'instagram' | 'linkedin' | 'x' | 'youtube' | 'tiktok';

export interface SiteBrand {
  name: string | null;
  description: string | null;
  language: 'fr' | 'ar' | 'en' | null;
  colors: { primary?: string; secondary?: string; accent?: string };
  logoUrl: string | null;
  socials: Partial<Record<SocialKey, string>>;
}

const clean = (s: string | undefined | null, max: number) =>
  (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function absolute(href: string | undefined, base: string): string | null {
  if (!href) return null;
  try {
    const u = new URL(href.trim(), base);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** The app keeps PNG, JPEG, WebP and GIF pictures; vector and icon files cannot be stored. */
const storable = (url: string | null) =>
  url && !/\.(svg|ico)(\?|#|$)/i.test(new URL(url).pathname + new URL(url).search) ? url : null;

// ---- colours

type Rgb = [number, number, number];

const toHex = ([r, g, b]: Rgb) =>
  `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();

function hslOf([r, g, b]: Rgb) {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
  return { s, l };
}

const distance = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The colours written in CSS declarations (selectors such as #main are not colours, so only blocks count). */
function coloursIn(css: string): Rgb[] {
  const out: Rgb[] = [];
  for (const block of css.matchAll(/\{([^{}]*)\}/g)) {
    for (const m of block[1].matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-z_-])/gi)) {
      const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
      out.push([0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb);
    }
    for (const m of block[1].matchAll(/rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/gi)) {
      out.push([Number(m[1]), Number(m[2]), Number(m[3])].map((v) => Math.min(255, v)) as Rgb);
    }
  }
  return out;
}

function parseHex(value: string | undefined): Rgb | null {
  const m = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec((value ?? '').trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

const kindOf = (c: Rgb): 'vivid' | 'dark' | 'plain' => {
  const { s, l } = hslOf(c);
  if (l < 0.22) return s >= 0.2 ? 'dark' : 'plain'; // plain black is text, not a brand colour
  return s >= 0.25 && l <= 0.92 ? 'vivid' : 'plain';
};

function brandColours(css: string, theme: Rgb | null): SiteBrand['colors'] {
  type Entry = { rgb: Rgb; count: number };
  const groups: { vivid: Entry[]; dark: Entry[] } = { vivid: [], dark: [] };
  const add = (c: Rgb, weight: number) => {
    const kind = kindOf(c);
    if (kind === 'plain') return;
    const list = groups[kind];
    // Colours that look the same count together, under the one used most.
    const near = list.find((e) => distance(e.rgb, c) < 40);
    if (near) near.count += weight;
    else list.push({ rgb: c, count: weight });
  };
  for (const c of coloursIn(css)) add(c, 1);
  if (theme) add(theme, 1000); // the colour the site chose for the browser bar wins

  const top = (list: Entry[]) => [...list].sort((a, b) => b.count - a.count);
  const vivid = top(groups.vivid);
  const dark = top(groups.dark);
  const out: SiteBrand['colors'] = {};
  if (vivid[0]) out.primary = toHex(vivid[0].rgb);
  if (vivid[1]) out.accent = toHex(vivid[1].rgb);
  if (dark[0]) out.secondary = toHex(dark[0].rgb);
  return out;
}

// ---- the rest of the page

const SOCIAL_HOSTS: [SocialKey, RegExp][] = [
  ['facebook', /^(facebook\.com|fb\.com)$/],
  ['instagram', /^instagram\.com$/],
  ['linkedin', /^linkedin\.com$/],
  ['x', /^(twitter\.com|x\.com)$/],
  ['youtube', /^(youtube\.com|youtu\.be)$/],
  ['tiktok', /^tiktok\.com$/],
];
const NOT_A_PAGE = /(sharer|share|intent|plugins|dialog|login|signup|hashtag|embed)/i;

function socialsIn($: cheerio.CheerioAPI, base: string): SiteBrand['socials'] {
  const out: SiteBrand['socials'] = {};
  $('a[href]').each((_, el) => {
    const url = absolute($(el).attr('href'), base);
    if (!url) return;
    const u = new URL(url);
    if (u.pathname.length < 2 || NOT_A_PAGE.test(u.pathname)) return;
    const host = u.hostname.replace(/^www\./, '');
    const hit = SOCIAL_HOSTS.find(([, re]) => re.test(host));
    if (!hit || out[hit[0]]) return;
    const safe = url.replace(/^http:/, 'https:');
    if (safe.length <= 300) out[hit[0]] = safe;
  });
  return out;
}

function logoIn($: cheerio.CheerioAPI, base: string): string | null {
  const links = (words: RegExp) =>
    $('link[href]')
      .filter((_, el) => words.test($(el).attr('rel') ?? ''))
      .map((_, el) => storable(absolute($(el).attr('href'), base)))
      .get()
      .filter(Boolean) as string[];

  const touch = links(/apple-touch-icon/i)[0];
  if (touch) return touch;

  const named = $('img')
    .filter((_, el) =>
      /logo/i.test(['src', 'data-src', 'class', 'id', 'alt'].map((a) => $(el).attr(a)).join(' ')),
    )
    .map((_, el) => {
      const src = $(el).attr('src');
      return storable(absolute(src?.startsWith('data:') ? $(el).attr('data-src') : src, base));
    })
    .get()
    .filter(Boolean) as string[];
  if (named[0]) return named[0];

  const icon = links(/(^|\s)(shortcut )?icon(\s|$)/i)[0];
  if (icon) return icon;
  return storable(absolute($('meta[property="og:image"]').attr('content'), base));
}

function nameIn($: cheerio.CheerioAPI): string | null {
  const site = clean($('meta[property="og:site_name"]').attr('content'), 100);
  if (site) return site;
  const title = clean($('title').first().text(), 200);
  const first = title.split(/\s[|–—·-]\s|:\s/)[0]?.trim();
  return first ? first.slice(0, 100) : null;
}

export function readSiteBrand(html: string, pageUrl: string, extraCss: string[] = []): SiteBrand {
  const $ = cheerio.load(html);
  const inline = $('style')
    .map((_, el) => $(el).text())
    .get()
    .concat(
      $('[style]')
        .map((_, el) => `{${$(el).attr('style')}}`)
        .get(),
    );
  const css = [...inline, ...extraCss].join('\n');
  const theme = parseHex($('meta[name="theme-color"]').first().attr('content'));
  const lang = ($('html').attr('lang') ?? '').slice(0, 2).toLowerCase();

  return {
    name: nameIn($),
    description:
      clean(
        $('meta[name="description"]').attr('content') ??
          $('meta[property="og:description"]').attr('content'),
        500,
      ) || null,
    language: lang === 'fr' || lang === 'ar' || lang === 'en' ? lang : null,
    colors: brandColours(css, theme),
    logoUrl: logoIn($, pageUrl),
    socials: socialsIn($, pageUrl),
  };
}

/** The first two style sheets of the page, which hold most of a site's colours. */
export function stylesheetUrls(html: string, pageUrl: string): string[] {
  const $ = cheerio.load(html);
  return $('link[rel~="stylesheet"][href]')
    .map((_, el) => absolute($(el).attr('href'), pageUrl))
    .get()
    .filter(Boolean)
    .slice(0, 2) as string[];
}
