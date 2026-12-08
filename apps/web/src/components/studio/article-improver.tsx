'use client';

import { useRef, useState } from 'react';
import { apiFetch, ArticleContent } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { Improvement, IMPROVEMENTS, improveAll, ImprovementResult } from '@/lib/improve';

/** One click adds links to your pages, a summary table and answer boxes. The person still checks and saves. */
export function ArticleImprover({
  base,
  article,
  onChange,
}: {
  base: string;
  article: ArticleContent;
  onChange: (next: ArticleContent) => void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);
  const latest = useRef(article);
  latest.current = article;

  const call = (step: Improvement, content: ArticleContent) =>
    apiFetch<{ content: ArticleContent; added: number }>(
      `${base}/${IMPROVEMENTS.find((i) => i.step === step)!.path}`,
      { method: 'POST', body: JSON.stringify({ content }) },
    );

  const line = ({ step, added, error }: ImprovementResult) => {
    if (error) return `${t(`${step}.add`)}: ${describeError(error)}`;
    return added ? t(`${step}.added`, { n: added }) : t(`${step}.none`);
  };

  /** The AI takes a while: text typed meanwhile is never replaced by the older, improved copy. */
  function apply(started: ArticleContent, next: ArticleContent, lines: string[]) {
    if (latest.current !== started) return setMessages([t('improve.edited')]);
    onChange(next);
    setMessages(lines);
  }

  async function run(only?: Improvement) {
    const started = latest.current;
    setBusy(true);
    setMessages([]);
    if (only) {
      try {
        const r = await call(only, started);
        const lines = [line({ step: only, added: r.added })];
        if (r.added) apply(started, r.content, lines);
        else setMessages(lines);
      } catch (e) {
        setMessages([describeError(e)]);
      }
    } else {
      const r = await improveAll(started, call);
      if (r.changed) apply(started, r.article, r.results.map(line));
      else setMessages(r.results.map(line));
    }
    setBusy(false);
  }

  return (
    <section className="card space-y-2 p-4">
      <p className="text-xs text-muted">{t('improve.hint')}</p>
      <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => run()}>
        {busy ? t('common.loading') : t('improve.all')}
      </button>
      <details>
        <summary className="cursor-pointer text-xs text-muted">{t('improve.one')}</summary>
        <div className="mt-2 flex flex-col items-start gap-2">
          {IMPROVEMENTS.map(({ step }) => (
            <button
              key={step}
              type="button"
              className="btn-ghost btn-sm"
              disabled={busy}
              title={t(`${step}.hint`)}
              onClick={() => run(step)}
            >
              {t(`${step}.add`)}
            </button>
          ))}
        </div>
      </details>
      {messages.length > 0 && (
        <ul role="status" className="space-y-1 text-xs text-slate-700">
          {messages.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
