'use client';

import { ClipboardList } from 'lucide-react';
import { useState } from 'react';
import { allChanges, Written } from '@/lib/all-changes';
import { useI18n } from '@/lib/i18n';
import { localKey } from '@/lib/seo-sync';
import { readWritten, writtenKey } from '@/lib/written';

/** One button that gathers what was written for a page, ready to paste in an email. */
export function CopyChanges({ orgId, url, query }: { orgId: string; url: string; query: string }) {
  const { t, locale } = useI18n();
  const [note, setNote] = useState('');

  async function copy() {
    try {
      // Read on click: the steps above write here as they go.
      const stored = localStorage.getItem(localKey(orgId, 'written'));
      const read = (kind: keyof Written) =>
        readWritten(stored, writtenKey(kind, url, locale, query));
      const text = allChanges(
        url,
        {
          heading: read('heading'),
          title: read('title'),
          faq: read('faq'),
          links: read('links'),
        } as Written,
        {
          page: t('all.page'),
          heading: t('fix.pasteH1'),
          title: t('fix.paste'),
          faq: t('faq.paste'),
          links: t('links.how'),
        },
      );
      if (!text) return setNote(t('all.nothing'));
      await navigator.clipboard.writeText(text);
      setNote(t('seo.copied'));
    } catch {
      setNote(t('det.copyDenied'));
    }
  }

  return (
    <div className="mt-3">
      <button type="button" className="btn-primary btn-sm" onClick={copy}>
        <ClipboardList size={13} aria-hidden /> {t('all.copy')}
      </button>
      <p className="mt-1 text-xs text-muted" role="status">
        {note || t('all.how')}
      </p>
    </div>
  );
}
