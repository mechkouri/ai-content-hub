'use client';

import { FolderUp, ImagePlus } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthImage } from '@/components/auth-image';
import { apiFetch, MediaAsset } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { isPicture, photoName } from '@/lib/my-photos';
import { shrinkPicture } from '@/lib/shrink-picture';

type MyPhoto = MediaAsset & { named: boolean };

/** The client's own photos: add a whole folder, and say what each one shows so the app can choose. */
export function MyPhotos({
  orgId,
  canUpload,
  canDelete,
}: {
  orgId: string;
  canUpload: boolean;
  canDelete: boolean;
}) {
  const { t, locale } = useI18n();
  const base = `/organizations/${orgId}/media`;
  const [photos, setPhotos] = useState<MyPhoto[] | null>(null);
  const [progress, setProgress] = useState('');
  const [note, setNote] = useState('');
  const [dragging, setDragging] = useState(false);
  const folder = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const list = await apiFetch<MyPhoto[]>(`${base}?photos=1`);
      setPhotos(list);
      return list;
    } catch (e) {
      setNote(describeError(e));
      setPhotos([]);
      return [];
    }
  }, [base]);

  useEffect(() => {
    void load();
  }, [load]);

  async function add(chosen: File[]) {
    const pictures = chosen.filter((f) => isPicture(f.name));
    const known = new Set((photos ?? []).map((p) => p.filename.toLowerCase()));
    let added = 0;
    let skipped = chosen.length - pictures.length;
    let reason = '';
    setNote('');
    for (const [i, file] of pictures.entries()) {
      setProgress(t('mine.adding', { n: i + 1, total: pictures.length }));
      const name = photoName(file.webkitRelativePath, file.name);
      // The same folder added twice must not double the photos.
      if (known.has(name.toLowerCase())) {
        skipped++;
        continue;
      }
      try {
        const form = new FormData();
        form.append('name', name);
        form.append('file', await shrinkPicture(file), name);
        await apiFetch(`${base}?photos=1`, { method: 'POST', body: form });
        added++;
      } catch (e) {
        skipped++;
        reason = describeError(e);
      }
    }
    const message = `${t('mine.added', { n: added, skipped })} ${reason}`;
    const failed = await nameAll(await load());
    setNote(`${message} ${failed}`);
  }

  /** Has the AI name the photos whose file name says nothing. Stops at the first refusal and says why. */
  async function nameAll(list: MyPhoto[]) {
    const unclear = list.filter((p) => !p.named);
    let failed = '';
    for (const [i, photo] of unclear.entries()) {
      setProgress(t('mine.looking', { n: i + 1, total: unclear.length }));
      try {
        await apiFetch(`/organizations/${orgId}/stock-images/name-photo`, {
          method: 'POST',
          body: JSON.stringify({ assetId: photo.id, language: locale }),
        });
      } catch (e) {
        failed = describeError(e);
        break;
      }
    }
    setProgress('');
    if (unclear.length) await load();
    return failed;
  }

  async function rename(photo: MyPhoto, words: string) {
    const name = words.trim();
    if (!name || `${name}.jpg` === photo.filename) return;
    try {
      await apiFetch(`${base}/${photo.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: `${name}.jpg` }),
      });
      await load();
    } catch (e) {
      setNote(describeError(e));
    }
  }

  async function remove(photo: MyPhoto) {
    if (!confirm(t('media.confirmDelete', { name: photo.filename }))) return;
    try {
      await apiFetch(`${base}/${photo.id}`, { method: 'DELETE' });
      await load();
    } catch (e) {
      setNote(describeError(e));
    }
  }

  const picked = (input: HTMLInputElement) => {
    const chosen = Array.from(input.files ?? []);
    input.value = '';
    if (chosen.length) void add(chosen);
  };
  const unnamed = photos?.filter((p) => !p.named).length ?? 0;

  return (
    <section
      className={`card space-y-4 p-6 ${dragging ? 'ring-2 ring-brand' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        if (canUpload) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (canUpload && !progress) void add(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-xl">
          <h2 className="font-display text-lg font-semibold">{t('mine.title')}</h2>
          <p className="text-sm text-muted">{t('mine.subtitle')}</p>
        </div>
        {canUpload && (
          <div className="flex flex-wrap gap-2">
            <input
              ref={folder}
              type="file"
              multiple
              className="hidden"
              {...{ webkitdirectory: '' }}
              onChange={(e) => picked(e.target)}
            />
            <input
              ref={files}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => picked(e.target)}
            />
            <button
              type="button"
              className="btn-primary"
              disabled={!!progress}
              onClick={() => folder.current?.click()}
            >
              <FolderUp size={16} aria-hidden /> {t('mine.folder')}
            </button>
            <button
              type="button"
              className="btn-ghost"
              disabled={!!progress}
              onClick={() => files.current?.click()}
            >
              <ImagePlus size={16} aria-hidden /> {t('mine.photos')}
            </button>
          </div>
        )}
      </div>

      {(progress || note) && (
        <p role="status" className="rounded-lg bg-slate-100 p-3 text-sm">
          {progress || note}
        </p>
      )}
      {unnamed > 0 && !progress && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          <p>{t('mine.unnamed', { n: unnamed })}</p>
          {canUpload && (
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={async () => {
                setNote('');
                setNote(await nameAll(photos ?? []));
              }}
            >
              {t('mine.nameThem')}
            </button>
          )}
        </div>
      )}
      {canUpload && <p className="text-xs text-muted">{t('mine.privacy')}</p>}

      {photos === null ? (
        <p className="text-sm text-muted">{t('common.loading')}</p>
      ) : photos.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">
          {t('mine.empty')}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {photos.map((p) => (
            <li key={p.id} className="overflow-hidden rounded-xl border border-line">
              <AuthImage
                orgId={orgId}
                assetId={p.id}
                alt={p.filename}
                className="h-36 w-full bg-slate-50 object-cover"
              />
              <div className="space-y-1 p-2">
                <input
                  key={p.filename}
                  className={`input text-xs ${p.named ? '' : 'border-amber-400'}`}
                  dir="auto"
                  maxLength={90}
                  disabled={!canUpload}
                  aria-label={t('mine.what')}
                  placeholder={t('mine.what')}
                  defaultValue={p.named ? p.filename.replace(/\.[^.]*$/, '') : ''}
                  onBlur={(e) => void rename(p, e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                />
                {canDelete && (
                  <button
                    type="button"
                    className="text-xs text-muted underline"
                    onClick={() => void remove(p)}
                  >
                    {t('common.delete')}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
