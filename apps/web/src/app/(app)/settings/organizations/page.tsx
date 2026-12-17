'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Notice } from '@/components/settings/notice';
import { SettingsTabs } from '@/components/settings/tabs';
import { useAction } from '@/components/settings/use-action';
import { apiFetch, MembershipWithOrg, Organization } from '@/lib/api';
import { useApp } from '@/lib/app-context';
import { useI18n } from '@/lib/i18n';
import type { MessageKey } from '@/lib/i18n/messages';
import { canLeave, isEmptyOrg, nameMatches, newNameOk } from '@/lib/workspace';

export default function OrganizationsPage() {
  const { memberships, currentOrgId, refresh, setCurrentOrg } = useApp();
  const { t, dateLocale } = useI18n();
  const [added, setAdded] = useState('');
  const [deleting, setDeleting] = useState('');
  const [typed, setTyped] = useState('');
  const { busy, error, done, run } = useAction();

  // The counts may have changed since the app was opened.
  useEffect(() => {
    void refresh();
  }, [refresh]);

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

  function askDelete(id: string) {
    setDeleting(id);
    setTyped('');
  }

  function remove(e: FormEvent, id: string) {
    e.preventDefault();
    void run(async () => {
      await apiFetch(`/organizations/${id}`, {
        method: 'DELETE',
        body: JSON.stringify({ confirmName: typed }),
      });
      askDelete('');
      await refresh();
    }, t('set.deleted'));
  }

  const holds = ({ organization: { _count } }: MembershipWithOrg) => {
    if (!_count || _count.contentPieces === undefined) return '';
    if (isEmptyOrg(_count)) return t('set.empty');
    return t('set.holds', {
      posts: _count.contentPieces,
      docs: _count.sources ?? 0,
      files: _count.mediaAssets ?? 0,
    });
  };

  return (
    <div className="max-w-2xl space-y-4">
      <SettingsTabs current="/settings/organizations" />
      <Notice error={error} done={done} />

      <section className="card p-6">
        <h1 className="mb-2 text-xl font-bold">{t('set.yours')}</h1>
        <ul className="divide-y divide-slate-100">
          {memberships.map((m) => {
            const id = m.organizationId;
            const { name, createdAt } = m.organization;
            return (
              <li key={id} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold" dir="auto">
                      {name}
                      {id === currentOrgId && (
                        <span className="ms-2 rounded-full bg-brand-soft px-2 py-0.5 text-xs text-brand">
                          {t('set.current')}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500">{holds(m)}</p>
                    <p className="text-xs text-slate-400">
                      {t(`role.${m.role}` as MessageKey)} ·{' '}
                      {t('set.created', {
                        date: new Date(createdAt).toLocaleDateString(dateLocale),
                      })}
                    </p>
                  </div>
                  {id !== currentOrgId && (
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      onClick={() => setCurrentOrg(id)}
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
                  {m.role === 'OWNER' && deleting !== id && (
                    <button
                      type="button"
                      className="btn-danger btn-sm"
                      onClick={() => askDelete(id)}
                    >
                      {t('set.delete')}
                    </button>
                  )}
                </div>
                {deleting === id && (
                  <form
                    onSubmit={(e) => remove(e, id)}
                    className="mt-3 space-y-2 rounded-lg border border-red-200 p-3"
                  >
                    <p className="text-sm text-red-700">{t('set.deleteHint')}</p>
                    <label className="block text-sm" htmlFor={`confirm-${id}`}>
                      {t('set.typeName')} <strong dir="auto">{name}</strong>
                    </label>
                    <input
                      id={`confirm-${id}`}
                      className="input"
                      value={typed}
                      autoComplete="off"
                      autoFocus
                      dir="auto"
                      onChange={(e) => setTyped(e.target.value)}
                    />
                    <div className="flex flex-wrap gap-2">
                      <button className="btn-danger" disabled={busy || !nameMatches(typed, name)}>
                        {t('set.deleteForever')}
                      </button>
                      <button type="button" className="btn-ghost" onClick={() => askDelete('')}>
                        {t('common.cancel')}
                      </button>
                    </div>
                  </form>
                )}
              </li>
            );
          })}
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
    </div>
  );
}
