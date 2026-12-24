'use client';
import Link from 'next/link';
import Image from 'next/image';
import { useRef, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import ThemeToggle from './ThemeToggle';
import SignOutButton from './SignOutButton';
import SocialPresence from './social/SocialPresence';
import { registrationAvailable } from '@/lib/config';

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
    <div className="flex max-w-full flex-wrap items-center gap-1">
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
          {links.map(([href,label]) => <Link key={href} href={href} className="nav-link club-menu-link" aria-current={current(href)}>{label}</Link>)}
          <Link href="/rooms/join" className="nav-link">Join with code</Link>
          {more.map(([href,label]) => <Link key={href} href={href} className="nav-link" aria-current={current(href)}>{label}</Link>)}
          <div className="flex items-center gap-2 border-t border-white/10 pt-2">
            {signedIn ? <SignOutButton /> : registrationAvailable && <Link href="/register" className="nav-link">Sign up</Link>}
          </div>
        </div>
      </details>
    </div>
  </>;
}
