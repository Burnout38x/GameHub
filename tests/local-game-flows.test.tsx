import './dom-environment';
import './css-modules';
import React, { act } from 'react';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { render, fireEvent, cleanup, type RenderResult } from '@testing-library/react';
import Code from '../src/app/games/local/code-crackers/page';
import Partner from '../src/app/games/local/know-your-partner/page';
import MathDuel from '../src/app/games/local/mental-math-duel/page';
import Mystery from '../src/app/games/local/mystery-card/page';
import Reverse from '../src/app/games/local/reverse-definition/page';
import Rule from '../src/app/games/local/rule-discoverer/page';
import Memories from '../src/app/games/local/who-remembers/page';
import Chain from '../src/app/games/local/word-chain/page';
import { MYSTERY_QUESTIONS } from '../src/lib/local-games/mystery-questions';
import { REVERSE_CLUES } from '../src/lib/local-games/reverse-definition-bank';
import { RULES } from '../src/lib/local-games/rule-bank';

// Exercise real React DOM components through DOM events; no browser or live database.
class DomNode {
  constructor(readonly element: Element) {}
  get type() { return this.element.tagName.toLowerCase(); }
  get props(): Record<string, unknown> {
    return {
      ...Object.fromEntries(Array.from(this.element.attributes).map((attribute) => [attribute.name, attribute.value])),
      className: this.element.getAttribute('class') ?? '',
      disabled: 'disabled' in this.element && Boolean((this.element as HTMLButtonElement).disabled),
    };
  }
  get children(): (DomNode | string)[] {
    return Array.from(this.element.childNodes).flatMap<DomNode | string>((node) => node.nodeType === 1 ? [new DomNode(node as Element)] : node.nodeType === 3 ? [node.textContent ?? ''] : []);
  }
  get parent(): DomNode | null { return this.element.parentElement ? new DomNode(this.element.parentElement) : null; }
  findAllByType(type: string) { return Array.from(this.element.querySelectorAll(type)).map((element) => new DomNode(element)); }
  findAll(predicate: (node: DomNode) => boolean) { return this.findAllByType('*').filter(predicate); }
  findByType(type: string) {
    const matches = this.findAllByType(type);
    assert.equal(matches.length, 1, `Expected exactly one ${type}`);
    return matches[0];
  }
}
function text(node: DomNode | string | number): string {
  return typeof node === 'object' ? node.element.textContent ?? '' : String(node);
}
function harness(t: TestContext, Page: React.ComponentType) {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  let nextId = 1;
  const timers = new Map<number, { at: number; callback: () => void; interval: number }>();
  const schedule = (callback: () => void, delay: number = 0, interval = 0) => {
    const id = nextId++;
    timers.set(id, { at: now + delay, callback, interval });
    return id;
  };
  t.mock.method(globalThis, 'setTimeout', (callback: () => void, delay?: number) => schedule(callback, delay));
  t.mock.method(globalThis, 'setInterval', (callback: () => void, delay: number) => schedule(callback, delay, delay));
  t.mock.method(globalThis, 'clearTimeout', (id: number) => { timers.delete(id); });
  t.mock.method(globalThis, 'clearInterval', (id: number) => { timers.delete(id); });
  let seed = 777;
  t.mock.method(Math, 'random', () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646);
  const renderer: RenderResult = render(<Page />);
  t.after(() => { renderer.unmount(); cleanup(); });
  const root = () => new DomNode(renderer.container);
  const buttons = () => root().findAllByType('button');
  const clickNode = (node: DomNode) => {
    assert.ok(!node.props.disabled, `Button disabled: ${text(node)}`);
    fireEvent.click(node.element);
  };
  const click = (label: string) => {
    const button = buttons().find((b) => text(b) === label || text(b).includes(label));
    assert.ok(button, `Missing button: ${label}; screen: ${text(root())}`);
    clickNode(button);
  };
  const change = (id: string, value: string) => {
    const input = root().findAll((node) => ['input', 'select', 'textarea'].includes(String(node.type)) && (node.props.id === id || node.props['aria-label'] === id))[0];
    assert.ok(input, `Missing control ${id}`);
    fireEvent.change(input.element, { target: { value } });
  };
  const tick = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const due = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      const [id, timer] = due;
      now = timer.at;
      if (timer.interval) timer.at += timer.interval; else timers.delete(id);
      act(() => timer.callback());
    }
    now = end;
  };
  const submitForm = () => fireEvent.submit(root().findByType('form').element);
  // A suspended browser may not deliver its next timer until after a tap.
  const suspend = (ms: number) => { now += ms; };
  const wake = () => act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  const screen = () => text(root());
  return { root, buttons, click, clickNode, change, tick, suspend, wake, screen, submitForm, timers, renderer };
}

