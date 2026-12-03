'use client';

import { Mic, Square } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  canDictate,
  DICTATE_EVENT,
  insertSpoken,
  SPEECH_LANGS,
  SpeechLang,
  speechProblem,
} from '@/lib/dictation';
import { useI18n } from '@/lib/i18n';

type Field = HTMLInputElement | HTMLTextAreaElement;

/** The parts of the browser's speech recognition we use (not in TypeScript's DOM types). */
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    | ((e: {
        resultIndex: number;
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void)
    | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

function recognitionClass(): (new () => Recognition) | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as Record<string, new () => Recognition>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

/** Null until known, so server and first browser render agree. */
export function useVoiceSupported(): boolean | null {
  const [supported, setSupported] = useState<boolean | null>(null);
  useEffect(() => setSupported(!!recognitionClass()), []);
  return supported;
}

const asField = (el: unknown): Field | null =>
  (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) &&
  canDictate({
    tag: el.tagName,
    type:
      el instanceof HTMLInputElement ? (el.getAttribute('type')?.toLowerCase() ?? '') : undefined,
    readOnly: el.readOnly,
    disabled: el.disabled,
  })
    ? el
    : null;

/** Sets the value the way typing does, so React forms notice the change. */
function type(field: Field, spoken: string) {
  const { value, caret } = insertSpoken(
    field.value,
    field.selectionStart,
    field.selectionEnd,
    spoken,
    field.maxLength,
  );
  const proto =
    field instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.setSelectionRange(caret, caret);
}

const STORAGE_KEY = 'aich.speechLang';
const SIZE = 32;

/**
 * A microphone on whichever writing field is in use, on every page: click it (or press Alt+M) and speak.
 * Mounted once for the whole app, so new forms get it without any extra work.
 */
export function VoiceTyping() {
  const { t, locale, dir } = useI18n();
  const supported = useVoiceSupported();
  const [field, setField] = useState<Field | null>(null);
  const [box, setBox] = useState<DOMRect | null>(null);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [problem, setProblem] = useState('');
  const [chosen, setChosen] = useState<SpeechLang | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const fieldRef = useRef<Field | null>(null);
  const widget = useRef<HTMLDivElement>(null);
  fieldRef.current = field;

  const lang: SpeechLang = chosen ?? locale;
  const language = SPEECH_LANGS.find((l) => l.id === lang) ?? SPEECH_LANGS[0];

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (SPEECH_LANGS.some((l) => l.id === saved)) setChosen(saved as SpeechLang);
    } catch {
      /* remembering the choice is optional */
    }
  }, []);

  const stop = useCallback(() => {
    const current = recognition.current;
    recognition.current = null;
    current?.stop();
    setListening(false);
    setInterim('');
  }, []);

  const start = useCallback(
    (target: Field, tag: string) => {
      const Recognizer = recognitionClass();
      if (!Recognizer) return;
      recognition.current?.abort();
      const r = new Recognizer();
      r.lang = tag;
      r.continuous = true;
      r.interimResults = true;
      r.onresult = (e) => {
        let hearing = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const words = e.results[i][0].transcript;
          if (!e.results[i].isFinal) hearing += words;
          else if (target.isConnected && !target.disabled) type(target, words);
          else stop();
        }
        setInterim(hearing);
      };
      r.onerror = (e) => {
        const what = speechProblem(e.error);
        if (what) setProblem(t(`voice.${what}`));
      };
      r.onend = () => {
        if (recognition.current !== r) return;
        recognition.current = null;
        setListening(false);
        setInterim('');
      };
      recognition.current = r;
      setProblem('');
      setInterim('');
      setListening(true);
      try {
        r.start();
      } catch {
        recognition.current = null;
        setListening(false);
        setProblem(t('voice.failed'));
      }
    },
    [stop, t],
  );

  const toggle = useCallback(
    (target: Field) => {
      if (recognition.current) return stop();
      if (document.activeElement !== target) target.focus();
      start(target, language.tag);
    },
    [start, stop, language.tag],
  );

  // Follow the field in use.
  useEffect(() => {
    if (!supported) return;
    const onFocus = (e: FocusEvent) => {
      if (widget.current?.contains(e.target as Node)) return;
      const next = asField(e.target);
      if (next !== fieldRef.current) {
        stop();
        setProblem('');
        setField(next);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && recognition.current) return stop();
      if (e.code !== 'KeyM' || !e.altKey || e.ctrlKey || e.metaKey) return;
      const target = asField(document.activeElement) ?? fieldRef.current;
      if (!target?.isConnected) return;
      e.preventDefault();
      toggle(target);
    };
    const onAsk = (e: Event) => {
      const target = asField((e as CustomEvent).detail);
      if (!target) return;
      target.focus();
      setField(target);
      fieldRef.current = target;
      toggle(target);
    };
    document.addEventListener('focusin', onFocus);
    document.addEventListener('keydown', onKey);
    window.addEventListener(DICTATE_EVENT, onAsk);
    return () => {
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener(DICTATE_EVENT, onAsk);
    };
  }, [supported, stop, toggle]);

  useEffect(() => () => recognition.current?.abort(), []);

  // Keep the button on the field while the page scrolls or changes, and let go of fields that are gone.
  useEffect(() => {
    if (!field) return setBox(null);
    const place = () => {
      if (!field.isConnected || field.disabled) {
        stop();
        setField(null);
        return;
      }
      const next = field.getBoundingClientRect();
      setBox((old) =>
        old &&
        old.top === next.top &&
        old.left === next.left &&
        old.width === next.width &&
        old.height === next.height
          ? old
          : next,
      );
    };
    place();
    const timer = window.setInterval(place, 250);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [field, stop]);

  // Keep typed text from running under the button.
  useEffect(() => {
    if (!field) return;
    const before = field.style.paddingInlineEnd;
    field.style.paddingInlineEnd = `${SIZE + 12}px`;
    return () => {
      field.style.paddingInlineEnd = before;
    };
  }, [field]);

  const nextLanguage = () => {
    const at = SPEECH_LANGS.findIndex((l) => l.id === lang);
    const next = SPEECH_LANGS[(at + 1) % SPEECH_LANGS.length];
    setChosen(next.id);
    try {
      localStorage.setItem(STORAGE_KEY, next.id);
    } catch {
      /* remembering the choice is optional */
    }
    if (recognition.current && field) start(field, next.tag);
  };

  if (!supported) return null;

  const visible =
    field && box && box.width > 0 && box.bottom > 0 && box.top < window.innerHeight ? box : null;
  const rtl = field ? getComputedStyle(field).direction === 'rtl' : dir === 'rtl';
  const tall = field instanceof HTMLTextAreaElement;

  return (
    <div ref={widget}>
      <p role="status" className="sr-only">
        {listening ? t('voice.listening') : problem}
      </p>
      {visible && field && (
        <div
          className="fixed z-50 flex items-center gap-1"
          dir={rtl ? 'rtl' : 'ltr'}
          style={{
            top: tall ? visible.bottom - SIZE - 6 : visible.top + (visible.height - SIZE) / 2,
            ...(rtl
              ? { left: visible.left + 6 }
              : { right: document.documentElement.clientWidth - visible.right + 6 }),
          }}
          // Clicking here must not take the cursor out of the field.
          onMouseDown={(e) => e.preventDefault()}
        >
          {(tall || listening) && (
            <button
              type="button"
              onClick={nextLanguage}
              aria-label={`${t('voice.lang')}: ${language.tag}`}
              title={t('voice.lang')}
              className="h-8 min-w-8 rounded-full border border-line bg-white px-2 text-xs font-semibold shadow-sm hover:border-brand"
            >
              {language.short}
            </button>
          )}
          <button
            type="button"
            onClick={() => toggle(field)}
            aria-label={listening ? t('voice.stop') : t('voice.start')}
            aria-pressed={listening}
            title={`${listening ? t('voice.stop') : t('voice.start')} (Alt+M)`}
            className={`flex h-8 w-8 items-center justify-center rounded-full border shadow-sm ${
              listening
                ? 'animate-pulse border-red-600 bg-red-600 text-white'
                : 'border-line bg-white text-brand hover:border-brand hover:bg-brand-soft'
            }`}
          >
            {listening ? <Square size={14} aria-hidden /> : <Mic size={16} aria-hidden />}
          </button>
        </div>
      )}
      {(listening || problem) && (
        <div className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-xl border border-line bg-white p-3 text-sm shadow-lg">
          {listening ? (
            <>
              <p className="font-semibold">{t('voice.listening')}</p>
              {interim && (
                <p className="mt-1 text-slate-600" dir="auto">
                  {interim}
                </p>
              )}
              <p className="mt-1 text-xs text-muted">{t('voice.privacy')}</p>
            </>
          ) : (
            <div className="flex items-start justify-between gap-3">
              <p className="text-danger-ink">{problem}</p>
              <button
                type="button"
                onClick={() => setProblem('')}
                className="font-semibold text-brand"
              >
                {t('voice.close')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
