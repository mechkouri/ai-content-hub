'use client';

import { Download } from 'lucide-react';
import { useState } from 'react';
import { apiFetch, ContentDetail, ContentSummary } from '@/lib/api';
import { PackedPiece, readyZip } from '@/lib/download-ready';
import { describeError } from '@/lib/errors';
import { useT } from '@/lib/i18n';

export function DownloadReady({ orgId, items }: { orgId: string; items: ContentSummary[] }) {
  const t = useT();
  const [done, setDone] = useState<number | null>(null);
  const [error, setError] = useState('');

  if (!items.length) return null;

  async function download() {
    setError('');
    setDone(0);
    try {
      const packed: PackedPiece[] = [];
      // one at a time: the free server answers slowly to many requests at once
      for (const item of items) {
        const { piece } = await apiFetch<ContentDetail>(
          `/organizations/${orgId}/content/${item.id}`,
        );
        packed.push(piece);
        setDone(packed.length);
      }
      const url = URL.createObjectURL(
        new Blob([readyZip(packed) as BlobPart], { type: 'application/zip' }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ready-texts.zip';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(describeError(e));
    }
    setDone(null);
  }

  return (
    <div className="mb-3 space-y-1">
      <button
        type="button"
        className="btn-ghost btn-sm"
        disabled={done !== null}
        onClick={download}
      >
        <Download size={14} aria-hidden />
        {done === null
          ? t('ready.download', { n: items.length })
          : t('ready.working', { n: done, total: items.length })}
      </button>
      <p className="text-xs text-muted">{t('ready.hint')}</p>
      {error && <p className="text-xs text-danger-ink">{error}</p>}
    </div>
  );
}
