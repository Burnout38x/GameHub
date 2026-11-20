import { modeNames, type DuetMode } from '@/lib/duet/types';
import styles from './Duet.module.css';

export default function ModeSelect({ value, change }: { value: DuetMode; change: (mode: DuetMode) => void }) {
  return <fieldset className={styles.modes}><legend>How do you want to play?</legend>
    {(['sync','predict'] as const).map(mode => <label key={mode}>
      <input type="radio" name="duet-mode" checked={value === mode} onChange={() => change(mode)} />
      <span><strong>{modeNames[mode]}</strong><small>{mode === 'sync' ? 'See how often you both pick the same person.' : 'Score a point each time you predict your partner’s pick.'}</small></span>
    </label>)}
  </fieldset>;
}
