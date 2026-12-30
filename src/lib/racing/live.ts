import { isRecord, type LiveEngine, type LivePlayer, type LiveUpdate } from '../live/types';
import { BRAKE, CURRENT, HZ, MAX_TICKS, drive, ticksFor, lengthFor, drivePair, gridCar, pads, type Car } from './engine';

const GRID_MS = 45_000;
const COUNTDOWN_MS = 4_000;
const GRACE_MS = 5_000;
export const MAX_BATCH = 8 * HZ;
export const MIN_BATCH = 9;
const brake = BRAKE.toString(16);
const controls = /^[0-9a-f]*$/;

export interface Driver {
  ready: boolean;
  /** Number of shared physics steps completed, excluding queued inputs. */
  ticks: number;
  car: Car;
  pending?: string;
}

export interface RacingView {
  stream?: string;
  kind: 'racing';
  circuit?: 3 | 4;
  serverNow?: number;
  version: number;
  players: LivePlayer[];
  drivers: Record<string, Driver>;
  startAt: number | null;
  deadline: number;
  ended: boolean;
  forfeited: string | null;
}

export const received = (d: Driver) => d.ticks + (d.pending?.length ?? 0);
export const done = (d: Driver) => d.car.finish !== null || d.ticks === MAX_TICKS;
function parse(raw: unknown): RacingView | null {
  if (!isRecord(raw) || raw.kind !== 'racing' || !Number.isInteger(raw.version)
    || typeof raw.ended !== 'boolean' || !Number.isFinite(raw.deadline)
    || !(raw.startAt === null || Number.isFinite(raw.startAt))
    || !Array.isArray(raw.players) || raw.players.length !== 2 || !isRecord(raw.drivers)) return null;
  const drivers = raw.drivers;
  if (raw.circuit !== undefined && raw.circuit !== 3 && raw.circuit !== CURRENT) return null;
  const circuit = raw.circuit ?? 2;
  const length = lengthFor(circuit);
  for (const player of raw.players) {
    if (!isRecord(player) || typeof player.id !== 'string' || typeof player.name !== 'string') return null;
    const d = drivers[player.id];
    if (!isRecord(d) || typeof d.ready !== 'boolean' || typeof d.ticks !== 'number'
      || !Number.isInteger(d.ticks) || d.ticks < 0 || d.ticks > ticksFor(circuit) || !isRecord(d.car)) return null;
    if (d.pending !== undefined && (typeof d.pending !== 'string' || d.pending.length > MAX_BATCH ||
      d.ticks + d.pending.length > ticksFor(circuit) || !controls.test(d.pending))) return null;
    const c = d.car;
    if (typeof c.distance !== 'number' || c.distance < 0 || c.distance > length || !Number.isFinite(c.distance)
      || !Number.isFinite(c.speed) || !Number.isFinite(c.x)
      || !(c.finish === null || (c.distance === length && Number.isFinite(c.finish)))) return null;
    if (circuit >= 4) {
      const { pads: hits, chain, longest, rush } = c;
      if (typeof hits !== 'number' || typeof chain !== 'number' || typeof longest !== 'number' || typeof rush !== 'number'
        || ![hits, chain, longest, rush].every(Number.isInteger) || chain < 0 || chain > longest
        || longest > hits || hits > pads.length || rush < 0 || rush > HZ) return null;
    }
  }
  if (raw.players[0].id === raw.players[1].id) return null;
  return raw as unknown as RacingView;
}

function unchanged(state: RacingView) { return { state, changed: false }; }
function update(state: RacingView, changes: Partial<RacingView>) {
  return { state: { ...state, ...changes, version: state.version + 1 }, changed: true };
}

// Both inputs for a given tick are applied together, regardless of arrival
// order. A stalled client cannot hold the other's race hostage. Only missing
// ticks older than the network window are filled in with braking.
function simulate(state: RacingView, elapsed: number, add?: { id: string; inputs: string }) {
  const drivers = Object.fromEntries(state.players.map(({id}) => {
    const d = state.drivers[id];
    return [id, { ...d, car: { ...d.car }, pending: (d.pending ?? '') + (add?.id === id ? add.inputs : '') }];
  }));
  const [a,b] = state.players.map(p => drivers[p.id]);
  const available = Math.max(received(a),received(b));
  const force = add ? Math.max(0, elapsed - MAX_BATCH) : available;
  const throughA = Math.max(force,received(a));
  const throughB = Math.max(force,received(b));
  const first = Math.max(a.ticks,b.ticks);
  let tick = first;
  while (tick < available && (done(a) || tick < throughA) && (done(b) || tick < throughB)) {
    if (!done(a)) a.ticks = tick+1;
    if (!done(b)) b.ticks = tick+1;
    const mask = (d: Driver) => parseInt(d.pending?.[tick - first] ?? brake,16);
    drivePair(a.car,b.car,mask(a),mask(b),tick++,state.circuit);
    if (a.car.finish !== null && b.car.finish !== null) break;
  }
  for (const d of [a,b]) {
    d.pending = done(d) ? '' : d.pending.slice(tick-first);
  }
  return drivers;
}

