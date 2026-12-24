import './dom-environment';
import React from 'react';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanup, render } from '@testing-library/react';
import AccountAlert from '../src/components/AccountAlert';
import { ACCOUNT_UNAVAILABLE, RECOVERY_UNAVAILABLE, accountError, accountUnavailable, recoveryRequestError } from '../src/lib/account-errors';
import { listingScope, RETIRED_AFTER_DARK } from '../src/lib/game-visibility';

test('network and server failures offer ways to play while preserving credential and rate-limit messages', t => {
  for (const error of [
    { name: 'AuthRetryableFetchError', message: 'Unavailable' },
    { message: 'Failed to fetch' }, { message: 'NetworkError when attempting to fetch resource.' },
    { message: 'Load failed' }, { status: 0, message: '' }, { status: 503, message: 'Backend error' },
  ]) assert.equal(accountError(error), ACCOUNT_UNAVAILABLE);
  assert.equal(accountUnavailable(null), false);
  for (const error of [
    { message: 'Invalid login credentials', status: 400 },
    { message: 'Email rate limit exceeded', status: 429 },
    { message: 'Auth session missing!', status: 400 },
  ]) assert.equal(accountError(error), error.message);

  const view = render(<AccountAlert message={ACCOUNT_UNAVAILABLE} />);
  t.after(cleanup);
  assert.ok(view.getByRole('alert').textContent?.includes('account service'));
  assert.equal(view.getByRole('link', { name: 'solo games' }).getAttribute('href'), '/games#solo');
  assert.equal(view.getByRole('link', { name: 'pass & play' }).getAttribute('href'), '/games#local');
  view.rerender(<AccountAlert message="Invalid login credentials" />);
  assert.equal(view.getByRole('alert').textContent, 'Invalid login credentials');
  assert.equal(view.queryByRole('link'), null);
  view.rerender(<AccountAlert message="" />);
  assert.equal(view.queryByRole('alert'), null);
});

test('listing controls describe only the launch modes supplied by the remote catalogue', () => {
  assert.equal(listingScope({ type: 'bowl', slug: 'brain-bowl' }), 'online');
  assert.equal(listingScope({ type: 'whot', slug: 'whot' }), 'online and solo');
  assert.equal(listingScope({ type: 'battle', slug: 'fortress-feud' }), 'online and solo');
  assert.equal(listingScope({ type: 'solo', slug: 'pocket-paradise' }), 'solo');
});

test('a retired lobby offers Truth or Dare without a start or invite action', async t => {
  await import('./css-modules');
  const { AppRouterContext } = await import('next/dist/shared/lib/app-router-context.shared-runtime.js');
  const { default: Lobby } = await import('../src/components/room/Lobby');
  const props = {
    room: { status: 'lobby', host_id: 'host' }, game: { slug: RETIRED_AFTER_DARK },
    code: 'SAMPLE', inRoom: true, userId: 'host', players: [],
  } as unknown as React.ComponentProps<typeof Lobby>;
  const view = render(<AppRouterContext.Provider value={{} as React.ContextType<typeof AppRouterContext>}>
    <Lobby {...props} />
  </AppRouterContext.Provider>);
  t.after(cleanup);
  assert.equal(view.getByRole('link', { name: 'Set up Truth or Dare' }).getAttribute('href'), '/rooms/new?game=truth-or-dare');
  assert.equal(view.queryByRole('button', { name: /start|invite|join/i }), null);
  assert.ok(view.getByRole('button', { name: /close room/i }));
});


test('recovery separates mail failure from network outages and rate limits', () => {
  for (const message of ['Error sending recovery email', 'unexpected_failure', '535 SMTP authentication failed']) {
    assert.equal(recoveryRequestError({ message, status: 500 }), RECOVERY_UNAVAILABLE);
  }
  assert.equal(recoveryRequestError({ message: 'Email address not authorized' }), RECOVERY_UNAVAILABLE);
  assert.equal(recoveryRequestError({ message: 'Failed to fetch', status: 0 }), ACCOUNT_UNAVAILABLE);
  assert.match(recoveryRequestError({ message: 'Too many requests', status: 429 }), /wait/i);
  assert.match(recoveryRequestError({ message: 'Unavailable', code: 'over_email_send_rate_limit' }), /wait/i);
  assert.match(recoveryRequestError({ message: 'Invalid email' }), /check the email/i);
});
