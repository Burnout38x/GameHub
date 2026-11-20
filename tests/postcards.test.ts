import test from 'node:test';
import assert from 'node:assert/strict';
import { destinations, planTrip } from '../src/lib/postcards/destinations';
import { postcardEngine as game, type Trip } from '../src/lib/postcards/engine';
import type { PostcardView } from '../src/lib/postcards/types';
import { roomCapacity, minimumRoomPlayers } from '../src/lib/game-utils';
import { sanitizeSnapshot } from '../src/lib/server/room-snapshot';

const players = [{ id: 'a', name: 'Ada' }, { id: 'b', name: 'Bo' }];
const options = { players, rounds: 2, seed: 41, now: 0, mode: 'classic', seconds: null, difficulty: 'mixed' as const, setup: { seen: [] } };
function start() {
  const s = game.create(options);
  assert.ok(!('error' in s));
  return s;
}
function move(s: Trip, who: string, details: Record<string, unknown>) {
  return game.act(s, who, { round: s.index, phase: s.phase, ...details }, 0);
}
function play(s: Trip, who: string, details: Record<string, unknown>) {
  const result = move(s, who, details);
  assert.ok('state' in result);
  return result.state;
}
const view = (s: Trip) => game.view(s, 'b', 0) as PostcardView;

test('Postcards offers unique activities across trips and exhausts every ticket before recycling', () => {
  assert.equal(destinations.length, 24);
  assert.equal(new Set(destinations.map(d => d.title)).size, 24);
  const released: string[] = [];
  let seen: string[] = [];
  for (const [seed, length] of [2, 4, 2, 6, 2, 4, 6, 2].entries()) {
    const trip = planTrip(length, seen, seed);
    assert.deepEqual(trip, planTrip(length, seen, seed));
    assert.equal(new Set(trip.route).size, length * 2);
    released.push(...trip.route);
    seen = trip.seen;
  }
  for (let i = 0; i + 24 <= released.length; i += 24) assert.equal(new Set(released.slice(i, i + 24)).size, 24);
  assert.equal(roomCapacity('postcard'), 2);
  assert.equal(minimumRoomPlayers('postcard'), 2);
  for (const invalid of [players.slice(0, 1), [players[0], players[0]], [...players, {id:'c',name:'Cy'}]]) {
    assert.ok('error' in game.create({...options, players: invalid}));
  }
});

test('Postcards enforces the current stop, writer and two distinct stamps, and keeps notes sealed', () => {
  let s = start();
  const tickets = view(s).tickets;
  assert.equal(tickets.length, 2);
  assert.ok(!('route' in view(s)) && !('title' in tickets[0]));
  assert.ok('error' in move(s, 'b', {type:'open',ticket:tickets[0].id}));
  assert.ok('error' in move(s, 'a', {type:'open',ticket:s.route[2]}));
  assert.ok('error' in move(s, 'x', {type:'pass'}));
  s = play(s, 'a', {type:'open',ticket:tickets[0].id});
  for (const text of ['   ', 'x'.repeat(161), null]) assert.ok('error' in move(s, 'a', {type:'write',text}));
  s = play(s, 'a', {type:'write',text:' Our opening line. '});
  assert.ok('error' in move(s, 'a', {type:'write',text:'Wrong role'}));
  assert.ok('error' in move(s, 'b', {type:'write',text:'Old request',phase:'start'}));
  s = play(s, 'b', {type:'write',text:'Our ending.'});
  assert.ok('error' in move(s, 'b', {type:'pass'}));
  assert.ok('error' in move(s, 'a', {type:'stamp',note:'x'.repeat(101)}));
  s = play(s, 'a', {type:'stamp',note:'sealed note'});
  assert.deepEqual(view(s).stamped, [true, false]);
  const snapshot = sanitizeSnapshot({room:{status:'playing',round_state:s},game:{type:'postcard'},players:[],answers:[],prompt:null} as unknown as Parameters<typeof sanitizeSnapshot>[0], 'b');
  assert.deepEqual(snapshot.room.round_state, {view:view(s)});
  assert.ok(!JSON.stringify(snapshot).includes('sealed note'));
  assert.deepEqual(move(s, 'a', {type:'stamp',note:'duplicate'}), {state:s,changed:false});
  s = play(s, 'b', {type:'stamp',note:''});
  assert.deepEqual(s.album[0].lines, ['Our opening line.', 'Our ending.']);
  assert.deepEqual(s.album[0].notes, ['sealed note', '']);
  assert.equal(view(s).lead, 1);
  assert.ok('error' in move(s,'b',{type:'pass',round:0}));
  s = play(s,'b',{type:'open',ticket:view(s).tickets[0].id});
  s = play(s,'b',{type:'write',text:'Discard me'});
  s = play(s,'a',{type:'pass'});
  assert.equal(s.ended,true);
  assert.equal(view(s).passed,1);
  assert.ok(!JSON.stringify(view(s)).includes('Discard me'));
  assert.deepEqual(game.settle(s), {scores:{a:1,b:1},winners:[]});
  assert.ok('error' in move(s,'a',{type:'pass'}));
});

test('Postcards allows both partners to pass, never times out and awards no points for a blank album', () => {
  let s = start();
  assert.equal(game.settle(s), null);
  assert.deepEqual(game.advance(s,Number.MAX_SAFE_INTEGER), {state:s,changed:false});
  s = play(play(s,'b',{type:'pass'}),'a',{type:'pass'});
  assert.deepEqual(view(s).tickets, []);
  assert.equal(view(s).passed, 2);
  assert.deepEqual(game.settle(s), {scores:{a:0,b:0},winners:[]});
});
