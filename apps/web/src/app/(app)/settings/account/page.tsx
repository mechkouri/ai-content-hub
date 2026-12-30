'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { LanguageSwitcher } from '@/components/language-switcher';
import { Notice } from '@/components/settings/notice';
import { SettingsTabs } from '@/components/settings/tabs';
import { useAction } from '@/components/settings/use-action';
import { ApiError, apiFetch } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useApp } from '@/lib/app-context';
import { useT } from '@/lib/i18n';
import { cleanEmail, emailProblem } from '@/lib/email-change';
import { codeProblem, emailLimitHit, PASSWORD_MIN, passwordProblem } from '@/lib/password-reset';
import { supabase } from '@/lib/supabase';

export default function AccountPage() {
  const { user, signOut } = useApp();
  const router = useRouter();
  const t = useT();
  const [name, setName] = useState('');
  const [savedName, setSavedName] = useState('');
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [code, setCode] = useState('');
  const [codeAsked, setCodeAsked] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [emailAsked, setEmailAsked] = useState('');
  const [goodbye, setGoodbye] = useState('');
  const { busy, error, done, run } = useAction();

  useEffect(() => {
    apiFetch<{ user: { name: string | null } }>('/me')
      .then(({ user }) => {
        setName(user.name ?? '');
        setSavedName(user.name ?? '');
      })
      .catch(() => {});
  }, []);

  function saveName(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      await apiFetch('/me', { method: 'PATCH', body: JSON.stringify({ name: name.trim() }) });
      setSavedName(name.trim());
    }, t('set.saved'));
  }

  /** Emails a one-time code to the account's address: a stolen open screen cannot read the inbox. */
  function sendCode() {
    void run(async () => {
      const { error } = await supabase().auth.reauthenticate();
      if (error) throw emailLimitHit(error) ? new Error(t('set.emailLimit')) : error;
      setCodeAsked(true);
    }, t('set.codeSent'));
  }

  function changePassword(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      const problem = passwordProblem(password, again);
      if (problem) {
        throw new Error(t(problem === 'short' ? 'auth.passwordMin' : 'auth.reset.different'));
      }
      if (codeProblem(code)) throw new Error(t('set.codeInvalid'));
      // Ask for the current one, so an open screen is not enough to take the account.
      const check = await supabase().auth.signInWithPassword({
        email: user?.email ?? '',
        password: current,
      });
      if (check.error) throw new Error(t('set.wrongPassword'));
      const { error } = await supabase().auth.updateUser({ password, nonce: code.trim() });
      if (error) throw error;
      setCurrent('');
      setPassword('');
      setAgain('');
      setCode('');
      setCodeAsked(false);
    }, t('set.passwordSaved'));
  }

  function changeEmail(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      const problem = emailProblem(newEmail, user?.email ?? '');
      if (problem) throw new Error(t(problem === 'same' ? 'set.emailSame' : 'set.emailInvalid'));
      // The password is asked again, so an open screen is not enough to take the account.
      const check = await supabase().auth.signInWithPassword({
        email: user?.email ?? '',
        password: current,
      });
      if (check.error) throw new Error(t('set.wrongPassword'));
      const email = cleanEmail(newEmail);
      const { error } = await supabase().auth.updateUser(
        { email },
        { emailRedirectTo: `${window.location.origin}/settings/account` },
      );
      if (error) throw error;
      setEmailAsked(email);
      setNewEmail('');
      setCurrent('');
    }, t('set.emailAsked'));
  }

  function deleteAccount(e: FormEvent) {
    e.preventDefault();
    if (!window.confirm(t('set.deleteConfirm'))) return;
    void run(async () => {
      try {
        await apiFetch('/me', {
          method: 'DELETE',
          body: JSON.stringify({ confirmEmail: goodbye }),
        });
      } catch (err) {
        const names =
          err instanceof ApiError && err.code === 'ACCOUNT_OWNS_SHARED'
            ? (err.body as { organizations?: string[] } | undefined)?.organizations
            : undefined;
        throw new Error(
          names?.length ? `${describeError(err)} (${names.join(', ')})` : describeError(err),
        );
      }
      await signOut();
      router.replace('/dashboard');
    });
  }

  const leaveApp = (scope: 'local' | 'global') =>
    void run(async () => {
      if (scope === 'global') await supabase().auth.signOut({ scope });
      else await signOut();
      router.replace('/dashboard');
    });

  const secret = (value: string, onChange: (v: string) => void, label: string, auto: string) => (
    <input
      className="input"
      type="password"
      autoComplete={auto}
      aria-label={label}
      placeholder={label}
      required
      minLength={auto === 'new-password' ? PASSWORD_MIN : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );

  return (
    <div className="max-w-2xl space-y-4">
      <SettingsTabs current="/settings/account" />
      <Notice error={error} done={done} />

      <section className="card p-6">
        <h1 className="mb-3 text-xl font-bold">{t('set.account')}</h1>
        <p className="mb-3 text-sm text-muted">{user?.email}</p>
        <form onSubmit={saveName} className="flex flex-wrap gap-2">
          <input
            className="input min-w-0 flex-1"
            value={name}
            maxLength={80}
            dir="auto"
            autoComplete="name"
            aria-label={t('set.yourName')}
            placeholder={t('set.yourName')}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            className="btn-primary"
            disabled={busy || !name.trim() || name.trim() === savedName}
          >
            {t('set.save')}
          </button>
        </form>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className="text-sm font-semibold">{t('lang.label')}</span>
          <LanguageSwitcher />
        </div>
      </section>

      <section className="card p-6">
        <h2 className="mb-3 font-bold">{t('set.password')}</h2>
        <form onSubmit={changePassword} className="space-y-2">
          {secret(current, setCurrent, t('set.currentPassword'), 'current-password')}
          {secret(password, setPassword, t('auth.reset.new'), 'new-password')}
          {secret(again, setAgain, t('auth.reset.again'), 'new-password')}
          <div className="flex flex-wrap gap-2">
            <input
              className="input min-w-0 flex-1"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              dir="ltr"
              aria-label={t('set.codeLabel')}
              placeholder={t('set.codeLabel')}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <button type="button" className="btn-ghost" disabled={busy} onClick={sendCode}>
              {codeAsked ? t('set.sendCodeAgain') : t('set.sendCode')}
            </button>
          </div>
          <p className="text-xs text-muted">{t('set.codeHint')}</p>
          <button
            className="btn-primary"
            disabled={busy || !current || !password || !again || !code}
          >
            {t('set.password')}
          </button>
        </form>
      </section>

      <section className="card p-6">
        <h2 className="mb-1 font-bold">{t('set.email')}</h2>
        <p className="mb-3 text-sm text-muted">{t('set.emailHint')}</p>
        <form onSubmit={changeEmail} className="space-y-2">
          <input
            className="input"
            type="email"
            autoComplete="email"
            aria-label={t('set.newEmail')}
            placeholder={t('set.newEmail')}
            required
            dir="ltr"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
          />
          {secret(current, setCurrent, t('set.currentPassword'), 'current-password')}
          <button className="btn-primary" disabled={busy || !newEmail || !current}>
            {t('set.email')}
          </button>
        </form>
        {emailAsked && (
          <p role="status" className="mt-3 text-sm text-muted" dir="auto">
            {t('set.emailPending', { email: emailAsked })}
          </p>
        )}
      </section>

      <section className="card p-6">
        <h2 className="mb-1 font-bold">{t('set.sessions')}</h2>
        <p className="mb-3 text-sm text-muted">{t('set.sessionsHint')}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-ghost" onClick={() => leaveApp('local')}>
            {t('topbar.logout')}
          </button>
          <button type="button" className="btn-danger" onClick={() => leaveApp('global')}>
            {t('set.signOutAll')}
          </button>
        </div>
      </section>

      <section className="card border-red-200 p-6">
        <h2 className="mb-1 font-bold text-danger-ink">{t('set.deleteTitle')}</h2>
        <p className="mb-3 text-sm text-muted">{t('set.deleteAccountHint')}</p>
        <form onSubmit={deleteAccount} className="space-y-2">
          <input
            className="input"
            type="email"
            autoComplete="off"
            aria-label={t('set.deleteType')}
            placeholder={user?.email ?? ''}
            dir="ltr"
            value={goodbye}
            onChange={(e) => setGoodbye(e.target.value)}
          />
          <p className="text-xs text-muted">{t('set.deleteType')}</p>
          <button
            className="btn-danger"
            disabled={busy || goodbye.trim().toLowerCase() !== (user?.email ?? '').toLowerCase()}
          >
            {t('set.deleteGo')}
          </button>
        </form>
      </section>
    </div>
  );
}
