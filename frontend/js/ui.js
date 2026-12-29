// DOM HUD, glass overlays, icons, leaderboard lists, and screen shake transform sync

import { DIFFICULTIES } from './constants.js';

export function queryDomElements() {
  return {
    stageWrap: document.getElementById('stageWrap'),
    boardFrame: document.getElementById('boardFrame'),
    canvas: document.getElementById('gameCanvas'),
    syncBadge: document.getElementById('syncBadge'),
    hudScore: document.getElementById('hudScore'),
    hudBest: document.getElementById('hudBest'),
    hudBestLabel: document.getElementById('hudBestLabel'),
    hudSpeed: document.getElementById('hudSpeed'),
    pauseBtn: document.getElementById('pauseBtn'),
    pauseIcon: document.getElementById('pauseIcon'),
    muteBtn: document.getElementById('muteBtn'),
    soundIcon: document.getElementById('soundIcon'),
    startOverlay: document.getElementById('startOverlay'),
    pauseOverlay: document.getElementById('pauseOverlay'),
    gameOverOverlay: document.getElementById('gameOverOverlay'),
    playerNameInput: document.getElementById('playerNameInput'),
    startLeaderboardBox: document.getElementById('startLeaderboardBox'),
    startBoardTitle: document.getElementById('startBoardTitle'),
    startLeaderboardList: document.getElementById('startLeaderboardList'),
    overLeaderboardBox: document.getElementById('overLeaderboardBox'),
    overBoardTitle: document.getElementById('overBoardTitle'),
    overLeaderboardList: document.getElementById('overLeaderboardList'),
    startBtn: document.getElementById('startBtn'),
    resumeBtn: document.getElementById('resumeBtn'),
    pauseRestartBtn: document.getElementById('pauseRestartBtn'),
    restartBtn: document.getElementById('restartBtn'),
    pauseScore: document.getElementById('pauseScore'),
    pauseBest: document.getElementById('pauseBest'),
    pauseBestLabel: document.getElementById('pauseBestLabel'),
    finalScore: document.getElementById('finalScore'),
    finalBest: document.getElementById('finalBest'),
    finalBestLabel: document.getElementById('finalBestLabel'),
    gameOverTitle: document.getElementById('gameOverTitle'),
    gameOverReason: document.getElementById('gameOverReason'),
    recordBadge: document.getElementById('recordBadge'),
    diffButtons: Array.from(document.querySelectorAll('.diff-btn')),
    dpadButtons: Array.from(document.querySelectorAll('.dpad-btn'))
  };
}

