import Image from 'next/image';
import Link from 'next/link';
import GamePicker from '@/components/GamePicker';

export default function HomePage() {
  return <div className="home-layout">
    <section className="home-intro">
      <Image src="/brand/game-night.webp" alt="" fill preload sizes="(max-width: 1024px) 96vw, 976px" className="tabletop-scene" />
      <h1>Your next<br /><em>game night.</em></h1>
      <p>Board games, quick trivia and party favorites. Gather around one screen or open a room for friends.</p>
      <div className="flex flex-wrap gap-3"><Link href="/games" className="btn !w-auto">Browse games →</Link><Link href="/rooms/join" className="btn-secondary !w-auto">Join with a code</Link></div>
    </section>
    <GamePicker />
    <section className="home-shortcuts" aria-label="Ways to play">
      {([['Solo', 'Play at your own pace', 'solo'], ['Pass & play', 'Share one device', 'local'], ['Online rooms', 'Play on separate devices', 'online']] as const).map(([title, detail, mode]) =>
        <Link href={`/games#${mode}`} key={mode}><strong>{title}</strong><span>{detail}</span><i aria-hidden="true">↗</i></Link>)}
    </section>
  </div>;
}
