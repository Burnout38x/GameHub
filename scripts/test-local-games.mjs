// Browser audit of the shared-device routes. Requires an HTTP loopback Next server.
// GAMEHUB_URL=http://127.0.0.1:3000 GAMEHUB_QA_USERS=/path/to/local-users.json \
// GAMEHUB_SHOTS=/tmp/pass-play node --env-file=.env.local --import tsx scripts/test-local-games.mjs [slug ...]
// Only Brain Bowl uses a signed-in local QA player, as [{cookie}, ...]. All other games run signed out.
// Set GAMEHUB_DESKTOP=1 for a second pass on a 1280 × 800 touch laptop in bright mode.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LOCAL_GAMES } from '../src/lib/local-games/catalog.ts';
import { RULES } from '../src/lib/local-games/rule-bank.ts';
import { MYSTERY_QUESTIONS } from '../src/lib/local-games/mystery-questions.ts';
import { REVERSE_CLUES } from '../src/lib/local-games/reverse-definition-bank.ts';
import { decodeRun, timeLabel } from '../src/lib/racing/engine.ts';

function loopback(url) {
  const parsed = new URL(url);
  assert.equal(parsed.protocol, 'http:');
  assert.equal(parsed.hostname, '127.0.0.1', 'Use a loopback QA fixture only');
  return parsed.origin;
}

