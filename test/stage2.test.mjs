import test from 'node:test';
import assert from 'node:assert/strict';

import { getGameById, GAME_STATUSES } from '../src/stadium-data.mjs';
import {
  RELAY_LEGS,
  VISION_DISPLAY_MODES,
  VISION_WORDS,
  calculateFingerAnnouncerResult,
  calculateMosquitoHuntResult,
  calculateTypingRelayResult,
  calculateVisionTypingResult,
  createVisionRoundQueue,
} from '../src/game-results.mjs';
import { createRecordStore } from '../src/record-store.mjs';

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

test('stage two exposes all one-player games as playable games', () => {
  assert.equal(getGameById('finger-announcer').status, GAME_STATUSES.ACTIVE);
  assert.equal(getGameById('vision-typing').status, GAME_STATUSES.ACTIVE);
  assert.equal(getGameById('mosquito-hunt').status, GAME_STATUSES.ACTIVE);
  assert.equal(getGameById('typing-relay-400').status, GAME_STATUSES.ACTIVE);
});

test('finger announcer result records completion, typos, accuracy, duration, and score', () => {
  const result = calculateFingerAnnouncerResult({
    playerName: 'Vega',
    targetSentences: ['키보드 스타디움 개막', '보다 빠르게'],
    typedText: '키보드 스타디움 개막\n보다 빠르개',
    backspaceCount: 2,
    duration: 30_000,
  });

  assert.equal(result.gameType, 'finger-announcer');
  assert.equal(result.playerName, 'Vega');
  assert.equal(result.duration, 30_000);
  assert.equal(result.detail.completedSentences, 1);
  assert.equal(result.detail.typoCount, 1);
  assert.equal(result.detail.backspaceCount, 2);
  assert.equal(result.detail.accuracy, 94);
  assert.ok(result.score > 900);
});

test('mosquito hunt result rewards hits and reaction speed while penalizing misses', () => {
  const result = calculateMosquitoHuntResult({
    playerName: 'Dex',
    hits: 5,
    misses: 1,
    escaped: 2,
    reactionTimes: [300, 360, 240, 420, 280],
    duration: 20_000,
  });

  assert.equal(result.gameType, 'mosquito-hunt');
  assert.equal(result.duration, 20_000);
  assert.equal(result.detail.hits, 5);
  assert.equal(result.detail.misses, 1);
  assert.equal(result.detail.escaped, 2);
  assert.equal(result.detail.averageReactionTime, 320);
  assert.equal(result.score, 513);
});

test('vision typing result records answers, reaction speed, combo, duration, and score', () => {
  const result = calculateVisionTypingResult({
    playerName: 'Vega',
    rounds: [
      { targetWord: 'stadium', typedWord: 'stadium', responseTime: 920 },
      { targetWord: 'keyboard', typedWord: 'keyboad', responseTime: 1400 },
      { targetWord: 'final', typedWord: 'final', responseTime: 780 },
      { targetWord: 'combo', typedWord: 'combo', responseTime: 640 },
    ],
    duration: 18_000,
  });

  assert.equal(result.gameType, 'vision-typing');
  assert.equal(result.playerName, 'Vega');
  assert.equal(result.duration, 18_000);
  assert.equal(result.detail.correctCount, 3);
  assert.equal(result.detail.wrongCount, 1);
  assert.equal(result.detail.averageReactionTime, 935);
  assert.equal(result.detail.maxCombo, 2);
  assert.equal(result.score, 1422);
});

test('vision typing prompt pool mixes Korean, English, compound prompts, and display modes', () => {
  assert.ok(VISION_WORDS.some((prompt) => prompt.language === 'ko'));
  assert.ok(VISION_WORDS.some((prompt) => prompt.language === 'en'));
  assert.ok(VISION_WORDS.some((prompt) => prompt.text.trim().split(/\s+/).length >= 2));

  assert.deepEqual(
    VISION_DISPLAY_MODES,
    ['center', 'slide', 'rotate', 'dual'],
  );

  const queue = createVisionRoundQueue({ roundCount: 8, seed: 3 });

  assert.equal(queue.length, 8);
  assert.ok(queue.every((round) => VISION_DISPLAY_MODES.includes(round.displayMode)));
  assert.ok(queue.some((round) => round.language === 'ko'));
  assert.ok(queue.some((round) => round.language === 'en'));
  assert.ok(queue.some((round) => round.text.trim().split(/\s+/).length >= 2));
});

