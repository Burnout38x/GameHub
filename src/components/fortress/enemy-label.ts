import { MISSIONS, SKIRMISH_LEVELS } from '@/lib/fortress/missions';
import type { MatchSetup } from '@/lib/fortress/match';

export function enemyLabel(setup: MatchSetup): string {
  if (setup.kind === 'mission') {
    const mission = MISSIONS.find(entry => entry.id === setup.mission);
    return mission ? `${mission.emoji} ${mission.name}` : 'The Machine';
  }
  if (setup.kind === 'skirmish') return `🤖 ${SKIRMISH_LEVELS[setup.level - 1]?.label ?? 'The Machine'}`;
  return 'The Machine';
}
