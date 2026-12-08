'use client';

import { useState } from 'react';
import { apiFetch, ArticleContent } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';

/** A one-click improvement of the article (links to your pages, answer boxes, a table). The person still saves. */
export function ArticleImprover({
  kind,
  url,
  article,
  onChange,
}: {
  kind: 'sitelinks' | 'boxes' | 'table';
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
      setMessage(r.added ? t(`${kind}.added`, { n: r.added }) : t(`${kind}.none`));
    } catch (e) {
      setMessage(describeError(e));
    }
    setBusy(false);
  }

  return (
    <section className="card space-y-2 p-4">
      <p className="text-xs text-muted">{t(`${kind}.hint`)}</p>
      <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={add}>
        {busy ? t('common.loading') : t(`${kind}.add`)}
      </button>
      {message && (
        <p role="status" className="text-xs text-slate-700">
          {message}
        </p>
      )}
    </section>
  );
}