function replay(h: ReturnType<typeof harness>, title: string) {
  h.click('Play again');
  assert.ok(h.screen().includes(title));
  assert.ok(h.buttons().some((b) => text(b).startsWith('Start')));
}

function confirmExit(t: TestContext) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'confirm');
  Object.assign(globalThis, { confirm: () => true });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'confirm', original);
    else Reflect.deleteProperty(globalThis, 'confirm');
  });
}

test('Code Crackers completes three rounds, rotates starter, scores and replays', (t) => {
  const h = harness(t, Code);
  t.mock.method(Math, 'random', () => 0);
  h.change('dupes', 'yes');
  h.click('Start game');
  for (let round = 0; round < 3; round++) {
    assert.ok(h.screen().includes(`Player ${round % 2 + 1}'s turn`));
    for (let digit = 0; digit < 4; digit++) h.clickNode(h.buttons().find((b) => text(b) === '0')!);
    h.click('Submit guess');
    assert.ok(h.screen().includes('cracked it! +190 points'));
    h.tick(1500);
  }
  assert.ok(h.screen().includes('380 points'));
  replay(h, 'Code Crackers');
});

test('Know Your Partner protects handoffs and reveals every answer after each role', (t) => {
  const h = harness(t, Partner);
  h.change('count', '5');
  h.click('Start game');
  for (let role = 0; role < 2; role++) {
    const saved: string[] = [];
    for (let question = 0; question < 5; question++) {
      const button = h.buttons().find((b) => String(b.props.className).includes('option-btn'))!;
      saved.push(text(button));
      h.clickNode(button);
    }
    assert.ok(h.screen().includes('Private answers saved'));
    for (const answer of saved) assert.ok(!h.screen().includes(answer), 'private answer leaked on handoff');
    h.click("I'm ready");
    for (const answer of saved) h.click(answer);
    assert.ok(h.screen().includes('guessed 5 of 5'));
    assert.equal(h.root().findAllByType('p').filter((p) => text(p).includes(' answered: ')).length, 5);
    h.click(role === 0 ? 'Switch roles' : 'See final result');
  }
  assert.ok(h.screen().includes('Combined accuracy: 100%'));
  replay(h, 'Know Your Partner');
});

function mathAnswer(h: ReturnType<typeof harness>) {
  const exprNode = h.root().findAllByType('div').find((n) => n.children.length === 1 && typeof n.children[0] === 'string' && / = \?$/.test(n.children[0]));
  assert.ok(exprNode);
  const expr = text(exprNode).replace(' = ?', '').replaceAll('×', '*').replaceAll('−', '-');
  assert.match(expr, /^[\d\s()+*\-]+$/);
  return Number(Function(`return (${expr})`)());
}

test('Mental Math prevents stale locks crossing rounds and completes a duel', (t) => {
  const h = harness(t, MathDuel);
  h.change('difficulty', 'easy'); h.change('rounds', '10'); h.click('Start duel');
  let answer = mathAnswer(h);
  const choices = () => h.buttons().filter((b) => String(b.props.className).includes('option-btn'));
  h.clickNode(choices().slice(0, 4).find((b) => Number(text(b)) !== answer)!);
  h.tick(200);
  h.clickNode(choices().slice(4).find((b) => Number(text(b)) === answer)!);
  h.tick(1100);
  answer = mathAnswer(h);
  h.tick(200);
  h.clickNode(choices().slice(0, 4).find((b) => Number(text(b)) !== answer)!);
  h.tick(1500); // Prior round's old unlock would have fired now.
  assert.ok(choices().slice(0, 4).every((b) => b.props.disabled));
  h.tick(1500);
  assert.ok(choices().slice(0, 4).every((b) => !b.props.disabled));
  for (let round = 1; round < 10; round++) {
    answer = mathAnswer(h);
    h.clickNode(choices().find((b) => Number(text(b)) === answer)!);
    h.tick(1100);
  }
  assert.ok(h.screen().includes('Duel complete'));
  replay(h, 'Mental Math Duel');
});

