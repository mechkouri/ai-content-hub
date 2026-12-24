'use client';

import { Wand2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { apiFetch, ArticleContent } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';

/** Rewrites one section as asked ("friendlier", "more concrete"). The person checks the result and saves. */
export function SectionRewrite({
  base,
  article,
  index,
  onChange,
}: {
  base: string;
  article: ArticleContent;
  index: number;
  onChange: (next: ArticleContent) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [wish, setWish] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const latest = useRef(article);
  latest.current = article;

  async function run() {
    const started = latest.current;
    setBusy(true);
    setMessage('');
    try {
      const r = await apiFetch<{ content: ArticleContent; added: number }>(
        `${base}/rewrite-section`,
        {
          method: 'POST',
          body: JSON.stringify({
            content: started,
            section: index,
            instruction: wish.trim() || undefined,
          }),
        },
      );
      // The AI takes a while: text typed meanwhile is never replaced by the older, rewritten copy.
      if (latest.current !== started) setMessage(t('improve.edited'));
      else if (r.added) {
        onChange(r.content);
        setMessage(t('rewrite.done'));
      } else setMessage(t('rewrite.none'));
    } catch (e) {
      setMessage(describeError(e));
    }
    setBusy(false);
  }

  return (
    <div className="mt-1 text-xs">
      {!open ? (
        <button
          type="button"
          className="inline-flex items-center gap-1 text-muted hover:text-slate-900"
          onClick={() => setOpen(true)}
        >
          <Wand2 size={12} aria-hidden /> {t('rewrite.open')}
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="input h-8 min-w-48 flex-1 text-xs"
            value={wish}
            maxLength={200}
            placeholder={t('rewrite.placeholder')}
            aria-label={t('rewrite.open')}
            disabled={busy}
            onChange={(e) => setWish(e.target.value)}
          />
          <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={run}>
            {busy ? t('common.loading') : t('rewrite.go')}
          </button>
        </div>
      )}
      {message && (
        <p role="status" className="mt-1 text-slate-700">
          {message}
        </p>
      )}
    </div>
  );
}
