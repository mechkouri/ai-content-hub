import { inlineToHtml, parseImageBlock, stripInline } from '../common/inline';
import { Chart, chartOf } from './table-chart';

const esc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * A picture with its description and, when it has one, its caption (where the credit for a free picture goes).
 * The address is a placeholder, media:ID, that the publisher replaces with the website's own address and the
 * picture's size. Lazy loading keeps the page fast; the alt text is what search engines and screen readers use.
 */
const figure = (b: { alt: string; assetId: string; caption: string }) =>
  `<figure><img src="media:${b.assetId}" alt="${esc(b.alt)}" loading="lazy" decoding="async">${
    b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''
  }</figure>`;

/**
 * Blank-line separated text becomes paragraphs; single line breaks inside one stay as <br>. Lines starting with
 * "- " or "1. " become bullet and numbered lists. **Bold**, *italic* and [links](https://…) become tags;
 * everything else is escaped.
 */
const BULLET = /^[-•]\s+(.+)$/;
const NUMBERED = /^\d{1,2}[.)]\s+(.+)$/;

/** A table: a header row, a separator row of dashes, then rows, each on its own line starting with "|". */
const SEPARATOR = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/;
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());

/** Inline styles only, so it works in any website theme. An editor that drops them still shows names and values. */
const chartHtml = (c: Chart) =>
  `<figure><figcaption><strong>${esc(c.title)}</strong></figcaption>${c.bars
    .map(
      (b) =>
        `<div style="margin:8px 0"><div>${esc(b.name)}: <strong>${esc(b.value)}</strong></div><div style="height:10px;width:${b.percent}%;background:#4f46e5;border-radius:5px"></div></div>`,
    )
    .join('')}</figure>`;

function tableHtml(lines: string[]): string | null {
  if (
    lines.length < 3 ||
    !lines.every((l) => l.trim().startsWith('|')) ||
    !SEPARATOR.test(lines[1].trim())
  )
    return null;
  const head = cells(lines[0]);
  const rows = lines.slice(2).map(cells);
  const row = (tag: 'th' | 'td', r: string[]) =>
    `<tr>${head.map((_, i) => `<${tag}>${inlineToHtml(r[i] ?? '')}</${tag}>`).join('')}</tr>`;
  const table = `<table><thead>${row('th', head)}</thead><tbody>${rows.map((r) => row('td', r)).join('')}</tbody></table>`;
  const chart = chartOf(head, rows);
  return chart
    ? `${table}
${chartHtml(chart)}`
    : table;
}

function blockHtml(block: string): string {
  const lines = block.split('\n').map((l) => l.trim());
  const table = tableHtml(lines);
  if (table) return table;
  // An answer box: every line starts with "> ".
  if (lines.length && lines.every((l) => /^>\s?/.test(l))) {
    const inner = lines.map((l) => l.replace(/^>\s?/, '')).filter(Boolean);
    return `<blockquote><p>${inner.map(inlineToHtml).join('<br>')}</p></blockquote>`;
  }
  const out: string[] = [];
  let prose: string[] = [];
  let list: { tag: 'ul' | 'ol'; items: string[] } | null = null;
  const flushProse = () => {
    if (prose.length) out.push(`<p>${prose.map(inlineToHtml).join('<br>')}</p>`);
    prose = [];
  };
  const flushList = () => {
    if (list) {
      const items = list.items.map((i) => `<li>${inlineToHtml(i)}</li>`).join('');
      out.push(`<${list.tag}>${items}</${list.tag}>`);
    }
    list = null;
  };
  for (const line of block.split('\n').map((l) => l.trim())) {
    const bullet = BULLET.exec(line);
    const item = bullet ?? NUMBERED.exec(line);
    if (!item) {
      flushList();
      if (line) prose.push(line);
      continue;
    }
    const tag = bullet ? 'ul' : 'ol';
    if (list && list.tag !== tag) flushList();
    flushProse();
    list = list ?? { tag, items: [] };
    list.items.push(item[1]);
  }
  flushList();
  flushProse();
  return out.join('\n');
}

