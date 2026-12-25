import type { Course } from './engine';

// These indices are part of the v4 turn link format. Keep their order stable.
export const SCENES = [
  { course: 'jetty', variant: 0, name: 'Rising Tide' },
  { course: 'jetty', variant: 1, name: 'Harbour Steps' },
  { course: 'jetty', variant: 2, name: 'Driftwood Bay' },
  { course: 'arches', variant: 0, name: 'Twin Arches' },
  { course: 'arches', variant: 1, name: 'Sunset Bridge' },
  { course: 'arches', variant: 2, name: 'Golden Gate' },
  { course: 'spire', variant: 0, name: 'Glass Crown' },
  { course: 'spire', variant: 1, name: 'Beacon Hill' },
  { course: 'spire', variant: 2, name: 'Moonrise' },
] as const satisfies readonly { course: Course; variant: 0 | 1 | 2; name: string }[];

export function validSeries(series: unknown): series is number[] {
  if (!Array.isArray(series) || (series.length !== 3 && series.length !== 6)) return false;
  const visited = new Set<Course>();
  for (const [i, id] of series.entries()) {
    if (!Number.isInteger(id) || !SCENES[id] || series.indexOf(id) !== i) return false;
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
    const pool = SCENES.flatMap(({ course }, id) =>
      visited.has(course) || series.includes(id) || (last !== undefined && SCENES[last].course === course) ? [] : [id]);
    const id = pool[Math.floor(random() * pool.length)];
    series.push(id);
    visited.add(SCENES[id].course);
  }
  return series;
}
