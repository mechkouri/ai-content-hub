'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { AuthCard } from '@/components/auth-card';
import { useT } from '@/lib/i18n';
import { resetAddress } from '@/lib/password-reset';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export default function ForgotPasswordPage() {
  const t = useT();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSent(false);
    const { error } = await supabase().auth.resetPasswordForEmail(email, {
      redirectTo: resetAddress(window.location.origin),
    });
    setBusy(false);
    if (error) return setError(error.status === 429 ? t('auth.tooManyMails') : error.message);
    setSent(true);
  }

  return (
    <AuthCard title={t('auth.forgot.title')} subtitle={t('auth.forgot.subtitle')}>
      <form onSubmit={onSubmit} className="space-y-3">
        <input
          className="input"
          type="email"
          autoComplete="email"
          aria-label={t('auth.email')}
          placeholder={t('auth.email')}
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {error && <p className="text-sm text-red-600">{error}</p>}
        {sent && (
          <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">
            {t('auth.forgot.sent')}
          </p>
        )}
        <button className="btn-primary w-full" disabled={busy || !isSupabaseConfigured}>
          {busy ? t('auth.forgot.sending') : t('auth.forgot.button')}
        </button>
        <p className="pt-2 text-center text-sm">
          <Link href="/login" className="font-semibold text-brand">
            {t('auth.backToLogin')}
          </Link>
        </p>
      </form>
    </AuthCard>
  );
}