function advance(state: RacingView, now: number) {
  if (state.ended || now < state.deadline) return unchanged(state);
  const drivers = state.startAt === null || !state.circuit ? state.drivers : simulate(state, MAX_TICKS);
  return update(state, { drivers, ended: true });
}

function act(state: RacingView, userId: string, move: unknown, now: number): LiveUpdate<RacingView> {
  if (!state.players.some(player => player.id === userId) || !isRecord(move)) return { error: 'Invalid driver or move.' };
  if (state.ended || now >= state.deadline) return advance(state, now);
  const current = state.drivers[userId];
  const { startAt } = state;
  const version = state.circuit ?? 2;
  const maxTicks = ticksFor(version);
  if (move.type === 'ready') {
    if (current.ready) return unchanged(state);
    const drivers = { ...state.drivers, [userId]: { ...current, ready: true } };
    if (!Object.values(drivers).every(driver => driver.ready)) return update(state, { drivers });
    const green = now + COUNTDOWN_MS;
    return update(state, { drivers, startAt: green, deadline: green + maxTicks * 1000 / HZ + GRACE_MS });
  }
  if (startAt === null || now < startAt || move.startAt !== startAt) return { error: 'Wait for the starting lights.' };
  if (done(current) || current.ticks >= maxTicks) return unchanged(state);
  if (move.from !== received(current)) return { error: 'Your position changed. Syncing with the track…' };
  const elapsed = Math.min(maxTicks, Math.floor((now - startAt) * HZ / 1000));
  const available = elapsed - received(current);
  let inputs: string;
  if (move.type === 'rejoin' && available > MAX_BATCH) {
    inputs = brake.repeat(available);
  } else {
    if (move.type !== 'drive' || typeof move.inputs !== 'string' || !move.inputs.length || move.inputs.length > MAX_BATCH
      || !controls.test(move.inputs)) return { error: 'Invalid driving controls.' };
    inputs = move.inputs;
    if (available > MAX_BATCH) return { error: 'Signal lost. Rejoining the race…' };
    if (inputs.length > available) return { error: 'Those inputs are ahead of the race clock.' };
    if (inputs.length < MIN_BATCH && received(current) + inputs.length < maxTicks &&
      current.car.distance + (received(current) - current.ticks + inputs.length) * 82 / HZ < lengthFor(version)) {
      return { error: 'Wait for the next split.' };
    }
  }
  // Keep races already underway at deploy time on the old 2.4 km physics.
  if (version === 2) {
    const next = { ...current, car: { ...current.car } };
    for (const input of inputs) {
      if (next.car.finish !== null) break;
      drive(next.car,parseInt(input,16),next.ticks++,version);
    }
    const drivers = { ...state.drivers, [userId]:next };
    return update(state, { drivers, ended:Object.values(drivers).every(d=>done(d) || d.ticks === maxTicks) });
  }
  const drivers = simulate(state, elapsed, { id:userId, inputs });
  return update(state, { drivers, ended: Object.values(drivers).every(done) });
}

export const racingEngine: LiveEngine<RacingView, Record<string, never>> = {
  type: 'racing',
  minPlayers: 2,
  maxPlayers: 2,
  parseSetup: () => ({}),
  create({ players, now }) {
    if (players.length !== 2 || players[0].id === players[1].id) return { error: 'Eko Circuit needs two different drivers.' };
    const drivers = Object.fromEntries(players.map(({ id }, seat) => [id, { ready: false, ticks: 0, car: gridCar(seat), pending: '' }]));
    return { kind: 'racing', circuit: CURRENT, players, drivers, version: 1, startAt: null, deadline: now + GRID_MS, ended: false, forfeited: null };
  },
  parse,
  view: (state, _viewer, now) => ({ ...state, serverNow: now }),
  act,
  advance,
  remove(state, userId, now) {
    if (!state.players.some(p => p.id === userId)) return { error: 'Unknown driver.' };
    if (state.ended || now >= state.deadline) return advance(state, now);
    if (done(state.drivers[userId])) return { error: 'Your time is saved. Return to games while the other driver finishes.' };
    return update(state, { ended: true, forfeited: racingEngine.progressed(state) ? userId : null });
  },
  settle(state) {
    if (!state.ended) return null;
    const ids = state.players.map(p => p.id);
    const time = (id: string) => state.drivers[id].car.finish;
    const fastest = Math.min(...ids.map(id => time(id) ?? Infinity));
    const winners = state.forfeited ? ids.filter(id => id !== state.forfeited) : ids.filter(id => time(id) === fastest);
    const scores = Object.fromEntries(ids.map(id => [id, Number(time(id) !== null) + Number(winners.includes(id))]));
    return { scores, winners };
  },
  rounds: () => 1,
  progressed: state => Object.values(state.drivers).some(d => received(d) > 0),
};
