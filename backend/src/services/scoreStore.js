// Persistent JSON score & leaderboard store with atomic writes and in-memory fallback

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  SCORES_FILE,
  VALID_DIFFICULTIES,
  MAX_LEADERBOARD_SIZE,
  MAX_NAME_LENGTH,
  MAX_SCORE_VALUE
} from '../config.js';

function createEmptyData() {
  return {
    highScores: { easy: 0, medium: 0, hard: 0 },
    leaderboards: { easy: [], medium: [], hard: [] }
  };
}

function sanitizeName(rawName) {
  const cleaned = String(rawName ?? '')
    .replace(/[\r\n\t<>]/g, '')
    .trim()
    .slice(0, MAX_NAME_LENGTH);
  return cleaned || 'Player';
}

function normalizeStoreData(raw) {
  const normalized = createEmptyData();
  if (!raw || typeof raw !== 'object') return normalized;

  for (const diff of VALID_DIFFICULTIES) {
    const rawBest = Number(raw.highScores?.[diff]);
    normalized.highScores[diff] = Number.isFinite(rawBest) && rawBest >= 0 ? Math.floor(rawBest) : 0;

    const list = Array.isArray(raw.leaderboards?.[diff]) ? raw.leaderboards[diff] : [];
    normalized.leaderboards[diff] = list
      .filter((item) => item && Number.isFinite(Number(item.score)) && Number(item.score) > 0)
      .map((item) => ({
        playerName: sanitizeName(item.playerName),
        score: Math.min(MAX_SCORE_VALUE, Math.floor(Number(item.score))),
        date: typeof item.date === 'string' ? item.date : new Date().toISOString()
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_LEADERBOARD_SIZE);

    if (normalized.leaderboards[diff].length > 0) {
      normalized.highScores[diff] = Math.max(
        normalized.highScores[diff],
        normalized.leaderboards[diff][0].score
      );
    }
  }
  return normalized;
}

export function createScoreStore(filePath = SCORES_FILE) {
  let cache = createEmptyData();
  let initialized = false;
  let writeQueue = Promise.resolve();

  async function ensureLoaded() {
    if (initialized) return;
    initialized = true;
    try {
      const content = await fs.readFile(filePath, 'utf8');
      cache = normalizeStoreData(JSON.parse(content));
    } catch (_) {
      cache = createEmptyData();
      await persist();
    }
  }

  function persist() {
    const snapshot = JSON.stringify(cache, null, 2);
    writeQueue = writeQueue.then(async () => {
      try {
        await fs.mkdir(path.dirname(filePath), { recursive: true });
        const tmpFile = `${filePath}.${process.pid}.${Date.now()}.tmp`;
        await fs.writeFile(tmpFile, snapshot, 'utf8');
        await fs.rename(tmpFile, filePath);
      } catch (_) {
        // Keep in-memory state functioning even if disk persistence is unavailable
      }
    });
    return writeQueue;
  }

  return {
    async getAll() {
      await ensureLoaded();
      return {
        highScores: { ...cache.highScores },
        leaderboards: {
          easy: [...cache.leaderboards.easy],
          medium: [...cache.leaderboards.medium],
          hard: [...cache.leaderboards.hard]
        }
      };
    },

    async recordScore({ playerName, score, difficulty }) {
      await ensureLoaded();

      if (!VALID_DIFFICULTIES.includes(difficulty)) {
        const err = new Error('Difficulty must be one of: easy, medium, hard');
        err.statusCode = 400;
        throw err;
      }

      const numericScore = Number(score);
      if (!Number.isInteger(numericScore) || numericScore < 0 || numericScore > MAX_SCORE_VALUE) {
        const err = new Error(`Score must be an integer between 0 and ${MAX_SCORE_VALUE}`);
        err.statusCode = 400;
        throw err;
      }

      const cleanName = sanitizeName(playerName);
      const entry = {
        playerName: cleanName,
        score: numericScore,
        date: new Date().toISOString()
      };

      const isNewHigh = numericScore > cache.highScores[difficulty];
      if (isNewHigh) {
        cache.highScores[difficulty] = numericScore;
      }

      if (numericScore > 0) {
        cache.leaderboards[difficulty].push(entry);
        cache.leaderboards[difficulty].sort((a, b) => b.score - a.score);
        cache.leaderboards[difficulty] = cache.leaderboards[difficulty].slice(0, MAX_LEADERBOARD_SIZE);
      }

      await persist();

      const data = await this.getAll();
      return {
        ...data,
        recorded: entry,
        isNewHigh
      };
    }
  };
}
