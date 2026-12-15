import type { LayoutConfig } from '../data/types';

/**
 * Landscape layout: 24x15 tiles (384x240 logical px).
 * Pure coordinates, plaza, and road grid rects only; zero display text.
 */
export const landscapeLayout = {
  mode: 'landscape',
  tileSize: 16,
  gridWidth: 24,
  gridHeight: 15,
  topSafeAreaPx: 16,
  plaza: {
    gridX: 9,
    gridY: 6,
    gridWidth: 6,
    gridHeight: 3,
  },
  roads: [
    { gridX: 3, gridY: 5, gridWidth: 18, gridHeight: 1 },
    { gridX: 3, gridY: 13, gridWidth: 18, gridHeight: 1 },
    { gridX: 7, gridY: 5, gridWidth: 1, gridHeight: 9 },
    { gridX: 16, gridY: 5, gridWidth: 1, gridHeight: 9 },
    { gridX: 7, gridY: 7, gridWidth: 2, gridHeight: 1 },
    { gridX: 15, gridY: 7, gridWidth: 2, gridHeight: 1 },
  ],
  spawnPoint: { x: 192, y: 120 },
  buildings: {
    intro: {
      gridX: 2,
      gridY: 2,
      gridWidth: 4,
      gridHeight: 3,
      doorPoint: { x: 64, y: 88 },
    },
    projectA: {
      gridX: 10,
      gridY: 2,
      gridWidth: 4,
      gridHeight: 3,
      doorPoint: { x: 192, y: 88 },
    },
    projectB: {
      gridX: 18,
      gridY: 2,
      gridWidth: 4,
      gridHeight: 3,
      doorPoint: { x: 320, y: 88 },
    },
    skills: {
      gridX: 2,
      gridY: 10,
      gridWidth: 4,
      gridHeight: 3,
      doorPoint: { x: 64, y: 216 },
    },
    honors: {
      gridX: 10,
      gridY: 10,
      gridWidth: 4,
      gridHeight: 3,
      doorPoint: { x: 192, y: 216 },
    },
    contact: {
      gridX: 18,
      gridY: 10,
      gridWidth: 4,
      gridHeight: 3,
      doorPoint: { x: 320, y: 216 },
    },
  },
} satisfies LayoutConfig;
