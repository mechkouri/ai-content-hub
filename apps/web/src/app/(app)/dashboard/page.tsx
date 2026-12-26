'use client';

import { useEffect, useState } from 'react';
import { GuestHome } from '@/components/dashboard/guest-home';
import { Overview, OverviewData, nameFromEmail } from '@/components/dashboard/overview';
import {
  AiStatus,
  apiFetch,
  BrandKit,
  Channel,
  ContentSummary,
  PublishJob,
  SourceSummary,
} from '@/lib/api';
import { useApp } from '@/lib/app-context';
import type { AutopilotPlan } from '@/lib/autopilot-alerts';
import { useT } from '@/lib/i18n';
import { PageLine, rankDrops, rankRows } from '@/lib/rank-tracking';

const EMPTY: OverviewData = {
  sources: [],
  content: [],
  ai: null,
  hasBrandKit: false,
  channels: [],
  jobs: [],
};

export default function Dashboard() {
  const { currentOrgId, memberships, user } = useApp();
  const t = useT();
  const orgName =
    memberships.find((m) => m.organizationId === currentOrgId)?.organization.name ?? '';
  const [data, setData] = useState<OverviewData | null>(null);

  useEffect(() => {
    if (!currentOrgId) return;
    let live = true;
    setData(null);
    const base = `/organizations/${currentOrgId}`;
    // Each widget loads independently: a role without AI access must not blank the whole page.
    Promise.allSettled([
      apiFetch<SourceSummary[]>(`${base}/sources`),
      apiFetch<ContentSummary[]>(`${base}/content`),
      apiFetch<AiStatus>(`${base}/ai/status`),
      apiFetch<BrandKit>(`${base}/brand-kits/active`),
      apiFetch<Channel[]>(`${base}/channels`),
      apiFetch<PublishJob[]>(`${base}/publishing/jobs`),
      apiFetch<{ plan: AutopilotPlan | null }>(`${base}/article-plan`),
    ]).then(([sources, content, ai, brand, channels, jobs, autopilot]) => {
      if (!live) return;
      setData({
        sources: sources.status === 'fulfilled' ? sources.value : [],
        content: content.status === 'fulfilled' ? content.value : [],
        ai: ai.status === 'fulfilled' ? ai.value : null,
        hasBrandKit: brand.status === 'fulfilled',
        channels: channels.status === 'fulfilled' ? channels.value : [],
        jobs: jobs.status === 'fulfilled' ? jobs.value : [],
        autopilot: autopilot.status === 'fulfilled' ? autopilot.value.plan : null,
      });
    });
    return () => {
      live = false;
    };
  }, [currentOrgId]);

  // Google is asked after the page is shown, and only when it is connected: a slow or missing answer costs nothing.
  const dataReady = !!data;
  useEffect(() => {
    if (!currentOrgId || !dataReady) return;
    let live = true;
    const base = `/organizations/${currentOrgId}`;
    (async () => {
      const status = await apiFetch<{ connected: { provider: string }[] }>(
        `${base}/search-connections`,
      );
      if (!status.connected.some((c) => c.provider === 'google')) return;
      const pages = await apiFetch<{ now: PageLine[]; before: PageLine[] }>(
        `${base}/search-connections/google/pages`,
      );
      if (!live) return;
      setData((d) => {
        if (!d) return d;
        const rows = rankRows(d.jobs, d.content, pages.now, pages.before);
        const drops = rankDrops(rows).map((r) => ({
          id: r.id,
          title: r.title,
          move: Math.abs(r.move ?? 0),
          position: r.position ?? 0,
        }));
        return { ...d, drops };
      });
    })().catch(() => {
      /* the dashboard works without Google */
    });
    return () => {
      live = false;
    };
  }, [currentOrgId, dataReady]);

  if (!user) {
    return (
      <div className="space-y-8">
        <GuestHome />
        <Overview guest data={EMPTY} name="" orgName="" />
      </div>
    );
  }
  if (!data) return <p className="text-sm text-muted">{t('common.loading')}</p>;
  const metaName = String(user?.user_metadata?.full_name ?? '').trim();
  const name = metaName ? metaName.split(/\s+/)[0] : nameFromEmail(user?.email ?? '');
  return <Overview data={data} name={name} orgName={orgName} />;
}
