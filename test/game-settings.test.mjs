import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_GAME_SETTINGS,
  SETTINGS_STORAGE_KEY,
  createSettingsStore,
  formatGuideStepsText,
  formatVisionPromptsText,
  parseGuideStepsText,
  parseVisionPromptsText,
} from '../src/game-settings.mjs';

function createMemoryStorage(initial = {}) {
  const state = new Map(Object.entries(initial));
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

test('default game settings expose every admin-editable section', () => {
  assert.deepEqual(Object.keys(DEFAULT_GAME_SETTINGS.guides).sort(), [
    'finger-announcer',
    'mosquito-hunt',
    'typing-relay-400',
    'vision-typing',
  ]);
  assert.ok(DEFAULT_GAME_SETTINGS.finger.sentences.length >= 3);
  assert.ok(DEFAULT_GAME_SETTINGS.vision.prompts.some((prompt) => prompt.language === 'ko'));
  assert.ok(DEFAULT_GAME_SETTINGS.vision.prompts.some((prompt) => prompt.language === 'en'));
  assert.ok(DEFAULT_GAME_SETTINGS.vision.displayModes.includes('slide'));
  assert.equal(DEFAULT_GAME_SETTINGS.vision.roundCount, 8);
  assert.equal(DEFAULT_GAME_SETTINGS.mosquito.durationMs, 60_000);
  assert.equal(DEFAULT_GAME_SETTINGS.mosquito.landingMinMs, 2_000);
  assert.equal(DEFAULT_GAME_SETTINGS.mosquito.landingMaxMs, 5_000);
  assert.equal(DEFAULT_GAME_SETTINGS.relay.legs.length, 4);
});

test('settings store merges saved overrides with defaults', () => {
  const storage = createMemoryStorage({
    [SETTINGS_STORAGE_KEY]: JSON.stringify({
      guides: {
        'finger-announcer': {
          steps: ['custom guide line'],
        },
      },
      vision: {
        roundCount: 5,
      },
      mosquito: {
        durationMs: 45_000,
      },
    }),
  });
  const store = createSettingsStore(storage);
  const settings = store.getSettings();

  assert.deepEqual(settings.guides['finger-announcer'].steps, ['custom guide line']);
  assert.equal(settings.guides['mosquito-hunt'].steps.length, DEFAULT_GAME_SETTINGS.guides['mosquito-hunt'].steps.length);
  assert.equal(settings.vision.roundCount, 5);
  assert.deepEqual(settings.vision.displayModes, DEFAULT_GAME_SETTINGS.vision.displayModes);
  assert.equal(settings.mosquito.durationMs, 45_000);
  assert.equal(settings.mosquito.scoring.hit, DEFAULT_GAME_SETTINGS.mosquito.scoring.hit);
});

test('settings store persists updates and resets to defaults', () => {
  const store = createSettingsStore(createMemoryStorage());

  store.saveSettings({
    ...store.getSettings(),
    finger: {
      ...store.getSettings().finger,
      sentences: ['Admin custom sentence'],
    },
  });

  assert.deepEqual(store.getSettings().finger.sentences, ['Admin custom sentence']);

  store.resetSettings();
  assert.deepEqual(store.getSettings().finger.sentences, DEFAULT_GAME_SETTINGS.finger.sentences);
});

test('admin text helpers convert guide and vision prompt text predictably', () => {
  assert.deepEqual(parseGuideStepsText('first\n\nsecond\n'), ['first', 'second']);
  assert.equal(formatGuideStepsText(['first', 'second']), 'first\nsecond');

  const prompts = parseVisionPromptsText('hello|en\n반응|ko\nplain text');
  assert.deepEqual(prompts, [
    { text: 'hello', language: 'en' },
    { text: '반응', language: 'ko' },
    { text: 'plain text', language: 'ko' },
  ]);
  assert.equal(formatVisionPromptsText(prompts), 'hello|en\n반응|ko\nplain text|ko');
});
