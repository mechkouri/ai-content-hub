'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { Notice } from '@/components/settings/notice';
import { SettingsTabs } from '@/components/settings/tabs';
import { useAction } from '@/components/settings/use-action';
import { apiFetch, MembershipWithOrg } from '@/lib/api';
import { useApp } from '@/lib/app-context';
import { useT } from '@/lib/i18n';
import { newNameOk } from '@/lib/workspace';

/** Everything else that can be set up, with what each page is for. */
const TOOLS = [
  { href: '/brand', title: 'nav.brand', hint: 'set.hintBrand' },
  { href: '/channels', title: 'nav.channels', hint: 'set.hintChannels' },
  { href: '/seo', title: 'nav.seo', hint: 'set.hintSeo' },
  { href: '/automation', title: 'nav.workflow', hint: 'set.hintAutomation' },
  { href: '/media', title: 'nav.media', hint: 'set.hintMedia' },
  { href: '/ai', title: 'nav.aiProviders', hint: 'set.hintAi' },
] as const;

export default function SettingsPage() {
  const { memberships, currentOrgId } = useApp();
  const current = memberships.find((m) => m.organizationId === currentOrgId);
  if (!current) return null;
  // Keyed so that nothing typed for one organization is ever sent for another.
  return <General key={current.organizationId} current={current} />;
}

function General({ current }: { current: MembershipWithOrg }) {
  const { refresh } = useApp();
  const t = useT();
  const org = current.organization;
  const manages = current.role === 'OWNER' || current.role === 'ADMIN';
  const [name, setName] = useState(org.name);
  const { busy, error, done, run } = useAction();

  useEffect(() => setName(org.name), [org.name]);

  function rename(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      await apiFetch(`/organizations/${org.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim() }),
      });
      await refresh();
    }, t('set.saved'));
  }

  const download = () =>
    void run(async () => {
      const data = await apiFetch(`/organizations/${org.id}/export`);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `${org.slug}-export.json`;
      link.click();
      URL.revokeObjectURL(url);
    }, t('set.exported'));

  return (
    <div className="max-w-2xl space-y-4">
      <SettingsTabs current="/settings" />
      <Notice error={error} done={done} />

      <section className="card p-6">
        <h1 className="mb-3 text-xl font-bold">{t('set.general')}</h1>
        <form onSubmit={rename} className="space-y-2">
          <label className="block text-sm font-semibold" htmlFor="org-name">
            {t('set.name')}
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="org-name"
              className="input min-w-0 flex-1"
              value={name}
              maxLength={100}
              disabled={!manages}
              dir="auto"
              onChange={(e) => setName(e.target.value)}
            />
            {manages && (
              <button className="btn-primary" disabled={busy || !newNameOk(name, org.name)}>
                {t('set.save')}
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="card p-6">
        <h2 className="mb-2 font-bold">{t('set.tools')}</h2>
        <ul className="divide-y divide-slate-100">
          {TOOLS.map((tool) => (
            <li key={tool.href}>
              <Link href={tool.href} className="block rounded-lg px-2 py-3 hover:bg-slate-50">
                <p className="text-sm font-semibold">{t(tool.title)}</p>
                <p className="text-xs text-muted">{t(tool.hint)}</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {manages && (
        <section className="card p-6">
          <h2 className="mb-1 font-bold">{t('set.data')}</h2>
          <p className="mb-3 text-sm text-muted">{t('set.dataHint')}</p>
          <button type="button" className="btn-ghost" disabled={busy} onClick={download}>
            {t('set.export')}
          </button>
        </section>
      )}
    </div>
  );
}
