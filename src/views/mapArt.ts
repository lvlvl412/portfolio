/// <reference types="vite/client" />

import type { BuildingId, LayoutConfig } from '../data/types';

export const CHAR_FRAME_SIZE = 24;
export const PET_FRAME_SIZE = 16;

export const CHAR_WAVE_FRAME_MS = 520;
export const CHAR_WAVE_LOOPS = 2;
export const CHAR_WAVE_DURATION_MS = CHAR_WAVE_FRAME_MS * CHAR_WAVE_LOOPS;

export const PET_EMERGE_MS = 330;
export const PET_IDLE_MS = 1050;
export const PET_RETREAT_MS = 300;

const CHARACTER_ART = {
  idle: { file: 'char_idle.png', frames: 9, durationMs: 1150 },
  walk: { file: 'char_walk.png', frames: 8, durationMs: 600 },
  wave: { file: 'char_wave.png', frames: 4, durationMs: CHAR_WAVE_FRAME_MS },
} as const;

const PET_ART = {
  emerge: { file: 'pet_python_emerge.png', frames: 3, durationMs: PET_EMERGE_MS },
  idle: { file: 'pet_python_idle.png', frames: 6, durationMs: PET_IDLE_MS },
  retreat: { file: 'pet_python_retreat.png', frames: 3, durationMs: PET_RETREAT_MS },
} as const;

export type CharacterArtState = keyof typeof CHARACTER_ART;
export type PetArtState = keyof typeof PET_ART;

export function createCharacterSprite(state: CharacterArtState): HTMLImageElement {
  const { file, frames, durationMs } = CHARACTER_ART[state];
  const sheetWidth = frames * CHAR_FRAME_SIZE;
  const sprite = createPixelImage(file, sheetWidth, CHAR_FRAME_SIZE);
  sprite.className = `map-character-sprite map-character-${state}`;
  sprite.style.setProperty('--sheet-width', `${sheetWidth}px`);
  sprite.style.setProperty(
    '--character-animation',
    `character-frames ${durationMs}ms steps(${frames}) infinite`,
  );
  return sprite;
}

export function createPetSprite(state: PetArtState): HTMLImageElement {
  const { file, frames, durationMs } = PET_ART[state];
  const sheetWidth = frames * PET_FRAME_SIZE;
  const sprite = createPixelImage(file, sheetWidth, PET_FRAME_SIZE);
  sprite.className = `map-pet-sprite map-pet-${state}`;
  sprite.style.setProperty('--sheet-width', `${sheetWidth}px`);
  sprite.style.setProperty('--pet-frames', String(frames));
  sprite.style.setProperty('--pet-duration', `${durationMs}ms`);
  return sprite;
}

// The label sits above the first visible row of each sprite.
export const LANDMARK_ART = {
  intro: { file: 'landmark_intro.png', height: 48, transparentTop: 14 },
  projectA: { file: 'landmark_personareply.png', height: 64, transparentTop: 0 },
  projectB: { file: 'landmark_5g.png', height: 64, transparentTop: 4 },
  skills: { file: 'landmark_ai.png', height: 64, transparentTop: 0 },
  honors: { file: 'landmark_honors.png', height: 64, transparentTop: 6 },
  contact: { file: 'landmark_contact.png', height: 48, transparentTop: 5 },
} satisfies Record<BuildingId, { file: string; height: number; transparentTop: number }>;

export interface LandmarkPropZone {
  /** Horizontal offset from the building's left edge (native art px). */
  offsetX: number;
  width: number;
  /** Clearance above the building's bottom edge (native art px). */
  topFromBottom: number;
  /** Clearance extending below the building's bottom edge into the doorway strip (native art px). */
  extendBelow: number;
}

/**
 * Side-prop avoidance zones baked inside landmark artwork (e.g. anvil beside AI Forge,
 * wooden signpost beside Contact House, garden foliage beside Intro House).
 */
export const LANDMARK_PROP_ZONES: Record<BuildingId, readonly LandmarkPropZone[]> = {
  intro: [{ offsetX: 0, width: 12, topFromBottom: 14, extendBelow: 12 }],
  projectA: [],
  projectB: [],
  skills: [{ offsetX: 40, width: 26, topFromBottom: 20, extendBelow: 16 }],
  honors: [],
  contact: [{ offsetX: 44, width: 22, topFromBottom: 18, extendBelow: 16 }],
};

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
