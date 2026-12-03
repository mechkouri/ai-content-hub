'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { AuthCard } from '@/components/auth-card';
import { useT } from '@/lib/i18n';
import { linkFailed, PASSWORD_MIN, passwordProblem } from '@/lib/password-reset';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

/** Reached from the link in the password email. The link itself signs the person in. */
export default function ResetPasswordPage() {
  const t = useT();
  const router = useRouter();
  const [link, setLink] = useState<'checking' | 'ok' | 'bad'>('checking');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured) return setLink('bad');
    // Read the address first: the sign-in client removes the link's details once it has used them.
    const failed = linkFailed(window.location.hash, window.location.search);
    supabase()
      .auth.getSession()
      .then(({ data }) => setLink(!failed && data.session ? 'ok' : 'bad'))
      .catch(() => setLink('bad'));
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const problem = passwordProblem(password, again);
    if (problem) {
      return setError(t(problem === 'short' ? 'auth.passwordMin' : 'auth.reset.different'));
    }
    setBusy(true);
    const { error } = await supabase().auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(error.message);
    router.replace('/dashboard');
  }

  const field = (value: string, onChange: (v: string) => void, label: string) => (
    <input
      className="input"
      type="password"
      autoComplete="new-password"
      aria-label={label}
      placeholder={label}
      minLength={PASSWORD_MIN}
      required
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );

  return (
    <AuthCard title={t('auth.reset.title')} subtitle={t('auth.reset.subtitle')}>
      {link === 'checking' && <p className="text-sm text-muted">{t('auth.reset.checking')}</p>}
      {link === 'bad' && (
        <div className="space-y-3">
          <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            {t('auth.reset.badLink')}
          </p>
          <Link href="/forgot-password" className="btn-primary w-full">
            {t('auth.reset.newLink')}
          </Link>
        </div>
      )}
      {link === 'ok' && (
        <form onSubmit={onSubmit} className="space-y-3">
          {field(password, setPassword, t('auth.reset.new'))}
          {field(again, setAgain, t('auth.reset.again'))}
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button className="btn-primary w-full" disabled={busy}>
            {busy ? t('auth.reset.saving') : t('auth.reset.button')}
          </button>
        </form>
      )}
    </AuthCard>
  );
}
