import type { LayoutConfig } from '../data/types';

/**
 * Portrait layout: 12x20 tiles (192x320 logical px).
 * Pure coordinates, plaza, and road grid rects only; zero display text.
 */
export const portraitLayout = {
  mode: 'portrait',
  tileSize: 16,
  gridWidth: 12,
  gridHeight: 20,
  topSafeAreaPx: 52,
  plaza: {
    gridX: 4,
    gridY: 8,
    gridWidth: 4,
    gridHeight: 3,
  },
  roads: [
    { gridX: 2, gridY: 5, gridWidth: 8, gridHeight: 1 },
    { gridX: 1, gridY: 11, gridWidth: 10, gridHeight: 1 },
    { gridX: 2, gridY: 17, gridWidth: 8, gridHeight: 1 },
    { gridX: 5, gridY: 5, gridWidth: 2, gridHeight: 3 },
    { gridX: 5, gridY: 11, gridWidth: 2, gridHeight: 7 },
  ],
  spawnPoint: { x: 96, y: 152 },
  buildings: {
    intro: {
      gridX: 1,
      gridY: 2,
      gridWidth: 4,
      gridHeight: 3,
      doorPoint: { x: 48, y: 88 },
    },
    projectA: {
      gridX: 7,
      gridY: 2,
      gridWidth: 4,
      gridHeight: 3,
      doorPoint: { x: 144, y: 88 },
    },
    projectB: {
      gridX: 0,
      gridY: 8,
      gridWidth: 4,
      gridHeight: 3,
      doorPoint: { x: 32, y: 184 },
    },
    skills: {
      gridX: 8,
      gridY: 8,
      gridWidth: 4,
      gridHeight: 3,
      doorPoint: { x: 160, y: 184 },
    },
    honors: {
      gridX: 1,
      gridY: 14,
      gridWidth: 4,
      gridHeight: 3,
      doorPoint: { x: 48, y: 280 },
    },
    contact: {
      gridX: 7,
      gridY: 14,
      gridWidth: 4,
      gridHeight: 3,
      doorPoint: { x: 144, y: 280 },
    },
  },
} satisfies LayoutConfig;
