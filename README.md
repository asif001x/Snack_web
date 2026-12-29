# Neon Snake

A neon-styled HTML5 Canvas Snake game structured with clean, separated `frontend/` and `backend/` folders and zero external dependencies.

## Project Structure

```text
Snack/
├── package.json                  # Root scripts (npm start, npm test)
├── frontend/                     # Client-side HTML, CSS, and vanilla ES Modules
│   ├── index.html                # Semantic markup & glass modal overlays
│   ├── styles/
│   │   ├── main.css              # Neon theme tokens, ambient backdrop, board stage
│   │   ├── hud.css               # Glass HUD bar, score pills, sync indicator, icon buttons
│   │   ├── overlays.css          # Start, Pause, Game Over modals & leaderboard UI
│   │   └── mobile.css            # Mobile D-pad, compact breakpoints, reduced motion
│   └── js/
│       ├── main.js               # Entry point & fixed-timestep requestAnimationFrame loop
│       ├── constants.js          # Grid dimensions, directions, difficulties, neon palette
│       ├── storage.js            # Safe localStorage wrapper with in-memory fallback
│       ├── api.js                # Backend REST API client with graceful offline fallback
│       ├── sound.js              # Pure Web Audio API sound effects synthesizer
│       ├── state.js              # Core game state & simulation logic
│       ├── renderer.js           # HiDPI Canvas 2D renderer (cached grid, spline snake, apples, FX)
│       ├── ui.js                 # HUD, overlays, leaderboard rendering, shake sync
│       └── input.js              # Keyboard, swipe, mobile D-pad, resize/DPR/motion handlers
├── backend/                      # Zero-dependency Node.js REST API & static server
│   ├── package.json
│   ├── data/
│   │   └── scores.json           # Persistent high scores & per-difficulty leaderboards
│   └── src/
│       ├── server.js             # HTTP server entry point & graceful shutdown
│       ├── app.js                # Request composition (CORS, API router, static files)
│       ├── config.js             # Ports, paths, validation limits, MIME types
│       ├── middleware/
│       │   ├── cors.js           # CORS & security headers
│       │   ├── jsonBody.js       # Safe size-limited JSON body parser
│       │   └── staticFiles.js    # Safe static serving for frontend/
│       ├── routes/
│       │   └── apiRouter.js      # /api/* route dispatcher
│       ├── controllers/
│       │   └── scoresController.js # Input validation & JSON responses
│       └── services/
│           └── scoreStore.js     # Atomic JSON file storage with in-memory fallback
└── tests/
    └── runTests.mjs              # Automated backend API & frontend logic test suite
```

## Quick Start

1. Start the backend server (serves both the REST API and `frontend/`):
   ```bash
   npm start
   ```
2. Open `http://127.0.0.1:3000` in your browser.
3. Run automated tests:
   ```bash
   npm test
   ```

## Backend API Endpoints

- `GET /api/health` — Server health and uptime.
- `GET /api/scores` — All high scores and top 10 leaderboards per difficulty (`?difficulty=easy|medium|hard` optional).
- `POST /api/scores` — Record a finished run: `{ "playerName": "Alex", "score": 18, "difficulty": "medium" }`.
