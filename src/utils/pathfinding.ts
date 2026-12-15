import type { GridRect, LayoutConfig, Point } from '../data/types';

export interface TileCoord {
  x: number;
  y: number;
}

export interface WalkableGrid {
  width: number;
  height: number;
  tileSize: number;
  cells: boolean[][];
}

interface SearchNode {
  state: number;
  cost: number;
}

const DIRS: readonly TileCoord[] = [
  { x: 0, y: -1 }, // 0: North
  { x: 1, y: 0 }, // 1: East
  { x: 0, y: 1 }, // 2: South
  { x: -1, y: 0 }, // 3: West
];

const DIR_NONE = 4;
const DIR_COUNT = 5;
const TURN_PENALTY = 0.2;
const EPSILON = 0.01;

function clonePoint(p: Point): Point {
  return { x: p.x, y: p.y };
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function markRect(cells: boolean[][], rect: GridRect, value: boolean): void {
  const height = cells.length;
  const width = height > 0 ? cells[0].length : 0;
  const startY = Math.max(0, rect.gridY);
  const endY = Math.min(height, rect.gridY + rect.gridHeight);
  const startX = Math.max(0, rect.gridX);
  const endX = Math.min(width, rect.gridX + rect.gridWidth);

  for (let y = startY; y < endY; y += 1) {
    for (let x = startX; x < endX; x += 1) {
      cells[y][x] = value;
    }
  }
}

/**
 * Build the single source-of-truth boolean walkability grid:
 * only plaza + roads are walkable; grass and building footprints are blocked.
 */
export function buildWalkableGrid(layout: LayoutConfig): WalkableGrid {
  const cells: boolean[][] = Array.from({ length: layout.gridHeight }, () =>
    Array<boolean>(layout.gridWidth).fill(false),
  );

  markRect(cells, layout.plaza, true);
  for (const road of layout.roads) {
    markRect(cells, road, true);
  }
  for (const building of Object.values(layout.buildings)) {
    markRect(cells, building, false);
  }

  return {
    width: layout.gridWidth,
    height: layout.gridHeight,
    tileSize: layout.tileSize,
    cells,
  };
}

export function isTileWalkable(grid: WalkableGrid, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= grid.width || ty >= grid.height) return false;
  return grid.cells[ty][tx];
}

export function tileCenter(grid: WalkableGrid, tile: TileCoord): Point {
  return {
    x: (tile.x + 0.5) * grid.tileSize,
    y: (tile.y + 0.5) * grid.tileSize,
  };
}

export function isPointWalkable(grid: WalkableGrid, point: Point): boolean {
  const tx = Math.floor(point.x / grid.tileSize);
  const ty = Math.floor(point.y / grid.tileSize);
  return isTileWalkable(grid, tx, ty);
}

/** Verify every sampled logical pixel along segment [a, b] lies on walkable tiles. */
export function isSegmentWalkable(grid: WalkableGrid, a: Point, b: Point): boolean {
  const len = distance(a, b);
  const steps = Math.max(1, Math.ceil(len));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const sample = {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    };
    if (!isPointWalkable(grid, sample)) return false;
  }
  return true;
}

/**
 * Map a logical pixel position to a walkable tile, checking tiny boundary
 * offsets so points lying on tile seams resolve cleanly.
 */
export function pointToWalkableTile(grid: WalkableGrid, point: Point): TileCoord | null {
  const rawX = Math.floor(point.x / grid.tileSize);
  const rawY = Math.floor(point.y / grid.tileSize);
  if (isTileWalkable(grid, rawX, rawY)) {
    return { x: rawX, y: rawY };
  }

  let best: TileCoord | null = null;
  let bestDist = Infinity;

  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const tx = rawX + dx;
      const ty = rawY + dy;
      if (!isTileWalkable(grid, tx, ty)) continue;
      const center = tileCenter(grid, { x: tx, y: ty });
      const d = distance(point, center);
      if (d < bestDist) {
        bestDist = d;
        best = { x: tx, y: ty };
      }
    }
  }

  return best;
}

