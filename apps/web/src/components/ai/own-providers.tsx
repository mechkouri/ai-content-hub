'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { MessageKey } from '@/lib/i18n/messages';

type Protocol = 'openai' | 'anthropic';
interface Provider {
  id: string;
  name: string;
  protocol: Protocol;
  baseUrl: string;
}
type Step = 'read' | 'write' | 'translate' | 'image';
type Choices = Partial<Record<Step, { providerId: string; model: string }>>;

const STEPS: Step[] = ['read', 'write', 'translate', 'image'];

/** Ready-made addresses. "Other" is for any platform that copies OpenAI's API. */
const PRESETS: { name: string; protocol: Protocol; baseUrl: string }[] = [
  { name: 'OpenAI', protocol: 'openai', baseUrl: 'https://api.openai.com/v1' },
  { name: 'Anthropic', protocol: 'anthropic', baseUrl: 'https://api.anthropic.com' },
  {
    name: 'Google Gemini',
    protocol: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
  },
  { name: 'OpenRouter', protocol: 'openai', baseUrl: 'https://openrouter.ai/api/v1' },
  { name: 'Groq', protocol: 'openai', baseUrl: 'https://api.groq.com/openai/v1' },
  { name: 'Mistral', protocol: 'openai', baseUrl: 'https://api.mistral.ai/v1' },
  { name: 'DeepSeek', protocol: 'openai', baseUrl: 'https://api.deepseek.com/v1' },
  { name: 'Together AI', protocol: 'openai', baseUrl: 'https://api.together.xyz/v1' },
];
const EMPTY = { ...PRESETS[0], apiKey: '' };

