import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tallyChain, type ChainState } from '../src/lib/server/chain-vote';
import { codePoints } from '../src/lib/round-rules';

const seats = ['submitted', 'disputed', 'third', 'fourth', 'fifth'].map((profile_id, i) => ({
  profile_id,
  score: i === 0 ? 4 : 0,
}));
function challenge(votes: NonNullable<ChainState['challenge']>['votes']): ChainState {
  return {
    chain: [
      { word: 'garden', by: null, name: null },
      { word: 'paper', by: 'submitted', name: 'Tola' },
    ],
    turnIndex: 1,
    challengedTurn: 1,
    challenge: {
      word: 'paper',
      prev: 'garden',
      submitterId: 'submitted',
      submitterName: 'Tola',
      challengerId: 'disputed',
      challengerName: 'Chi',
      remainingMs: 2300,
      votes,
    },
    deadline: new Date(100_000).toISOString(),
  };
}
test('Only seated bystanders count, and departure never erases a live vote', () => {
  const board = challenge({ submitted: 'strong', disputed: 'strong', third: 'weak', gone: 'strong' });
  const waiting = tallyChain(board, seats.slice(0, 4), 20, 145_000);
  assert.deepEqual(waiting.challenge?.votes, { third: 'weak' });
  assert.equal(waiting.deadline, board.deadline);
  assert.equal(waiting.puzzleScores, undefined);
  const done = tallyChain(waiting, seats.slice(0, 3), 20, 150_000);
  assert.equal(done.challenge, null);
  assert.deepEqual(done.puzzleScores, { submitted: 3, disputed: 1 });
  assert.equal(done.chain.length, 1);
  assert.equal(done.rejectedLinks?.length, 1);
  assert.equal(done.deadline, new Date(152_300).toISOString());
  assert.equal(done.challengedTurn, 1);
});
test('A tied challenge keeps the link without making a score negative', () => {
  const board = challenge({ third: 'strong', fourth: 'weak', fifth: 'weak' });
  const tied = tallyChain({ ...board, finalReview: true }, seats.slice(0, 4), 15);
  assert.equal(tied.chain.length, 2);
  assert.deepEqual(tied.puzzleScores, { submitted: 5, disputed: 0 });
  assert.equal(tied.lastChallenge?.succeeded, false);
  assert.equal(tied.lastChallenge?.lostPoint, false);
  assert.equal(tied.deadline, null);
});
test('A departing disputant or the last judge cancels the vote without scoring', () => {
  for (const kept of [seats.slice(1), seats.filter((_, i) => i !== 1), seats.slice(0, 2)]) {
    const next = tallyChain(challenge({ third: 'weak' }), kept, 20, 0);
    assert.equal(next.challenge, null);
    assert.equal(next.puzzleScores, undefined);
    assert.equal(next.deadline, new Date(kept.includes(seats[1]) ? 2300 : 20000).toISOString());
  }
});
test('Each seat can score the same bonus on the same pass around the table', () => {
  for (let players = 2; players <= 10; players++) {
    for (let turn = 1; turn <= 30; turn++) {
      assert.equal(codePoints(turn, players), Math.max(1, 10 - Math.floor((turn - 1) / players)));
    }
  }
});
