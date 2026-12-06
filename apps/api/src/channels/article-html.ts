import { inlineToHtml, parseImageBlock } from '../common/inline';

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

function blockHtml(block: string): string {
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
export function articleHtml(content: any, language?: string, picture = figure): string {
  const text = (value: unknown) => paragraphs(value, picture);
  const parts: string[] = [];
  if (content?.introduction) parts.push(text(content.introduction));
  for (const s of Array.isArray(content?.sections) ? content.sections : []) {
    parts.push(`<h2>${esc(s.heading)}</h2>`, text(s.body));
    for (const sub of Array.isArray(s.subsections) ? s.subsections : []) {
      parts.push(`<h3>${esc(sub.heading)}</h3>`, text(sub.body));
    }
  }
  if (content?.conclusion) parts.push(text(content.conclusion));
  const faq = Array.isArray(content?.faq) ? content.faq : [];
  if (faq.length) {
    parts.push('<h2>FAQ</h2>');
    for (const f of faq) parts.push(`<h3>${esc(f.question)}</h3>`, text(f.answer));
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
  const html = articleHtml(content, language, (b) => {
    pictures += 1;
    const caption = b.caption ? `\n<p><em>${esc(b.caption)}</em></p>` : '';
    return `<p><em>[📷 ${esc(b.alt)}]</em></p>${caption}`;
  });
  return { html, pictures };
}