test('Mystery Card race locks wrong players, scores winner, finishes and replays', (t) => {
  const h = harness(t, Mystery);
  h.change('rounds', '5'); h.click('Start game');
  for (let round = 0; round < 5; round++) {
    const q = MYSTERY_QUESTIONS.find((q) => h.screen().includes(q.clue))!;
    assert.ok(q);
    const playerButtons = () => h.buttons().filter((b) => text(b) === 'Player 1');
    const wrong = playerButtons().find((b) => !text(b.parent!.parent!).includes(q.answer))!;
    if (round === 0) {
      h.clickNode(wrong);
      assert.ok(playerButtons().every((b) => b.props.disabled));
    }
    const player = round === 0 ? 'Player 2' : 'Player 1';
    h.clickNode(h.buttons().find((b) => text(b) === player && text(b.parent!.parent!).includes(q.answer))!);
    assert.ok(h.screen().includes('wins the round!'));
    h.tick(1500);
  }
  assert.ok(h.screen().includes('Game complete'));
  replay(h, 'Mystery Card');
});

test('Reverse Definition handles expired buzz, other player win and full 15-question game', (t) => {
  const h = harness(t, Reverse);
  h.change('difficulty', 'expert'); h.change('count', '15'); h.click('Start game');
  for (let round = 0; round < 15; round++) {
    const q = REVERSE_CLUES.find((q) => h.screen().includes(q.clue))!;
    assert.ok(q);
    h.click('🔔 Player 1');
    if (round === 0) {
      h.tick(8000);
      assert.ok(h.buttons().find((b) => text(b) === '🔔 Player 1')!.props.disabled);
      h.click('🔔 Player 2');
      assert.doesNotMatch(h.screen(), /buzz again/);
    }
    h.clickNode(h.buttons().find((b) => text(b).endsWith('. ' + q.answer))!);
    assert.ok(h.screen().includes('Correct!'));
    h.tick(1300);
  }
  assert.ok(h.screen().includes('Definitions decoded'));
  replay(h, 'Reverse Definition');
});

test('Rule Discoverer rotates after testing evidence, scores correct guesses and replays', (t) => {
  const h = harness(t, Rule);
  t.mock.method(Math, 'random', () => 0);
  h.change('type', 'number'); h.click('Start game');
  for (let round = 0; round < 3; round++) {
    const rule = RULES.filter((r) => r.kind === 'number')[round];
    h.change('Example to test against the rule', rule.examples[2]); h.submitForm();
    assert.ok(h.screen().includes('is accepted'));
    h.tick(900);
    h.click('Guess the rule');
    h.clickNode(h.buttons().find((b) => text(b).startsWith(rule.name))!);
    assert.ok(h.screen().includes('+100 points'));
    h.tick(1400);
  }
  assert.ok(h.screen().includes('100 points'));
  replay(h, 'Rule Discoverer');
});

test('Who Remembers keeps private answers hidden and lets players reject fuzzy matches', (t) => {
  const h = harness(t, Memories);
  h.change('count', '5'); h.click('Start game');
  for (let round = 0; round < 5; round++) {
    h.change('Your private answer', round === 0 ? 'cinema' : 'Paris'); h.click('Save private answer');
    assert.ok(h.screen().includes('Answer hidden'));
    assert.ok(!h.screen().includes(round === 0 ? 'cinema' : 'Paris'));
    h.click("I'm ready");
    h.change('Your private answer', round === 0 ? 'cinemma' : 'Paris'); h.click('Save private answer');
    if (round === 0) {
      assert.ok(h.screen().includes('look similar'));
      h.click('Different memories');
    } else h.tick(1500);
    if (round < 4) h.click("I'm ready");
  }
  assert.ok(h.screen().includes('4/5'));
  replay(h, 'Who Remembers It Better?');
});

