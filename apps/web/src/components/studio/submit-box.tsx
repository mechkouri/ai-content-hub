'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiFetch, AutoQueueResult, Channel, PublishQueued } from '@/lib/api';
import { nextHour, toLocalInput } from '@/lib/calendar';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { dateProblem, providersFor, skipAlreadyPosted, submitSteps } from '@/lib/submit-plan';

/**
 * One button for the whole way: submit, approve, then publish now or on a date.
 * Only for people who may approve and publish; everyone else keeps the usual review steps.
 */
export function SubmitBox({
  orgId,
  base,
  kind,
  approvalStatus,
  blocked,
  onDone,
}: {
  orgId: string;
  /** `/organizations/:org/content/:id` */
  base: string;
  kind: string;
  approvalStatus: string;
  /** Unsaved changes or problems that must be fixed first, in words. */
  blocked: string;
  onDone: () => void | Promise<void>;
}) {
  const { t } = useI18n();
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [when, setWhen] = useState<'now' | 'date'>('now');
  const [value, setValue] = useState(() => toLocalInput(nextHour()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [done, setDone] = useState('');

  useEffect(() => {
    apiFetch<Channel[]>(`/organizations/${orgId}/channels`)
      .then((all) => {
        const ok = all.filter(
          (c) => c.status === 'CONNECTED' && providersFor(kind).includes(c.provider),
        );
        setChannels(ok);
        // The only choice is already made.
        if (ok.length === 1) setChosen(new Set([ok[0].id]));
      })
      .catch((e) => setError(describeError(e)));
  }, [orgId, kind]);

  const dateIssue = when === 'date' ? dateProblem(value) : null;

  async function go() {
    setBusy(true);
    setError('');
    setProblems([]);
    setDone('');
    const post = (path: string, body: object = {}) =>
      apiFetch<Record<string, unknown>>(`${base}/${path}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
    try {
      let alreadyPosted: string[] = [];
      for (const step of submitSteps(approvalStatus, when)) {
        if (step === 'submit') await post('submit');
        else if (step === 'approve') await post('approve');
        else if (step === 'schedule') {
          const res = (await post('schedule', {
            scheduledFor: new Date(value).toISOString(),
          })) as { auto?: AutoQueueResult };
          alreadyPosted = res.auto?.queued ?? [];
        } else {
          const picked = (channels ?? []).filter((c) => chosen.has(c.id));
          const ids = skipAlreadyPosted(picked, alreadyPosted);
          if (ids.length) {
            await apiFetch<PublishQueued>(`/organizations/${orgId}/publishing/jobs`, {
              method: 'POST',
              body: JSON.stringify({
                contentId: base.split('/').pop(),
                channelIds: ids,
                when: when === 'now' ? 'now' : 'scheduled',
              }),
            });
          }
        }
      }
      setDone(
        when === 'now'
          ? t('sub.doneNow')
          : t('sub.doneDate', { date: new Date(value).toLocaleString() }),
      );
      await onDone();
    } catch (e) {
      setError(describeError(e));
      const body = (e as { body?: { errors?: string[] } }).body;
      if (body?.errors) setProblems(body.errors);
      // Part of the way may have been done: show the real state.
      await onDone();
    }
    setBusy(false);
  }

  const noChannel = channels !== null && channels.length === 0;
  const ready = !blocked && !dateIssue && chosen.size > 0;

  return (
    <section className="card space-y-3 border-brand/30 p-4">
      <div>
        <h2 className="text-sm font-display text-base font-semibold">{t('sub.title')}</h2>
        <p className="mt-0.5 text-xs text-muted">{t('sub.hint')}</p>
      </div>
      {noChannel ? (
        <p className="text-xs text-muted">
          {t('sub.noChannel')}{' '}
          <Link href="/channels" className="font-semibold text-brand">
            {t('sub.goChannels')}
          </Link>
        </p>
      ) : (
        <>
          <fieldset className="space-y-1">
            <legend className="text-xs font-semibold text-slate-600">{t('pub.publishTo')}</legend>
            {(channels ?? []).map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={chosen.has(c.id)}
                  onChange={(e) => {
                    const next = new Set(chosen);
                    if (e.target.checked) next.add(c.id);
                    else next.delete(c.id);
                    setChosen(next);
                  }}
                />
                <span className="truncate">{c.name}</span>
                <span className="text-[11px] text-slate-400">{t(`provider.${c.provider}`)}</span>
              </label>
            ))}
          </fieldset>
          <fieldset className="space-y-1 text-sm">
            <legend className="text-xs font-semibold text-slate-600">{t('pub.when')}</legend>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="submit-when"
                checked={when === 'now'}
                onChange={() => setWhen('now')}
                disabled={busy}
              />
              {t('pub.now')}
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="submit-when"
                checked={when === 'date'}
                onChange={() => setWhen('date')}
                disabled={busy}
              />
              {t('sub.onDate')}
            </label>
            {when === 'date' && (
              <>
                <input
                  type="datetime-local"
                  className="input"
                  value={value}
                  min={toLocalInput(new Date())}
                  onChange={(e) => setValue(e.target.value)}
                  disabled={busy}
                  aria-label={t('schedule.dateTime')}
                />
                {dateIssue && (
                  <p className="text-xs text-danger-ink">
                    {dateIssue === 'past' ? t('sub.pastDate') : t('sub.missingDate')}
                  </p>
                )}
              </>
            )}
          </fieldset>
          <button className="btn-primary w-full" onClick={go} disabled={busy || !ready}>
            {busy ? t('sub.working') : t('sub.go')}
          </button>
          {blocked && <p className="text-[11px] text-amber-700">{blocked}</p>}
          {!blocked && chosen.size === 0 && channels !== null && (
            <p className="text-[11px] text-slate-500">{t('sub.pickChannel')}</p>
          )}
        </>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-danger-soft p-2.5 text-xs text-danger-ink">
          <p className="font-semibold">{error}</p>
          {problems.length > 0 && (
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {done && <p className="rounded-lg bg-ok-soft p-2.5 text-xs text-ok-ink">{done}</p>}
    </section>
  );
}
