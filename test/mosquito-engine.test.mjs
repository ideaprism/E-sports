import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MOSQUITO_GAME_DURATION_MS,
  createMosquitoFlightPlan,
  decideMosquitoClickResult,
  getNextMosquitoState,
  isCatchAllowed,
} from '../src/mosquito-engine.mjs';

test('mosquito game duration is exactly one minute', () => {
  assert.equal(MOSQUITO_GAME_DURATION_MS, 60_000);
});

test('flight plan randomizes velocity and lands between two and five seconds', () => {
  const plan = createMosquitoFlightPlan({ random: () => 0.5, now: 1_000 });

  assert.equal(plan.state, 'flying');
  assert.ok(plan.velocity.x !== 0);
  assert.ok(plan.velocity.y !== 0);
  assert.ok(plan.speed >= 140);
  assert.ok(plan.speed <= 280);
  assert.ok(plan.nextLandingAt >= 3_000);
  assert.ok(plan.nextLandingAt <= 6_000);
});

test('flight plan accepts admin landing delay bounds', () => {
  const plan = createMosquitoFlightPlan({
    random: () => 0.5,
    now: 10_000,
    landingMinMs: 1_000,
    landingMaxMs: 3_000,
  });

  assert.equal(plan.nextLandingAt, 12_000);
});

test('mosquito can only be caught while landed', () => {
  assert.equal(isCatchAllowed({ state: 'flying' }), false);
  assert.equal(isCatchAllowed({ state: 'landed' }), true);
});

test('mosquito click result treats flying or empty clicks as misses', () => {
  assert.equal(decideMosquitoClickResult({ state: 'landed' }, true), 'hit');
  assert.equal(decideMosquitoClickResult({ state: 'flying' }, true), 'miss');
  assert.equal(decideMosquitoClickResult({ state: 'landed' }, false), 'miss');
});

test('state changes from flying to landed when landing time arrives', () => {
  const flying = createMosquitoFlightPlan({ random: () => 0.25, now: 0 });
  const landed = getNextMosquitoState(flying, flying.nextLandingAt + 1, { random: () => 0.25 });

  assert.equal(landed.state, 'landed');
  assert.ok(landed.liftOffAt > landed.landedAt);
});

test('lift off keeps custom landing bounds for the next flight plan', () => {
  const flying = createMosquitoFlightPlan({
    random: () => 0.5,
    now: 0,
    landingMinMs: 1_000,
    landingMaxMs: 3_000,
  });
  const landed = getNextMosquitoState(flying, flying.nextLandingAt, { random: () => 0.5 });
  const nextFlight = getNextMosquitoState(landed, landed.liftOffAt + 1, {
    random: () => 0.5,
    landingMinMs: 1_000,
    landingMaxMs: 3_000,
  });

  assert.equal(nextFlight.state, 'flying');
  assert.equal(nextFlight.nextLandingAt, landed.liftOffAt + 1 + 2_000);
});
