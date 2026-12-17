'use client';

import { Check } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';

/** For people who post by hand: keeps what is already out separate from what is still waiting. */
export function PostedBox({
  base,
  postedAt,
  onChanged,
}: {
  base: string;
  postedAt: string | null;
  onChanged: () => void | Promise<void>;
}) {
  const { t, dateLocale } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function mark(posted: boolean) {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`${base}/posted`, { method: 'POST', body: JSON.stringify({ posted }) });
      await onChanged();
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  return (
    <div className="space-y-2">
      {postedAt ? (
        <p className="flex items-center gap-1 text-sm">
          <Check size={14} aria-hidden />
          {t('posted.on', { date: new Date(postedAt).toLocaleDateString(dateLocale) })}
        </p>
      ) : (
        <p className="text-xs text-muted">{t('posted.hint')}</p>
      )}
      <button
        type="button"
        className="btn-ghost btn-sm w-full"
        disabled={busy}
        onClick={() => mark(!postedAt)}
      >
        {t(postedAt ? 'posted.undo' : 'posted.mark')}
      </button>
      {error && <p className="text-xs text-danger-ink">{error}</p>}
    </div>
  );
}
