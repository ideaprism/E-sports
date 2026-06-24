export const MOSQUITO_GAME_DURATION_MS = 60_000;
export const MOSQUITO_MIN_LANDING_DELAY_MS = 2_000;
export const MOSQUITO_MAX_LANDING_DELAY_MS = 5_000;
export const MOSQUITO_MIN_SPEED = 140;
export const MOSQUITO_MAX_SPEED = 280;
export const MOSQUITO_MIN_LANDED_MS = 900;
export const MOSQUITO_MAX_LANDED_MS = 1_700;

export function createMosquitoFlightPlan({
  random = Math.random,
  now = Date.now(),
  bounds = { width: 100, height: 100 },
  position,
  landingMinMs = MOSQUITO_MIN_LANDING_DELAY_MS,
  landingMaxMs = MOSQUITO_MAX_LANDING_DELAY_MS,
} = {}) {
  const angle = random() * Math.PI * 2;
  const speed = MOSQUITO_MIN_SPEED + (random() * (MOSQUITO_MAX_SPEED - MOSQUITO_MIN_SPEED));
  const landingMin = Math.max(0, Number(landingMinMs) || MOSQUITO_MIN_LANDING_DELAY_MS);
  const landingMax = Math.max(landingMin, Number(landingMaxMs) || MOSQUITO_MAX_LANDING_DELAY_MS);
  const nextLandingAt = now + landingMin + Math.round(random() * (landingMax - landingMin));

  return {
    state: 'flying',
    position: position ?? {
      x: 12 + (random() * Math.max(1, bounds.width - 24)),
      y: 16 + (random() * Math.max(1, bounds.height - 32)),
    },
    velocity: {
      x: Math.cos(angle) * speed,
      y: Math.sin(angle) * speed,
    },
    speed,
    nextLandingAt,
    landedAt: null,
    liftOffAt: null,
  };
}

export function getNextMosquitoState(plan, now = Date.now(), {
  random = Math.random,
  bounds = { width: 100, height: 100 },
  landingMinMs = MOSQUITO_MIN_LANDING_DELAY_MS,
  landingMaxMs = MOSQUITO_MAX_LANDING_DELAY_MS,
} = {}) {
  if (plan.state === 'flying' && now >= plan.nextLandingAt) {
    return {
      ...plan,
      state: 'landed',
      velocity: { x: 0, y: 0 },
      landedAt: now,
      liftOffAt: now + MOSQUITO_MIN_LANDED_MS + Math.round(random() * (MOSQUITO_MAX_LANDED_MS - MOSQUITO_MIN_LANDED_MS)),
    };
  }

  if (plan.state === 'landed' && now >= plan.liftOffAt) {
    return createMosquitoFlightPlan({ random, now, bounds, position: plan.position, landingMinMs, landingMaxMs });
  }

  return plan;
}

export function moveFlyingMosquito(plan, elapsedMs, bounds) {
  if (plan.state !== 'flying') {
    return plan;
  }

  const elapsedSeconds = elapsedMs / 1000;
  const next = {
    x: plan.position.x + (plan.velocity.x * elapsedSeconds),
    y: plan.position.y + (plan.velocity.y * elapsedSeconds),
  };
  const velocity = { ...plan.velocity };
  const padding = 28;

  if (next.x < padding || next.x > bounds.width - padding) {
    velocity.x *= -1;
    next.x = clamp(next.x, padding, bounds.width - padding);
  }

  if (next.y < padding || next.y > bounds.height - padding) {
    velocity.y *= -1;
    next.y = clamp(next.y, padding, bounds.height - padding);
  }

  return {
    ...plan,
    position: next,
    velocity,
  };
}

export function isCatchAllowed(plan) {
  return plan?.state === 'landed';
}

export function decideMosquitoClickResult(plan, clickedMosquito) {
  return clickedMosquito && isCatchAllowed(plan) ? 'hit' : 'miss';
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
