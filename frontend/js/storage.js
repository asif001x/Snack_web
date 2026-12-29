// Safe localStorage wrapper with transparent in-memory fallback when storage is unavailable

const KEYS = {
  highScores: 'neon_snake_high_scores_v1',
  difficulty: 'neon_snake_difficulty_v1',
  muted: 'neon_snake_muted_v1',
  playerName: 'neon_snake_player_name_v1'
};

export function createStorage() {
  const memoryFallback = Object.create(null);
  let available = false;

  try {
    const probeKey = '__neon_snake_probe__';
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);
    available = true;
  } catch (_) {
    available = false;
  }

  function get(key, fallback = null) {
    if (available) {
      try {
        const value = window.localStorage.getItem(key);
        return value !== null ? value : fallback;
      } catch (_) {
        available = false;
      }
    }
    return Object.prototype.hasOwnProperty.call(memoryFallback, key)
      ? memoryFallback[key]
      : fallback;
  }

  function set(key, value) {
    const serialized = String(value);
    memoryFallback[key] = serialized;
    if (available) {
      try {
        window.localStorage.setItem(key, serialized);
      } catch (_) {
        available = false;
      }
    }
  }

  return {
    get,
    set,
    loadHighScores() {
      const defaults = { easy: 0, medium: 0, hard: 0 };
      const raw = get(KEYS.highScores, null);
      if (!raw) return defaults;
      try {
        const parsed = JSON.parse(raw);
        return {
          easy: Number.isFinite(parsed.easy) ? Math.max(0, Math.floor(parsed.easy)) : 0,
          medium: Number.isFinite(parsed.medium) ? Math.max(0, Math.floor(parsed.medium)) : 0,
          hard: Number.isFinite(parsed.hard) ? Math.max(0, Math.floor(parsed.hard)) : 0
        };
      } catch (_) {
        return defaults;
      }
    },
    saveHighScores(scores) {
      set(KEYS.highScores, JSON.stringify(scores));
    },
    loadDifficulty(fallback = 'medium') {
      return get(KEYS.difficulty, fallback);
    },
    saveDifficulty(diffKey) {
      set(KEYS.difficulty, diffKey);
    },
    loadMuted() {
      return get(KEYS.muted, '0') === '1';
    },
    saveMuted(muted) {
      set(KEYS.muted, muted ? '1' : '0');
    },
    loadPlayerName() {
      return get(KEYS.playerName, 'Player');
    },
    savePlayerName(name) {
      set(KEYS.playerName, name);
    }
  };
}
