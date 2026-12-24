'use client';
import Link from 'next/link';
import Image from 'next/image';
import { useRef, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import ThemeToggle from './ThemeToggle';
import SignOutButton from './SignOutButton';
import SocialPresence from './social/SocialPresence';
import { registrationAvailable } from '@/lib/config';

const menuIcons: Record<string, string> = {
  '/games': 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  '/rooms': 'M3 21V5h12v16M15 8h6v13M10 13h1',
  '/rooms/join': 'M14 3h6v18h-6M3 12h12m-5-5 5 5-5 5',
  '/leaderboard': 'M3 21V10h6v11M9 21V4h6v17m0 0v-7h6v7M2 21h20',
  '/themes': 'M20 14A9 9 0 1 1 10 3a7 7 0 0 0 10 11ZM17 3v6m-3-3h6',
  '/report': 'M5 21V4c5-5 9 5 15 0v10c-6 5-10-5-15 0',
  '/profile': 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 7 0 0 1 16 0',
  '/friends': 'M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 20a6 6 0 0 1 12 0M16 4a4 4 0 0 1 0 7m1 3q5 0 5 6',
  '/admin': 'M12 2 4 6v6q0 6 8 10 8-4 8-10V6zM8 12l3 3 5-6',
  '/register': 'M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 20a6 6 0 0 1 12 0M18 7v8m-4-4h8',
};

function MenuIcon({ href }: { href: string }) {
  return <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={menuIcons[href]} /></svg>;
}

export default function NavLinks({ signedIn, username, isAdmin }: {
  signedIn: boolean; username: string | null; isAdmin: boolean;
}) {
  const pathname = usePathname();
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);
  const locked = pathname?.startsWith('/room/');
  const brand = <span className="club-brand flex items-center gap-2 text-lg font-black sm:text-xl tracking-tight"><Image src="/brand/gamehub-logo.png" alt="" width={40} height={40} sizes="40px" className="h-10 w-10 shrink-0 object-contain" priority /><span>Game<span className="text-[#9cddd2]">Hub</span></span></span>;
  if (locked) return <>{brand}<div className="flex flex-wrap items-center gap-2">{signedIn && <SocialPresence />}<span className="pill">Game room</span><ThemeToggle /></div></>;
  const links = [['/games', 'Games'], ['/rooms', 'Rooms']];
  const more = [['/leaderboard', 'Leaderboard'], ['/themes', 'Themes'], ['/report', 'Report an issue']];
  if (signedIn) more.push(['/profile', username ?? 'Profile'], ['/friends', 'Friends']);
  if (isAdmin) more.push(['/admin', 'Admin']);
  const current = (href: string) => pathname === href || pathname?.startsWith(href + '/') ? 'page' as const : undefined;
  return <>
    <Link href="/" aria-label="GameHub home">{brand}</Link>
    <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1">
      {links.map(([href,label]) => <Link key={href} href={href} aria-current={current(href)} className="nav-link club-primary">{label}</Link>)}
      {signedIn && <SocialPresence />}
      {!signedIn && pathname !== '/login' && <Link href="/login" className="club-login">Log in</Link>}
      <ThemeToggle />
      <details className="site-menu" ref={menu} onKeyDown={event => {
        if (event.key === 'Escape' && menu.current) {
          menu.current.open = false;
          menu.current.querySelector('summary')?.focus();
        }
      }} onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node) && menu.current) menu.current.open = false;
      }}>
        <summary className="nav-link">Menu</summary>
        <div className="menu-panel" onClick={event => { if ((event.target as Element).closest('a') && menu.current) menu.current.open = false; }}>
          {links.map(([href,label]) => <Link key={href} href={href} className="nav-link club-menu-link" aria-current={current(href)}><MenuIcon href={href} />{label}</Link>)}
          <Link href="/rooms/join" className="nav-link"><MenuIcon href="/rooms/join" />Join with code</Link>
          {more.map(([href,label]) => <Link key={href} href={href} className="nav-link" aria-current={current(href)}><MenuIcon href={href} />{label}</Link>)}
          <div className="flex items-center gap-2 border-t border-white/10 pt-2">
            {signedIn ? <SignOutButton /> : registrationAvailable && <Link href="/register" className="nav-link"><MenuIcon href="/register" />Sign up</Link>}
          </div>
        </div>
      </details>
    </div>
  </>;
}
