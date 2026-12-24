import Image from 'next/image';
import Link from 'next/link';
import GamePicker from '@/components/GamePicker';

const ways = [
  ['Solo', 'Take on the Machine or build a neighbourhood.', 'solo', 'M12 3l8 5v8l-8 5-8-5V8z M4 8l8 5 8-5 M12 13v8'],
  ['Pass & play', 'Gather around one phone and take turns.', 'local', 'M4 8V6a2 2 0 0 1 2-2h10l-2-2m2 2-2 2 M20 16v2a2 2 0 0 1-2 2H8l2 2m-2-2 2-2 M8 9h8v6H8z'],
  ['Online rooms', 'Share a code and play on separate screens.', 'online', 'M2 18v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2 M11 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M16 3a3 3 0 0 1 0 6 M17 12a5 5 0 0 1 5 5v1'],
] as const;

export default function HomePage() {
  return <div className="game-night">
    <section className="night-hero">
      <div className="night-copy">
        <div className="night-kicker"><svg viewBox="0 0 24 24" aria-hidden="true" width="24" height="24" stroke="#bc431f" strokeWidth="3.2"><path d="M12 1v22M1 12h22M4 4l16 16M4 20 20 4" /></svg> The GameHub club</div>
        <h1>Your next<br /><em>game night.</em></h1>
        <p>Deal a hand of Whot!, race through trivia or find out how well you know each other.</p>
        <div className="night-actions">
          <Link href="/games">Browse games <span aria-hidden="true">↗</span></Link>
          <Link href="/rooms/join">Join with a code</Link>
        </div>
      </div>
      <div className="night-scene">
        <Image src="/brand/club-table.webp" alt="Three friends around a game board, with the Lagos skyline behind them." fill preload sizes="(max-width: 700px) 98vw, (max-width: 1248px) 48vw, 576px" />
      </div>
    </section>
    <section className="night-ways" aria-labelledby="ways-title">
      <h2 id="ways-title">Ways to play</h2>
      <div className="night-modes">
        {ways.map(([title, detail, mode, path]) =>
          <Link href={`/games#${mode}`} key={mode}>
            <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
            <span><strong>{title}</strong><small>{detail}</small></span><i aria-hidden="true">↗</i>
          </Link>)}
      </div>
    </section>
    <Link href="/games/local/eko-circuit" className="night-duel night-circuit">
      <Image src="/covers/eko-circuit.webp" alt="" width={960} height={540} />
      <span><small>New · Landscape racing</small><strong>Eko Circuit</strong>Outrun five rivals on the Lagos waterfront. Send your fastest run to a friend.</span>
      <b>Race now <span aria-hidden="true">↗</span></b>
    </Link>
    <Link href="/games/local/lagoon-launch" className="night-duel">
      <Image src="/covers/lagoon-launch.jpg" alt="" width={1024} height={576} unoptimized />
      <span><small>New · Two players</small><strong>Lagoon Launch</strong>Launch three birds at the sailor pigs in a 3D duel. Pass the phone or send a link.</span>
      <b>Play a duel <span aria-hidden="true">↗</span></b>
    </Link>
    <GamePicker />
  </div>;
}
