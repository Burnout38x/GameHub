import { notFound } from 'next/navigation';
import { PRACTICE_GAMES } from '@/lib/game-library';
import Practice from './Practice';

export default async function Play({ params }: { params: Promise<{ practice: string }> }) {
  const { practice } = await params;
  const game = PRACTICE_GAMES.find((g) => g.slug === practice);
  if (!game || game.slug === 'bank-shot-bay') notFound();
  return <Practice key={game.slug} game={game} />;
}
