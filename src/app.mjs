import { GAME_STATUSES, getGameById, getPortalModel, resolveMode } from './stadium-data.mjs?v=20260624-final-results';
import {
  FINGER_SENTENCES,
  RELAY_LEGS,
  calculateFingerAnnouncerResult,
  calculateMosquitoHuntResult,
  calculateTypingRelayResult,
  calculateVisionTypingResult,
  createVisionRoundQueue,
} from './game-results.mjs?v=20260624-final-results';
import { bindCompositionTracker, shouldSubmitOnEnter } from './input-utils.mjs?v=20260624-final-results';
import { createRecordStore } from './record-store.mjs?v=20260624-final-results';
import { createRoomStore, normalizeRoomCode } from './room-store.mjs?v=20260624-final-results';
import {
  createSettingsStore,
  formatDisplayModesText,
  formatGuideStepsText,
  formatSentencesText,
  formatVisionPromptsText,
  parseDisplayModesText,
  parseGuideStepsText,
  parseSentencesText,
  parseVisionPromptsText,
} from './game-settings.mjs?v=20260624-final-results';
import {
  createMosquitoFlightPlan,
  decideMosquitoClickResult,
  getNextMosquitoState,
  moveFlyingMosquito,
} from './mosquito-engine.mjs?v=20260624-final-results';

const MODE_STORAGE_KEY = 'keyboard-stadium-mode';
const PLAYER_STORAGE_KEY = 'keyboard-stadium-player';
const VISION_SHOW_MS = 900;
const VISION_NEXT_DELAY_MS = 650;
const app = document.querySelector('#app');
const recordStore = createRecordStore(localStorage);
const roomStore = createRoomStore(localStorage);
const settingsStore = createSettingsStore(localStorage);
let currentMode = resolveMode(localStorage.getItem(MODE_STORAGE_KEY)).id;
let activeVisionSession = null;
let activeRelaySession = null;
let activeMosquitoSession = null;
let activeRoomTimer = null;

function setMode(modeId) {
  currentMode = resolveMode(modeId).id;
  localStorage.setItem(MODE_STORAGE_KEY, currentMode);
  render();
}

function getHashGameId() {
  const match = window.location.hash.match(/^#game\/(.+)$/);
  return match ? match[1] : null;
}

function isAdminRoute() {
  return window.location.hash === '#admin';
}

function isMultiplayerRoute() {
  return window.location.hash === '#multiplayer' || window.location.hash.startsWith('#room/');
}

function getHashRoomCode() {
  const match = window.location.hash.match(/^#room\/(.+)$/);
  return match ? normalizeRoomCode(match[1]) : null;
}

function getRuntimeSettings() {
  return settingsStore.getSettings();
}

function getConfiguredGame(game, settings = getRuntimeSettings()) {
  const savedGuide = settings.guides[game.id] ?? game.guide;
  return {
    ...game,
    guide: {
      ...game.guide,
      title: savedGuide.title,
      steps: savedGuide.steps,
      editable: true,
      editableKey: `gameGuides.${game.id}`,
    },
  };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function formatDuration(duration) {
  return `${(duration / 1000).toFixed(1)}초`;
}

function formatCountdown(startAt) {
  const remaining = Math.max(0, Date.parse(startAt) - Date.now());
  return String(Math.ceil(remaining / 1000)).padStart(2, '0');
}

function trimDecimal(value) {
  return Number(value).toFixed(1).replace(/\.0$/, '');
}

function savePlayerName(playerName) {
  localStorage.setItem(PLAYER_STORAGE_KEY, playerName.trim() || '참가자');
}

function getSavedPlayerName() {
  return localStorage.getItem(PLAYER_STORAGE_KEY) ?? '대표님';
}

function bindModeButtons() {
  app.querySelectorAll('[data-mode]').forEach((button) => {
    button.addEventListener('click', () => setMode(button.dataset.mode));
  });
}

function renderModeButton(mode, activeModeId) {
  const isActive = mode.id === activeModeId;
  return `<button class="mode-pill" type="button" data-mode="${mode.id}" aria-pressed="${isActive}">${mode.label}</button>`;
}

function renderTopbar(model) {
  return `
    <header class="topbar" aria-label="Keyboard Stadium">
      <a class="brand" href="#">
        <span class="brand-mark">KS</span>
        <span>Keyboard Stadium</span>
      </a>
      <nav class="mode-switch" aria-label="경기장 모드">
        ${renderModeButton(resolveMode('morning'), model.mode.id)}
        ${renderModeButton(resolveMode('evening'), model.mode.id)}
      </nav>
      <div class="topbar-actions">
        <a class="admin-link" href="#multiplayer">팀전 대기실</a>
        <a class="admin-link" href="#admin">관리자 설정</a>
      </div>
    </header>
  `;
}

function renderGameCard(game) {
  const stateClass = game.status === GAME_STATUSES.ACTIVE ? 'is-active' : 'is-ready';
  const href = game.isEnterable ? game.path : '#';
  const disabled = game.isEnterable ? '' : 'aria-disabled="true" tabindex="-1"';

  return `
    <a class="game-panel ${stateClass}" href="${href}" ${disabled} data-game-id="${game.id}">
      <span class="game-code">${game.shortName}</span>
      <span class="game-status">${game.stage}</span>
      <strong>${game.name}</strong>
      <span class="game-title">${game.displayTitle}</span>
      <span class="game-meta">${game.category} · ${game.metric}</span>
      <span class="game-action">${game.actionLabel}</span>
    </a>
  `;
}

function renderPortal() {
  const model = getPortalModel(currentMode);
  const openGames = model.games.filter((game) => game.status === GAME_STATUSES.ACTIVE).length;
  document.documentElement.dataset.mode = model.mode.id;

  app.innerHTML = `
    <main class="stadium-shell portal-shell">
      ${renderTopbar(model)}

      <section class="scoreboard" aria-labelledby="stadium-title">
        <div class="scoreboard-copy">
          <span class="event-badge">${model.mode.badge}</span>
          <h1 id="stadium-title">Keyboard Stadium</h1>
          <p class="slogan">${model.mode.slogan}</p>
          <p class="announcer">${model.mode.announcerLine}</p>
          <div class="score-row" aria-label="현재 경기 정보">
            <span><strong>04</strong> 종목</span>
            <span><strong>${String(openGames).padStart(2, '0')}</strong> 오픈</span>
            <span><strong>NO</strong> Broadcast</span>
          </div>
        </div>
        <div class="stadium-visual" aria-hidden="true">
          <div class="light-rig"></div>
          <div class="track-board">
            <span>K</span><span>E</span><span>Y</span><span>S</span>
          </div>
          <div class="field-lines"></div>
        </div>
      </section>

      <section class="game-grid" aria-label="오늘의 경기">
        ${model.games.map(renderGameCard).join('')}
      </section>
    </main>
  `;

  bindModeButtons();
}

function renderMultiplayerLobby(message = '') {
  const model = getPortalModel(currentMode);
  const activeGames = model.games.filter((game) => game.status === GAME_STATUSES.ACTIVE);
  const rooms = roomStore.listRooms().slice(0, 6);
  document.documentElement.dataset.mode = model.mode.id;

  app.innerHTML = `
    <main class="stadium-shell multiplayer-shell">
      ${renderTopbar(model)}
      <section class="multiplayer-board" aria-labelledby="multiplayer-title">
        <div class="multiplayer-heading">
          <div>
            <a class="back-link" href="#">← 경기 목록</a>
            <span class="event-badge">TEAM COMPETITION</span>
            <h1 id="multiplayer-title">팀전 대기실</h1>
            <p>방을 만들고 참가자를 모으는 첫 번째 멀티플레이 단계입니다.</p>
          </div>
          <div class="competition-mark" aria-hidden="true">ROOM<br />CODE</div>
        </div>
        ${message ? `<p class="admin-message" role="status">${escapeHtml(message)}</p>` : ''}
        <div class="multiplayer-grid">
          <form class="multiplayer-panel" data-create-room-form>
            <h2>방 만들기</h2>
            <label class="admin-field">
              <span>방장 이름</span>
              <input name="hostName" type="text" value="${escapeHtml(getSavedPlayerName())}" maxlength="16" />
            </label>
            <label class="admin-field">
              <span>경기 종목</span>
              <select name="gameType">
                ${activeGames.map((game) => `<option value="${game.id}">${escapeHtml(game.name)}</option>`).join('')}
              </select>
            </label>
            <button class="primary-action" type="submit">방 생성</button>
          </form>

          <form class="multiplayer-panel" data-join-room-form>
            <h2>코드로 입장</h2>
            <label class="admin-field">
              <span>참가자 이름</span>
              <input name="playerName" type="text" value="${escapeHtml(getSavedPlayerName())}" maxlength="16" />
            </label>
            <label class="admin-field">
              <span>방 코드</span>
              <input name="code" type="text" placeholder="AB12" maxlength="8" />
            </label>
            <button class="secondary-action" type="submit">입장</button>
          </form>

          <section class="multiplayer-panel recent-rooms" aria-label="최근 생성 방">
            <h2>최근 방</h2>
            ${rooms.length === 0 ? '<p class="empty-board">아직 생성된 방이 없습니다.</p>' : `
              <ol class="room-list">
                ${rooms.map((room) => renderRoomListItem(room, model)).join('')}
              </ol>
            `}
          </section>
        </div>
      </section>
    </main>
  `;

  bindModeButtons();
  bindMultiplayerLobby();
}

function renderRoomListItem(room, model) {
  const game = model.games.find((item) => item.id === room.gameType) ?? getGameById(room.gameType);
  return `
    <li>
      <a href="#room/${escapeHtml(room.code)}">
        <span class="room-code">${escapeHtml(room.code)}</span>
        <strong>${escapeHtml(game?.name ?? room.gameType)}</strong>
        <small>${room.players.length}명 대기 중</small>
      </a>
    </li>
  `;
}

function bindMultiplayerLobby() {
  const createForm = app.querySelector('[data-create-room-form]');
  const joinForm = app.querySelector('[data-join-room-form]');

  createForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(createForm);
    const hostName = stringField(formData, 'hostName', getSavedPlayerName());
    savePlayerName(hostName);
    const room = roomStore.createRoom({
      gameType: String(formData.get('gameType') ?? 'finger-announcer'),
      hostName,
    });
    window.location.hash = `#room/${room.code}`;
  });

  joinForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(joinForm);
    const playerName = stringField(formData, 'playerName', getSavedPlayerName());
    savePlayerName(playerName);
    const room = roomStore.joinRoom({
      code: formData.get('code'),
      playerName,
    });

    if (!room) {
      renderMultiplayerLobby('입력한 방 코드를 찾을 수 없습니다.');
      return;
    }

    window.location.hash = `#room/${room.code}`;
  });
}

