// Shared game constants, direction vectors, difficulty settings, and neon palette

export const GRID_SIZE = 20;
export const FIXED_DT = 1000 / 60; // Fixed 60 Hz simulation step (ms)
export const MAX_FRAME_DELTA = 100;
export const BONUS_POINTS = 5;
export const POINTS_PER_SPEED_TIER = 5;
export const MAX_INPUT_QUEUE = 3;

export const DIRECTIONS = Object.freeze({
  up:    Object.freeze({ x: 0,  y: -1 }),
  down:  Object.freeze({ x: 0,  y: 1 }),
  left:  Object.freeze({ x: -1, y: 0 }),
  right: Object.freeze({ x: 1,  y: 0 })
});

export const DIFFICULTIES = Object.freeze({
  easy: {
    label: 'Easy',
    shortLabel: 'Easy',
    baseSpeed: 6.2,
    speedStep: 0.45,
    maxSpeed: 15.0,
    bonusDurationMs: 7500
  },
  medium: {
    label: 'Medium',
    shortLabel: 'Med',
    baseSpeed: 8.4,
    speedStep: 0.55,
    maxSpeed: 18.0,
    bonusDurationMs: 6500
  },
  hard: {
    label: 'Hard',
    shortLabel: 'Hard',
    baseSpeed: 11.2,
    speedStep: 0.65,
    maxSpeed: 21.0,
    bonusDurationMs: 5500
  }
});

// Head-to-tail neon gradient stops [r, g, b]
export const SNAKE_GRADIENT_STOPS = [
  { t: 0.0,  rgb: [34, 255, 170] }, // Electric neon mint
  { t: 0.35, rgb: [0, 224, 255] },  // Bright neon cyan
  { t: 0.72, rgb: [99, 102, 241] }, // Luminous indigo
  { t: 1.0,  rgb: [168, 85, 247] }  // Deep neon violet
];
