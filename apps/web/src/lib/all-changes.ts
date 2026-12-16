/** Everything written for one page, as plain text to send to whoever edits the website. */
export interface Written {
  heading?: { headingTag?: string | null } | null;
  title?: { tags?: string | null } | null;
  faq?: { block?: string | null } | null;
  links?: { suggestions?: { url: string; sentence: string }[] } | null;
}

export function allChanges(
  page: string,
  written: Written,
  labels: Record<'page' | 'heading' | 'title' | 'faq' | 'links', string>,
) {
  const places = (written.links?.suggestions ?? []).map((s) => `${s.url}\n"${s.sentence}"`);
  const parts = (
    [
      [labels.heading, written.heading?.headingTag],
      [labels.title, written.title?.tags],
      [labels.faq, written.faq?.block],
      [labels.links, places.length ? [page, ...places].join('\n\n') : ''],
    ] as const
  ).filter(([, text]) => text);
  if (!parts.length) return '';
  return [
    `${labels.page}: ${page}`,
    ...parts.map(([label, text], i) => `${i + 1}. ${label}\n${text}`),
  ].join('\n\n');
}
