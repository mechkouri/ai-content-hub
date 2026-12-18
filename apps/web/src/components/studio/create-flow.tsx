'use client';

import { Check, FileUp, Folder, Loader2, Mic, PenLine } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DragEvent, FormEvent, useEffect, useRef, useState } from 'react';
import { KindBadge } from '@/components/dashboard/widgets';
import { useVoiceSupported } from '@/components/voice-typing';
import {
  apiFetch,
  BrandKit,
  CONTENT_KINDS,
  ContentDetail,
  ContentKind,
  LANG_LABELS,
  SourceDetail,
  SourceSummary,
  STYLE_OPTIONS,
  TONE_OPTIONS,
} from '@/lib/api';
import { BUSINESS_TYPES, BusinessType, businessTable } from '@/lib/business-ideas';
import {
  CreateMode,
  DEFAULT_SETTINGS,
  DraftSettings,
  draftOptions,
  fillFor,
  isLink,
  linkLanguage,
  pickSource,
  topicInstructions,
  whatIsMissing,
} from '@/lib/create-flow';
import { DICTATE_EVENT } from '@/lib/dictation';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { PictureSourceChoice, usePictureSource } from './picture-source';
import type { MessageKey } from '@/lib/i18n/messages';
import { POSTS_PER_PLATFORM, postPlan } from '@/lib/post-angles';
import { createDrafts } from '@/lib/quick-create';
import { readBriefHandoff, SeoBrief } from '@/lib/seo-brief';
import { pageAfterWriting } from '@/lib/design/slides';

/** A new social post makes its pictures, and a new article its own, as soon as it opens. */
const pageOf = (m: { kind: ContentKind; id: string }) => pageAfterWriting(m);

const FILE_TYPES =
  '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/**
 * The one way to create: say what it is about (write, speak, upload or reuse a document), choose where it
 * will be published, press one button. Everything else has a sensible default.
 */
