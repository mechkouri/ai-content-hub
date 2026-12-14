'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AuthImage } from '@/components/auth-image';
import { ArticleReader } from '@/components/studio/article-reader';
import { ShareLink } from '@/components/studio/share-link';
import { apiFetch, ArticleContent, ContentDetail } from '@/lib/api';
import { useApp } from '@/lib/app-context';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';

/** The article as readers will see it: no editing tools, with its pictures. */
export default function FinalArticlePage() {
  const { id } = useParams<{ id: string }>();
  const { currentOrgId } = useApp();
  const { t } = useI18n();
  const [detail, setDetail] = useState<ContentDetail | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!currentOrgId) return;
    apiFetch<ContentDetail>(`/organizations/${currentOrgId}/content/${id}`)
      .then(setDetail)
      .catch((e) => setError(describeError(e)));
  }, [currentOrgId, id]);

  if (error) return <p className="text-sm text-danger-ink">{error}</p>;
  if (!detail || !currentOrgId) return <p className="text-sm text-muted">{t('common.loading')}</p>;
  if (detail.piece.kind !== 'ARTICLE')
    return <p className="text-sm text-muted">{t('view.empty')}</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/studio/${detail.piece.id}`} className="text-sm font-semibold text-brand">
          <span aria-hidden className="rtl:hidden">
            ←
          </span>
          <span aria-hidden className="hidden rtl:inline">
            →
          </span>{' '}
          {t('view.back')}
        </Link>
        <button type="button" className="btn-ghost" onClick={() => window.print()}>
          {t('view.print')}
        </button>
      </div>

      <ShareLink
        orgId={currentOrgId}
        contentId={detail.piece.id}
        initial={detail.piece.shareToken ?? null}
      />

      <ArticleReader
        article={detail.piece.content as ArticleContent}
        language={detail.piece.language}
        picture={(assetId, alt, className) => (
          <AuthImage orgId={currentOrgId} assetId={assetId} alt={alt} className={className} />
        )}
      />
    </div>
  );
}
