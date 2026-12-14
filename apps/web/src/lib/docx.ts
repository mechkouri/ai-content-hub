import type { ArticleContent } from './api';
import { viewBlocks } from './article-view';
import { zipFiles } from './zip';

/**
 * An article as a Word file: real headings, bold, italic and links, so it can be sent for review or pasted into
 * any editor. A .docx is a zip of small XML files, which the zip helper can already make.
 */

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// The same light formatting the editor writes: **bold**, *italic* and [text](https://link).
const LINK = /\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)<>"']{1,500})\)/g;
const EMPHASIS = /\*\*(?=\S)([^*\n]+?)(?<=\S)\*\*|(?<![*\w])\*(?=\S)([^*\n]+?)(?<=\S)\*(?![*\w])/g;
const PICTURE = /^!\[[^\]\n]*\]\(media:[^)]*\)$/;
const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;

const TEXT = new TextEncoder();
const file = (name: string, xml: string) => ({
  name,
  data: TEXT.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${xml}`),
});

export function articleToDocx(a: ArticleContent): Uint8Array {
  const everything = [a.h1, a.introduction, a.conclusion]
    .concat(a.sections.flatMap((s) => [s.heading, s.body]))
    .join(' ');
  const rtl = RTL.test(everything);
  const links: string[] = [];

  const run = (text: string, bold = false, italic = false, style = '') =>
    `<w:r><w:rPr>${style ? `<w:rStyle w:val="${style}"/>` : ''}${bold ? '<w:b/><w:bCs/>' : ''}${
      italic ? '<w:i/><w:iCs/>' : ''
    }${rtl ? '<w:rtl/>' : ''}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;

  const emphasised = (text: string, style = '') => {
    let out = '';
    let last = 0;
    for (const m of text.matchAll(EMPHASIS)) {
      const at = m.index ?? 0;
      if (at > last) out += run(text.slice(last, at), false, false, style);
      out += run(m[1] ?? m[2], m[1] !== undefined, m[2] !== undefined, style);
      last = at + m[0].length;
    }
    return out + (last < text.length ? run(text.slice(last), false, false, style) : '');
  };

  const inline = (text: string) => {
    let out = '';
    let last = 0;
    for (const m of text.matchAll(LINK)) {
      const at = m.index ?? 0;
      out += emphasised(text.slice(last, at));
      links.push(m[2]);
      out += `<w:hyperlink r:id="rIdL${links.length}">${run(m[1], false, false, 'Hyperlink')}</w:hyperlink>`;
      last = at + m[0].length;
    }
    return out + emphasised(text.slice(last));
  };

  const paragraph = (inner: string, style = '', indented: boolean | 'quote' = false) =>
    `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${rtl ? '<w:bidi/>' : ''}${
      indented === 'quote'
        ? '<w:ind w:left="567" w:right="567"/>'
        : indented
          ? '<w:ind w:left="567" w:hanging="283"/>'
          : ''
    }</w:pPr>${inner}</w:p>`;

  const BORDER = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
    .map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`)
    .join('');
  /** A table: a bold header row, then the rows. Followed by an empty paragraph, as Word expects after a table. */
  const table = (head: string[], rows: string[][]) => {
    const width = Math.floor(9000 / Math.max(head.length, 1));
    const row = (cells: string[], header: boolean) =>
      `<w:tr>${head
        .map(
          (_, i) =>
            `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${
              header ? '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>' : ''
            }</w:tcPr>${paragraph(header ? run(cells[i] ?? '', true) : inline(cells[i] ?? ''))}</w:tc>`,
        )
        .join('')}</w:tr>`;
    return (
      `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${BORDER}</w:tblBorders></w:tblPr>` +
      `<w:tblGrid>${head.map(() => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>` +
      `${row(head, true)}${rows.map((r) => row(r, false)).join('')}</w:tbl><w:p/>`
    );
  };

  const heading = (text: string, style: string) => paragraph(run(text), style);
  /** A block of text: lines starting with "- " or "1. " are list items, written as indented lines. */
  const block = (text: string): string[] => {
    const shown = viewBlocks(text);
    // A table or an answer box is a block of its own (see the editor's text syntax).
    if (shown.length === 1 && shown[0].type === 'table')
      return [table(shown[0].head, shown[0].rows)];
    if (shown.length === 1 && shown[0].type === 'quote')
      return [paragraph(shown[0].text.split('\n').map(inline).join('<w:br/>'), '', 'quote')];
    const out: string[] = [];
    let prose: string[] = [];
    const flush = () => {
      if (prose.length) out.push(paragraph(prose.map(inline).join('<w:br/>')));
      prose = [];
    };
    for (const line of text.split('\n').map((l) => l.trim())) {
      const bullet = /^[-•]\s+(.+)$/.exec(line);
      const numbered = bullet ? null : /^(\d{1,2})[.)]\s+(.+)$/.exec(line);
      if (bullet || numbered) {
        flush();
        out.push(
          paragraph(
            run(bullet ? '• ' : `${numbered![1]}. `) + inline(bullet ? bullet[1] : numbered![2]),
            '',
            true,
          ),
        );
      } else if (line) prose.push(line);
    }
    flush();
    return out;
  };
  const body = (text: string) =>
    text
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter((p) => p && !PICTURE.test(p)) // pictures live in the app's library, not in this file
      .flatMap(block);

  const parts = [heading(a.h1, 'Title'), ...body(a.introduction)];
  for (const s of a.sections) {
    parts.push(heading(s.heading, 'Heading2'), ...body(s.body));
    for (const sub of s.subsections ?? [])
      parts.push(heading(sub.heading, 'Heading3'), ...body(sub.body));
  }
  parts.push(...body(a.conclusion));
  if (a.faq.length) {
    parts.push(heading('FAQ', 'Heading2'));
    for (const f of a.faq) parts.push(heading(f.question, 'Heading3'), ...body(f.answer));
  }

  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  const style = (id: string, name: string, size: number, bold: boolean, extra = '') =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>` +
    `<w:pPr><w:keepNext/><w:spacing w:before="280" w:after="120"/></w:pPr><w:rPr>${bold ? '<w:b/><w:bCs/>' : ''}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>${extra}</w:rPr></w:style>`;

  return zipFiles([
    file(
      '[Content_Types].xml',
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    ),
    file(
      '_rels/.rels',
      `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`,
    ),
    file(
      'word/_rels/document.xml.rels',
      `<Relationships xmlns="${PR}"><Relationship Id="rIdS" Type="${REL}/styles" Target="styles.xml"/>${links
        .map(
          (url, i) =>
            `<Relationship Id="rIdL${i + 1}" Type="${REL}/hyperlink" Target="${esc(url)}" TargetMode="External"/>`,
        )
        .join('')}</Relationships>`,
    ),
    file(
      'word/styles.xml',
      `<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Arial"/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
        `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
        style('Title', 'Title', 44, true) +
        style('Heading2', 'heading 2', 32, true) +
        style('Heading3', 'heading 3', 26, true) +
        `<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style></w:styles>`,
    ),
    file(
      'word/document.xml',
      `<w:document ${W} ${R}><w:body>${parts.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    ),
  ]);
}

/** The name of the downloaded file, from the article's title. */
export function docxName(title: string): string {
  const base = title
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return `${base || 'article'}.docx`;
}
