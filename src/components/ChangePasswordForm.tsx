'use client';

import Link from 'next/link';
import type { RecoveryAuth } from '@/lib/supabase/recovery';
import { useState } from 'react';
import AccountAlert from './AccountAlert';
import PasswordInput from './PasswordInput';
import { ACCOUNT_UNAVAILABLE, accountError, accountUnavailable } from '@/lib/account-errors';

type Props = {
  accountId: string;
  email?: string;
  mode: 'profile' | 'recovery';
  recoveryAuth?: RecoveryAuth;
};

export default function ChangePasswordForm({ accountId, email, mode, recoveryAuth }: Props) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [phase, setPhase] = useState<'ready' | 'busy' | 'changed' | 'stale'>('ready');
  const fromProfile = mode === 'profile';
  const busy = phase === 'busy';

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (phase !== 'ready') return;
    if (password !== confirm) {
      setError('The passwords don’t match. Check both entries.');
      return;
    }
    setPhase('busy');
    setError('');
    try {
      const auth = recoveryAuth ?? (await import('@/lib/supabase/client')).createClient().auth;
      // Verify with Auth again because a shared device can change accounts
      // after this form was opened. Never target a user supplied by the form.
      const { data: { user }, error: checkError } = await auth.getUser();
      if (accountUnavailable(checkError)) {
        setError(ACCOUNT_UNAVAILABLE);
        setPhase('ready');
        return;
      }
      const { data: { session } } = await auth.getSession();
      if (checkError || user?.id !== accountId || session?.user.id !== accountId) {
        setPhase('stale');
        return;
      }
      const { error: updateError } = await auth.updateUser({ password });
      if (updateError) {
        if (updateError.code === 'reauthentication_needed' || updateError.code === 'reauth_nonce_missing' ||
            /reauthentication required|reauthentication needed/i.test(updateError.message)) {
          setError('This change requires a fresh sign-in. Your password hasn’t changed. Keep this device signed in until you can use a reset email.');
        } else if (updateError.status === 401 || updateError.code === 'session_not_found') {
          setPhase('stale');
          return;
        } else {
          setError(accountError(updateError));
        }
        setPhase('ready');
        return;
      }
      setPassword('');
      setConfirm('');
      setPhase('changed');
      // End only the temporary recovery session. Never sign out a shared phone's regular account.
      if (recoveryAuth) void recoveryAuth.signOut({ scope: 'local' }).catch(() => {});
    } catch {
      setError(ACCOUNT_UNAVAILABLE);
      setPhase('ready');
    }
  }

  if (phase === 'stale') return (
    <div className="account-form">
      <h1>Session changed</h1>
      <p role="alert">This account is no longer signed in here. No password was changed.</p>
      <p className="mt-4"><Link href="/forgot-password">Request a new reset link</Link></p>
      <p className="mt-4"><Link href="/login">Back to log in</Link></p>
    </div>
  );

  if (phase === 'changed') return (
    <div className="account-form">
      <h1>Password changed</h1>
      <p role="status">Use your new password the next time you log in, including on your other devices.</p>
      <p className="mt-4">{recoveryAuth
        ? <Link href="/login">Log in with your new password →</Link>
        : <Link href={fromProfile ? '/profile' : '/games'}>{fromProfile ? 'Back to profile' : 'Continue to games'} →</Link>}</p>
    </div>
  );

  return (
    <form className="account-form" onSubmit={submit} aria-busy={busy}>
      <h1>{fromProfile ? 'Change password' : 'Choose a new password'}</h1>
      <p>{email ? <>Changing the password for <strong>{email}</strong>.</> : 'Choose a password for your GameHub account.'}</p>
      <p className="mt-2 text-sm">Use at least 6 characters. A longer, unique passphrase is safer.</p>
      <label htmlFor="password" className="field-label">New password</label>
      <PasswordInput id="password" autoComplete="new-password" required minLength={6} disabled={busy}
        value={password} onChange={e => { setPassword(e.target.value); setError(''); }} />
      <label htmlFor="confirm" className="field-label">Confirm password</label>
      <PasswordInput id="confirm" autoComplete="new-password" required minLength={6} disabled={busy}
        value={confirm} onChange={e => { setConfirm(e.target.value); setError(''); }} />
      <AccountAlert message={error} />
      <button type="submit" className="btn mt-6" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
      <p className="mt-4 text-center text-sm">
        {fromProfile ? <Link href="/profile">Back to profile</Link> : <Link href="/forgot-password">Request a new reset link</Link>}
      </p>
    </form>
  );
}