function renderRoomDetail(roomCode) {
  window.clearInterval(activeRoomTimer);
  activeRoomTimer = null;
  const model = getPortalModel(currentMode);
  const room = roomStore.getRoom(roomCode);
  document.documentElement.dataset.mode = model.mode.id;

  if (!room) {
    renderMultiplayerLobby('방을 찾을 수 없습니다. 코드를 다시 확인해 주세요.');
    return;
  }

  const game = model.games.find((item) => item.id === room.gameType) ?? getGameById(room.gameType);
  const countdownText = room.status === 'COUNTDOWN' ? formatCountdown(room.startAt) : '--';
  const results = room.finalResults ?? room.players;
  app.innerHTML = `
    <main class="stadium-shell multiplayer-shell">
      ${renderTopbar(model)}
      <section class="multiplayer-board room-board" aria-labelledby="room-title">
        <div class="multiplayer-heading">
          <div>
            <a class="back-link" href="#multiplayer">← 팀전 대기실</a>
            <span class="event-badge">${escapeHtml(room.status)}</span>
            <h1 id="room-title">${escapeHtml(room.code)}</h1>
            <p>${room.status === 'FINISHED' ? '최종 결과가 확정되었습니다.' : `${escapeHtml(game?.name ?? room.gameType)} 참가자를 모으는 중입니다.`}</p>
          </div>
          <div class="room-code-card">
            <span>${room.status === 'FINISHED' ? 'WINNER' : '입장 코드'}</span>
            <strong>${room.status === 'FINISHED' ? escapeHtml(results[0]?.name ?? '-') : escapeHtml(room.code)}</strong>
          </div>
        </div>
        ${room.status === 'FINISHED' ? renderFinalResults(room, results) : ''}
        <div class="room-layout">
          <section class="multiplayer-panel">
            <h2>참가자</h2>
            <ol class="player-waiting-list">
              ${room.players.map((player, index) => `
                <li>
                  <span>#${String(index + 1).padStart(2, '0')}</span>
                  <strong>${escapeHtml(player.name)}</strong>
                  <small>${player.isHost ? '방장' : '참가자'} · ${player.status}</small>
                </li>
              `).join('')}
            </ol>
          </section>
          <section class="multiplayer-panel live-ranking-panel">
            <h2>실시간 순위</h2>
            <ol class="live-ranking-list" data-room-ranking>
              ${room.players.map(renderRoomRankingItem).join('')}
            </ol>
          </section>
          <section class="multiplayer-panel room-control-panel">
            <h2>경기 준비</h2>
            <div class="mini-readout">
              <span><strong>종목</strong>${escapeHtml(game?.shortName ?? room.gameType)}</span>
              <span><strong>상태</strong>${escapeHtml(room.status)}</span>
              <span><strong>인원</strong>${room.players.length}명</span>
              <span><strong>${room.status === 'FINISHED' ? '종료 시간' : '시작 시간'}</strong>${formatRoomTime(room.status === 'FINISHED' ? room.finishedAt : room.startAt)}</span>
            </div>
            <div class="countdown-display ${room.status === 'COUNTDOWN' ? 'is-active' : ''}" aria-live="polite">
              <span>START IN</span>
              <strong data-room-countdown>${countdownText}</strong>
            </div>
            ${renderRoomAction(room)}
            ${renderSyncDemoForm(room)}
            <p>${renderRoomStatusCopy(room)}</p>
          </section>
        </div>
      </section>
    </main>
  `;

  bindModeButtons();
  bindRoomDetail(room);
}

function renderRoomRankingItem(player) {
  return `
    <li>
      <span class="rank">${player.rank ?? '-'}</span>
      <strong>${escapeHtml(player.name)}</strong>
      <small>${player.score ?? 0}점 · ${player.progress ?? 0}%</small>
      <div class="progress-meter" aria-label="${escapeHtml(player.name)} 진행률">
        <i style="width: ${Math.min(100, Math.max(0, player.progress ?? 0))}%"></i>
      </div>
    </li>
  `;
}

function renderFinalResults(room, results) {
  const podium = results.slice(0, 3);
  return `
    <section class="final-results" aria-label="최종 결과">
      <div class="final-summary">
        <span class="event-badge">FINAL RESULT</span>
        <h2>${escapeHtml(podium[0]?.name ?? '결과 없음')}</h2>
        <p>${formatRoomTime(room.finishedAt)} 확정 · ${results.length}명 참가</p>
      </div>
      <ol class="podium-list">
        ${podium.map((player) => `
          <li class="podium-rank-${player.rank}">
            <span>#${player.rank}</span>
            <strong>${escapeHtml(player.name)}</strong>
            <small>${player.score ?? 0}점 · ${player.progress ?? 0}%</small>
          </li>
        `).join('')}
      </ol>
      <ol class="final-table">
        ${results.map((player) => `
          <li>
            <span>#${player.rank}</span>
            <strong>${escapeHtml(player.name)}</strong>
            <small>${player.score ?? 0}점</small>
            <small>${player.progress ?? 0}%</small>
          </li>
        `).join('')}
      </ol>
    </section>
  `;
}

