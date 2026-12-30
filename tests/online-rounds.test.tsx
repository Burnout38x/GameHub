import './dom-environment';
import React, { act } from 'react';
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { scoreRound, openingScores } from '../src/lib/server/round-scores';
import { sanitizeSnapshot } from '../src/lib/server/room-snapshot';
import { buildRuleRound } from '../src/lib/server/rule-round';
import { ruleAccepts, RULES } from '../src/lib/local-games/rule-bank';
import { guessRange, numberPoints, codePoints } from '../src/lib/round-rules';
import type { RoomBundle } from '../src/components/room/RoomClient';
import QuizPlay from '../src/components/room/QuizPlay';
import FinalRound from '../src/components/room/FinalRound';
import Scoreboard from '../src/components/room/Scoreboard';
import CodePlay from '../src/components/room/CodePlay';
import PromptPlay from '../src/components/room/PromptPlay';
import GuessPlay from '../src/components/room/GuessPlay';
import ChainPlay from '../src/components/room/ChainPlay';
import RulePlay from '../src/components/room/RulePlay';

afterEach(cleanup);

function bundle(type: RoomBundle['game']['type'], slug: string = type): RoomBundle {
  const props = {
    room: {
      id: 'room', code: 'ROOM22', status: 'playing', current_round: 0, total_rounds: 1,
      round_phase: 'answering', mode: 'classic', answer_seconds: null, turn_player_id: 'a',
    },
    game: { type, slug, config: {} },
    players: [
      { id: '1', profile_id: 'a', display_name: 'Aisha', score: 3 },
      { id: '2', profile_id: 'b', display_name: 'Bola', score: 2 },
    ],
    answers: [],
    prompt: { id: 'p', content: { question: 'Question?', options: ['One', 'Two'], answer: 'Two' } },
    userId: 'a', refresh: () => {},
  } as unknown as RoomBundle;
  props.room.round_state = { openingScores: openingScores(props.players) };
  return props;
}

function answer(id: string, value: string, points: number) {
  return {
    id, room_id: 'room', round_index: 0, profile_id: id,
    answer: { value }, points, is_correct: points > 0,
  };
}

test('Quiz scores remain hidden until all answers arrive or the timer expires', () => {
  const ctx = bundle('quiz');
  ctx.answers = [answer('a', 'Two', 1)];
  assert.equal(scoreRound(ctx, ctx.answers), null);
  ctx.players[0].score = 4; // Partial score write before a shared reveal.
  const waiting = sanitizeSnapshot(ctx, 'a');
  assert.equal(waiting.players[0].score, 3);
  assert.equal(waiting.answers[0].is_correct, null);
  assert.equal(waiting.answers[0].points, 0);
  assert.equal(waiting.room.round_state.openingScores, undefined);
  assert.equal(waiting.prompt?.content.answer, undefined);
  ctx.room.answer_seconds = 5;
  ctx.room.round_state.deadline = new Date(0).toISOString();
  assert.deepEqual(scoreRound(ctx, ctx.answers)?.scores, [4, 2], 'retries award once');
  ctx.room.round_phase = 'revealed';
  const result = sanitizeSnapshot(ctx, 'b');
  assert.equal(result.players[0].score, 4);
  assert.equal(result.answers[0].is_correct, true);
  assert.equal(result.prompt?.content.answer, 'Two');
});

test('Would You Rather awards agreement among remaining players only', () => {
  const ctx = bundle('prompt', 'would-you-rather');
  ctx.game.config.optionsFromContent = true;
  ctx.answers = [answer('a', 'Left', 0), answer('gone', 'Right', 0)];
  assert.equal(scoreRound(ctx, ctx.answers), null);
  assert.deepEqual(scoreRound(ctx, [...ctx.answers, answer('b', 'Left', 0)]), { scores: [4, 3], consensus: true });
  assert.deepEqual(scoreRound(ctx, [...ctx.answers, answer('b', 'Right', 0)]), { scores: [3, 2], consensus: false });
});

test('Judged cards ignore self-reports, while Never Have I Ever counts personal answers', () => {
  const ctx = bundle('prompt', 'truth-or-dare');
  assert.equal(scoreRound(ctx, [answer('b', 'Completed', 2)]), null);
  assert.equal(scoreRound(ctx, [answer('a', 'Completed', 2)]), null);
  ctx.game.slug = 'never-have-i-ever';
  const count = [answer('a', 'I Have', 1)];
  assert.equal(scoreRound(ctx, count), null);
  ctx.room.mode = 'spotlight';
  assert.deepEqual(scoreRound(ctx, count)?.scores, [4, 2]);
});