const paragraphs = (text: unknown, picture: typeof figure) =>
  String(text ?? '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const img = parseImageBlock(p);
      return img ? picture(img) : blockHtml(p);
    })
    .join('\n');

/**
 * The article body as clean semantic HTML for a website. The H1 is not part of it: the site
 * shows the post title itself. All text is escaped, so generated content can never inject markup.
 * Arabic is wrapped right-to-left so it displays correctly even in a left-to-right theme.
 */
export interface HtmlOptions {
  /** Anchors on the section headings (needed by a table of contents). */
  anchors?: boolean;
  /** A table of contents before the text. */
  toc?: boolean;
  /** FAQ structured data for search engines and AI assistants. */
  schema?: boolean;
}

const TOC_TITLE: Record<string, string> = {
  en: 'Table of contents',
  fr: 'Sommaire',
  ar: 'المحتويات',
};

/** Safe to put inside a <script>: no "<" can close it. */
const jsonLd = (data: unknown) =>
  JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

export function articleHtml(
  content: any,
  language?: string,
  picture = figure,
  options: HtmlOptions = {},
): string {
  const text = (value: unknown) => paragraphs(value, picture);
  const anchors = options.anchors || options.toc;
  const sections: any[] = Array.isArray(content?.sections) ? content.sections : [];
  const faq: any[] = Array.isArray(content?.faq) ? content.faq : [];
  const parts: string[] = [];
  if (content?.introduction) parts.push(text(content.introduction));
  const entries = [
    ...sections.map((s, i) => ({ id: `section-${i + 1}`, title: String(s.heading ?? '') })),
    ...(faq.length ? [{ id: 'faq', title: 'FAQ' }] : []),
  ];
  if (options.toc && entries.length >= 3) {
    const title = TOC_TITLE[language ?? 'en'] ?? TOC_TITLE.en;
    parts.push(
      `<nav aria-label="${esc(title)}"><h2>${esc(title)}</h2><ol>${entries
        .map((e) => `<li><a href="#${e.id}">${esc(e.title)}</a></li>`)
        .join('')}</ol></nav>`,
    );
  }
  sections.forEach((s, i) => {
    parts.push(
      `<h2${anchors ? ` id="section-${i + 1}"` : ''}>${esc(s.heading)}</h2>`,
      text(s.body),
    );
    for (const sub of Array.isArray(s.subsections) ? s.subsections : []) {
      parts.push(`<h3>${esc(sub.heading)}</h3>`, text(sub.body));
    }
  });
  if (content?.conclusion) parts.push(text(content.conclusion));
  if (faq.length) {
    parts.push(`<h2${anchors ? ' id="faq"' : ''}>FAQ</h2>`);
    for (const f of faq) parts.push(`<h3>${esc(f.question)}</h3>`, text(f.answer));
    if (options.schema) {
      parts.push(
        `<script type="application/ld+json">${jsonLd({
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: faq.map((f) => ({
            '@type': 'Question',
            name: String(f.question ?? ''),
            acceptedAnswer: { '@type': 'Answer', text: stripInline(String(f.answer ?? '')) },
          })),
        })}</script>`,
      );
    }
  }
  const body = parts.filter(Boolean).join('\n');
  return language === 'ar' ? `<div dir="rtl" lang="ar">\n${body}\n</div>` : body;
}

/**
 * The same body for a person to paste into their own website editor. Pictures of the media library are private,
 * so a marker shows where each one goes; its caption (the credit of a free picture) is kept.
 */
export function pastableHtml(content: any, language?: string): { html: string; pictures: number } {
  let pictures = 0;
  const html = articleHtml(
    content,
    language,
    (b) => {
      pictures += 1;
      const caption = b.caption ? `\n<p><em>${esc(b.caption)}</em></p>` : '';
      return `<p><em>[📷 ${esc(b.alt)}]</em></p>${caption}`;
    },
    { toc: true, schema: true },
  );
  return { html, pictures };
}
