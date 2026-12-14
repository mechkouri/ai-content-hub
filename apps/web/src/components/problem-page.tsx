'use client';

import Link from 'next/link';
import { useI18n } from '@/lib/i18n';

/** A page that could not be shown: says so plainly and offers a way out. */
export function ProblemPage({ kind, retry }: { kind: 'error' | 'notFound'; retry?: () => void }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-md px-4 py-24 text-center">
      <h1 className="font-display text-2xl font-bold">
        {t(kind === 'error' ? 'problem.errorTitle' : 'problem.notFoundTitle')}
      </h1>
      <p className="mt-2 text-sm text-muted">
        {t(kind === 'error' ? 'problem.errorText' : 'problem.notFoundText')}
      </p>
      <div className="mt-6 flex justify-center gap-2">
        {retry && (
          <button type="button" className="btn-primary" onClick={retry}>
            {t('problem.retry')}
          </button>
        )}
        <Link href="/" className="btn-ghost">
          {t('problem.home')}
        </Link>
      </div>
    </div>
  );
}