test('Closing a two-player room never reveals unfinished private memories', () => {
  const ctx = bundle('predict', 'who-remembers');
  ctx.room.status = 'finished';
  ctx.room.round_phase = 'revealed';
  ctx.room.round_state = { closedReason: 'not_enough_players', result: { answers: ['private'] } };
  ctx.answers = [answer('a', 'private', 0)];
  const result = sanitizeSnapshot(ctx, 'b');
  assert.deepEqual(result.answers, []);
  assert.deepEqual(result.room.round_state, { closedReason: 'not_enough_players' });
});

test('Snapshots hide a missed memory pair after its peek expires', () => {
  const ctx = bundle('memory');
  const deck = { cards: [{ name: 'Cat' }, { name: 'Dog' }] };
  ctx.room.round_state = {
    cards: [{ matched: false }, { matched: false }], flipped: [],
    lastPair: { a: 0, b: 1, matched: false, hideAt: Date.now() - 1 },
  };
  const { room } = sanitizeSnapshot(ctx, 'b', deck);
  assert.deepEqual(room.round_state.cards, [{ matched: false }, { matched: false }]);
  assert.equal(room.round_state.lastPair, null);
});

test('Chain players see who voted without seeing the vote and cannot contest a skipped turn', () => {
  const ctx = bundle('chain');
  ctx.room.round_state = { challenge: { votes: { a: 'weak', b: 'strong' } } };
  assert.deepEqual(sanitizeSnapshot(ctx, 'c').room.round_state.challenge.votes, { a: true, b: true });
  ctx.players.push({ ...ctx.players[1], id: '3', profile_id: 'c', display_name: 'Chidi' });
  ctx.room.round_state = { turnIndex: 2, skipped: true, chain: [{ word: 'water', by: null }, { word: 'ocean', by: 'b' }] };
  const view = render(<ChainPlay {...ctx} />);
  assert.ok(view.getByText(/previous turn timed out/));
  assert.equal(view.queryByRole('button', { name: /Challenge/ }), null);
});

test('The scoreboard highlights the guesser, allows simultaneous answers and shows completed progress', () => {
  const ctx = bundle('predict');
  ctx.room.round_state = { stage: 'guess' };
  const view = render(<Scoreboard {...ctx} />);
  assert.match(view.getByText('Current turn').parentElement?.textContent ?? '', /Bola/);
  ctx.room.round_state = { stage: 'collect' };
  ctx.answers = [answer('a', 'example', 0)];
  view.rerender(<Scoreboard {...ctx} />);
  assert.ok(view.getByText('Locked in'));
  assert.equal(view.queryByText('Your turn'), null);
  ctx.room.round_phase = 'revealed';
  view.rerender(<Scoreboard {...ctx} />);
  assert.equal(view.getByRole('progressbar').getAttribute('aria-valuenow'), '100');
});

test('Emoji hint toggles and answer stays locked through the subsequent room refresh', async t => {
  const ctx = bundle('quiz', 'emoji-movie');
  ctx.game.config.showHint = true;
  ctx.prompt!.content.hint = 'A clue';
  let release!: () => void;
  const refreshed = new Promise<void>(resolve => { release = resolve; });
  ctx.refresh = () => refreshed;
  const calls: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    calls.push(JSON.parse(String(init.body)));
    return Response.json({ ok: true });
  });
  const view = render(<QuizPlay {...ctx} />);
  assert.equal(view.queryByText('A clue'), null);
  fireEvent.click(view.getByRole('button', { name: /Show hint/ }));
  assert.ok(view.getByText('A clue'));
  const pick = view.getByRole('button', { name: 'Two' }) as HTMLButtonElement;
  await act(async () => { fireEvent.click(pick); });
  assert.equal(pick.disabled, true);
  fireEvent.click(pick);
  assert.deepEqual(calls, [{ answer: 'Two', fromRound: 0 }]);
  await act(async () => release());
  assert.equal(pick.disabled, false);
});

function challengeVote(id: string, value: string, actorId = 'a') {
  return { ...answer(id, value, 0), answer: { value, actorId } };
}

