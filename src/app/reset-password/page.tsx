'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import AccountSpread from '@/components/AccountSpread';
import ChangePasswordForm from '@/components/ChangePasswordForm';
import { ACCOUNT_UNAVAILABLE, RECOVERY_INVALID, accountUnavailable } from '@/lib/account-errors';

type Recovery = { id: string; email?: string } | { error: string };

async function openRecovery(): Promise<Recovery> {
  const url = new URL(window.location.href);
  const codes = url.searchParams.getAll('code');
  const fragment = new URLSearchParams(url.hash.slice(1));
  // Remove one-time credentials before rendering links or accepting input.
  if (url.search || url.hash) window.history.replaceState(window.history.state, '', url.pathname);
  if (codes.length !== 1 || !codes[0] || url.searchParams.has('error') || fragment.has('error')) {
    return { error: RECOVERY_INVALID };
  }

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
        <ChangePasswordForm accountId={result.id} email={result.email} mode="recovery" />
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
