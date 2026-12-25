import { HZ, MAX_TICKS, TRACK, drive, type Car } from '@/lib/racing/engine';
import { MAX_BATCH, type RacingView } from '@/lib/racing/live';
import type { LiveRoom } from '../live/useLiveRoom';

export type Network = Pick<LiveRoom<RacingView>, 'send' | 'view' | 'error' | 'busy'> & {
  userId: string; rival: string; leaving: boolean; seconds: number;
};

/** Local prediction keeps steering responsive. The accepted prefix always
 * belongs to the server, including after a dropped packet or page refresh. */
export function networkRace(me: Car, opponent: Car) {
  const inputs: number[] = [];
  let ack = 0, frame = 0, lastSent = -Infinity, sending = false;
  let seen: RacingView | null = null;
  let clockOffset = -Infinity;

  return function tick(net: Network, now: number, readControls: () => number) {
    const { view, userId, rival } = net;
    if (view.startAt === null) return { frame: -4 * HZ, rest: 0 };
    // Use the server timestamp plus a monotonic interval. A phone's calendar
    // (or changing its system time) cannot advance the race.
    if (seen !== view) {
      seen = view;
      // Keep the least delayed sample. A slow checkpoint response must
      // never wind back the countdown or briefly freeze steering.
      clockOffset = Math.max(clockOffset, (view.serverNow ?? view.startAt) - now);
    }
    const clock = Math.min(MAX_TICKS, (now + clockOffset - view.startAt) * HZ / 1000);
    if (clock < 0) return { frame: Math.floor(clock), rest: 0 };

    const own = view.drivers[userId], other = view.drivers[rival];
    if (own.ticks > ack) {
      Object.assign(me, own.car);
      frame = ack = own.ticks;
      while (frame < inputs.length && me.finish === null) drive(me, inputs[frame], frame++);
    }
    const elapsed = Math.floor(clock);
    const rejoin = elapsed - ack > MAX_BATCH;
    if (!rejoin) {
      while (frame < elapsed && me.finish === null) {
        // Coasting through delayed frames avoids penalising a slow GPU or
        // turning one brief tap into a long manoeuvre. Only lost server
        // contact for a full batch applies the emergency brake.
        const mask = elapsed - frame > HZ / 2 ? 0 : readControls();
        inputs[frame] = mask;
        drive(me, mask, frame++);
      }
    }
    // One short split per second, plus the last partial second. A lost
    // response is retried from the latest server-acknowledged input.
    const complete = me.finish !== null || frame === MAX_TICKS;
    if (!sending && !net.busy && !net.leaving && !view.ended && now - lastSent > 450 &&
        (rejoin || frame - ack >= HZ || (complete && frame > ack))) {
      sending = true;
      lastSent = now;
      const move = { from: ack, startAt: view.startAt };
      void net.send(rejoin ? { ...move, type: 'rejoin' } : {
        ...move, type: 'drive', inputs: inputs.slice(ack, frame).map(mask => mask.toString(16)).join(''),
      }).finally(() => { sending = false; });
    }

    // Extrapolate only the image of the non-contact rival. Even a stale
    // estimate can never claim the finish or determine the result.
    const age = Math.max(0, Math.min(1.5, (clock - other.ticks) / HZ));
    const lead = other.car.speed * age;
    Object.assign(opponent, other.car, { id: 6 });
    if (other.car.finish === null) {
      opponent.distance = Math.min(TRACK - .01, other.car.distance + lead);
      opponent.x = Math.max(-1.32, Math.min(1.32, other.car.x + other.car.lateral * Math.min(.24, age)));
    }
    return { frame, rest: Math.min(1, Math.max(0, clock - frame)) };
  };
}
