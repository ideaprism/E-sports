import { GAME_GUIDES } from './stadium-data.mjs';
import {
  FINGER_SENTENCES,
  RELAY_LEGS,
  VISION_DISPLAY_MODES,
  VISION_WORDS,
} from './game-results.mjs';
import {
  MOSQUITO_GAME_DURATION_MS,
  MOSQUITO_MAX_LANDING_DELAY_MS,
  MOSQUITO_MIN_LANDING_DELAY_MS,
} from './mosquito-engine.mjs';

export const SETTINGS_STORAGE_KEY = 'keyboard-stadium-admin-settings';

const DEFAULT_FINGER_SCORING = Object.freeze({
  completedSentence: 900,
  accuracy: 2,
  speedBonusWindowMs: 60_000,
  speedBonusPerSecond: 5,
  typoPenalty: 20,
  backspacePenalty: 5,
});

const DEFAULT_VISION_SCORING = Object.freeze({
  correct: 420,
  combo: 60,
  speedBaseMs: 1_800,
  speedDivisor: 10,
  wrongPenalty: 45,
});

const DEFAULT_MOSQUITO_SCORING = Object.freeze({
  hit: 120,
  missPenalty: 25,
  escapedPenalty: 40,
  reactionBaseMs: 500,
  reactionDivisor: 10,
});

const DEFAULT_RELAY_SCORING = Object.freeze({
  finishedLeg: 900,
  speedBaseMs: 56_000,
  speedDivisor: 100,
  batonDropPenalty: 200,
});

const GAME_IDS = Object.freeze(['finger-announcer', 'vision-typing', 'mosquito-hunt', 'typing-relay-400']);

export const DEFAULT_GAME_SETTINGS = Object.freeze({
  guides: Object.freeze(Object.fromEntries(GAME_IDS.map((gameId) => [
    gameId,
    Object.freeze({
      title: GAME_GUIDES[gameId].title,
      steps: Object.freeze([...GAME_GUIDES[gameId].steps]),
    }),
  ]))),
  finger: Object.freeze({
    sentences: Object.freeze([...FINGER_SENTENCES]),
    scoring: DEFAULT_FINGER_SCORING,
  }),
  vision: Object.freeze({
    prompts: Object.freeze(VISION_WORDS.map((prompt) => Object.freeze({ ...prompt }))),
    displayModes: Object.freeze([...VISION_DISPLAY_MODES]),
    roundCount: 8,
    scoring: DEFAULT_VISION_SCORING,
  }),
  mosquito: Object.freeze({
    durationMs: MOSQUITO_GAME_DURATION_MS,
    landingMinMs: MOSQUITO_MIN_LANDING_DELAY_MS,
    landingMaxMs: MOSQUITO_MAX_LANDING_DELAY_MS,
    scoring: DEFAULT_MOSQUITO_SCORING,
  }),
  relay: Object.freeze({
    legs: Object.freeze([...RELAY_LEGS]),
    scoring: DEFAULT_RELAY_SCORING,
  }),
});

export function createSettingsStore(storage) {
  return {
    getSettings() {
      return mergeSettings(DEFAULT_GAME_SETTINGS, readSavedSettings(storage));
    },
    saveSettings(settings) {
      const merged = mergeSettings(DEFAULT_GAME_SETTINGS, settings);
      storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(merged));
      return clone(merged);
    },
    resetSettings() {
      storage.removeItem(SETTINGS_STORAGE_KEY);
      return clone(DEFAULT_GAME_SETTINGS);
    },
  };
}

export function parseGuideStepsText(value) {
  return splitNonEmptyLines(value);
}

export function formatGuideStepsText(steps) {
  return listToLines(steps);
}

export function parseSentencesText(value) {
  return splitNonEmptyLines(value);
}

export function formatSentencesText(sentences) {
  return listToLines(sentences);
}

export function parseVisionPromptsText(value) {
  return splitNonEmptyLines(value).map((line) => {
    const [rawText, rawLanguage] = line.split('|');
    const language = String(rawLanguage ?? 'ko').trim().toLowerCase() === 'en' ? 'en' : 'ko';
    return {
      text: rawText.trim(),
      language,
    };
  }).filter((prompt) => prompt.text.length > 0);
}

