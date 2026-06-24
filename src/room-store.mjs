export const ROOM_STORAGE_KEY = 'keyboard-stadium-rooms';

export const ROOM_STATUS = Object.freeze({
  WAITING: 'WAITING',
  COUNTDOWN: 'COUNTDOWN',
  PLAYING: 'PLAYING',
  FINISHED: 'FINISHED',
});

const DEFAULT_PLAYER_NAME = '참가자';

export function createRoomStore(storage, options = {}) {
  const now = options.now ?? (() => new Date().toISOString());
  const randomCode = options.randomCode ?? createRandomRoomCode;

  function readRooms() {
    try {
      const raw = storage.getItem(ROOM_STORAGE_KEY);
      const rooms = raw ? JSON.parse(raw) : [];
      return Array.isArray(rooms) ? rooms : [];
    } catch {
      return [];
    }
  }

  function writeRooms(rooms) {
    storage.setItem(ROOM_STORAGE_KEY, JSON.stringify(rooms));
  }

  function deriveRoomState(room, rooms = null, roomIndex = -1) {
    if (room?.status !== ROOM_STATUS.COUNTDOWN || !room.startAt) {
      return room;
    }

    const startTime = Date.parse(room.startAt);
    const currentTime = Date.parse(now());

    if (!Number.isFinite(startTime) || !Number.isFinite(currentTime) || currentTime < startTime) {
      return room;
    }

    const startedRoom = {
      ...room,
      status: ROOM_STATUS.PLAYING,
      startedAt: room.startAt,
      updatedAt: room.startAt,
      players: room.players.map((player) => ({
        ...player,
        status: 'playing',
      })),
    };

    if (rooms && roomIndex >= 0) {
      rooms[roomIndex] = startedRoom;
      writeRooms(rooms);
    }

    return startedRoom;
  }

  function createRoom({ gameType, hostName } = {}) {
    const rooms = readRooms();
    let code = normalizeRoomCode(randomCode());
    while (rooms.some((room) => room.code === code)) {
      code = normalizeRoomCode(randomCode());
    }

    const createdAt = now();
    const room = {
      id: `room-${code}-${Date.parse(createdAt) || Date.now()}`,
      code,
      gameType: String(gameType || 'finger-announcer'),
      status: ROOM_STATUS.WAITING,
      createdAt,
      updatedAt: createdAt,
      players: [
        createPlayer({
          name: hostName,
          isHost: true,
          joinedAt: createdAt,
        }),
      ],
    };

    writeRooms([...rooms, room]);
    return clone(room);
  }

  function scheduleRoomStart({ code, countdownMs = 5_000 } = {}) {
    const normalizedCode = normalizeRoomCode(code);
    const rooms = readRooms();
    const roomIndex = rooms.findIndex((room) => room.code === normalizedCode);

    if (roomIndex === -1) {
      return null;
    }

    const updatedAt = now();
    const delay = Math.max(0, Math.round(Number(countdownMs) || 0));
    const startAt = new Date((Date.parse(updatedAt) || Date.now()) + delay).toISOString();
    const room = {
      ...rooms[roomIndex],
      status: ROOM_STATUS.COUNTDOWN,
      countdownMs: delay,
      startAt,
      updatedAt,
      players: rooms[roomIndex].players.map((player) => ({
        ...player,
        status: 'countdown',
      })),
    };

    rooms[roomIndex] = room;
    writeRooms(rooms);
    return clone(room);
  }

  function joinRoom({ code, playerName } = {}) {
    const normalizedCode = normalizeRoomCode(code);
    const rooms = readRooms();
    const roomIndex = rooms.findIndex((room) => room.code === normalizedCode);

    if (roomIndex === -1) {
      return null;
    }

    const room = rooms[roomIndex];
    const player = createPlayer({ name: playerName, joinedAt: now() });
    const alreadyJoined = room.players.some((item) => item.name === player.name);

    if (!alreadyJoined) {
      room.players = [...room.players, player];
      room.updatedAt = player.joinedAt;
      rooms[roomIndex] = room;
      writeRooms(rooms);
    }

    return clone(room);
  }

  function updatePlayerProgress({ code, playerName, score = 0, progress = 0, status } = {}) {
    const normalizedCode = normalizeRoomCode(code);
    const rooms = readRooms();
    const roomIndex = rooms.findIndex((room) => room.code === normalizedCode);

    if (roomIndex === -1) {
      return null;
    }

    const room = deriveRoomState(rooms[roomIndex], rooms, roomIndex);
    const normalizedName = String(playerName ?? '').trim();
    const playerIndex = room.players.findIndex((player) => player.name === normalizedName);

    if (playerIndex === -1) {
      return null;
    }

    const updatedAt = now();
    const updatedPlayers = room.players.map((player, index) => {
      if (index !== playerIndex) {
        return player;
      }

      return {
        ...player,
        score: Math.max(0, Math.round(Number(score) || 0)),
        progress: clampProgress(progress),
        status: status ? String(status) : player.status,
        syncedAt: updatedAt,
      };
    });
    const updatedRoom = rankRoom({
      ...room,
      updatedAt,
      players: updatedPlayers,
    });

    rooms[roomIndex] = updatedRoom;
    writeRooms(rooms);
    return clone(updatedRoom);
  }

  function finishRoom({ code } = {}) {
    const normalizedCode = normalizeRoomCode(code);
    const rooms = readRooms();
    const roomIndex = rooms.findIndex((room) => room.code === normalizedCode);

    if (roomIndex === -1) {
      return null;
    }

    const finishedAt = now();
    const room = rankRoom(deriveRoomState(rooms[roomIndex], rooms, roomIndex));
    const players = room.players.map((player) => ({
      ...player,
      status: 'finished',
      progress: clampProgress(player.progress),
    }));
    const finishedRoom = rankRoom({
      ...room,
      status: ROOM_STATUS.FINISHED,
      finishedAt,
      updatedAt: finishedAt,
      players,
    });
    finishedRoom.finalResults = finishedRoom.players.map((player) => ({ ...player }));

    rooms[roomIndex] = finishedRoom;
    writeRooms(rooms);
    return clone(finishedRoom);
  }

  function getRoom(code) {
    const normalizedCode = normalizeRoomCode(code);
    const rooms = readRooms();
    const roomIndex = rooms.findIndex((room) => room.code === normalizedCode);
    return clone(roomIndex === -1 ? null : rankRoom(deriveRoomState(rooms[roomIndex], rooms, roomIndex)));
  }

  function listRooms() {
    const rooms = readRooms();
    const derivedRooms = rooms.map((room, index) => rankRoom(deriveRoomState(room, rooms, index)));
    return derivedRooms
      .slice()
      .sort((first, second) => String(second.createdAt).localeCompare(String(first.createdAt)))
      .map(clone);
  }

  return {
    createRoom,
    scheduleRoomStart,
    joinRoom,
    updatePlayerProgress,
    finishRoom,
    getRoom,
    listRooms,
  };
}

