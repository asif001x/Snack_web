// Backend server entry point

import { HOST, PORT } from './config.js';
import { createApp } from './app.js';

const server = createApp();

server.listen(PORT, HOST, () => {
  console.log(`Neon Snake server running at http://${HOST}:${PORT}`);
  console.log(`API endpoints: GET /api/health | GET /api/scores | POST /api/scores`);
});

function shutdown(signal) {
  console.log(`\nReceived ${signal}. Shutting down Neon Snake server...`);
  server.close(() => process.exit(0));
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