export function createUI({ dom, state, sound, getCurrentSpeed, getReducedMotion }) {
  function setOverlayVisibility(el, visible) {
    el.classList.toggle('visible', visible);
    el.setAttribute('aria-hidden', String(!visible));
  }

  function renderLeaderboardInto(boxEl, titleEl, listEl) {
    const cfg = DIFFICULTIES[state.difficulty];
    const entries = (state.leaderboards[state.difficulty] || []).slice(0, 5);
    titleEl.textContent = `Top Scores · ${cfg.label}`;

    // Show leaderboard cleanly when backend is online or entries exist
    boxEl.classList.toggle('hidden', !state.backendOnline && entries.length === 0);
    listEl.innerHTML = '';

    if (entries.length === 0) {
      const emptyItem = document.createElement('li');
      emptyItem.className = 'leaderboard-empty';
      emptyItem.textContent = 'No scores recorded yet. Set the first record!';
      listEl.appendChild(emptyItem);
      return;
    }

    entries.forEach((entry, index) => {
      const li = document.createElement('li');
      li.className = 'leaderboard-item';

      const rank = document.createElement('span');
      rank.className = 'leaderboard-rank';
      rank.textContent = `#${index + 1}`;

      const name = document.createElement('span');
      name.className = 'leaderboard-name';
      name.textContent = entry.playerName || 'Player';

      const score = document.createElement('span');
      score.className = 'leaderboard-score';
      score.textContent = String(entry.score);

      li.append(rank, name, score);
      listEl.appendChild(li);
    });
  }

  function syncDifficultyButtons() {
    dom.diffButtons.forEach((btn) => {
      const isActive = btn.dataset.diff === state.difficulty;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-checked', String(isActive));
    });
  }

  function syncHud(animateScore = false) {
    const cfg = DIFFICULTIES[state.difficulty];
    const best = state.highScores[state.difficulty];
    const speedMult = getCurrentSpeed() / cfg.baseSpeed;

    dom.hudScore.textContent = String(state.score);
    dom.hudBest.textContent = String(best);
    dom.hudBestLabel.textContent = `Best · ${cfg.shortLabel}`;
    dom.hudSpeed.textContent = `${speedMult.toFixed(1)}×`;

    if (animateScore && !getReducedMotion()) {
      dom.hudScore.classList.remove('score-pop');
      void dom.hudScore.offsetWidth;
      dom.hudScore.classList.add('score-pop');
      setTimeout(() => dom.hudScore.classList.remove('score-pop'), 160);
    }
  }

  function syncPauseIcon() {
    const canPause = state.mode === 'playing' || state.mode === 'paused';
    dom.pauseBtn.disabled = !canPause;
    if (state.mode === 'paused') {
      dom.pauseIcon.innerHTML = '<polygon points="6 4 20 12 6 20 6 4"></polygon>';
      dom.pauseBtn.setAttribute('aria-label', 'Resume game');
    } else {
      dom.pauseIcon.innerHTML =
        '<rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect>';
      dom.pauseBtn.setAttribute('aria-label', 'Pause game');
    }
  }

  function syncMuteIcon() {
    const muted = sound.isMuted();
    dom.muteBtn.setAttribute('aria-pressed', String(muted));
    if (muted) {
      dom.soundIcon.innerHTML =
        '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>' +
        '<line x1="23" y1="9" x2="17" y2="15"></line>' +
        '<line x1="17" y1="9" x2="23" y2="15"></line>';
    } else {
      dom.soundIcon.innerHTML =
        '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>' +
        '<path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>' +
        '<path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>';
    }
  }

  function syncBackendStatus(online) {
    dom.syncBadge.textContent = online ? 'Synced' : 'Local';
    dom.syncBadge.classList.toggle('online', online);
    dom.syncBadge.title = online
      ? 'Connected to Neon Snake backend leaderboard'
      : 'Running in offline local storage mode';
  }

  function applyShake(offsetX, offsetY) {
    if (offsetX === 0 && offsetY === 0) {
      dom.boardFrame.style.transform = '';
    } else {
      dom.boardFrame.style.transform = `translate3d(${offsetX.toFixed(1)}px, ${offsetY.toFixed(1)}px, 0)`;
    }
  }

  function updateOverlays() {
    const cfg = DIFFICULTIES[state.difficulty];
    const best = state.highScores[state.difficulty];

    setOverlayVisibility(dom.startOverlay, state.mode === 'start');
    setOverlayVisibility(dom.pauseOverlay, state.mode === 'paused');
    setOverlayVisibility(dom.gameOverOverlay, state.mode === 'gameover');

    if (state.mode === 'start') {
      if (dom.playerNameInput && dom.playerNameInput.value !== state.playerName) {
        dom.playerNameInput.value = state.playerName;
      }
      renderLeaderboardInto(dom.startLeaderboardBox, dom.startBoardTitle, dom.startLeaderboardList);
    }

    if (state.mode === 'paused') {
      dom.pauseScore.textContent = String(state.score);
      dom.pauseBest.textContent = String(best);
      dom.pauseBestLabel.textContent = `Best (${cfg.label})`;
    }

    if (state.mode === 'gameover') {
      dom.gameOverTitle.textContent = state.boardCleared ? 'BOARD CLEARED!' : 'GAME OVER';
      dom.gameOverTitle.classList.toggle('danger', !state.boardCleared);
      dom.gameOverReason.textContent = state.gameOverReason;
      dom.finalScore.textContent = String(state.score);
      dom.finalBest.textContent = String(best);
      dom.finalBestLabel.textContent = `Best (${cfg.label})`;
      dom.recordBadge.classList.toggle('hidden', !state.newRecord || state.score === 0);
      syncDifficultyButtons();
      renderLeaderboardInto(dom.overLeaderboardBox, dom.overBoardTitle, dom.overLeaderboardList);
    }
  }

  return {
    syncDifficultyButtons,
    syncHud,
    syncPauseIcon,
    syncMuteIcon,
    syncBackendStatus,
    applyShake,
    updateOverlays
  };
}