export function CreateFlow({
  orgId,
  sources,
  onCreated,
}: {
  orgId: string;
  /** Documents already read; null while loading. */
  sources: SourceSummary[] | null;
  /** Called when documents or drafts were added and we stay on this page. */
  onCreated: () => void | Promise<void>;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const base = `/organizations/${orgId}`;
  const voice = useVoiceSupported();

  const [mode, setMode] = useState<CreateMode>('write');
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [sourceId, setSourceId] = useState('');
  const [facts, setFacts] = useState<{ verified: number; unverified: number } | null>(null);
  const [kinds, setKinds] = useState<ContentKind[]>(['INSTAGRAM']);
  const [settings, setSettings] = useState<DraftSettings>(DEFAULT_SETTINGS);
  const [topicTitle, setTopicTitle] = useState('');
  const [brief, setBrief] = useState<SeoBrief['brief'] | null>(null);
  const [step, setStep] = useState<'' | 'reading' | 'writing'>('');
  const [done, setDone] = useState(0);
  const [made, setMade] = useState<{ kind: ContentKind; id: string }[]>([]);
  const [error, setError] = useState('');
  const [reviewId, setReviewId] = useState('');
  const [business, setBusiness] = useState<BusinessType | ''>('');
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fromAddress = useRef('');
  // A subject picked on another page, still waiting to be filled in from the person's own material.
  const toFill = useRef<{ topic: string; instructions: string } | null>(null);
  const [filled, setFilled] = useState('');
  const [ownDetails, setOwnDetails] = useState(false);
  const [natural, setNatural] = useState(true);
  const [perPlatform, setPerPlatform] = useState(1);
  // Read by the article page when it adds the pictures of a new article.
  const [picturesFrom, setPicturesFrom] = usePictureSource();

  const set = (key: keyof DraftSettings) => (value: string) =>
    setSettings((s) => ({ ...s, [key]: value }));

  // Shortcuts from other pages: ?sourceId= (a document), ?kind= (dashboard), ?topic=&keyword= (SEO plan).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const wanted = params.get('sourceId');
    if (wanted) {
      fromAddress.current = wanted;
      setMode('saved');
      setSourceId(wanted);
    }
    const kind = CONTENT_KINDS.find((k) => k.id === params.get('kind'));
    if (kind) setKinds([kind.id]);
    const topic = params.get('topic')?.slice(0, 200);
    if (topic) {
      setKinds(['ARTICLE']);
      set('keyword')(params.get('keyword')?.slice(0, 80) ?? '');
      set('instructions')(
        topicInstructions(topic, params.get('instructions')?.slice(0, 500) ?? '', !!wanted),
      );
      const language = linkLanguage(params.get('language'));
      if (language) set('language')(language);
      setTopicTitle(topic.slice(0, 150));
      setText(t('qc.topicTemplate', { topic: topic.replace(/[[\]]/g, '') }));
      if (!wanted)
        toFill.current = { topic, instructions: params.get('instructions')?.slice(0, 500) ?? '' };
      // "Write this article" from the prepared brief: the article follows it.
      if (params.get('brief') === '1') {
        try {
          setBrief(readBriefHandoff(window.sessionStorage, params.get('keyword') ?? ''));
        } catch {
          /* without storage the article is written without the brief */
        }
      }
    }
    try {
      const saved = localStorage.getItem('aich.business');
      if (BUSINESS_TYPES.includes(saved as BusinessType)) setBusiness(saved as BusinessType);
    } catch {
      /* remembering the choice is optional */
    }
    // only when the page opens, so a language change never overwrites what was typed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Nothing left to type: the closest saved document, or else the business website, is chosen for the person.
  useEffect(() => {
    const request = toFill.current;
    if (!request || sources === null) return;
    toFill.current = null;
    void (async () => {
      let website: string | null = null;
      try {
        website =
          (await apiFetch<BrandKit | null>(`${base}/brand-kits/active`))?.websiteUrl ?? null;
      } catch {
        /* without a brand kit, only saved documents are used */
      }
      const fill = fillFor(request.topic, sources, website);
      if (!fill) return;
      set('instructions')(topicInstructions(request.topic, request.instructions, true));
      if ('link' in fill) {
        setText(fill.link);
        setFilled(fill.link);
      } else {
        fromAddress.current = fill.sourceId;
        setMode('saved');
        setSourceId(fill.sourceId);
        setFilled(sources.find((s) => s.id === fill.sourceId)?.title ?? '');
      }
    })();
  }, [sources, base]);

  // A saved document must be one of the list.
  useEffect(() => {
    if (mode !== 'saved' || !sources?.length) return;
    const ids = sources.map((s) => s.id);
    setSourceId(pickSource(sourceId, fromAddress.current, ids));
  }, [mode, sources, sourceId]);

  useEffect(() => {
    setFacts(null);
    if (mode !== 'saved' || !sourceId) return;
    let live = true;
    apiFetch<SourceDetail>(`${base}/sources/${sourceId}`)
      .then(
        (d) =>
          live &&
          setFacts({ verified: d.facts.length - d.unverifiedCount, unverified: d.unverifiedCount }),
      )
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [mode, sourceId, base]);

  const busy = step !== '';
  const missing = whatIsMissing({
    mode,
    text,
    hasFile: !!file,
    sourceId,
    confirmed: facts?.verified ?? null,
    kinds: kinds.length,
  });

  const pickBusiness = (b: BusinessType | '') => {
    setBusiness(b);
    try {
      localStorage.setItem('aich.business', b);
    } catch {
      /* remembering the choice is optional */
    }
  };

  const toggle = (k: ContentKind) =>
    setKinds((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]));

  const drop = (e: DragEvent) => {
    e.preventDefault();
    if (!busy) setFile(e.dataTransfer.files?.[0] ?? null);
  };

  /** Saves what was written or uploaded as a document and returns its id, or null if it cannot be used. */
  async function readInput(): Promise<string | null> {
    let src: SourceDetail;
    if (mode === 'file') {
      const form = new FormData();
      form.append('file', file as File);
      src = await apiFetch<SourceDetail>(`${base}/sources/file`, { method: 'POST', body: form });
    } else {
      const value = text.trim();
      const link = isLink(value);
      src = await apiFetch<SourceDetail>(`${base}/sources/${link ? 'url' : 'text'}`, {
        method: 'POST',
        body: JSON.stringify(
          link ? { url: value } : { text: value, ...(topicTitle ? { title: topicTitle } : {}) },
        ),
      });
    }
    const readFailed = src.extraction && !src.extraction.ok;
    if (readFailed || src.facts.length - src.unverifiedCount === 0) {
      setError(readFailed ? src.extraction?.message || t('qc.readFailed') : t('qc.noFacts'));
      setReviewId(src.source.id);
      return null;
    }
    return src.source.id;
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    if (missing || busy) return;
    setError('');
    setReviewId('');
    setMade([]);
    setDone(0);
    try {
      let id = sourceId;
      if (mode !== 'saved') {
        setStep('reading');
        const read = await readInput();
        if (!read) return setStep('');
        id = read;
      }
      setStep('writing');
      const plan = postPlan(kinds, perPlatform);
      let next = 0; // the drafts are written one after the other, in the order of the plan
      const result = await createDrafts(
        plan.map((p) => p.kind as ContentKind),
        async (kind) => {
          const angle = plan[next++]?.angle;
          const res = await apiFetch<ContentDetail>(`${base}/content/generate`, {
            method: 'POST',
            body: JSON.stringify({
              sourceId: id,
              kind,
              options: draftOptions(kind, settings, brief, natural, angle),
            }),
          });
          return res.piece.id;
        },
        setDone,
      );
      if (result.made.length === 1 && result.failed.length === 0) {
        router.push(pageOf(result.made[0]));
        return;
      }
      setMade(result.made);
      await onCreated();
      if (result.failed.length) {
        const names = result.failed.map((f) => t(`kind.${f.kind}`)).join(', ');
        setError(`${names}: ${describeError(result.failed[0].error)}`);
        // Try again only what failed, from the document already saved, so it is not saved twice.
        setMode('saved');
        setSourceId(id);
        setKinds([...new Set(result.failed.map((f) => f.kind))]);
        setPerPlatform(1);
      }
      setStep('');
    } catch (err) {
      setError(describeError(err));
      setStep('');
    }
  }

  const tabs: { id: CreateMode; label: MessageKey; icon: typeof PenLine }[] = [
    { id: 'write', label: voice ? 'create.tab.write' : 'create.tab.type', icon: PenLine },
    { id: 'file', label: 'create.tab.file', icon: FileUp },
    ...(sources?.length
      ? [{ id: 'saved' as const, label: 'create.tab.saved' as const, icon: Folder }]
      : []),
  ];

  const table = businessTable(locale);
  const planned = postPlan(kinds, perPlatform);
  const heading = (n: number, label: MessageKey) => (
    <h2 className="flex items-center gap-2 font-display text-base font-semibold">
      <span
        aria-hidden
        className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs text-white"
      >
        {n}
      </span>
      {t(label)}
    </h2>
  );

  const choice = (
    label: MessageKey,
    value: string,
    onChange: (v: string) => void,
    options: [string, string][],
  ) => (
    <label className="block text-sm">
      <span className="font-semibold">{t(label)}</span>
      <select
        className="input mt-1"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={busy}
      >
        {options.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <form onSubmit={create} className="card space-y-6 p-4 sm:p-6">
      <section className="space-y-3">
        {heading(1, 'create.about')}
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('create.about')}>
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              disabled={busy}
              aria-pressed={mode === id}
              onClick={() => setMode(id)}
              className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold ${
                mode === id
                  ? 'border-brand bg-brand-soft text-brand-dark'
                  : 'border-line hover:border-slate-300'
              }`}
            >
              <Icon size={16} aria-hidden />
              {t(label)}
            </button>
          ))}
        </div>

        {filled && (
          <p role="status" className="rounded-lg bg-brand-soft p-3 text-sm" dir="auto">
            {t('create.filled', { name: filled })}{' '}
            <button
              type="button"
              className="font-semibold underline"
              disabled={busy}
              onClick={() => {
                setFilled('');
                setText('');
                setMode('write');
                setOwnDetails(true);
              }}
            >
              {t('create.ownDetails')}
            </button>
          </p>
        )}

        {mode === 'write' && (
          <div className="space-y-2">
            <textarea
              ref={textRef}
              className="input min-h-36 text-base"
              rows={6}
              maxLength={50000}
              dir="auto"
              placeholder={
                ownDetails ? t('create.ownAsk', { topic: topicTitle }) : t('qc.placeholder')
              }
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={busy}
              aria-label={t('create.about')}
              aria-describedby="create-hint"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p id="create-hint" className="text-xs text-muted">
                {t('create.writeHint')}
              </p>
              {voice && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent(DICTATE_EVENT, { detail: textRef.current }),
                    )
                  }
                  // Keeps the cursor in the text box.
                  onMouseDown={(e) => e.preventDefault()}
                  className="flex items-center gap-2 rounded-full border border-brand px-4 py-2 text-sm font-semibold text-brand hover:bg-brand-soft"
                >
                  <Mic size={16} aria-hidden />
                  {t('voice.speak')}
                </button>
              )}
            </div>
            <details className="text-sm">
              <summary className="cursor-pointer font-semibold text-brand">
                {t('create.ideas')}
              </summary>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <select
                  className="input !w-auto"
                  value={business}
                  onChange={(e) => pickBusiness(e.target.value as BusinessType | '')}
                  disabled={busy}
                  aria-label={t('qc.business')}
                >
                  <option value="">{t('create.yourBusiness')}</option>
                  {BUSINESS_TYPES.map((b) => (
                    <option key={b} value={b}>
                      {table[b].label}
                    </option>
                  ))}
                </select>
                {business &&
                  table[business].ideas.map((idea) => (
                    <button
                      key={idea.title}
                      type="button"
                      disabled={busy}
                      onClick={() => setText(idea.text)}
                      className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold hover:border-brand hover:bg-brand-soft"
                    >
                      {idea.title}
                    </button>
                  ))}
              </div>
            </details>
          </div>
        )}

        {mode === 'file' && (
          <div onDragOver={(e) => e.preventDefault()} onDrop={drop}>
            <input
              ref={fileRef}
              type="file"
              accept={FILE_TYPES}
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className="flex min-h-36 w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 p-6 text-sm text-muted hover:border-brand hover:text-brand"
            >
              <FileUp size={28} aria-hidden />
              <span className="font-semibold" dir="auto">
                {file ? file.name : t('src.chooseFile')}
              </span>
              <span className="text-xs">
                {file ? t('src.kb', { n: (file.size / 1024).toFixed(0) }) : t('src.fileHint')}
              </span>
            </button>
          </div>
        )}

        {mode === 'saved' && (
          <div className="space-y-2 text-sm">
            <select
              className="input"
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
              disabled={busy}
              aria-label={t('create.tab.saved')}
            >
              {(sources ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
            <p className="text-slate-600">
              {facts === null ? (
                t('form.checking')
              ) : (
                <>
                  <span className="font-semibold text-green-700">
                    {t('studio.verifiedN', { n: facts.verified })}
                  </span>
                  {facts.unverified > 0 && (
                    <>
                      {' · '}
                      <span className="font-semibold text-amber-700">
                        {t('studio.unverifiedN', { n: facts.unverified })}
                      </span>{' '}
                      <Link href={`/sources/${sourceId}`} className="text-brand underline">
                        {t('studio.review')}
                      </Link>
                    </>
                  )}
                </>
              )}
            </p>
          </div>
        )}
      </section>

      <section className="space-y-3">
        {heading(2, 'create.where')}
        <div
          className="grid grid-cols-2 gap-3 lg:grid-cols-4"
          role="group"
          aria-label={t('create.where')}
        >
          {CONTENT_KINDS.map((k) => {
            const on = kinds.includes(k.id);
            return (
              <button
                key={k.id}
                type="button"
                disabled={busy}
                aria-pressed={on}
                onClick={() => toggle(k.id)}
                title={t(`kind.blurb.${k.id}`)}
                className={`relative flex flex-col items-center gap-2 rounded-xl border-2 p-3 text-center transition sm:flex-row sm:gap-3 sm:text-start ${
                  on ? 'border-brand bg-brand-soft' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <KindBadge kind={k.id} />
                <span className="min-w-0 text-sm font-semibold sm:flex-1">{t(`kind.${k.id}`)}</span>
                <span
                  aria-hidden
                  className={`absolute end-2 top-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border sm:static ${
                    on ? 'border-brand bg-brand text-white' : 'border-slate-300'
                  }`}
                >
                  {on && <Check size={12} />}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {kinds.some((k) => k !== 'ARTICLE') && (
        <label className="block text-sm">
          <span className="font-semibold">{t('create.perPlatform')}</span>
          <select
            className="input mt-1 sm:w-64"
            value={perPlatform}
            onChange={(e) => setPerPlatform(Number(e.target.value))}
            disabled={busy}
          >
            {POSTS_PER_PLATFORM.map((n) => (
              <option key={n} value={n}>
                {t('create.perPlatformN', { n })}
              </option>
            ))}
          </select>
          {perPlatform > 1 && (
            <span className="mt-1 block text-xs text-muted">{t('create.perPlatformHint')}</span>
          )}
        </label>
      )}

      {kinds.includes('ARTICLE') && (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={natural}
            onChange={(e) => setNatural(e.target.checked)}
            disabled={busy}
          />
          <span>
            <span className="font-semibold">{t('create.natural')}</span>
            <span className="block text-xs text-muted">{t('create.naturalHint')}</span>
          </span>
        </label>
      )}

      {kinds.includes('ARTICLE') && (
        <PictureSourceChoice
          name="create-picture-source"
          source={picturesFrom}
          onChange={setPicturesFrom}
          disabled={busy}
        />
      )}

      <details className="rounded-xl border border-line p-4">
        <summary className="cursor-pointer text-sm font-semibold">
          {t('studio.moreOptions')}
          <span className="ms-2 text-xs font-normal text-muted">{t('studio.moreOptionsHint')}</span>
        </summary>
        <div className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {choice('studio.language', settings.language, set('language'), [
              ['', t('studio.langAuto')],
              ...Object.entries(LANG_LABELS),
            ])}
            {choice(
              'studio.style',
              settings.style,
              set('style'),
              STYLE_OPTIONS.map((s) => [s, t(`style.${s}` as MessageKey)]),
            )}
            {choice(
              'studio.tone',
              settings.tone,
              set('tone'),
              TONE_OPTIONS.map((s) => [s, t(`tone.${s}` as MessageKey)]),
            )}
            {choice('studio.length', settings.length, set('length'), [
              ['short', t('len.short')],
              ['medium', t('len.medium')],
              ['long', t('len.long')],
            ])}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="font-semibold">{t('studio.audience')}</span>
              <input
                className="input mt-1"
                maxLength={150}
                placeholder={t('studio.audiencePh')}
                value={settings.audience}
                onChange={(e) => set('audience')(e.target.value)}
                disabled={busy}
              />
            </label>
            {kinds.includes('ARTICLE') && (
              <label className="block text-sm">
                <span className="font-semibold">{t('studio.keyword')}</span>
                <input
                  className="input mt-1"
                  maxLength={80}
                  placeholder={t('studio.keywordPh')}
                  value={settings.keyword}
                  onChange={(e) => set('keyword')(e.target.value)}
                  disabled={busy}
                />
              </label>
            )}
          </div>
          {brief && kinds.includes('ARTICLE') && (
            <p className="rounded-lg bg-brand-soft p-3 text-sm" role="status">
              {t('qc.briefUsed', { n: brief.outline.filter((h) => h.level === 2).length })}{' '}
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => setBrief(null)}
              >
                {t('qc.briefDrop')}
              </button>
            </p>
          )}
          <label className="block text-sm">
            <span className="font-semibold">{t('studio.extra')}</span>
            <textarea
              className="input mt-1"
              rows={2}
              maxLength={500}
              placeholder={t('studio.extraPh')}
              value={settings.instructions}
              onChange={(e) => set('instructions')(e.target.value)}
              disabled={busy}
            />
          </label>
        </div>
      </details>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            className="btn-primary w-full sm:w-auto sm:min-w-64"
            disabled={busy || missing !== null}
          >
            {busy
              ? t('studio.writing')
              : planned.length > 1
                ? t('qc.goN', { n: planned.length })
                : t('qc.go')}
          </button>
          {!busy && missing && (
            <p className={`text-sm ${missing === 'blanks' ? 'text-amber-700' : 'text-muted'}`}>
              {t(`create.need.${missing}`)}
            </p>
          )}
        </div>

        {busy && (
          <div role="status" className="rounded-xl border border-line p-4 text-sm">
            <ol className="space-y-2">
              {mode !== 'saved' && (
                <li className="flex items-center gap-2">
                  {step === 'reading' ? (
                    <Loader2 size={16} aria-hidden className="animate-spin text-brand" />
                  ) : (
                    <Check size={16} aria-hidden className="text-green-700" />
                  )}
                  {t('qc.reading')}
                </li>
              )}
              {planned.map(({ kind }, i) => {
                const k = kind as ContentKind;
                return (
                  <li
                    key={`${k}-${i}`}
                    className={`flex items-center gap-2 ${
                      step === 'writing' && i <= done ? '' : 'text-muted'
                    }`}
                  >
                    {step === 'writing' && i < done ? (
                      <Check size={16} aria-hidden className="text-green-700" />
                    ) : step === 'writing' && i === done ? (
                      <Loader2 size={16} aria-hidden className="animate-spin text-brand" />
                    ) : (
                      <span aria-hidden className="h-4 w-4 rounded-full border border-slate-300" />
                    )}
                    {t('create.writingFor', { name: t(`kind.${k}`) })}
                  </li>
                );
              })}
            </ol>
            <p className="mt-2 text-xs text-muted">{t('qc.wait')}</p>
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-danger-soft p-3 text-sm text-danger-ink"
          >
            {error}{' '}
            {reviewId && (
              <Link href={`/sources/${reviewId}`} className="font-semibold underline">
                {t('qc.review')}
              </Link>
            )}
          </p>
        )}
        {made.length > 0 && (
          <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm">
            <p className="font-semibold">{t('qc.ready')}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {made.map((m) => (
                <li key={m.id}>
                  <Link href={pageOf(m)} className="btn-primary">
                    {t(`kind.${m.kind}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-xs text-muted">{t('qc.safe')}</p>
      </div>
    </form>
  );
}
