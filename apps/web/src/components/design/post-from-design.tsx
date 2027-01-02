'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiFetch, MediaAsset, SourceSummary } from '@/lib/api';
import { captionFromDoc } from '@/lib/design/caption';
import type { Doc } from '@/lib/design/doc';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';

type Kind = 'LINKEDIN' | 'FACEBOOK' | 'INSTAGRAM';
type Lang = 'fr' | 'ar' | 'en';
const KINDS: Kind[] = ['LINKEDIN', 'FACEBOOK', 'INSTAGRAM'];
const LIMIT: Record<Kind, number> = { LINKEDIN: 3000, FACEBOOK: 2500, INSTAGRAM: 2200 };

/** Turns the design on screen into a draft post: the picture goes to the media library and onto the post. */
export function PostFromDesign({
  orgId,
  doc,
  exportBlob,
  fileName,
  disabled,
}: {
  orgId: string;
  doc: Doc;
  exportBlob: () => Promise<Blob>;
  fileName: () => string;
  disabled: boolean;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sources, setSources] = useState<SourceSummary[]>([]);
  const [sourceId, setSourceId] = useState('');
  const [kind, setKind] = useState<Kind>('LINKEDIN');
  const [language, setLanguage] = useState<Lang>(locale as Lang);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setText((cur) => cur || captionFromDoc(doc));
    apiFetch<SourceSummary[]>(`/organizations/${orgId}/sources`)
      .then((all) => {
        const ready = all.filter((s) => s.status === 'EXTRACTED');
        setSources(ready);
        setSourceId((id) => id || ready[0]?.id || '');
      })
      .catch((e) => setError(describeError(e)));
    // loaded when the panel opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, orgId]);

  async function create() {
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', new File([await exportBlob()], fileName(), { type: 'image/jpeg' }));
      const asset = await apiFetch<MediaAsset>(`/organizations/${orgId}/media`, {
        method: 'POST',
        body: form,
      });
      const post = await apiFetch<{ piece: { id: string } }>(
        `/organizations/${orgId}/content/from-design`,
        {
          method: 'POST',
          body: JSON.stringify({ sourceId, kind, language, text, assetId: asset.id }),
        },
      );
      router.push(`/studio/${post.piece.id}`);
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button className="btn-ghost" onClick={() => setOpen(true)} disabled={disabled}>
        {t('dz.makePost')}
      </button>
    );
  }
  const over = text.length > LIMIT[kind];
  return (
    <div className="card w-full space-y-3 p-4">
      <h3 className="text-sm font-semibold">{t('dz.makePost')}</h3>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('dz.network')}>
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={kind === k ? 'btn-primary btn-sm' : 'btn-ghost btn-sm'}
          >
            {k === 'LINKEDIN' ? 'LinkedIn' : k === 'FACEBOOK' ? 'Facebook' : 'Instagram'}
          </button>
        ))}
      </div>
      <label className="block text-sm">
        <span className="font-semibold">{t('dz.postText')}</span>
        <textarea
          className="input mt-1 min-h-32"
          value={text}
          onChange={(e) => setText(e.target.value)}
          dir="auto"
        />
        <span className={`text-xs ${over ? 'text-red-600' : 'text-muted'}`}>
          {text.length}/{LIMIT[kind]}
        </span>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="font-semibold">{t('dz.postSource')}</span>
          <select
            className="input mt-1"
            value={sourceId}
            onChange={(e) => setSourceId(e.target.value)}
          >
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title.slice(0, 60)}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="font-semibold">{t('dz.postLanguage')}</span>
          <select
            className="input mt-1"
            value={language}
            onChange={(e) => setLanguage(e.target.value as Lang)}
          >
            <option value="en">English</option>
            <option value="fr">Français</option>
            <option value="ar">العربية</option>
          </select>
        </label>
      </div>
      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          className="btn-primary"
          onClick={create}
          disabled={busy || over || !text.trim() || !sourceId}
        >
          {busy ? t('det.saving') : t('dz.createPost')}
        </button>
        <button className="btn-ghost" onClick={() => setOpen(false)} disabled={busy}>
          {t('dz.cancelPost')}
        </button>
      </div>
      {sources.length === 0 && <p className="text-xs text-muted">{t('dz.postNeedsSource')}</p>}
    </div>
  );
}
