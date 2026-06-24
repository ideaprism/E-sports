const RECORD_KEY = 'keyboard-stadium-records';

export function createRecordStore(storage = globalThis.localStorage) {
  function readRecords() {
    if (!storage) {
      return [];
    }

    try {
      const rawRecords = storage.getItem(RECORD_KEY);
      const parsed = rawRecords ? JSON.parse(rawRecords) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function writeRecords(records) {
    if (!storage) {
      return;
    }
    storage.setItem(RECORD_KEY, JSON.stringify(records));
  }

  function getLeaderboard(gameType, limit = 10) {
    return readRecords()
      .filter((record) => record.gameType === gameType)
      .sort(compareRecords)
      .slice(0, limit)
      .map((record, index) => ({ ...record, rank: index + 1 }));
  }

  return {
    saveRecord(record) {
      const normalizedRecord = normalizeRecord(record);
      const records = [...readRecords(), normalizedRecord];
      writeRecords(records);
      return getLeaderboard(normalizedRecord.gameType).find((item) => item.id === normalizedRecord.id) ?? normalizedRecord;
    },
    getRecords: readRecords,
    getLeaderboard,
    getPersonalBest(gameType, playerName) {
      return getLeaderboard(gameType, Number.MAX_SAFE_INTEGER)
        .find((record) => record.playerName === playerName) ?? null;
    },
    clear() {
      writeRecords([]);
    },
  };
}

function normalizeRecord(record) {
  return {
    id: record.id,
    playerName: record.playerName,
    gameType: record.gameType,
    score: Number(record.score) || 0,
    playedAt: record.playedAt,
    duration: Number(record.duration) || 0,
    detail: record.detail ?? {},
  };
}

function compareRecords(left, right) {
  if (right.score !== left.score) {
    return right.score - left.score;
  }
  return new Date(left.playedAt).getTime() - new Date(right.playedAt).getTime();
}
