'use client';

import { useEffect, useState } from 'react';
import { apiBlob } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { createMediaCache } from '@/lib/media-cache';

// One copy of each picture for the whole app: going back to a page shows it at once.
const pictures = createMediaCache(
  apiBlob,
  (blob) => URL.createObjectURL(blob),
  (url) => URL.revokeObjectURL(url),
);

/** Loads a protected image with the auth header (plain <img> cannot send Bearer tokens). */
export function AuthImage({
  orgId,
  assetId,
  alt,
  className = '',
}: {
  orgId: string;
  assetId: string;
  alt: string;
  className?: string;
}) {
  const { t } = useI18n();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let gone = false;
    setUrl(null);
    setFailed(false);
    pictures
      .get(`/organizations/${orgId}/media/${assetId}/content`)
      .then((u) => !gone && setUrl(u))
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
    };
  }, [orgId, assetId]);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-slate-100 text-xs text-slate-400 ${className}`}
      >
        {t('common.unavailable')}
      </div>
    );
  }
  if (!url) return <div className={`animate-pulse bg-slate-100 ${className}`} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} className={className} />;
}
