'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function SignOutButton() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function signOut() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const { createClient } = await import('@/lib/supabase/client');
      const { error } = await createClient().auth.signOut();
      if (error) throw error;
      router.push('/');
      router.refresh();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <div>
      {failed && <p role="alert" className="mb-2 text-sm">Sign-out failed. You may still be signed in on this device.</p>}
      <button
        className="rounded-full border border-white/[0.13] bg-white/10 px-3.5 py-2 text-[13px] font-extrabold text-white/70 hover:text-white"
        disabled={busy}
        onClick={signOut}
      >
        {busy ? 'Signing out…' : failed ? 'Retry sign out' : 'Sign out'}
      </button>
    </div>
  );
}
