const DEFAULT_PLAYER = '참가자';

export const FINGER_SENTENCES = Object.freeze([
  '키보드 스타디움 개막',
  '보다 빠르게 보다 높게 보다 강하게',
  '오늘의 경기 기록을 갱신합니다',
]);

export const RELAY_LEGS = Object.freeze([
  '첫 번째 주자가 출발선을 박차고 나갑니다',
  '두 번째 주자가 바통을 받고 속도를 올립니다',
  '세 번째 주자가 마지막 코너를 통과합니다',
  '앵커 주자가 결승선을 향해 전력 질주합니다',
]);

export const VISION_DISPLAY_MODES = Object.freeze(['center', 'slide', 'rotate', 'dual']);

export const VISION_WORDS = Object.freeze([
  Object.freeze({ text: 'stadium', language: 'en' }),
  Object.freeze({ text: 'keyboard', language: 'en' }),
  Object.freeze({ text: 'reaction', language: 'en' }),
  Object.freeze({ text: 'fast combo', language: 'en' }),
  Object.freeze({ text: 'final target', language: 'en' }),
  Object.freeze({ text: 'record speed', language: 'en' }),
  Object.freeze({ text: '반응', language: 'ko' }),
  Object.freeze({ text: '집중', language: 'ko' }),
  Object.freeze({ text: '기록 갱신', language: 'ko' }),
  Object.freeze({ text: '순간 포착', language: 'ko' }),
  Object.freeze({ text: '키보드 스타디움', language: 'ko' }),
  Object.freeze({ text: '빠른 손가락 승부', language: 'ko' }),
]);

const DEFAULT_FINGER_SCORING = Object.freeze({
  completedSentence: 900,
  accuracy: 2,
  speedBonusWindowMs: 60_000,
  speedBonusPerSecond: 5,
  typoPenalty: 20,
  backspacePenalty: 5,
});

const DEFAULT_MOSQUITO_SCORING = Object.freeze({
  hit: 120,
  missPenalty: 25,
  escapedPenalty: 40,
  reactionBaseMs: 500,
  reactionDivisor: 10,
});

const DEFAULT_VISION_SCORING = Object.freeze({
  correct: 420,
  combo: 60,
  speedBaseMs: 1_800,
  speedDivisor: 10,
  wrongPenalty: 45,
});

const DEFAULT_RELAY_SCORING = Object.freeze({
  finishedLeg: 900,
  speedBaseMs: 56_000,
  speedDivisor: 100,
  batonDropPenalty: 200,
});

function createSeededRandom(seed) {
  let state = Math.max(1, Number(seed) || Date.now()) % 2_147_483_647;
  return () => {
    state = (state * 16_807) % 2_147_483_647;
    return (state - 1) / 2_147_483_646;
  };
}

function shuffleWithRandom(items, random) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function ensureVisionPrompt(queue, predicate, fallbackPrompt) {
  if (queue.some(predicate) || queue.length === 0 || !fallbackPrompt) {
    return queue;
  }

  return [
    ...queue.slice(0, -1),
    {
      ...fallbackPrompt,
      displayMode: queue.at(-1).displayMode,
    },
  ];
}

export function createVisionRoundQueue({
  roundCount = 8,
  seed,
  prompts = VISION_WORDS,
  displayModes = VISION_DISPLAY_MODES,
} = {}) {
  const random = createSeededRandom(seed);
  const promptPool = normalizePromptPool(prompts);
  const modePool = normalizeDisplayModes(displayModes);
  const shuffledPrompts = shuffleWithRandom(promptPool, random).slice(0, Math.max(1, Math.round(roundCount)));
  const modeOffset = Math.floor(random() * modePool.length);
  let queue = shuffledPrompts.map((prompt, index) => ({
    ...prompt,
    displayMode: modePool[(index + modeOffset) % modePool.length],
  }));

  queue = ensureVisionPrompt(queue, (prompt) => prompt.language === 'ko', promptPool.find((prompt) => prompt.language === 'ko'));
  queue = ensureVisionPrompt(queue, (prompt) => prompt.language === 'en', promptPool.find((prompt) => prompt.language === 'en'));
  queue = ensureVisionPrompt(
    queue,
    (prompt) => prompt.text.trim().split(/\s+/).length >= 2,
    promptPool.find((prompt) => prompt.text.trim().split(/\s+/).length >= 2),
  );

  return queue;
}

