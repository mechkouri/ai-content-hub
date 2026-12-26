'use client';

import {
  AlertTriangle,
  ArrowRight,
  FileText,
  ImageIcon,
  PenLine,
  Sparkles,
  Wand2,
} from 'lucide-react';
import Link from 'next/link';
import {
  AiStatus,
  Channel,
  CONTENT_KINDS,
  ContentSummary,
  LANG_LABELS,
  PublishJob,
  SourceSummary,
} from '@/lib/api';
import { useT } from '@/lib/i18n';
import type { MessageKey } from '@/lib/i18n/messages';
import { AutopilotPlan, autopilotAlerts, autopilotSummary } from '@/lib/autopilot-alerts';
import { publishProblems } from '@/lib/publish-problems';
import { SeoNext } from './seo-next';
import { KindBadge, StatCard, StatusDot, StepItem } from './widgets';

export interface OverviewData {
  sources: SourceSummary[];
  content: ContentSummary[];
  ai: AiStatus | null;
  hasBrandKit: boolean;
  /** Where posts are published, and what happened to them. Empty for roles that cannot see them. */
  channels: Channel[];
  jobs: PublishJob[];
  /** The blog autopilot's schedule, if there is one. */
  autopilot?: AutopilotPlan | null;
  /** Published articles that lost places on Google, when Google is connected. */
  drops?: { id: string; title: string; move: number; position: number }[];
}

const KIND = Object.fromEntries(CONTENT_KINDS.map((k) => [k.id, k]));
const pct = (used: number, limit: number) =>
  limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;
type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;
const ago = (iso: string, t: Translate) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return t('time.justNow');
  if (m < 60) return t('time.minAgo', { n: m });
  const h = Math.round(m / 60);
  if (h < 24) return t('time.hAgo', { n: h });
  return new Date(iso).toLocaleDateString();
};

export function greeting(t: Translate, now = new Date()): string {
  const h = now.getHours();
  return t(h < 12 ? 'dash.morning' : h < 18 ? 'dash.afternoon' : 'dash.evening');
}

export function nameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? '';
  const first = local.split(/[._-]+/)[0] ?? '';
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : 'there';
}

