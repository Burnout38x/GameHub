'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LOCAL_GAMES } from '@/lib/local-games/catalog';
import RoomHeading from './room/RoomHeading';
import setup from './local/LocalSetup.module.css';
import styles from './ArcadeEntry.module.css';

const EkoCircuit = dynamic(() => import('./racing/EkoCircuit'));
const LagoonLaunch = dynamic(() => import('./lagoon/LagoonLaunch'));

export default function ArcadeEntry({ slug, mode }: { slug: 'eko-circuit' | 'lagoon-launch'; mode?: string }) {
  const router = useRouter();
  const [challenge, setChallenge] = useState(false);
  useEffect(() => {
    const check = () => setChallenge(!!location.hash);
    const timer = window.setTimeout(check,0);
    window.addEventListener('hashchange', check);
    return () => { clearTimeout(timer); window.removeEventListener('hashchange', check); };
  }, []);
  const path = '/games/local/' + slug;
  const racing = slug === 'eko-circuit';
  const game = LOCAL_GAMES.find(g => g.slug === slug)!;
  function back() { setChallenge(false); router.replace(path); }
  const choice = challenge ? 'local' : mode;
  if (choice === 'solo' || choice === 'local') return racing
    ? <EkoCircuit key={choice} mode={choice} onBack={back} />
    : <LagoonLaunch key={choice} mode={choice} onBack={back} />;

  return <section className={setup.setup} data-game={slug}>
    <div className={setup.intro}>
      <RoomHeading game={game} caption={racing ? 'Landscape racing' : 'Slingshot challenge'} />
      <p>{racing ? 'Race the Lagos waterfront. Use nitro on the straights and brake into the bends.' :
        'Pull back and release to knock the crew off their towers. Tap in flight to dive, lift or burst.'}</p>
      <Link className={setup.back} href="/games">← Back to games</Link>
    </div>
    <div className={`glass ${setup.form} ${styles.choices}`}>
      <h2>How do you want to play?</h2>
      <Link href={path+'?mode=solo'} className="option-btn">
        <span><strong>Single player</strong><small>{racing ? 'Race five rivals and beat your best time.' : 'Go for a high score across the lagoon.'}</small></span>
        <span aria-hidden="true">→</span>
      </Link>
      <Link href={'/rooms/new?game='+slug} className="option-btn">
        <span><strong>Multiplayer</strong><small>Create a room for two. Invite a friend before you start.</small></span>
        <span aria-hidden="true">→</span>
      </Link>
      <div className={styles.join}><Link href="/rooms/join">Join with a code</Link><Link href="/rooms">Browse rooms</Link></div>
      <Link href={path+'?mode=local'} className="option-btn">
        <span><strong>Pass &amp; play</strong><small>Take turns on one device or share a challenge link.</small></span>
        <span aria-hidden="true">→</span>
      </Link>
    </div>
    <Link className={setup.back} href="/games">← Back to games</Link>
  </section>;
}