function normalizePromptPool(prompts) {
  if (!Array.isArray(prompts)) {
    return [...VISION_WORDS];
  }

  const normalized = prompts.map((prompt) => ({
    text: String(prompt?.text ?? '').trim(),
    language: String(prompt?.language ?? 'ko').trim().toLowerCase() === 'en' ? 'en' : 'ko',
  })).filter((prompt) => prompt.text.length > 0);

  return normalized.length > 0 ? normalized : [...VISION_WORDS];
}

function normalizeDisplayModes(displayModes) {
  if (!Array.isArray(displayModes)) {
    return [...VISION_DISPLAY_MODES];
  }

  const normalized = displayModes.map((mode) => String(mode ?? '').trim()).filter(Boolean);
  return normalized.length > 0 ? normalized : [...VISION_DISPLAY_MODES];
}

export function normalizePlayerName(playerName) {
  const normalized = String(playerName ?? '').trim();
  return normalized || DEFAULT_PLAYER;
}

function splitTypedText(typedText) {
  return String(typedText ?? '')
    .split(/\r?\n/)
    .map((line) => line.trimEnd());
}

function countLineTypos(targetLine, typedLine) {
  const target = Array.from(targetLine);
  const typed = Array.from(typedLine ?? '');
  const maxLength = Math.max(target.length, typed.length);
  let typoCount = 0;

  for (let index = 0; index < maxLength; index += 1) {
    if (target[index] !== typed[index]) {
      typoCount += 1;
    }
  }

  return typoCount;
}

export function calculateFingerAnnouncerResult({
  playerName,
  targetSentences = FINGER_SENTENCES,
  typedText = '',
  backspaceCount = 0,
  duration = 0,
  playedAt = new Date().toISOString(),
  scoring = DEFAULT_FINGER_SCORING,
} = {}) {
  const rules = mergeScoring(DEFAULT_FINGER_SCORING, scoring);
  const typedLines = splitTypedText(typedText);
  const totalCharacters = targetSentences.reduce((sum, sentence) => sum + Array.from(sentence).length, 0);
  const completedSentences = targetSentences.filter((sentence, index) => sentence === typedLines[index]).length;
  const typoCount = targetSentences.reduce((sum, sentence, index) => sum + countLineTypos(sentence, typedLines[index]), 0);
  const accuracy = totalCharacters === 0 ? 0 : Math.max(0, Math.round(((totalCharacters - typoCount) / totalCharacters) * 100));
  const speedBonus = Math.max(0, Math.round((rules.speedBonusWindowMs - duration) / 1_000) * rules.speedBonusPerSecond);
  const score = Math.max(0, (completedSentences * rules.completedSentence) + (accuracy * rules.accuracy) + speedBonus - (typoCount * rules.typoPenalty) - (backspaceCount * rules.backspacePenalty));

  return {
    id: createRecordId('finger-announcer', playedAt),
    playerName: normalizePlayerName(playerName),
    gameType: 'finger-announcer',
    score,
    playedAt,
    duration,
    detail: {
      completedSentences,
      typoCount,
      backspaceCount,
      accuracy,
      totalSentences: targetSentences.length,
    },
  };
}

export function calculateMosquitoHuntResult({
  playerName,
  hits = 0,
  misses = 0,
  escaped = 0,
  reactionTimes = [],
  duration = 0,
  playedAt = new Date().toISOString(),
  scoring = DEFAULT_MOSQUITO_SCORING,
} = {}) {
  const rules = mergeScoring(DEFAULT_MOSQUITO_SCORING, scoring);
  const averageReactionTime = reactionTimes.length === 0
    ? 0
    : Math.round(reactionTimes.reduce((sum, time) => sum + time, 0) / reactionTimes.length);
  const reactionBonus = reactionTimes.length === 0 ? 0 : Math.max(0, Math.round((rules.reactionBaseMs - averageReactionTime) / Math.max(1, rules.reactionDivisor)));
  const score = Math.max(0, (hits * rules.hit) + reactionBonus - (misses * rules.missPenalty) - (escaped * rules.escapedPenalty));

  return {
    id: createRecordId('mosquito-hunt', playedAt),
    playerName: normalizePlayerName(playerName),
    gameType: 'mosquito-hunt',
    score,
    playedAt,
    duration,
    detail: {
      hits,
      misses,
      escaped,
      averageReactionTime,
    },
  };
}

