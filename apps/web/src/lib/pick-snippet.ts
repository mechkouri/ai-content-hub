/** Which of the suggestions the person chose, and the lines to paste for that choice. */
export interface Picked {
  titles: string[];
  descriptions: string[];
  headings?: string[];
  tags: string | null;
  headingTag?: string | null;
  picked?: Partial<Record<'title' | 'description' | 'heading', number>>;
}

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function pickSnippet<T extends Picked>(
  result: T,
  field: 'title' | 'description' | 'heading',
  index: number,
): T {
  const picked = { title: 0, description: 0, ...result.picked, [field]: index };
  const title = result.titles[picked.title];
  const description = result.descriptions[picked.description];
  const heading = result.headings?.[picked.heading ?? 0];
  const list = { title: result.titles, description: result.descriptions, heading: result.headings };
  if (!list[field]?.[index]) return result;
  return {
    ...result,
    picked,
    tags:
      title && description
        ? `<title>${escape(title)}</title>\n<meta name="description" content="${escape(description)}">`
        : result.tags,
    headingTag: heading ? `<h1>${escape(heading)}</h1>` : result.headingTag,
  };
}
