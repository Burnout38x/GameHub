import type { Course } from './engine';
import { forts, type FortTier } from './forts';

// These indices are part of the v4 turn link format. Keep their order stable.
const coasts: Course[] = ['jetty','arches','spire'];
const tiers = [3,4,5,6,7] as const;
export type Variant = 0 | 1 | 2 | FortTier;
export const SCENES: readonly { course: Course; variant: Variant; name: string }[] = [
  { course: 'jetty', variant: 0, name: 'Rising Tide' },
  { course: 'jetty', variant: 1, name: 'Harbour Steps' },
  { course: 'jetty', variant: 2, name: 'Driftwood Bay' },
  { course: 'arches', variant: 0, name: 'Twin Arches' },
  { course: 'arches', variant: 1, name: 'Sunset Bridge' },
  { course: 'arches', variant: 2, name: 'Golden Gate' },
  { course: 'spire', variant: 0, name: 'Glass Crown' },
  { course: 'spire', variant: 1, name: 'Beacon Hill' },
  { course: 'spire', variant: 2, name: 'Moonrise' },
  ...tiers.flatMap(variant => coasts.map(course => ({
    course, variant, name: forts[variant][course].name,
  }))),
];

// Three scenes go straight from the first fort to a full citadel. The
// six-scene tour adds one construction tier per stage, even on flock reset.
function tierAt(count: number, index: number) {
  return count === 3 && index === 2 ? 7 : index+2;
}

export function progressive(series: number[]) {
  return series.some(id => SCENES[id]?.variant >= 3);
}

export function validSeries(series: unknown): series is number[] {
  if (!Array.isArray(series) || (series.length !== 3 && series.length !== 6)) return false;
  const graded = progressive(series);
  const visited = new Set<Course>();
  for (const [i, id] of series.entries()) {
    if (!Number.isInteger(id) || !SCENES[id] || series.indexOf(id) !== i) return false;
    if (graded && (i === 0 ? SCENES[id].variant >= 3 : SCENES[id].variant !== tierAt(series.length,i))) return false;
    if (i % 3 === 0) visited.clear();
    const course = SCENES[id].course;
    if (visited.has(course) || (i > 0 && SCENES[series[i - 1]].course === course)) return false;
    visited.add(course);
  }
  return true;
}

/** Draw without replacement. Each three-shot flock visits all three coasts. */
export function randomSeries(count: 3 | 6, random = Math.random): number[] {
  const series: number[] = [];
  const visited = new Set<Course>();
  while (series.length < count) {
    if (series.length % 3 === 0) visited.clear();
    const last = series.at(-1);
    const pool = SCENES.flatMap(({ course, variant }, id) =>
      (series.length === 0 ? variant >= 3 : variant !== tierAt(count,series.length)) ||
      visited.has(course) || series.includes(id) || (last !== undefined && SCENES[last].course === course) ? [] : [id]);
    const id = pool[Math.floor(random() * pool.length)];
    series.push(id);
    visited.add(SCENES[id].course);
  }
  return series;
}
