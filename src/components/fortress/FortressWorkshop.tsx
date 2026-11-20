import { MISSIONS } from '@/lib/fortress/missions';
import { setupRules, type MatchSetup } from '@/lib/fortress/match';
import type { FortressDesign } from '@/lib/fortress/design';
import { enemyLabel } from './enemy-label';
import BuildScreen from './BuildScreen';

export default function FortressWorkshop({ setup, initial, onConfirm, onBack }: {
  setup: MatchSetup; initial: FortressDesign; onConfirm: (design: FortressDesign) => void; onBack: () => void;
}) {
  const mission = setup.kind === 'mission' ? MISSIONS.find(entry => entry.id === setup.mission) : null;
  return <BuildScreen title={`Fortify for ${enemyLabel(setup)}`} initial={initial} budget={setupRules(setup, 1).gold}
    confirmLabel="⚔️ To battle!" onConfirm={onConfirm} onBack={onBack} backLabel="Back to the war room"
    note={mission && <p className="glass-sm p-3 text-sm text-[#9cddd2]">💡 {mission.tip}</p>} />;
}
