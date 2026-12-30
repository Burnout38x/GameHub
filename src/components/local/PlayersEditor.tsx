'use client';
import { useEffect, useRef } from 'react';
import { playerNameKey } from '@/lib/local-games/logic';
import styles from './LocalSetup.module.css';

export default function PlayersEditor({
  names,
  onChange,
  max = 6,
}: {
  names: string[];
  onChange: (names: string[]) => void;
  max?: number;
}) {
  const fields = useRef<HTMLDivElement>(null);
  const focusPlayer = useRef<number | null>(null);
  useEffect(() => {
    if (focusPlayer.current === null) return;
    const input = fields.current?.querySelectorAll('input')[focusPlayer.current];
    input?.focus();
    input?.select();
    focusPlayer.current = null;
  }, [names.length]);

  function addPlayer() {
    const used = new Set(names.map(playerNameKey));
    let next = names.length + 1;
    while (used.has(`player ${next}`)) next++;
    focusPlayer.current = names.length;
    onChange([...names, `Player ${next}`]);
  }

  function removePlayer(index: number) {
    focusPlayer.current = Math.min(index, names.length - 2);
    onChange(names.filter((_, j) => j !== index));
  }

  return (
    <div>
      <div className={styles.slots} ref={fields}>
        {names.map((n, i) => (
          <div key={i} className={styles.slot}>
            <span aria-hidden="true">{i + 1}</span>
            <input
              aria-label={`Player ${i + 1} name`}
              maxLength={18}
              value={n}
              placeholder={`Player ${i + 1}`}
              autoComplete="off"
              onChange={(e) => onChange(names.map((v, j) => (j === i ? e.target.value : v)))}
            />
            {names.length > 2 && (
              <button type="button" aria-label={`Remove player ${i + 1}`} onClick={() => removePlayer(i)}>
                ×
              </button>
            )}
          </div>
        ))}
      </div>
      {names.length < max && <button type="button" className={styles.add} onClick={addPlayer}>+ Add player</button>}
    </div>
  );
}
