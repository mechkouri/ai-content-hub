/**
 * Voice typing with the speech recognition built into the browser (Chrome, Edge, Safari). It is free and needs
 * no key; the browser's own speech service turns the sound into text.
 */
export const SPEECH_LANGS = [
  { id: 'en', tag: 'en-US', short: 'EN' },
  { id: 'fr', tag: 'fr-FR', short: 'FR' },
  { id: 'ar', tag: 'ar-MA', short: 'ع' },
] as const;

export type SpeechLang = (typeof SPEECH_LANGS)[number]['id'];

const WRITING_TYPES = ['', 'text', 'search'];

/** Only places where people write sentences. Never passwords, emails or web addresses. */
export function canDictate(field: {
  tag: string;
  type?: string;
  readOnly?: boolean;
  disabled?: boolean;
}): boolean {
  if (field.readOnly || field.disabled) return false;
  if (field.tag === 'TEXTAREA') return true;
  return field.tag === 'INPUT' && WRITING_TYPES.includes(field.type ?? '');
}

/** The field's new value and cursor position after the spoken words are written at the cursor. */
export function insertSpoken(
  value: string,
  start: number | null,
  end: number | null,
  spoken: string,
  maxLength?: number,
): { value: string; caret: number } {
  const words = spoken.trim();
  const from = start ?? value.length;
  const to = end ?? from;
  if (!words) return { value, caret: to };

  const before = value.slice(0, from);
  const after = value.slice(to);
  const lead = before && !/\s$/.test(before) ? ' ' : '';
  const tail = after && !/^[\s.,;:!?،؟]/.test(after) ? ' ' : '';
  let added = lead + words + tail;
  if (maxLength !== undefined && maxLength >= 0) {
    added = added.slice(0, Math.max(0, maxLength - before.length - after.length));
  }
  return { value: before + added + after, caret: before.length + added.length };
}

/** What to tell the person when the browser reports an error, or null when nothing went wrong. */
export function speechProblem(
  code: string,
): 'blocked' | 'noMic' | 'silent' | 'network' | 'failed' | null {
  if (code === 'aborted') return null;
  if (code === 'not-allowed' || code === 'service-not-allowed') return 'blocked';
  if (code === 'audio-capture') return 'noMic';
  if (code === 'no-speech') return 'silent';
  // The browser could not reach its speech service: no internet, or a browser that has none (Brave, in-app browsers).
  if (code === 'network') return 'network';
  return 'failed';
}

/** Lets a button next to a field start voice typing in it (see components/voice-typing). */
export const DICTATE_EVENT = 'aich:dictate';
