// GAMEHUB_URL=http://127.0.0.1:3000 node scripts/test-recovery.mjs
// Real browser + Supabase SDK, synthetic accounts only. No email or account API
// request is allowed to reach a server, including the local Supabase instance.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chromium, request } from 'playwright-core';

const app = new URL(process.env.GAMEHUB_URL || 'http://127.0.0.1:3000');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(app.hostname) && app.protocol === 'http:',
  'Recovery tests require a local HTTP server.');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
const guest = await request.newContext();
const mail = [];
let legacyCookieName;
const exchanges = [];
const updates = [];
const errors = [];
const sessions = new Map();
const password = 'Mock-only-passphrase-87!';
const send = page => page.getByRole('button', { name: 'Send reset link' });
const save = page => page.getByRole('button', { name: 'Save new password' });
const fields = page => page.locator('main input[type="password"]');

async function auth(route, url) {
  const req = route.request();
  const headers = {
    'access-control-allow-origin': app.origin,
    'access-control-allow-methods': 'POST, GET, PUT, OPTIONS',
    'access-control-allow-headers': req.headers()['access-control-request-headers'] || '*',
  };
  const reply = (status, json) => route.fulfill({ status, json, headers });
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
  const path = req.method() + ' ' + url.pathname;
  if (path === 'POST /auth/v1/recover') {
    const { email, code_challenge, code_challenge_method } = req.postDataJSON();
    assert.match(email, /@example\.invalid$/);
    assert.equal(code_challenge_method, null);
    assert.equal(code_challenge, null);
    legacyCookieName = 'sb-' + url.hostname.split('.')[0] + '-auth-token-code-verifier';
    const callback = new URL(url.searchParams.get('redirect_to'));
    assert.equal(callback.origin, app.origin);
    assert.equal(callback.pathname, '/reset-password');
    const code = 'mock-' + mail.length;
    const session = emailSession(code,email);
    callback.hash = session;
    mail.push({ code, email, callback: callback.href });
    if (mail.length === 1) return reply(500, { message: 'Error sending recovery email' });
    return reply(200, {});
  }
  if (path === 'POST /auth/v1/token') {
    assert.equal(url.searchParams.get('grant_type'), 'pkce');
    const { auth_code, code_verifier } = req.postDataJSON();
    exchanges.push(auth_code);
    const message = mail.find(entry => entry.code === auth_code);
    assert.ok(message, 'Unexpected reset code');
    assert.equal(createHash('sha256').update(code_verifier).digest('base64url'), message.challenge);
    if (message.expired) return reply(400, { error_code: 'flow_state_expired', message: 'Flow state expired' });
    const user = { id: auth_code, email: message.email, role: 'authenticated', app_metadata: {}, user_metadata: {} };
    const token = 'test-session-' + auth_code;
    sessions.set('Bearer ' + token, user);
    return reply(200, { access_token: token, refresh_token: 'mock-refresh', token_type: 'bearer', expires_in: 3600, user });
  }
  if (path === 'POST /auth/v1/logout') {
    assert.equal(url.searchParams.get('scope'), 'local');
    sessions.delete(req.headers().authorization);
    return route.fulfill({ status: 204, headers });
  }
  if (path === 'GET /auth/v1/user' && !sessions.has(req.headers().authorization)) {
    return reply(401,{ message: 'Invalid session', error_code: 'session_not_found' });
  }
  const user = sessions.get(req.headers().authorization);
  if (path === 'PUT /auth/v1/user') {
    updates.push(user?.id);
    assert.equal(req.postDataJSON().password, password);
  }
  if (user && (path === 'PUT /auth/v1/user' || path === 'GET /auth/v1/user')) return reply(200, user);
  throw new Error('Unexpected auth call: ' + path);
}

