// Automated tests covering both backend REST API/static serving and frontend ES module logic

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../backend/src/app.js';
import { FRONTEND_DIR } from '../backend/src/config.js';
import { DIRECTIONS } from '../frontend/js/constants.js';
import { createGameLogic } from '../frontend/js/state.js';

// -----------------------------------------------------------------------------
// 1. Backend API & Static Server Tests
// -----------------------------------------------------------------------------
async function runBackendTests() {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'neon-snake-test-'));
  const tempScoresFile = path.join(tempDir, 'scores.json');
  const server = createApp({ scoresFile: tempScoresFile, frontendDir: FRONTEND_DIR });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Health check
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthData = await healthRes.json();
    assert.equal(healthData.status, 'ok');
    console.log('[PASS] GET /api/health');

    // Initial scores
    const initRes = await fetch(`${baseUrl}/api/scores`);
    assert.equal(initRes.status, 200);
    const initData = await initRes.json();
    assert.deepEqual(initData.highScores, { easy: 0, medium: 0, hard: 0 });
    console.log('[PASS] GET /api/scores returns initial empty state');

    // Submit valid score
    const postRes = await fetch(`${baseUrl}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerName: 'Nova', score: 17, difficulty: 'medium' })
    });
    assert.equal(postRes.status, 201);
    const postData = await postRes.json();
    assert.equal(postData.isNewHigh, true);
    assert.equal(postData.highScores.medium, 17);
    assert.equal(postData.leaderboards.medium.length, 1);
    assert.equal(postData.leaderboards.medium[0].playerName, 'Nova');

    // Submit higher score & verify descending leaderboard sort
    const postRes2 = await fetch(`${baseUrl}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerName: 'Ace', score: 25, difficulty: 'medium' })
    });
    assert.equal(postRes2.status, 201);
    const postData2 = await postRes2.json();
    assert.equal(postData2.highScores.medium, 25);
    assert.equal(postData2.leaderboards.medium[0].playerName, 'Ace');
    assert.equal(postData2.leaderboards.medium[1].playerName, 'Nova');
    console.log('[PASS] POST /api/scores persists, updates high score, and sorts leaderboard');

    // Filter by difficulty
    const filterRes = await fetch(`${baseUrl}/api/scores?difficulty=medium`);
    assert.equal(filterRes.status, 200);
    const filterData = await filterRes.json();
    assert.equal(filterData.highScore, 25);
    assert.equal(filterData.leaderboard.length, 2);

    // Reject invalid payloads cleanly
    const badDiffRes = await fetch(`${baseUrl}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerName: 'Test', score: 10, difficulty: 'impossible' })
    });
    assert.equal(badDiffRes.status, 400);

    const badScoreRes = await fetch(`${baseUrl}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerName: 'Test', score: -5, difficulty: 'easy' })
    });
    assert.equal(badScoreRes.status, 400);
    console.log('[PASS] API validation rejects invalid difficulty and score values');

    // Serve frontend assets cleanly
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('content-type') || '', /text\/html/);
    const htmlText = await htmlRes.text();
    assert.ok(htmlText.includes('./js/main.js'));

    const jsRes = await fetch(`${baseUrl}/js/main.js`);
    assert.equal(jsRes.status, 200);
    assert.match(jsRes.headers.get('content-type') || '', /javascript/);

    const cssRes = await fetch(`${baseUrl}/styles/main.css`);
    assert.equal(cssRes.status, 200);
    assert.match(cssRes.headers.get('content-type') || '', /text\/css/);

    // Block path traversal attempts
    const traversalRes = await fetch(`${baseUrl}/..%2fbackend%2fsrc%2fserver.js`);
    assert.equal(traversalRes.status, 403);
    console.log('[PASS] Static frontend serving and path traversal guard verified');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

