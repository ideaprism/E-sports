import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ROOM_STATUS,
  ROOM_STORAGE_KEY,
  createRoomStore,
  normalizeRoomCode,
} from '../src/room-store.mjs';

function createMemoryStorage() {
  const state = new Map();
  return {
    getItem(key) {
      return state.has(key) ? state.get(key) : null;
    },
    setItem(key, value) {
      state.set(key, String(value));
    },
    removeItem(key) {
      state.delete(key);
    },
  };
}

test('room store creates a waiting room with host as the first player', () => {
  const store = createRoomStore(createMemoryStorage(), {
    now: () => '2026-06-24T00:00:00.000Z',
    randomCode: () => 'ab12',
  });

  const room = store.createRoom({
    gameType: 'finger-announcer',
    hostName: 'Vega',
  });

  assert.equal(room.code, 'AB12');
  assert.equal(room.status, ROOM_STATUS.WAITING);
  assert.equal(room.gameType, 'finger-announcer');
  assert.equal(room.createdAt, '2026-06-24T00:00:00.000Z');
  assert.deepEqual(room.players.map((player) => player.name), ['Vega']);
  assert.equal(room.players[0].isHost, true);
});

test('room store joins players by normalized room code without duplicating names', () => {
  const store = createRoomStore(createMemoryStorage(), {
    randomCode: () => 'xy90',
  });
  store.createRoom({ gameType: 'mosquito-hunt', hostName: 'Host' });

  const joined = store.joinRoom({ code: ' xy-90 ', playerName: 'Player' });
  const duplicate = store.joinRoom({ code: 'XY90', playerName: 'Player' });

  assert.equal(joined.players.length, 2);
  assert.equal(duplicate.players.length, 2);
  assert.deepEqual(duplicate.players.map((player) => player.name), ['Host', 'Player']);
});

test('room store returns null for missing rooms and lists newest rooms first', () => {
  const storage = createMemoryStorage();
  const store = createRoomStore(storage, {
    now: (() => {
      let index = 0;
      const values = ['2026-06-24T00:00:00.000Z', '2026-06-24T00:00:01.000Z'];
      return () => values[index++];
    })(),
    randomCode: (() => {
      let index = 0;
      const values = ['aaaa', 'bbbb'];
      return () => values[index++];
    })(),
  });

  store.createRoom({ gameType: 'finger-announcer', hostName: 'A' });
  store.createRoom({ gameType: 'vision-typing', hostName: 'B' });

  assert.equal(store.getRoom('NOPE'), null);
  assert.deepEqual(store.listRooms().map((room) => room.code), ['BBBB', 'AAAA']);
  assert.ok(storage.getItem(ROOM_STORAGE_KEY).includes('BBBB'));
});

test('room store schedules countdown using a shared start time', () => {
  const storage = createMemoryStorage();
  const store = createRoomStore(storage, {
    now: () => '2026-06-24T00:00:10.000Z',
    randomCode: () => 'go01',
  });
  store.createRoom({ gameType: 'finger-announcer', hostName: 'Host' });

  const room = store.scheduleRoomStart({ code: 'GO01', countdownMs: 5_000 });

  assert.equal(room.status, ROOM_STATUS.COUNTDOWN);
  assert.equal(room.startAt, '2026-06-24T00:00:15.000Z');
  assert.equal(room.countdownMs, 5_000);
  assert.equal(room.updatedAt, '2026-06-24T00:00:10.000Z');
});

test('room store reads countdown rooms as playing after the shared start time', () => {
  const storage = createMemoryStorage();
  let currentNow = '2026-06-24T00:00:10.000Z';
  const store = createRoomStore(storage, {
    now: () => currentNow,
    randomCode: () => 'go02',
  });
  store.createRoom({ gameType: 'vision-typing', hostName: 'Host' });
  store.scheduleRoomStart({ code: 'GO02', countdownMs: 5_000 });

  currentNow = '2026-06-24T00:00:15.000Z';
  const room = store.getRoom('GO02');

  assert.equal(room.status, ROOM_STATUS.PLAYING);
  assert.equal(room.startedAt, '2026-06-24T00:00:15.000Z');
  assert.ok(storage.getItem(ROOM_STORAGE_KEY).includes('"PLAYING"'));
});

test('room store updates player score, progress, and ranks from synced room data', () => {
  const store = createRoomStore(createMemoryStorage(), {
    now: () => '2026-06-24T00:00:00.000Z',
    randomCode: () => 'rank',
  });
  store.createRoom({ gameType: 'finger-announcer', hostName: 'Host' });
  store.joinRoom({ code: 'RANK', playerName: 'Alpha' });
  store.joinRoom({ code: 'RANK', playerName: 'Beta' });

  store.updatePlayerProgress({ code: 'RANK', playerName: 'Host', score: 100, progress: 80 });
  store.updatePlayerProgress({ code: 'RANK', playerName: 'Alpha', score: 200, progress: 40 });
  const room = store.updatePlayerProgress({ code: 'RANK', playerName: 'Beta', score: 200, progress: 70 });

  assert.deepEqual(
    room.players.map((player) => [player.name, player.score, player.progress, player.rank]),
    [
      ['Beta', 200, 70, 1],
      ['Alpha', 200, 40, 2],
      ['Host', 100, 80, 3],
    ],
  );
  assert.equal(room.updatedAt, '2026-06-24T00:00:00.000Z');
});

test('room store clamps synced progress and returns null for unknown players', () => {
  const store = createRoomStore(createMemoryStorage(), {
    randomCode: () => 'sync',
  });
  store.createRoom({ gameType: 'mosquito-hunt', hostName: 'Host' });

  const missing = store.updatePlayerProgress({ code: 'SYNC', playerName: 'Ghost', score: 50, progress: 50 });
  const room = store.updatePlayerProgress({ code: 'SYNC', playerName: 'Host', score: 30, progress: 180 });

  assert.equal(missing, null);
  assert.equal(room.players[0].progress, 100);
  assert.equal(room.players[0].rank, 1);
});

test('room store finishes a room and preserves final ranked results', () => {
  let currentNow = '2026-06-24T00:00:00.000Z';
  const store = createRoomStore(createMemoryStorage(), {
    now: () => currentNow,
    randomCode: () => 'done',
  });
  store.createRoom({ gameType: 'typing-relay-400', hostName: 'Host' });
  store.joinRoom({ code: 'DONE', playerName: 'Alpha' });
  store.updatePlayerProgress({ code: 'DONE', playerName: 'Host', score: 200, progress: 90 });
  store.updatePlayerProgress({ code: 'DONE', playerName: 'Alpha', score: 300, progress: 80 });

  currentNow = '2026-06-24T00:01:00.000Z';
  const room = store.finishRoom({ code: 'DONE' });

  assert.equal(room.status, ROOM_STATUS.FINISHED);
  assert.equal(room.finishedAt, '2026-06-24T00:01:00.000Z');
  assert.deepEqual(
    room.finalResults.map((player) => [player.rank, player.name, player.score, player.progress, player.status]),
    [
      [1, 'Alpha', 300, 80, 'finished'],
      [2, 'Host', 200, 90, 'finished'],
    ],
  );
  assert.deepEqual(room.players.map((player) => player.status), ['finished', 'finished']);
});

test('room store returns null when finishing an unknown room', () => {
  const store = createRoomStore(createMemoryStorage());

  assert.equal(store.finishRoom({ code: 'NONE' }), null);
});

test('room code normalization keeps uppercase alphanumeric characters only', () => {
  assert.equal(normalizeRoomCode(' ab-12 '), 'AB12');
});