// Only the fake Auth server accepts these synthetic bearer tokens.
function emailSession(id,email,method='otp',seconds=3600) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const payload = { sub:id, exp:Math.floor(Date.now()/1000)+seconds, amr:[{method}] };
  const token = [encode({alg:'HS256',typ:'JWT'}),encode(payload),'bW9jaw'].join('.');
  sessions.set('Bearer ' + token,{id,email,role:'authenticated',app_metadata:{},user_metadata:{}});
  return new URLSearchParams({type:'recovery',access_token:token,refresh_token:'mock-refresh',token_type:'bearer',expires_in:'3600'}).toString();
}

async function legacyLink(page,email) {
  const code = 'legacy-' + mail.length;
  const verifier = 'example-legacy-verifier'.padEnd(64, 'x');
  const value = 'base64-' + Buffer.from(JSON.stringify(verifier+'/recovery')).toString('base64url');
  await page.context().addCookies([{name:legacyCookieName,value,url:app.origin}]);
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const message = { code, email, callback:app.origin + '/reset-password?code=' + code,challenge };
  mail.push(message);
  return message;
}

async function profile() {
  const context = await browser.newContext({
    baseURL: app.origin, viewport: { width: 375, height: 812 }, serviceWorkers: 'block',
  });
  context.setDefaultTimeout(10000);
  context.on('weberror', e => errors.push(e.error().message));
  await context.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    try {
      if (url.pathname.startsWith('/auth/v1/')) return await auth(route, url);
      if (url.origin !== app.origin || req.method() !== 'GET') return route.abort();
      // Fetch pages and assets as a guest. Keep the mock session in the browser,
      // even on a reload where Next's proxy would normally verify its cookie.
      const document = req.isNavigationRequest() && ['/forgot-password', '/reset-password'].includes(url.pathname);
      if (!document && !url.pathname.startsWith('/_next/static/') && !url.pathname.startsWith('/brand/')) return route.abort();
      const response = await guest.get(url.href, { maxRedirects: 0 });
      assert.equal(response.status(), 200, url.pathname);
      return await route.fulfill({ response });
    } catch (error) {
      errors.push(error.message);
      await route.abort();
    }
  });
  return context.newPage();
}

async function requestLink(page, email) {
  await page.goto('/forgot-password');
  await page.getByLabel('Email', { exact: true }).fill(email);
  const firstAttempt = mail.length === 0;
  await send(page).click();
  if (firstAttempt) {
    const alert = page.locator('main').getByRole('alert');
    assert.match(await alert.innerText(), /send the reset email/i);
    assert.doesNotMatch(await alert.innerText(), /account service|connection|solo games|pass & play/i);
    assert.equal(await alert.locator('a').count(), 0);
    assert.ok(await send(page).isEnabled());
    assert.ok(await page.locator('main a[href="/login"]').isVisible());
    assert.equal(await page.getByLabel('Email', { exact: true }).inputValue(), email);
    await send(page).click();
  }
  const status = page.locator('main').getByRole('status');
  assert.match(await status.innerText(), /if an account/i);
  assert.match(await status.innerText(), /another phone or browser/i);
  assert.ok(await page.getByRole('button', { name: 'Request another link' }).isEnabled());
  assert.equal(mail.at(-1).email, email);
  return mail.at(-1);
}

async function blocked(page, url) {
  await page.goto(url);
  await page.getByRole('heading', { name: 'Reset link unavailable' }).waitFor();
  await page.locator('main a[href="/forgot-password"]').waitFor();
  assert.match(await page.locator('main [role=alert]').innerText(), /expired|invalid|missing|same browser/i);
  assert.equal(page.url(), app.origin + '/reset-password');
  assert.equal(await fields(page).count(), 0);
  assert.equal(await save(page).count(), 0);
}

async function openLink(page, message) {
  await page.goto(message.callback);
  await save(page).waitFor();
  assert.equal(exchanges.filter(code => code === message.code).length, message.challenge ? 1 : 0);
  assert.equal(await fields(page).count(), 2);
  assert.equal(page.url(), app.origin + '/reset-password');
  assert.ok((await page.locator('main').innerText()).includes(message.email));
  await page.getByLabel('New password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password', { exact: true }).fill(password);
}

