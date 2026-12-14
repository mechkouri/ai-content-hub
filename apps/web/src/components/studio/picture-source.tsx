'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PICTURE_SOURCE_KEY, PictureSource, pictureSource } from '@/lib/free-photos';
import { useI18n } from '@/lib/i18n';

/**
 * AI pictures or free photos, remembered on this device. Null until the page is open (the server does not know it).
 */
export function usePictureSource() {
  const [source, setState] = useState<PictureSource | null>(null);
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(PICTURE_SOURCE_KEY);
    } catch {
      /* private mode: AI pictures */
    }
    setState(pictureSource(saved));
  }, []);
  const setSource = (s: PictureSource) => {
    setState(s);
    try {
      localStorage.setItem(PICTURE_SOURCE_KEY, s);
    } catch {
      /* not remembered, still used now */
    }
  };
  return [source, setSource] as const;
}

/** The two choices, on the create page and on an article that has no pictures yet. */
export function PictureSourceChoice({
  name,
  source,
  onChange,
  disabled,
}: {
  name: string;
  source: PictureSource | null;
  onChange: (s: PictureSource) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  return (
    <fieldset className="space-y-1.5" disabled={disabled}>
      <legend className="text-xs font-semibold">{t('ap.source')}</legend>
      {(['mine', 'free', 'ai'] as const).map((s) => (
        <label key={s} className="flex items-center gap-2 text-sm">
          <input type="radio" name={name} checked={source === s} onChange={() => onChange(s)} />
          {t(s === 'ai' ? 'ap.sourceAi' : s === 'free' ? 'ap.sourceFree' : 'ap.sourceMine')}
        </label>
      ))}
      {source === 'free' && <p className="text-[11px] text-muted">{t('ap.sourceFreeHint')}</p>}
      {source === 'mine' && (
        <p className="text-[11px] text-muted">
          {t('ap.sourceMineHint')}{' '}
          <Link href="/media" target="_blank" className="font-semibold text-brand underline">
            {t('ap.addMine')} ↗
          </Link>
        </p>
      )}
    </fieldset>
  );
}