function pushHeap(heap: SearchNode[], node: SearchNode): void {
  heap.push(node);
  let i = heap.length - 1;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (heap[parent].cost <= heap[i].cost) break;
    const tmp = heap[parent];
    heap[parent] = heap[i];
    heap[i] = tmp;
    i = parent;
  }
}

function popHeap(heap: SearchNode[]): SearchNode | undefined {
  if (heap.length === 0) return undefined;
  const top = heap[0];
  const last = heap.pop()!;
  if (heap.length > 0) {
    heap[0] = last;
    let i = 0;
    const len = heap.length;
    while (true) {
      let smallest = i;
      const left = i * 2 + 1;
      const right = left + 1;
      if (left < len && heap[left].cost < heap[smallest].cost) smallest = left;
      if (right < len && heap[right].cost < heap[smallest].cost) smallest = right;
      if (smallest === i) break;
      const tmp = heap[i];
      heap[i] = heap[smallest];
      heap[smallest] = tmp;
      i = smallest;
    }
  }
  return top;
}

function inferEntryDirection(from: Point, to: Point): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.hypot(dx, dy) < 0.5) return DIR_NONE;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx > 0 ? 1 : 3;
  }
  return dy > 0 ? 2 : 0;
}

/**
 * Merge consecutive duplicate and forward-collinear points into minimal
 * straight-line corner waypoints.
 */
function mergeCollinearPoints(rawPoints: Point[]): Point[] {
  const deduped: Point[] = [];
  for (const pt of rawPoints) {
    const prev = deduped[deduped.length - 1];
    if (!prev || distance(prev, pt) >= EPSILON) {
      deduped.push(clonePoint(pt));
    }
  }

  if (deduped.length <= 2) return deduped;

  const merged: Point[] = [deduped[0]];
  for (let i = 1; i < deduped.length - 1; i += 1) {
    const a = merged[merged.length - 1];
    const b = deduped[i];
    const c = deduped[i + 1];

    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const bcx = c.x - b.x;
    const bcy = c.y - b.y;
    const cross = Math.abs(abx * bcy - aby * bcx);
    const dot = abx * bcx + aby * bcy;

    if (cross < EPSILON && dot >= 0) {
      continue;
    }
    merged.push(b);
  }
  merged.push(deduped[deduped.length - 1]);
  return merged;
}

function getCandidateStartTiles(
  grid: WalkableGrid,
  startPos: Point,
  curTile: TileCoord,
): TileCoord[] {
  const candidates: TileCoord[] = [curTile];

  for (const dir of DIRS) {
    const nx = curTile.x + dir.x;
    const ny = curTile.y + dir.y;
    if (!isTileWalkable(grid, nx, ny)) continue;
    const center = tileCenter(grid, { x: nx, y: ny });
    const axisAligned =
      Math.abs(startPos.x - center.x) < 0.5 || Math.abs(startPos.y - center.y) < 0.5;
    if (axisAligned && isSegmentWalkable(grid, startPos, center)) {
      candidates.push({ x: nx, y: ny });
    }
  }

  return candidates;
}

/**
 * Compute shortest walkable road/plaza polyline from logical `startPos` to
 * `targetPos`, using 4-way Dijkstra with turn penalty and collinear merging.
 */
