import Image from 'next/image';
import { gameCover } from '@/lib/game-library';
import styles from './RoomWelcome.module.css';

export default function RoomHeading({ game, caption, id }: {
  game?: { name: string; slug: string };
  caption: string;
  id?: string;
}) {
  return (
    <div className={styles.heading}>
      {game && <Image unoptimized loading="eager" src={gameCover(game.slug)} width={476} height={266} alt="" />}
      <div>
        <p>{caption}</p>
        <h1 id={id} className="room-display">{game?.name ?? 'Create a room'}</h1>
      </div>
    </div>
  );
}