export function Overview({
  data,
  name,
  orgName,
  guest = false,
}: {
  data: OverviewData;
  name: string;
  orgName: string;
  /** A visitor who has not logged in: the same dashboard, with nothing of their own in it yet. */
  guest?: boolean;
}) {
  const t = useT();
  const { sources, content, ai, hasBrandKit, channels, jobs, autopilot, drops } = data;
  const ready = sources.filter((s) => s.status === 'EXTRACTED');
  const needExtraction = sources.filter((s) => s.status !== 'EXTRACTED');
  const review = content.filter((c) => c.status === 'NEEDS_REVIEW');
  const recent = content.slice(0, 5);

  const titles = new Map(content.map((c) => [c.id, c.title]));
  const autoSummary = autopilotSummary(autopilot ?? null, new Date());
  const attention = [
    // Publishing problems come first: a post that did not go out is the most urgent thing here.
    ...publishProblems(channels, jobs, (id) => titles.get(id)).map((p) => ({
      key: p.key,
      href: p.href,
      title: p.title || t('ch.contentFallback'),
      detail: p.detail ?? (p.kind === 'channel' ? t('ch.loginStopped') : t('dash.publishFailed')),
      chip: (
        <span className="chip-warn">
          {p.kind === 'channel' ? t('ch.status.ERROR') : t('dash.publishFailed')}
        </span>
      ),
      icon: <AlertTriangle size={18} className="text-danger" aria-hidden />,
    })),
    ...autopilotAlerts(autopilot ?? null, content, new Date()).map((a) => ({
      key: a.key,
      href: a.contentId ? `/studio/${a.contentId}` : '/seo',
      title: a.title,
      detail:
        a.kind === 'held'
          ? t('dash.ap.held')
          : a.kind === 'failed'
            ? t('dash.ap.failed')
            : a.kind === 'late'
              ? t('dash.ap.late', { date: a.detail ?? '' })
              : (a.detail ?? t('dash.ap.error')),
      chip: <span className="chip-warn">{t('dash.ap.chip')}</span>,
      icon: <AlertTriangle size={18} className="text-warn" aria-hidden />,
    })),
    ...(drops ?? []).map((d) => ({
      key: `rank-${d.id}`,
      href: `/studio/${d.id}`,
      title: d.title,
      detail: t('dash.rank.dropped', { n: d.move, place: d.position }),
      chip: <span className="chip-warn">{t('dash.rank.chip')}</span>,
      icon: <AlertTriangle size={18} className="text-warn" aria-hidden />,
    })),
    ...review.map((c) => ({
      key: `c-${c.id}`,
      href: `/studio/${c.id}`,
      title: c.title,
      detail: t(c.warnings.length === 1 ? 'dash.detailsOne' : 'dash.detailsMany', {
        n: c.warnings.length,
      }),
      chip: <span className="chip-warn">{t('status.needsReview')}</span>,
      icon: <AlertTriangle size={18} className="text-warn" aria-hidden />,
    })),
    ...needExtraction.map((s) => ({
      key: `s-${s.id}`,
      href: `/sources/${s.id}`,
      title: s.title,
      detail: t('dash.notExtracted'),
      chip: <span className="chip-draft">{t('status.needsExtraction')}</span>,
      icon: <FileText size={18} className="text-muted" aria-hidden />,
    })),
  ].slice(0, 8);

  const steps = [
    {
      done: hasBrandKit,
      title: t('dash.step.brand'),
      hint: t('dash.step.brandHint'),
      href: '/brand',
    },
    {
      done: sources.length > 0,
      title: t('dash.step.source'),
      hint: t('dash.step.sourceHint'),
      href: '/sources',
    },
    {
      done: ready.length > 0,
      title: t('dash.step.facts'),
      hint: t('dash.step.factsHint'),
      href: ready[0] ? `/sources/${ready[0].id}` : '/sources',
    },
    {
      done: content.length > 0,
      title: t('dash.step.content'),
      hint: t('dash.step.contentHint'),
      href: '/studio',
    },
  ];
  const allDone = steps.every((s) => s.done);

  return (
    <div className="space-y-8">
      {/* Greeting + quick create */}
      <section className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        {!guest && (
          <div>
            <h1 className="font-display text-[32px] font-semibold leading-tight">
              {t('dash.hello', { greeting: greeting(t), name })}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
              <span className="chip-ai">
                <span className="h-1.5 w-1.5 rounded-full bg-ai" aria-hidden />
                {orgName}
              </span>
              {t('dash.overviewLine')}
            </p>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {CONTENT_KINDS.map((k) => (
            <Link
              key={k.id}
              href={`/studio?kind=${k.id}`}
              className="btn-ghost btn-sm"
              title={t(`kind.blurb.${k.id}`)}
            >
              <span aria-hidden>{k.icon}</span>
              {t(`kind.${k.id}`)}
            </Link>
          ))}
          <Link href="/studio" className="btn-primary">
            <Wand2 size={16} aria-hidden />
            {t('dash.newContent')}
          </Link>
        </div>
      </section>

      {/* KPI cards */}
      <section
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        aria-label={t('dash.keyNumbers')}
      >
        <StatCard
          label={t('dash.sources')}
          value={sources.length}
          icon={FileText}
          note={t('dash.readyFacts', { n: ready.length })}
        />
        <StatCard
          label={t('dash.contentCreated')}
          value={content.length}
          icon={PenLine}
          tone="ai"
          note={
            review.length ? t('dash.needReview', { n: review.length }) : t('dash.nothingReview')
          }
        />
        {guest ? null : ai ? (
          <>
            <StatCard
              label={t('dash.aiText')}
              value={ai.usage.text.today}
              suffix={`/ ${ai.limits.dailyText}`}
              icon={Sparkles}
              tone="ai"
              progress={pct(ai.usage.text.today, ai.limits.dailyText)}
              note={t('dash.thisMonth', { n: ai.usage.text.month })}
            />
            <StatCard
              label={t('dash.aiImages')}
              value={ai.usage.image.today}
              suffix={`/ ${ai.limits.dailyImage}`}
              icon={ImageIcon}
              progress={pct(ai.usage.image.today, ai.limits.dailyImage)}
              note={t('dash.thisMonth', { n: ai.usage.image.month })}
            />
          </>
        ) : (
          <div className="card flex items-center p-5 text-sm text-muted sm:col-span-2">
            {t('dash.aiVisible')}
          </div>
        )}
      </section>

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          {!guest && <SeoNext content={content} />}

          {!guest && autoSummary && (
            <section className="card space-y-2 p-6" aria-label={t('dash.apc.title')}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold">{t('dash.apc.title')}</h2>
                <span className={autoSummary.running ? 'chip-ok' : 'chip-draft'}>
                  {autoSummary.running ? t('dash.apc.running') : t('dash.apc.paused')}
                </span>
              </div>
              <p className="text-sm">
                {autoSummary.next
                  ? t('dash.apc.next', {
                      title: autoSummary.next.title,
                      date: autoSummary.next.date ?? '',
                    })
                  : t('dash.apc.none')}
              </p>
              <p className="text-xs text-muted">
                {t('dash.apc.counts', {
                  written: autoSummary.written,
                  approved: autoSummary.approved,
                  held: autoSummary.held,
                  waiting: autoSummary.waiting,
                })}
              </p>
              <Link href="/seo" className="btn-ghost btn-sm inline-flex">
                {t('dash.apc.open')}
              </Link>
            </section>
          )}

          {/* Needs attention */}
          <section className="card p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">{t('dash.attention')}</h2>
              <span className="chip-draft">{attention.length}</span>
            </div>
            {attention.length === 0 ? (
              <div className="rounded-xl bg-surface py-8 text-center text-sm text-muted">
                <p className="font-medium text-ink">{t('dash.allClear')}</p>
                <p>{t('dash.nothingWaiting')}</p>
              </div>
            ) : (
              <ul className="space-y-2">
                {attention.map((a) => (
                  <li key={a.key}>
                    <Link href={a.href} className="card card-hover flex items-center gap-3 p-3.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface">
                        {a.icon}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold" dir="auto">
                          {a.title}
                        </span>
                        <span className="block truncate text-xs text-muted">{a.detail}</span>
                      </span>
                      {a.chip}
                      <ArrowRight size={16} className="text-slate-300 rtl:rotate-180" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Recent content */}
          <section className="card p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">{t('dash.recent')}</h2>
              <Link
                href="/studio"
                className="flex items-center gap-1 text-sm font-semibold text-brand hover:underline"
              >
                {t('dash.openStudio')}{' '}
                <ArrowRight size={14} aria-hidden className="rtl:rotate-180" />
              </Link>
            </div>
            {recent.length === 0 ? (
              <div className="rounded-xl bg-surface py-8 text-center text-sm text-muted">
                <p className="font-medium text-ink">{t('dash.noContent')}</p>
                <p>{t('dash.noContentHint')}</p>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {recent.map((c) => (
                  <li key={c.id}>
                    <Link
                      href={`/studio/${c.id}`}
                      className="flex items-center gap-3 py-3 hover:opacity-80"
                    >
                      <KindBadge kind={c.kind} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold" dir="auto">
                          {c.title}
                        </span>
                        <span className="block text-xs text-muted">
                          {t(`kind.${c.kind}`)} · {LANG_LABELS[c.language] ?? c.language} ·{' '}
                          {ago(c.createdAt, t)}
                        </span>
                      </span>
                      {c.status === 'NEEDS_REVIEW' ? (
                        <span className="chip-warn">{t('status.needsReview')}</span>
                      ) : (
                        <span className="chip-ok">{t('status.draft')}</span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className={`space-y-6 ${allDone ? '' : 'max-xl:order-first'}`}>
          {!allDone && (
            <section className="card p-5">
              <h2 className="font-display text-lg font-semibold">{t('dash.gettingStarted')}</h2>
              <p className="mb-2 text-xs text-muted">
                {t('dash.stepsDone', {
                  done: steps.filter((s) => s.done).length,
                  total: steps.length,
                })}
              </p>
              <div className="space-y-0.5">
                {steps.map((s) => (
                  <StepItem key={s.title} {...s} />
                ))}
              </div>
            </section>
          )}

          {/* Provider connectivity (design: "Pipe connectivity") */}
          {!guest && (
            <section className="card p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="eyebrow">{t('dash.aiProviders')}</h2>
                <Link href="/ai" className="text-xs font-semibold text-brand hover:underline">
                  {t('dash.manage')}
                </Link>
              </div>
              {ai ? (
                <ul className="grid grid-cols-2 gap-2">
                  {[
                    ...ai.providers.text.map((p) => ({ ...p, kind: t('dash.text') })),
                    ...ai.providers.image.map((p) => ({ ...p, kind: t('dash.images') })),
                  ].map((p) => (
                    <li
                      key={`${p.kind}-${p.id}`}
                      className="flex items-center justify-between rounded-lg bg-surface px-3 py-2.5"
                    >
                      <span>
                        <span className="block text-sm font-medium capitalize">{p.id}</span>
                        <span className="block text-[11px] text-muted">{p.kind}</span>
                      </span>
                      <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                        <StatusDot ok={p.configured} />
                        {p.configured ? t('dash.connected') : t('dash.notSetUpShort')}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">{t('dash.providersVisible')}</p>
              )}
              <p className="mt-3 text-[11px] text-muted">{t('dash.freeOnly')}</p>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