/** Add AI platforms with your own key, and choose which model does each part of the work. */
export function OwnProviders({ base }: { base: string }) {
  const { t } = useI18n();
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [steps, setSteps] = useState<Choices>({});
  const [form, setForm] = useState(EMPTY);
  const [models, setModels] = useState<Record<string, string[]>>({});
  const [tries, setTries] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await apiFetch<{ providers: Provider[]; steps: Choices }>(`${base}/providers`);
      setProviders(r.providers);
      setSteps(r.steps);
      // Suggestions only: a platform that cannot list its models still accepts a typed name.
      for (const p of r.providers) {
        apiFetch<{ models: string[] }>(`${base}/providers/${p.id}/models`)
          .then((m) => setModels((all) => ({ ...all, [p.id]: m.models })))
          .catch(() => undefined);
      }
    } catch (e) {
      setError(describeError(e));
    }
  }, [base]);

  useEffect(() => {
    setProviders(null);
    load();
  }, [load]);

  async function run(name: string, action: () => Promise<unknown>) {
    setBusy(name);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (e) {
      setError(describeError(e));
    }
    setBusy('');
  }

  const add = (e: FormEvent) => {
    e.preventDefault();
    run('add', async () => {
      await apiFetch(`${base}/providers`, { method: 'POST', body: JSON.stringify(form) });
      setForm(EMPTY);
      await load();
    });
  };

  const remove = (p: Provider) => {
    if (!window.confirm(t('own.confirmRemove', { name: p.name }))) return;
    run(p.id, async () => {
      await apiFetch(`${base}/providers/${p.id}`, { method: 'DELETE' });
      await load();
    });
  };

  const test = (p: Provider) =>
    run(p.id, async () => {
      setResults((r) => ({ ...r, [p.id]: '' }));
      await apiFetch(`${base}/providers/${p.id}/test`, {
        method: 'POST',
        body: JSON.stringify({ model: tries[p.id]?.trim() }),
      });
      setResults((r) => ({ ...r, [p.id]: t('own.works') }));
    });

  const saveSteps = (e: FormEvent) => {
    e.preventDefault();
    run('steps', async () => {
      const body = Object.fromEntries(
        STEPS.map((s) => {
          const c = steps[s];
          return [s, c?.providerId ? { providerId: c.providerId, model: c.model.trim() } : null];
        }),
      );
      await apiFetch(`${base}/steps`, { method: 'PUT', body: JSON.stringify(body) });
      await load();
      setNotice(t('own.stepsSaved'));
    });
  };

  if (!providers) return error ? <p className="text-sm text-red-700">{error}</p> : null;

  return (
    <section className="card space-y-5 p-6">
      <div>
        <h2 className="font-bold">{t('own.title')}</h2>
        <p className="mt-1 text-sm text-slate-500">{t('own.hint')}</p>
        <p className="mt-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">{t('own.billing')}</p>
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">
          {notice}
        </p>
      )}

      {providers.length > 0 && (
        <ul className="space-y-2">
          {providers.map((p) => (
            <li key={p.id} className="rounded-lg border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold" dir="auto">
                    {p.name}
                  </p>
                  <p className="truncate text-xs text-slate-500" dir="ltr">
                    {p.baseUrl}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    className="input !w-44"
                    list={`models-${p.id}`}
                    dir="ltr"
                    aria-label={t('own.model')}
                    placeholder={t('own.model')}
                    value={tries[p.id] ?? ''}
                    onChange={(e) => setTries((v) => ({ ...v, [p.id]: e.target.value }))}
                  />
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    disabled={busy === p.id || !tries[p.id]?.trim()}
                    onClick={() => test(p)}
                  >
                    {t('own.test')}
                  </button>
                  <button type="button" className="btn-ghost btn-sm" onClick={() => remove(p)}>
                    {t('own.remove')}
                  </button>
                </div>
              </div>
              {results[p.id] && <p className="mt-1 text-xs text-green-700">{results[p.id]}</p>}
            </li>
          ))}
        </ul>
      )}

      {providers.map((p) => (
        <datalist key={p.id} id={`models-${p.id}`}>
          {(models[p.id] ?? []).map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      ))}

      <form onSubmit={add} className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="font-semibold">{t('own.platform')}</span>
          <select
            className="input mt-1"
            value={PRESETS.find((p) => p.baseUrl === form.baseUrl)?.name ?? ''}
            onChange={(e) => {
              const preset = PRESETS.find((p) => p.name === e.target.value);
              setForm((f) => ({
                ...(preset ?? { name: '', protocol: 'openai', baseUrl: '' }),
                apiKey: f.apiKey,
              }));
            }}
          >
            {PRESETS.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
            <option value="">{t('own.other')}</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="font-semibold">{t('own.name')}</span>
          <input
            className="input mt-1"
            required
            maxLength={40}
            dir="auto"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </label>
        <label className="block text-sm">
          <span className="font-semibold">{t('own.address')}</span>
          <input
            className="input mt-1"
            type="url"
            required
            maxLength={300}
            dir="ltr"
            placeholder="https://…/v1"
            value={form.baseUrl}
            onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
          />
        </label>
        <label className="block text-sm">
          <span className="font-semibold">{t('own.key')}</span>
          <input
            className="input mt-1"
            type="password"
            required
            autoComplete="off"
            maxLength={500}
            dir="ltr"
            value={form.apiKey}
            onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
          />
        </label>
        <div className="sm:col-span-2">
          <button className="btn-primary" disabled={busy === 'add'}>
            {t('own.add')}
          </button>
        </div>
      </form>

      <form onSubmit={saveSteps} className="space-y-3 border-t border-line pt-4">
        <div>
          <h3 className="text-sm font-semibold">{t('own.stepsTitle')}</h3>
          <p className="text-xs text-slate-500">{t('own.stepsHint')}</p>
        </div>
        {STEPS.map((step) => {
          const choice = steps[step];
          const usable = providers.filter((p) => step !== 'image' || p.protocol === 'openai');
          return (
            <div key={step} className="grid items-center gap-2 sm:grid-cols-3">
              <span className="text-sm">{t(`own.step.${step}` as MessageKey)}</span>
              <select
                className="input"
                aria-label={t(`own.step.${step}` as MessageKey)}
                value={choice?.providerId ?? ''}
                onChange={(e) =>
                  setSteps((s) => ({
                    ...s,
                    [step]: e.target.value ? { providerId: e.target.value, model: '' } : undefined,
                  }))
                }
              >
                <option value="">{t('own.free')}</option>
                {usable.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {choice && (
                <input
                  className="input"
                  required
                  maxLength={200}
                  dir="ltr"
                  list={`models-${choice.providerId}`}
                  aria-label={`${t(`own.step.${step}` as MessageKey)}: ${t('own.model')}`}
                  placeholder={t('own.model')}
                  value={choice.model}
                  onChange={(e) =>
                    setSteps((s) => ({ ...s, [step]: { ...choice, model: e.target.value } }))
                  }
                />
              )}
            </div>
          );
        })}
        <button className="btn-primary" disabled={busy === 'steps'}>
          {t('own.saveSteps')}
        </button>
      </form>
    </section>
  );
}
