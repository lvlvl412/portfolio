import type { LayoutConfig } from '../data/types';
import type { GroundRect } from './mapGround';
import type { PixelSpan } from './spriteBank';

/**
 * 角色 / 小蛇独立画布。
 *
 * 挂在 .map-viewport 下，与地表 canvas 一样按物理设备像素 1:1 对齐，
 * 彻底离开 .map-stage 的 transform: scale()。绘制只用整数 fillRect 扫描段，
 * 避免 iOS CoreAnimation 对 CSS 切帧图层做降分辨率缓存。
 */

export interface ActorDrawItem {
  worldX: number;
  worldY: number;
  feetY: number;
  spans: PixelSpan[];
}

export interface ActorRenderer {
  element: HTMLCanvasElement;
  update(layout: LayoutConfig, rect: GroundRect): void;
  draw(layout: LayoutConfig, items: ActorDrawItem[]): void;
  destroy(): void;
}

export function createActorRenderer(): ActorRenderer {
  const canvas = document.createElement('canvas');
  canvas.className = 'map-actors-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.paintMode = 'fillRect';

  const context = canvas.getContext('2d');
  let layout: LayoutConfig | null = null;
  let rect: GroundRect | null = null;
  let destroyed = false;

  function syncCanvasSize(): { backingWidth: number; backingHeight: number } | null {
    if (!rect) return null;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const backingWidth = Math.max(1, Math.round(rect.width * dpr));
    const backingHeight = Math.max(1, Math.round(rect.height * dpr));

    if (canvas.width !== backingWidth) canvas.width = backingWidth;
    if (canvas.height !== backingHeight) canvas.height = backingHeight;

    canvas.style.width = `${backingWidth / dpr}px`;
    canvas.style.height = `${backingHeight / dpr}px`;
    canvas.style.left = `${Math.round(rect.left * dpr) / dpr}px`;
    canvas.style.top = `${Math.round(rect.top * dpr) / dpr}px`;

    return { backingWidth, backingHeight };
  }

  return {
    element: canvas,
    update(nextLayout: LayoutConfig, nextRect: GroundRect): void {
      if (destroyed) return;
      layout = nextLayout;
      rect = nextRect;
      syncCanvasSize();
    },
    draw(nextLayout: LayoutConfig, items: ActorDrawItem[]): void {
      if (destroyed || !context) return;
      layout = nextLayout;
      const size = syncCanvasSize();
      if (!size || !layout) return;

      const { backingWidth, backingHeight } = size;
      const logicalWidth = layout.gridWidth * layout.tileSize;
      const logicalHeight = layout.gridHeight * layout.tileSize;
      const scaleX = backingWidth / logicalWidth;
      const scaleY = backingHeight / logicalHeight;

      context.imageSmoothingEnabled = false;
      context.clearRect(0, 0, backingWidth, backingHeight);

      const ordered = items.slice().sort((a, b) => a.feetY - b.feetY);
      for (const item of ordered) {
        for (const span of item.spans) {
          const dx0 = Math.round((item.worldX + span.x) * scaleX);
          const dx1 = Math.round((item.worldX + span.x + span.len) * scaleX);
          const dy0 = Math.round((item.worldY + span.y) * scaleY);
          const dy1 = Math.round((item.worldY + span.y + 1) * scaleY);
          const width = dx1 - dx0;
          const height = dy1 - dy0;
          if (width <= 0 || height <= 0) continue;
          context.fillStyle = span.rgba;
          context.fillRect(dx0, dy0, width, height);
        }
      }
    },
    destroy(): void {
      destroyed = true;
      layout = null;
      rect = null;
    },
  };
}
