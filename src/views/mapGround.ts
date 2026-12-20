import type { LayoutConfig } from '../data/types';

/**
 * 静态地表（草地 / 土路 / 广场）渲染层。
 *
 * 背景：iOS Safari（WebKit）对 CSS `background-image` + `background-size` 的放大
 * 会退化成双线性插值，瓦片边缘发虚；同一张图用 <img> 渲染则保持锐利。
 * 因此地表改由一张独立的 <canvas> 承担：
 * - canvas 挂在 .map-viewport 下（不在被 transform: scale() 的 .map-stage 里），
 *   内部像素尺寸直接对齐设备像素，浏览器无需任何二次缩放；
 * - `ctx.imageSmoothingEnabled = false`，逐格最近邻绘制；
 * - 每条瓦片边界的设备坐标取整并首尾相接，不会出现 1px 裂隙。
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

interface Texture {
  image: HTMLImageElement;
  /** 源图边长（像素）。 */
  size: number;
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

function loadTexture(file: string, size: number): Promise<Texture> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ image, size });
    image.onerror = () => reject(new Error(`Failed to load tile texture: ${file}`));
    image.src = assetUrl(file);
  });
}

/**
 * 以纹理左上角为锚点平铺填充一块矩形（与 CSS background-repeat 的对齐方式一致）。
 * 每条边界的设备坐标取整，且相邻条带共用边界，保证既不重叠也不留缝。
 */
function fillTexture(
  context: CanvasRenderingContext2D,
  texture: Texture,
  rectX: number,
  rectY: number,
  rectWidth: number,
  rectHeight: number,
  scaleX: number,
  scaleY: number,
): void {
  const textureWidth = texture.size * scaleX;
  const textureHeight = texture.size * scaleY;

  const left = Math.round(rectX);
  const top = Math.round(rectY);
  const right = Math.round(rectX + rectWidth);
  const bottom = Math.round(rectY + rectHeight);

  const columns = Math.max(1, Math.ceil((right - left) / textureWidth));
  const rows = Math.max(1, Math.ceil((bottom - top) / textureHeight));

  for (let row = 0; row < rows; row += 1) {
    const bandTop = Math.round(top + row * textureHeight);
    const bandBottom =
      row === rows - 1
        ? bottom
        : Math.min(bottom, Math.round(top + (row + 1) * textureHeight));
    // 平铺纹理：源图坐标按贴图尺寸取模，超出部分回到贴图起点
    const sourceY = (row * texture.size) % texture.image.height;
    const sourceHeight = Math.min(
      (bandBottom - bandTop) / scaleY,
      texture.image.height - sourceY,
    );
    if (sourceHeight <= 0) continue;

    for (let column = 0; column < columns; column += 1) {
      const bandLeft = Math.round(left + column * textureWidth);
      const bandRight =
        column === columns - 1
          ? right
          : Math.min(right, Math.round(left + (column + 1) * textureWidth));
      // 平铺纹理：源图坐标按贴图尺寸取模，超出部分回到贴图起点
      const sourceX = (column * texture.size) % texture.image.width;
      const sourceWidth = Math.min(
        (bandRight - bandLeft) / scaleX,
        texture.image.width - sourceX,
      );
      if (sourceWidth <= 0) continue;

      context.drawImage(
        texture.image,
        sourceX,
        sourceY,
        sourceWidth,
        sourceHeight,
        bandLeft,
        bandTop,
        bandRight - bandLeft,
        bandBottom - bandTop,
      );
    }
  }
}

export function createGroundRenderer(): GroundRenderer {
  const canvas = document.createElement('canvas');
  canvas.className = 'map-ground';
  canvas.setAttribute('aria-hidden', 'true');

  const context = canvas.getContext('2d');
  let textures: { grass: Texture; road: Texture; plaza: Texture } | null = null;
  let pending: { layout: LayoutConfig; rect: GroundRect } | null = null;
  let destroyed = false;

  function draw(): void {
    if (destroyed || !context || !textures || !pending) return;

    const { layout, rect } = pending;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const logicalWidth = layout.gridWidth * layout.tileSize;
    const logicalHeight = layout.gridHeight * layout.tileSize;

    const backingWidth = Math.max(1, Math.round(rect.width * dpr));
    const backingHeight = Math.max(1, Math.round(rect.height * dpr));

    if (canvas.width !== backingWidth) canvas.width = backingWidth;
    if (canvas.height !== backingHeight) canvas.height = backingHeight;

    // CSS 尺寸与位置都对齐到整数设备像素，使 canvas 的设备矩形与内部像素 1:1 对应，
    // 浏览器直接按设备像素贴图，既不模糊也不会错位。
    canvas.style.width = `${backingWidth / dpr}px`;
    canvas.style.height = `${backingHeight / dpr}px`;
    canvas.style.left = `${Math.round(rect.left * dpr) / dpr}px`;
    canvas.style.top = `${Math.round(rect.top * dpr) / dpr}px`;

    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, backingWidth, backingHeight);

    const scaleX = backingWidth / logicalWidth;
    const scaleY = backingHeight / logicalHeight;

    // 1) 草地铺满整张地图
    fillTexture(
      context,
      textures.grass,
      0,
      0,
      backingWidth,
      backingHeight,
      scaleX,
      scaleY,
    );

    // 2) 土路
    for (const road of layout.roads) {
      fillTexture(
        context,
        textures.road,
        road.gridX * layout.tileSize * scaleX,
        road.gridY * layout.tileSize * scaleY,
        road.gridWidth * layout.tileSize * scaleX,
        road.gridHeight * layout.tileSize * scaleY,
        scaleX,
        scaleY,
      );
    }

    // 3) 广场
    const plaza = layout.plaza;
    fillTexture(
      context,
      textures.plaza,
      plaza.gridX * layout.tileSize * scaleX,
      plaza.gridY * layout.tileSize * scaleY,
      plaza.gridWidth * layout.tileSize * scaleX,
      plaza.gridHeight * layout.tileSize * scaleY,
      scaleX,
      scaleY,
    );

    // 4) 路缘描边（等价于原先 .map-road-curb 的 1px outline，画在道路外沿）
    //    用整数边界的实心色带而不是抗锯齿描边，避免边缘出现插值色；
    //    所有路段的色带合并成一条路径一次填充，路口重叠处不会被叠加两次半透明。
    const curbWidth = Math.max(1, Math.round(scaleX));
    context.fillStyle = CURB_COLOR;
    context.beginPath();
    for (const road of layout.roads) {
      const left = Math.round(road.gridX * layout.tileSize * scaleX);
      const top = Math.round(road.gridY * layout.tileSize * scaleY);
      const right = Math.round(
        (road.gridX + road.gridWidth) * layout.tileSize * scaleX,
      );
      const bottom = Math.round(
        (road.gridY + road.gridHeight) * layout.tileSize * scaleY,
      );

      // 上 / 下
      context.rect(left, top - curbWidth, right - left, curbWidth);
      context.rect(left, bottom, right - left, curbWidth);
      // 左 / 右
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
