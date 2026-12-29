// Composes API router, CORS middleware, and static frontend file server into an HTTP server

import http from 'node:http';
import { FRONTEND_DIR, SCORES_FILE } from './config.js';
import { applyCorsHeaders } from './middleware/cors.js';
import { createStaticHandler } from './middleware/staticFiles.js';
import { createScoreStore } from './services/scoreStore.js';
import { createScoresController } from './controllers/scoresController.js';
import { createApiRouter } from './routes/apiRouter.js';

export function createApp({ scoresFile = SCORES_FILE, frontendDir = FRONTEND_DIR } = {}) {
  const scoreStore = createScoreStore(scoresFile);
  const scoresController = createScoresController(scoreStore);
  const apiRouter = createApiRouter(scoresController);
  const serveStatic = createStaticHandler(frontendDir);

  return http.createServer(async (req, res) => {
    try {
      if (applyCorsHeaders(req, res)) return;

      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

      if (url.pathname.startsWith('/api/')) {
        await apiRouter(req, res, url);
        return;
      }

      await serveStatic(req, res, url.pathname);
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Internal Server Error' }));
      }
    }
  });
}
