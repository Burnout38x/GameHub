'use client';
import { useState, Suspense } from 'react';
import Link from 'next/link';
import AccountSpread from '@/components/AccountSpread';
import { useRouter, useSearchParams } from 'next/navigation';
import PasswordInput from '@/components/PasswordInput';
import { returnPath } from '@/lib/return-path';
import { registrationAvailable } from '@/lib/config';

function LoginForm() {
  const router = useRouter();
  const next = returnPath(useSearchParams().get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { createClient } = await import('@/lib/supabase/client');
      const { error } = await createClient().auth.signInWithPassword({ email, password });
      if (error) {
        setError(error.message);
        setBusy(false);
        return;
      }
      router.push(next);
      router.refresh();
    } catch {
      setError('Connection interrupted. Please try again.');
      setBusy(false);
    }
  }

  return (
    <AccountSpread>
      <form onSubmit={submit} className="account-form">
        <h1 className="text-3xl font-black tracking-tight">Welcome back<span aria-hidden="true">.</span></h1>
        <p className="mt-1 text-sm text-white/60">{next.split('?')[0] === '/leaderboard' ? 'Log in to see the leaderboard and compare your scores.' : 'Log in to start a game night.'}</p>
        <label className="field-label" htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="email" required className="input" value={email}
          onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <label className="field-label" htmlFor="password">Password</label>
        <PasswordInput id="password" autoComplete="current-password" required value={password}
          onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
        <p className="mt-2 text-right text-sm">
          <Link href="/forgot-password" className="font-bold text-indigo-300">Forgot password?</Link>
        </p>
        {error && <p role="alert" className="account-error">{error}</p>}
        <button className="btn mt-6" disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
        {registrationAvailable && (
          <p className="mt-4 text-center text-sm text-white/60">
            New here?{' '}
            <Link href={next === '/games' ? '/register' : '/register?next=' + encodeURIComponent(next)} className="font-bold text-indigo-300">Create an account</Link>
          </p>
        )}
      </form>
    </AccountSpread>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