export function formatVisionPromptsText(prompts) {
  return normalizePrompts(prompts, DEFAULT_GAME_SETTINGS.vision.prompts)
    .map((prompt) => `${prompt.text}|${prompt.language}`)
    .join('\n');
}

export function parseDisplayModesText(value) {
  const modes = splitNonEmptyLines(value)
    .flatMap((line) => line.split(','))
    .map((mode) => mode.trim())
    .filter(Boolean);
  return modes.length > 0 ? modes : [...DEFAULT_GAME_SETTINGS.vision.displayModes];
}

export function formatDisplayModesText(modes) {
  return listToLines(modes);
}

function readSavedSettings(storage) {
  try {
    const raw = storage.getItem(SETTINGS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function mergeSettings(defaults, saved = {}) {
  const guides = Object.fromEntries(GAME_IDS.map((gameId) => {
    const defaultGuide = defaults.guides[gameId];
    const savedGuide = saved.guides?.[gameId] ?? {};
    return [gameId, {
      title: nonEmptyString(savedGuide.title, defaultGuide.title),
      steps: normalizeStringList(savedGuide.steps, defaultGuide.steps),
    }];
  }));

  const mosquitoMin = positiveNumber(saved.mosquito?.landingMinMs, defaults.mosquito.landingMinMs);
  const mosquitoMax = Math.max(
    mosquitoMin,
    positiveNumber(saved.mosquito?.landingMaxMs, defaults.mosquito.landingMaxMs),
  );

  return {
    guides,
    finger: {
      sentences: normalizeStringList(saved.finger?.sentences, defaults.finger.sentences),
      scoring: mergeNumberMap(defaults.finger.scoring, saved.finger?.scoring),
    },
    vision: {
      prompts: normalizePrompts(saved.vision?.prompts, defaults.vision.prompts),
      displayModes: normalizeStringList(saved.vision?.displayModes, defaults.vision.displayModes),
      roundCount: positiveInteger(saved.vision?.roundCount, defaults.vision.roundCount),
      scoring: mergeNumberMap(defaults.vision.scoring, saved.vision?.scoring),
    },
    mosquito: {
      durationMs: positiveNumber(saved.mosquito?.durationMs, defaults.mosquito.durationMs),
      landingMinMs: mosquitoMin,
      landingMaxMs: mosquitoMax,
      scoring: mergeNumberMap(defaults.mosquito.scoring, saved.mosquito?.scoring),
    },
    relay: {
      legs: normalizeStringList(saved.relay?.legs, defaults.relay.legs),
      scoring: mergeNumberMap(defaults.relay.scoring, saved.relay?.scoring),
    },
  };
}

function normalizeStringList(value, fallback) {
  if (!Array.isArray(value)) {
    return [...fallback];
  }

  const list = value.map((item) => String(item ?? '').trim()).filter(Boolean);
  return list.length > 0 ? list : [...fallback];
}

function normalizePrompts(value, fallback) {
  if (!Array.isArray(value)) {
    return fallback.map((prompt) => ({ ...prompt }));
  }

  const prompts = value.map((prompt) => ({
    text: String(prompt?.text ?? '').trim(),
    language: String(prompt?.language ?? 'ko').trim().toLowerCase() === 'en' ? 'en' : 'ko',
  })).filter((prompt) => prompt.text.length > 0);

  return prompts.length > 0 ? prompts : fallback.map((prompt) => ({ ...prompt }));
}

function mergeNumberMap(defaults, saved = {}) {
  return Object.fromEntries(Object.entries(defaults).map(([key, defaultValue]) => [
    key,
    nonNegativeNumber(saved?.[key], defaultValue),
  ]));
}

function splitNonEmptyLines(value) {
  return String(value ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function listToLines(value) {
  return normalizeStringList(value, []).join('\n');
}

function nonEmptyString(value, fallback) {
  const normalized = String(value ?? '').trim();
  return normalized || fallback;
}

function positiveInteger(value, fallback) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function positiveNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function nonNegativeNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
