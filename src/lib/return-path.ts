/** Keep the original invite when a guest switches between login and signup. */
export function returnPath(next: string | null) {
  if (!next?.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '/games';
  const base = 'https://gamehub.invalid';
  const destination = new URL(next, base);
  if (destination.origin !== base || destination.pathname.startsWith('//') ||
      ['/login', '/register'].includes(destination.pathname)) return '/games';
  return destination.pathname + destination.search + destination.hash;
}
