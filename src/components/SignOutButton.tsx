'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function SignOutButton() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  return (
    <button
      className="rounded-full border border-white/[0.13] bg-white/10 px-3.5 py-2 text-[13px] font-extrabold text-white/70 hover:text-white"
      onClick={async () => {
        try {
          const { createClient } = await import('@/lib/supabase/client');
          const { error } = await createClient().auth.signOut();
          if (error) throw error;
          router.push('/');
          router.refresh();
        } catch {
          setFailed(true);
        }
      }}
    >
      {failed ? 'Retry sign out' : 'Sign out'}
    </button>
  );
}
