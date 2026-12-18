'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  apiFetch,
  canWriteContent,
  CONTENT_KINDS,
  ContentKind,
  ContentSummary,
  LANG_LABELS,
  SourceSummary,
} from '@/lib/api';
import { useApp } from '@/lib/app-context';
import { KindBadge } from '@/components/dashboard/widgets';
import { ApprovalBadge } from '@/components/studio/approval';
import { ApproveSeveral } from '@/components/studio/approve-several';
import { DeleteSeveral } from '@/components/studio/delete-several';
import { DownloadReady } from '@/components/studio/download-ready';
import { CreateFlow } from '@/components/studio/create-flow';
import { StatusBadge } from '@/components/studio/status-badge';
import { pieceBadge } from '@/lib/create-flow';
import { approvable, needsAttention } from '@/lib/approve-several';
import { readyPieces } from '@/lib/download-ready';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { matchesSearch } from '@/lib/quick-create';
import { SORT_MODES, SortMode, sortPieces } from '@/lib/sort-pieces';
import { sameTitleIds } from '@/lib/same-title';
import { Stage, stageCounts, stageOf } from '@/lib/stages';

/** Search and filters only help once the list no longer fits at a glance. */
const FILTERS_FROM = 6;

export default function StudioPage() {
  const { currentOrgId, currentRole } = useApp();
  const { t, dateLocale } = useI18n();
  const canWrite = canWriteContent(currentRole);
  const base = `/organizations/${currentOrgId}`;

  const [sources, setSources] = useState<SourceSummary[] | null>(null);
  const [pieces, setPieces] = useState<ContentSummary[] | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filterKind, setFilterKind] = useState<'' | ContentKind>('');
  const [sort, setSort] = useState<SortMode>('newest');
  const [stage, setStage] = useState<'' | Stage | 'check'>('');

  const load = useCallback(async () => {
    if (!currentOrgId) return;
    try {
      const [src, content] = await Promise.all([
        apiFetch<SourceSummary[]>(`${base}/sources`),
        apiFetch<ContentSummary[]>(`${base}/content`),
      ]);
      setSources(src.filter((s) => s.status === 'EXTRACTED'));
      setPieces(content);
    } catch (e) {
      setError(describeError(e));
    }
  }, [currentOrgId, base]);

  useEffect(() => {
    load();
  }, [load]);

  const twins = sameTitleIds(pieces ?? []);
  const toCheck = needsAttention(pieces ?? [], twins);
  const visible = sortPieces(pieces ?? [], sort).filter(
    (p) =>
      matchesSearch(p.title, search) &&
      (!filterKind || p.kind === filterKind) &&
      (!stage || (stage === 'check' ? toCheck.includes(p) : stageOf(p) === stage)),
  );
  const filters = (pieces?.length ?? 0) >= FILTERS_FROM;

  return (
    <div className="space-y-4">
      <section className="pb-1">
        <h1 className="font-display text-[28px] font-semibold leading-tight">{t('nav.studio')}</h1>
        <p className="text-sm text-muted">{t('studio.subtitle')}</p>
        {error && (
          <p className="mt-3 rounded-lg border border-red-200 bg-danger-soft p-3 text-sm text-danger-ink">
            {error}
          </p>
        )}
      </section>

      {canWrite ? (
        currentOrgId && (
          <CreateFlow key={currentOrgId} orgId={currentOrgId} sources={sources} onCreated={load} />
        )
      ) : (
        <p className="rounded-lg bg-slate-100 p-3 text-sm text-slate-600">{t('studio.readOnly')}</p>
      )}

      <section className="card p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold">{t('studio.yourContent')}</h2>
          <div className={filters ? 'flex flex-wrap gap-2' : 'hidden'}>
            <input
              type="search"
              className="input !w-auto"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('studio.search')}
              aria-label={t('studio.search')}
              dir="auto"
            />
            <select
              className="input !w-auto"
              value={filterKind}
              onChange={(e) => setFilterKind(e.target.value as '' | ContentKind)}
              aria-label={t('studio.filterType')}
            >
              <option value="">{t('studio.allTypes')}</option>
              {CONTENT_KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {t(`kind.${k.id}`)}
                </option>
              ))}
            </select>
            <select
              className="input !w-auto"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortMode)}
              aria-label={t('studio.sort')}
            >
              {SORT_MODES.map((m) => (
                <option key={m} value={m}>
                  {t(`studio.sort.${m}`)}
                </option>
              ))}
            </select>
          </div>
        </div>
        {!!pieces?.length && (
          <div className="mb-3 flex flex-wrap gap-2">
            {[
              ['', pieces.length] as const,
              ...stageCounts(pieces),
              // kept on screen while selected, so the list can be left again after the last one is fixed
              ...(toCheck.length || stage === 'check' ? [['check', toCheck.length] as const] : []),
            ].map(([id, n]) => (
              <button
                key={id}
                type="button"
                aria-pressed={stage === id}
                className={stage === id ? 'btn-primary btn-sm' : 'btn-ghost btn-sm'}
                onClick={() => setStage(id)}
              >
                {t(id ? `next.${id}` : 'next.all')} ({n})
              </button>
            ))}
          </div>
        )}
        {currentOrgId && !!pieces?.length && (
          <ApproveSeveral
            key={currentOrgId}
            orgId={currentOrgId}
            role={currentRole}
            items={approvable(currentRole, pieces, twins)}
            onChanged={load}
          />
        )}
        {canWrite && currentOrgId && !!pieces?.length && (
          <DeleteSeveral key={currentOrgId} orgId={currentOrgId} items={pieces} onChanged={load} />
        )}
        {currentOrgId && !!pieces?.length && (
          <DownloadReady key={currentOrgId} orgId={currentOrgId} items={readyPieces(pieces)} />
        )}
        {pieces === null ? (
          <p className="text-sm text-muted">{t('common.loading')}</p>
        ) : visible.length === 0 ? (
          pieces.length > 0 ? (
            <p className="py-8 text-center text-sm text-muted">{t('studio.noMatch')}</p>
          ) : (
            <div className="py-8 text-center text-sm text-muted">
              <p className="text-3xl">✍️</p>
              <p className="mt-2 font-semibold text-slate-700">{t('studio.nothingYet')}</p>
              <p>{t('studio.createFirst')}</p>
            </div>
          )
        ) : (
          <ul className="divide-y divide-slate-100">
            {visible.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/studio/${p.id}`}
                  className="flex flex-wrap items-center gap-3 rounded-lg px-2 py-3 hover:bg-slate-50"
                >
                  <KindBadge kind={p.kind} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold" dir="auto">
                      {p.title}
                    </p>
                    <p className="text-xs text-slate-400">
                      {t(`kind.${p.kind}`)} · {LANG_LABELS[p.language] ?? p.language}
                      {p.translatedFromId ? ` · ${t('studio.translation')}` : ''}
                      {p.edited ? ` · ${t('studio.edited')}` : ''} ·{' '}
                      {new Date(p.createdAt).toLocaleDateString(dateLocale)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {twins.has(p.id) && (
                      <span className="text-xs text-amber-700">{t('studio.sameTitle')}</span>
                    )}
                    {p.warnings.length > 0 && (
                      <span className="text-xs text-amber-700">
                        {t('studio.toCheck', { n: p.warnings.length })}
                      </span>
                    )}
                    {pieceBadge(p) === 'approval' ? (
                      <ApprovalBadge status={p.approvalStatus} />
                    ) : (
                      <StatusBadge status={p.status} />
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
