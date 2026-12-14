import type { LayoutConfig } from '../data/types';

export const portraitLayout = {
  mode: 'portrait',
  tileSize: 16,
  gridWidth: 40,
  gridHeight: 72,
  topSafeAreaPx: 52,
  spawnPoint: { x: 320, y: 620 },
  buildings: {
    intro: {
      gridX: 6,
      gridY: 5,
      gridWidth: 28,
      gridHeight: 8,
      doorPoint: { x: 320, y: 224 },
      waypoints: [
        { x: 320, y: 620 },
        { x: 320, y: 224 },
      ],
    },
    projectA: {
      gridX: 4,
      gridY: 16,
      gridWidth: 32,
      gridHeight: 9,
      doorPoint: { x: 320, y: 416 },
      waypoints: [
        { x: 320, y: 620 },
        { x: 320, y: 416 },
      ],
    },
    projectB: {
      gridX: 4,
      gridY: 28,
      gridWidth: 32,
      gridHeight: 9,
      doorPoint: { x: 320, y: 608 },
      waypoints: [
        { x: 320, y: 620 },
        { x: 320, y: 608 },
      ],
    },
    skills: {
      gridX: 6,
      gridY: 40,
      gridWidth: 28,
      gridHeight: 8,
      doorPoint: { x: 320, y: 768 },
      waypoints: [
        { x: 320, y: 620 },
        { x: 320, y: 768 },
      ],
    },
    honors: {
      gridX: 6,
      gridY: 51,
      gridWidth: 28,
      gridHeight: 7,
      doorPoint: { x: 320, y: 944 },
      waypoints: [
        { x: 320, y: 620 },
        { x: 320, y: 944 },
      ],
    },
    contact: {
      gridX: 6,
      gridY: 61,
      gridWidth: 28,
      gridHeight: 8,
      doorPoint: { x: 320, y: 1104 },
      waypoints: [
        { x: 320, y: 620 },
        { x: 320, y: 1104 },
      ],
    },
  },
} satisfies LayoutConfig;
