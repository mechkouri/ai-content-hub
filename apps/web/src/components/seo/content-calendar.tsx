'use client';

import Link from 'next/link';
import { ChangeEvent, useCallback, useEffect, useState } from 'react';
import { apiFetch, CONTENT_KINDS, Lang } from '@/lib/api';
import {
  CalendarRow,
  emptyRow,
  MAX_ROWS,
  parseCsv,
  Rhythm,
  RHYTHMS,
  rowsFromSheet,
  spreadDates,
  templateCsv,
  calendarCsv,
  countKey,
  localIsoDate,
} from '@/lib/calendar-table';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { MessageKey } from '@/lib/i18n/messages';
import { SeoPlan, weeklyItems } from '@/lib/seo-plan';

type Social = 'INSTAGRAM' | 'FACEBOOK' | 'LINKEDIN';
const SOCIAL: Social[] = ['FACEBOOK', 'LINKEDIN', 'INSTAGRAM'];
const ICON = Object.fromEntries(CONTENT_KINDS.map((k) => [k.id, k.icon]));

type Row = CalendarRow & {
  status?: 'pending' | 'done' | 'failed';
  contentId?: string;
  social?: Social[];
  posts?: { kind: Social; id: string }[];
  postsFailed?: Social[];
  autoApprove?: boolean;
  cover?: boolean;
  /** UTC time of day set by the blog plan automation. */
  time?: string;
  approval?: 'approved' | 'held';
};

interface Saved {
  enabled: boolean;
  nextRunAt: string;
  lastError: string | null;
  sourceId: string;
  items: (Partial<Row> & { title: string })[];
}

const COLUMNS = ['date', 'keyword', 'title', 'metaTitle', 'metaDescription'] as const;
const WIDTHS = ['w-36', 'w-40', 'w-56', 'w-48', 'w-72'];

/**
 * The content calendar: one row per article, filled from the strategies or from the person's own file, edited here,
 * then written as a draft on its date. Nothing is published without approval.
 */
