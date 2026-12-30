import { BRAKE, HZ, LEFT, MAX_TICKS, RIGHT, drive, lengthFor, ticksFor, drivePair, type Car } from '@/lib/racing/engine';
import { isRecord } from '@/lib/live/types';
import { MAX_BATCH, MIN_BATCH, received, type RacingView } from '@/lib/racing/live';
import type { LiveRoom } from '../live/useLiveRoom';

export type Network = Pick<LiveRoom<RacingView>, 'send' | 'view' | 'error' | 'busy'> & {
  userId: string; rival: string; leaving: boolean; seconds: number;
};

export function controlsPacket(packet: unknown, start: number | null, seat: number, frame: number) {
  if (!start || !isRecord(packet) || packet.start !== start || packet.seat !== 1-seat ||
    typeof packet.from !== 'number' || !Number.isSafeInteger(packet.from) || packet.from < 0 ||
    packet.from > frame+HZ || packet.from < frame-2*HZ || typeof packet.keys !== 'string' ||
    !/^[0-9a-f]{1,15}$/.test(packet.keys) || packet.from + packet.keys.length > MAX_TICKS) return null;
  return { from:packet.from, keys:packet.keys };
}

// Client prediction always starts at the last joint checkpoint. Live hints
// fill the gap until verified controls arrive. Never submit a predicted car.
export function networkRace(me: Car, opponent: Car, publish?: (packet: object) => void) {
  const inputs: number[] = [], hints: number[] = [];
  let simulated = 0, lastSent = -Infinity, sending = false, lastHint = -Infinity;
  let clockOffset = -Infinity, last = 0, confirmed = -1, dirty = false;
  let verified = 0, peerMissing = false;
  let self = { ...me }, peer = { ...opponent };
  let green: number | null = null, seat = 0;
  function receive(packet: unknown) {
    const data = controlsPacket(packet,green,seat,inputs.length);
    if (!data) return;
    for (let i=0;i<data.keys.length;i++) {
      const t = data.from+i;
      if (t < verified) continue;
      const mask = parseInt(data.keys[i],16);
      if (t < simulated && hints[t] !== mask) dirty = true;
      hints[t] = mask;
    }
  }

  function tick(net: Network, now: number, readControls: () => number) {
    const { view, userId, rival } = net;
    const version = view.circuit ?? 2;
    const maxTicks = ticksFor(version);
    const own = view.drivers[userId], other = view.drivers[rival];
    const elapsedSeconds = Math.max(0,(now-last)/1000);
    last = now;
    green = view.startAt;
    seat = view.players[0].id === userId ? 0 : 1;
    const first = confirmed === -1;
    if (!green || first) {
      Object.assign(me, own.car);
      Object.assign(opponent, other.car, {id:6});
    }
    if (!green) return {frame:-4*HZ,rest:0, reconnecting:false, peerMissing:false};
    clockOffset = Math.max(clockOffset,(view.serverNow ?? green)-now);
    const clock = Math.min(maxTicks,(now+clockOffset-green)*HZ/1000);
    const frame = Math.floor(clock);
    if (frame < 0) return {frame,rest:0,reconnecting:false,peerMissing:false};
    const ack = received(own);
    const lag = frame-ack;
    const rejoin = lag > MAX_BATCH;
    const peerEnd = received(other);
    // Once the other phone is outside the server's catch-up window it can
    // only submit brakes. Don't keep predicting a moving ghost for eight
    // seconds after every forced checkpoint, or let it block an overtake.
    const stalled = version >= 3 && other.car.finish === null && frame - peerEnd >= MAX_BATCH;
    if (confirmed !== view.version || dirty || peerMissing !== stalled) {
      verified = peerEnd;
      peerMissing = stalled;
      simulated = own.ticks;
      self = { ...own.car };
      peer = { ...other.car, id:6 };
      const queued = own.pending ?? '';
      for (let i=0;i<queued.length;i++) inputs[own.ticks+i] = parseInt(queued[i],16);
      // Frames before a refreshed tab's checkpoint have already been run.
      inputs.length = Math.max(inputs.length, ack);
      confirmed = view.version;
      dirty = false;
    }
    while (inputs.length < frame) {
      const delay = frame - inputs.length;
      inputs.push(rejoin ? BRAKE : delay > HZ/2 ? 0 : readControls());
    }
    if (publish && !rejoin && now-lastHint >= 120 && frame > 0) {
      lastHint = now;
      const from = Math.max(own.ticks,frame-12);
      if (frame > from) publish({start:green,seat,from,keys:inputs.slice(from,frame).map(n=>n.toString(16)).join('')});
    }
    while (simulated < frame && self.finish === null) {
      const known = other.pending?.[simulated-other.ticks];
      // Lost steering packets decay to coasting. A true dropout means braking.
      const mask = known ? parseInt(known,16) : stalled ? BRAKE : hints[simulated] ?? (
        simulated-peerEnd > MAX_BATCH ? BRAKE : simulated-peerEnd < 4
          ? (other.car.braking ? BRAKE : Math.abs(other.car.steer) > .6 ? other.car.steer > 0 ? RIGHT : LEFT : 0)
          : 0);
      if (version === 2) {
        drive(self,inputs[simulated] ?? 0,simulated,2);
        if (simulated >= other.ticks) drive(peer,mask,simulated,2);
      } else if (!seat) drivePair(self,peer,inputs[simulated] ?? 0,mask,simulated,version);
      else drivePair(peer,self,mask,inputs[simulated] ?? 0,simulated,version);
      simulated++;
    }

    // Correct *visuals* over time, rather than replacing the car on each poll.
    // Local steering responds immediately. Bound a remote correction both
    // sideways and forward, including the first packet after a signal loss.
    function present(out: Car, target: Car, remote: boolean) {
      const dt = Math.min(elapsedSeconds,.12);
      const x = out.x, distance = out.distance, speed = out.speed;
      Object.assign(out,target);
      // Never announce an unverified rival finish, even on a reload, an
      // orientation change or a throttled frame where we skip smoothing.
      if (remote && other.car.finish === null) out.finish = null;
      if (elapsedSeconds > .45 || first) return;
      const travel = distance + speed*dt;
      const blend = 1-Math.exp(-dt*(remote?9:16));
      const correction = (target.distance-travel)*blend;
      const recovery = Math.max(0,Math.abs(target.distance-travel)-12);
      const maxBack = Math.max(6,speed)+recovery*.8;
      out.distance = Math.min(lengthFor(version), Math.max(0, travel +
        Math.min((30+recovery)*dt,Math.max(-maxBack*dt,correction))));
      if (remote) {
        const desired = x + (target.x-x) * (1-Math.exp(-dt*15));
        out.x = Math.min(x+dt*2.6,Math.max(x-dt*2.6,desired));
      }
    }
    present(me,self,false);
    present(opponent,peer,true);

    if (!sending && !net.busy && !net.leaving && !view.ended && now-lastSent >= 240 &&
      (rejoin || lag >= MIN_BATCH+2 || (lag>0 && (frame===maxTicks || self.finish !== null)))) {
      sending = true;
      lastSent = now;
      const move = {from:ack,startAt:green};
      void net.send(rejoin ? {...move,type:'rejoin'} : {
        ...move,type:'drive',inputs:inputs.slice(ack,frame).map(n=>n.toString(16)).join(''),
      }).finally(()=>{sending=false;});
    }
    return { frame, rest:clock-frame, reconnecting:lag>HZ*3,peerMissing };
  }
  return Object.assign(tick,{ receive });
}