test('Word Chain resolves a final-word challenge, reverses the award and replays', (t) => {
  const h = harness(t, Chain);
  h.change('turns', '15'); h.click('Start game');
  const words = ['apple','banana','carrot','donkey','eagle','forest','grape','house','island','jungle','kite','lemon','mountain','nest','orange'];
  for (const word of words) {
    h.change('Your connected word', word); h.submitForm(); h.tick(400);
  }
  assert.ok(h.screen().includes('Final word:'));
  h.click('Challenge last word');
  assert.match(h.screen(), /Pass to Player 2/);
  h.click('ready to vote');
  h.click('Weak connection');
  assert.ok(h.screen().includes('Challenge succeeds'));
  h.click('See results');
  assert.ok(h.screen().includes('Chain complete'));
  assert.ok(h.screen().includes('120 points')); // Player 1: 5×22 +10 challenge.
  assert.ok(h.screen().includes('88 points')); // Player 3: final 22-point award removed.
  replay(h, 'Word Association Chain');
});

test('Code Crackers exhausts the guess limit and reports tied scores', (t) => {
  const h = harness(t, Code);
  t.mock.method(Math, 'random', () => 0);
  h.change('dupes', 'yes'); h.change('rounds', '1'); h.change('turns', '12'); h.click('Start game');
  for (let turn = 0; turn < 12; turn++) {
    for (const digit of String(turn + 1).padStart(4, '0')) h.clickNode(h.buttons().find(b => text(b) === digit)!);
    h.click('Submit guess');
  }
  assert.ok(h.screen().includes('No one cracked it. The code was 0000.'));
  h.tick(1800);
  assert.match(h.screen(), /No codes cracked/);
  assert.equal(h.root().findAllByType('div').filter((d) => d.children.length === 1 && d.children[0] === 'Joint winner').length, 2);
});

test('Mystery Card player-by-player mode gives both players equal turns', (t) => {
  const h = harness(t, Mystery);
  h.click('Player by player'); h.change('rounds', '2'); h.click('Start game');
  for (let round = 0; round < 4; round++) {
    if (round) {
      h.tick(30000);
      assert.ok(h.screen().includes('Pass to Player ' + (round % 2 + 1)));
      assert.ok(!MYSTERY_QUESTIONS.some(q => h.screen().includes(q.clue)));
      h.click('Reveal my clue');
      assert.ok(h.screen().includes('15s'));
    }
    assert.ok(h.screen().includes(`Player ${round % 2 + 1}'s turn`));
    const q = MYSTERY_QUESTIONS.find((q) => h.screen().includes(q.clue))!;
    h.clickNode(h.buttons().find((b) => text(b).endsWith('. ' + q.answer))!);
    h.tick(1500);
  }
  assert.ok(h.screen().includes('Game complete'));
  assert.equal(h.root().findAllByType('div').filter((d) => text(d) === '260 points').length, 2);
});

test('Partner instant reveal locks answers until feedback completes', (t) => {
  const h = harness(t, Partner);
  h.change('count', '5'); h.change('reveal', 'instant'); h.click('Start game');
  const answers: string[] = [];
  for (let q = 0; q < 5; q++) {
    const choice = h.buttons().find((b) => String(b.props.className).includes('option-btn'))!;
    answers.push(text(choice)); h.clickNode(choice);
  }
  h.click("I'm ready");
  for (const answer of answers) {
    h.click(answer);
    assert.ok(h.screen().includes('Correct guess!'));
    assert.ok(h.buttons().filter((b) => String(b.props.className).includes('option-btn')).every((b) => b.props.disabled));
    h.tick(1300);
  }
  assert.ok(h.screen().includes('guessed 5 of 5'));
});

test('Reverse Definition advances after every player misses without double scoring', (t) => {
  const h = harness(t, Reverse);
  h.click('Start game');
  const q = REVERSE_CLUES.find((q) => h.screen().includes(q.clue))!;
  for (let player = 1; player <= 3; player++) {
    h.click(`🔔 Player ${player}`);
    h.clickNode(h.buttons().find((b) => String(b.props.className).includes('option-btn') && !text(b).endsWith('. ' + q.answer))!);
  }
  assert.ok(h.screen().includes('No one solved it.'));
  h.tick(1500);
  assert.ok(h.screen().includes('Question 2 of 15'));
  assert.ok(h.buttons().filter((b) => text(b).startsWith('🔔')).every((b) => !b.props.disabled));
});

