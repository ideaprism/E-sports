import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createCompositionTracker,
  shouldSubmitOnEnter,
} from '../src/input-utils.mjs';

test('enter submits only when Korean composition is not active', () => {
  const tracker = createCompositionTracker();

  assert.equal(shouldSubmitOnEnter({ key: 'Enter', isComposing: false }, tracker), true);

  tracker.start();
  assert.equal(shouldSubmitOnEnter({ key: 'Enter', isComposing: false }, tracker), false);

  tracker.end();
  assert.equal(shouldSubmitOnEnter({ key: 'Enter', isComposing: false }, tracker), true);
});

test('input helper blocks non-enter keys and browser composition events', () => {
  const tracker = createCompositionTracker();

  assert.equal(shouldSubmitOnEnter({ key: 'Space', isComposing: false }, tracker), false);
  assert.equal(shouldSubmitOnEnter({ key: 'Enter', isComposing: true }, tracker), false);
  assert.equal(shouldSubmitOnEnter({ key: 'Enter', keyCode: 229 }, tracker), false);
});
