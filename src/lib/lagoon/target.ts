import { PLATEAU_Y } from '../fortress/content';
import { REPLAY_FPS } from '../fortress/physics';
import { lagoonPosition, type Throw } from './engine';

export interface Mark {
  x: number;
  y: number;
}

// The mark is a private rangefinder, never part of a saved shot. Aiming at
// a beam's centre rather than its front face keeps the mark stable on orbit.
export function targetAt(x: number, y: number): Mark | null {
  if (!Number.isFinite(x + y) || x < 60 || x > 93 || y < PLATEAU_Y - 0.6 || y > 26) return null;
  return { x, y: Math.max(PLATEAU_Y, y) };
}

// Estimate a tap window from the free-flight curve and the real first-contact
// deadline. Debris and intervening beams can still block a shot. No second
// physics world or device-specific wall clock is involved.
export function skillWindow(move: Throw, wind: number, mark: Mark, deadline: number) {
  if (deadline < 0 || move.abilityFrame !== undefined) return null;
  const tolerance = move.ammo === 'bomb' ? 6.3 : 2.5;
  const distance = (p: Mark) => Math.hypot(p.x - mark.x, p.y - mark.y);
  const scores: number[] = [];
  let best = -1;
  for (let at = 0; at <= deadline; at++) {
    const shot = { ...move, abilityFrame: at };
    const activation = lagoonPosition(move, wind, (at + 1) / REPLAY_FPS);
    let d = distance(activation);
    if (move.ammo !== 'bomb') {
      // Search to the dock or just beyond the marker. A bird that has
      // already passed the mark cannot turn back.
      for (let f = at + 2; f < at + 2 + REPLAY_FPS * 5; f++) {
        const p = lagoonPosition(shot, wind, f / REPLAY_FPS);
        d = Math.min(d, distance(p));
        if (p.x > mark.x + tolerance || p.y <= PLATEAU_Y) break;
      }
    }
    scores.push(d);
    if (best === -1 || d < scores[best]) best = at;
  }
  if (best === -1 || scores[best] > tolerance) return null;
  let from = best,
    to = best;
  const limit = Math.min(tolerance, scores[best] + 1.5);
  while (from > 0 && scores[from - 1] <= limit) from--;
  while (to < deadline && scores[to + 1] <= limit) to++;
  return { from, to, best };
}