test('Word Chain rejects repeats, applies timeout penalties and ends cleanly', (t) => {
  const h = harness(t, Chain);
  h.change('turns', '15'); h.change('timer', '8'); h.click('Start game');
  h.change('Your connected word', 'kumquat'); h.submitForm(); h.tick(400);
  h.change('Your connected word', 'kumquat'); h.submitForm();
  assert.ok(h.screen().includes('already been used'));
  for (let turn = 1; turn < 15; turn++) h.tick(9000);
  assert.ok(h.screen().includes('Chain complete'));
  assert.ok(h.screen().includes('0 points'));
});

test('Mental Math advances expired puzzles and does not award timeout points', (t) => {
  const h = harness(t, MathDuel);
  h.change('rounds', '10'); h.change('timer', '10'); h.click('Start duel');
  for (let round = 0; round < 10; round++) {
    h.tick(10000);
    assert.ok(h.screen().includes('Time is up. The answer was'));
    h.tick(1200);
  }
  assert.ok(h.screen().includes('Duel complete'));
  assert.equal(h.root().findAllByType('div').filter((d) => text(d) === '0 points').length, 2);
});

test('Game transition callbacks are removed on unmount', (t) => {
  const h = harness(t, Rule);
  h.change('type', 'word'); h.click('Start game');
  h.change('Example to test against the rule', 'test'); h.submitForm();
  const turnTimers = Array.from(h.timers).filter(([, timer]) => timer.at === 900).map(([id]) => id);
  assert.equal(turnTimers.length, 1, 'the pending turn transition is scheduled');
  act(() => h.renderer.unmount());
  assert.ok(turnTimers.every((id) => !h.timers.has(id)), 'the game transition is cancelled; DOM idle work is unrelated');
});

test('Code Crackers lets players undo one digit and never offers a disallowed repeat', (t) => {
  const h = harness(t, Code);
  const digit = (n: string) => h.buttons().find(button => text(button) === n)!;
  h.change('len', '6'); h.click('Start game');
  for (const n of '012345') h.clickNode(digit(n));
  h.click('Undo');
  assert.equal(digit('5').props.disabled, false);
  assert.equal(digit('4').props.disabled, true);
  assert.equal(digit('Submit guess').props.disabled, true);
  h.clickNode(digit('8'));
  h.click('Submit guess');
  assert.match(h.screen(), /012348/);
});

test('Mystery Card restores independent lengths when switching between race and turns', (t) => {
  const h = harness(t, Mystery);
  h.change('rounds', '5');
  h.click('Player by player'); h.change('rounds', '7');
  h.click('Everyone at once'); assert.match(h.screen(), /5 questions/);
  h.click('Player by player'); assert.match(h.screen(), /14 questions/);
  h.click('Add player'); assert.match(h.screen(), /21 questions/);
  h.click('Start game'); assert.match(h.screen(), /Question 1 of 21/);
});

