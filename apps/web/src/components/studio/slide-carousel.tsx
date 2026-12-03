'use client';

import { ChevronLeft, ChevronRight, Loader2, Pencil, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthImage } from '@/components/auth-image';
import { apiFetch, ContentImage, InstagramContent } from '@/lib/api';
import { makeSlides } from '@/lib/design/slide-actions';
import { slidesOf } from '@/lib/design/slides';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';

/** The pictures of an Instagram post, as people will swipe them, with a way to make and to edit them. */
export function SlideCarousel({
  orgId,
  contentId,
  content,
  canMake,
  autoMake,
  version,
  onChanged,
}: {
  orgId: string;
  contentId: string;
  content: InstagramContent;
  canMake: boolean;
  /** True right after the post was written: the slides are made without being asked. */
  autoMake: boolean;
  /** Changes when the post is reloaded, so pictures added or removed elsewhere show up. */
  version: unknown;
  onChanged: () => void | Promise<void>;
}) {
  const { t } = useI18n();
  const [images, setImages] = useState<ContentImage[] | null>(null);
  const [at, setAt] = useState(0);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const started = useRef(false);

  const load = useCallback(async () => {
    try {
      setImages(
        await apiFetch<ContentImage[]>(`/organizations/${orgId}/content/${contentId}/images`),
      );
    } catch (e) {
      setError(describeError(e));
    }
  }, [orgId, contentId]);

  useEffect(() => {
    // While slides are being made the list is half built; it is read once at the end.
    if (!progress) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, version]);

  const make = useCallback(async () => {
    started.current = true;
    setError('');
    setNote('');
    setProgress(t('sl.photo'));
    try {
      const { photoError } = await makeSlides(orgId, contentId, content, (step, total) =>
        setProgress(step === 'photo' ? t('sl.photo') : t('sl.slide', { n: step + 1, total })),
      );
      if (photoError) setNote(`${t('sl.noPhoto')} ${describeError(photoError)}`);
    } catch (e) {
      setError(describeError(e));
    }
    setProgress('');
    setAt(0);
    await load();
    await onChanged();
  }, [orgId, contentId, content, load, onChanged, t]);

  useEffect(() => {
    if (autoMake && canMake && images?.length === 0 && !started.current) make();
  }, [autoMake, canMake, images, make]);

  const total = images?.length ?? 0;
  const current = images?.[Math.min(at, total - 1)];
  const go = (step: number) => setAt((v) => (Math.min(v, total - 1) + step + total) % total);

  return (
    <div className="mt-3 space-y-2">
      {progress ? (
        <div
          role="status"
          className="flex aspect-square w-full flex-col items-center justify-center gap-3 rounded-lg bg-slate-100 p-4 text-center text-sm text-slate-600"
        >
          <Loader2 size={28} aria-hidden className="animate-spin text-brand" />
          <p className="font-semibold">{progress}</p>
          <p className="text-xs text-muted">{t('sl.stay')}</p>
        </div>
      ) : current ? (
        <>
          <div className="relative" dir="ltr">
            <AuthImage
              key={current.assetId}
              orgId={orgId}
              assetId={current.assetId}
              alt={current.altText ?? t('sl.slideN', { n: at + 1 })}
              className="aspect-square w-full rounded-lg bg-slate-100 object-contain"
            />
            {total > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => go(-1)}
                  aria-label={t('sl.previous')}
                  className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 shadow hover:bg-white"
                >
                  <ChevronLeft size={18} aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => go(1)}
                  aria-label={t('sl.next')}
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 shadow hover:bg-white"
                >
                  <ChevronRight size={18} aria-hidden />
                </button>
              </>
            )}
          </div>
          {total > 1 && (
            <div className="flex items-center justify-center" dir="ltr">
              {images!.map((i, n) => (
                <button
                  key={i.id}
                  type="button"
                  onClick={() => setAt(n)}
                  aria-label={t('sl.slideN', { n: n + 1 })}
                  aria-current={n === at}
                  className="p-1"
                >
                  <span
                    className={`block h-2 w-2 rounded-full ${n === at ? 'bg-brand' : 'bg-slate-300'}`}
                  />
                </button>
              ))}
            </div>
          )}
          {canMake && (
            <Link
              href={`/design?post=${contentId}&picture=${current.assetId}`}
              className="btn-primary w-full"
            >
              <Pencil size={15} aria-hidden /> {t('sl.edit')}
            </Link>
          )}
        </>
      ) : (
        <div className="flex aspect-square w-full flex-col items-center justify-center gap-3 rounded-lg bg-slate-100 p-4 text-center">
          {images === null ? (
            <p className="text-sm text-muted">{t('common.loading')}</p>
          ) : (
            <>
              <p className="text-sm text-slate-600">
                {t('sl.none', { n: slidesOf(content).length })}
              </p>
              {canMake && (
                <button type="button" className="btn-primary" onClick={make}>
                  <Sparkles size={15} aria-hidden /> {t('sl.make')}
                </button>
              )}
            </>
          )}
        </div>
      )}
      {note && <p className="text-xs text-amber-700">{note}</p>}
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
