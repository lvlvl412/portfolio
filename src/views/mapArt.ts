/// <reference types="vite/client" />

import type { BuildingId, LayoutConfig } from '../data/types';

// The label sits above the first visible row of each sprite.
export const LANDMARK_ART = {
  intro: { file: 'landmark_intro.png', height: 48, transparentTop: 14 },
  projectA: { file: 'landmark_personareply.png', height: 64, transparentTop: 0 },
  projectB: { file: 'landmark_5g.png', height: 64, transparentTop: 4 },
  skills: { file: 'landmark_ai.png', height: 64, transparentTop: 0 },
  honors: { file: 'landmark_honors.png', height: 64, transparentTop: 6 },
  contact: { file: 'landmark_contact.png', height: 48, transparentTop: 5 },
} satisfies Record<BuildingId, { file: string; height: number; transparentTop: number }>;

export const DECORATION_ART = {
  tree: { file: 'deco_tree.png', width: 26, height: 33 },
  bush: { file: 'deco_bush.png', width: 16, height: 15 },
  flowers: { file: 'deco_flowers.png', width: 21, height: 13 },
  sign: { file: 'deco_fence_or_sign.png', width: 16, height: 15 },
};

// Top-left coordinates in native art pixels (16 pixels per map cell).
export const DECORATIONS = {
  landscape: [
    ['tree', 28, 98],
    ['tree', 306, 105],
    ['bush', 79, 123],
    ['bush', 282, 130],
    ['bush', 358, 57],
    ['flowers', 8, 133],
    ['flowers', 277, 142],
    ['flowers', 346, 225],
    ['sign', 230, 50],
  ],
  portrait: [
    ['tree', 4, 284],
    ['bush', 176, 72],
    ['bush', 64, 102],
    ['flowers', 4, 195],
    ['flowers', 169, 200],
    ['flowers', 136, 289],
    ['sign', 112, 102],
  ],
} satisfies Record<LayoutConfig['mode'], [keyof typeof DECORATION_ART, number, number][]>;

export function createPixelImage(file: string, width: number, height: number): HTMLImageElement {
  const image = document.createElement('img');
  image.src = `${import.meta.env.BASE_URL}assets/pixel/${file}`;
  image.alt = '';
  image.draggable = false;
  image.width = width;
  image.height = height;
  return image;
}
