'use client';

import { useEffect, useState } from 'react';
import { ArticleReader } from '@/components/studio/article-reader';
import { ArticleContent, API_URL } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

type Shared = { language: string; content: ArticleContent };

/** What someone with a share link sees: the article only, without signing in. */
export function SharedArticle({ token }: { token: string }) {
  const { t } = useI18n();
  const [shared, setShared] = useState<Shared | null>(null);
  const [gone, setGone] = useState(false);
  const [canDecide, setCanDecide] = useState(false);
  const base = `${API_URL}/shared/${encodeURIComponent(token)}`;

  useEffect(() => {
    fetch(base)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then(setShared)
      .catch(() => setGone(true));
  }, [base]);

  useEffect(() => {
    fetch(`${base}/review`)
      .then((r) => (r.ok ? r.json() : null))
      .then((r) => setCanDecide(!!r?.canDecide))
      .catch(() => setCanDecide(false));
  }, [base]);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      {shared ? (
        <>
          {canDecide && <ClientAnswer base={base} onDone={() => setCanDecide(false)} />}
          <ArticleReader
            article={shared.content}
            language={shared.language}
            picture={(assetId, alt, className) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`${base}/pictures/${assetId}`} alt={alt} className={className} />
            )}
          />
        </>
      ) : (
        <p className="text-center text-sm text-muted">
          {gone ? t('artlink.gone') : t('common.loading')}
        </p>
      )}
    </main>
  );
}

/** The client's own answer, shown only while the team is waiting for it. */
function ClientAnswer({ base, onDone }: { base: string; onDone: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState(false);

  async function send(decision: 'approve' | 'changes') {
    setBusy(true);
    setFailed(false);
    try {
      const r = await fetch(`${base}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, name, comment: comment || undefined }),
      });
      if (!r.ok) throw new Error();
      setSent(true);
      setTimeout(onDone, 6000);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  if (sent) {
    return (
      <p role="status" className="card mb-6 p-4 text-sm">
        {t('artlink.review.thanks')}
      </p>
    );
  }
  return (
    <section className="card mb-6 space-y-3 p-4">
      <div>
        <h2 className="text-sm font-semibold">{t('artlink.review.title')}</h2>
        <p className="text-xs text-muted">{t('artlink.review.hint')}</p>
      </div>
      <label className="block text-sm">
        <span className="font-medium">{t('artlink.review.name')}</span>
        <input
          className="input mt-1 w-full"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className="block text-sm">
        <span className="font-medium">{t('artlink.review.comment')}</span>
        <textarea
          className="input mt-1 w-full"
          rows={3}
          maxLength={1000}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
      </label>
      {failed && <p className="text-xs text-red-700">{t('artlink.review.failed')}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-primary"
          disabled={busy || !name.trim()}
          onClick={() => send('approve')}
        >
          {t('artlink.review.approve')}
        </button>
        <button
          type="button"
          className="btn-ghost"
          disabled={busy || !name.trim() || !comment.trim()}
          onClick={() => send('changes')}
        >
          {t('artlink.review.changes')}
        </button>
      </div>
    </section>
  );
}
