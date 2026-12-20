/**
 * 逐帧精灵动画驱动。
 *
 * 背景：iOS Safari（WebKit）会把带 transform 的元素提升为独立合成层，
 * 该层的栅格化比例不含父级 `transform: scale()`，合成时再按父级比例做双线性放大，
 * 于是 `image-rendering: pixelated` 失效，角色 / 小蛇被糊化。
 *
 * 方案：把精灵条切成 N 张独立的 <img>（每帧一张），用 `visibility` 的
 * step-end 关键帧做切帧。visibility 不是可合成属性，帧图始终画在地图图层里，
 * 因此和地标一样由 `image-rendering: pixelated` 以最近邻放大，保持锐利。
 */

/** 已注入的关键帧集合，避免重复插入 <style>。 */
const injectedKeyframes = new Set<string>();

function percent(value: number): string {
  return `${Math.round(value * 1000) / 1000}%`;
}

/**
 * 为一整套帧生成 visibility 关键帧：
 * 第 i 帧仅在 [i/n, (i+1)/n) 区间可见，末帧保持可见（一次性动画停在末帧，不闪白）。
 */
export function ensureFrameKeyframes(prefix: string, frameCount: number): void {
  if (injectedKeyframes.has(prefix)) return;
  injectedKeyframes.add(prefix);

  const chunks: string[] = [];
  for (let index = 0; index < frameCount; index += 1) {
    const start = (index / frameCount) * 100;
    const end = ((index + 1) / frameCount) * 100;
    const stops: string[] = [];

    if (index === 0) {
      stops.push(`0%{visibility:visible}`);
      stops.push(`${percent(end)}{visibility:hidden}`);
    } else {
      stops.push(`0%{visibility:hidden}`);
      stops.push(`${percent(start)}{visibility:visible}`);
      if (index === frameCount - 1) {
        stops.push(`100%{visibility:visible}`);
      } else {
        stops.push(`${percent(end)}{visibility:hidden}`);
      }
    }

    chunks.push(`@keyframes ${prefix}-${index}{${stops.join('')}}`);
  }

  const style = document.createElement('style');
  style.setAttribute('data-map-sprite-keyframes', prefix);
  style.textContent = chunks.join('\n');
  document.head.append(style);
}

/** 给一组帧图套上同一条动画（每帧使用各自的 keyframes）。 */
export function applyFrameAnimation(
  frames: HTMLImageElement[],
  keyframePrefix: string,
  durationMs: number,
  looping: boolean,
  delayMs: number,
): void {
  const iteration = looping ? 'infinite' : '1';
  const fillMode = looping ? 'none' : 'forwards';

  frames.forEach((frame, index) => {
    frame.style.animation =
      `${keyframePrefix}-${index} ${durationMs}ms step-end ${delayMs}ms ${iteration} ${fillMode}`;
  });
}

/** 清除帧图上的动画（回落到基础样式 visibility: hidden）。 */
export function clearFrameAnimation(frames: HTMLImageElement[]): void {
  for (const frame of frames) {
    frame.style.animation = '';
  }
}
