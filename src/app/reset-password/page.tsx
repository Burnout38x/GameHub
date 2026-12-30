'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import AccountSpread from '@/components/AccountSpread';
import ChangePasswordForm from '@/components/ChangePasswordForm';
import { ACCOUNT_UNAVAILABLE, RECOVERY_INVALID, accountUnavailable } from '@/lib/account-errors';

import type { Recovery } from '@/lib/supabase/recovery';

async function openRecovery(): Promise<Recovery> {
  const url = new URL(window.location.href);
  const codes = url.searchParams.getAll('code');
  const fragment = new URLSearchParams(url.hash.slice(1));
  // Remove one-time credentials before rendering links or accepting input.
  if (url.search || url.hash) window.history.replaceState(window.history.state, '', url.pathname);
  const query = url.searchParams;
  if ([query, fragment].some(p => p.has('error') || p.has('error_code') || p.has('error_description'))) {
    if ([query, fragment].some(p => p.get('error_code') === 'otp_expired')) {
      return { error: 'This one-time link has expired or was already opened. Request a new link and open it only once.' };
    }
    return { error: RECOVERY_INVALID };
  }
  if (query.has('access_token') || query.has('refresh_token') || fragment.has('code')) {
    return { error: RECOVERY_INVALID };
  }
  if (fragment.has('access_token') || fragment.has('refresh_token') || fragment.has('type')) {
    const one = (name: string) => fragment.getAll(name).length === 1 && fragment.get(name);
    const access = one('access_token');
    const refresh = one('refresh_token');
    if (codes.length || query.has('type') || one('type') !== 'recovery' || !access || !refresh ||
        one('token_type') !== 'bearer') return { error: RECOVERY_INVALID };
    const { verifyEmailSession } = await import('@/lib/supabase/recovery');
    return verifyEmailSession(access, refresh);
  }

  // Keep existing PKCE emails working in the browser that requested them.
  if (codes.length !== 1 || !codes[0]) return { error: RECOVERY_INVALID };

  const { createClient } = await import('@/lib/supabase/client');
  const { auth } = createClient();
  let recoveredId: string | undefined;
  const { data: { subscription } } = auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') recoveredId = session?.user.id;
  });
  try {
    // A previous login can survive a failed exchange. Require a new recovery
    // event for this exact exchange, never an existing cookie alone.
    const { data, error } = await auth.exchangeCodeForSession(codes[0]);
    if (error?.code === 'pkce_code_verifier_not_found') {
      return { error: 'This older link needs the same browser that requested it. Request a new link to reset on this device.' };
    }
    if (error || !data.user || data.user.id !== recoveredId) {
      return { error: accountUnavailable(error) ? ACCOUNT_UNAVAILABLE : RECOVERY_INVALID };
    }
    return { id: data.user.id, email: data.user.email };
  } finally {
    subscription.unsubscribe();
  }
}

export default function ResetPasswordPage() {
  const once = useRef<Promise<Recovery> | null>(null);
  const [result, setResult] = useState<Recovery | null>(null);
  useEffect(() => {
    let current = true;
    once.current ??= openRecovery().catch(() => ({ error: ACCOUNT_UNAVAILABLE }));
    void once.current.then(value => { if (current) setResult(value); });
    return () => { current = false; };
  }, []);

  return (
    <AccountSpread>
      {result && 'id' in result ? (
        <ChangePasswordForm accountId={result.id} email={result.email} recoveryAuth={result.recoveryAuth} mode="recovery" />
      ) : (
        <div className="account-form">
          <h1>{result ? 'Reset link unavailable' : 'Checking your link…'}</h1>
          {result && <>
            <p role="alert">{result.error}</p>
            <p className="mt-5"><Link href="/forgot-password">Request a new reset link</Link></p>
            <p className="mt-4"><Link href="/login">Back to log in</Link></p>
          </>}
        </div>
      )}
    </AccountSpread>
  );
}
