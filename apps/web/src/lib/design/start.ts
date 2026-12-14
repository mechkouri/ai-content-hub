/** Putting a post's own words into designs. */
export interface PostWords {
  headline: string;
  subline: string;
  cta: string;
}

/**
 * The words a built-in style shows. With a post chosen only the post's words appear: sample dates or labels
 * left on the picture could be published as if they were true.
 */
export function templateTexts<T extends PostWords & { eyebrow: string }>(
  sample: T,
  words: PostWords | null,
): T | (PostWords & { eyebrow: string }) {
  if (!words) return sample;
  return {
    eyebrow: '',
    headline: words.headline || sample.headline,
    subline: words.subline,
    cta: words.cta,
  };
}

/**
 * Which text of an existing design gets which words: the biggest text is the title, a boxed label that is not
 * in capitals is the button, and a plain smaller text is the second line.
 */
export function wordsFor(
  elements: {
    id: string;
    type: string;
    size?: number;
    box?: string | null;
    uppercase?: boolean;
  }[],
  words: PostWords,
): Map<string, string> {
  const out = new Map<string, string>();
  const texts = elements.filter((e) => e.type === 'text');
  const title = [...texts].sort((a, b) => (b.size ?? 0) - (a.size ?? 0))[0];
  if (!title) return out;
  const button = texts.find((e) => e.box && !e.uppercase);
  const second = texts.find((e) => !e.box && e.id !== title.id);
  if (words.headline) out.set(title.id, words.headline);
  if (button && words.cta) out.set(button.id, words.cta);
  if (second && words.subline) out.set(second.id, words.subline);
  return out;
}
