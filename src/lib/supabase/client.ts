'use client';
import { createBrowserClient } from '@supabase/ssr';

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    // ResetPasswordPage validates the recovery event itself. Automatic detection
    // would consume its single-use code before that page can check the result.
    { auth: { detectSessionInUrl: typeof window !== 'undefined' && window.location.pathname !== '/reset-password' } }
  );
}
