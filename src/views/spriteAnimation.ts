/**
 * 精灵动画时间轴。
 *
 * 角色 / 小蛇不再走 CSS `@keyframes` 切帧：帧索引只由时间戳计算，
 * 转身时沿用同一条 startedAt，因此相位连续、不会跳回第 0 帧。
 */

/** 按已播放时长计算当前帧索引。一次性动画停在末帧。 */
export function frameIndexAt(
  elapsedMs: number,
  frameCount: number,
  durationMs: number,
  looping: boolean,
): number {
  if (frameCount <= 0) return 0;
  if (durationMs <= 0) return 0;

  const elapsed = Math.max(0, elapsedMs);
  if (!looping) {
    if (elapsed >= durationMs) return frameCount - 1;
    return Math.min(frameCount - 1, Math.floor((elapsed / durationMs) * frameCount));
  }

  const wrapped = elapsed % durationMs;
  return Math.min(frameCount - 1, Math.floor((wrapped / durationMs) * frameCount));
}

/** 距离下一帧切换还剩多少毫秒（用于待机时按帧边界唤醒，避免空刷）。 */
export function msUntilNextFrame(
  elapsedMs: number,
  frameCount: number,
  durationMs: number,
  looping: boolean,
): number {
  if (frameCount <= 0 || durationMs <= 0) return durationMs;
  const frameDuration = durationMs / frameCount;
  const elapsed = Math.max(0, elapsedMs);

  if (!looping) {
    if (elapsed >= durationMs) return Number.POSITIVE_INFINITY;
    const index = Math.min(
      frameCount - 1,
      Math.floor((elapsed / durationMs) * frameCount),
    );
    return Math.max(1, (index + 1) * frameDuration - elapsed);
  }

  const wrapped = elapsed % durationMs;
  const index = Math.min(
    frameCount - 1,
    Math.floor((wrapped / durationMs) * frameCount),
  );
  return Math.max(1, (index + 1) * frameDuration - wrapped);
}