// -----------------------------------------------------------------------------
// 2. Frontend Core Logic Tests (direct ES module import)
// -----------------------------------------------------------------------------
async function runFrontendLogicTests() {
  const memory = new Map();
  const mockStorage = {
    loadDifficulty: (fb) => memory.get('diff') || fb,
    saveDifficulty: (d) => memory.set('diff', d),
    loadPlayerName: () => memory.get('name') || 'Player',
    savePlayerName: (n) => memory.set('name', n),
    loadHighScores: () => memory.get('scores') || { easy: 0, medium: 0, hard: 0 },
    saveHighScores: (s) => memory.set('scores', { ...s })
  };
  const noop = () => {};
  const mockSound = {
    unlock: noop,
    playUiClick: noop,
    playPause: noop,
    playTurn: noop,
    playEat: noop,
    playBonusEat: noop,
    playBonusSpawn: noop,
    playSpeedUp: noop,
    playGameOver: noop
  };

  let submittedPayload = null;
  const game = createGameLogic({
    storage: mockStorage,
    sound: mockSound,
    renderMetrics: { cssSize: 480, cellSize: 24, dpr: 2 },
    getReducedMotion: () => false,
    callbacks: {
      onGameFinished: (payload) => { submittedPayload = payload; }
    }
  });

  game.resetGameState('start');
  assert.equal(game.state.mode, 'start');

  game.startGame();
  assert.equal(game.state.mode, 'playing');

  // Rapid reversal protection: moving right -> left ignored; up + left executes safely across two ticks
  game.enqueueDirection(DIRECTIONS.left);
  assert.equal(game.state.inputQueue.length, 0);
  game.enqueueDirection(DIRECTIONS.up);
  game.enqueueDirection(DIRECTIONS.left);
  assert.equal(game.state.inputQueue.length, 2);

  game.stepSnake();
  assert.equal(game.state.mode, 'playing');
  assert.equal(game.state.direction, DIRECTIONS.up);

  game.stepSnake();
  assert.equal(game.state.mode, 'playing');
  assert.equal(game.state.direction, DIRECTIONS.left);
  console.log('[PASS] Frontend anti-reversal turn queue verified');

  // Eat 5 regular apples -> grows +5, speed increases, spawns golden bonus food
  const baseSpeed = game.getCurrentSpeed();
  const initialLen = game.state.segments.length;
  for (let i = 1; i <= 5; i++) {
    const h = game.state.segments[0];
    const d = game.state.direction;
    game.state.food = { x: h.x + d.x, y: h.y + d.y };
    game.stepSnake();
    assert.equal(game.state.score, i);
    assert.equal(game.state.segments.length, initialLen + i);
    const foodOnBody = game.state.segments.some(
      (seg) => seg.x === game.state.food.x && seg.y === game.state.food.y
    );
    assert.equal(foodOnBody, false);
  }
  assert.ok(game.getCurrentSpeed() > baseSpeed, 'Speed should increase every 5 points');
  assert.ok(game.state.bonusFood !== null, 'Golden bonus apple should spawn');

  // Eat golden bonus food -> +5 points
  const h = game.state.segments[0];
  const d = game.state.direction;
  game.state.bonusFood.x = h.x + d.x;
  game.state.bonusFood.y = h.y + d.y;
  game.stepSnake();
  assert.equal(game.state.score, 10);
  assert.equal(game.state.bonusFood, null);
  console.log('[PASS] Growth, speed progression, safe food spawning, and golden bonus verified');

  // Pause & resume
  game.togglePause();
  assert.equal(game.state.mode, 'paused');
  game.togglePause();
  assert.equal(game.state.mode, 'playing');

  // Wall collision triggers game over & submits score to backend callback
  game.state.segments = [{ x: 0, y: 5 }, { x: 1, y: 5 }, { x: 2, y: 5 }];
  game.state.direction = DIRECTIONS.left;
  game.state.inputQueue = [];
  game.stepSnake();
  assert.equal(game.state.mode, 'gameover');
  assert.ok(submittedPayload && submittedPayload.score === 10);
  console.log('[PASS] Pause/resume, wall collision, and backend score submission callback verified');

  // Verify frontend HTML IDs match ui.js DOM queries
  const html = await fs.readFile(path.join(FRONTEND_DIR, 'index.html'), 'utf8');
  const uiSrc = await fs.readFile(path.join(FRONTEND_DIR, 'js', 'ui.js'), 'utf8');
  const queriedIds = [...uiSrc.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]);
  const missingIds = queriedIds.filter((id) => !html.includes(`id="${id}"`));
  assert.deepEqual(missingIds, [], 'Every ID queried in ui.js must exist in frontend/index.html');
  console.log(`[PASS] All ${queriedIds.length} frontend DOM IDs matched`);
}

await runBackendTests();
await runFrontendLogicTests();
console.log('\nALL FRONTEND & BACKEND TESTS PASSED!');
