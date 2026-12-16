'use client';

import { useEffect, useState } from 'react';
import { localKey } from './seo-sync';
import { keepSeo } from './use-seo-sync';
import { addWritten, readWritten, writtenKey } from './written';

/** A written result that is still there after leaving the page, here and on another computer. */
export function useWritten<T>(
  orgId: string,
  kind: 'title' | 'heading' | 'faq' | 'links',
  url: string,
  locale: string,
  keyword?: string,
) {
  const key = writtenKey(kind, url, locale, keyword);
  const [result, setResult] = useState<T | null>(null);
  const stored = () => {
    try {
      return localStorage.getItem(localKey(orgId, 'written'));
    } catch {
      return null;
    }
  };

  useEffect(() => {
    setResult(readWritten(stored(), key) as T | null);
  }, [orgId, key]);

  function keep(value: T) {
    setResult(value);
    void keepSeo(orgId, 'written', addWritten(stored(), key, value));
  }

  return [result, keep] as const;
}
