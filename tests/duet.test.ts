import test from 'node:test';
import assert from 'node:assert/strict';
import { cards, deal } from '../src/lib/duet/cards';
import { duetEngine as game, type DuetState } from '../src/lib/duet/engine';
import type { DuetMode, DuetView } from '../src/lib/duet/types';
import { roomCapacity, minimumRoomPlayers } from '../src/lib/game-utils';
import { sanitizeSnapshot } from '../src/lib/server/room-snapshot';

const players = [{id:'a',name:'Alex'},{id:'b',name:'Bea'}];
function start(mode: DuetMode) {
  const result = game.create({players,setup:{mode,seen:[]},rounds:6,seed:7,now:0,mode:'classic',seconds:null,difficulty:'mixed'});
  assert.ok(!('error' in result)); return result;
}
function act(s: DuetState, who: string, move: Record<string,unknown>) {
  const result = game.act(s,who,{round:s.index,...move},0);
  assert.ok('state' in result); return result.state;
}
function next(s: DuetState) { return act(act(s,'b',{type:'next'}),'a',{type:'next'}); }
const view = (s: DuetState,id: string) => game.view(s,id,0) as DuetView;

test('Which of Us rotates six themes, exhausts 72 unique questions across rematches and crosses the deck boundary', () => {
  assert.equal(cards.length,72); assert.equal(new Set(cards.map(c=>c.question)).size,72);
  for (const size of [6,10,14]) {
    let seen:string[]=[];const all:string[]=[];
    for(let i=0;i<15;i++){
      const hand=deal(size,seen,99+i); seen=hand.seen;
      assert.equal(new Set(hand.deck).size,size); all.push(...hand.deck);
      if(i===0) assert.equal(new Set(hand.deck.slice(0,6).map(id=>cards.find(c=>c.id===id)!.theme)).size,6);
    }
    for(let j=0;j+72<=all.length;j+=72) assert.equal(new Set(all.slice(j,j+72)).size,72);
  }
  assert.deepEqual(deal(10,[],23),deal(10,[],23));
  assert.equal(roomCapacity('duet'),2); assert.equal(minimumRoomPlayers('duet'),2);
});
test('locked choices and guesses stay private through both live and regular room reads', () => {
  let s=start('predict');s=act(s,'a',{type:'pick',choice:0,guess:1});
  assert.deepEqual(view(s,'a').mine,{choice:0,guess:1}); const other=view(s,'b');
  assert.deepEqual(other.locked,[true,false]); assert.equal(other.mine,null); assert.equal(other.reveal,null);
  assert.ok(!('seen' in other));assert.ok(!('picks' in other));assert.ok(!('deck' in other));
  const snapshot=sanitizeSnapshot({room:{status:'playing',round_state:s},game:{type:'duet'},players:[],answers:[],prompt:null} as unknown as Parameters<typeof sanitizeSnapshot>[0], 'b');
  assert.deepEqual(snapshot.room.round_state,{view:other});
  for(const [id,move] of [['a',{type:'pick',round:0,choice:1,guess:0}],['b',{type:'pick',round:9,choice:1,guess:1}],['x',{type:'skip',round:0}],['b',{type:'pick',round:0,choice:9,guess:1}]] as const)
    assert.ok('error' in game.act(s,id,move,0));
  assert.deepEqual(game.advance(s,Number.MAX_SAFE_INTEGER),{state:s,changed:false});
  s=act(s,'b',{type:'skip'});assert.deepEqual(s.picks,[null,null]);assert.equal(view(s,'b').reveal?.picks,null);
});
test('predictions target the other person’s actual choice independently of agreement; passes do not dilute either result', () => {
  let s=start('predict');
  // They disagree; only Alex correctly predicts their partner.
  s=act(s,'b',{type:'pick',choice:1,guess:1});s=act(s,'a',{type:'pick',choice:0,guess:1});
  assert.equal(s.summary.matched,0);assert.deepEqual(s.summary.hits,[1,0]);assert.equal(s.summary.answered,1);
  const waiting=act(s,'a',{type:'next'});assert.equal(act(waiting,'a',{type:'next'}).index,0);
  s=act(waiting,'b',{type:'next'});s=act(act(s,'a',{type:'pick',choice:1,guess:1}),'b',{type:'pick',choice:1,guess:0});s=next(s);
  while(!s.ended) s=next(act(s,'a',{type:'skip'}));
  assert.equal(s.summary.answered,2);assert.equal(s.summary.matched,1);assert.equal(s.summary.skipped,4);
  assert.deepEqual(game.settle(s),{scores:{a:2,b:0},winners:['a']});
  assert.equal(s.seen.length,6);
});
test('cooperative results, a tied prediction game, and an entirely passed game settle cleanly', () => {
  for(const mode of ['sync','predict'] as const){
    let s=start(mode);
    while(!s.ended)s=next(act(act(s,'a',{type:'pick',choice:0,guess:0}),'b',{type:'pick',choice:0,guess:0}));
    assert.equal(s.summary.matched,6);
    assert.deepEqual(game.settle(s),{scores:{a:6,b:6},winners:mode==='sync'?[]:['a','b']});
  }
  let s=start('predict');while(!s.ended)s=next(act(s,'a',{type:'skip'}));
  assert.deepEqual(game.settle(s),{scores:{a:0,b:0},winners:[]});assert.equal(s.summary.answered,0);
});
