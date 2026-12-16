/**
 * The SEO page reads from the browser. This keeps that copy and the account's copy the same, so the data is
 * there on another computer too. A change that could not be sent stays marked and is sent the next time.
 */
export const SEO_KEYS = [
  'searches.google',
  'searches.bing',
  'searches.google.changed',
  'searches.bing.changed',
  'siteReport',
  'seoPlan',
  'written',
] as const;
export type SeoKey = (typeof SEO_KEYS)[number];

export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface Remote {
  list(): Promise<Partial<Record<SeoKey, { value: string; at: string }>>>;
  put(key: SeoKey, value: string): Promise<{ at: string }>;
}

export function localKey(orgId: string, key: SeoKey) {
  const [kind, ...rest] = key.split('.');
  return kind === 'searches' ? `aich.searches.${orgId}.${rest.join('.')}` : `aich.${key}.${orgId}`;
}

/** For each entry, the account time of the copy held here; empty when it still has to be sent. */
function marks(orgId: string, store: Store) {
  const at = `aich.seoAt.${orgId}`;
  const read = (): Partial<Record<SeoKey, string>> => {
    try {
      return JSON.parse(store.getItem(at) ?? '{}') ?? {};
    } catch {
      return {};
    }
  };
  return {
    read,
    set: (key: SeoKey, value: string) => {
      store.setItem(at, JSON.stringify({ ...read(), [key]: value }));
    },
  };
}

async function send(orgId: string, key: SeoKey, text: string, store: Store, remote: Remote) {
  const { at } = await remote.put(key, text);
  // Changed again while it was travelling: the newer text still has to go.
  if (store.getItem(localKey(orgId, key)) === text) marks(orgId, store).set(key, at);
}

export async function saveSeo(
  orgId: string,
  key: SeoKey,
  text: string,
  store: Store,
  remote: Remote,
) {
  try {
    store.setItem(localKey(orgId, key), text);
    marks(orgId, store).set(key, '');
    await send(orgId, key, text, store, remote);
  } catch {
    /* offline or full: the page keeps working, and the next sync tries again */
  }
}

/** True when something newer arrived from the account, so the page should read again. */
export async function syncSeo(orgId: string, store: Store, remote: Remote) {
  let changed = false;
  try {
    const theirs = await remote.list();
    const mark = marks(orgId, store);
    for (const key of SEO_KEYS) {
      const mine = store.getItem(localKey(orgId, key));
      const held = mark.read()[key];
      const there = theirs[key];
      if (mine !== null && (held === '' || !there)) {
        await send(orgId, key, mine, store, remote);
      } else if (there && there.at !== held) {
        store.setItem(localKey(orgId, key), there.value);
        mark.set(key, there.at);
        changed = changed || there.value !== mine;
      }
    }
  } catch {
    /* the browser copy is used until the account can be reached */
  }
  return changed;
}
