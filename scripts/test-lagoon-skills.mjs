// Verify the exact flight input survives a handoff without allowing a second tap.
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const url = new URL('/games/local/lagoon-launch?mode=local',process.env.GAMEHUB_URL || 'http://127.0.0.1:3000');
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
const errors=[];
async function capture(page, name, wait=0) {
  const target = process.env.GAMEHUB_SHOTS;
  if(!target) return;
  await mkdir(target,{recursive:true});
  if(wait) await page.waitForTimeout(wait);
  await page.screenshot({path:target+'/'+name+'.png'});
}
const options={ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true };
try {
  const player = await browser.newPage(options);
  const partner = await browser.newPage({ ...options, reducedMotion:'reduce' });
  for(const page of [player,partner]) {
    page.setDefaultTimeout(45000);
    page.on('pageerror', e => errors.push(e.message));
  }
  const button=(page,name)=>page.getByRole('button',{name});
  const abilityButton=page=>button(page,/^Use (Reef dive|Gust|Sun flare)$/);
  await player.goto(url.href);
  await button(player,/The Jetty/).tap();
  await button(player,'Play by link').tap();
  await button(player,'Start duel').tap();
  await player.locator('[data-renderer="3d"]').waitFor();
  await button(player,'Inspect pig towers').tap();
  await player.mouse.move(344,165);
  await player.mouse.down();
  await player.mouse.move(478,160,{steps:4});
  await player.mouse.up();
  await player.locator('[data-inspect="true"]').waitFor();
  await capture(player,'towers',550);
  await button(player,'Return to the slingshot').tap();
  await capture(player,'lagoon',650);
  await player.getByRole('application', { name: /^Slingshot/ }).press('Enter');
  await abilityButton(player).waitFor();
  // A GPU screenshot can take longer than the flight on a software renderer.
  // Tap during the actual window, then capture the effect.
  await player.touchscreen.tap(310,150);
  await player.getByText(/(Gust|Reef dive|Sun flare) activated/).waitFor();
  await capture(player,'flight');
  await button(player,'Skip to result').tap();
  const link=await player.getByLabel('Turn link').inputValue();
  assert.match(new URL(link).hash,/^#v3-c-j-s35045/);
  await partner.goto(link);
  console.log('Power recorded in link. Waiting for the second device to restore the shot.');
  await button(partner, 'Take your shot').waitFor().catch(async error=>{
    console.error(errors, (await partner.locator('body').innerText()).slice(0,380));
    throw error;
  });
  const score=p=>p.getByLabel('Scoreboard').innerText();
  assert.equal(await score(player),await score(partner));
  await button(partner,'Watch shot').tap();
  await button(partner,'Skip replay').waitFor();
  assert.equal(await abilityButton(partner).count(),0);
  await button(partner,'Skip replay').tap();
  await button(partner, 'Take your shot').tap();
  await button(partner,/^Sunbird/).tap();
  await partner.getByRole('application', { name: /^Slingshot/ }).press('Enter');
  await button(partner,'Use Sun flare').tap();
  const second=await partner.getByLabel('Turn link').inputValue();
  assert.ok(second.startsWith(link+'-b'));
  assert.deepEqual(errors,[]);
  console.log('Lagoon Launch passed 3D inspection, live tap, timed link, uneditable replay and reduced-motion flare.');
} finally { await browser.close(); }
