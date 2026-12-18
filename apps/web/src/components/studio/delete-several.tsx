'use client';

import { useState } from 'react';
import { apiFetch, ContentSummary } from '@/lib/api';
import { deletable, removeAll } from '@/lib/delete-several';
import { useI18n } from '@/lib/i18n';

/** Pick drafts you do not need and delete them together. Nothing is ticked for you. */
export function DeleteSeveral({
  orgId,
  items,
  onChanged,
}: {
  orgId: string;
  items: ContentSummary[];
  onChanged: () => void | Promise<void>;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const list = deletable(items);
  const chosen = list.filter((p) => picked.includes(p.id));

  async function run() {
    if (!window.confirm(t('del.confirm', { n: chosen.length }))) return;
    setBusy(true);
    const out = await removeAll(
      chosen.map((p) => p.id),
      (id) => apiFetch(`/organizations/${orgId}/content/${id}`, { method: 'DELETE' }),
    );
    setMessage(
      out.failed.length
        ? t('del.partial', { n: out.removed.length, m: out.failed.length })
        : t('del.done', { n: out.removed.length }),
    );
    setPicked([]);
    setOpen(out.failed.length > 0);
    await onChanged();
    setBusy(false);
  }

  if (!list.length && !message) return null;

  return (
    <div className="mb-3 space-y-2 text-sm">
      {message && (
        <p role="status" className="rounded-lg bg-green-50 p-3 text-green-800">
          {message}
        </p>
      )}
      {list.length > 0 && !open && (
        <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(true)}>
          {t('del.open')}
        </button>
      )}
      {list.length > 0 && open && (
        <div className="space-y-2 rounded-lg border border-line bg-surface-sub p-3">
          <p className="text-xs text-slate-600">{t('del.hint')}</p>
          <label className="flex items-center gap-2 font-semibold">
            <input
              type="checkbox"
              checked={chosen.length === list.length}
              disabled={busy}
              onChange={(e) => setPicked(e.target.checked ? list.map((p) => p.id) : [])}
            />
            {t('many.all')}
          </label>
          <ul className="max-h-64 space-y-1 overflow-y-auto">
            {list.map((p) => (
              <li key={p.id} className="flex items-center gap-2">
                <input
                  id={`del-${p.id}`}
                  type="checkbox"
                  checked={picked.includes(p.id)}
                  disabled={busy}
                  onChange={(e) =>
                    setPicked((ids) =>
                      e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id),
                    )
                  }
                />
                <label htmlFor={`del-${p.id}`} className="min-w-0 flex-1 truncate" dir="auto">
                  {t(`kind.${p.kind}`)} · {p.title}
                </label>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-danger btn-sm"
              disabled={busy || !chosen.length}
              onClick={run}
            >
              {t('del.go', { n: chosen.length })}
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
