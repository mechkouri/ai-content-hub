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
  const base = `${API_URL}/shared/${encodeURIComponent(token)}`;

  useEffect(() => {
    fetch(base)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then(setShared)
      .catch(() => setGone(true));
  }, [base]);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      {shared ? (
        <ArticleReader
          article={shared.content}
          language={shared.language}
          picture={(assetId, alt, className) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`${base}/pictures/${assetId}`} alt={alt} className={className} />
          )}
        />
      ) : (
        <p className="text-center text-sm text-muted">
          {gone ? t('artlink.gone') : t('common.loading')}
        </p>
      )}
    </main>
  );
}
