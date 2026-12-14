'use client';

import { ImagePlus, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch, ArticleContent, MediaAsset } from '@/lib/api';
import {
  hasPictures,
  pictureIdeas,
  PlacedPicture,
  placePictures,
  removePictures,
} from '@/lib/article-pictures';
import { describeError } from '@/lib/errors';
import { providerOrder, takePhoto } from '@/lib/free-photos';
import { useI18n } from '@/lib/i18n';
import { PictureSourceChoice, usePictureSource } from './picture-source';

interface FreePhoto {
  id: string;
  provider: string;
  title: string;
  imageUrl: string;
  width: number | null;
  height: number | null;
  credit: string;
}

/**
 * Two or three pictures for a written article. Each one is drawn by the AI, or found among free photos on the
 * internet, from the article's own image idea or the section it sits in. All are written into the text (the editor
 * shows them there) and the first also becomes the featured picture. A free photo keeps its credit as its caption.
 * A new article does this by itself, with the source last chosen on this device; an older one has a button.
 */
export function ArticlePictures({
  orgId,
  contentId,
  language,
  article,
  canMake,
  auto,
  dirty,
  onChanged,
}: {
  orgId: string;
  contentId: string;
  /** The article's language, for the photo descriptions. */
  language: string;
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
  // The automatic pictures wait until the choice is read.
  const [source, setSource] = usePictureSource();

  /** Finds a free photo for each idea and copies it to the media library. Ideas without a photo are skipped. */
  const findPhotos = useCallback(
    async (ideas: ReturnType<typeof pictureIdeas>, placed: PlacedPicture[]) => {
      const stock = `/organizations/${orgId}/stock-images`;
      const providers = await apiFetch<{ id: string; available: boolean }[]>(
        `${stock}/providers`,
      ).catch(() => [{ id: 'openverse', available: true }]);
      const order = providerOrder(providers);
      setProgress(t('ap.finding', { n: 1, total: ideas.length }));
      const { queries, alts } = await apiFetch<{ queries: string[]; alts: string[] }>(
        `${stock}/words`,
        {
          method: 'POST',
          body: JSON.stringify({ ideas: ideas.map((i) => i.prompt), language }),
        },
      );
      const used = new Set<string>();
      let reason = '';
      let missing = false;
      for (let i = 0; i < ideas.length; i++) {
        setProgress(t('ap.finding', { n: i + 1, total: ideas.length }));
        const { photo, saved, error } = await takePhoto(
          order,
          queries[i],
          (provider, q) =>
            apiFetch<FreePhoto[]>(`${stock}?${new URLSearchParams({ q, provider })}`),
          (p) =>
            apiFetch<{ asset: MediaAsset }>(`${stock}/import`, {
              method: 'POST',
              body: JSON.stringify({ imageUrl: p.imageUrl, title: p.title || queries[i] }),
            }),
          used,
        );
        if (error) reason = describeError(error);
        if (!photo || !saved) {
          missing = true;
          continue;
        }
        placed.push({
          assetId: saved.asset.id,
          // Describes the photo that was searched, not the picture the writer imagined.
          alt: alts?.[i] || ideas[i].alt,
          section: ideas[i].section,
          caption: photo.credit,
        });
      }
      return reason || (missing ? t('ap.noPhoto') : '');
    },
    [orgId, language, t],
  );

  /** The client's own photos, chosen by what they are named after. Ideas nothing fits are skipped. */
  const chooseMine = useCallback(
    async (ideas: ReturnType<typeof pictureIdeas>, placed: PlacedPicture[]) => {
      setProgress(t('ap.choosing'));
      const { picks, named } = await apiFetch<{
        picks: ({ assetId: string; alt: string } | null)[];
        named: number;
      }>(`/organizations/${orgId}/stock-images/pick-own`, {
        method: 'POST',
        body: JSON.stringify({ ideas: ideas.map((i) => i.prompt), language }),
      });
      picks.forEach((p, i) => {
        if (p) {
          placed.push({
            assetId: p.assetId,
            alt: p.alt || ideas[i].alt,
            section: ideas[i].section,
          });
        }
      });
      if (!named) return t('ap.noMine');
      return placed.length < ideas.length ? t('ap.noFit') : '';
    },
    [orgId, language, t],
  );

  /** Draws each picture with the AI; a limit reached half way keeps the pictures already made. */
  const drawPictures = useCallback(
    async (ideas: ReturnType<typeof pictureIdeas>, placed: PlacedPicture[]) => {
      for (let i = 0; i < ideas.length; i++) {
        setProgress(t('ap.making', { n: i + 1, total: ideas.length }));
        try {
          const r = await apiFetch<{ assetId: string }>(`${base}/images/draw`, {
            method: 'POST',
            body: JSON.stringify({ prompt: ideas[i].prompt }),
          });
          placed.push({ assetId: r.assetId, alt: ideas[i].alt, section: ideas[i].section });
        } catch (e) {
          return describeError(e);
        }
      }
      return '';
    },
    [base, t],
  );

  const make = useCallback(async () => {
    started.current = true;
    setNote('');
    setMade(false);
    // With pictures already there, the new ones take their place; if none is found the old ones stay.
    const text = has ? removePictures(article) : article;
    const ideas = pictureIdeas(text);
    const placed: PlacedPicture[] = [];
    let reason = '';
    try {
      const fill = source === 'mine' ? chooseMine : source === 'free' ? findPhotos : drawPictures;
      reason = await fill(ideas, placed);
    } catch (e) {
      reason = describeError(e);
    }
    if (placed.length) {
      try {
        await apiFetch(base, {
          method: 'PATCH',
          body: JSON.stringify({ content: placePictures(text, placed) }),
        });
        if (has) {
          // The old featured picture makes room for the new one.
          const old = await apiFetch<{ assetId: string }[]>(`${base}/images`).catch(() => []);
          for (const image of old) {
            await apiFetch(`${base}/images/${image.assetId}`, { method: 'DELETE' }).catch(
              () => undefined,
            );
          }
        }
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
      source === 'mine'
        ? reason
        : !placed.length
          ? t('ap.none', { reason })
          : reason
            ? t('ap.partial', { n: placed.length, total: ideas.length, reason })
            : '',
    );
    setProgress('');
    await onChanged();
  }, [article, base, onChanged, t, source, has, chooseMine, findPhotos, drawPictures]);

  useEffect(() => {
    if (auto && canMake && source && !has && !dirty && !started.current) make();
  }, [auto, canMake, source, has, dirty, make]);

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
        <>
          <p className="text-xs text-muted">{made ? t('ap.done') : t('ap.has')}</p>
          {canMake && (
            <details className="text-sm">
              <summary className="cursor-pointer font-semibold text-brand">
                {t('ap.change')}
              </summary>
              <div className="mt-2 space-y-2">
                <PictureSourceChoice
                  name={`picture-change-${contentId}`}
                  source={source}
                  onChange={setSource}
                />
                <button
                  type="button"
                  className="btn-ghost w-full"
                  onClick={make}
                  disabled={dirty || !source}
                >
                  {t('ap.replace')}
                </button>
                <p className="text-[11px] text-muted">
                  {dirty ? t('ap.saveFirst') : t('ap.replaceHint')}
                </p>
              </div>
            </details>
          )}
        </>
      ) : (
        <>
          <p className="text-xs text-muted">
            {t(source === 'free' ? 'ap.hintFree' : source === 'mine' ? 'ap.hintMine' : 'ap.hint')}
          </p>
          {canMake && (
            <>
              <PictureSourceChoice
                name={`picture-source-${contentId}`}
                source={source}
                onChange={setSource}
              />
              <button
                type="button"
                className="btn-primary w-full"
                onClick={make}
                disabled={dirty || !source}
              >
                <ImagePlus size={15} aria-hidden />{' '}
                {t(
                  source === 'free'
                    ? 'ap.findPhotos'
                    : source === 'mine'
                      ? 'ap.useMine'
                      : 'ap.make',
                )}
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
