// Lightweight REST API client for backend high-score & leaderboard sync (graceful offline fallback)

const DEFAULT_TIMEOUT_MS = 2500;

export function createApiClient(baseUrl = '') {
  async function requestJson(path, options = {}) {
    if (typeof fetch !== 'function') {
      return { ok: false, data: null };
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS)
      : null;

    try {
      const response = await fetch(`${baseUrl}${path}`, {
        headers: { 'Content-Type': 'application/json' },
        ...options,
        signal: controller ? controller.signal : undefined
      });
      if (!response.ok) {
        return { ok: false, data: null };
      }
      const data = await response.json();
      return { ok: true, data };
    } catch (_) {
      return { ok: false, data: null };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  return {
    async fetchScores() {
      return requestJson('/api/scores', { method: 'GET' });
    },
    async submitScore({ playerName, score, difficulty }) {
      return requestJson('/api/scores', {
        method: 'POST',
        body: JSON.stringify({ playerName, score, difficulty })
      });
    }
  };
}