export function ContentCalendar({
  orgId,
  plan,
  language,
  documents,
  documentId,
  canWrite,
}: {
  orgId: string;
  plan: SeoPlan | null;
  language: Lang;
  documents: { id: string; title: string }[];
  documentId: string;
  canWrite: boolean;
}) {
  const { t, dateLocale, locale } = useI18n();
  const url = `/organizations/${orgId}/article-plan`;
  const [saved, setSaved] = useState<Saved | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [chosen, setChosen] = useState('');
  const [start, setStart] = useState(() => localIsoDate(new Date()));
  const [rhythm, setRhythm] = useState<Rhythm>('three');
  const [social, setSocial] = useState<Social[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const sourceId = chosen || saved?.sourceId || documentId;
  const column = (c: (typeof COLUMNS)[number]) => t(`cal.${c}` as MessageKey);

  const load = useCallback(() => {
    apiFetch<{ plan: Saved | null }>(url)
      .then((r) => {
        setSaved(r.plan);
        if (!r.plan) return;
        setRows(r.plan.items.map((i) => ({ ...emptyRow(), ...i })));
        // The posts chosen last time, as saved on the rows still to write.
        const next = r.plan.items.find((i) => i.status === 'pending') ?? r.plan.items[0];
        setSocial(next?.social ?? []);
      })
      .catch((e) => setError(describeError(e)));
  }, [url]);
  useEffect(load, [load]);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await work();
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  const change = (index: number, key: keyof CalendarRow, value: string) =>
    setRows((all) => all.map((r, i) => (i === index ? { ...r, [key]: value } : r)));

  /** New dates for what is not written yet. */
  const redate = (all: Row[]) => [
    ...all.filter((r) => r.status === 'done'),
    ...spreadDates(
      all.filter((r) => r.status !== 'done'),
      start,
      rhythm,
    ),
  ];

  function fromStrategies() {
    if (!plan) return;
    const have = new Set(rows.map((r) => r.title));
    const added = weeklyItems(plan)
      .filter((i) => !have.has(i.title))
      .map((i) => ({ ...emptyRow(), ...i }));
    setRows(redate([...rows, ...added].slice(0, MAX_ROWS)));
  }

  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await run(async () => {
      let sheet: unknown[][];
      try {
        sheet = /\.xlsx$/i.test(file.name)
          ? await (await import('read-excel-file/browser')).readSheet(file)
          : parseCsv(await file.text());
      } catch {
        return setError(t('cal.badFile'));
      }
      const found = rowsFromSheet(sheet);
      if (!found?.length) return setError(t('cal.badFile'));
      // Rows without a date get one from the rhythm; the file's own dates win.
      const dated = spreadDates(found, start, rhythm);
      setRows((all) =>
        [...all, ...found.map((r, i) => (r.date ? r : dated[i]))].slice(0, MAX_ROWS),
      );
      setMessage(t(countKey('cal.imported', found.length), { n: found.length }));
    });
  }

  /** Our own template, or the table as it is now. */
  function download(withRows: boolean) {
    const headers = COLUMNS.map(column);
    const separator = locale === 'en' ? ',' : ';';
    const csv = withRows ? calendarCsv(headers, rows, separator) : templateCsv(headers, separator);
    const href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = href;
    a.download = withRows ? 'my-content-calendar.csv' : 'content-calendar.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  const missing = rows
    .map((r, i) => ({ r, i }))
    .filter(
      ({ r }) =>
        r.status !== 'done' &&
        r.title.trim().length >= 3 &&
        (!r.keyword || !r.metaTitle || !r.metaDescription),
    )
    .slice(0, 30);

  const suggest = () =>
    run(async () => {
      const out = await apiFetch<{ rows: Partial<CalendarRow>[] }>(`${url}/suggest`, {
        method: 'POST',
        body: JSON.stringify({ language, titles: missing.map(({ r }) => r.title.trim()) }),
      });
      // Only empty cells are filled, so nothing typed is replaced.
      setRows((all) =>
        all.map((r, i) => {
          const idea = out.rows[missing.findIndex((m) => m.i === i)];
          return idea
            ? {
                ...r,
                keyword: r.keyword || idea.keyword || '',
                metaTitle: r.metaTitle || idea.metaTitle || '',
                metaDescription: r.metaDescription || idea.metaDescription || '',
              }
            : r;
        }),
      );
    });

  const ready = rows.filter((r) => r.title.trim().length >= 3);
  const confirm = () =>
    run(async () => {
      await apiFetch(url, {
        method: 'PUT',
        body: JSON.stringify({
          sourceId,
          language,
          items: ready.map((r) => ({
            title: r.title.trim(),
            instructions: r.instructions ?? '',
            keyword: r.keyword.trim() || undefined,
            metaTitle: r.metaTitle.trim() || undefined,
            metaDescription: r.metaDescription.trim() || undefined,
            date: r.date || undefined,
            // A document deleted since then falls back to the calendar's one.
            sourceId: documents.find((d) => d.id === r.sourceId)?.id,
            social: r.social?.length ? r.social : social.length ? social : undefined,
            // Set by the blog plan automation: saving the table must not turn it off.
            autoApprove: r.autoApprove || undefined,
            cover: r.cover || undefined,
            time: r.time || undefined,
          })),
        }),
      });
      load();
      setMessage(t('cal.confirmed'));
    });

  const send = (method: 'PATCH' | 'DELETE', body?: object) =>
    run(async () => {
      await apiFetch(url, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
      if (method === 'DELETE') setRows([]);
      load();
    });

  if (!canWrite && !saved) return null;

  return (
    <section className="card space-y-3 p-6">
      <h2 className="font-display text-lg font-semibold">{t('cal.heading')}</h2>
      <p className="text-xs text-muted">{t('cal.hint')}</p>

      {saved && (
        <p className="text-sm font-semibold">
          {saved.enabled
            ? t('weekly.next', { date: new Date(saved.nextRunAt).toLocaleDateString(dateLocale) })
            : t('weekly.stopped')}
        </p>
      )}
      {saved?.lastError && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          {describeError(new Error(saved.lastError))}
        </p>
      )}

      {canWrite && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-ghost btn-sm"
            disabled={busy || !plan}
            onClick={fromStrategies}
          >
            {t('cal.fromStrategies')}
          </button>
          <label className="btn-ghost btn-sm cursor-pointer">
            {t('cal.upload')}
            <input type="file" accept=".xlsx,.csv" className="sr-only" onChange={upload} />
          </label>
          <button type="button" className="btn-ghost btn-sm" onClick={() => download(false)}>
            {t('cal.template')}
          </button>
          {rows.length > 0 && (
            <button type="button" className="btn-ghost btn-sm" onClick={() => download(true)}>
              {t('cal.export')}
            </button>
          )}
          <button
            type="button"
            className="btn-ghost btn-sm"
            disabled={rows.length >= MAX_ROWS}
            onClick={() => setRows((all) => [...all, emptyRow()])}
          >
            {t('cal.addRow')}
          </button>
          <button
            type="button"
            className="btn-ghost btn-sm"
            disabled={busy || !missing.length}
            onClick={suggest}
          >
            {t('cal.suggest')}
          </button>
        </div>
      )}

      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="text-xs">
            <thead>
              <tr>
                {COLUMNS.map((c) => (
                  <th key={c} className="p-1 text-start font-semibold">
                    {column(c)}
                  </th>
                ))}
                <th className="p-1 text-start font-semibold">{t('cal.rowDocument')}</th>
                <th className="p-1 text-start font-semibold">{t('cal.status')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {COLUMNS.map((c, n) => (
                    <td key={c} className="p-1">
                      <input
                        className={`input ${WIDTHS[n]}`}
                        type={c === 'date' ? 'date' : 'text'}
                        dir={c === 'date' ? 'ltr' : 'auto'}
                        maxLength={c === 'keyword' ? 80 : c === 'metaDescription' ? 200 : 150}
                        aria-label={`${column(c)} ${i + 1}`}
                        value={r[c]}
                        disabled={!canWrite || r.status === 'done'}
                        onChange={(e) => change(i, c, e.target.value)}
                      />
                    </td>
                  ))}
                  <td className="p-1">
                    <select
                      className="input w-48"
                      aria-label={`${t('cal.rowDocument')} ${i + 1}`}
                      value={r.sourceId ?? ''}
                      disabled={!canWrite || r.status === 'done'}
                      onChange={(e) => change(i, 'sourceId', e.target.value)}
                    >
                      <option value="">{t('cal.sameDocument')}</option>
                      {documents.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.title}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="whitespace-nowrap p-1">
                    {r.contentId ? (
                      <>
                        <Link href={`/studio/${r.contentId}`} className="text-brand underline">
                          {t('weekly.open')}
                        </Link>
                        {r.posts?.map((p) => (
                          <Link
                            key={p.id}
                            href={`/studio/${p.id}`}
                            className="ms-2"
                            title={t(`kind.${p.kind}` as MessageKey)}
                            aria-label={t(`kind.${p.kind}` as MessageKey)}
                          >
                            {ICON[p.kind]}
                          </Link>
                        ))}
                        {!!r.postsFailed?.length && (
                          <span className="ms-2 text-amber-800">
                            {t('cal.postFailed', {
                              kinds: r.postsFailed
                                .map((k) => t(`kind.${k}` as MessageKey))
                                .join(', '),
                            })}
                          </span>
                        )}
                      </>
                    ) : (
                      r.status === 'failed' && (
                        <span className="text-amber-800">{t('weekly.failed')}</span>
                      )
                    )}
                    {canWrite && (
                      <button
                        type="button"
                        className="ms-2 text-slate-500 underline"
                        onClick={() => setRows((all) => all.filter((_, x) => x !== i))}
                      >
                        {t('cal.removeRow')}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {canWrite && rows.length > 0 && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="block text-sm">
            <span className="font-semibold">{t('cal.start')}</span>
            <input
              type="date"
              className="input mt-1"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label className="block text-sm">
            <span className="font-semibold">{t('cal.rhythm')}</span>
            <select
              className="input mt-1"
              value={rhythm}
              onChange={(e) => setRhythm(e.target.value as Rhythm)}
            >
              {Object.keys(RHYTHMS).map((k) => (
                <option key={k} value={k}>
                  {t(`cal.${k}` as MessageKey)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn-ghost"
            disabled={!start}
            onClick={() => setRows(redate(rows))}
          >
            {t('cal.setDates')}
          </button>
          <label className="block min-w-0 text-sm">
            <span className="font-semibold">{t('weekly.document')}</span>
            <select
              className="input mt-1 max-w-xs"
              value={sourceId}
              onChange={(e) => setChosen(e.target.value)}
            >
              <option value="">{t('play.noDocument')}</option>
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="text-sm">
            <legend className="font-semibold">{t('cal.posts')}</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {SOCIAL.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={social.includes(k)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                    social.includes(k)
                      ? 'border-brand bg-brand-soft text-brand-dark'
                      : 'border-line text-slate-600'
                  }`}
                  onClick={() =>
                    setSocial((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]))
                  }
                >
                  {ICON[k]} {t(`kind.${k}` as MessageKey)}
                </button>
              ))}
            </div>
            {social.length > 0 && <p className="mt-1 text-xs text-muted">{t('cal.postsHint')}</p>}
          </fieldset>
          <button
            type="button"
            className="btn-primary"
            disabled={busy || !sourceId || !ready.length}
            onClick={confirm}
          >
            {t(countKey('cal.confirm', ready.length), { n: ready.length })}
          </button>
        </div>
      )}

      {canWrite && saved && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-ghost btn-sm"
            disabled={busy}
            onClick={() => send('PATCH', { enabled: !saved.enabled })}
          >
            {t(saved.enabled ? 'weekly.pause' : 'weekly.resume')}
          </button>
          <button
            type="button"
            className="btn-ghost btn-sm"
            disabled={busy}
            onClick={() => send('DELETE')}
          >
            {t('weekly.remove')}
          </button>
          <button type="button" className="btn-ghost btn-sm" onClick={load}>
            {t('weekly.refresh')}
          </button>
        </div>
      )}
      {message && (
        <p role="status" className="text-sm text-ok-ink">
          {message}
        </p>
      )}
      {error && <p className="text-sm text-danger-ink">{error}</p>}
    </section>
  );
}