function normalizeVisionAnswer(value) {
  return String(value ?? '').trim().toLowerCase();
}

function getRoundResponseTime(round) {
  if (Number.isFinite(round.responseTime)) {
    return Math.max(0, Math.round(round.responseTime));
  }

  if (Number.isFinite(round.shownAt) && Number.isFinite(round.answeredAt)) {
    return Math.max(0, Math.round(round.answeredAt - round.shownAt));
  }

  return null;
}

export function calculateVisionTypingResult({
  playerName,
  rounds = [],
  duration = 0,
  playedAt = new Date().toISOString(),
  scoring = DEFAULT_VISION_SCORING,
} = {}) {
  const rules = mergeScoring(DEFAULT_VISION_SCORING, scoring);
  let correctCount = 0;
  let wrongCount = 0;
  let currentCombo = 0;
  let maxCombo = 0;
  const responseTimes = [];

  rounds.forEach((round) => {
    const target = normalizeVisionAnswer(round.targetWord);
    const typed = normalizeVisionAnswer(round.typedWord);
    const isCorrect = target.length > 0 && target === typed;
    const responseTime = getRoundResponseTime(round);

    if (responseTime !== null) {
      responseTimes.push(responseTime);
    }

    if (isCorrect) {
      correctCount += 1;
      currentCombo += 1;
      maxCombo = Math.max(maxCombo, currentCombo);
      return;
    }

    wrongCount += 1;
    currentCombo = 0;
  });

  const averageReactionTime = responseTimes.length === 0
    ? 0
    : Math.round(responseTimes.reduce((sum, time) => sum + time, 0) / responseTimes.length);
  const speedBonus = responseTimes.length === 0 ? 0 : Math.max(0, Math.round((rules.speedBaseMs - averageReactionTime) / Math.max(1, rules.speedDivisor)));
  const score = Math.max(0, (correctCount * rules.correct) + (maxCombo * rules.combo) + speedBonus - (wrongCount * rules.wrongPenalty));

  return {
    id: createRecordId('vision-typing', playedAt),
    playerName: normalizePlayerName(playerName),
    gameType: 'vision-typing',
    score,
    playedAt,
    duration,
    detail: {
      correctCount,
      wrongCount,
      averageReactionTime,
      maxCombo,
      totalRounds: rounds.length,
    },
  };
}

function isRelayLegFinished(leg) {
  return String(leg.targetSentence ?? '').trimEnd() === String(leg.typedSentence ?? '').trimEnd();
}

export function calculateTypingRelayResult({
  playerName,
  legs = [],
  duration = 0,
  playedAt = new Date().toISOString(),
  scoring = DEFAULT_RELAY_SCORING,
} = {}) {
  const rules = mergeScoring(DEFAULT_RELAY_SCORING, scoring);
  const finishedLegs = legs.filter(isRelayLegFinished).length;
  const batonDrops = legs.reduce((sum, leg) => sum + Math.max(0, Math.round(leg.batonDrops ?? 0)), 0);
  const legTimes = legs.map((leg) => Math.max(0, Math.round(leg.duration ?? 0)));
  const speedBonus = Math.max(0, Math.round((rules.speedBaseMs - duration) / Math.max(1, rules.speedDivisor)));
  const score = Math.max(0, (finishedLegs * rules.finishedLeg) + speedBonus - (batonDrops * rules.batonDropPenalty));

  return {
    id: createRecordId('typing-relay-400', playedAt),
    playerName: normalizePlayerName(playerName),
    gameType: 'typing-relay-400',
    score,
    playedAt,
    duration,
    detail: {
      finishedLegs,
      batonDrops,
      legTimes,
      totalLegs: legs.length || RELAY_LEGS.length,
    },
  };
}

function mergeScoring(defaults, scoring = {}) {
  return Object.fromEntries(Object.entries(defaults).map(([key, defaultValue]) => {
    const value = Number(scoring?.[key]);
    return [key, Number.isFinite(value) && value >= 0 ? value : defaultValue];
  }));
}

export function createRecordId(gameType, playedAt = new Date().toISOString()) {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `${gameType}-${Date.parse(playedAt) || Date.now()}-${randomPart}`;
}
