// Run against a seeded local GameHub with QA_APP_URL, QA_API_URL and QA_SERVICE_ROLE_KEY.
// Optional CHROME_PATH selects an installed Chrome. Each run creates disposable room members.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createClient } from '@supabase/supabase-js';

function localUrl(key) {
  const url = new URL(process.env[key]);
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname), key + ' must point to localhost');
  return url.origin;
}

const app = localUrl('QA_APP_URL');
const db = createClient(localUrl('QA_API_URL'), process.env.QA_SERVICE_ROLE_KEY, {auth:{persistSession:false}});
const browser = await chromium.launch({channel:'chrome', executablePath:process.env.CHROME_PATH, headless:true});
const ids = [], codes = [], errors = [];

async function signIn(name, width) {
  const email = name + '-' + crypto.randomUUID() + '@example.test';
  const password = crypto.randomUUID() + 'Aa1!';
  const {data,error} = await db.auth.admin.createUser({
    email, password, email_confirm:true, user_metadata:{username:name + '_' + crypto.randomUUID().slice(0,6)},
  });
  assert.ifError(error);
  ids.push(data.user.id);
  const page = await browser.newPage({viewport:{width,height:844}});
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(app + '/login');
  await page.getByLabel('Email', {exact:true}).fill(email);
  await page.getByLabel('Password', {exact:true}).fill(password);
  await page.getByRole('button', {name:'Log in',exact:true}).click();
  await page.waitForURL('**/games');
  return page;
}

async function join(page, code) {
  await page.goto(app + '/rooms/join');
  await page.getByLabel('Room code').fill(code);
  await page.getByRole('button', {name:/Join room/}).click();
  await page.waitForURL('**/room/' + code);
}

const button = (page, name) => page.getByRole('button', {name,exact:true});
async function snapshot(page, code) {
  const res = await page.request.get(app + '/api/rooms/' + code);
  assert.ok(res.ok());
  return (await res.json()).room.round_state.view;
}

try {
  const host = await signIn('Ada',390);
  const guest = await signIn('Tomi',1280);
  const third = await signIn('Visitor',390);
  await host.goto(app + '/games?q=Postcards%20for%20Two');
  await host.getByRole('link', {name:'Create Postcards for Two room'}).click();
  await host.locator('#rounds').selectOption('2');
  await host.getByRole('button',{name:/Create room/}).click();
  await host.waitForURL('**/room/*');
  const code = host.url().split('/').pop();
  codes.push(code);
  const roomApi = app + '/api/rooms/' + code;
  assert.equal((await host.request.post(roomApi + '/start',{data:{}})).status(),409);
  await join(guest,code);
  assert.equal((await third.request.post(roomApi + '/join',{data:{}})).status(),409);
  await button(host,'Start with 2 players').click();
  const offers = new Set();

  for (const [i,lead] of [host,guest].entries()) {
    const partner = lead === host ? guest : host;
    await lead.getByText('Stop ' + (i+1) + ' / 2',{exact:true}).waitFor();
    const view = await snapshot(lead,code);
    for (const option of view.tickets) offers.add(option.id);
    const ticket = view.tickets[0];
    if (i === 0) assert.equal((await third.request.get(roomApi)).status(),403);
    await lead.getByRole('button',{name:new RegExp(ticket.clue)}).click();
    await lead.getByLabel('Your line for the postcard').fill('Opening line ' + i);
    await button(lead,'Send to my partner').click();
    await partner.getByLabel('Your line for the postcard').waitFor();
    await partner.reload();
    await partner.getByText('Opening line ' + i,{exact:true}).waitFor();
    await partner.getByLabel('Your line for the postcard').fill('Second line ' + i);
    await button(partner,'Finish the scene').click();
    const note = 'A shared memory ' + i;
    await lead.getByLabel('Your note for the album (optional)').fill(note);
    await button(lead,'Stamp postcard').click();
    await lead.getByRole('status').filter({hasText:'Your stamp is on'}).waitFor();
    assert.ok(!JSON.stringify(await snapshot(partner,code)).includes(note));
    await button(partner,'Stamp postcard').click();
  }

  for (const page of [host,guest]) {
    await page.getByRole('heading',{name:'Your travel album'}).waitFor();
    await page.reload();
    await page.getByText('2 of 2 postcards stamped together.').waitFor();
    const view = await snapshot(page,code);
    for (const [i,entry] of view.album.entries()) {
      await page.getByText(entry.title,{exact:true}).click();
      await page.getByText('Opening line ' + i,{exact:true}).waitFor();
      await page.getByText('Second line ' + i,{exact:true}).waitFor();
      await page.getByText('A shared memory ' + i,{exact:true}).waitFor();
    }
  }
  assert.equal((await third.request.get(roomApi)).status(),403);
  const room = await db.from('rooms').select('id,winner_ids').eq('code',code).single();
  assert.ifError(room.error);
  assert.deepEqual(room.data.winner_ids,[]);
  const history = await db.from('match_history').select('score').eq('room_id',room.data.id);
  assert.ifError(history.error);
  assert.deepEqual(history.data.map(r => r.score),[2,2]);

  await host.getByRole('button',{name:/Rematch/}).click();
  await host.waitForURL(url => url.pathname.startsWith('/room/') && !url.pathname.endsWith(code));
  const rematch = host.url().split('/').pop();
  codes.push(rematch);
  await join(guest,rematch);
  await button(host,'Start with 2 players').click();
  for (const [i,lead] of [host,guest].entries()) {
    await lead.getByText('Stop ' + (i+1) + ' / 2',{exact:true}).waitFor();
    const view = await snapshot(lead,rematch);
    for (const option of view.tickets) offers.add(option.id);
    await button(lead,'Pass this stop').click();
  }
  await host.getByText('0 of 2 postcards stamped together. You passed 2.').waitFor();
  assert.equal(offers.size,8);
  assert.deepEqual(errors,[]);
  console.log('PASS Postcards for Two: two complete trips, fresh tickets, room privacy, two voices, saved album, cooperative results and rematch.');
} finally {
  await browser.close();
  if (codes.length) assert.ifError((await db.from('rooms').delete().in('code',codes)).error);
  for (const id of ids) assert.ifError((await db.auth.admin.deleteUser(id)).error);
}