function formatRoomTime(value) {
  return value ? escapeHtml(new Date(value).toLocaleTimeString('ko-KR')) : '대기 중';
}

function renderRoomAction(room) {
  if (room.status === 'WAITING') {
    return '<button class="primary-action" type="button" data-room-start>5초 카운트다운 시작</button>';
  }

  if (room.status === 'COUNTDOWN') {
    return '<button class="secondary-action" type="button" disabled>경기 시작 대기 중</button>';
  }

  if (room.status === 'PLAYING') {
    return '<button class="primary-action" type="button" data-room-finish>경기 종료 및 결과 확정</button>';
  }

  return '<button class="secondary-action" type="button" disabled>경기 종료</button>';
}

function renderSyncDemoForm(room) {
  if (room.status !== 'PLAYING') {
    return '';
  }

  const firstPlayer = room.players[0];
  return `
    <form class="sync-demo-form" data-sync-demo-form>
      <label class="admin-field">
        <span>동기화 대상</span>
        <select name="playerName">
          ${room.players.map((player) => `<option value="${escapeHtml(player.name)}">${escapeHtml(player.name)}</option>`).join('')}
        </select>
      </label>
      <div class="sync-demo-actions">
        <button class="secondary-action" type="submit" data-sync-step="progress">진행률 +25</button>
        <button class="secondary-action" type="submit" data-sync-step="score">점수 +100</button>
      </div>
      <input name="score" type="hidden" value="${firstPlayer?.score ?? 0}" />
      <input name="progress" type="hidden" value="${firstPlayer?.progress ?? 0}" />
    </form>
  `;
}

function renderRoomStatusCopy(room) {
  if (room.status === 'WAITING') {
    return '방장이 시작 버튼을 누르면 모든 참가자가 같은 시작 시간을 기준으로 카운트다운을 봅니다.';
  }

  if (room.status === 'COUNTDOWN') {
    return '저장된 시작 시간을 기준으로 카운트다운 중입니다. 시간이 지나면 PLAYING 상태로 전환됩니다.';
  }

  if (room.status === 'PLAYING') {
    return '경기가 시작된 상태입니다. 점수와 진행률을 확인한 뒤 결과를 확정할 수 있습니다.';
  }

  return '경기가 종료된 방입니다.';
}

function bindRoomDetail(room) {
  const startButton = app.querySelector('[data-room-start]');
  const finishButton = app.querySelector('[data-room-finish]');
  const countdown = app.querySelector('[data-room-countdown]');
  const syncForm = app.querySelector('[data-sync-demo-form]');

  startButton?.addEventListener('click', () => {
    const scheduledRoom = roomStore.scheduleRoomStart({ code: room.code, countdownMs: 5_000 });
    renderRoomDetail(scheduledRoom.code);
  });

  finishButton?.addEventListener('click', () => {
    const finishedRoom = roomStore.finishRoom({ code: room.code });
    renderRoomDetail(finishedRoom.code);
  });

  syncForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    const submitter = event.submitter;
    const formData = new FormData(syncForm);
    const playerName = String(formData.get('playerName') ?? '');
    const player = room.players.find((item) => item.name === playerName);
    const scoreStep = submitter?.dataset.syncStep === 'score' ? 100 : 0;
    const progressStep = submitter?.dataset.syncStep === 'progress' ? 25 : 0;
    roomStore.updatePlayerProgress({
      code: room.code,
      playerName,
      score: (player?.score ?? 0) + scoreStep,
      progress: (player?.progress ?? 0) + progressStep,
      status: 'playing',
    });
    renderRoomDetail(room.code);
  });

  if (room.status !== 'COUNTDOWN' || !countdown) {
    return;
  }

  activeRoomTimer = window.setInterval(() => {
    const freshRoom = roomStore.getRoom(room.code);
    if (freshRoom.status !== 'COUNTDOWN') {
      window.clearInterval(activeRoomTimer);
      activeRoomTimer = null;
      renderRoomDetail(room.code);
      return;
    }
    countdown.textContent = formatCountdown(freshRoom.startAt);
  }, 250);
}

function renderAdminSettings(message = '') {
  const model = getPortalModel(currentMode);
  const settings = getRuntimeSettings();
  document.documentElement.dataset.mode = model.mode.id;

  app.innerHTML = `
    <main class="stadium-shell admin-shell">
      ${renderTopbar(model)}
      <section class="admin-board" aria-labelledby="admin-title">
        <div class="admin-heading">
          <div>
            <a class="back-link" href="#">← 경기 목록</a>
            <span class="event-badge">ADMIN CONTROL</span>
            <h1 id="admin-title">관리자 설정</h1>
            <p>저장한 설정은 이 브라우저에 보관되고, 각 게임 화면에서 즉시 반영됩니다.</p>
          </div>
          <div class="admin-actions">
            <button class="secondary-action" type="button" data-admin-reset>기본값 복원</button>
            <button class="primary-action" type="submit" form="admin-settings-form">설정 저장</button>
          </div>
        </div>
        ${message ? `<p class="admin-message" role="status">${escapeHtml(message)}</p>` : ''}
        <form class="admin-form" id="admin-settings-form">
          <section class="admin-section">
            <h2>게임별 요령 문구</h2>
            <div class="guide-editor-grid">
              ${model.games.map((game) => {
                const guide = settings.guides[game.id];
                return `
                  <label class="admin-field">
                    <span>${escapeHtml(game.name)}</span>
                    <input name="guideTitle.${game.id}" type="text" value="${escapeHtml(guide.title)}" />
                    <textarea name="guideSteps.${game.id}" rows="5">${escapeHtml(formatGuideStepsText(guide.steps))}</textarea>
                  </label>
                `;
              }).join('')}
            </div>
          </section>

          <section class="admin-section two-column-admin">
            <div>
              <h2>핑거운서</h2>
              <label class="admin-field">
                <span>출제 문장</span>
                <textarea name="finger.sentences" rows="6">${escapeHtml(formatSentencesText(settings.finger.sentences))}</textarea>
              </label>
              ${renderNumberFields('finger.scoring', settings.finger.scoring, [
                ['completedSentence', '완성 문장 점수'],
                ['accuracy', '정확도 1% 점수'],
                ['speedBonusWindowMs', '속도 보너스 기준(ms)'],
                ['speedBonusPerSecond', '초당 보너스'],
                ['typoPenalty', '오타 감점'],
                ['backspacePenalty', '백스페이스 감점'],
              ])}
            </div>
            <div>
              <h2>동체시력</h2>
              <label class="admin-field">
                <span>단어/문구 목록 (문구|ko 또는 문구|en)</span>
                <textarea name="vision.prompts" rows="6">${escapeHtml(formatVisionPromptsText(settings.vision.prompts))}</textarea>
              </label>
              <label class="admin-field">
                <span>등장 방식</span>
                <textarea name="vision.displayModes" rows="4">${escapeHtml(formatDisplayModesText(settings.vision.displayModes))}</textarea>
              </label>
              <label class="admin-field">
                <span>라운드 수</span>
                <input name="vision.roundCount" type="number" min="1" value="${settings.vision.roundCount}" />
              </label>
              ${renderNumberFields('vision.scoring', settings.vision.scoring, [
                ['correct', '정답 점수'],
                ['combo', '최대 콤보 점수'],
                ['speedBaseMs', '반응 보너스 기준(ms)'],
                ['speedDivisor', '반응 보너스 나눗값'],
                ['wrongPenalty', '오답 감점'],
              ])}
            </div>
          </section>

          <section class="admin-section two-column-admin">
            <div>
              <h2>모기잡기</h2>
              <div class="admin-number-grid">
                <label class="admin-field">
                  <span>제한시간(초)</span>
                  <input name="mosquito.durationSec" type="number" min="5" value="${Math.round(settings.mosquito.durationMs / 1000)}" />
                </label>
                <label class="admin-field">
                  <span>착지 최소(초)</span>
                  <input name="mosquito.landingMinSec" type="number" min="1" step="0.1" value="${settings.mosquito.landingMinMs / 1000}" />
                </label>
                <label class="admin-field">
                  <span>착지 최대(초)</span>
                  <input name="mosquito.landingMaxSec" type="number" min="1" step="0.1" value="${settings.mosquito.landingMaxMs / 1000}" />
                </label>
              </div>
              ${renderNumberFields('mosquito.scoring', settings.mosquito.scoring, [
                ['hit', '성공 클릭 점수'],
                ['missPenalty', '헛클릭 감점'],
                ['escapedPenalty', '도망 감점'],
                ['reactionBaseMs', '반응 보너스 기준(ms)'],
                ['reactionDivisor', '반응 보너스 나눗값'],
              ])}
            </div>
            <div>
              <h2>400m 계주</h2>
              <label class="admin-field">
                <span>구간 문장</span>
                <textarea name="relay.legs" rows="6">${escapeHtml(formatSentencesText(settings.relay.legs))}</textarea>
              </label>
              ${renderNumberFields('relay.scoring', settings.relay.scoring, [
                ['finishedLeg', '완주 구간 점수'],
                ['speedBaseMs', '속도 보너스 기준(ms)'],
                ['speedDivisor', '속도 보너스 나눗값'],
                ['batonDropPenalty', '바통 드롭 감점'],
              ])}
            </div>
          </section>
        </form>
      </section>
    </main>
  `;

  bindModeButtons();
  bindAdminSettings();
}

