// Input bindings: desktop keyboard, mobile swipe gestures, on-screen D-pad, and display observers

import { DIRECTIONS } from './constants.js';

const KEY_DIRECTION_MAP = {
  ArrowUp: DIRECTIONS.up,
  ArrowDown: DIRECTIONS.down,
  ArrowLeft: DIRECTIONS.left,
  ArrowRight: DIRECTIONS.right,
  w: DIRECTIONS.up,
  s: DIRECTIONS.down,
  a: DIRECTIONS.left,
  d: DIRECTIONS.right
};

export function initInputHandlers({
  dom,
  state,
  sound,
  game,
  ui,
  renderer,
  motionMediaQuery,
  onReducedMotionChange
}) {
  function isTypingTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
  }

  function handleKeyDown(event) {
    if (isTypingTarget(event.target)) {
      if (event.key === 'Enter' && state.mode === 'start') {
        event.target.blur();
        game.startGame();
      }
      return;
    }

    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;

    if (key === ' ' || event.code === 'Space') {
      if (state.mode === 'playing' || state.mode === 'paused') {
        event.preventDefault();
        game.togglePause();
      } else if (state.mode === 'start') {
        event.preventDefault();
        game.startGame();
      }
      return;
    }

    if (key === 'Enter') {
      if (state.mode === 'start') {
        event.preventDefault();
        game.startGame();
      } else if (state.mode === 'gameover' && performance.now() - state.gameOverTimestamp > 380) {
        event.preventDefault();
        game.startGame();
      } else if (state.mode === 'paused') {
        event.preventDefault();
        game.togglePause();
      }
      return;
    }

    if (key === 'm') {
      sound.toggleMute();
      ui.syncMuteIcon();
      return;
    }

    const dir = KEY_DIRECTION_MAP[key];
    if (dir) {
      event.preventDefault();
      sound.unlock();
      game.enqueueDirection(dir);
    }
  }

  // Continuous re-anchored touch swipe controls
  const touchState = {
    active: false,
    startX: 0,
    startY: 0,
    threshold: 22
  };

  function handleTouchStart(event) {
    if (event.touches.length === 0) return;
    const touch = event.touches[0];
    touchState.active = true;
    touchState.startX = touch.clientX;
    touchState.startY = touch.clientY;
    sound.unlock();
  }

  function handleTouchMove(event) {
    if (!touchState.active || event.touches.length === 0) return;
    if (state.mode === 'playing') {
      event.preventDefault();
    }

    const touch = event.touches[0];
    const dx = touch.clientX - touchState.startX;
    const dy = touch.clientY - touchState.startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (Math.max(absX, absY) >= touchState.threshold) {
      if (absX > absY) {
        game.enqueueDirection(dx > 0 ? DIRECTIONS.right : DIRECTIONS.left);
      } else {
        game.enqueueDirection(dy > 0 ? DIRECTIONS.down : DIRECTIONS.up);
      }
      touchState.startX = touch.clientX;
      touchState.startY = touch.clientY;
    }
  }

  function handleTouchEnd() {
    touchState.active = false;
  }

  window.addEventListener('keydown', handleKeyDown, { passive: false });

  dom.stageWrap.addEventListener('touchstart', handleTouchStart, { passive: true });
  dom.stageWrap.addEventListener('touchmove', handleTouchMove, { passive: false });
  dom.stageWrap.addEventListener('touchend', handleTouchEnd, { passive: true });
  dom.stageWrap.addEventListener('touchcancel', handleTouchEnd, { passive: true });

  // Player name input persistence
  if (dom.playerNameInput) {
    dom.playerNameInput.addEventListener('input', (event) => {
      game.setPlayerName(event.target.value);
    });
  }

  // Buttons
  dom.startBtn.addEventListener('click', () => {
    dom.startBtn.blur();
    game.startGame();
  });

  dom.resumeBtn.addEventListener('click', () => {
    dom.resumeBtn.blur();
    game.togglePause();
  });

  dom.pauseRestartBtn.addEventListener('click', () => {
    dom.pauseRestartBtn.blur();
    game.startGame();
  });

  dom.restartBtn.addEventListener('click', () => {
    dom.restartBtn.blur();
    game.startGame();
  });

  dom.pauseBtn.addEventListener('click', () => {
    dom.pauseBtn.blur();
    if (state.mode === 'playing' || state.mode === 'paused') {
      game.togglePause();
    }
  });

  dom.muteBtn.addEventListener('click', () => {
    dom.muteBtn.blur();
    sound.toggleMute();
    ui.syncMuteIcon();
  });

  dom.diffButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      btn.blur();
      game.setDifficulty(btn.dataset.diff);
    });
  });

  // Mobile on-screen D-pad buttons (zero-latency pointerdown)
  dom.dpadButtons.forEach((btn) => {
    const dir = DIRECTIONS[btn.dataset.dir];
    const triggerPress = (event) => {
      event.preventDefault();
      sound.unlock();
      btn.classList.add('pressed');
      game.enqueueDirection(dir);
    };
    const releasePress = () => btn.classList.remove('pressed');

    btn.addEventListener('pointerdown', triggerPress);
    btn.addEventListener('pointerup', releasePress);
    btn.addEventListener('pointerleave', releasePress);
    btn.addEventListener('pointercancel', releasePress);
  });

  // Auto-pause when tab goes hidden
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.mode === 'playing') {
      game.togglePause();
    }
  });

  // Live reduced-motion preference listener
  const handleMotionChange = (event) => {
    onReducedMotionChange(event.matches);
    if (event.matches) {
      ui.applyShake(0, 0);
    }
  };
  if (typeof motionMediaQuery.addEventListener === 'function') {
    motionMediaQuery.addEventListener('change', handleMotionChange);
  } else if (typeof motionMediaQuery.addListener === 'function') {
    motionMediaQuery.addListener(handleMotionChange);
  }

  // Live DPR change detection across multi-monitor setups
  let dprQuery = null;
  function watchDprChanges() {
    if (dprQuery && typeof dprQuery.removeEventListener === 'function') {
      dprQuery.removeEventListener('change', onDprChange);
    }
    dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    if (typeof dprQuery.addEventListener === 'function') {
      dprQuery.addEventListener('change', onDprChange, { once: true });
    }
  }
  function onDprChange() {
    renderer.resizeCanvas();
    watchDprChanges();
  }
  watchDprChanges();

  if (typeof ResizeObserver !== 'undefined') {
    const resizeObserver = new ResizeObserver(() => renderer.resizeCanvas());
    resizeObserver.observe(dom.stageWrap);
  }
  window.addEventListener('resize', () => renderer.resizeCanvas());
}
