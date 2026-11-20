'use client';
import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';

const picks = [
  { name: 'Know Your Partner', emoji: '💞', slug: 'know-your-partner', detail: 'For two people who still have a few surprises.' },
  { name: 'Code Crackers', emoji: '🔐', slug: 'code-crackers', detail: 'A secret code. A few clues. Your best detective work.' },
  { name: 'Mystery Card', emoji: '🕵️', slug: 'mystery-card', detail: 'Gather your people and race to solve the clue.' },
  { name: 'Word Association Chain', emoji: '🔗', slug: 'word-chain', detail: 'One word leads to another. Keep the connection going.' },
];

export default function GamePicker() {
  const [pick, setPick] = useState<number | null>(null);
  function draw() {
    const others = picks.map((_, i) => i).filter(i => i !== pick);
    setPick(others[Math.floor(Math.random() * others.length)]);
  }
  const game = pick === null ? null : picks[pick];
  return <div className="glass game-picker draw-panel">
    <div className="draw-art"><Image key={game?.slug ?? 'deck'} src={`/covers/${game?.slug ?? 'whot'}.webp`} alt="" fill sizes="(max-width: 500px) 88px, 140px" /></div>
    <div className="draw-panel-copy">
      <div className="draw-content" aria-live="polite" aria-atomic="true">
        {game ? <div className="suggestion-enter" key={game.slug}><p className="text-sm font-semibold text-[#9cddd2]">Your next game</p><h2 className="mt-2 text-2xl font-bold">{game.name}</h2><p className="mt-3 text-sm leading-relaxed text-white/65">{game.detail}</p></div> : <><h2 className="text-2xl font-bold">Draw a game</h2><p className="mt-3 text-sm leading-relaxed text-white/65">Get a random pass-and-play pick for your group.</p></>}
      </div>
      <div className="mt-5 flex flex-col gap-3">
        {game && <Link href={`/games/local/${game.slug}`} className="btn">Play this game →</Link>}
        <button type="button" onClick={draw} className={game ? 'btn-secondary' : 'btn'}>{game ? 'Draw another game' : 'Pick a game for us'}</button>
      </div>
    </div>
  </div>;
}
