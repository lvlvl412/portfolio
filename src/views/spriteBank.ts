import { createSpriteFrameSet } from './mapArt';
import {
  applyFrameAnimation,
  clearFrameAnimation,
  ensureFrameKeyframes,
} from './spriteAnimation';

export interface SpriteArtDefinition {
  /** 精灵条文件名（public/assets/pixel 下）。 */
  file: string;
  /** 帧数。 */
  frames: number;
  /** 单帧时长（毫秒）。 */
  durationMs: number;
}

/**
 * 一套精灵资源：每个状态拆成逐帧独立的 <img>，并额外预生成水平镜像版本。
 *
 * 朝向切换靠“换用镜像的那一组 <img>”实现，而不是 CSS transform，
 * 这样角色 / 小蛇的整棵 DOM 子树里没有任何 transform，
 * 不会被 WebKit 提升成丢失父级栅格比例的合成层。
 */
export interface SpriteBank {
  /** 关键帧名前缀（角色 / 小蛇各自独立）。 */
  prefix: string;
  /** 未镜像帧组容器。 */
  rightRoot: HTMLElement;
  /** 水平镜像帧组容器。 */
  leftRoot: HTMLElement;
  /** 各状态未镜像帧图。 */
  frames: Record<string, HTMLImageElement[]>;
  /** 各状态镜像帧图。 */
  mirrored: Record<string, HTMLImageElement[]>;
  /** 全部帧图解码完成。 */
  ready: Promise<void>;
}

export function createSpriteBank(
  prefix: string,
  art: Record<string, SpriteArtDefinition>,
  frameSize: number,
): SpriteBank {
  const rightRoot = document.createElement('div');
  rightRoot.className = 'map-sprite-set';
  const leftRoot = document.createElement('div');
  leftRoot.className = 'map-sprite-set';

  const frames: Record<string, HTMLImageElement[]> = {};
  const mirrored: Record<string, HTMLImageElement[]> = {};

  const ready = (async () => {
    await Promise.all(
      Object.keys(art).map(async (state) => {
        const definition = art[state];
        ensureFrameKeyframes(`${prefix}-${state}`, definition.frames);

        const set = await createSpriteFrameSet(
          definition.file,
          definition.frames,
          frameSize,
        );

        const stateFrames: HTMLImageElement[] = [];
        const stateMirrored: HTMLImageElement[] = [];

        for (const image of set.frames) {
          image.className = 'map-sprite-frame';
          rightRoot.append(image);
          stateFrames.push(image);
        }
        for (const image of set.mirrored) {
          image.className = 'map-sprite-frame';
          leftRoot.append(image);
          stateMirrored.push(image);
        }

        frames[state] = stateFrames;
        mirrored[state] = stateMirrored;
      }),
    );
  })();

  return { prefix, rightRoot, leftRoot, frames, mirrored, ready };
}

/** 当前正在播放的一套帧动画。 */
export interface SpritePlayback {
  /** 当前状态名（null 表示未开始）。 */
  state: string | null;
  /** 朝向：1 为未镜像，-1 为水平镜像。 */
  orientation: 1 | -1;
  /** 本次动画的逻辑起点（performance.now 毫秒）。 */
  startedAt: number;
  /** 当前套着动画的帧图。 */
  frames: HTMLImageElement[];
  /** 单帧动画时长。 */
  durationMs: number;
  /** 是否循环播放。 */
  looping: boolean;
}

export function createSpritePlayback(): SpritePlayback {
  return {
    state: null,
    orientation: 1,
    startedAt: 0,
    frames: [],
    durationMs: 0,
    looping: true,
  };
}

/** 依据已播放时长算出负延迟，让重新套用动画时相位保持连续。 */
function phaseDelay(playback: SpritePlayback, now: number): number {
  const elapsed = now - playback.startedAt;
  if (playback.looping) {
    return -(elapsed % playback.durationMs);
  }
  return -Math.min(elapsed, playback.durationMs);
}

/** 切换到某个状态并从头播放该状态的帧动画。 */
export function playSprite(
  bank: SpriteBank,
  playback: SpritePlayback,
  state: string,
  durationMs: number,
  looping: boolean,
  now: number,
): void {
  if (playback.frames.length > 0) {
    clearFrameAnimation(playback.frames);
    playback.frames = [];
  }

  playback.state = state;
  playback.startedAt = now;
  playback.durationMs = durationMs;
  playback.looping = looping;

  syncSprite(bank, playback, now);
}

/**
 * 只换朝向（换用镜像 / 未镜像帧组），并用负延迟保持动画相位连续，
 * 因此转身不会让走路 / 待机动画跳回第一帧。
 */
export function reorientSprite(
  bank: SpriteBank,
  playback: SpritePlayback,
  orientation: 1 | -1,
  now: number,
): void {
  if (!playback.state) return;
  playback.orientation = orientation;
  syncSprite(bank, playback, now);
}

/**
 * 按当前状态 / 朝向重新套用帧动画。
 * 帧图尚未解码完成时安全跳过，解码完成后再次调用即可补上动画。
 */
export function syncSprite(
  bank: SpriteBank,
  playback: SpritePlayback,
  now: number,
): void {
  if (!playback.state) return;

  const nextFrames =
    playback.orientation === 1
      ? bank.frames[playback.state]
      : bank.mirrored[playback.state];
  if (!nextFrames || nextFrames.length === 0) return;

  if (playback.frames !== nextFrames) {
    if (playback.frames.length > 0) {
      clearFrameAnimation(playback.frames);
    }
    playback.frames = nextFrames;
  }

  applyFrameAnimation(
    playback.frames,
    `${bank.prefix}-${playback.state}`,
    playback.durationMs,
    playback.looping,
    phaseDelay(playback, now),
  );
}