function rankRoom(room) {
  if (!room) {
    return room;
  }

  const players = room.players
    .map((player, index) => ({ ...player, originalIndex: index }))
    .sort((first, second) => {
      if (second.score !== first.score) {
        return second.score - first.score;
      }
      if (second.progress !== first.progress) {
        return second.progress - first.progress;
      }
      return first.originalIndex - second.originalIndex;
    })
    .map(({ originalIndex, ...player }, index) => ({
      ...player,
      rank: index + 1,
    }));

  return {
    ...room,
    players,
  };
}

function clampProgress(value) {
  const number = Math.round(Number(value) || 0);
  return Math.min(100, Math.max(0, number));
}

export function normalizeRoomCode(code) {
  return String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function createRandomRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let index = 0; index < 4; index += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

function createPlayer({ name, isHost = false, joinedAt }) {
  const normalizedName = String(name ?? '').trim() || DEFAULT_PLAYER_NAME;
  return {
    id: `player-${slugify(normalizedName)}-${Date.parse(joinedAt) || Date.now()}`,
    name: normalizedName,
    isHost,
    status: 'waiting',
    score: 0,
    progress: 0,
    joinedAt,
  };
}

function slugify(value) {
  return String(value).trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9가-힣-]/g, '') || 'player';
}

function clone(value) {
  return value === null ? null : JSON.parse(JSON.stringify(value));
}
