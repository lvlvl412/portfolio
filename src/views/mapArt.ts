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

export const CHARACTER_ART = {
  idle: { file: 'char_idle.png', frames: 9, durationMs: 1150 },
  walk: { file: 'char_walk.png', frames: 8, durationMs: 600 },
  wave: { file: 'char_wave.png', frames: 4, durationMs: CHAR_WAVE_FRAME_MS },
} as const;

export const PET_ART = {
  emerge: { file: 'pet_python_emerge.png', frames: 3, durationMs: PET_EMERGE_MS },
  idle: { file: 'pet_python_idle.png', frames: 6, durationMs: PET_IDLE_MS },
  retreat: { file: 'pet_python_retreat.png', frames: 3, durationMs: PET_RETREAT_MS },
} as const;

export type CharacterArtState = keyof typeof CHARACTER_ART;
export type PetArtState = keyof typeof PET_ART;

/** 一套逐帧精灵图：每一帧是独立的 <img>，另有水平镜像版本。 */
export interface SpriteFrameSet {
  /** 未镜像帧图。 */
  frames: HTMLImageElement[];
  /** 水平镜像帧图（用于朝左显示，避免 CSS transform 造成合成层模糊）。 */
  mirrored: HTMLImageElement[];
}

function loadSheetImage(file: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Failed to load sprite sheet: ${file}`));
    image.src = `${import.meta.env.BASE_URL}assets/pixel/${file}`;
  });
}

function canvasToImage(
  canvas: HTMLCanvasElement,
  frameSize: number,
): Promise<HTMLImageElement> {
  const url = canvas.toDataURL('image/png');
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.alt = '';
    image.draggable = false;
    image.width = frameSize;
    image.height = frameSize;
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to decode sprite frame'));
    image.src = url;
  });
}

/**
 * 把一张精灵条切成逐帧独立的 <img>，并用离屏 canvas 预生成水平镜像版本。
 *
 * 离屏 canvas 全程 `imageSmoothingEnabled = false`，像素是 1:1 原样搬运，
 * 不会引入任何插值；运行时也不需要任何 CSS transform。
 */
export async function createSpriteFrameSet(
  file: string,
  frameCount: number,
  frameSize: number,
): Promise<SpriteFrameSet> {
  const sheet = await loadSheetImage(file);
  const canvas = document.createElement('canvas');
  canvas.width = frameSize;
  canvas.height = frameSize;

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('2D canvas context is unavailable');
  }

  const frames: HTMLImageElement[] = [];
  const mirrored: HTMLImageElement[] = [];

  for (let index = 0; index < frameCount; index += 1) {
    const sourceX = index * frameSize;

    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, frameSize, frameSize);
    context.imageSmoothingEnabled = false;
    context.drawImage(
      sheet,
      sourceX,
      0,
      frameSize,
      frameSize,
      0,
      0,
      frameSize,
      frameSize,
    );
    frames.push(await canvasToImage(canvas, frameSize));

    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, frameSize, frameSize);
    context.imageSmoothingEnabled = false;
    context.translate(frameSize, 0);
    context.scale(-1, 1);
    context.drawImage(
      sheet,
      sourceX,
      0,
      frameSize,
      frameSize,
      0,
      0,
      frameSize,
      frameSize,
    );
    mirrored.push(await canvasToImage(canvas, frameSize));
  }

  return { frames, mirrored };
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