test('Two-minute performer can only start or skip before the clock starts, then only the observer can judge', () => {
  const ctx = bundle('prompt', 'two-minute-challenge');
  ctx.game.config = { timerSeconds: 120, scoreChoice: 'Completed', choices: ['Completed', 'Failed'] };
  const view = render(<PromptPlay {...ctx} />);
  const buttons = () => view.queryAllByRole('button').map(b => b.textContent);
  assert.ok(view.getByText('02:00'));
  assert.deepEqual(buttons(), ['▶ Start', 'Skip challenge']);
  ctx.userId = 'b';
  view.rerender(<PromptPlay {...ctx} />);
  assert.deepEqual(buttons(), []);
  ctx.room.round_state.challengeDeadline = new Date(Date.now() + 120_000).toISOString();
  view.rerender(<PromptPlay {...ctx} />);
  assert.ok(view.getByRole('button', { name: 'Approve' }));
  assert.ok(view.getByRole('button', { name: 'Deny' }));
  ctx.userId = 'a';
  view.rerender(<PromptPlay {...ctx} />);
  assert.deepEqual(buttons(), []);
  ctx.room.round_state.challengeDeadline = new Date(0).toISOString();
  view.rerender(<PromptPlay {...ctx} />);
  assert.ok(view.getByText(/Time’s up/));
  assert.deepEqual(buttons(), []);
  ctx.userId = 'b';
  view.rerender(<PromptPlay {...ctx} />);
  assert.ok(view.getByRole('button', { name: 'Approve' }));
  assert.ok(view.getByRole('button', { name: 'Deny' }));
  ctx.answers = [challengeVote('b', 'Approve')];
  view.rerender(<PromptPlay {...ctx} />);
  assert.deepEqual(buttons(), []);
  ctx.room.round_phase = 'revealed';
  ctx.room.round_state.challengeVerdict = { result: 'Approved', approvals: 1, denials: 0 };
  view.rerender(<PromptPlay {...ctx} />);
  assert.ok(view.getByText('Aisha · +1 point'));
  assert.deepEqual(buttons(), ['Finish game 🏁']);
});

test('Two-minute challenges exclude the performer, departed voters and stale rounds from the decision', () => {
  const ctx = bundle('prompt', 'two-minute-challenge');
  const judge = challengeVote('b', 'Approve');
  const skip = challengeVote('a', 'Skip');
  assert.equal(scoreRound(ctx, [judge]), null);
  assert.equal(scoreRound(ctx, [skip])?.verdict?.result, 'Skipped');
  ctx.room.round_state.challengeDeadline = new Date(0).toISOString();
  assert.equal(scoreRound(ctx, [skip, challengeVote('a', 'Approve'), challengeVote('a', 'Deny'),
    challengeVote('b', 'Approve', 'c'), challengeVote('left', 'Approve')]), null);
  assert.deepEqual(scoreRound(ctx, [judge])?.scores, [4, 2]);
  assert.deepEqual(scoreRound(ctx, [challengeVote('b', 'Deny')])?.scores, [3, 2]);
  ctx.players[0].score = 4;
  assert.deepEqual(scoreRound(ctx, [judge])?.scores, [4, 2]);
  ctx.answers = [judge];
  const pending = sanitizeSnapshot(ctx, 'a');
  assert.equal(pending.room.round_state.challengeReady, true);
  assert.equal(pending.players[0].score, 3);
  assert.deepEqual(pending.answers[0].answer, {});
  ctx.room.round_phase = 'revealed';
  assert.deepEqual(sanitizeSnapshot(ctx, 'a').answers[0].answer, {});
  assert.equal(sanitizeSnapshot(ctx, 'b').answers[0].answer.value, 'Approve');
});

test('Two-minute challenges award only a majority of independent approvals, ties earn nothing', () => {
  const ctx = bundle('prompt', 'two-minute-challenge');
  ctx.players.push({ ...ctx.players[1], profile_id: 'c' });
  ctx.room.round_state.challengeDeadline = new Date().toISOString();
  const yes = challengeVote('b', 'Approve');
  const no = challengeVote('c', 'Deny');
  assert.equal(scoreRound(ctx, [yes, yes]), null);
  assert.equal(scoreRound(ctx, [yes, no])?.verdict?.result, 'Tie');
  assert.deepEqual(scoreRound(ctx, [yes, no])?.scores, [3, 2, 2]);
  ctx.players.push({ ...ctx.players[1], profile_id: 'd' });
  assert.equal(scoreRound(ctx, [yes, no]), null);
  assert.equal(scoreRound(ctx, [no, challengeVote('d', 'Deny')])?.verdict?.result, 'Denied');
  assert.deepEqual(scoreRound(ctx, [yes, challengeVote('d', 'Approve')])?.scores, [4, 2, 2, 2]);
});

