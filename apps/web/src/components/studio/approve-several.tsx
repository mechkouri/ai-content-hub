'use client';

import Link from 'next/link';
import { useState } from 'react';
import { apiFetch, ContentSummary } from '@/lib/api';
import { approveSteps } from '@/lib/approve-several';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';

/** Approve several clean pieces together. Nothing is ticked for you: each one is your choice. */
export function ApproveSeveral({
  orgId,
  role,
  items,
  onChanged,
}: {
  orgId: string;
  role: string | null;
  items: ContentSummary[];
  onChanged: () => void | Promise<void>;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(0);
  const chosen = items.filter((p) => picked.includes(p.id));

  async function approve() {
    setBusy(true);
    setError('');
    setDone(0);
    let count = 0;
    try {
      // One after the other, so a refusal stops the rest.
      for (const p of chosen) {
        for (const step of approveSteps(role, p)) {
          await apiFetch(`/organizations/${orgId}/content/${p.id}/${step}`, {
            method: 'POST',
            body: JSON.stringify({}),
          });
        }
        count += 1;
      }
      setOpen(false);
    } catch (e) {
      setError(describeError(e));
    }
    setDone(count);
    setPicked([]);
    await onChanged();
    setBusy(false);
  }

  if (!items.length && !done && !error) return null;

  return (
    <div className="mb-3 space-y-2 text-sm">
      {done > 0 && (
        <p role="status" className="rounded-lg bg-green-50 p-3 text-green-800">
          {t('many.done', { n: done })}{' '}
          <Link href="/calendar" className="font-semibold underline">
            {t('nav.calendar')}
          </Link>
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-danger-soft p-3 text-danger-ink">
          {error}
        </p>
      )}
      {items.length > 0 && !open && (
        <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(true)}>
          {t('many.open', { n: items.length })}
        </button>
      )}
      {items.length > 0 && open && (
        <div className="space-y-2 rounded-lg border border-line bg-surface-sub p-3">
          <p className="text-xs text-slate-600">{t('many.hint')}</p>
          <label className="flex items-center gap-2 font-semibold">
            <input
              type="checkbox"
              checked={chosen.length === items.length}
              disabled={busy}
              onChange={(e) => setPicked(e.target.checked ? items.map((p) => p.id) : [])}
            />
            {t('many.all')}
          </label>
          <ul className="max-h-64 space-y-1 overflow-y-auto">
            {items.map((p) => (
              <li key={p.id} className="flex items-center gap-2">
                <input
                  id={`approve-${p.id}`}
                  type="checkbox"
                  checked={picked.includes(p.id)}
                  disabled={busy}
                  onChange={(e) =>
                    setPicked((ids) =>
                      e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id),
                    )
                  }
                />
                <label htmlFor={`approve-${p.id}`} className="min-w-0 flex-1 truncate" dir="auto">
                  {t(`kind.${p.kind}`)} · {p.title}
                </label>
                <Link href={`/studio/${p.id}`} className="shrink-0 text-xs text-brand underline">
                  {t('many.read')}
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-primary btn-sm"
              disabled={busy || !chosen.length}
              onClick={approve}
            >
              {t('many.approve', { n: chosen.length })}
            </button>
            <button
              type="button"
              className="btn-ghost btn-sm"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