test('Rule Discoverer keeps the turn for invalid input, and choices stay fixed while reviewing clues', (t) => {
  const h = harness(t, Rule);
  h.change('type', 'number'); h.click('Start game');
  h.change('Example to test against the rule', '1.2'); h.submitForm(); h.tick(900);
  assert.match(h.screen(), /whole number/);
  assert.match(h.screen(), /Player 1's turn/);
  h.click('Guess the rule');
  const choices = () => h.buttons().filter(b => String(b.props.className).includes('option-btn')).map(text);
  const first = choices();
  assert.equal(first.length, 4);
  h.click('Review evidence'); h.click('Guess the rule');
  assert.deepEqual(choices(), first);
});

test('Word Chain finishes a full cycle and pauses the remaining clock during votes', (t) => {
  const h = harness(t, Chain);
  h.click('Add player'); h.change('turns', '15'); h.click('Start game');
  assert.match(h.screen(), /Turn 1 of 16/);
  h.change('Your connected word', 'ice-cream'); h.submitForm(); h.tick(3400);
  assert.match(h.screen(), /ice-cream/);
  h.change('Your connected word', 'water');
  h.click('Challenge last word');
  for (const voter of [3, 4]) {
    assert.ok(h.screen().includes('Pass to Player ' + voter));
    assert.doesNotMatch(h.screen(), /Weak connection|Strong connection/);
    h.click('ready to vote');
    h.click('Strong connection');
  }
  h.tick(20000);
  assert.match(h.screen(), /Pass back to Player 2/);
  assert.doesNotMatch(h.screen(), /water/);
  h.click('Resume my turn');
  assert.equal((h.root().findByType('input').element as HTMLInputElement).value, 'water');
  assert.equal(h.root().findAll(node => node.props.role === 'timer')[0].props['aria-label'], '9 seconds left');
});

test('Word Chain excludes both parties and a stale ballot cannot decide a second vote', (t) => {
  const h = harness(t, Chain);
  h.click('Add player'); h.click('Start game');
  h.change('Your connected word', 'forestland'); h.submitForm(); h.tick(400);
  h.click('Challenge last word');
  assert.match(h.screen(), /Pass to Player 3/);
  h.click('ready to vote');
  const stale = h.buttons().find(b => text(b).includes('Weak connection'))!;
  h.clickNode(stale);
  assert.match(h.screen(), /Pass to Player 4/);
  h.clickNode(stale);
  assert.match(h.screen(), /Pass to Player 4/);
  h.click('ready to vote');
  h.clickNode(stale);
  assert.match(h.screen(), /Player 4, cast your vote/);
  h.click('Strong connection');
  assert.match(h.screen(), /Tie keeps the word/);
  h.click('Resume my turn');
  assert.doesNotMatch(h.screen(), /Challenge last word/);
  assert.equal(text(h.root().findAllByType('strong')[0]), '27');
  assert.match(h.screen(), /Player 2's turn/);
});

test('a delayed word or challenge cannot be accepted after a suspended turn', (t) => {
  const h = harness(t, Chain);
  h.click('Start game'); h.change('Your connected word', 'sunset'); h.submitForm(); h.tick(400);
  h.change('Your connected word', 'light');
  h.suspend(15000);
  h.click('Challenge last word');
  h.submitForm();
  assert.doesNotMatch(h.screen(), /ready to vote/);
  h.wake();
  assert.match(h.screen(), /Time is up/);
  assert.match(h.screen(), /Player 20/);
});

test('word ballots preserve the fractional turn clock and can be abandoned safely', (t) => {
  const h = harness(t, Chain);
  h.click('Start game'); h.change('Your connected word', 'palm'); h.submitForm(); h.tick(400);
  h.tick(2750);
  h.click('Challenge last word'); h.click('ready to vote'); h.tick(30000);
  h.click('Strong connection'); h.click('Resume my turn');
  h.tick(9250);
  assert.match(h.screen(), /Time is up/);
  h.tick(1000);
  h.change('Your connected word', 'coast'); h.submitForm(); h.tick(400);
  h.click('Challenge last word'); h.click('ready to vote');
  confirmExit(t);
  const ballot = h.buttons().find(b => text(b).includes('Weak connection'))!;
  h.click('End game'); h.click('Start game'); h.clickNode(ballot);
  assert.match(h.screen(), /Turn 1 of 27/);
  assert.doesNotMatch(h.screen(), /Challenge succeeds/);
});

test('Mystery Card rejects a stale tap before the first timer tick after suspension', (t) => {
  const h = harness(t, Mystery);
  h.change('timer', '10'); h.click('Start game');
  const q = MYSTERY_QUESTIONS.find(q => h.screen().includes(q.clue))!;
  h.suspend(10500);
  h.clickNode(h.buttons().find(b => text(b) === 'Player 1' && text(b.parent!.parent!).includes(q.answer))!);
  assert.doesNotMatch(h.screen(), /wins the round/);
  h.wake();
  assert.match(h.screen(), /Time is up/);
});

test('Mental Math rejects a correct tap at the exact deadline', (t) => {
  const h = harness(t, MathDuel);
  h.change('difficulty', 'easy'); h.change('timer', '10'); h.click('Start duel');
  const answer = mathAnswer(h);
  h.suspend(10000);
  h.clickNode(h.buttons().find(b => text(b) === String(answer))!);
  h.wake();
  assert.match(h.screen(), /Time is up/);
  assert.doesNotMatch(h.screen(), /wins the round/);
});

test('Reverse Definition rejects an expired answer and gives a fresh timer to the next player', (t) => {
  const h = harness(t, Reverse);
  h.click('Start game'); h.click('🔔 Player 1');
  const q = REVERSE_CLUES.find(q => h.screen().includes(q.clue))!;
  h.suspend(9000);
  h.clickNode(h.buttons().find(b => text(b).endsWith('. ' + q.answer))!);
  h.wake();
  assert.match(h.screen(), /Time is up/);
  h.click('🔔 Player 2');
  h.clickNode(h.buttons().find(b => text(b).endsWith('. ' + q.answer))!);
  assert.match(h.screen(), /Player 2 earns 140 points/);
});

test('Rule Discoverer keeps duplicate evidence out of the log and disables eliminated rules', (t) => {
  const h = harness(t, Rule);
  t.mock.method(Math, 'random', () => 0);
  h.change('type', 'number'); h.click('Start game');
  h.change('Example to test against the rule', '002'); h.submitForm(); h.tick(1000);
  assert.match(h.screen(), /Already accepted/);
  assert.match(h.screen(), /Player 1's turn/);
  h.click('Guess the rule');
  const wrong = h.buttons().find(b => String(b.props.className).includes('option-btn') && !text(b).includes('Even numbers'))!;
  const label = text(wrong.children[0]);
  h.clickNode(wrong); h.tick(1200); h.click('Guess the rule');
  const ruledOut = h.buttons().find(b => text(b).startsWith(label))!;
  assert.match(text(ruledOut), /Ruled out/);
  assert.ok(ruledOut.props.disabled);
});

test('Code Crackers duplicate guesses leave the active player and remaining budget unchanged', (t) => {
  const h = harness(t, Code);
  t.mock.method(Math, 'random', () => 0);
  h.change('dupes', 'yes'); h.click('Start game');
  for (let i = 0; i < 2; i++) {
    for (const digit of '1000') h.clickNode(h.buttons().find(b => text(b) === digit)!);
    h.click('Submit guess');
  }
  assert.match(h.screen(), /already tried/);
  assert.match(h.screen(), /Turn 2 of 18/);
  assert.match(h.screen(), /Player 2's turn/);
});

test('Rule Discoverer rotates openers independently of solvers with four players', (t) => {
  const h = harness(t, Rule);
  t.mock.method(Math, 'random', () => 0);
  h.click('Add player'); h.change('type', 'number');
  assert.match(h.screen(), /4 players · 4 rounds/);
  h.click('Start game');
  for (let i = 0; i < 4; i++) {
    const rule = RULES.filter(r => r.kind === 'number')[i];
    assert.ok(h.screen().includes(`Player ${i + 1}'s turn`));
    h.change('Example to test against the rule', rule.examples[2]); h.submitForm(); h.tick(900);
    h.click('Guess the rule');
    h.clickNode(h.buttons().find(b => text(b).startsWith(rule.name))!);
    h.tick(1400);
  }
  assert.equal(h.root().findAllByType('li').filter(li => text(li).includes('100 points')).length, 4);
});

test('Code Crackers gives every player the same guess limit with five seats', (t) => {
  const h = harness(t, Code);
  for (let i = 0; i < 3; i++) h.click('Add player');
  h.change('turns', '12'); h.change('rounds', '1'); h.change('dupes', 'yes');
  assert.match(h.screen(), /15 guesses per round/);
  t.mock.method(Math, 'random', () => 0);
  h.click('Start game');
  for (let i = 0; i < 15; i++) {
    assert.ok(h.screen().includes(`Player ${i % 5 + 1}'s turn`));
    assert.ok(h.screen().includes('Solve now for ' + (130 - 10 * Math.floor(i / 5)) + ' points'));
    for (const digit of String(i + 1).padStart(4, '0')) h.clickNode(h.buttons().find(b => text(b) === digit)!);
    h.click('Submit guess');
  }
  assert.match(h.screen(), /No one cracked it/);
});

test('Who Remembers includes custom prompts first and asks partners to review ambiguous dates', (t) => {
  const h = harness(t, Memories);
  h.change('count', '5');
  h.change('custom', 'One?\nTwo?\nThree?\nFour?\nFive?\nFive?');
  h.click('Start game');
  const unique = new Set();
  for (let i = 0; i < 5; i++) {
    const prompt = h.screen().match(/One\?|Two\?|Three\?|Four\?|Five\?/);
    assert.ok(prompt);
    unique.add(prompt[0]);
    h.change('Your private answer', '1/12'); h.click('Save private answer'); h.click("I'm ready");
    h.change('Your private answer', '11/2'); h.click('Save private answer');
    assert.match(h.screen(), /Different memories/);
    h.click('Different memories');
    if (i < 4) h.click("I'm ready");
  }
  assert.equal(unique.size, 5);
  assert.match(h.screen(), /0\/5/);
});

test('Know Your Partner flags a short deck before starting, then accepts a smaller count', (t) => {
  const h = harness(t, Partner);
  for (const category of ['Favorites', 'Everyday', 'Relationship', 'Funny', 'Future']) h.click(category);
  assert.match(h.screen(), /Choose more categories/);
  assert.ok(h.buttons().find(b => text(b) === 'Start game')!.props.disabled);
  h.change('count', '5'); h.click('Start game');
  assert.match(h.screen(), /answers privately/);
});

test('Word Chain cannot invite a player to judge their own connection with only two seats', (t) => {
  const h = harness(t, Chain);
  h.clickNode(h.buttons().find(b => b.props['aria-label'] === 'Remove player 3')!);
  assert.match(h.screen(), /Add a third player to enable challenge votes/);
  h.change('turns', '15');
  h.click('Start game');
  for (const suffix of 'abcdefghijklmnop') {
    h.change('Your connected word', 'word' + suffix); h.submitForm(); h.tick(400);
    assert.doesNotMatch(h.screen(), /Challenge last word|Final review/);
  }
  assert.match(h.screen(), /Chain complete/);
  assert.equal(h.root().findAllByType('li').filter(row => text(row).includes('176 points')).length, 2);
});

test('Word Chain collects one private vote per neutral seat in a six-player match', (t) => {
  const h = harness(t, Chain);
  h.change('Player 1 name', 'Player  4');
  for (let i = 0; i < 3; i++) h.click('Add player');
  const labels = h.root().findAllByType('input').map(node => (node.element as HTMLInputElement).value);
  assert.deepEqual(labels, ['Player  4', 'Player 2', 'Player 3', 'Player 5', 'Player 6', 'Player 7']);
  h.click('Start game');
  h.change('Your connected word', 'avocado'); h.submitForm(); h.tick(400);
  h.click('Challenge last word');
  for (const [index, voter] of labels.slice(2).entries()) {
    assert.ok(h.screen().includes('Pass to ' + voter));
    assert.doesNotMatch(h.screen(), /Weak connection|Strong connection/);
    h.click('ready to vote');
    h.click(index === 0 ? 'Strong connection' : 'Weak connection');
  }
  assert.match(h.screen(), /3 weak · 1 strong/);
  h.click('Resume my turn');
  assert.doesNotMatch(h.screen(), /avocado/);
  assert.deepEqual(h.root().findAllByType('strong').map(text), ['0', '10', '0', '0', '0', '0']);
});

test('Mystery Card can end between questions without revealing the next clue on a stale tap', (t) => {
  const h = harness(t, Mystery);
  confirmExit(t);
  h.click('Player by player'); h.click('Start game');
  h.tick(16800);
  assert.match(h.screen(), /Pass to Player 2/);
  const reveal = h.buttons().find(b => text(b) === 'Reveal my clue')!;
  h.click('End game');
  h.clickNode(reveal);
  h.tick(20000);
  assert.match(h.screen(), /Game settings/);
  assert.ok(!MYSTERY_QUESTIONS.some(q => h.screen().includes(q.clue)));
});

test('Who Remembers cancels automatic scoring when a pair leaves during a match reveal', (t) => {
  const h = harness(t, Memories);
  confirmExit(t);
  h.click('Start game');
  const answer = () => { h.change('Your private answer', 'Window seat'); h.click('Save private answer'); };
  answer(); h.click("I'm ready"); answer();
  assert.match(h.screen(), /Automatic match/);
  h.click('End game'); h.click('Start game');
  h.tick(2500);
  assert.match(h.screen(), /Question 1 of 10/);
  assert.doesNotMatch(h.screen(), /Window seat|Automatic match/);
  assert.equal((h.root().findByType('textarea').element as HTMLTextAreaElement).value, '');
});
