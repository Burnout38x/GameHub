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
