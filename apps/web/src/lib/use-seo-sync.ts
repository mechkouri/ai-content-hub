'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from './api';
import { Remote, saveSeo, SeoKey, syncSeo } from './seo-sync';

const account = (orgId: string): Remote => ({
  list: () => apiFetch(`/organizations/${orgId}/seo/saved`),
  put: (key, value) =>
    apiFetch(`/organizations/${orgId}/seo/saved`, {
      method: 'PUT',
      body: JSON.stringify({ key, value }),
    }),
});

/** Saves one entry here and on the account. */
export const keepSeo = (orgId: string, key: SeoKey, value: unknown) =>
  saveSeo(orgId, key, JSON.stringify(value), localStorage, account(orgId));

/** A number that goes up when newer data arrived from the account. */
export function useSeoSync(orgId: string | null | undefined) {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!orgId) return;
    let stale = false;
    void syncSeo(orgId, localStorage, account(orgId)).then((changed) => {
      if (changed && !stale) setVersion((v) => v + 1);
    });
    return () => {
      stale = true;
    };
  }, [orgId]);
  return version;
}
