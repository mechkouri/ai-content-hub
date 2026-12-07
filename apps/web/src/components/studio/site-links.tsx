'use client';

import { useState } from 'react';
import { apiFetch, ArticleContent } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';

/** One click puts links to your own pages on words already in the article. The person still saves. */
export function SiteLinks({
  url,
  article,
  onChange,
}: {
  url: string;
  article: ArticleContent;
  onChange: (next: ArticleContent) => void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function add() {
    setBusy(true);
    setMessage('');
    try {
      const r = await apiFetch<{ content: ArticleContent; added: number }>(url, {
        method: 'POST',
        body: JSON.stringify({ content: article }),
      });
      if (r.added) onChange(r.content);
      setMessage(r.added ? t('sitelinks.added', { n: r.added }) : t('sitelinks.none'));
    } catch (e) {
      setMessage(describeError(e));
    }
    setBusy(false);
  }

  return (
    <section className="card space-y-2 p-4">
      <p className="text-xs text-muted">{t('sitelinks.hint')}</p>
      <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={add}>
        {busy ? t('common.loading') : t('sitelinks.add')}
      </button>
      {message && (
        <p role="status" className="text-xs text-slate-700">
          {message}
        </p>
      )}
    </section>
  );
}
