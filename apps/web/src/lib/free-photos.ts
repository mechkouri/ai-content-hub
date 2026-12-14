// Free photos for an article, chosen without a person: which sites to search and which result to take. Pure code,
// the pictures card does the searching and copying.

export type PictureSource = 'ai' | 'free' | 'mine';

/** Where the choice between AI pictures and free photos is remembered on this device. */
export const PICTURE_SOURCE_KEY = 'aich.pictureSource';

export const pictureSource = (saved: string | null): PictureSource =>
  saved === 'free' || saved === 'mine' ? saved : 'ai';

/** Sites with their own key have more and better photos; Openverse (no key) comes last. */
const ORDER = ['pexels', 'pixabay', 'openverse'];

export function providerOrder(providers: { id: string; available: boolean }[]): string[] {
  return ORDER.filter((id) => providers.some((p) => p.id === id && p.available));
}

const MIN_WIDTH = 1000;

/**
 * The first wide (landscape) photo at least 1000 pixels wide that this article does not use yet, else the first one
 * not used yet. `used` holds "site:id" keys.
 */
export function pickPhoto<
  T extends { id: string; provider: string; width: number | null; height: number | null },
>(found: T[], used: Set<string>): T | null {
  const fresh = found.filter((p) => !used.has(`${p.provider}:${p.id}`));
  const good = fresh.find(
    (p) => p.width !== null && p.height !== null && p.width >= MIN_WIDTH && p.width >= p.height,
  );
  return good ?? fresh[0] ?? null;
}

/**
 * Long searches often find nothing on the sites without a key, so a second search keeps the first two words (the
 * place or trade, which the search words start with). Never a single word, and no photo beats a wrong one.
 */
export function shorterSearches(words: string): string[] {
  const w = words.split(/\s+/).filter(Boolean);
  return [...new Set([w, w.slice(0, 2)].map((x) => x.join(' ')))].filter(Boolean);
}

const MAX_FAILED_SAVES_PER_SITE = 2;

/**
 * Finds one photo not used yet and saves it: the full search on every site first, then shorter searches. A site
 * that fails, or a photo that cannot be saved, is skipped; the error is only reported when nothing was saved.
 */
export async function takePhoto<
  T extends { id: string; provider: string; width: number | null; height: number | null },
  S,
>(
  order: string[],
  words: string,
  search: (provider: string, words: string) => Promise<T[]>,
  save: (photo: T) => Promise<S>,
  used: Set<string>,
): Promise<{ photo: T | null; saved?: S; error: unknown }> {
  let error: unknown = null;
  const failedSaves = new Map<string, number>();
  for (const q of shorterSearches(words)) {
    for (const provider of order) {
      // A site can refuse downloads from our server for a while: after two refusals the other sites are used.
      if ((failedSaves.get(provider) ?? 0) >= MAX_FAILED_SAVES_PER_SITE) continue;
      let found: T[];
      try {
        found = await search(provider, q);
      } catch (e) {
        error = e;
        continue;
      }
      for (let photo = pickPhoto(found, used); photo; photo = pickPhoto(found, used)) {
        used.add(`${photo.provider}:${photo.id}`);
        try {
          return { photo, saved: await save(photo), error: null };
        } catch (e) {
          error = e;
          const failed = (failedSaves.get(provider) ?? 0) + 1;
          failedSaves.set(provider, failed);
          if (failed >= MAX_FAILED_SAVES_PER_SITE) break;
        }
      }
    }
  }
  return { photo: null, error };
}