function renderNumberFields(prefix, values, labels) {
  return `
    <div class="admin-number-grid">
      ${labels.map(([key, label]) => `
        <label class="admin-field">
          <span>${escapeHtml(label)}</span>
          <input name="${prefix}.${key}" type="number" min="0" value="${escapeHtml(values[key])}" />
        </label>
      `).join('')}
    </div>
  `;
}

function bindAdminSettings() {
  const form = app.querySelector('#admin-settings-form');
  const resetButton = app.querySelector('[data-admin-reset]');

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    settingsStore.saveSettings(readSettingsForm(new FormData(form)));
    renderAdminSettings('설정을 저장했습니다. 게임 화면으로 이동하면 바로 반영됩니다.');
  });

  resetButton.addEventListener('click', () => {
    if (!window.confirm('관리자 설정을 기본값으로 되돌릴까요?')) {
      return;
    }
    settingsStore.resetSettings();
    renderAdminSettings('기본 설정으로 되돌렸습니다.');
  });
}

function readSettingsForm(formData) {
  const current = getRuntimeSettings();
  const guides = Object.fromEntries(Object.keys(current.guides).map((gameId) => [
    gameId,
    {
      title: stringField(formData, `guideTitle.${gameId}`, current.guides[gameId].title),
      steps: parseGuideStepsText(formData.get(`guideSteps.${gameId}`)),
    },
  ]));

  return {
    guides,
    finger: {
      sentences: parseSentencesText(formData.get('finger.sentences')),
      scoring: readScoringFields(formData, 'finger.scoring', current.finger.scoring),
    },
    vision: {
      prompts: parseVisionPromptsText(formData.get('vision.prompts')),
      displayModes: parseDisplayModesText(formData.get('vision.displayModes')),
      roundCount: numberField(formData, 'vision.roundCount', current.vision.roundCount),
      scoring: readScoringFields(formData, 'vision.scoring', current.vision.scoring),
    },
    mosquito: {
      durationMs: numberField(formData, 'mosquito.durationSec', current.mosquito.durationMs / 1000) * 1000,
      landingMinMs: numberField(formData, 'mosquito.landingMinSec', current.mosquito.landingMinMs / 1000) * 1000,
      landingMaxMs: numberField(formData, 'mosquito.landingMaxSec', current.mosquito.landingMaxMs / 1000) * 1000,
      scoring: readScoringFields(formData, 'mosquito.scoring', current.mosquito.scoring),
    },
    relay: {
      legs: parseSentencesText(formData.get('relay.legs')),
      scoring: readScoringFields(formData, 'relay.scoring', current.relay.scoring),
    },
  };
}

function readScoringFields(formData, prefix, fallback) {
  return Object.fromEntries(Object.keys(fallback).map((key) => [
    key,
    numberField(formData, `${prefix}.${key}`, fallback[key]),
  ]));
}

function stringField(formData, key, fallback) {
  const value = String(formData.get(key) ?? '').trim();
  return value || fallback;
}