export function findShortestRoadPath(
  grid: WalkableGrid,
  startPos: Point,
  targetPos: Point,
): Point[] {
  if (distance(startPos, targetPos) < EPSILON) {
    return [clonePoint(targetPos)];
  }

  const sameAxis =
    Math.abs(startPos.x - targetPos.x) < EPSILON ||
    Math.abs(startPos.y - targetPos.y) < EPSILON;
  if (sameAxis && isSegmentWalkable(grid, startPos, targetPos)) {
    return [clonePoint(startPos), clonePoint(targetPos)];
  }

  const curTile = pointToWalkableTile(grid, startPos);
  const targetTile = pointToWalkableTile(grid, targetPos);
  if (!curTile || !targetTile) return [];

  if (curTile.x === targetTile.x && curTile.y === targetTile.y) {
    return isSegmentWalkable(grid, startPos, targetPos)
      ? [clonePoint(startPos), clonePoint(targetPos)]
      : [];
  }

  const totalStates = grid.width * grid.height * DIR_COUNT;
  const dist = new Float64Array(totalStates);
  dist.fill(Infinity);
  const parent = new Int32Array(totalStates);
  parent.fill(-1);

  const heap: SearchNode[] = [];
  const startCandidates = getCandidateStartTiles(grid, startPos, curTile);

  for (const tile of startCandidates) {
    const center = tileCenter(grid, tile);
    const entryDir = inferEntryDirection(startPos, center);
    const entryCost = distance(startPos, center) / grid.tileSize;
    const state = (tile.y * grid.width + tile.x) * DIR_COUNT + entryDir;
    if (entryCost < dist[state]) {
      dist[state] = entryCost;
      parent[state] = -1;
      pushHeap(heap, { state, cost: entryCost });
    }
  }

  let goalState = -1;

  while (heap.length > 0) {
    const current = popHeap(heap)!;
    if (current.cost > dist[current.state]) continue;

    const dir = current.state % DIR_COUNT;
    const cellIdx = (current.state - dir) / DIR_COUNT;
    const x = cellIdx % grid.width;
    const y = (cellIdx - x) / grid.width;

    if (x === targetTile.x && y === targetTile.y) {
      goalState = current.state;
      break;
    }

    for (let nextDir = 0; nextDir < DIRS.length; nextDir += 1) {
      const nx = x + DIRS[nextDir].x;
      const ny = y + DIRS[nextDir].y;
      if (!isTileWalkable(grid, nx, ny)) continue;

      const turnCost = dir === DIR_NONE || dir === nextDir ? 0 : TURN_PENALTY;
      const nextCost = current.cost + 1 + turnCost;
      const nextState = (ny * grid.width + nx) * DIR_COUNT + nextDir;

      if (nextCost < dist[nextState]) {
        dist[nextState] = nextCost;
        parent[nextState] = current.state;
        pushHeap(heap, { state: nextState, cost: nextCost });
      }
    }
  }

  if (goalState === -1) return [];

  const tilePath: TileCoord[] = [];
  let trace = goalState;
  while (trace !== -1) {
    const dir = trace % DIR_COUNT;
    const cellIdx = (trace - dir) / DIR_COUNT;
    const x = cellIdx % grid.width;
    const y = (cellIdx - x) / grid.width;
    tilePath.push({ x, y });
    trace = parent[trace];
  }
  tilePath.reverse();

  const rawWaypoints: Point[] = [clonePoint(startPos)];
  for (let i = 0; i < tilePath.length; i += 1) {
    const center = tileCenter(grid, tilePath[i]);
    if (i === tilePath.length - 1 && tilePath.length >= 2) {
      const prevCenter = tileCenter(grid, tilePath[i - 1]);
      const sameHorizontal =
        Math.abs(prevCenter.y - center.y) < EPSILON &&
        Math.abs(targetPos.y - center.y) < EPSILON;
      const sameVertical =
        Math.abs(prevCenter.x - center.x) < EPSILON &&
        Math.abs(targetPos.x - center.x) < EPSILON;
      const forwardDot =
        (targetPos.x - prevCenter.x) * (center.x - prevCenter.x) +
        (targetPos.y - prevCenter.y) * (center.y - prevCenter.y);

      if (
        (sameHorizontal || sameVertical) &&
        forwardDot >= 0 &&
        isSegmentWalkable(grid, prevCenter, targetPos)
      ) {
        rawWaypoints.push(clonePoint(targetPos));
        continue;
      }
    }
    rawWaypoints.push(center);
  }

  rawWaypoints.push(clonePoint(targetPos));
  return mergeCollinearPoints(rawWaypoints);
}
