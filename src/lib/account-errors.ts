export const ACCOUNT_UNAVAILABLE = 'We can’t reach GameHub’s account service. Check your connection or try again shortly.';

// Supabase sometimes returns a retryable error instead of rejecting the request.
// Browsers use different text for failed fetches, including Safari’s “Load failed”.
export function accountUnavailable(error: { message: string; name?: string; status?: number } | null) {
  if (!error) return false;
  return error.name === 'AuthRetryableFetchError' || error.status === 0 || error.status === 408 ||
    (error.status !== undefined && error.status >= 500) ||
    /failed to fetch|fetch failed|network ?error|network request failed|load failed|connection (?:was )?lost|timed? ?out/i.test(error.message);
}

export function accountError(error: { message: string; name?: string; status?: number }) {
  return accountUnavailable(error) ? ACCOUNT_UNAVAILABLE : error.message;
}

export const RECOVERY_UNAVAILABLE = 'We couldn’t send the reset email. Please try again later. Your password hasn’t changed.';
export const RECOVERY_INVALID = 'This link is missing or invalid. Open the newest reset email or request a new link.';

export function recoveryRequestError(error: { message: string; name?: string; code?: string; status?: number }) {
  if (error.status === 429 || error.code === 'over_email_send_rate_limit' || /rate limit/i.test(error.message)) {
    return 'Too many reset requests. Check your inbox first. Wait at least a minute before trying again. If the hourly limit was reached, try again later.';
  }
  // Supabase can return 500 when the outgoing mail server rejects its login.
  // Avoid showing raw mail provider errors or blaming the player's connection.
  if (error.status === 500 || /smtp|sending (?:recovery )?email|email address not authorized/i.test(error.message)) {
    return RECOVERY_UNAVAILABLE;
  }
  if (accountUnavailable(error)) return ACCOUNT_UNAVAILABLE;
  if (error.code === 'email_address_invalid' || /invalid email/i.test(error.message)) return 'Check the email address and try again.';
  return RECOVERY_UNAVAILABLE;
}
