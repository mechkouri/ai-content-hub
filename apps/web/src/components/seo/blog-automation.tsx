'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch, Channel, canManageChannels, Lang } from '@/lib/api';
import { useApp } from '@/lib/app-context';
import { planRows, SocialKind, tomorrow } from '@/lib/blog-automation';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { SeoPlan } from '@/lib/seo-plan';

interface SavedPlan {
  enabled: boolean;
  lastError: string | null;
  items: { status: 'pending' | 'done' | 'failed'; approval?: 'approved' | 'held' }[];
}
interface Rule {
  id: string;
  enabled: boolean;
  kinds: string[];
  mode: string;
  channelIds: string[];
}

const EVERY = [1, 2, 3, 7] as const;
const HOURS = Array.from({ length: 17 }, (_, i) => `${String(i + 6).padStart(2, '0')}:00`);
const NETWORKS: Record<SocialKind, string> = {
  FACEBOOK: 'Facebook',
  LINKEDIN: 'LinkedIn',
  INSTAGRAM: 'Instagram',
};
const browserZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

/**
 * Turns the blog plan into a schedule: one article written on each day of an interval from the verified facts,
 * checked automatically, approved when it passes, and published to the website by a workflow rule.
 */
export function BlogAutomation({
  plan,
  language,
  documents,
  documentId,
  written,
}: {
  plan: SeoPlan;
  language: Lang;
  documents: { id: string; title: string }[];
  documentId: string;
  written: (a: SeoPlan['articles'][number]) => unknown;
}) {
  const { t, dateLocale } = useI18n();
  const { currentOrgId, currentRole } = useApp();
  const orgId = currentOrgId ?? '';
  const url = `/organizations/${orgId}/article-plan`;
  const canRules = canManageChannels(currentRole);
  const [saved, setSaved] = useState<SavedPlan | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [everyDays, setEveryDays] = useState<number>(1);
  const [chosenDoc, setChosenDoc] = useState('');
  const [autoApprove, setAutoApprove] = useState(true);
  const [cover, setCover] = useState(true);
  const [publish, setPublish] = useState(false);
  const [channelId, setChannelId] = useState('');
  const [time, setTime] = useState('');
  const [skipWeekends, setSkipWeekends] = useState(false);
  const [social, setSocial] = useState<SocialKind[]>([]);
  const [networks, setNetworks] = useState<Channel[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const sourceId = chosenDoc || documentId;

  const load = useCallback(() => {
    if (!orgId) return;
    apiFetch<{ plan: SavedPlan | null }>(url)
      .then((r) => setSaved(r.plan))
      .catch(() => setSaved(null));
  }, [orgId, url]);
  useEffect(load, [load]);
  useEffect(() => {
    if (!orgId || !canRules) return;
    apiFetch<Channel[]>(`/organizations/${orgId}/channels`)
      .then((all) => {
        setNetworks(all.filter((c) => c.status === 'CONNECTED' && c.provider in NETWORKS));
        setChannels(
          all.filter(
            (c) =>
              c.status === 'CONNECTED' && (c.provider === 'WEBSITE' || c.provider === 'WORDPRESS'),
          ),
        );
      })
      .catch(() => {
        setChannels([]);
        setNetworks([]);
      });
  }, [orgId, canRules]);
  useEffect(() => {
    if (!channelId && channels[0]) setChannelId(channels[0].id);
  }, [channels, channelId]);

  const start = tomorrow(new Date());
  const rows = useMemo(
    () =>
      planRows(plan.articles, {
        start,
        everyDays,
        autoApprove,
        cover,
        social,
        time: time || undefined,
        offsetMinutes: new Date().getTimezoneOffset(),
        skipWeekends,
        written,
      }),
    [plan.articles, start, everyDays, autoApprove, cover, social, time, skipWeekends, written],
  );
  const pending = saved?.items.filter((i) => i.status === 'pending').length ?? 0;
  const counts = {
    pending,
    done: saved?.items.filter((i) => i.status === 'done').length ?? 0,
    approved: saved?.items.filter((i) => i.approval === 'approved').length ?? 0,
    held: saved?.items.filter((i) => i.approval === 'held').length ?? 0,
  };
  const when = new Date(`${start}T12:00:00Z`).toLocaleDateString(dateLocale, {
    day: 'numeric',
    month: 'long',
  });

  async function ensureRule() {
    const rules = await apiFetch<Rule[]>(`/organizations/${orgId}/automation-rules`);
    const has = rules.some(
      (r) =>
        r.enabled &&
        r.mode === 'now' &&
        (r.kinds.length === 0 || r.kinds.includes('ARTICLE')) &&
        r.channelIds.includes(channelId),
    );
    if (has) return;
    await apiFetch(`/organizations/${orgId}/automation-rules`, {
      method: 'POST',
      body: JSON.stringify({
        name: t('bauto.ruleName'),
        enabled: true,
        kinds: ['ARTICLE'],
        mode: 'now',
        slot: null,
        timezone: browserZone(),
        channelIds: [channelId],
      }),
    });
  }

  /** One rule publishes the approved posts of the chosen networks, each to its own connected account. */
  async function ensureSocialRule() {
    const wanted = networks.filter((c) => social.includes(c.provider as SocialKind));
    if (!wanted.length) return;
    const rules = await apiFetch<Rule[]>(`/organizations/${orgId}/automation-rules`);
    const covered = (c: Channel) =>
      rules.some(
        (r) =>
          r.enabled &&
          r.mode === 'now' &&
          (r.kinds.length === 0 || r.kinds.includes(c.provider)) &&
          r.channelIds.includes(c.id),
      );
    const missing = wanted.filter((c) => !covered(c));
    if (!missing.length) return;
    await apiFetch(`/organizations/${orgId}/automation-rules`, {
      method: 'POST',
      body: JSON.stringify({
        name: t('bauto.socialRuleName'),
        enabled: true,
        kinds: [...new Set(missing.map((c) => c.provider))],
        mode: 'now',
        slot: null,
        timezone: browserZone(),
        channelIds: missing.map((c) => c.id),
      }),
    });
  }

  async function startIt() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (publish && autoApprove && channelId) await ensureRule();
      if (autoApprove && social.length) await ensureSocialRule();
      await apiFetch(url, {
        method: 'PUT',
        body: JSON.stringify({ sourceId, language, items: rows }),
      });
      setMessage(t('bauto.started', { date: when }));
      load();
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  /** Starts the next article now. It takes a minute or two, so the status is read again a few times. */
  async function writeNow() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await apiFetch(`${url}/run-now`, { method: 'POST' });
      setMessage(t('bauto.writingNow'));
      for (let i = 1; i <= 8; i++) setTimeout(load, i * 20_000);
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  async function stopIt() {
    setBusy(true);
    setError('');
    try {
      await apiFetch(url, { method: 'PATCH', body: JSON.stringify({ enabled: false }) });
      setMessage(t('bauto.stopped'));
      load();
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  const ready = rows.length > 0 && !!sourceId && !busy;
  return (
    <section className="card space-y-3 p-6">
      <h2 className="font-display text-lg font-semibold">{t('bauto.title')}</h2>
      <p className="text-xs text-muted">{t('bauto.hint')}</p>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="font-semibold">{t('bauto.every')}</span>
          <select
            className="input mt-1"
            value={everyDays}
            onChange={(e) => setEveryDays(Number(e.target.value))}
            disabled={busy}
          >
            {EVERY.map((d) => (
              <option key={d} value={d}>
                {t(`bauto.every${d}` as 'bauto.every1')}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="font-semibold">{t('bauto.document')}</span>
          <select
            className="input mt-1"
            value={sourceId}
            onChange={(e) => setChosenDoc(e.target.value)}
            disabled={busy}
          >
            <option value="">{t('bauto.chooseDocument')}</option>
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="font-semibold">{t('bauto.time')}</span>
          <select
            className="input mt-1"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            disabled={busy}
          >
            <option value="">{t('bauto.timeMorning')}</option>
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
          <span className="block text-xs text-muted">{t('bauto.timeHint')}</span>
        </label>
        <label className="flex items-start gap-2 self-end pb-5 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={skipWeekends}
            onChange={(e) => setSkipWeekends(e.target.checked)}
            disabled={busy}
          />
          <span className="font-semibold">{t('bauto.weekends')}</span>
        </label>
      </div>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={autoApprove}
          onChange={(e) => setAutoApprove(e.target.checked)}
          disabled={busy}
        />
        <span>
          <span className="font-semibold">{t('bauto.check')}</span>
          <span className="block text-xs text-muted">{t('bauto.checkHint')}</span>
        </span>
      </label>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={cover}
          onChange={(e) => setCover(e.target.checked)}
          disabled={busy}
        />
        <span>
          <span className="font-semibold">{t('bauto.cover')}</span>
          <span className="block text-xs text-muted">{t('bauto.coverHint')}</span>
        </span>
      </label>

      {networks.length > 0 && (
        <fieldset className="space-y-1 text-sm" disabled={busy}>
          <legend className="font-semibold">{t('bauto.social')}</legend>
          <span className="block text-xs text-muted">{t('bauto.socialHint')}</span>
          <div className="flex flex-wrap gap-4 pt-1">
            {[...new Set(networks.map((c) => c.provider as SocialKind))].map((k) => (
              <label key={k} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={social.includes(k)}
                  onChange={(e) =>
                    setSocial((s) => (e.target.checked ? [...s, k] : s.filter((x) => x !== k)))
                  }
                />
                {NETWORKS[k]}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {canRules && (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={publish && autoApprove && channels.length > 0}
            onChange={(e) => setPublish(e.target.checked)}
            disabled={busy || !autoApprove || channels.length === 0}
          />
          <span>
            <span className="font-semibold">{t('bauto.publish')}</span>
            {channels.length > 0 ? (
              <select
                className="input mt-1 block"
                value={channelId}
                onChange={(e) => setChannelId(e.target.value)}
                disabled={busy || !publish}
                aria-label={t('bauto.publish')}
              >
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="block text-xs text-muted">{t('bauto.noChannel')}</span>
            )}
          </span>
        </label>
      )}

      <p className="rounded-lg bg-slate-50 p-3 text-sm" aria-live="polite">
        {rows.length
          ? t('bauto.summary', { n: rows.length, date: when, days: everyDays })
          : t('bauto.noIdeas')}
        {pending > 0 && ` ${t('bauto.replaces', { n: pending })}`}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-primary" disabled={!ready} onClick={startIt}>
          {busy ? t('common.loading') : t('bauto.start')}
        </button>
        {saved?.enabled && pending > 0 && (
          <button type="button" className="btn-ghost" disabled={busy} onClick={writeNow}>
            {t('bauto.writeNow')}
          </button>
        )}
        {saved?.enabled && (
          <button type="button" className="btn-ghost" disabled={busy} onClick={stopIt}>
            {t('bauto.stop')}
          </button>
        )}
        {!sourceId && <span className="text-xs text-muted">{t('bauto.needDocument')}</span>}
      </div>

      {saved && saved.items.length > 0 && (
        <p className="text-xs text-slate-700">
          {saved.enabled ? t('bauto.running') : t('bauto.paused')} {t('bauto.status', counts)}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm text-ok-ink">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger-ink">
          {error}
        </p>
      )}
    </section>
  );
}
