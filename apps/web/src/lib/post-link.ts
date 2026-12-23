/**
 * The address of a published post, safe to put in a link. It comes from the other site or network, so only
 * ordinary web pages are accepted: never an address that runs code or opens a file.
 */
export function postLink(url: string | null | undefined): string | null {
  const text = url?.trim();
  if (!text) return null;
  try {
    const parsed = new URL(text);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? text : null;
  } catch {
    return null;
  }
}