const app = loopback(process.env.GAMEHUB_URL ?? 'http://127.0.0.1:3000');
const origins = [app];
if (process.env.NEXT_PUBLIC_SUPABASE_URL) origins.push(loopback(process.env.NEXT_PUBLIC_SUPABASE_URL));
const desktop = process.env.GAMEHUB_DESKTOP === '1';
const shots = desktop && process.env.GAMEHUB_SHOTS ? join(process.env.GAMEHUB_SHOTS, 'desktop') : process.env.GAMEHUB_SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const selected = process.argv.slice(2);
const checks = {
  'word-chain': wordChain,
  'rule-discoverer': ruleDiscoverer,
  'code-crackers': codeCrackers,
  'know-your-partner': knowPartner,
  'who-remembers': memories,
  'which-of-us': duet,
  'what-would-you-do': hotSeat,
  'brain-bowl': brainBowl,
  'mystery-card': mysteryCard,
  'mental-math-duel': mentalMath,
  'reverse-definition': reverse,
  'eko-circuit': eko,
  'lagoon-launch': lagoon,
};
const slugs = selected.length ? selected : LOCAL_GAMES.map(game => game.slug);
for (const slug of slugs) assert.ok(Object.hasOwn(checks, slug), 'Missing check for ' + slug);

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/chromium',
  args: ['--disable-webgl', '--disable-background-timer-throttling'],
});
const results = {};
try {
  for (const slug of slugs) {
    const arcade = ['eko-circuit', 'lagoon-launch'].includes(slug);
    const context = await browser.newContext({
      viewport: desktop ? { width: 1280, height: 800 } : arcade ? { width: 844, height: 390 } : { width: 375, height: 812 },
      serviceWorkers: 'block', isMobile: !desktop, hasTouch: true, reducedMotion: 'reduce',
    });
    await context.route('**/*', route => origins.includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(25000);
    const main = page.locator('main');
    const errors = [], captured = [];
    page.on('pageerror', error => errors.push(error.message));
    const photo = async step => {
      const size = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      assert.equal(size[0], size[1], slug + ' horizontal overflow at ' + step);
      if (!shots) return;
      const filename = slug + '-' + step + '.jpg';
      await page.screenshot({
        fullPage: !arcade || !(await page.locator('dialog[open], [data-renderer]').count()), path: join(shots, filename), quality: 90,
        animations: 'disabled', style: 'nextjs-portal {display:none!important}',
      });
      captured.push(filename);
    };
    const button = name => main.getByRole('button', { name, exact: typeof name === 'string' });
    const click = name => button(name).click();
    const select = (selector, value) => main.locator('#' + selector).selectOption(String(value));
    const text = () => main.innerText();
    const expect = async expression => assert.match(await text(), expression);
    const advance = async ms => {
      // Give React a commit boundary at every tick. All clock events and transitions come from the game.
      for (let left = ms; left > 0; left -= 1000) {
        await page.clock.runFor(Math.min(left, 1000));
        await page.evaluate(() => document.body.offsetWidth);
      }
    };
    const scores = async expected => {
      const list = main.getByRole('list', { name: 'Scores' });
      assert.deepEqual((await list.locator('strong').allTextContents()).map(Number), expected);
    };
    const quit = async (label = 'End game') => {
      for (const action of ['dismiss', 'accept']) {
        page.once('dialog', dialog => dialog[action]());
        await click(label);
        if (action === 'dismiss') await button(label).waitFor();
      }
      await main.locator('#local-title').waitFor();
    };
    const finish = async (start = 'Start game', label = 'End game') => {
      await button('Play again').waitFor();
      await photo('result');
      await click('Play again');
      await click(start);
      await quit(label);
      await advance(3000);
      await button(start).waitFor();
    };
    try {
      console.log('Testing', slug);
      const now = Date.now();
      if (!arcade) await page.clock.install({ time: now });
      await page.goto(app + '/games/local/' + slug, { timeout: 150000, waitUntil: 'load' });
      await main.getByRole('heading', { level: 1 }).first().waitFor();
      await page.waitForTimeout(400);
      if (desktop) {
        await page.getByRole('button', { name: 'Switch to bright theme' }).click();
        await page.locator('html[data-theme="light"]').waitFor();
      }
      if (!arcade) {
        await page.clock.pauseAt(now + 180000);
        if (desktop) await photo('setup');
        else {
          await page.setViewportSize({ width: 320, height: 568 });
          await photo('setup-320');
          await page.setViewportSize({ width: 375, height: 812 });
        }
      } else {
        await photo('mode');
        await main.getByRole('link', { name: /Pass & play/ }).click();
        await page.waitForURL(app + '/games/local/' + slug + '?mode=local');
        await main.locator('form').waitFor();
        await photo('setup');
      }
      const checked = await checks[slug]({ page, main, photo, button, click, select, text, expect, advance, scores, finish, quit });
      assert.deepEqual(errors, []);
      results[slug] = { passed: true, checked, captured };
      console.log('PASS', slug, checked);
    } catch (error) {
      await photo('failure').catch(() => {});
      const screen = await text().catch(() => '');
      console.error('FAIL', slug, String(error.stack).slice(0, 800), errors, screen.slice(0, 620));
      results[slug] = { passed: false, captured, message: error.message };
      process.exitCode = 1;
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  if (shots) await writeFile(join(shots, 'local-games' + (selected.length ? '-' + selected.join('-') : '') + '.json'), JSON.stringify(results, null, 2));
}

async function wordChain({ main, click, button, select, photo, expect, advance, scores, finish }) {
  const name = main.getByLabel('Player 1 name');
  await name.fill('PLAYER   2');
  await click('Start game');
  await expect(/Each player needs a different name/);
  await name.fill('Player 1');
  await click(/Add player/);
  await select('turns', '15');
  await select('timer', '8');
  await click('Start game');
  const input = main.getByLabel('Your connected word');
  const submit = async word => { await input.fill(word); await click('Submit word'); };
  await expect(/Turn 1 of 16/);
  await submit('peach');
  await advance(440);
  await submit('PEACH');
  await expect(/already been used/);
  await submit('two words');
  await expect(/Enter one word/);
  await input.fill('pear');
  await advance(3000);
  await photo('play');
  await click('Challenge last word');
  for (const voter of [3, 4]) {
    await expect(new RegExp('Pass to Player ' + voter));
    assert.equal(await button(/connection/).count(), 0);
    assert.equal(await input.count(), 0);
    if (voter === 3) await photo('handoff');
    await click(/ready to vote/);
    await expect(new RegExp('Player ' + voter + ', cast your vote'));
    if (voter === 4) await photo('vote');
    await click(voter === 3 ? /Weak connection/ : /Strong connection/);
  }
  await expect(/Tie keeps the word/);
  await expect(/Pass back to Player 2/);
  await advance(10000);
  await photo('return');
  await click('Resume my turn');
  assert.equal(await input.inputValue(), 'pear');
  assert.equal(await main.getByRole('timer').innerText(), '5s');
  assert.equal(await button('Challenge last word').count(), 0);
  await scores([23, 0, 0, 0]);
  for (const word of ['pear','plum','peachy','lemon','grape','melon','mango','banana','orange','berry','cherry','apricot','lime','kiwi','pomelo']) {
    await submit(word);
    await advance(400);
  }
  await expect(/Final word/);
  await scores([77, 69, 72, 72]);
  await click('Challenge last word');
  for (const voter of [2, 3]) {
    await expect(new RegExp('Pass to Player ' + voter));
    await click(/ready to vote/);
    await click(/Weak connection/);
  }
  await expect(/Challenge succeeds/);
  await click('See results');
  await expect(/87 points/);
  await expect(/54 points/);
  await finish();
  return '16 turns, duplicate names and words, paused clock and private draft, two neutral voters, tied and successful challenges, final score and exit';
}

async function ruleDiscoverer({ page, main, click, select, photo, advance, expect, scores, finish }) {
  await click(/Add player/);
  await select('type', 'number');
  // Reproducible local rule order. Real guesses, starter evidence and scoring run in the page.
  await page.evaluate(() => { Math.random = () => 0; });
  await click('Start game');
  const rules = RULES.filter(r => r.kind === 'number');
  for (let i = 0; i < 4; i++) {
    await expect(new RegExp('Player ' + (i + 1) + "'s turn"));
    const test = async value => {
      await main.getByLabel('Example to test against the rule').fill(value);
      await click('Test example');
    };
    if (!i) {
      await test('1.25');
      await expect(/whole number/);
      await test('02');
      await expect(/Already accepted/);
      await expect(/Player 1's turn/);
    }
    await test(rules[i].examples[2]);
    await expect(/is accepted/);
    await advance(900);
    if (i === 0) await photo('play');
    await expect(new RegExp('Player ' + ((i + 1) % 4 + 1) + "'s turn"));
    await click(/Guess the rule/);
    if (!i) {
      const buttons = main.locator('button.option-btn');
      const choices = await buttons.allInnerTexts();
      await photo('choices');
      await click('Review evidence');
      await click(/Guess the rule/);
      assert.deepEqual(await buttons.allInnerTexts(), choices);
    }
    await main.locator('button.option-btn').filter({ hasText: rules[i].name }).first().click();
    await expect(/Correct!/);
    await advance(1400);
    if (i === 0) await scores([0,100,0,0]);
  }
  assert.equal(await main.getByText('100 points', { exact: true }).count(), 4);
  await finish();
  return 'Four independent openers and solvers, invalid input, accepted evidence, stable guess choices, four-way tie, replay and exit';
}

async function codeCrackers({ page, click, button, select, photo, advance, expect, scores, finish }) {
  for (let i = 0; i < 3; i++) await click(/Add player/);
  await select('turns', 12);
  await select('dupes', 'yes');
  await expect(/15 guesses per round/);
  await page.evaluate(() => { Math.random = () => 0; });
  await click('Start game');
  const guess = async digits => {
    for (const digit of digits) await click(digit);
    await click('Submit guess');
  };
  await click('1');
  await click('Undo');
  assert.ok(await button('Submit guess').isDisabled());
  await guess('1000');
  await expect(/3 exact/);
  await expect(/0 misplaced/);
  await expect(/Player 2's turn/);
  await photo('play');
  await guess('1000');
  await expect(/That code was already tried/);
  await expect(/Player 2's turn/);
  await click('Clear');
  await guess('0000');
  await expect(/\+130 points/);
  await advance(1500);
  await scores([0,130,0,0,0]);
  await expect(/Player 2's turn/);
  await guess('0000');
  await advance(1500);
  await expect(/Player 3's turn/);
  await guess('0000');
  await advance(1500);
  await expect(/260 points/);
  await expect(/130 points/);
  await finish();
  return 'Five seats, 15-turn limit, digit undo, repeats, exact/misplaced count, three rotated starters, scoring, replay and exit';
}

async function knowPartner({ page, main, click, button, select, photo, text, expect, finish, quit }) {
  await select('count', 5);
  await click('Start game');
  for (let i = 0; i < 2; i++) {
    const choices = main.locator('button.option-btn');
    const picks = [];
    for (let j = 0; j < 5; j++) {
      await expect(new RegExp('Player ' + (i + 1) + ' answers privately'));
      const option = choices.nth(j % 2);
      picks.push(await option.innerText());
      await option.click();
    }
    assert.equal(await choices.count(), 0);
    await expect(/Private answers saved/);
    for (const pick of picks) assert.ok(!(await text()).includes(pick), 'An answer leaked on handoff');
    if (!i) await photo('handoff');
    await click("I'm ready");
    for (const [j, pick] of picks.entries()) {
      if (!i && !j) await photo('play');
      if (j === 0 && i === 1) await choices.nth(1).click();
      else await click(pick);
    }
    await expect(i ? /guessed 4 of 5/ : /guessed 5 of 5/);
    await click(i ? 'See final result' : 'Switch roles');
  }
  await expect(/Combined accuracy: 90%/);
  await finish();
  await select('reveal', 'instant');
  await click('Start game');
  const choices = main.locator('button.option-btn');
  for (let j = 0; j < 5; j++) await choices.first().click();
  await click("I'm ready");
  await choices.first().click();
  await expect(/Correct guess!/);
  assert.ok(await choices.first().isDisabled());
  await quit();
  await page.clock.runFor(2100);
  await button('Start game').waitFor();
  return 'Two private 5-question rounds, 9/10 guesses, instant reveal lock and exit during feedback';
}

async function memories({ main, click, select, photo, text, expect, advance, finish, quit }) {
  await select('count', 5);
  await main.locator('#custom').fill('Place?\nTime?\nTrip?\nGame?\nStreet?\nPlace?');
  await click('Start game');
  const answer = async value => {
    await main.getByLabel('Your private answer').fill(value);
    await click('Save private answer');
  };
  const pairs = [['cinema','cinemma'], ['1/12','11/2'], ['Awa Road','awa road'], ['🎈','🎈'], ['Lagos City','Lagos']];
  for (const [i, [a, b]] of pairs.entries()) {
    if (!i) {
      await click('Save private answer');
      await expect(/Enter an answer/);
      await photo('play');
    }
    await answer(a);
    assert.ok(!(await text()).includes(a), 'Answer leaked to second partner');
    assert.equal(await main.getByRole('textbox').count(), 0);
    if (!i) await photo('handoff');
    await click("I'm ready");
    assert.equal(await main.getByLabel('Your private answer').inputValue(), '');
    await answer(b);
    if (i === 0) {
      await expect(/look similar/);
      await photo('review');
      await click(/Different memories/);
    } else if (i === 1) await click(/Different memories/);
    else if (i === 4) await click(/These mean the same/);
    else {
      await expect(/Automatic match/);
      await advance(1500);
    }
    if (i < 4) await click("I'm ready");
  }
  await expect(/3\/5/);
  await expect(/Match rate: 60%/);
  await finish();
  await click('Start game');
  await answer('Hidden answer');
  await quit();
  assert.ok(!(await text()).includes('Hidden answer'));
  return 'Five private memories, blank input, exact and manual matches, ambiguous dates, 60% result, replay and exit during handoff';
}

async function duet({ main, click, select, photo, button, expect, quit }) {
  await select('duet-count', 6);
  for (const predict of [false,true]) {
    if (predict) await main.getByText('Read my mind', { exact: true }).click();
    await click('Deal the cards');
    for (let card = 0; card < 6; card++) {
      for (let pick = 0; pick < 2; pick++) {
        const seat = (card + pick) % 2;
        await expect(new RegExp('Pass to Player ' + (seat + 1)));
        assert.equal(await main.getByRole('radio').count(), 0);
        if (!predict && !card && pick) await photo('handoff');
        await click('I’m ready');
        const entries = main.locator('fieldset label');
        assert.equal(await entries.count(), predict ? 4 : 2);
        const lock = button(predict ? 'Lock my picks' : 'Lock my pick');
        assert.ok(await lock.isDisabled());
        if (card === 5 && pick === 1) {
          await click('Pass this card');
          break;
        }
        await entries.nth(predict ? seat : card === 4 ? pick : 0).click();
        if (predict) {
          assert.ok(await lock.isDisabled());
          await entries.nth(2 + (seat === 0 ? 1 : card === 0 ? 1 : 0)).click();
        }
        if (!pick && !card) await photo(predict ? 'predict' : 'play');
        await lock.click();
      }
      if (card === 5) await expect(/Card passed/);
      if (predict && !card) await photo('reveal');
      await click(card === 5 ? 'See results' : 'Next card');
    }
    if (predict) {
      await expect(/Player 1 made the most correct predictions/);
      await expect(/5 \/ 5 correct predictions/);
      await expect(/4 \/ 5 correct predictions/);
    } else await expect(/80% in agreement/);
    await expect(/You passed 1/);
    await photo(predict ? 'result' : 'agreement');
    await click('Change game settings');
  }
  await click('Deal the cards');
  await quit();
  return 'Six cards in both modes, alternating private picks, skip after partner locks, 80% agreement, 5–4 prediction result and exit';
}

async function hotSeat({ main, click, button, select, photo, expect, quit }) {
  await select('wwyd-turns', 1);
  await click(/Start the hot seat/);
  for (let round = 0; round < 3; round++) {
    const actor = 'Player ' + (round + 1);
    await click(new RegExp('Hand the phone to ' + actor));
    if (!round) await photo('play');
    // The option letter is decorative, so use its visible label on the tile.
    await main.locator('button').filter({ hasText: /^A/ }).first().click();
    await expect(/has chosen/);
    assert.equal(await main.getByRole('status').count(), 0);
    if (!round) await photo('handoff');
    await click(/Reveal Player/);
    const guesses = main.getByRole('group');
    assert.equal(await guesses.getByRole('button').count(), 2);
    assert.equal(await guesses.getByRole('button', { name: actor }).count(), 0);
    if (round === 0) await click('Player 2');
    else await click('Player 1');
    if (!round) await photo('score');
    await click(/Score it|Score & see/);
  }
  await expect(/Best mind-reader/);
  const podium = await main.getByRole('listitem').allInnerTexts();
  assert.match(podium[0], /Player 1[\s\S]*2 reads/);
  assert.match(podium[1], /Player 2[\s\S]*1 read/);
  assert.match(podium[2], /Player 3[\s\S]*0 reads/);
  await photo('result');
  await click('Play again');
  await button(/Hand the phone/).waitFor();
  await quit();
  return 'Three hot-seat turns, concealed answer, actor excluded from scoring, 2/1/0 podium, rematch and exit';
}

async function brainBowl({ page, main, click, button, select, photo, advance, expect, quit }) {
  assert.ok(process.env.GAMEHUB_QA_USERS, 'A local QA cookie is needed for Brain Bowl');
  const users = JSON.parse(await readFile(process.env.GAMEHUB_QA_USERS, 'utf8'));
  const cookie = (users[1] || users[0]).cookie;
  loopback(cookie.url);
  await select('buzz-count', 6);
  await click(/Start the duel/);
  await main.getByRole('alert').waitFor();
  await expect(/Log in to play/);
  await photo('sign-in');
  await page.context().addCookies([cookie]);
  // Load the signed-in layout in the new session, as returning from login would.
  await page.reload({ waitUntil: 'load' });
  await page.clock.runFor(600);
  await select('buzz-count', 6);
  const deckResponse = page.waitForResponse(r => r.url().includes('/api/bowl/deck'));
  await click(/Start the duel/);
  const response = await deckResponse;
  assert.equal(response.status(), 200);
  const { deck } = await response.json();
  assert.equal(deck.length, 6);
  for (let i = 0; i < 6; i++) {
    const item = deck[i];
    const right = button(item.options[item.answer]);
    await right.waitFor();
    assert.ok(await right.isDisabled());
    if (!i) await photo('play');
    if (i === 0) {
      await page.keyboard.press('a');
      await page.keyboard.press('l');
      await expect(/Player 1 answers/);
      const wrong = button(item.options[(item.answer + 1) % 4]);
      await wrong.click();
      assert.ok(await wrong.isDisabled());
      await expect(/Player 2 can steal/);
      await photo('steal');
      await right.click();
    } else if (i === 1) {
      await click('Player 2 buzzer');
      await advance(8200);
      await expect(/Player 1 can steal/);
      await right.click();
    } else if (i === 2) {
      await advance(15200);
      await expect(/Nobody got it/);
    } else {
      await click('Player 1 buzzer');
      await right.click();
    }
    await click(i === 5 ? /Final scores/ : /Next question/);
  }
  await expect(/Player 1 wins/);
  await expect(/Player 1 300 · 0 Player 2/);
  await photo('result');
  await click('Rematch');
  await button('Player 1 buzzer').waitFor();
  await quit('End duel');
  return 'Logged-out guard, authenticated six-question deck, simultaneous keys, steal, answer timeout, expired buzz, 300–0 finish, rematch and exit';
}

async function mysteryCard({ page, main, button, click, select, text, expect, scores, advance, finish, photo }) {
  await select('rounds', 5);
  await select('timer', 10);
  await click('Start game');
  const findCard = async () => {
    const screen = await text();
    const card = MYSTERY_QUESTIONS.find(q => screen.includes(q.clue));
    assert.ok(card, 'Clue not found in local deck');
    const options = await main.locator('[id^="option-"]').allTextContents();
    const answer = options.findIndex(option => option.endsWith('. ' + card.answer));
    return { card, answer };
  };
  for (let i = 0; i < 5; i++) {
    const { answer } = await findCard();
    assert.ok(answer >= 0);
    const tap = (player, choice) => main.locator('button[aria-describedby="option-' + choice + '"]').filter({ hasText: player });
    if (i === 1) {
      await tap('Player 1', (answer + 1) % 4).click();
      assert.equal(await main.locator('button[aria-describedby]:disabled').count(), 4);
      await scores([110, 0]);
      await photo('lock');
      await tap('Player 2', answer).click();
    } else if (i === 2) {
      // A suspended tab should not have a live buzzer when it returns after the deadline.
      await page.clock.fastForward(13500);
      await main.getByText(/Time is up/).waitFor();
      assert.equal(await main.locator('button[aria-describedby]:enabled').count(), 0);
      await scores([110, 120]);
      await photo('timeout');
      await advance(1800);
      continue;
    } else {
      if (!i) await photo('play');
      await tap('Player 1', answer).click();
    }
    await expect(/wins the round/);
    await advance(1500);
  }
  await expect(/350 points/);
  await expect(/120 points/);
  await photo('race-result');
  await click('Play again');
  await click(/Player by player/);
  await select('rounds', 2);
  await click('Start game');
  for (let i = 0; i < 4; i++) {
    if (i) {
      await page.clock.fastForward(30000);
      await expect(new RegExp('Pass to Player ' + (i % 2 + 1)));
      assert.equal(await main.getByRole('timer').count(), 0);
      assert.equal(await main.locator('button.option-btn').count(), 0);
      if (i === 1) await photo('handoff');
      await click('Reveal my clue');
      assert.equal(await main.getByRole('timer').innerText(), '10s');
    }
    const { card } = await findCard();
    await expect(new RegExp('Player ' + (i % 2 + 1) + "'s turn"));
    if (!i) await photo('turn');
    const choices = main.locator('button.option-btn');
    const answer = (await choices.allInnerTexts()).find(option => option.endsWith('. ' + card.answer));
    await button(answer).click();
    await advance(1500);
  }
  assert.equal(await main.getByText('240 points', { exact: true }).count(), 2);
  await finish();
  return 'Five-question race, lockout and penalty, suspended timer expiry, four equal timed turns after private handoffs, tie and exit';
}

async function mentalMath({ page, click, main, select, text, expect, advance, photo, finish }) {
  await select('difficulty', 'easy');
  await select('timer', 10);
  await select('rounds', 10);
  await click('Start duel');
  for (let i = 0; i < 10; i++) {
    const match = (await text()).match(/(\d+) ([+−×]) (\d+) = \?/);
    assert.ok(match);
    const [,left,operator,right] = match;
    const answer = operator === '+' ? Number(left) + Number(right) : operator === '−' ? Number(left) - Number(right) : Number(left) * Number(right);
    const choices = seat => main.locator('button[aria-describedby="player-' + seat + '"]');
    const values = (await choices(0).allTextContents()).map(Number);
    assert.deepEqual((await choices(1).allTextContents()).map(Number), values);
    const index = values.indexOf(answer);
    assert.ok(index >= 0);
    if (i === 1) {
      await choices(0).nth((index + 1) % 4).click();
      await expect(/Locked for 3 seconds/);
      await photo('lock');
      await advance(2000);
      assert.ok(await choices(0).nth(index).isDisabled());
      assert.ok(await choices(1).nth(index).isEnabled());
    } else if (i === 2) {
      await page.clock.fastForward(12000);
      await main.getByText(/Time is up/).waitFor();
      await advance(1200);
      continue;
    }
    if (!i) await photo('play');
    await choices(i === 1 ? 1 : 0).nth(index).click();
    await expect(/wins the round/);
    assert.equal(await main.locator('button[aria-describedby]:enabled').count(), 0);
    await advance(1100);
  }
  await expect(/1190 points/);
  await expect(/140 points/);
  await finish('Start duel','End duel');
  return 'Ten puzzles, independently computed answers, 3-second lock, timeout, opponent bonus, 1190–140 scoring, replay and exit';
}

async function reverse({ page, main, button, click, select, text, expect, advance, scores, photo, finish }) {
  await select('timer', 5);
  await select('count', 10);
  await click('Start game');
  for (let i = 0; i < 10; i++) {
    const screen = await text();
    const card = REVERSE_CLUES.find(q => screen.includes(q.clue));
    assert.ok(card);
    const buzz = seat => button(new RegExp('🔔 Player ' + seat));
    await buzz(1).click();
    const choose = async correct => {
      const labels = await main.locator('button.option-btn').allInnerTexts();
      await click(labels.find(label => label.endsWith('. ' + card.answer) === correct));
    };
    if (i === 0) await photo('play');
    else if (i === 1 || i === 2) {
      if (i === 1) await choose(false);
      else await page.clock.fastForward(7000);
      await buzz(2).waitFor();
      assert.ok(await buzz(1).isDisabled());
      if (i === 1) await scores([115, 0, 0]);
      await photo(i === 1 ? 'wrong' : 'timeout');
      await buzz(2).click();
    }
    await choose(true);
    await expect(/Correct!/);
    await advance(1300);
  }
  await expect(/980 points/);
  await expect(/250 points/);
  await finish();
  return 'Ten clues, wrong and late buzzes, locked seats, fresh answer windows, two penalties and 980–250–0 scoring, replay and exit';
}

async function lagoon({ page, photo }) {
  // Hold the animation clock between interactions. A slow test machine must
  // not let reduced-motion playback finish while locating Skip replay.
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 20000);
  const button = name => page.getByRole('button', { name });
  const phase = name => page.locator('[data-phase="' + name + '"]').waitFor();
  const board = page.getByLabel('Scoreboard');
  const read = async () => (await board.locator('strong').allTextContents()).map(Number);
  const people = ['Nneka', 'Ayo'];
  const flock = ['Kingfisher', 'Hornbill', 'Sunbird'];
  await page.getByLabel('Player 1').fill(people[0]);
  await page.getByLabel('Player 2').fill(people[0].toLowerCase());
  assert.ok(await button('Start duel').isDisabled());
  await page.getByLabel('Player 2').fill(people[1]);
  await button('Start duel').tap();
  let totals = [0, 0];
  const records = [];
  for (let i = 0; i < 6; i++) {
    await phase('aim');
    const seat = i % 2, round = Math.floor(i / 2);
    assert.equal(await board.locator('[data-active=true] span').innerText(), people[seat]);
    const venue = await board.locator('p b').textContent();
    if (!seat) records.push([venue]); else assert.equal(venue, records[round][0]);
    for (const [index,name] of flock.entries()) {
      assert.equal(await button(new RegExp('^' + name)).isDisabled(), index < round);
    }
    await button(new RegExp('^' + flock[round])).click();
    const sling = page.getByRole('application', { name: /^Slingshot/ });
    if (!seat) await photo('scene-' + (round + 1));
    if (seat) {
      // Give the second player a different arc. Verify each result instead of assuming a winner.
      await sling.press('Shift+ArrowUp');
    }
    await sling.press('Enter');
    await page.clock.runFor(120);
    await button('Skip to result').click();
    const next = i === 5 ? 'result' : 'handoff';
    await phase(next);
    const before = totals;
    totals = await read();
    assert.equal(totals[1 - seat], before[1 - seat]);
    const gain = totals[seat] - before[seat];
    assert.ok(Number.isInteger(gain) && gain >= 0);
    records[round].push(String(gain));
    if (!i || i === 5) {
      await photo(next);
      await button('Watch shot').click();
      await phase('replay');
      assert.equal(await button(/^Use /).count(), 0);
      assert.deepEqual(await read(), before);
      await button('Skip replay').click();
      await phase(next);
      assert.deepEqual(await read(), totals);
    }
    if (i < 5) await button('Pass to ' + people[1 - seat]).click();
  }
  const scorecard = page.getByRole('table', { name: 'Match scorecard' });
  const rows = await scorecard.evaluate(table => Array.from(table.rows, row => Array.from(row.cells, cell => cell.textContent.trim())));
  assert.deepEqual(rows, [['Scene', ...people], ...records, ['Total', ...totals.map(String)]]);
  const result = totals[0] === totals[1] ? 'A draw!' : people[Number(totals[1] > totals[0])] + ' wins!';
  assert.equal(await page.locator('[data-phase=result] h1').textContent(), result);
  await button('Play again').tap();
  await phase('aim');
  assert.deepEqual(await read(), [0, 0]);
  await button('Exit duel').click();
  await button('Keep playing').click();
  await phase('aim');
  await button('Exit duel').click();
  await button('Leave duel').click();
  await button('Start duel').waitFor();
  return 'Three shared scenes, six launches, flock depletion, read-only replays, verified scorecard ' + totals.join('–') + ', rematch and exit';
}

async function eko({ page, photo }) {
  // Fewer rendered frames while keeping the same fixed-step physics, inputs and replay encoding.
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 20000);
  const button = name => page.getByRole('button', { name });
  const link = page.getByLabel('Race link');
  const progress = page.locator('dialog progress');
  const advance = async steps => {
    for (let i = 0; i < steps; i++) await page.clock.fastForward(500);
  };
  const results = [];
  for (let seat = 0; seat < 2; seat++) {
    await button(seat ? 'Pass to the next driver' : 'Start sprint').tap();
    await page.locator('dialog[data-renderer=canvas]').waitFor();
    if (seat) await page.getByText('Last run', { exact: true }).waitFor();
    await advance(8);
    if (!seat) {
      await page.keyboard.down('Space');
      await advance(2);
      await page.keyboard.up('Space');
      await button('Pause race').click();
      await button('Resume race').waitFor();
      const before = await progress.getAttribute('value');
      await advance(8);
      assert.equal(await progress.getAttribute('value'), before);
      await photo('paused');
      await button('Resume race').click();
    } else {
      await page.keyboard.down('ArrowDown');
      await advance(7);
      await page.keyboard.up('ArrowDown');
    }
    await advance(10);
    await photo(seat ? 'ghost' : 'first');
    for (let i = 0; i < 40 && !(await link.count()); i++) await advance(10);
    await link.waitFor();
    const replay = decodeRun(new URL(await link.inputValue()).hash);
    assert.ok(replay);
    const time = await page.locator('main b').first().textContent();
    assert.equal(time, timeLabel(replay.ms));
    results.push(replay.ms);
    await photo(seat ? 'result' : 'handoff');
  }
  const gap = results[1] - results[0];
  assert.ok(gap > 0, 'The driver holding the brake should finish behind');
  await page.getByText('Just behind', { exact: true }).waitFor();
  await page.getByText((gap / 1000).toFixed(3) + ' seconds behind', { exact: false }).waitFor();
  await button('Race again').tap();
  await page.locator('dialog[open]').waitFor();
  await button('Leave race').tap();
  await button('Start sprint').waitFor();
  return 'Two 4.8 km sprints, boost, pause, braking against the first replay, verified ' + (gap / 1000).toFixed(3) + 's gap, rematch and exit';
}
