// Backend configuration, paths, limits, and static MIME types

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const BACKEND_ROOT = path.resolve(__dirname, '..');
export const PROJECT_ROOT = path.resolve(BACKEND_ROOT, '..');
export const FRONTEND_DIR = path.join(PROJECT_ROOT, 'frontend');
export const DATA_DIR = path.join(BACKEND_ROOT, 'data');
export const SCORES_FILE = path.join(DATA_DIR, 'scores.json');

export const PORT = Number(process.env.PORT) || 3000;
export const HOST = process.env.HOST || '127.0.0.1';

export const VALID_DIFFICULTIES = Object.freeze(['easy', 'medium', 'hard']);
export const MAX_LEADERBOARD_SIZE = 10;
export const MAX_BODY_BYTES = 16 * 1024; // 16 KB
export const MAX_SCORE_VALUE = 100000;
export const MAX_NAME_LENGTH = 16;

export const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.mjs':  'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.txt':  'text/plain; charset=utf-8'
});
