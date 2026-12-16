'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { PageCheck } from './page-check';
import { PageFix } from './page-fix';
import { FaqFix } from './faq-fix';
import { LinkIdeas } from './link-ideas';
import { Compare } from './compare';

const fullAddress = (s: string) => (/^https?:\/\//i.test(s) ? s : `https://${s}`);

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
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const site = website.trim();
    if (!site) return;
    let stale = false;
    apiFetch<{ url: string | null }>(`/organizations/${orgId}/seo/find-page`, {
      method: 'POST',
      body: JSON.stringify({ website: fullAddress(site), query }),
    })
      .then((found) => {
        if (stale) return;
        // What the person typed while waiting wins.
        setUrl((typed) => typed || found.url || '');
        setMissing(!found.url);
      })
      .catch(() => {
        if (!stale) setMissing(true);
      })
      .finally(() => {
        if (!stale) setLooking(false);
      });
    return () => {
      stale = true;
    };
  }, [orgId, website, query]);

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
      {missing && !url && <p className="mt-1 text-xs text-muted">{t('gsc.noPage')}</p>}
      {address &&
        (need === 'title' ? (
          <PageFix key={address} orgId={orgId} url={address} keyword={query} />
        ) : (
          <PageCheck key={address} orgId={orgId} url={address} query={query} />
        ))}
      {address && need === 'up' && (
        <FaqFix key={`faq ${address}`} orgId={orgId} url={address} keyword={query} />
      )}
      {address && need === 'up' && (
        <LinkIdeas key={`links ${address}`} orgId={orgId} url={address} query={query} />
      )}
      {need === 'up' && <Compare orgId={orgId} url={address} query={query} />}
    </div>
  );
}
