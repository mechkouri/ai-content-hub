'use client';

import { ReactNode, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { PageCheck } from './page-check';
import { PageFix } from './page-fix';
import { FaqFix } from './faq-fix';
import { LinkIdeas } from './link-ideas';
import { Compare } from './compare';
import { CopyChanges } from './copy-changes';

const fullAddress = (s: string) => (/^https?:\/\//i.test(s) ? s : `https://${s}`);

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="rounded-lg border border-line bg-white p-3">
      <p className="flex items-center gap-2 font-semibold">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs text-brand-dark">
          {n}
        </span>
        {title}
      </p>
      {children}
    </li>
  );
}

/** Finds the person's page for a search, lets them correct it, then suggests a better title for it. */
export function TitleFix({
  orgId,
  website,
  query,
  need,
}: {
  orgId: string;
  website: string;
  query: string;
  /** A weak title gets new text; a low place gets a check of the page. */
  need: 'title' | 'up';
}) {
  const { t } = useI18n();
  const [url, setUrl] = useState('');
  const [looking, setLooking] = useState(!!website.trim());
  const [missing, setMissing] = useState<'' | 'none' | 'failed'>('');
  const [tries, setTries] = useState(0);
  const [foundUrl, setFound] = useState('');

  useEffect(() => {
    const site = website.trim();
    if (!site) return;
    let stale = false;
    setLooking(true);
    setMissing('');
    apiFetch<{ url: string | null }>(`/organizations/${orgId}/seo/find-page`, {
      method: 'POST',
      body: JSON.stringify({ website: fullAddress(site), query }),
    })
      .then((found) => {
        if (stale) return;
        // What the person typed while waiting wins.
        setUrl((typed) => typed || found.url || '');
        setFound(found.url ?? '');
        setMissing(found.url ? '' : 'none');
      })
      .catch(() => {
        if (!stale) setMissing('failed');
      })
      .finally(() => {
        if (!stale) setLooking(false);
      });
    return () => {
      stale = true;
    };
  }, [orgId, website, query, tries]);

  const address = url.trim() ? fullAddress(url.trim()) : '';

  return (
    <div className="w-full rounded-lg bg-slate-100 p-3 text-sm">
      <label className="block">
        <span className="font-semibold">{t('gsc.page')}</span>
        <input
          className="input mt-1"
          dir="ltr"
          maxLength={2000}
          placeholder="https://www.example.com/page"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      {looking && <p className="mt-1 text-xs text-muted">{t('gsc.finding')}</p>}
      {missing && !url && (
        <p className="mt-1 text-xs text-muted">
          {t(missing === 'failed' ? 'gsc.lookFailed' : 'gsc.noPage')}{' '}
          <button type="button" className="underline" onClick={() => setTries((n) => n + 1)}>
            {t('problem.retry')}
          </button>
        </p>
      )}
      {need === 'title' ? (
        address && <PageFix key={address} orgId={orgId} url={address} keyword={query} />
      ) : (
        <ol className="mt-2 space-y-3">
          {address && (
            <>
              <Step n={1} title={t('step.check')}>
                <PageCheck
                  key={address}
                  orgId={orgId}
                  url={address}
                  query={query}
                  auto={url === foundUrl}
                />
              </Step>
              <Step n={2} title={t('step.faq')}>
                <FaqFix key={address} orgId={orgId} url={address} keyword={query} />
              </Step>
              <Step n={3} title={t('step.links')}>
                <LinkIdeas key={address} orgId={orgId} url={address} query={query} />
              </Step>
            </>
          )}
          <Step n={address ? 4 : 1} title={t('step.compare')}>
            <Compare orgId={orgId} url={address} query={query} />
          </Step>
        </ol>
      )}
      {address && <CopyChanges key={address} orgId={orgId} url={address} query={query} />}
    </div>
  );
}
