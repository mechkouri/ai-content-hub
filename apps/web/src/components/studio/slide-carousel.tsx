'use client';

import { ChevronLeft, ChevronRight, Download, Loader2, Pencil, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthImage } from '@/components/auth-image';
import { apiBlob, apiFetch, ContentImage } from '@/lib/api';
import { makeSlides } from '@/lib/design/slide-actions';
import { SlidePost, slideNumber, slidesOf, slideTheme, Theme, THEMES } from '@/lib/design/slides';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { MessageKey } from '@/lib/i18n/messages';
import { slideEntryName, zipFiles, zipName } from '@/lib/zip';

/** The pictures of a social post (Instagram, Facebook or LinkedIn), as people will swipe them, with a way to make and to edit them. */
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
  content: SlidePost;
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
  const [theme, setTheme] = useState<Theme>('pro');
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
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
    setAsking(false);
    setProgress(t('sl.photo'));
    try {
      const { photoError } = await makeSlides(orgId, contentId, content, theme, (step, total) =>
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
  }, [orgId, contentId, content, theme, load, onChanged, t]);

  useEffect(() => {
    if (autoMake && canMake && images?.length === 0 && !started.current) make();
  }, [autoMake, canMake, images, make]);

  /** All the pictures in posting order as one file, to upload to Instagram from a phone or computer. */
  async function downloadAll() {
    if (!images?.length) return;
    setSaving(true);
    setError('');
    try {
      const files = await Promise.all(
        images.map(async (image, position) => {
          const blob = await apiBlob(`/organizations/${orgId}/media/${image.assetId}/content`);
          return {
            name: slideEntryName(position, images.length, image.asset.filename, blob.type),
            data: new Uint8Array(await blob.arrayBuffer()),
          };
        }),
      );
      const zip = new Blob([zipFiles(files) as BlobPart], { type: 'application/zip' });
      const url = URL.createObjectURL(zip);
      const a = document.createElement('a');
      a.href = url;
      a.download = zipName((content.caption ?? '').split(/\r?\n/)[0]);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(describeError(e));
    }
    setSaving(false);
  }

  const total = images?.length ?? 0;
  const current = images?.[Math.min(at, total - 1)];
  const go = (step: number) => setAt((v) => (Math.min(v, total - 1) + step + total) % total);
  const ours = images?.find((i) => slideNumber(i.asset.filename));
  const shown = ours ? slideTheme(ours.asset.filename) : null;

  const picker = (
    <label className="flex w-full items-center gap-2 text-sm">
      <span className="shrink-0 font-medium">{t('sl.style')}</span>
      <select className="input" value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
        {THEMES.map((id) => (
          <option key={id} value={id}>
            {t(`sl.style.${id}` as MessageKey)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="mt-3 space-y-2">
      {progress ? (
        <div
          role="status"
          className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-3 rounded-lg bg-slate-100 p-4 text-center text-sm text-slate-600"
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
              className="h-auto min-h-40 w-full rounded-lg bg-slate-100 object-contain"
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
          <button
            type="button"
            className="btn-ghost w-full"
            onClick={downloadAll}
            disabled={saving}
          >
            {saving ? (
              <Loader2 size={15} aria-hidden className="animate-spin" />
            ) : (
              <Download size={15} aria-hidden />
            )}{' '}
            {saving
              ? t('sl.downloading')
              : total === 1
                ? t('sl.downloadOne')
                : t('sl.downloadAll', { n: total })}
          </button>
          {canMake && ours && (
            <div className="space-y-2 border-t border-slate-200 pt-2">
              {picker}
              {asking ? (
                <>
                  <p className="text-xs text-amber-700">{t('sl.remakeWarn')}</p>
                  <div className="flex gap-2">
                    <button type="button" className="btn-primary flex-1" onClick={make}>
                      {t('sl.remakeYes')}
                    </button>
                    <button type="button" className="btn-ghost" onClick={() => setAsking(false)}>
                      {t('common.cancel')}
                    </button>
                  </div>
                </>
              ) : (
                <button type="button" className="btn-ghost w-full" onClick={() => setAsking(true)}>
                  <Sparkles size={15} aria-hidden /> {t('sl.remake')}
                  {shown !== theme && ` · ${t(`sl.style.${theme}` as MessageKey)}`}
                </button>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-3 rounded-lg bg-slate-100 p-4 text-center">
          {images === null ? (
            <p className="text-sm text-muted">{t('common.loading')}</p>
          ) : (
            <>
              <p className="text-sm text-slate-600">
                {slidesOf(content).length === 1
                  ? t('sl.noneOne')
                  : t('sl.none', { n: slidesOf(content).length })}
              </p>
              {canMake && picker}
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
