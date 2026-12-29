// Safe static file server for the frontend/ folder with path-traversal protection

import fs from 'node:fs/promises';
import path from 'node:path';
import { MIME_TYPES } from '../config.js';

export function createStaticHandler(frontendDir) {
  const rootResolved = path.resolve(frontendDir);

  return async function serveStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    let relativePath = pathname === '/' ? '/index.html' : pathname;
    try {
      relativePath = decodeURIComponent(relativePath);
    } catch (_) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    // Prevent directory traversal outside frontend/
    const resolvedPath = path.resolve(rootResolved, `.${relativePath}`);
    const rel = path.relative(rootResolved, resolvedPath);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    try {
      const stat = await fs.stat(resolvedPath);
      const targetFile = stat.isDirectory() ? path.join(resolvedPath, 'index.html') : resolvedPath;
      const content = await fs.readFile(targetFile);
      const ext = path.extname(targetFile).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';

      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-cache'
      });
      if (req.method === 'HEAD') {
        res.end();
      } else {
        res.end(content);
      }
    } catch (err) {
      if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal Server Error');
    }
  };
}
