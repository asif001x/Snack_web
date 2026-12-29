// Core game state and simulation logic (decoupled from DOM rendering & input bindings)

import {
  GRID_SIZE,
  DIRECTIONS,
  DIFFICULTIES,
  BONUS_POINTS,
  POINTS_PER_SPEED_TIER,
  MAX_INPUT_QUEUE
} from './constants.js';

function cloneSegments(segments) {
  return segments.map((seg) => ({ x: seg.x, y: seg.y }));
}

function lerpAngle(current, target, factor) {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * factor;
}

export function createGameLogic({
  storage,
  sound,
  renderMetrics,
  getReducedMotion,
  callbacks = {}
}) {
  const savedDiff = storage.loadDifficulty('medium');
  const initialDiff = Object.prototype.hasOwnProperty.call(DIFFICULTIES, savedDiff)
    ? savedDiff
    : 'medium';

  const state = {
    mode: 'start', // 'start' | 'playing' | 'paused' | 'gameover'
    difficulty: initialDiff,
    playerName: storage.loadPlayerName(),
    highScores: storage.loadHighScores(),
    leaderboards: { easy: [], medium: [], hard: [] },
    backendOnline: false,
    score: 0,
    newRecord: false,
    speedTier: 0,
    segments: [],
    prevSegments: [],
    grewThisTick: true,
    direction: DIRECTIONS.right,
    inputQueue: [],
    headAngle: 0,
    moveTimer: 0,
    food: null,
    bonusFood: null,
    applesUntilBonus: 3,
    particles: [],
    floatingTexts: [],
    shockwave: null,
    shakeTime: 0,
    shakeDuration: 320,
    shakeMagnitude: 0,
    shakeOffsetX: 0,
    shakeOffsetY: 0,
    gameOverFade: 0,
    gameOverTimestamp: 0,
    gameOverReason: '',
    boardCleared: false,
    elapsedMs: 0,
    tonguePhase: 0
  };

  function getCurrentSpeed() {
    const cfg = DIFFICULTIES[state.difficulty];
    return Math.min(cfg.maxSpeed, cfg.baseSpeed + state.speedTier * cfg.speedStep);
  }

  function getStepInterval() {
    return 1000 / getCurrentSpeed();
  }

  function getEmptyCells() {
    const occupied = new Set();
    for (let i = 0; i < state.segments.length; i++) {
      const s = state.segments[i];
      occupied.add(s.y * GRID_SIZE + s.x);
    }
    if (state.food) {
      occupied.add(state.food.y * GRID_SIZE + state.food.x);
    }
    if (state.bonusFood) {
      occupied.add(state.bonusFood.y * GRID_SIZE + state.bonusFood.x);
    }

    const empty = [];
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (!occupied.has(y * GRID_SIZE + x)) {
          empty.push({ x, y });
        }
      }
    }
    return empty;
  }

  function spawnFoodCell() {
    const empty = getEmptyCells();
    if (empty.length === 0) return null;
    return empty[Math.floor(Math.random() * empty.length)];
  }

  function spawnBonusFood() {
    const cell = spawnFoodCell();
    if (!cell) return;
    const duration = DIFFICULTIES[state.difficulty].bonusDurationMs;
    state.bonusFood = {
      x: cell.x,
      y: cell.y,
      remainingMs: duration,
      durationMs: duration
    };
    sound.playBonusSpawn();
  }

  function spawnParticles(gridX, gridY, palette, count) {
    const reduced = getReducedMotion();
    const effectiveCount = reduced ? Math.min(4, count) : count;
    const cx = (gridX + 0.5) * renderMetrics.cellSize;
    const cy = (gridY + 0.5) * renderMetrics.cellSize;

    for (let i = 0; i < effectiveCount; i++) {
      const angle = (Math.PI * 2 * i) / effectiveCount + (Math.random() - 0.5) * 0.45;
      const speed = (reduced ? 0.4 : 1) * (1.2 + Math.random() * 3.4) * (renderMetrics.cellSize / 24);
      state.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: (2.2 + Math.random() * 2.8) * (renderMetrics.cellSize / 24),
        color: palette[i % palette.length],
        life: 0,
        maxLife: 380 + Math.random() * 280,
        shape: i % 3 === 0 ? 'diamond' : 'circle'
      });
    }
  }

  function spawnFloatingText(gridX, gridY, text, color, offsetY = 0) {
    const cell = renderMetrics.cellSize;
    const size = renderMetrics.cssSize;
    const marginX = text.length > 3 ? cell * 2.1 : cell * 0.85;
    const rawX = (gridX + 0.5) * cell;
    const rawY = (gridY + 0.35) * cell + offsetY;
    state.floatingTexts.push({
      x: Math.max(marginX, Math.min(size - marginX, rawX)),
      y: Math.max(cell * 1.15, Math.min(size - cell * 0.6, rawY)),
      text,
      color,
      life: 0,
      maxLife: 880
    });
  }

  function resetGameState(nextMode = 'start') {
    const startX = Math.floor(GRID_SIZE / 2) - 1;
    const startY = Math.floor(GRID_SIZE / 2);

    state.mode = nextMode;
    state.score = 0;
    state.newRecord = false;
    state.speedTier = 0;
    state.segments = [
      { x: startX,     y: startY },
      { x: startX - 1, y: startY },
      { x: startX - 2, y: startY }
    ];
    state.prevSegments = cloneSegments(state.segments);
    state.grewThisTick = true;
    state.direction = DIRECTIONS.right;
    state.inputQueue = [];
    state.headAngle = Math.atan2(state.direction.y, state.direction.x);
    state.moveTimer = 0;
    state.bonusFood = null;
    state.applesUntilBonus = 3;
    state.particles = [];
    state.floatingTexts = [];
    state.shockwave = null;
    state.shakeTime = 0;
    state.shakeMagnitude = 0;
    state.shakeOffsetX = 0;
    state.shakeOffsetY = 0;
    state.gameOverFade = 0;
    state.gameOverReason = '';
    state.boardCleared = false;
    state.food = nextMode === 'start'
      ? { x: startX + 4, y: startY }
      : spawnFoodCell();

    callbacks.onShakeChange?.(0, 0);
    callbacks.onHudChange?.(false);
    callbacks.onPauseChange?.();
    callbacks.onOverlayChange?.();
  }

  function addScore(points, gridX, gridY, isBonus) {
    const prevTier = state.speedTier;
    state.score += points;
    state.speedTier = Math.floor(state.score / POINTS_PER_SPEED_TIER);

    if (state.score > state.highScores[state.difficulty]) {
      state.highScores[state.difficulty] = state.score;
      state.newRecord = true;
      storage.saveHighScores(state.highScores);
    }

    if (isBonus) {
      spawnParticles(gridX, gridY, ['#ffe066', '#ffb703', '#ffffff', '#22ffaa'], 28);
      spawnFloatingText(gridX, gridY, `+${points}`, '#ffe066');
      sound.playBonusEat();
    } else {
      spawnParticles(gridX, gridY, ['#ff2e63', '#ff7597', '#ffffff', '#ffd166'], 18);
      spawnFloatingText(gridX, gridY, `+${points}`, '#22ffaa');
      sound.playEat();
    }

    if (state.speedTier > prevTier) {
      spawnFloatingText(gridX, gridY, 'SPEED UP!', '#00e5ff', -renderMetrics.cellSize * 0.9);
      sound.playSpeedUp();
    }

    callbacks.onHudChange?.(true);
  }

  function triggerGameOver(reason, impactPoint, cleared = false) {
    state.mode = 'gameover';
    state.boardCleared = cleared;
    state.gameOverReason = reason;
    state.gameOverTimestamp = performance.now();
    state.gameOverFade = 0;

    if (!cleared) {
      state.shakeTime = state.shakeDuration;
      state.shakeMagnitude = getReducedMotion() ? 0 : 9;
      if (impactPoint) {
        state.shockwave = {
          x: impactPoint.x * renderMetrics.cellSize,
          y: impactPoint.y * renderMetrics.cellSize,
          life: 0,
          maxLife: 480
        };
        spawnParticles(
          impactPoint.x - 0.5,
          impactPoint.y - 0.5,
          ['#ff2e63', '#ff85a1', '#a855f7', '#ffffff'],
          24
        );
      }
      sound.playGameOver();
    } else {
      sound.playBonusEat();
    }

    callbacks.onHudChange?.(false);
    callbacks.onPauseChange?.();
    callbacks.onOverlayChange?.();

    if (state.score > 0) {
      callbacks.onGameFinished?.({
        playerName: state.playerName,
        score: state.score,
        difficulty: state.difficulty
      });
    }
  }

  // Queue validated direction turns so rapid key presses can never reverse into the snake's body
  function enqueueDirection(dir) {
    if (!dir || state.mode !== 'playing') return;

    const referenceDir = state.inputQueue.length > 0
      ? state.inputQueue[state.inputQueue.length - 1]
      : state.direction;

    if (dir.x === referenceDir.x && dir.y === referenceDir.y) return;
    if (dir.x === -referenceDir.x && dir.y === -referenceDir.y) return;

    if (state.inputQueue.length < MAX_INPUT_QUEUE) {
      state.inputQueue.push(dir);
    } else {
      state.inputQueue[MAX_INPUT_QUEUE - 1] = dir;
    }
  }

  function stepSnake() {
    if (state.inputQueue.length > 0) {
      const nextDir = state.inputQueue.shift();
      if (nextDir.x !== state.direction.x || nextDir.y !== state.direction.y) {
        state.direction = nextDir;
        sound.playTurn();
      }
    }

    const head = state.segments[0];
    const nextHead = {
      x: head.x + state.direction.x,
      y: head.y + state.direction.y
    };

    // Wall collision
    if (
      nextHead.x < 0 ||
      nextHead.x >= GRID_SIZE ||
      nextHead.y < 0 ||
      nextHead.y >= GRID_SIZE
    ) {
      const impact = {
        x: Math.min(GRID_SIZE, Math.max(0, head.x + 0.5 + state.direction.x * 0.5)),
        y: Math.min(GRID_SIZE, Math.max(0, head.y + 0.5 + state.direction.y * 0.5))
      };
      state.moveTimer = getStepInterval();
      triggerGameOver('You crashed into the neon wall.', impact, false);
      return;
    }

    const willEatRegular = state.food && nextHead.x === state.food.x && nextHead.y === state.food.y;
    const willEatBonus = state.bonusFood && nextHead.x === state.bonusFood.x && nextHead.y === state.bonusFood.y;
    const willGrow = Boolean(willEatRegular || willEatBonus);

    // Self-collision (tail cell is safe if it vacates on this tick)
    const checkLimit = willGrow ? state.segments.length : state.segments.length - 1;
    for (let i = 0; i < checkLimit; i++) {
      if (state.segments[i].x === nextHead.x && state.segments[i].y === nextHead.y) {
        const impact = {
          x: (head.x + nextHead.x) * 0.5 + 0.5,
          y: (head.y + nextHead.y) * 0.5 + 0.5
        };
        state.moveTimer = getStepInterval();
        triggerGameOver('You tangled into your own tail.', impact, false);
        return;
      }
    }

    // Advance segments while keeping previous coordinates for smooth gliding
    state.prevSegments = cloneSegments(state.segments);
    state.segments.unshift(nextHead);
    state.grewThisTick = willGrow;
    if (!willGrow) {
      state.segments.pop();
    }

    if (willEatRegular) {
      state.food = null;
      addScore(1, nextHead.x, nextHead.y, false);

      const nextRegular = spawnFoodCell();
      if (!nextRegular && !state.bonusFood) {
        triggerGameOver('Incredible! You filled the entire grid.', null, true);
        return;
      }
      state.food = nextRegular;

      state.applesUntilBonus -= 1;
      if (state.applesUntilBonus <= 0 && !state.bonusFood) {
        spawnBonusFood();
        state.applesUntilBonus = 4 + Math.floor(Math.random() * 3);
      }
    } else if (willEatBonus) {
      state.bonusFood = null;
      addScore(BONUS_POINTS, nextHead.x, nextHead.y, true);
      if (!state.food) {
        state.food = spawnFoodCell();
        if (!state.food) {
          triggerGameOver('Incredible! You filled the entire grid.', null, true);
          return;
        }
      }
    }
  }

  function updateEffects(dt) {
    const reduced = getReducedMotion();

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        state.particles.splice(i, 1);
        continue;
      }
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.x += p.vx;
      p.y += p.vy;
    }

    for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
      const ft = state.floatingTexts[i];
      ft.life += dt;
      if (ft.life >= ft.maxLife) {
        state.floatingTexts.splice(i, 1);
        continue;
      }
      const riseSpeed = reduced ? 0.012 : 0.042;
      ft.y -= dt * riseSpeed * (renderMetrics.cellSize / 24);
    }

    if (state.shockwave) {
      state.shockwave.life += dt;
      if (state.shockwave.life >= state.shockwave.maxLife) {
        state.shockwave = null;
      }
    }

    if (state.shakeTime > 0) {
      state.shakeTime = Math.max(0, state.shakeTime - dt);
      if (state.shakeTime === 0 || reduced) {
        state.shakeOffsetX = 0;
        state.shakeOffsetY = 0;
      } else {
        const intensity = (state.shakeTime / state.shakeDuration) * state.shakeMagnitude;
        state.shakeOffsetX = (Math.random() * 2 - 1) * intensity;
        state.shakeOffsetY = (Math.random() * 2 - 1) * intensity;
      }
      callbacks.onShakeChange?.(state.shakeOffsetX, state.shakeOffsetY);
    }

    if (state.mode === 'gameover' && state.gameOverFade < 1) {
      state.gameOverFade = Math.min(1, state.gameOverFade + dt / 420);
    }
  }

  function updateGame(dt) {
    if (state.mode !== 'paused') {
      state.elapsedMs += dt;
      state.tonguePhase += dt;
    }

    if (state.mode === 'playing') {
      const targetAngle = Math.atan2(state.direction.y, state.direction.x);
      if (getReducedMotion()) {
        state.headAngle = targetAngle;
      } else {
        state.headAngle = lerpAngle(state.headAngle, targetAngle, 1 - Math.exp(-22 * (dt / 1000)));
      }

      if (state.bonusFood) {
        state.bonusFood.remainingMs -= dt;
        if (state.bonusFood.remainingMs <= 0) {
          spawnParticles(state.bonusFood.x, state.bonusFood.y, ['#ffd166', '#ffffff'], 8);
          state.bonusFood = null;
        }
      }

      state.moveTimer += dt;
      let stepInterval = getStepInterval();
      while (state.moveTimer >= stepInterval && state.mode === 'playing') {
        state.moveTimer -= stepInterval;
        stepSnake();
        stepInterval = getStepInterval();
      }
    }

    if (state.mode !== 'paused') {
      updateEffects(dt);
    }
  }

  function setDifficulty(diffKey) {
    if (!Object.prototype.hasOwnProperty.call(DIFFICULTIES, diffKey)) return;
    state.difficulty = diffKey;
    storage.saveDifficulty(diffKey);
    sound.playUiClick();
    callbacks.onDifficultyChange?.();
    callbacks.onHudChange?.(false);
    callbacks.onOverlayChange?.();
  }

  function setPlayerName(rawName) {
    const cleaned = String(rawName || '').trim().slice(0, 16) || 'Player';
    state.playerName = cleaned;
    storage.savePlayerName(cleaned);
  }

  function applyRemoteScoreData(data) {
    if (!data) return;
    state.backendOnline = true;
    if (data.highScores) {
      ['easy', 'medium', 'hard'].forEach((diff) => {
        const remoteVal = Number(data.highScores[diff]) || 0;
        if (remoteVal > state.highScores[diff]) {
          state.highScores[diff] = remoteVal;
        }
      });
      storage.saveHighScores(state.highScores);
    }
    if (data.leaderboards) {
      state.leaderboards = {
        easy: Array.isArray(data.leaderboards.easy) ? data.leaderboards.easy : [],
        medium: Array.isArray(data.leaderboards.medium) ? data.leaderboards.medium : [],
        hard: Array.isArray(data.leaderboards.hard) ? data.leaderboards.hard : []
      };
    }
    callbacks.onHudChange?.(false);
    callbacks.onOverlayChange?.();
    callbacks.onSyncChange?.(true);
  }

  function markBackendOffline() {
    state.backendOnline = false;
    callbacks.onSyncChange?.(false);
  }

  function startGame() {
    sound.unlock();
    sound.playUiClick();
    resetGameState('playing');
    state.food = null;
    stepSnake();
    state.food = spawnFoodCell();
  }

  function togglePause() {
    if (state.mode === 'playing') {
      state.mode = 'paused';
      sound.playPause();
      callbacks.onOverlayChange?.();
      callbacks.onPauseChange?.();
    } else if (state.mode === 'paused') {
      state.mode = 'playing';
      sound.playUiClick();
      callbacks.onOverlayChange?.();
      callbacks.onPauseChange?.();
    }
  }

  function scaleActiveEffects(ratio) {
    state.particles.forEach((p) => { p.x *= ratio; p.y *= ratio; });
    state.floatingTexts.forEach((ft) => { ft.x *= ratio; ft.y *= ratio; });
    if (state.shockwave) {
      state.shockwave.x *= ratio;
      state.shockwave.y *= ratio;
    }
  }

  return {
    state,
    getCurrentSpeed,
    getStepInterval,
    resetGameState,
    startGame,
    togglePause,
    setDifficulty,
    setPlayerName,
    enqueueDirection,
    stepSnake,
    spawnBonusFood,
    updateGame,
    applyRemoteScoreData,
    markBackendOffline,
    scaleActiveEffects
  };
}
