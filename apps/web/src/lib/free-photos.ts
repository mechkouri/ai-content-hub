// Free photos for an article, chosen without a person: which sites to search and which result to take. Pure code,
// the pictures card does the searching and copying.

export type PictureSource = 'ai' | 'free';

/** Where the choice between AI pictures and free photos is remembered on this device. */
export const PICTURE_SOURCE_KEY = 'aich.pictureSource';

export const pictureSource = (saved: string | null): PictureSource =>
  saved === 'free' ? 'free' : 'ai';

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
 * Searches the sites in turn until one gives a photo not used yet. A site that fails is skipped; its error is
 * only reported when no site gave a photo.
 */
export async function findPhoto<
  T extends { id: string; provider: string; width: number | null; height: number | null },
>(
  order: string[],
  search: (provider: string) => Promise<T[]>,
  used: Set<string>,
): Promise<{ photo: T | null; error: unknown }> {
  let error: unknown = null;
  for (const provider of order) {
    try {
      const photo = pickPhoto(await search(provider), used);
      if (photo) return { photo, error: null };
    } catch (e) {
      error = e;
    }
  }
  return { photo: null, error };
}
