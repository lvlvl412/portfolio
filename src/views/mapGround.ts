import type { LayoutConfig } from '../data/types';

/**
 * 静态地表（草地 / 土路 / 广场）渲染层。
 *
 * iOS Safari / WKWebView 对 `drawImage` / `createPattern` 放大 16×16 瓦片会走
 * 双线性插值，草地与路面内部发虚。因此地表改为：
 * - canvas 挂在 .map-viewport 下（不在 transform: scale() 的 .map-stage 里），
 *   后备像素与 CSS 尺寸严格 1:1 对齐物理设备像素；
 * - 贴图只在原生尺寸离屏 canvas 上读取一次像素，之后用纯整数最近邻映射
 *   写入 ImageData，再 `putImageData`；
 * - 路缘实心色带在 putImageData 之后按整数设备像素 `fill()`，零接缝。
 */

/** 草地贴图边长（源图 64x64，覆盖 4x4 格）。 */
const GRASS_SIZE = 64;
/** 道路 / 广场贴图边长（源图 16x16，正好 1 格）。 */
const TILE_SIZE = 16;
/** 路缘描边宽度（对应原 CSS 的 1px outline）。 */
const CURB_COLOR = 'rgba(76, 79, 40, 0.25)';

export interface GroundRect {
  /** 视口坐标系下的左边缘（CSS px）。 */
  left: number;
  /** 视口坐标系下的上边缘（CSS px）。 */
  top: number;
  /** 绘制宽度（CSS px）。 */
  width: number;
  /** 绘制高度（CSS px）。 */
  height: number;
}

interface TileTexture {
  /** 源图边长（像素）。 */
  size: number;
  /** 原生尺寸像素，按 Uint32 打包（小端 0xAABBGGRR）。 */
  pixels: Uint32Array;
}

export interface GroundRenderer {
  /** 挂到 .map-viewport 下的 canvas 元素。 */
  element: HTMLCanvasElement;
  /** 更新地表（布局或视口尺寸变化时调用）。 */
  update(layout: LayoutConfig, rect: GroundRect): void;
  /** 释放资源。 */
  destroy(): void;
}

function assetUrl(file: string): string {
  return `${import.meta.env.BASE_URL}assets/pixel/${file}`;
}

