// HTTP controller functions for health checks and score/leaderboard endpoints

import { VALID_DIFFICULTIES } from '../config.js';
import { readJsonBody } from '../middleware/jsonBody.js';

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

export function createScoresController(scoreStore) {
  return {
    getHealth(_req, res) {
      sendJson(res, 200, {
        status: 'ok',
        service: 'neon-snake-backend',
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString()
      });
    },

    async getScores(_req, res, url) {
      const difficulty = url.searchParams.get('difficulty');
      const data = await scoreStore.getAll();

      if (difficulty) {
        if (!VALID_DIFFICULTIES.includes(difficulty)) {
          sendJson(res, 400, { error: 'Invalid difficulty filter' });
          return;
        }
        sendJson(res, 200, {
          difficulty,
          highScore: data.highScores[difficulty],
          leaderboard: data.leaderboards[difficulty]
        });
        return;
      }

      sendJson(res, 200, data);
    },

    async postScore(req, res) {
      try {
        const body = await readJsonBody(req);
        const result = await scoreStore.recordScore({
          playerName: body.playerName,
          score: body.score,
          difficulty: body.difficulty
        });
        sendJson(res, 201, result);
      } catch (err) {
        const status = err.statusCode || 500;
        sendJson(res, status, { error: err.message || 'Failed to record score' });
      }
    }
  };
}
