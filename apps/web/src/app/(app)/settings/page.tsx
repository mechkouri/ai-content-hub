'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { SettingsTabs } from '@/components/settings/tabs';
import { apiFetch, MembershipWithOrg, Organization } from '@/lib/api';
import { useApp } from '@/lib/app-context';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { MessageKey } from '@/lib/i18n/messages';
import { canLeave, nameMatches, newNameOk } from '@/lib/workspace';

export default function SettingsPage() {
  const { memberships, currentOrgId } = useApp();
  const current = memberships.find((m) => m.organizationId === currentOrgId);
  if (!current) return null;
  // Keyed so that nothing typed for one organization is ever sent for another.
  return <Settings key={current.organizationId} current={current} />;
}

function Settings({ current }: { current: MembershipWithOrg }) {
  const { memberships, refresh, setCurrentOrg } = useApp();
  const { t, dateLocale } = useI18n();
  const org = current.organization;
  const canRename = current.role === 'OWNER' || current.role === 'ADMIN';

  const [name, setName] = useState(org.name);
  const [added, setAdded] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => setName(org.name), [org.name]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      await action();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  function rename(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      await apiFetch(`/organizations/${org.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim() }),
      });
      await refresh();
      setSaved(true);
    });
  }

  function add(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      const created = await apiFetch<Organization>('/organizations', {
        method: 'POST',
        body: JSON.stringify({ name: added.trim() }),
      });
      await refresh();
      setAdded('');
      setCurrentOrg(created.id);
    });
  }

  function leave(m: MembershipWithOrg) {
    if (!confirm(t('set.confirmLeave', { name: m.organization.name }))) return;
    void run(async () => {
      await apiFetch(`/organizations/${m.organizationId}/membership`, { method: 'DELETE' });
      await refresh();
    });
  }

  function remove(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      await apiFetch(`/organizations/${org.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ confirmName: typed }),
      });
      await refresh();
    });
  }

  return (
    <div className="max-w-2xl space-y-4">
      <SettingsTabs current="/settings" />
      {error && (
        <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger-ink">
          {error}
        </p>
      )}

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
              disabled={!canRename}
              dir="auto"
              onChange={(e) => {
                setName(e.target.value);
                setSaved(false);
              }}
            />
            {canRename && (
              <button className="btn-primary" disabled={busy || !newNameOk(name, org.name)}>
                {t('set.save')}
              </button>
            )}
          </div>
        </form>
        {saved && (
          <p role="status" className="mt-2 text-sm text-green-700">
            {t('set.saved')}
          </p>
        )}
        <p className="mt-3 text-sm text-muted">
          {t('set.brandHint')}{' '}
          <Link href="/brand" className="font-semibold text-brand underline">
            {t('nav.brand')}
          </Link>
        </p>
      </section>

      <section className="card p-6">
        <h2 className="mb-2 font-bold">{t('set.yours')}</h2>
        <ul className="divide-y divide-slate-100">
          {memberships.map((m) => (
            <li key={m.organizationId} className="flex flex-wrap items-center gap-2 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold" dir="auto">
                  {m.organization.name}
                </p>
                <p className="text-xs text-slate-400">
                  {t(`role.${m.role}` as MessageKey)}
                  {' · '}
                  {t('set.created', {
                    date: new Date(m.organization.createdAt).toLocaleDateString(dateLocale),
                  })}
                  {m.organizationId === org.id ? ` · ${t('set.current')}` : ''}
                </p>
              </div>
              {m.organizationId !== org.id && (
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => setCurrentOrg(m.organizationId)}
                >
                  {t('set.switch')}
                </button>
              )}
              {canLeave(m.role, m.organization._count?.memberships) && (
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  disabled={busy}
                  onClick={() => leave(m)}
                >
                  {t('set.leave')}
                </button>
              )}
            </li>
          ))}
        </ul>
        <form onSubmit={add} className="mt-3 flex flex-wrap gap-2 border-t border-line pt-4">
          <input
            className="input min-w-0 flex-1"
            value={added}
            maxLength={100}
            dir="auto"
            placeholder={t('set.newName')}
            aria-label={t('set.newName')}
            onChange={(e) => setAdded(e.target.value)}
          />
          <button className="btn-primary" disabled={busy || !newNameOk(added)}>
            {t('set.add')}
          </button>
        </form>
      </section>

      {current.role === 'OWNER' && (
        <section className="card border-red-200 p-6">
          <h2 className="mb-1 font-bold text-red-700">{t('set.danger')}</h2>
          <p className="mb-3 text-sm text-muted">{t('set.deleteHint')}</p>
          {!deleting ? (
            <button type="button" className="btn-danger" onClick={() => setDeleting(true)}>
              {t('set.delete')}
            </button>
          ) : (
            <form onSubmit={remove} className="space-y-2">
              <label className="block text-sm" htmlFor="confirm-name">
                {t('set.typeName')} <strong dir="auto">{org.name}</strong>
              </label>
              <input
                id="confirm-name"
                className="input"
                value={typed}
                autoComplete="off"
                dir="auto"
                onChange={(e) => setTyped(e.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                <button className="btn-danger" disabled={busy || !nameMatches(typed, org.name)}>
                  {t('set.deleteForever')}
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    setDeleting(false);
                    setTyped('');
                  }}
                >
                  {t('common.cancel')}
                </button>
              </div>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
