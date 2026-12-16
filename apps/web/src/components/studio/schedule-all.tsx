'use client';

import { useState } from 'react';
import { apiFetch, AutoQueueResult, ContentSummary } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { spreadDates } from '@/lib/spread-dates';

/** Gives every waiting piece its own day, after showing which day each one gets. */
export function ScheduleAll({
  orgId,
  items,
  onChanged,
}: {
  orgId: string;
  items: ContentSummary[];
  onChanged: () => void | Promise<void>;
}) {
  const { t, dateLocale } = useI18n();
  const [time, setTime] = useState('09:00');
  const [taken, setTaken] = useState<Date[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notes, setNotes] = useState<string[]>([]);
  const base = `/organizations/${orgId}/content`;
  const dates = taken ? spreadDates(items.length, taken, time, new Date()) : [];

  async function preview() {
    setBusy(true);
    setError('');
    setNotes([]);
    try {
      const planned = await apiFetch<ContentSummary[]>(
        `${base}?scheduledFrom=${encodeURIComponent(new Date().toISOString())}`,
      );
      setTaken(planned.map((p) => new Date(p.scheduledFor!)));
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  async function confirm() {
    setBusy(true);
    setError('');
    const said: string[] = [];
    try {
      // One after the other, so a refusal stops the rest.
      for (const [i, item] of items.entries()) {
        const res = await apiFetch<{ auto?: AutoQueueResult }>(`${base}/${item.id}/schedule`, {
          method: 'POST',
          body: JSON.stringify({ scheduledFor: dates[i].toISOString() }),
        });
        if (res.auto?.queued.length)
          said.push(t('schedule.autoPosted', { channels: res.auto.queued.join(', ') }));
        for (const s of res.auto?.skipped ?? [])
          said.push(t('schedule.skipped', { channel: s.channel, reason: s.reason }));
      }
      setTaken(null);
    } catch (e) {
      setError(describeError(e));
      setTaken(null);
    }
    setNotes([...new Set(said)]);
    await onChanged();
    setBusy(false);
  }

  return (
    <div className="mt-2 space-y-2 text-sm">
      {items.length > 1 && !taken && (
        <button type="button" className="btn-ghost btn-sm w-full" disabled={busy} onClick={preview}>
          {t('all.schedule', { count: items.length })}
        </button>
      )}
      {items.length > 1 && taken && (
        <div className="space-y-2 rounded-lg border border-line bg-surface-sub p-2.5">
          <label className="flex items-center gap-2">
            {t('all.time')}
            <input
              type="time"
              className="input"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              disabled={busy}
            />
          </label>
          <ol className="space-y-1 text-xs">
            {dates.map((d, i) => (
              <li key={items[i].id} className="flex justify-between gap-2">
                <span className="truncate" dir="auto">
                  {items[i].title}
                </span>
                <span className="shrink-0 font-semibold">
                  {d.toLocaleDateString(dateLocale, {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  })}
                </span>
              </li>
            ))}
          </ol>
          <p className="text-[11px] text-muted">{t('schedule.hint')}</p>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-primary btn-sm flex-1"
              disabled={busy || !dates.length}
              onClick={confirm}
            >
              {t('all.confirm')}
            </button>
            <button
              type="button"
              className="btn-ghost btn-sm"
              disabled={busy}
              onClick={() => setTaken(null)}
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      )}
      {error && <p className="text-xs text-danger-ink">{error}</p>}
      {notes.map((n) => (
        <p key={n} className="text-xs text-slate-600">
          {n}
        </p>
      ))}
    </div>
  );
}
