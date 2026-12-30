'use client';

import { createClient } from '@supabase/supabase-js';
import { ACCOUNT_UNAVAILABLE, RECOVERY_INVALID, accountUnavailable } from '@/lib/account-errors';

// Supabase's email-only implicit flow works when mail opens on a different
// device. Never persist its session in the regular SSR client or browser storage.
export function createRecoveryClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: {
      flowType: 'implicit', storageKey: 'gamehub-recovery', persistSession: false,
      autoRefreshToken: false, detectSessionInUrl: false,
    } }
  ).auth;
}

export type RecoveryAuth = ReturnType<typeof createRecoveryClient>;
export type Recovery = { id: string; email?: string; recoveryAuth?: RecoveryAuth } | { error: string };

const failed = (error: Parameters<typeof accountUnavailable>[0]) =>
  ({ error: accountUnavailable(error) ? ACCOUNT_UNAVAILABLE : RECOVERY_INVALID });

export async function verifyEmailSession(access: string, refresh: string): Promise<Recovery> {
  const auth = createRecoveryClient();
  // Do not trust a type flag, a decoded JWT, or a cookie as proof. Auth checks
  // the signature and expiry before we accept the email verification method.
  const { data, error } = await auth.getClaims(access);
  const claims = data?.claims;
  if (error || !claims?.sub || !claims.amr?.some(entry => {
    const method = typeof entry === 'string' ? entry : entry.method;
    return method === 'otp' || method === 'recovery';
  })) return failed(error);

  const result = await auth.setSession({ access_token: access, refresh_token: refresh });
  const { user, session } = result.data;
  if (result.error || !user?.email || user.id !== claims.sub || session?.access_token !== access) {
    return failed(result.error);
  }
  return { id: user.id, email: user.email, recoveryAuth: auth };
}