test('Number Guess Battle narrows entry to the one remaining possible number', () => {
  const ctx = bundle('guess');
  const state = { min: 1, max: 100, guesses: [{ value: 20, dir: 'higher' }, { value: 22, dir: 'lower' }] };
  ctx.room.round_state = state;
  assert.deepEqual(guessRange(state), { low: 21, high: 21 });
  assert.equal(numberPoints(1), 10);
  assert.equal(numberPoints(12), 1);
  const view = render(<GuessPlay {...ctx} />);
  const input = view.getByLabelText('Your guess');
  assert.equal(input.getAttribute('min'), '21');
  assert.equal(input.getAttribute('max'), '21');
  assert.ok(view.getByText(/Guess 3 is worth 8 points/));
});

test('Code Crackers rejects a repeated code and lets the player undo just one digit', () => {
  const ctx = bundle('code');
  ctx.room.round_state = {
    length: 4, turnCount: 1, maxTurns: 18, guesses: [{ name: 'Bola', guess: '0123', exact: 0, misplaced: 1 }],
  };
  const view = render(<CodePlay {...ctx} />);
  for (const digit of '0123') fireEvent.click(view.getByRole('button', { name: 'Add digit ' + digit }));
  const submit = view.getByRole('button', { name: /Submit guess/ }) as HTMLButtonElement;
  assert.equal(submit.disabled, true);
  fireEvent.click(view.getByText('Undo digit'));
  fireEvent.click(view.getByRole('button', { name: 'Add digit 4' }));
  assert.equal(submit.disabled, false);
  assert.deepEqual([1, 2, 3, 4, 18].map(attempt => codePoints(attempt)), [10, 10, 9, 9, 2]);
});

test('Every online rule has exactly one possible answer to the four starter clues', () => {
  for (const rule of RULES) {
    const round = buildRuleRound(RULES.filter(r => r !== rule).map(r => r.id));
    assert.equal(round.ruleId, rule.id);
    assert.equal(round.state.choices.length, 4);
    const possible = round.state.choices.filter(choice => {
      const candidate = RULES.find(r => r.id === choice.id)!;
      return round.state.evidence.every(clue => ruleAccepts(candidate, clue.value) === clue.accepted);
    });
    assert.deepEqual(possible.map(choice => choice.id), [rule.id]);
  }
});

test('Rule Discoverer keeps eliminated answers visible and unavailable', () => {
  const ctx = bundle('rule');
  const { state } = buildRuleRound([]);
  ctx.room.round_state = { ...state, ruledOut: [state.choices[0].id] };
  const view = render(<RulePlay {...ctx} />);
  assert.ok(view.getByRole('button', { name: /Ruled out/ }).hasAttribute('disabled'));
  assert.ok(view.getByRole('heading', { name: /Accepted/ }));
  assert.ok(view.getByRole('heading', { name: /Rejected/ }));
});

test('Games without a reveal screen display the last move with their final scores', () => {
  const cases = [
    ['guess', { lastWin: { name: 'Bola', secret: 11, points: 1 } }, '11', 'Bola earned 1 point.'],
    ['code', { lastResult: { name: null, code: '0123', points: 0 } }, '0123', 'No one cracked the last code.'],
    ['code', { lastResult: { name: 'Aisha', code: '05312', points: 8 } }, '05312', 'Aisha earned 8 points.'],
    ['rule', { lastResult: { name: 'Bola', ruleName: 'Prime numbers', points: 5 } }, 'Prime numbers', 'Bola earned 5 points.'],
    ['memory', { matched: 8, moves: 19, theme: 'Animals' }, 'Animals', '8 pairs in 19 moves'],
    ['chain', { chain: [{ word: 'water' }], lastChallenge: { word: 'stone', succeeded: true } }, 'water', '“stone” was removed.'],
    ['chain', { chain: [{ word: 'water' }, { word: 'ocean' }], skipped: true }, 'ocean', 'The final turn timed out.'],
  ] as const;
  for (const [type, state, value, detail] of cases) {
    const ctx = bundle(type);
    ctx.room.round_state = state;
    const view = render(<FinalRound {...ctx} />);
    assert.equal(view.container.textContent, '');
    ctx.room.status = 'finished';
    view.rerender(<FinalRound {...ctx} />);
    assert.ok(view.getByText(value));
    assert.ok(view.getByText(detail));
    view.unmount();
  }
});

