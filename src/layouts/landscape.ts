import type { LayoutConfig } from '../data/types';

export const landscapeLayout = {
  mode: 'landscape',
  tileSize: 16,
  gridWidth: 80,
  gridHeight: 45,
  topSafeAreaPx: 16,
  spawnPoint: { x: 640, y: 520 },
  buildings: {
    intro: {
      gridX: 4,
      gridY: 4,
      gridWidth: 14,
      gridHeight: 10,
      doorPoint: { x: 176, y: 240 },
      waypoints: [
        { x: 640, y: 520 },
        { x: 176, y: 520 },
        { x: 176, y: 240 },
      ],
    },
    projectA: {
      gridX: 62,
      gridY: 4,
      gridWidth: 14,
      gridHeight: 10,
      doorPoint: { x: 1104, y: 240 },
      waypoints: [
        { x: 640, y: 520 },
        { x: 1104, y: 520 },
        { x: 1104, y: 240 },
      ],
    },
    skills: {
      gridX: 3,
      gridY: 20,
      gridWidth: 12,
      gridHeight: 12,
      doorPoint: { x: 240, y: 416 },
      waypoints: [
        { x: 640, y: 520 },
        { x: 240, y: 520 },
        { x: 240, y: 416 },
      ],
    },
    honors: {
      gridX: 65,
      gridY: 20,
      gridWidth: 12,
      gridHeight: 12,
      doorPoint: { x: 1040, y: 416 },
      waypoints: [
        { x: 640, y: 520 },
        { x: 1040, y: 520 },
        { x: 1040, y: 416 },
      ],
    },
    projectB: {
      gridX: 8,
      gridY: 38,
      gridWidth: 18,
      gridHeight: 6,
      doorPoint: { x: 272, y: 592 },
      waypoints: [
        { x: 640, y: 520 },
        { x: 272, y: 520 },
        { x: 272, y: 592 },
      ],
    },
    contact: {
      gridX: 54,
      gridY: 38,
      gridWidth: 18,
      gridHeight: 6,
      doorPoint: { x: 1008, y: 592 },
      waypoints: [
        { x: 640, y: 520 },
        { x: 1008, y: 520 },
        { x: 1008, y: 592 },
      ],
    },
  },
} satisfies LayoutConfig;
