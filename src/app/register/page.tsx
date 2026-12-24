'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import AccountSpread from '@/components/AccountSpread';
import { returnPath } from '@/lib/return-path';
import { useRouter, useSearchParams } from 'next/navigation';
import PasswordInput from '@/components/PasswordInput';
import { registrationAvailable } from '@/lib/config';

export default function RegisterPage() {
  return <Suspense><Registration /></Suspense>;
}

function Registration() {
  const next = returnPath(useSearchParams().get('next'));
  if (!registrationAvailable) {
    return (
      <AccountSpread>
        <div className="account-form">
          <h1 className="text-3xl font-black tracking-tight">Signups are paused</h1>
          <p className="mt-3 text-sm text-white/60">
            New accounts aren&apos;t open right now. If you already have one, log in below.
          </p>
          <Link href={next === '/games' ? '/login' : '/login?next=' + encodeURIComponent(next)} className="btn mt-6 inline-block">
            Log in
          </Link>
        </div>
      </AccountSpread>
    );
  }
  return <RegisterForm next={next} />;
}

function RegisterForm({ next }: { next: string }) {
  const router = useRouter();
  const [username, setUsername] = useState('');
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
      const supabase = createClient();
      const name = username.trim();
      const { data: existing } = await supabase
        .from('profiles')
        .select('id')
        .ilike('username', name.replace(/[%_\\]/g, '\\$&'))
        .maybeSingle();
      if (existing) {
        setError('That display name is already taken — try another.');
        setBusy(false);
        return;
      }
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { username: name } },
      });
      if (error) {
        // A duplicate name that slips past the check fails the profile trigger's unique index.
        if (error.message.includes('Database error')) {
          setError('That display name is already taken — try another.');
        } else if (/rate limit/i.test(error.message)) {
          setError('Too many signup emails sent recently — the email service needs to cool down. Please try again in about an hour.');
        } else {
          setError(error.message);
        }
        setBusy(false);
        return;
      }
      // If email confirmation is enabled in Supabase, there is no session yet.
      if (!data.session) {
        setError('Check your email to confirm your account, then log in.');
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
        <h1 className="text-3xl font-black tracking-tight">Create your account</h1>
        <p className="mt-1 text-sm text-white/60">
          One account for playing, scores, streaks and achievements.
        </p>
        <label className="field-label" htmlFor="username">Display name</label>
        <input id="username" required minLength={2} maxLength={24} className="input" value={username}
          onChange={(e) => setUsername(e.target.value)} placeholder="e.g. Blaze" />
        <label className="field-label" htmlFor="email">Email</label>
        <input id="email" type="email" required className="input" value={email}
          onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <label className="field-label" htmlFor="password">Password</label>
        <PasswordInput id="password" required minLength={6} value={password}
          onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" />
        {error && <p role="alert" className="mt-3 text-sm font-bold text-amber-300">{error}</p>}
        <button className="btn mt-6" disabled={busy}>
          {busy ? 'Creating…' : 'Sign up'}
        </button>
        <p className="mt-4 text-center text-sm text-white/60">
          Already have an account?{' '}
          <Link href={next === '/games' ? '/login' : '/login?next=' + encodeURIComponent(next)} className="font-bold text-indigo-300">Log in</Link>
        </p>
      </form>
    </AccountSpread>
  );
}