test('Truth or Dare locks voting until the pick and never lets the performer award a point', () => {
  const ctx=bundle('prompt','truth-or-dare');
  ctx.game.config={pickTruthOrDare:true,choices:['Completed','Skipped'],scoreChoice:'Completed'};
  ctx.prompt!.content={text:'Dare: dance'};
  const yes=challengeVote('b','Approve');
  assert.equal(scoreRound(ctx,[yes]), null);
  ctx.room.round_state.pick={round:0,kind:'dare'};
  const view=render(<PromptPlay {...ctx}/>);
  assert.ok(view.getByRole('button',{name:/Skip card/}));
  assert.equal(view.queryByRole('button',{name:/Approve|Deny|Completed/}),null);
  assert.equal(scoreRound(ctx,[challengeVote('a','Approve'), answer('a','Completed',2)]),null);
  assert.equal(scoreRound(ctx,[challengeVote('b','Skip')]),null);
  assert.deepEqual(scoreRound(ctx,[challengeVote('a','Skip')])?.scores,[3,2]);
  assert.deepEqual(scoreRound(ctx,[yes])?.scores,[5,2]);
  ctx.userId='b';
  view.rerender(<PromptPlay {...ctx}/>);
  assert.ok(view.getByRole('button',{name:'Approve'}));
  assert.ok(view.getByRole('button',{name:'Deny'}));
  assert.equal(view.queryByRole('button',{name:/Skip|Completed/}),null);
  ctx.answers=[yes];
  const hidden=sanitizeSnapshot(ctx,'a');
  assert.deepEqual(hidden.answers[0].answer,{});
  assert.equal(hidden.room.round_state.challengeReady,true);
  ctx.room.round_state.pick={round:0,kind:'truth'};
  assert.deepEqual(scoreRound(ctx,[yes])?.scores,[4,2]);
  ctx.room.round_state.pick={round:1,kind:'truth'};
  assert.equal(scoreRound(ctx,[yes]),null);
});

test('Judging is based on eligible seats and a strict majority at every room size', () => {
  for(const slug of ['truth-or-dare','two-minute-challenge']){
    const ctx=bundle('prompt',slug);
    ctx.room.round_state[slug==='truth-or-dare'?'pick':'challengeDeadline']=slug==='truth-or-dare'?{round:0,kind:'dare'}:new Date(0).toISOString();
    for(let judges=1;judges<=9;judges++){
      ctx.players=[ctx.players[0], ...Array.from({length:judges},(_,i)=>({...ctx.players[1],id:String(i+2),profile_id:'j'+i}))];
      for(let approvals=0;approvals<=judges;approvals++){
        const ballots=ctx.players.slice(1).map((p,i)=>challengeVote(p.profile_id,i<approvals?'Approve':'Deny'));
        const result=scoreRound(ctx,[challengeVote('a','Approve'),challengeVote('left','Approve'),...ballots,...ballots]);
        const accepted=approvals*2>judges;
        assert.equal(result?.verdict?.result,accepted?'Approved':approvals*2===judges?'Tie':'Denied');
        assert.equal(result?.scores[0],3+(accepted?(slug==='truth-or-dare'?2:1):0));
        assert.ok(result?.scores.slice(1).every(x=>x===2));
      }
    }
  }
});

test('A ten-seat scoreboard keeps the viewer and the current performer beside the vote', () => {
  const ctx = bundle('prompt', 'truth-or-dare');
  for (let i = 2; i < 10; i++) ctx.players.push({
    ...ctx.players[1], id: 'seat'+i, profile_id: 'p'+i, display_name: 'Guest '+i, score: i,
  });
  ctx.room.turn_player_id = 'p6';
  const view = render(<Scoreboard {...ctx} />);
  assert.match(view.getByText('Current turn').parentElement?.textContent ?? '', /Guest 6/);
  assert.match(view.getByText('Judge').parentElement?.textContent ?? '', /Aisha/);
  assert.equal(view.queryByText('Guest 9'), null);
  fireEvent.click(view.getByRole('button', { name: 'Show all 10 scores' }));
  assert.equal(view.getAllByText('Judge').length, 9);
  fireEvent.click(view.getByRole('button', { name: 'Show fewer scores' }));
  ctx.room.turn_player_id = ctx.userId;
  view.rerender(<Scoreboard {...ctx} />);
  assert.ok(view.getByText('Guest 9'));
  assert.ok(view.getByText('Your turn'));
});