try {
  const original = await profile();
  const isolated = await profile();
  const fresh = await requestLink(original, 'player@example.invalid');
  assert.equal(mail.length, 2);
  const first = await legacyLink(original, 'player@example.invalid');
  await blocked(isolated, first.callback);
  assert.deepEqual(exchanges, [], 'A browser without the verifier tried to consume the link');
  await openLink(original, first);
  const cookies = (await original.context().cookies(app.origin)).filter(c => /-auth-token(?:\.\d+)?$/.test(c.name));
  assert.ok(cookies.length, 'Expected a signed-in browser session');

  const tab = await original.context().newPage();
  await blocked(tab, '/reset-password');
  // Simulate opening a link from mail, not a same-page fragment change.
  await tab.goto('about:blank');
  await blocked(tab, '/reset-password#error=access_denied&error_code=otp_expired');
  await blocked(tab, first.callback);
  assert.deepEqual(exchanges, [first.code], 'A used link was exchanged twice');
  const expired = await legacyLink(tab, first.email);
  expired.expired = true;
  await blocked(tab, expired.callback);
  assert.deepEqual(exchanges, [first.code, expired.code]);
  assert.deepEqual(updates, []);
  await tab.close();

  const second = await legacyLink(isolated, 'teammate@example.invalid');
  await openLink(isolated, second);
  // Simulate a change of account in another tab after the form was opened.
  await isolated.context().addCookies(cookies);
  await save(isolated).click();
  await isolated.getByRole('heading', { name: 'Session changed' }).waitFor();
  await isolated.locator('main a[href="/forgot-password"]').waitFor();
  assert.equal(await fields(isolated).count(), 0);
  assert.deepEqual(updates, [], 'A switched session must never receive a password update');

  const confirm = original.getByLabel('Confirm password', { exact: true });
  await confirm.fill(password + 'typo');
  await save(original).click();
  assert.match(await original.locator('main [role=alert]').innerText(), /don.t match/i);
  assert.deepEqual(updates, []);
  await confirm.fill(password);
  await save(original).click();
  await original.getByRole('heading', { name: 'Password changed' }).waitFor();
  assert.equal(await fields(original).count(), 0);
  assert.deepEqual(updates, [first.code]);
  assert.deepEqual(exchanges, [first.code, expired.code, second.code]);
  const phone = await profile();
  // Already signed into a different account on the phone.
  await phone.context().addCookies(cookies);
  const authCookies = async () => (await phone.context().cookies(app.origin))
    .filter(c => /-auth-token(?:\.\d+)?$/.test(c.name)).map(c => c.value);
  const before = await authCookies();
  const rejectFragment = async hash => {
    await phone.goto('about:blank');
    await blocked(phone,'/reset-password#' + hash);
  };
  const fragment = new URL(fresh.callback).hash.slice(1);
  await rejectFragment(fragment.replace('type=recovery','type=signup'));
  await rejectFragment(fragment+'&type=recovery');
  await rejectFragment(fragment+'&error_code=otp_expired');
  await rejectFragment(emailSession('password-login',fresh.email,'password'));
  await rejectFragment(emailSession('expired',fresh.email,'otp',-60));
  await rejectFragment(emailSession('unknown',fresh.email).replace('bW9jaw&','bW9jaA&'));
  await phone.goto('about:blank');
  await openLink(phone,fresh);
  assert.deepEqual(await authCookies(),before);
  assert.equal(await phone.evaluate(() => localStorage.getItem('gamehub-recovery')),null);
  await Promise.all([phone.waitForResponse(r => r.url().includes('/logout')), save(phone).click()]);
  await phone.getByRole('heading', {name:'Password changed'}).waitFor();
  assert.deepEqual(updates,[first.code,fresh.code]);
  assert.deepEqual(await authCookies(),before);
  await rejectFragment(fragment);
  assert.deepEqual(errors, []);
  console.log('PASS cross-device recovery, isolated sessions, replay, invalid links, legacy PKCE, email failure, retry and verified password saves.');
} finally {
  await browser.close();
  await guest.dispose();
}
