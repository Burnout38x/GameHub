import { captain, claim, moves, territory, type Islands } from './types';

function options(board: Islands, turn: number) {
  const seat = captain(turn);
  const { normal, jump } = moves(board, seat);
  return normal
    .concat(jump)
    .map((cell) => {
      const next = { ...board, owners: board.owners.slice(), ferries: board.ferries.slice(), last: cell };
      next.owners[cell] = seat;
      if (jump.includes(cell)) next.ferries[seat] = false;
      return { cell, next, value: territory(next, seat) };
    })
    .sort((a, b) => b.value - a.value);
}

// Snake order includes double moves. Always evaluate from the computer's seat,
// even when it plays twice in a row. Keep the search small for mobile devices.
function search(board: Islands, turn: number, total: number, depth: number, alpha: number, beta: number): number {
  if (turn === total || !depth)
    return (
      territory(board, 1) -
      territory(board, 0) +
      (turn === total ? 0 : 0.6 * (Number(board.ferries[1]) - Number(board.ferries[0])))
    );
  const maximize = captain(turn) === 1;
  let best = maximize ? -Infinity : Infinity;
  for (const { next } of options(board, turn)) {
    const value = search(next, turn + 1, total, depth - 1, alpha, beta);
    if (maximize) {
      best = Math.max(best, value);
      alpha = Math.max(alpha, best);
    } else {
      best = Math.min(best, value);
      beta = Math.min(beta, best);
    }
    if (beta <= alpha) break;
  }
  return best;
}

export function computerMove(board: Islands, turn: number, total: number, hard: boolean, random = Math.random) {
  const choices = options(board, turn);
  if (!hard) return choices[Math.floor(random() * Math.min(4, choices.length))].cell;
  let best = -Infinity,
    cell = choices[0].cell;
  for (const choice of choices) {
    const score = search(choice.next, turn + 1, total, 2, best, Infinity);
    if (score > best) {
      best = score;
      cell = choice.cell;
    }
  }
  return cell;
}

export function takeIsland(board: Islands, turn: number, cell: number) {
  const next = { ...board, owners: board.owners.slice(), ferries: board.ferries.slice() };
  return claim(next, captain(turn), cell) ? next : board;
}
