import { frameIndexAt } from './spriteAnimation';

export interface SpriteArtDefinition {
  /** 精灵条文件名（public/assets/pixel 下）。 */
  file: string;
  /** 帧数。 */
  frames: number;
  /** 单帧动画总时长（毫秒）。 */
  durationMs: number;
}

/** 水平同色像素扫描段。透明像素（alpha === 0）不会进入此数组。 */
export interface PixelSpan {
  x: number;
  y: number;
  len: number;
  rgba: string;
}

export interface CompiledFrame {
  spans: PixelSpan[];
}

/**
 * 一套精灵资源：每帧预编译为扫描段，并额外生成水平镜像版本。
 * 运行时不再创建逐帧 <img>，也不注入 CSS 关键帧。
 */
export interface SpriteBank {
  frames: Record<string, CompiledFrame[]>;
  mirrored: Record<string, CompiledFrame[]>;
  ready: Promise<void>;
}

function assetUrl(file: string): string {
  return `${import.meta.env.BASE_URL}assets/pixel/${file}`;
}

function loadSheetImage(file: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Failed to load sprite sheet: ${file}`));
    image.src = assetUrl(file);
  });
}

function rgbaOf(r: number, g: number, b: number, a: number): string {
  if (a === 255) return `rgb(${r},${g},${b})`;
  return `rgba(${r},${g},${b},${a / 255})`;
}

/** 把一帧 ImageData 编译为水平同色扫描段；跳过全透明像素，保留半透明投影。 */
export function compileFrameSpans(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  mirrored: boolean,
): PixelSpan[] {
  const spans: PixelSpan[] = [];

  for (let y = 0; y < height; y += 1) {
    let x = 0;
    while (x < width) {
      const srcX = mirrored ? width - 1 - x : x;
      const offset = (y * width + srcX) * 4;
      const alpha = data[offset + 3];
      if (alpha === 0) {
        x += 1;
        continue;
      }

      const red = data[offset];
      const green = data[offset + 1];
      const blue = data[offset + 2];
      const start = x;
      x += 1;

      while (x < width) {
        const nextSrcX = mirrored ? width - 1 - x : x;
        const next = (y * width + nextSrcX) * 4;
        if (
          data[next + 3] !== alpha ||
          data[next] !== red ||
          data[next + 1] !== green ||
          data[next + 2] !== blue
        ) {
          break;
        }
        x += 1;
      }

      spans.push({
        x: start,
        y,
        len: x - start,
        rgba: rgbaOf(red, green, blue, alpha),
      });
    }
  }

  return spans;
}

async function compileSheet(
  file: string,
  frameCount: number,
  frameSize: number,
): Promise<{ frames: CompiledFrame[]; mirrored: CompiledFrame[] }> {
  const sheet = await loadSheetImage(file);
  const canvas = document.createElement('canvas');
  canvas.width = frameSize;
  canvas.height = frameSize;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) {
    throw new Error('2D canvas context is unavailable');
  }

  const frames: CompiledFrame[] = [];
  const mirrored: CompiledFrame[] = [];

  for (let index = 0; index < frameCount; index += 1) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, frameSize, frameSize);
    context.imageSmoothingEnabled = false;
    // 原生尺寸 1:1 切帧，不放大。
    context.drawImage(
      sheet,
      index * frameSize,
      0,
      frameSize,
      frameSize,
      0,
      0,
      frameSize,
      frameSize,
    );
    const imageData = context.getImageData(0, 0, frameSize, frameSize);
    frames.push({
      spans: compileFrameSpans(imageData.data, frameSize, frameSize, false),
    });
    mirrored.push({
      spans: compileFrameSpans(imageData.data, frameSize, frameSize, true),
    });
  }

  return { frames, mirrored };
}

export function createSpriteBank(
  art: { readonly [state: string]: SpriteArtDefinition },
  frameSize: number,
): SpriteBank {

  const frames: Record<string, CompiledFrame[]> = {};
  const mirrored: Record<string, CompiledFrame[]> = {};

  const ready = (async () => {
    await Promise.all(
      Object.keys(art).map(async (state) => {
        const definition = art[state];
        const compiled = await compileSheet(
          definition.file,
          definition.frames,
          frameSize,
        );
        frames[state] = compiled.frames;
        mirrored[state] = compiled.mirrored;
      }),
    );
  })();

  return { frames, mirrored, ready };
}

/** 当前正在播放的一套帧动画。 */
export interface SpritePlayback {
  state: string | null;
  orientation: 1 | -1;
  startedAt: number;
  durationMs: number;
  looping: boolean;
  frameCount: number;
}

export function createSpritePlayback(): SpritePlayback {
  return {
    state: null,
    orientation: 1,
    startedAt: 0,
    durationMs: 0,
    looping: true,
    frameCount: 0,
  };
}

export function playSprite(
  playback: SpritePlayback,
  state: string,
  frameCount: number,
  durationMs: number,
  looping: boolean,
  now: number,
): void {
  playback.state = state;
  playback.startedAt = now;
  playback.durationMs = durationMs;
  playback.looping = looping;
  playback.frameCount = frameCount;
}

/** 只换朝向，保持 startedAt，转身时相位连续。 */
export function reorientSprite(
  playback: SpritePlayback,
  orientation: 1 | -1,
): void {
  if (!playback.state) return;
  playback.orientation = orientation;
}

export function currentFrameIndex(playback: SpritePlayback, now: number): number {
  if (!playback.state || playback.frameCount <= 0) return 0;
  return frameIndexAt(
    now - playback.startedAt,
    playback.frameCount,
    playback.durationMs,
    playback.looping,
  );
}

export function currentCompiledFrame(
  bank: SpriteBank,
  playback: SpritePlayback,
  now: number,
): CompiledFrame | null {
  if (!playback.state) return null;
  const set =
    playback.orientation === 1
      ? bank.frames[playback.state]
      : bank.mirrored[playback.state];
  if (!set || set.length === 0) return null;
  const index = currentFrameIndex(playback, now);
  return set[Math.min(index, set.length - 1)] ?? null;
}
