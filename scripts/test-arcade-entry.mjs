// Guest-only checks, including real touch input. No account or database writes.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const origin = process.env.GAMEHUB_URL || 'http://127.0.0.1:3230';
const folder = process.env.GAMEHUB_SHOTS;
const gl = process.env.GAMEHUB_WEBGL === '1';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: gl ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--disable-webgl'],
});
const errors = [];
try {
  const phone = await browser.newPage({
    viewport: {width:390,height:844}, isMobile:true, hasTouch:true,
    serviceWorkers:'block', reducedMotion:'reduce',
  });
  phone.setDefaultTimeout(20000);
  phone.on('pageerror', e => errors.push(e.message));
  const button = name => phone.getByRole('button', {name});
  const link = name => phone.getByRole('link', {name});
  async function capture(name, fullPage = false) {
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1), name+' overflow');
    if (!folder) return;
    await mkdir(folder,{recursive:true});
    await phone.screenshot({path:folder+'/'+name+'.png',fullPage});
  }
  for (const [slug,title] of [['eko-circuit','Eko Circuit'],['lagoon-launch','Lagoon Launch']]) {
    const racing = slug === 'eko-circuit';
    const path = '/games/local/'+slug;
    const target = '/rooms/new?game='+slug;
    await phone.goto(origin+'/games');
    const card = phone.getByRole('article').filter({has:phone.getByRole('heading',{name:title,exact:true})});
    await card.waitFor();
    assert.equal(await card.count(),1);
    const actions = await card.getByRole('link').evaluateAll(els=>els.map(el=>el.getAttribute('href')));
    assert.deepEqual(actions.sort(),[target,path+'?mode=solo',path+'?mode=local'].sort());
    await phone.goto(origin+path);
    await link(/^Single player/).waitFor();
    assert.equal(await link(/^Multiplayer/).getAttribute('href'), target);
    assert.equal(await link('Join with a code').getAttribute('href'), '/rooms/join');
    await capture(slug+'-modes',true);
    await link(/^Multiplayer/).tap();
    await phone.waitForURL(current => current.pathname === '/login');
    assert.equal(new URL(phone.url()).searchParams.get('next'),target);
    await phone.goBack();
    await link(/^Pass & play/).tap();
    await button(racing ? 'Start sprint' : 'Start duel').waitFor();
    await button(/Change (play|game) mode/).tap();
    await link(/^Single player/).tap();
    await button(racing ? 'Start sprint' : 'Start game').waitFor();
    await capture(slug+'-solo',true);
    console.log('PASS',title,'one card, first click, sign-in return path, pass & play, mode switch, solo');
    if (racing) continue;
    await button('Start game').tap();
    await phone.locator('[data-phase=aim]').waitFor();
    await phone.locator(gl ? '[data-renderer="3d"]':'[data-renderer=illustrated]').waitFor();
    assert.equal(await phone.getByRole('slider').count(),0);
    await capture('lagoon-portrait');
    await phone.setViewportSize({width:844,height:390});
    await phone.waitForFunction(() => matchMedia('(orientation:landscape)').matches);
    const input = await phone.context().newCDPSession(phone);
    const touch = (type,x,y) => input.send('Input.dispatchTouchEvent',{
      type, touchPoints: x === undefined ? [] : [{x,y,id:0}],
    });
    async function pull() {
      await touch('touchStart',181,217);
      await touch('touchMove',144,243);
      await phone.locator('[data-pulling=true]').waitFor();
    }
    await phone.waitForTimeout(400);
    await capture('lagoon-sling');
    await pull();
    await touch('touchCancel');
    await phone.locator('[data-pulling=false]').waitFor();
    await button('Exit game').tap();
    await button('Keep playing').tap();
    for (let turn=0;turn<3;turn++) {
      await phone.locator('[data-phase=aim]').waitFor();
      await pull();
      if (!turn) {
        await phone.waitForTimeout(200);
        await capture('lagoon-pulled');
      }
      await touch('touchEnd');
      await button('Skip to result').tap();
      if (turn<2) await button(/Next scene/).tap();
    }
    await phone.getByText(/Personal best/).waitFor();
    const cardRows = phone.getByRole('table',{name:'Match scorecard'}).locator('tbody tr');
    assert.equal(await cardRows.count(),3);
    const scores = (await cardRows.locator('td').allTextContents()).map(Number);
    const total = scores.reduce((a,b)=>a+b);
    assert.equal(await phone.locator('tfoot td').innerText(),String(total));
    assert.equal(await phone.evaluate(() => localStorage.getItem('gamehub:lagoon:v5:3:series:false')), String(total));
    await capture('lagoon-solo-card');
    await button('Play again').tap();
    await button('Exit game').tap();
    await button('Leave game').tap();
    await button('Start game').waitFor();
    console.log('PASS Lagoon touch cancel, 3 releases, scorecard, local high score, replay and exit',scores,total);
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
