// Application entry point: wires modules together, syncs with backend API, and runs the fixed-timestep loop

import { FIXED_DT, MAX_FRAME_DELTA } from './constants.js';
import { createStorage } from './storage.js';
import { createApiClient } from './api.js';
import { createSoundEngine } from './sound.js';
import { createGameLogic } from './state.js';
import { createRenderer } from './renderer.js';
import { queryDomElements, createUI } from './ui.js';
import { initInputHandlers } from './input.js';

const dom = queryDomElements();
const storage = createStorage();
const api = createApiClient();
const sound = createSoundEngine(storage);

const motionMediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let prefersReducedMotion = motionMediaQuery.matches;
const getReducedMotion = () => prefersReducedMotion;

const renderMetrics = {
  cssSize: 480,
  cellSize: 24,
  dpr: Math.min(window.devicePixelRatio || 1, 3)
};

let ui = null;

async function syncScoreToBackend(payload) {
  const result = await api.submitScore(payload);
  if (result.ok && result.data) {
    game.applyRemoteScoreData(result.data);
  } else {
    game.markBackendOffline();
  }
}

const game = createGameLogic({
  storage,
  sound,
  renderMetrics,
  getReducedMotion,
  callbacks: {
    onHudChange: (animate) => ui?.syncHud(animate),
    onOverlayChange: () => ui?.updateOverlays(),
    onPauseChange: () => ui?.syncPauseIcon(),
    onDifficultyChange: () => ui?.syncDifficultyButtons(),
    onSyncChange: (online) => ui?.syncBackendStatus(online),
    onShakeChange: (ox, oy) => ui?.applyShake(ox, oy),
    onGameFinished: (payload) => { syncScoreToBackend(payload); }
  }
});

ui = createUI({
  dom,
  state: game.state,
  sound,
  getCurrentSpeed: game.getCurrentSpeed,
  getReducedMotion
});

const renderer = createRenderer({
  canvas: dom.canvas,
  stageWrap: dom.stageWrap,
  renderMetrics,
  state: game.state,
  getStepInterval: game.getStepInterval,
  getReducedMotion,
  onResizeRatio: game.scaleActiveEffects
});

initInputHandlers({
  dom,
  state: game.state,
  sound,
  game,
  ui,
  renderer,
  motionMediaQuery,
  onReducedMotionChange: (val) => { prefersReducedMotion = val; }
});

// Fixed-timestep requestAnimationFrame loop with sub-frame glide interpolation
let lastFrameTime = 0;
let accumulator = 0;

function gameLoop(timestamp) {
  if (!lastFrameTime) {
    lastFrameTime = timestamp;
  }
  const deltaMs = Math.min(MAX_FRAME_DELTA, Math.max(0, timestamp - lastFrameTime));
  lastFrameTime = timestamp;

  if (game.state.mode === 'paused') {
    accumulator = 0;
  } else {
    accumulator += deltaMs;
    while (accumulator >= FIXED_DT) {
      game.updateGame(FIXED_DT);
      accumulator -= FIXED_DT;
    }
  }

  renderer.renderGame(game.state.mode === 'playing' ? accumulator : 0);
  window.requestAnimationFrame(gameLoop);
}

async function hydrateRemoteScores() {
  const result = await api.fetchScores();
  if (result.ok && result.data) {
    game.applyRemoteScoreData(result.data);
  } else {
    game.markBackendOffline();
  }
}

function init() {
  ui.syncDifficultyButtons();
  ui.syncMuteIcon();
  ui.syncPauseIcon();
  ui.syncBackendStatus(false);
  game.resetGameState('start');
  renderer.resizeCanvas();
  hydrateRemoteScores();
  window.requestAnimationFrame(gameLoop);
}

init();
