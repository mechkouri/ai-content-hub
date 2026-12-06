'use client';

import { ImagePlus, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch, ArticleContent } from '@/lib/api';
import { hasPictures, pictureIdeas, PlacedPicture, placePictures } from '@/lib/article-pictures';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';

/**
 * Two or three pictures for a written article. Each one is drawn from the article's own image idea or from the
 * section it sits in, then all are written into the text (the editor shows them there) and the first also becomes
 * the featured picture. A new article does this by itself; an older one has a button.
 */
export function ArticlePictures({
  orgId,
  contentId,
  article,
  canMake,
  auto,
  dirty,
  onChanged,
}: {
  orgId: string;
  contentId: string;
  /** The saved article, never the unsaved edits: pictures are written into what is stored. */
  article: ArticleContent;
  canMake: boolean;
  /** True right after the article was written. */
  auto: boolean;
  dirty: boolean;
  onChanged: () => void | Promise<void>;
}) {
  const { t } = useI18n();
  const base = `/organizations/${orgId}/content/${contentId}`;
  const [progress, setProgress] = useState('');
  const [note, setNote] = useState('');
  const [made, setMade] = useState(false);
  const started = useRef(false);
  const has = hasPictures(article);

  const make = useCallback(async () => {
    started.current = true;
    setNote('');
    setMade(false);
    const ideas = pictureIdeas(article);
    const placed: PlacedPicture[] = [];
    let reason = '';
    for (let i = 0; i < ideas.length; i++) {
      setProgress(t('ap.making', { n: i + 1, total: ideas.length }));
      try {
        const r = await apiFetch<{ assetId: string }>(`${base}/images/draw`, {
          method: 'POST',
          body: JSON.stringify({ prompt: ideas[i].prompt }),
        });
        placed.push({ assetId: r.assetId, alt: ideas[i].alt, section: ideas[i].section });
      } catch (e) {
        // A limit reached half way keeps the pictures already made.
        reason = describeError(e);
        break;
      }
    }
    if (placed.length) {
      try {
        await apiFetch(base, {
          method: 'PATCH',
          body: JSON.stringify({ content: placePictures(article, placed) }),
        });
        // The first one also becomes the featured picture (used when the article is published).
        await apiFetch(`${base}/images`, {
          method: 'POST',
          body: JSON.stringify({ assetId: placed[0].assetId }),
        }).catch(() => undefined);
        setMade(true);
      } catch (e) {
        reason = describeError(e);
      }
    }
    setNote(
      !placed.length
        ? t('ap.none', { reason })
        : reason
          ? t('ap.partial', { n: placed.length, total: ideas.length, reason })
          : '',
    );
    setProgress('');
    await onChanged();
  }, [article, base, onChanged, t]);

  useEffect(() => {
    if (auto && canMake && !has && !dirty && !started.current) make();
  }, [auto, canMake, has, dirty, make]);

  return (
    <section className="card space-y-3 p-4">
      <h2 className="text-sm font-display text-base font-semibold">{t('ap.title')}</h2>
      {progress ? (
        <div role="status" className="flex items-start gap-3 rounded-lg bg-slate-100 p-3 text-sm">
          <Loader2 size={20} aria-hidden className="mt-0.5 shrink-0 animate-spin text-brand" />
          <div>
            <p className="font-semibold">{progress}</p>
            <p className="text-xs text-muted">{t('ap.stay')}</p>
          </div>
        </div>
      ) : has ? (
        <p className="text-xs text-muted">{made ? t('ap.done') : t('ap.has')}</p>
      ) : (
        <>
          <p className="text-xs text-muted">{t('ap.hint')}</p>
          {canMake && (
            <>
              <button type="button" className="btn-primary w-full" onClick={make} disabled={dirty}>
                <ImagePlus size={15} aria-hidden /> {t('ap.make')}
              </button>
              {dirty && <p className="text-[11px] text-amber-700">{t('ap.saveFirst')}</p>}
            </>
          )}
        </>
      )}
      {note && (
        <p role="alert" className="text-xs text-amber-700">
          {note}
        </p>
      )}
      {!progress && (
        <div className="border-t border-slate-200 pt-3">
          <Link
            href={`/studio/${contentId}/view`}
            target="_blank"
            className="btn-ghost w-full"
            title={t('ap.viewHint')}
          >
            {t('ap.view')} ↗
          </Link>
        </div>
      )}
    </section>
  );
}
