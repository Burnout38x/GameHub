import { getPageClient, getPageUser } from '@/lib/supabase/server';
import NavLinks from './NavLinks';

export default async function Navbar() {
  const supabase = await getPageClient();
  const {
    data: { user },
  } = await getPageUser();

  let profile: { username: string; role: string } | null = null;
  if (user) {
    const { data } = await supabase
      .from('profiles')
      .select('username, role')
      .eq('id', user.id)
      .single();
    profile = data;
  }

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[var(--canvas)]/95 backdrop-blur-xl">
      <nav className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <NavLinks
          signedIn={!!user}
          username={profile?.username ?? null}
          isAdmin={profile?.role === 'admin'}
        />
      </nav>
    </header>
  );
}