test('vision typing prompt queue can use admin prompts, display modes, and round count', () => {
  const queue = createVisionRoundQueue({
    roundCount: 3,
    seed: 11,
    prompts: [
      { text: 'alpha fast', language: 'en' },
      { text: '집중력', language: 'ko' },
      { text: 'reaction', language: 'en' },
    ],
    displayModes: ['slide'],
  });

  assert.equal(queue.length, 3);
  assert.ok(queue.every((round) => round.displayMode === 'slide'));
  assert.ok(queue.some((round) => round.text === 'alpha fast'));
  assert.ok(queue.some((round) => round.language === 'ko'));
});

test('score calculators accept admin scoring rules', () => {
  const finger = calculateFingerAnnouncerResult({
    targetSentences: ['abc'],
    typedText: 'abd',
    backspaceCount: 1,
    duration: 59_000,
    scoring: {
      completedSentence: 100,
      accuracy: 0,
      speedBonusWindowMs: 60_000,
      speedBonusPerSecond: 0,
      typoPenalty: 7,
      backspacePenalty: 3,
    },
  });
  const mosquito = calculateMosquitoHuntResult({
    hits: 2,
    misses: 1,
    escaped: 1,
    reactionTimes: [300],
    scoring: {
      hit: 10,
      missPenalty: 2,
      escapedPenalty: 4,
      reactionBaseMs: 500,
      reactionDivisor: 100,
    },
  });
  const vision = calculateVisionTypingResult({
    rounds: [
      { targetWord: 'a', typedWord: 'a', responseTime: 1_000 },
      { targetWord: 'b', typedWord: 'x', responseTime: 1_000 },
    ],
    scoring: {
      correct: 50,
      combo: 10,
      speedBaseMs: 1_500,
      speedDivisor: 100,
      wrongPenalty: 8,
    },
  });
  const relay = calculateTypingRelayResult({
    legs: [
      { targetSentence: 'go', typedSentence: 'go', duration: 1_000, batonDrops: 2 },
    ],
    duration: 10_000,
    scoring: {
      finishedLeg: 100,
      speedBaseMs: 12_000,
      speedDivisor: 1_000,
      batonDropPenalty: 12,
    },
  });

  assert.equal(finger.score, 0);
  assert.equal(mosquito.score, 16);
  assert.equal(vision.score, 57);
  assert.equal(relay.score, 78);
});

test('typing relay result records finish, baton drops, leg times, duration, and score', () => {
  const result = calculateTypingRelayResult({
    playerName: 'Vega',
    legs: [
      { targetSentence: RELAY_LEGS[0], typedSentence: RELAY_LEGS[0], duration: 7_000, batonDrops: 0 },
      { targetSentence: RELAY_LEGS[1], typedSentence: '틀린 문장', duration: 8_500, batonDrops: 1 },
      { targetSentence: RELAY_LEGS[2], typedSentence: RELAY_LEGS[2], duration: 9_000, batonDrops: 0 },
      { targetSentence: RELAY_LEGS[3], typedSentence: RELAY_LEGS[3], duration: 10_500, batonDrops: 0 },
    ],
    duration: 35_000,
  });

  assert.equal(result.gameType, 'typing-relay-400');
  assert.equal(result.playerName, 'Vega');
  assert.equal(result.duration, 35_000);
  assert.equal(result.detail.finishedLegs, 3);
  assert.equal(result.detail.batonDrops, 1);
  assert.deepEqual(result.detail.legTimes, [7_000, 8_500, 9_000, 10_500]);
  assert.equal(result.score, 2710);
});

test('record store saves GameRecord data and ranks each game leaderboard by score', () => {
  const store = createRecordStore(createMemoryStorage());

  store.saveRecord({
    id: 'low',
    playerName: 'A',
    gameType: 'finger-announcer',
    score: 120,
    playedAt: '2026-06-24T00:00:00.000Z',
    duration: 1000,
    detail: {},
  });
  store.saveRecord({
    id: 'high',
    playerName: 'B',
    gameType: 'finger-announcer',
    score: 300,
    playedAt: '2026-06-24T00:00:01.000Z',
    duration: 900,
    detail: {},
  });
  store.saveRecord({
    id: 'other',
    playerName: 'C',
    gameType: 'mosquito-hunt',
    score: 50,
    playedAt: '2026-06-24T00:00:02.000Z',
    duration: 900,
    detail: {},
  });

  const leaderboard = store.getLeaderboard('finger-announcer');

  assert.deepEqual(leaderboard.map((record) => record.id), ['high', 'low']);
  assert.deepEqual(leaderboard.map((record) => record.rank), [1, 2]);
  assert.equal(store.getPersonalBest('finger-announcer', 'A').id, 'low');
});
