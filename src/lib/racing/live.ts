import { isRecord, type LiveEngine, type LivePlayer, type LiveUpdate } from '../live/types';
import { BRAKE, HZ, MAX_TICKS, TRACK, car, drive, type Car } from './engine';

const GRID_MS = 45_000;
const COUNTDOWN_MS = 4_000;
const GRACE_MS = 3_000;
const DURATION_MS = MAX_TICKS * 1000 / HZ;
export const MAX_BATCH = 8 * HZ;
export const MIN_BATCH = HZ / 2;

export interface Driver {
  ready: boolean;
  ticks: number;
  car: Car;
}

export interface RacingView {
  kind: 'racing';
  /** Included in a response only. Allows late arrivals to start on server time. */
  serverNow?: number;
  version: number;
  players: LivePlayer[];
  drivers: Record<string, Driver>;
  startAt: number | null;
  deadline: number;
  ended: boolean;
  forfeited: string | null;
}

function parse(raw: unknown): RacingView | null {
  if (!isRecord(raw) || raw.kind !== 'racing' || !Number.isInteger(raw.version)
    || typeof raw.ended !== 'boolean' || !Number.isFinite(raw.deadline)
    || !(raw.startAt === null || Number.isFinite(raw.startAt))
    || !Array.isArray(raw.players) || raw.players.length !== 2 || !isRecord(raw.drivers)) return null;
  const drivers = raw.drivers;
  for (const player of raw.players) {
    if (!isRecord(player) || typeof player.id !== 'string' || typeof player.name !== 'string') return null;
    const d = drivers[player.id];
    if (!isRecord(d) || typeof d.ready !== 'boolean' || typeof d.ticks !== 'number'
      || !Number.isInteger(d.ticks) || d.ticks < 0 || d.ticks > MAX_TICKS || !isRecord(d.car)) return null;
    const c = d.car;
    if (typeof c.distance !== 'number' || c.distance < 0 || c.distance > TRACK || !Number.isFinite(c.distance)
      || !Number.isFinite(c.speed) || !Number.isFinite(c.x)
      || !(c.finish === null || (c.distance === TRACK && Number.isFinite(c.finish)))) return null;
  }
  return raw as unknown as RacingView;
}

function unchanged(state: RacingView) { return { state, changed: false }; }
function update(state: RacingView, changes: Partial<RacingView>) {
  return { state: { ...state, ...changes, version: state.version + 1 }, changed: true };
}
function advance(state: RacingView, now: number) {
  return state.ended || now < state.deadline ? unchanged(state) : update(state, { ended: true });
}

function act(state: RacingView, userId: string, move: unknown, now: number): LiveUpdate<RacingView> {
  if (!state.players.some(player => player.id === userId) || !isRecord(move)) return { error: 'Invalid driver or move.' };
  if (state.ended || now >= state.deadline) return advance(state, now);
  const current = state.drivers[userId];
  const { startAt } = state;
  if (move.type === 'ready') {
    if (current.ready) return unchanged(state);
    const drivers = { ...state.drivers, [userId]: { ...current, ready: true } };
    if (!Object.values(drivers).every(driver => driver.ready)) return update(state, { drivers });
    const green = now + COUNTDOWN_MS;
    return update(state, { drivers, startAt: green, deadline: green + DURATION_MS + GRACE_MS });
  }
  if (startAt === null || now < startAt || move.startAt !== startAt) return { error: 'Wait for the starting lights.' };
  if (current.car.finish !== null || current.ticks === MAX_TICKS) return unchanged(state);
  if (move.from !== current.ticks) return { error: 'Your position changed. Syncing with the track…' };

  // A checkpoint is the complete deterministic state of the car. Only new
  // controls can extend it. No submitted position, version or time is used.
  const elapsed = Math.min(MAX_TICKS, Math.floor((now - startAt) * HZ / 1000));
  const available = elapsed - current.ticks;
  const next = { ...current, car: { ...current.car } };
  if (move.type === 'rejoin' && available > MAX_BATCH) {
    // An old tab must not be able to upload a whole pre-recorded lap. Lost
    // contact for more than eight seconds puts the car on the brakes.
    while (next.ticks < elapsed && next.car.finish === null) drive(next.car, BRAKE, next.ticks++);
  } else {
    const { inputs } = move;
    if (move.type !== 'drive' || typeof inputs !== 'string' || !inputs.length || inputs.length > MAX_BATCH
      || /[^0-9a-f]/.test(inputs)) return { error: 'Invalid driving controls.' };
    if (available > MAX_BATCH) return { error: 'Signal lost. Rejoining the race…' };
    if (inputs.length > available) return { error: 'Those inputs are ahead of the race clock.' };
    for (const input of inputs) {
      if (next.car.finish !== null) return { error: 'A run cannot extend past the finish line.' };
      drive(next.car, parseInt(input, 16), next.ticks++);
    }
    if (inputs.length < MIN_BATCH && next.car.finish === null && next.ticks < MAX_TICKS) {
      return { error: 'Wait for the next split.' };
    }
  }
  const drivers = { ...state.drivers, [userId]: next };
  const ended = Object.values(drivers).every(d => d.car.finish !== null || d.ticks === MAX_TICKS);
  return update(state, { drivers, ended });
}

export const racingEngine: LiveEngine<RacingView, Record<string, never>> = {
  type: 'racing',
  minPlayers: 2,
  maxPlayers: 2,
  parseSetup: () => ({}),
  create({ players, now }) {
    if (players.length !== 2 || players[0].id === players[1].id) return { error: 'Eko Circuit needs two different drivers.' };
    const drivers = Object.fromEntries(players.map(({ id }) => [id, { ready: false, ticks: 0, car: car() }]));
    return { kind: 'racing', players, drivers, version: 1, startAt: null, deadline: now + GRID_MS, ended: false, forfeited: null };
  },
  parse,
  // Both cars are public. Driving inputs are never saved or sent to the rival.
  view: (state, _viewer, now) => ({ ...state, serverNow: now }),
  act,
  advance,
  remove(state, userId, now) {
    if (!state.players.some(p => p.id === userId)) return { error: 'Unknown driver.' };
    if (state.ended || now >= state.deadline) return advance(state, now);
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
  progressed: state => Object.values(state.drivers).some(d => d.ticks > 0),
};
