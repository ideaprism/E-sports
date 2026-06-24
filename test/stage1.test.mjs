import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAMES,
  GAME_STATUSES,
  getGameById,
  getPortalModel,
  listGameRoutes,
} from '../src/stadium-data.mjs';

test('portal model keeps the same game structure across morning and evening modes', () => {
  const morning = getPortalModel('morning');
  const evening = getPortalModel('evening');

  assert.equal(morning.mode.id, 'morning');
  assert.equal(evening.mode.id, 'evening');
  assert.notEqual(morning.mode.slogan, evening.mode.slogan);
  assert.deepEqual(
    morning.games.map((game) => game.id),
    evening.games.map((game) => game.id),
  );
  assert.ok(morning.games.length >= 4);
});

test('game metadata exposes one enterable stage-one route and prepared upcoming games', () => {
  const routes = listGameRoutes();
  const fingerAnnouncer = getGameById('finger-announcer');

  assert.equal(fingerAnnouncer.status, GAME_STATUSES.ACTIVE);
  assert.equal(fingerAnnouncer.path, '#game/finger-announcer');
  assert.ok(routes.includes('#game/finger-announcer'));
  assert.ok(routes.every((route) => route.startsWith('#game/')));
});

test('unknown modes fall back to morning mode', () => {
  const model = getPortalModel('unknown-mode');

  assert.equal(model.mode.id, 'morning');
});

test('every game exposes editable guide copy for the detail header', () => {
  assert.equal(GAMES.length, 4);

  GAMES.forEach((game) => {
    assert.ok(game.guide);
    assert.equal(game.guide.editable, true);
    assert.equal(game.guide.editableKey, `gameGuides.${game.id}`);
    assert.ok(game.guide.title.length > 0);
    assert.ok(game.guide.steps.length >= 3);
    assert.ok(game.guide.steps.length <= 5);
    assert.ok(game.guide.steps.every((step) => step.length > 0));
    assert.ok(game.guide.steps.some((step) => /점수|기록/.test(step)));
    assert.ok(game.guide.steps.some((step) => /오타|실패|헛클릭|바통 드롭|오답/.test(step)));
  });
});