function loadImage(file: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Failed to load tile texture: ${file}`));
    image.src = assetUrl(file);
  });
}

/**
 * 在原生尺寸离屏 canvas 上 1:1 读取贴图像素。
 * 这里的 drawImage 只做原尺寸搬运，不会把瓦片放大到地表画布上。
 */
async function loadTexture(file: string, size: number): Promise<TileTexture> {
  const image = await loadImage(file);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) {
    throw new Error('2D canvas context is unavailable');
  }
  context.imageSmoothingEnabled = false;
  context.drawImage(image, 0, 0, size, size);
  const imageData = context.getImageData(0, 0, size, size);
  return {
    size,
    pixels: new Uint32Array(imageData.data.buffer.slice(0)),
  };
}

function sampleTexture(texture: TileTexture, tileX: number, tileY: number): number {
  const size = texture.size;
  const tx = ((tileX % size) + size) % size;
  const ty = ((tileY % size) + size) % size;
  return texture.pixels[ty * size + tx];
}

function worldPixelInside(
  worldX: number,
  worldY: number,
  gridX: number,
  gridY: number,
  gridWidth: number,
  gridHeight: number,
  tileSize: number,
): boolean {
  const left = gridX * tileSize;
  const top = gridY * tileSize;
  return (
    worldX >= left &&
    worldX < left + gridWidth * tileSize &&
    worldY >= top &&
    worldY < top + gridHeight * tileSize
  );
}

export function createGroundRenderer(): GroundRenderer {
  const canvas = document.createElement('canvas');
  canvas.className = 'map-ground';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.paintMode = 'putImageData';

  const context = canvas.getContext('2d');
  let textures: { grass: TileTexture; road: TileTexture; plaza: TileTexture } | null =
    null;
  let pending: { layout: LayoutConfig; rect: GroundRect } | null = null;
  let destroyed = false;

  function draw(): void {
    if (destroyed || !context || !textures || !pending) return;

    const { layout, rect } = pending;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const tileSize = layout.tileSize;
    const logicalWidth = layout.gridWidth * tileSize;
    const logicalHeight = layout.gridHeight * tileSize;

    const backingWidth = Math.max(1, Math.round(rect.width * dpr));
    const backingHeight = Math.max(1, Math.round(rect.height * dpr));

    if (canvas.width !== backingWidth) canvas.width = backingWidth;
    if (canvas.height !== backingHeight) canvas.height = backingHeight;

    // CSS 尺寸与位置都对齐到整数设备像素，使 canvas 的设备矩形与内部像素 1:1 对应。
    canvas.style.width = `${backingWidth / dpr}px`;
    canvas.style.height = `${backingHeight / dpr}px`;
    canvas.style.left = `${Math.round(rect.left * dpr) / dpr}px`;
    canvas.style.top = `${Math.round(rect.top * dpr) / dpr}px`;

    context.imageSmoothingEnabled = false;

    const imageData = context.createImageData(backingWidth, backingHeight);
    const dest = new Uint32Array(imageData.data.buffer);
    const grass = textures.grass;
    const road = textures.road;
    const plaza = textures.plaza;
    const plazaRect = layout.plaza;

    for (let y = 0; y < backingHeight; y += 1) {
      const worldY = Math.min(
        logicalHeight - 1,
        Math.floor((y * logicalHeight) / backingHeight),
      );
      for (let x = 0; x < backingWidth; x += 1) {
        const worldX = Math.min(
          logicalWidth - 1,
          Math.floor((x * logicalWidth) / backingWidth),
        );

        let pixel = sampleTexture(grass, worldX, worldY);

        for (const roadRect of layout.roads) {
          if (
            worldPixelInside(
              worldX,
              worldY,
              roadRect.gridX,
              roadRect.gridY,
              roadRect.gridWidth,
              roadRect.gridHeight,
              tileSize,
            )
          ) {
            pixel = sampleTexture(
              road,
              worldX - roadRect.gridX * tileSize,
              worldY - roadRect.gridY * tileSize,
            );
          }
        }

        if (
          worldPixelInside(
            worldX,
            worldY,
            plazaRect.gridX,
            plazaRect.gridY,
            plazaRect.gridWidth,
            plazaRect.gridHeight,
            tileSize,
          )
        ) {
          pixel = sampleTexture(
            plaza,
            worldX - plazaRect.gridX * tileSize,
            worldY - plazaRect.gridY * tileSize,
          );
        }

        dest[y * backingWidth + x] = pixel;
      }
    }

    context.putImageData(imageData, 0, 0);

    // 路缘描边：整数设备像素实心色带，一次填充，路口重叠处不会叠两次半透明。
    const scaleX = backingWidth / logicalWidth;
    const scaleY = backingHeight / logicalHeight;
    const curbWidth = Math.max(1, Math.round(scaleX));
    context.fillStyle = CURB_COLOR;
    context.beginPath();
    for (const roadRect of layout.roads) {
      const left = Math.round(roadRect.gridX * tileSize * scaleX);
      const top = Math.round(roadRect.gridY * tileSize * scaleY);
      const right = Math.round(
        (roadRect.gridX + roadRect.gridWidth) * tileSize * scaleX,
      );
      const bottom = Math.round(
        (roadRect.gridY + roadRect.gridHeight) * tileSize * scaleY,
      );

      context.rect(left, top - curbWidth, right - left, curbWidth);
      context.rect(left, bottom, right - left, curbWidth);
      context.rect(left - curbWidth, top, curbWidth, bottom - top);
      context.rect(right, top, curbWidth, bottom - top);
    }
    context.fill();
  }

  const ready = Promise.all([
    loadTexture('tile_grass.png', GRASS_SIZE),
    loadTexture('tile_road.png', TILE_SIZE),
    loadTexture('tile_plaza.png', TILE_SIZE),
  ])
    .then(([grass, road, plaza]) => {
      textures = { grass, road, plaza };
      draw();
    })
    .catch(() => {
      // 贴图缺失时保留视口底色，不影响交互。
    });

  return {
    element: canvas,
    update(layout: LayoutConfig, rect: GroundRect): void {
      if (destroyed) return;
      pending = { layout, rect };
      draw();
    },
    destroy(): void {
      destroyed = true;
      pending = null;
      textures = null;
      void ready;
    },
  };
}
