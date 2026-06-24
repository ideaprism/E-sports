export const GAME_STATUSES = Object.freeze({
  ACTIVE: 'active',
  READY: 'ready',
  DISABLED: 'disabled',
});

export const STADIUM_MODES = Object.freeze({
  morning: Object.freeze({
    id: 'morning',
    label: '아침 모드',
    entrance: '공식 대회 시작',
    slogan: '보다 빠르게, 보다 높게, 보다 강하게',
    badge: 'OFFICIAL HEAT',
    tone: '공식 기록 경기',
    announcerLine: '오늘의 경기 기록을 정돈된 경기장에서 시작합니다.',
  }),
  evening: Object.freeze({
    id: 'evening',
    label: '저녁 모드',
    entrance: '아케이드 입장',
    slogan: 'ㅈㄴ 빠르게, ㅈㄴ 높게, ㅈㄴ 강하게',
    badge: 'AFTER-HOURS ARENA',
    tone: '퇴근 후 키보드 배틀',
    announcerLine: '손가락 예열 끝, 지금부터 진짜 경기입니다.',
  }),
});

export const GAME_GUIDES = Object.freeze({
  'finger-announcer': Object.freeze({
    title: '게임 요령',
    editable: true,
    editableKey: 'gameGuides.finger-announcer',
    steps: Object.freeze([
      '경기 시작 후 제시된 문장 3개를 줄 단위로 순서대로 입력합니다.',
      '정확히 완료한 문장 수와 전체 정확도가 점수의 핵심입니다.',
      '오타와 백스페이스는 감점되며, 빠르게 끝낼수록 시간 보너스가 붙습니다.',
      '모두 입력한 뒤 경기 종료를 눌러야 공식 기록으로 저장됩니다.',
    ]),
  }),
  'vision-typing': Object.freeze({
    title: '게임 요령',
    editable: true,
    editableKey: 'gameGuides.vision-typing',
    steps: Object.freeze([
      '한국어/영어 문구가 중앙, 이동, 회전, 동시 등장 방식으로 잠깐 나타납니다.',
      '문구가 사라진 뒤 기억한 내용을 그대로 입력하고 Enter를 누릅니다.',
      '정답 수, 평균 반응속도, 최대 콤보가 점수에 반영됩니다.',
      '오답은 콤보를 끊고 감점되므로 보이는 그대로 입력하는 것이 중요합니다.',
    ]),
  }),
  'mosquito-hunt': Object.freeze({
    title: '게임 요령',
    editable: true,
    editableKey: 'gameGuides.mosquito-hunt',
    steps: Object.freeze([
      '모기는 랜덤 방향과 속도로 날아다니다가 2-5초 간격으로 잠시 앉습니다.',
      '마우스를 클릭하면 파리채가 내려치며, 앉은 모기를 맞혀야 성공입니다.',
      '성공 클릭과 빠른 반응속도는 점수로 더해집니다.',
      '날아가는 모기나 빈 공간을 누르면 헛클릭/실패로 감점됩니다.',
    ]),
  }),
  'typing-relay-400': Object.freeze({
    title: '게임 요령',
    editable: true,
    editableKey: 'gameGuides.typing-relay-400',
    steps: Object.freeze([
      '4개 구간 문장을 1주자부터 앵커까지 순서대로 정확히 입력합니다.',
      '각 구간을 정확히 입력하면 다음 주자에게 바통이 전달됩니다.',
      '완료 구간 수와 전체 완주 시간이 점수 집계에 반영됩니다.',
      '오타가 있는 제출은 바통 드롭으로 기록되고 감점되며 같은 구간을 다시 입력합니다.',
    ]),
  }),
});

export const GAMES = Object.freeze([
  Object.freeze({
    id: 'finger-announcer',
    guide: GAME_GUIDES['finger-announcer'],
    name: '핑거운서',
    shortName: 'FINGER',
    path: '#game/finger-announcer',
    status: GAME_STATUSES.ACTIVE,
    category: '타이핑',
    morningTitle: '정확한 발음과 입력의 공식 종목',
    eveningTitle: '손가락 중계석에서 벌어지는 과장된 배틀',
    metric: '정확도 + 속도',
    stage: '1인용 오픈',
  }),
  Object.freeze({
    id: 'vision-typing',
    guide: GAME_GUIDES['vision-typing'],
    name: '동체시력 타이핑',
    shortName: 'VISION',
    path: '#game/vision-typing',
    status: GAME_STATUSES.ACTIVE,
    category: '기억 입력',
    morningTitle: '짧게 나타난 단어를 기록하는 집중 경기',
    eveningTitle: '스쳐 지나간 단어를 붙잡는 반응 배틀',
    metric: '정답 + 반응속도',
    stage: '1인용 오픈',
  }),
  Object.freeze({
    id: 'mosquito-hunt',
    guide: GAME_GUIDES['mosquito-hunt'],
    name: '모기잡기',
    shortName: 'CLICK',
    path: '#game/mosquito-hunt',
    status: GAME_STATUSES.ACTIVE,
    category: '마우스 반응',
    morningTitle: '착지 순간을 판정하는 반응속도 경기',
    eveningTitle: '키보드 옆 불청객을 잡는 클릭 아레나',
    metric: '성공 클릭 + 헛클릭',
    stage: '1인용 오픈',
  }),
  Object.freeze({
    id: 'typing-relay-400',
    guide: GAME_GUIDES['typing-relay-400'],
    name: '400m 타이핑 계주',
    shortName: 'RELAY',
    path: '#game/typing-relay-400',
    status: GAME_STATUSES.ACTIVE,
    category: '릴레이',
    morningTitle: '문장을 이어 달리는 팀 기록 경기',
    eveningTitle: '바통 놓치면 모두가 보는 릴레이 난장',
    metric: '완주 시간 + 바통 드롭',
    stage: '1인용 오픈',
  }),
]);

export function resolveMode(modeId) {
  return STADIUM_MODES[modeId] ?? STADIUM_MODES.morning;
}

export function getGameById(gameId) {
  return GAMES.find((game) => game.id === gameId) ?? null;
}

export function listGameRoutes() {
  return GAMES.map((game) => game.path);
}

export function getPortalModel(modeId = 'morning') {
  const mode = resolveMode(modeId);
  return {
    mode,
    games: GAMES.map((game) => ({
      ...game,
      displayTitle: mode.id === 'evening' ? game.eveningTitle : game.morningTitle,
      actionLabel: game.status === GAME_STATUSES.ACTIVE ? '경기장 입장' : '준비 중',
      isEnterable: game.status === GAME_STATUSES.ACTIVE,
    })),
  };
}
