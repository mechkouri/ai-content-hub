'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useApp } from '@/lib/app-context';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';

interface Item {
  id: string;
  title: string;
  language: string;
  ageDays: number;
  urgency: 'medium' | 'high';
}

export default function RefreshPage() {
  const { currentOrgId } = useApp();
  const { t } = useI18n();
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!currentOrgId) return;
    apiFetch<Item[]>(`/organizations/${currentOrgId}/refresh-list`)
      .then(setItems)
      .catch((e) => setError(describeError(e)));
  }, [currentOrgId]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-semibold">{t('refresh.title')}</h1>
        <p className="text-sm text-muted">{t('refresh.subtitle')}</p>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      {items && items.length === 0 && <p className="text-sm">{t('refresh.none')}</p>}
      {items?.map((a) => (
        <section key={a.id} className="card flex items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-semibold" dir="auto">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${a.urgency === 'high' ? 'bg-red-500' : 'bg-amber-500'}`}
                aria-hidden
              />
              <span className="truncate">{a.title}</span>
            </p>
            <p className="text-xs text-muted">
              {t('refresh.age', { n: a.ageDays })} · {a.language.toUpperCase()}
            </p>
          </div>
          <Link href={`/studio/${a.id}`} className="btn-ghost btn-sm shrink-0">
            {t('refresh.open')}
          </Link>
        </section>
      ))}
      {items && items.length > 0 && <p className="text-xs text-muted">{t('refresh.note')}</p>}
    </div>
  );
}