function numberField(formData, key, fallback) {
  const value = Number(formData.get(key));
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function renderLeaderboard(gameType) {
  const records = recordStore.getLeaderboard(gameType, 5);

  if (records.length === 0) {
    return '<p class="empty-board">아직 공식 기록이 없습니다.</p>';
  }

  return `
    <ol class="leaderboard-list">
      ${records.map((record) => `
        <li>
          <span class="rank">#${record.rank}</span>
          <strong>${escapeHtml(record.playerName)}</strong>
          <span>${record.score}점</span>
          <small>${formatDuration(record.duration)}</small>
        </li>
      `).join('')}
    </ol>
  `;
}

function getPossessiveName(playerName) {
  const name = String(playerName ?? '').trim() || '참가자';
  return name.endsWith('님') ? name : `${name}님`;
}

function renderResultPanel(record) {
  if (!record) {
    return '';
  }

  const detailRows = Object.entries(record.detail)
    .map(([key, value]) => `<span><strong>${escapeHtml(toKoreanLabel(key))}</strong>${escapeHtml(value)}</span>`)
    .join('');

  return `
    <section class="result-panel" aria-live="polite">
      <span class="event-badge">기록 저장</span>
      <h2>${record.score}점</h2>
      <p>${escapeHtml(getPossessiveName(record.playerName))} 기록이 리더보드에 반영됐습니다.</p>
      <div class="mini-readout">${detailRows}</div>
    </section>
  `;
}

function toKoreanLabel(key) {
  const labels = {
    completedSentences: '완료 문장',
    typoCount: '오타',
    backspaceCount: '백스페이스',
    accuracy: '정확도',
    totalSentences: '전체 문장',
    correctCount: '정답',
    wrongCount: '오답',
    maxCombo: '최대 콤보',
    totalRounds: '전체 라운드',
    finishedLegs: '완료 구간',
    batonDrops: '바통 드롭',
    legTimes: '구간 기록',
    totalLegs: '전체 구간',
    hits: '성공 클릭',
    misses: '헛클릭',
    escaped: '실패',
    averageReactionTime: '평균 반응',
  };
  return labels[key] ?? key;
}

function renderGameGuide(game) {
  if (!game.guide) {
    return '';
  }

  return `
    <aside class="game-guide" aria-label="${escapeHtml(game.name)} 게임 요령" data-editable-key="${escapeHtml(game.guide.editableKey)}">
      <div class="guide-head">
        <span>${escapeHtml(game.guide.title)}</span>
        <small>관리자 수정 예정</small>
      </div>
      <ol>
        ${game.guide.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join('')}
      </ol>
    </aside>
  `;
}

function renderGameFrame(model, game, body) {
  document.documentElement.dataset.mode = model.mode.id;
  app.innerHTML = `
    <main class="stadium-shell detail-shell competition-shell">
      ${renderTopbar(model)}
      <section class="event-tunnel play-tunnel competition-tunnel" aria-labelledby="game-title">
        <div class="competition-heading">
          <div class="game-title-block">
            <a class="back-link" href="#">← 경기 목록</a>
            <span class="event-badge">${model.mode.tone}</span>
            <h1 id="game-title">${game.name}</h1>
            <p>${game.displayTitle}</p>
          </div>
          ${renderGameGuide(game)}
          <div class="competition-mark" aria-hidden="true">LIVE<br />MATCH</div>
        </div>
        ${body}
      </section>
    </main>
  `;
  bindModeButtons();
}

function renderFingerGame(model, game, resultRecord = null) {
  const fingerSettings = getRuntimeSettings().finger;
  const sentences = fingerSettings.sentences;
  const body = `
    <div class="play-layout">
      <section class="game-console" aria-label="핑거운서 플레이">
        <div class="player-row">
          <label>참가자 이름<input class="player-name" type="text" value="${escapeHtml(getSavedPlayerName())}" maxlength="16" /></label>
          <button class="primary-action" type="button" data-finger-start>경기 시작</button>
        </div>
        <div class="sentence-board">
          ${sentences.map((sentence, index) => `<p><span>${index + 1}</span>${escapeHtml(sentence)}</p>`).join('')}
        </div>
        <textarea class="finger-input" rows="5" placeholder="경기 시작 후 문장을 줄 단위로 입력하세요." disabled></textarea>
        <div class="game-readout live-readout">
          <span><strong data-finger-time>0.0초</strong>진행 시간</span>
          <span><strong data-finger-backspace>0</strong>백스페이스</span>
          <span><strong>${sentences.length}</strong>문장</span>
        </div>
        <div class="action-row">
          <button class="secondary-action" type="button" data-finger-finish disabled>경기 종료</button>
          <button class="secondary-action" type="button" data-finger-retry>다시 준비</button>
        </div>
      </section>
      <aside class="records-panel" aria-label="핑거운서 리더보드">
        ${renderResultPanel(resultRecord)}
        <h2>공식 기록</h2>
        ${renderLeaderboard(game.id)}
      </aside>
    </div>
  `;

  renderGameFrame(model, game, body);
  bindFingerGame(model, game);
}

function bindFingerGame(model, game) {
  const fingerSettings = getRuntimeSettings().finger;
  const sentences = fingerSettings.sentences;
  const playerInput = app.querySelector('.player-name');
  const textarea = app.querySelector('.finger-input');
  const startButton = app.querySelector('[data-finger-start]');
  const finishButton = app.querySelector('[data-finger-finish]');
  const retryButton = app.querySelector('[data-finger-retry]');
  const timeReadout = app.querySelector('[data-finger-time]');
  const backspaceReadout = app.querySelector('[data-finger-backspace]');
  let startedAt = 0;
  let backspaceCount = 0;
  let timer = null;

  startButton.addEventListener('click', () => {
    savePlayerName(playerInput.value);
    startedAt = Date.now();
    backspaceCount = 0;
    textarea.value = '';
    textarea.disabled = false;
    finishButton.disabled = false;
    startButton.disabled = true;
    backspaceReadout.textContent = '0';
    textarea.focus();
    timer = window.setInterval(() => {
      timeReadout.textContent = formatDuration(Date.now() - startedAt);
    }, 100);
  });

  textarea.addEventListener('keydown', (event) => {
    if (event.key === 'Backspace' && startedAt > 0) {
      backspaceCount += 1;
      backspaceReadout.textContent = String(backspaceCount);
    }
  });

  finishButton.addEventListener('click', () => {
    if (startedAt === 0) {
      return;
    }
    window.clearInterval(timer);
    const record = calculateFingerAnnouncerResult({
      playerName: playerInput.value,
      targetSentences: sentences,
      typedText: textarea.value,
      backspaceCount,
      duration: Date.now() - startedAt,
      scoring: fingerSettings.scoring,
    });
    const savedRecord = recordStore.saveRecord(record);
    renderFingerGame(model, game, savedRecord);
  });

  retryButton.addEventListener('click', () => renderFingerGame(model, game));
}

function renderVisionGame(model, game, resultRecord = null) {
  const visionSettings = getRuntimeSettings().vision;
  const body = `
    <div class="competition-layout vision-competition">
      <aside class="competition-sidebar" aria-label="동체시력 타이핑 상태 패널">
        <section class="side-card player-row">
          <label>참가자 이름<input class="player-name" type="text" value="${escapeHtml(getSavedPlayerName())}" maxlength="16" /></label>
          <button class="primary-action" type="button" data-vision-start>경기 시작</button>
        </section>
        <section class="side-card game-readout live-readout vision-readout">
          <span><strong data-vision-round>0/${visionSettings.roundCount}</strong>라운드</span>
          <span><strong data-vision-correct>0</strong>정답</span>
          <span><strong data-vision-wrong>0</strong>오답</span>
          <span><strong data-vision-combo>0</strong>콤보</span>
          <span><strong data-vision-time>0.0초</strong>진행 시간</span>
        </section>
        <section class="side-card action-row">
          <button class="secondary-action" type="button" data-vision-finish disabled>경기 종료</button>
          <button class="secondary-action" type="button" data-vision-retry>다시 준비</button>
        </section>
        <aside class="records-panel" aria-label="동체시력 타이핑 리더보드">
          ${renderResultPanel(resultRecord)}
          <h2>공식 기록</h2>
          ${renderLeaderboard(game.id)}
        </aside>
      </aside>
      <section class="game-stage vision-stage" aria-label="동체시력 타이핑 플레이">
        <div class="vision-arena">
          <div class="vision-display is-waiting" data-vision-display data-vision-mode="center">
            <span class="vision-crosshair" aria-hidden="true"></span>
            <strong data-vision-word>READY</strong>
          </div>
          <div class="vision-input-row">
            <input class="vision-input" data-vision-input type="text" autocomplete="off" spellcheck="false" placeholder="단어가 사라진 뒤 입력하고 Enter" disabled />
            <button class="primary-action" type="button" data-vision-submit disabled>제출</button>
          </div>
          <p class="vision-feedback" data-vision-feedback>시작하면 단어가 잠깐 나타납니다.</p>
        </div>
      </section>
    </div>
  `;

  renderGameFrame(model, game, body);
  bindVisionGame(model, game);
}

function bindVisionGame(model, game) {
  const visionSettings = getRuntimeSettings().vision;
  const playerInput = app.querySelector('.player-name');
  const startButton = app.querySelector('[data-vision-start]');
  const finishButton = app.querySelector('[data-vision-finish]');
  const retryButton = app.querySelector('[data-vision-retry]');
  const submitButton = app.querySelector('[data-vision-submit]');
  const input = app.querySelector('[data-vision-input]');
  const display = app.querySelector('[data-vision-display]');
  const wordReadout = app.querySelector('[data-vision-word]');
  const feedback = app.querySelector('[data-vision-feedback]');
  const roundReadout = app.querySelector('[data-vision-round]');
  const correctReadout = app.querySelector('[data-vision-correct]');
  const wrongReadout = app.querySelector('[data-vision-wrong]');
  const comboReadout = app.querySelector('[data-vision-combo]');
  const timeReadout = app.querySelector('[data-vision-time]');
  bindCompositionTracker(input);

  function renderVisionPrompt(text, displayMode) {
    wordReadout.replaceChildren();
    wordReadout.className = displayMode === 'dual' ? 'vision-words is-dual' : 'vision-words';

    if (displayMode !== 'dual') {
      wordReadout.textContent = text;
      return;
    }

    const parts = text.includes(' ') ? text.split(/\s+/) : [text, text];
    const first = document.createElement('span');
    const second = document.createElement('span');
    first.textContent = parts.slice(0, Math.ceil(parts.length / 2)).join(' ');
    second.textContent = parts.slice(Math.ceil(parts.length / 2)).join(' ') || text;
    wordReadout.append(first, document.createTextNode(' '), second);
  }

  function updateVisionReadout() {
    if (!activeVisionSession) {
      return;
    }

    roundReadout.textContent = `${Math.min(activeVisionSession.roundIndex + 1, activeVisionSession.words.length)}/${activeVisionSession.words.length}`;
    correctReadout.textContent = String(activeVisionSession.correctCount);
    wrongReadout.textContent = String(activeVisionSession.wrongCount);
    comboReadout.textContent = String(activeVisionSession.currentCombo);
    timeReadout.textContent = formatDuration(Date.now() - activeVisionSession.startedAt);
  }

  function setInputReady(isReady) {
    input.disabled = !isReady;
    submitButton.disabled = !isReady;
    activeVisionSession.accepting = isReady;
    if (isReady) {
      input.focus();
    }
  }

  function finishVisionGame() {
    if (!activeVisionSession?.running) {
      return;
    }

    activeVisionSession.running = false;
    window.clearTimeout(activeVisionSession.roundTimer);
    window.clearInterval(activeVisionSession.clockTimer);
    const record = calculateVisionTypingResult({
      playerName: playerInput.value,
      rounds: activeVisionSession.rounds,
      duration: Date.now() - activeVisionSession.startedAt,
      scoring: visionSettings.scoring,
    });
    const savedRecord = recordStore.saveRecord(record);
    renderVisionGame(model, game, savedRecord);
  }

  function startVisionRound() {
    if (!activeVisionSession?.running) {
      return;
    }

    if (activeVisionSession.roundIndex >= activeVisionSession.words.length) {
      finishVisionGame();
      return;
    }

    const targetPrompt = activeVisionSession.words[activeVisionSession.roundIndex];
    activeVisionSession.currentWord = targetPrompt.text;
    activeVisionSession.currentDisplayMode = targetPrompt.displayMode;
    activeVisionSession.shownAt = Date.now();
    input.value = '';
    setInputReady(false);
    display.classList.remove('is-waiting', 'is-hidden', 'is-showing');
    display.classList.add('is-showing');
    display.dataset.visionMode = targetPrompt.displayMode;
    renderVisionPrompt(targetPrompt.text, targetPrompt.displayMode);
    feedback.textContent = '보고 기억하세요.';
    updateVisionReadout();

    activeVisionSession.roundTimer = window.setTimeout(() => {
      if (!activeVisionSession?.running) {
        return;
      }
      display.classList.remove('is-showing');
      display.classList.add('is-hidden');
      wordReadout.className = 'vision-words';
      wordReadout.textContent = 'TYPE';
      feedback.textContent = '이제 입력하세요.';
      setInputReady(true);
    }, VISION_SHOW_MS);
  }

  function submitVisionAnswer() {
    if (!activeVisionSession?.running || !activeVisionSession.accepting) {
      return;
    }

    const typedWord = input.value;
    const responseTime = Date.now() - activeVisionSession.shownAt;
    const isCorrect = typedWord.trim().toLowerCase() === activeVisionSession.currentWord.toLowerCase();
    activeVisionSession.rounds.push({
      targetWord: activeVisionSession.currentWord,
      typedWord,
      responseTime,
    });

    if (isCorrect) {
      activeVisionSession.correctCount += 1;
      activeVisionSession.currentCombo += 1;
      activeVisionSession.maxCombo = Math.max(activeVisionSession.maxCombo, activeVisionSession.currentCombo);
      feedback.textContent = '정답입니다. 다음 라운드 준비.';
    } else {
      activeVisionSession.wrongCount += 1;
      activeVisionSession.currentCombo = 0;
      feedback.textContent = `오답입니다. 정답은 ${activeVisionSession.currentWord}`;
    }

    activeVisionSession.roundIndex += 1;
    setInputReady(false);
    updateVisionReadout();
    activeVisionSession.roundTimer = window.setTimeout(startVisionRound, VISION_NEXT_DELAY_MS);
  }

  startButton.addEventListener('click', () => {
    savePlayerName(playerInput.value);
    activeVisionSession = {
      running: true,
      accepting: false,
      startedAt: Date.now(),
      roundIndex: 0,
      correctCount: 0,
      wrongCount: 0,
      currentCombo: 0,
      maxCombo: 0,
      shownAt: 0,
      currentWord: '',
      currentDisplayMode: 'center',
      words: createVisionRoundQueue({
        roundCount: visionSettings.roundCount,
        prompts: visionSettings.prompts,
        displayModes: visionSettings.displayModes,
      }),
      rounds: [],
      roundTimer: null,
      clockTimer: null,
    };
    startButton.disabled = true;
    finishButton.disabled = false;
    activeVisionSession.clockTimer = window.setInterval(updateVisionReadout, 100);
    startVisionRound();
  });

  input.addEventListener('keydown', (event) => {
    if (shouldSubmitOnEnter(event)) {
      submitVisionAnswer();
    }
  });

  submitButton.addEventListener('click', submitVisionAnswer);
  finishButton.addEventListener('click', finishVisionGame);
  retryButton.addEventListener('click', () => {
    window.clearTimeout(activeVisionSession?.roundTimer);
    window.clearInterval(activeVisionSession?.clockTimer);
    renderVisionGame(model, game);
  });
}

function renderRelayLegCards(legs = RELAY_LEGS, currentLegIndex = 0, completedLegs = []) {
  return legs.map((sentence, index) => {
    const isDone = completedLegs[index];
    const isCurrent = index === currentLegIndex && !isDone;
    const state = isDone ? 'is-done' : isCurrent ? 'is-current' : 'is-waiting';
    return `
      <li class="relay-leg ${state}">
        <span>${index + 1}주자</span>
        <strong>${escapeHtml(sentence)}</strong>
      </li>
    `;
  }).join('');
}

function renderRelayGame(model, game, resultRecord = null) {
  const relaySettings = getRuntimeSettings().relay;
  const body = `
    <div class="competition-layout relay-competition">
      <aside class="competition-sidebar" aria-label="400m 타이핑 계주 상태 패널">
        <section class="side-card player-row">
          <label>참가자 이름<input class="player-name" type="text" value="${escapeHtml(getSavedPlayerName())}" maxlength="16" /></label>
          <button class="primary-action" type="button" data-relay-start>계주 시작</button>
        </section>
        <section class="side-card game-readout live-readout relay-readout">
          <span><strong data-relay-leg>0/${relaySettings.legs.length}</strong>구간</span>
          <span><strong data-relay-drops>0</strong>바통 드롭</span>
          <span><strong data-relay-finished>0</strong>완료</span>
          <span><strong data-relay-time>0.0초</strong>진행 시간</span>
        </section>
        <section class="side-card action-row">
          <button class="secondary-action" type="button" data-relay-finish disabled>경기 종료</button>
          <button class="secondary-action" type="button" data-relay-retry>다시 준비</button>
        </section>
        <aside class="records-panel" aria-label="400m 타이핑 계주 리더보드">
          ${renderResultPanel(resultRecord)}
          <h2>공식 기록</h2>
          ${renderLeaderboard(game.id)}
        </aside>
      </aside>
      <section class="game-stage relay-stage" aria-label="400m 타이핑 계주 플레이">
        <div class="relay-arena">
          <ol class="relay-track" data-relay-track>
            ${renderRelayLegCards(relaySettings.legs)}
          </ol>
          <div class="relay-target">
            <span data-relay-runner>READY</span>
            <strong data-relay-sentence>계주 시작 버튼을 눌러 첫 번째 주자를 출발시키세요.</strong>
          </div>
          <div class="relay-input-row">
            <input class="relay-input" data-relay-input type="text" autocomplete="off" spellcheck="false" placeholder="현재 구간 문장을 정확히 입력하고 Enter" disabled />
            <button class="primary-action" type="button" data-relay-submit disabled>바통 전달</button>
          </div>
          <p class="relay-feedback" data-relay-feedback>오타가 있으면 바통 드롭으로 기록됩니다.</p>
        </div>
      </section>
    </div>
  `;

  renderGameFrame(model, game, body);
  bindRelayGame(model, game);
}

function bindRelayGame(model, game) {
  const relaySettings = getRuntimeSettings().relay;
  const relayLegs = relaySettings.legs;
  const playerInput = app.querySelector('.player-name');
  const startButton = app.querySelector('[data-relay-start]');
  const finishButton = app.querySelector('[data-relay-finish]');
  const retryButton = app.querySelector('[data-relay-retry]');
  const submitButton = app.querySelector('[data-relay-submit]');
  const input = app.querySelector('[data-relay-input]');
  const track = app.querySelector('[data-relay-track]');
  const runnerReadout = app.querySelector('[data-relay-runner]');
  const sentenceReadout = app.querySelector('[data-relay-sentence]');
  const feedback = app.querySelector('[data-relay-feedback]');
  const legReadout = app.querySelector('[data-relay-leg]');
  const dropReadout = app.querySelector('[data-relay-drops]');
  const finishedReadout = app.querySelector('[data-relay-finished]');
  const timeReadout = app.querySelector('[data-relay-time]');
  bindCompositionTracker(input);

  function updateRelayReadout() {
    if (!activeRelaySession) {
      return;
    }

    legReadout.textContent = `${Math.min(activeRelaySession.currentLegIndex + 1, relayLegs.length)}/${relayLegs.length}`;
    dropReadout.textContent = String(activeRelaySession.batonDrops);
    finishedReadout.textContent = String(activeRelaySession.legs.length);
    timeReadout.textContent = formatDuration(Date.now() - activeRelaySession.startedAt);
    track.innerHTML = renderRelayLegCards(relayLegs, activeRelaySession.currentLegIndex, activeRelaySession.completedLegs);
  }

  function paintRelayTarget() {
    const sentence = relayLegs[activeRelaySession.currentLegIndex];
    runnerReadout.textContent = `${activeRelaySession.currentLegIndex + 1}주자`;
    sentenceReadout.textContent = sentence;
    input.value = '';
    input.disabled = false;
    submitButton.disabled = false;
    input.focus();
    updateRelayReadout();
  }

  function finishRelayGame() {
    if (!activeRelaySession?.running) {
      return;
    }

    activeRelaySession.running = false;
    window.clearInterval(activeRelaySession.clockTimer);
    const record = calculateTypingRelayResult({
      playerName: playerInput.value,
      legs: activeRelaySession.legs,
      duration: Date.now() - activeRelaySession.startedAt,
      scoring: relaySettings.scoring,
    });
    const savedRecord = recordStore.saveRecord(record);
    renderRelayGame(model, game, savedRecord);
  }

  function submitRelayLeg() {
    if (!activeRelaySession?.running) {
      return;
    }

    const targetSentence = relayLegs[activeRelaySession.currentLegIndex];
    const typedSentence = input.value.trimEnd();

    if (typedSentence !== targetSentence) {
      activeRelaySession.batonDrops += 1;
      activeRelaySession.currentLegDrops += 1;
      feedback.textContent = '바통 드롭입니다. 문장을 다시 정확히 입력하세요.';
      input.select();
      updateRelayReadout();
      return;
    }

    const now = Date.now();
    activeRelaySession.legs.push({
      targetSentence,
      typedSentence,
      duration: now - activeRelaySession.legStartedAt,
      batonDrops: activeRelaySession.currentLegDrops,
    });
    activeRelaySession.completedLegs[activeRelaySession.currentLegIndex] = true;
    activeRelaySession.currentLegIndex += 1;
    activeRelaySession.currentLegDrops = 0;
    feedback.textContent = '바통 전달 성공.';

    if (activeRelaySession.currentLegIndex >= relayLegs.length) {
      finishRelayGame();
      return;
    }

    activeRelaySession.legStartedAt = now;
    paintRelayTarget();
  }

  startButton.addEventListener('click', () => {
    savePlayerName(playerInput.value);
    activeRelaySession = {
      running: true,
      startedAt: Date.now(),
      legStartedAt: Date.now(),
      currentLegIndex: 0,
      currentLegDrops: 0,
      batonDrops: 0,
      completedLegs: Array(relayLegs.length).fill(false),
      legs: [],
      clockTimer: null,
    };
    startButton.disabled = true;
    finishButton.disabled = false;
    activeRelaySession.clockTimer = window.setInterval(updateRelayReadout, 100);
    paintRelayTarget();
  });

  input.addEventListener('keydown', (event) => {
    if (shouldSubmitOnEnter(event)) {
      submitRelayLeg();
    }
  });

  submitButton.addEventListener('click', submitRelayLeg);
  finishButton.addEventListener('click', finishRelayGame);
  retryButton.addEventListener('click', () => {
    window.clearInterval(activeRelaySession?.clockTimer);
    renderRelayGame(model, game);
  });
}

function renderMosquitoGame(model, game, resultRecord = null) {
  const mosquitoSettings = getRuntimeSettings().mosquito;
  const mosquitoDurationSeconds = Math.round(mosquitoSettings.durationMs / 1000);
  const landingMinSeconds = trimDecimal(mosquitoSettings.landingMinMs / 1000);
  const landingMaxSeconds = trimDecimal(mosquitoSettings.landingMaxMs / 1000);
  const body = `
    <div class="competition-layout mosquito-competition">
      <aside class="competition-sidebar" aria-label="모기잡기 상태 패널">
        <section class="side-card player-row">
          <label>참가자 이름<input class="player-name" type="text" value="${escapeHtml(getSavedPlayerName())}" maxlength="16" /></label>
          <button class="primary-action" type="button" data-mosquito-start>${mosquitoDurationSeconds}초 경기 시작</button>
        </section>
        <section class="side-card game-readout live-readout mosquito-readout">
          <span><strong data-mosquito-time>${formatDuration(mosquitoSettings.durationMs)}</strong>남은 시간</span>
          <span><strong data-mosquito-hits>0</strong>성공 클릭</span>
          <span><strong data-mosquito-misses>0</strong>헛클릭</span>
          <span><strong data-mosquito-escaped>0</strong>놓침</span>
        </section>
        <section class="side-card action-row">
          <button class="secondary-action" type="button" data-mosquito-finish disabled>경기 종료</button>
          <button class="secondary-action" type="button" data-mosquito-retry>다시 준비</button>
        </section>
        <aside class="records-panel" aria-label="모기잡기 리더보드">
          ${renderResultPanel(resultRecord)}
          <h2>랭킹 전광판</h2>
          ${renderLeaderboard(game.id)}
        </aside>
      </aside>
      <section class="game-stage mosquito-stage" aria-label="모기잡기 플레이">
        <div class="mosquito-arena office-arena" data-mosquito-arena>
          <span class="arena-hint">모기는 날아다니다 ${landingMinSeconds}~${landingMaxSeconds}초마다 앉습니다. 앉았을 때만 잡으세요.</span>
          <div class="office-window" aria-hidden="true"></div>
          <div class="office-desk" aria-hidden="true"></div>
          <div class="office-monitor" aria-hidden="true"></div>
          <div class="coffee-cup" aria-hidden="true"></div>
        </div>
      </section>
    </div>
  `;

  renderGameFrame(model, game, body);
  bindMosquitoGame(model, game);
}
function bindMosquitoGame(model, game) {
  const mosquitoSettings = getRuntimeSettings().mosquito;
  const playerInput = app.querySelector('.player-name');
  const startButton = app.querySelector('[data-mosquito-start]');
  const finishButton = app.querySelector('[data-mosquito-finish]');
  const retryButton = app.querySelector('[data-mosquito-retry]');
  const arena = app.querySelector('[data-mosquito-arena]');
  const timeReadout = app.querySelector('[data-mosquito-time]');
  const hitReadout = app.querySelector('[data-mosquito-hits]');
  const missReadout = app.querySelector('[data-mosquito-misses]');
  const escapedReadout = app.querySelector('[data-mosquito-escaped]');

  function getArenaBounds() {
    const rect = arena.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  }

  function updateReadout() {
    hitReadout.textContent = String(activeMosquitoSession.hits);
    missReadout.textContent = String(activeMosquitoSession.misses);
    escapedReadout.textContent = String(activeMosquitoSession.escaped);
    const remaining = Math.max(0, activeMosquitoSession.endsAt - Date.now());
    timeReadout.textContent = formatDuration(remaining);
  }

  function createMosquitoElement() {
    const target = document.createElement('button');
    target.type = 'button';
    target.className = 'mosquito-target is-flying';
    target.setAttribute('aria-label', '날아다니는 모기');
    target.innerHTML = `
      <svg class="mosquito-image" viewBox="0 0 120 88" role="img" aria-label="모기 이미지">
        <ellipse class="wing wing-left" cx="40" cy="30" rx="28" ry="14" />
        <ellipse class="wing wing-right" cx="78" cy="30" rx="28" ry="14" />
        <ellipse class="body" cx="62" cy="48" rx="26" ry="14" />
        <circle class="head" cx="92" cy="45" r="9" />
        <path class="proboscis" d="M100 44 L116 38" />
        <path class="leg" d="M48 56 L28 76" />
        <path class="leg" d="M60 60 L54 84" />
        <path class="leg" d="M76 56 L96 78" />
      </svg>
    `;
    target.addEventListener('click', (event) => {
      event.stopPropagation();
      handleArenaClick(event.clientX, event.clientY, true);
    });
    arena.append(target);
    return target;
  }

  function paintMosquito() {
    const { mosquitoElement, plan } = activeMosquitoSession;
    mosquitoElement.style.left = `${plan.position.x}px`;
    mosquitoElement.style.top = `${plan.position.y}px`;
    mosquitoElement.classList.toggle('is-landed', plan.state === 'landed');
    mosquitoElement.classList.toggle('is-flying', plan.state === 'flying');
    mosquitoElement.setAttribute('aria-label', plan.state === 'landed' ? '앉은 모기' : '날아다니는 모기');
  }

  function showSwatter(clientX, clientY) {
    const rect = arena.getBoundingClientRect();
    const swatter = document.createElement('div');
    swatter.className = 'swatter-swing';
    swatter.style.left = `${clientX - rect.left}px`;
    swatter.style.top = `${clientY - rect.top}px`;
    arena.append(swatter);
    window.setTimeout(() => swatter.remove(), 360);
  }

  function handleArenaClick(clientX, clientY, clickedMosquito) {
    if (!activeMosquitoSession?.running) {
      return;
    }

    showSwatter(clientX, clientY);

    if (decideMosquitoClickResult(activeMosquitoSession.plan, clickedMosquito) === 'hit') {
      activeMosquitoSession.hits += 1;
      activeMosquitoSession.reactionTimes.push(Date.now() - activeMosquitoSession.plan.landedAt);
      activeMosquitoSession.plan = createMosquitoFlightPlan({
        now: Date.now(),
        bounds: getArenaBounds(),
        position: activeMosquitoSession.plan.position,
        landingMinMs: mosquitoSettings.landingMinMs,
        landingMaxMs: mosquitoSettings.landingMaxMs,
      });
      updateReadout();
      paintMosquito();
      return;
    }

    activeMosquitoSession.misses += 1;
    updateReadout();
  }

  function animationTick(now) {
    if (!activeMosquitoSession?.running) {
      return;
    }

    if (Date.now() >= activeMosquitoSession.endsAt) {
      finishGame();
      return;
    }

    const elapsedMs = Math.max(0, now - activeMosquitoSession.lastFrameAt);
    activeMosquitoSession.lastFrameAt = now;
    const beforeState = activeMosquitoSession.plan.state;
    const bounds = getArenaBounds();
    activeMosquitoSession.plan = getNextMosquitoState(activeMosquitoSession.plan, Date.now(), {
      bounds,
      landingMinMs: mosquitoSettings.landingMinMs,
      landingMaxMs: mosquitoSettings.landingMaxMs,
    });

    if (beforeState === 'landed' && activeMosquitoSession.plan.state === 'flying') {
      activeMosquitoSession.escaped += 1;
    }

    activeMosquitoSession.plan = moveFlyingMosquito(activeMosquitoSession.plan, elapsedMs, bounds);
    updateReadout();
    paintMosquito();
    activeMosquitoSession.animationFrame = window.requestAnimationFrame(animationTick);
  }

  function cleanupSession() {
    if (!activeMosquitoSession) {
      return;
    }
    window.cancelAnimationFrame(activeMosquitoSession.animationFrame);
    activeMosquitoSession.mosquitoElement?.remove();
  }

  function finishGame() {
    if (!activeMosquitoSession?.running) {
      return;
    }
    activeMosquitoSession.running = false;
    window.cancelAnimationFrame(activeMosquitoSession.animationFrame);
    const record = calculateMosquitoHuntResult({
      playerName: playerInput.value,
      hits: activeMosquitoSession.hits,
      misses: activeMosquitoSession.misses,
      escaped: activeMosquitoSession.escaped,
      reactionTimes: activeMosquitoSession.reactionTimes,
      duration: Math.min(mosquitoSettings.durationMs, Date.now() - activeMosquitoSession.startedAt),
      scoring: mosquitoSettings.scoring,
    });
    const savedRecord = recordStore.saveRecord(record);
    renderMosquitoGame(model, game, savedRecord);
  }

  startButton.addEventListener('click', () => {
    cleanupSession();
    savePlayerName(playerInput.value);
    const bounds = getArenaBounds();
    activeMosquitoSession = {
      running: true,
      startedAt: Date.now(),
      endsAt: Date.now() + mosquitoSettings.durationMs,
      lastFrameAt: performance.now(),
      hits: 0,
      misses: 0,
      escaped: 0,
      reactionTimes: [],
      animationFrame: null,
      plan: createMosquitoFlightPlan({
        now: Date.now(),
        bounds,
        landingMinMs: mosquitoSettings.landingMinMs,
        landingMaxMs: mosquitoSettings.landingMaxMs,
      }),
      mosquitoElement: null,
    };
    activeMosquitoSession.mosquitoElement = createMosquitoElement();
    startButton.disabled = true;
    finishButton.disabled = false;
    updateReadout();
    paintMosquito();
    activeMosquitoSession.animationFrame = window.requestAnimationFrame(animationTick);
  });

  arena.addEventListener('click', (event) => {
    if (event.target.closest('.mosquito-target')) {
      return;
    }
    handleArenaClick(event.clientX, event.clientY, false);
  });

  finishButton.addEventListener('click', finishGame);
  retryButton.addEventListener('click', () => {
    cleanupSession();
    renderMosquitoGame(model, game);
  });
}
function renderGameDetail(gameId) {
  const model = getPortalModel(currentMode);
  const baseGame = model.games.find((item) => item.id === gameId) ?? getGameById(gameId);
  const game = baseGame ? getConfiguredGame(baseGame) : null;

  if (!game || game.status !== GAME_STATUSES.ACTIVE) {
    window.location.hash = '';
    return;
  }

  if (game.id === 'finger-announcer') {
    renderFingerGame(model, game);
    return;
  }

  if (game.id === 'vision-typing') {
    renderVisionGame(model, game);
    return;
  }

  if (game.id === 'typing-relay-400') {
    renderRelayGame(model, game);
    return;
  }

  if (game.id === 'mosquito-hunt') {
    renderMosquitoGame(model, game);
    return;
  }
}

function render() {
  if (isAdminRoute()) {
    renderAdminSettings();
    return;
  }

  if (isMultiplayerRoute()) {
    const roomCode = getHashRoomCode();
    if (roomCode) {
      renderRoomDetail(roomCode);
      return;
    }
    renderMultiplayerLobby();
    return;
  }

  const gameId = getHashGameId();
  if (gameId) {
    renderGameDetail(gameId);
    return;
  }
  renderPortal();
}

window.addEventListener('hashchange', render);
render();
