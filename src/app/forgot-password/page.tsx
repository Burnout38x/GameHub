'use client';
import { useState } from 'react';
import Link from 'next/link';
import AccountAlert from '@/components/AccountAlert';
import { ACCOUNT_UNAVAILABLE, RECOVERY_UNAVAILABLE, recoveryRequestError } from '@/lib/account-errors';
import AccountSpread from '@/components/AccountSpread';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || sent) return;
    setBusy(true);
    setError('');
    try {
      const { createClient } = await import('@/lib/supabase/client');
      const { error } = await createClient().auth.resetPasswordForEmail(email.trim(), {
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
            <p className="mt-3">Open the newest link in this same browser. If your email app opens its own browser, choose “Open in browser”.</p>
            <button type="button" onClick={() => setSent(false)} className="btn mt-6">Request another link</button>
          </div>
        ) : (
          <form onSubmit={submit} aria-busy={busy}>
            <p>Enter your GameHub email. Open the reset link in the same browser on this device.</p>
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
