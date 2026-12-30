'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import AccountAlert from '@/components/AccountAlert';
import { ACCOUNT_UNAVAILABLE, RECOVERY_UNAVAILABLE, recoveryRequestError } from '@/lib/account-errors';
import AccountSpread from '@/components/AccountSpread';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const recovery = useRef<import('@/lib/supabase/recovery').RecoveryAuth | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || sent) return;
    setBusy(true);
    setError('');
    try {
      const { createRecoveryClient } = await import('@/lib/supabase/recovery');
      recovery.current ??= createRecoveryClient();
      const { error } = await recovery.current.resetPasswordForEmail(email.trim(), {
        redirectTo: new URL('/reset-password', window.location.origin).href,
      });
      if (error) setError(recoveryRequestError(error));
      else setSent(true);
    } catch {
      setError(ACCOUNT_UNAVAILABLE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccountSpread>
      <div className="account-form">
        <h1>{sent ? 'Check your email' : 'Forgot password?'}</h1>
        {sent ? (
          <div role="status">
            <p>If an account uses <strong>{email.trim()}</strong>, look for a password reset email. Check your spam folder too.</p>
            <p className="mt-3">Use the newest email and open the link once. You can use another phone or browser. Never share the link.</p>
            <button type="button" onClick={() => setSent(false)} className="btn mt-6">Request another link</button>
          </div>
        ) : (
          <form onSubmit={submit} aria-busy={busy}>
            <p>Enter your GameHub email for a one-time reset link.</p>
            <label className="field-label" htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" required className="input" value={email}
              disabled={busy} onChange={e => { setEmail(e.target.value); setError(''); }} placeholder="you@example.com" />
            <AccountAlert message={error} />
            {error === RECOVERY_UNAVAILABLE && (
              <p className="mt-3 text-sm">Still signed in on another device? Open <Link href="/profile/password">Profile → Change password</Link> there.</p>
            )}
            <button type="submit" className="btn mt-6" disabled={busy}>
              {busy ? 'Sending…' : 'Send reset link'}
            </button>
          </form>
        )}
        <p className="mt-5 text-center text-sm"><Link href="/login" className="font-bold">Back to log in</Link></p>
      </div>
    </AccountSpread>
  );
}
