import './interactiveMap.css';
import { content, mapUiText } from '../data/content';
import type { BuildingId, LayoutConfig, Point } from '../data/types';
import { landscapeLayout } from '../layouts/landscape';
import { portraitLayout } from '../layouts/portrait';
import { createPixelImage, DECORATION_ART, DECORATIONS, LANDMARK_ART } from './mapArt';
import {
  buildWalkableGrid,
  findShortestRoadPath,
  type WalkableGrid,
} from '../utils/pathfinding';

export interface InteractiveMapOptions {
  onBuildingArrive: (id: BuildingId) => void;
}

export interface InteractiveMapView {
  element: HTMLElement;
  setPaused: (paused: boolean) => void;
  syncLayout: () => void;
  destroy: () => void;
}

type LayoutMode = LayoutConfig['mode'];

interface WalkState {
  points: Point[];
  segmentLengths: number[];
  cumulativeLengths: number[];
  totalLength: number;
  startTime: number;
  durationMs: number;
  segIndex: number;
  targetBuilding: BuildingId | null;
}

const BUILDING_IDS: readonly BuildingId[] = [
  'intro',
  'projectA',
  'projectB',
  'skills',
  'honors',
  'contact',
];

const LAYOUTS: Record<LayoutMode, LayoutConfig> = {
  landscape: landscapeLayout,
  portrait: portraitLayout,
};

const CHAR_FRAME_SIZE = 24;
const CHAR_FEET_OFFSET_Y = 4;
const WALK_SPEED_PX_PER_SEC = 200;
const MIN_WALK_MS = 350;
const MAX_WALK_MS = 1300;
const EPSILON = 0.01;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function detectLayoutMode(): LayoutMode {
  return window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function clonePoint(p: Point): Point {
  return { x: p.x, y: p.y };
}

function computeWalkDuration(totalLength: number): number {
  const rawMs = (totalLength / WALK_SPEED_PX_PER_SEC) * 1000;
  return Math.round(Math.max(MIN_WALK_MS, Math.min(MAX_WALK_MS, rawMs)));
}

/** Create the dual-layer interactive pixel map view with grid road pathfinding. */
export function createInteractiveMapView(
  options: InteractiveMapOptions,
): InteractiveMapView {
  const viewportEl = el('div', 'map-viewport');
  viewportEl.setAttribute('role', 'region');
  viewportEl.setAttribute('aria-label', mapUiText.mapAriaLabel);

  const stageEl = el('div', 'map-stage');
  const labelsEl = el('div', 'map-labels');
  viewportEl.append(stageEl, labelsEl);

  const pathsEl = el('div', 'map-paths');
  pathsEl.setAttribute('aria-hidden', 'true');

  const decorationsEl = el('div', 'map-decorations');
  decorationsEl.setAttribute('aria-hidden', 'true');

  const plazaBtn = el('button', 'map-plaza');
  plazaBtn.type = 'button';
  plazaBtn.setAttribute('aria-label', mapUiText.plazaAriaLabel);

  const characterEl = el('div', 'map-character');
  characterEl.setAttribute('aria-hidden', 'true');
  const characterFlip = el('div', 'map-character-flip');
  characterEl.style.setProperty('--character-frame', `${CHAR_FRAME_SIZE}px`);
  characterFlip.append(
    el('span', 'map-character-sprite map-character-idle'),
    el('span', 'map-character-sprite map-character-walk'),
  );
  characterEl.append(characterFlip);

  let currentMode: LayoutMode = detectLayoutMode();
  let currentLayout: LayoutConfig = LAYOUTS[currentMode];
  let walkableGrid: WalkableGrid = buildWalkableGrid(currentLayout);
  let paused = false;
  let destroyed = false;

  let charPos: Point = clonePoint(currentLayout.spawnPoint);
  let facing: 1 | -1 = 1;
  let currentBuilding: BuildingId | null = null;
  let walkState: WalkState | null = null;
  let rafId: number | null = null;
  let initRafId: number | null = null;

  const buildingButtons = new Map<BuildingId, HTMLButtonElement>();
  const labelButtons = new Map<BuildingId, HTMLButtonElement>();

  function renderCharacter(): void {
    const feetY = charPos.y + CHAR_FEET_OFFSET_Y;
    const left = charPos.x - CHAR_FRAME_SIZE / 2;
    const top = feetY - CHAR_FRAME_SIZE;
    characterEl.style.transform = `translate(${left}px, ${top}px)`;
    characterEl.style.zIndex = String(10 + Math.round(feetY));
    characterFlip.style.transform = `scaleX(${facing})`;
    characterEl.dataset.x = String(Math.round(charPos.x));
    characterEl.dataset.y = String(Math.round(charPos.y));
    characterEl.dataset.facing = facing === 1 ? 'right' : 'left';
  }

  function updateActiveHighlight(activeId: BuildingId | null): void {
    for (const id of BUILDING_IDS) {
      const isActive = id === activeId;
      buildingButtons.get(id)?.classList.toggle('is-active', isActive);
      labelButtons.get(id)?.classList.toggle('is-active', isActive);
    }
  }

  function setHoverHighlight(id: BuildingId, hovered: boolean): void {
    if (paused) return;
    buildingButtons.get(id)?.classList.toggle('is-hovered', hovered);
    labelButtons.get(id)?.classList.toggle('is-hovered', hovered);
  }

  function stopWalkAnimation(): void {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    walkState = null;
    characterEl.classList.remove('is-walking');
  }

  function advanceWalkToTime(now: number): number {
    if (!walkState) return 1;

    const elapsed = Math.max(0, now - walkState.startTime);
    const progress = Math.min(1, elapsed / walkState.durationMs);
    const targetDist = progress * walkState.totalLength;

    let segIndex = walkState.segIndex;
    while (
      segIndex < walkState.segmentLengths.length - 1 &&
      walkState.cumulativeLengths[segIndex + 1] < targetDist
    ) {
      segIndex += 1;
    }
    walkState.segIndex = segIndex;

    const segStart = walkState.points[segIndex];
    const segEnd = walkState.points[segIndex + 1];
    const segLen = walkState.segmentLengths[segIndex];
    const localDist = targetDist - walkState.cumulativeLengths[segIndex];
    const localT = segLen > EPSILON ? Math.max(0, Math.min(1, localDist / segLen)) : 1;

    const dx = segEnd.x - segStart.x;
    if (Math.abs(dx) > 0.1) {
      facing = dx < 0 ? -1 : 1;
    }

    charPos = {
      x: segStart.x + dx * localT,
      y: segStart.y + (segEnd.y - segStart.y) * localT,
    };
    return progress;
  }

  function startWalk(targetBuilding: BuildingId | null): void {
    const now = performance.now();
    if (walkState) {
      advanceWalkToTime(now);
    }

    const targetPoint =
      targetBuilding !== null
        ? currentLayout.buildings[targetBuilding].doorPoint
        : currentLayout.spawnPoint;

    const points = findShortestRoadPath(walkableGrid, charPos, targetPoint);
    stopWalkAnimation();

    if (points.length < 2) {
      charPos = clonePoint(targetPoint);
      currentBuilding = targetBuilding;
      renderCharacter();
      updateActiveHighlight(targetBuilding);
      if (targetBuilding !== null) {
        options.onBuildingArrive(targetBuilding);
      }
      return;
    }

    const segmentLengths: number[] = [];
    const cumulativeLengths: number[] = [0];
    let totalLength = 0;

    for (let i = 0; i < points.length - 1; i += 1) {
      const segLen = distance(points[i], points[i + 1]);
      segmentLengths.push(segLen);
      totalLength += segLen;
      cumulativeLengths.push(totalLength);
    }

    if (totalLength < EPSILON) {
      charPos = clonePoint(targetPoint);
      currentBuilding = targetBuilding;
      renderCharacter();
      updateActiveHighlight(targetBuilding);
      if (targetBuilding !== null) {
        options.onBuildingArrive(targetBuilding);
      }
      return;
    }

    const durationMs = computeWalkDuration(totalLength);
    currentBuilding = null;
    updateActiveHighlight(targetBuilding);
    characterEl.dataset.walkMs = String(durationMs);

    walkState = {
      points,
      segmentLengths,
      cumulativeLengths,
      totalLength,
      startTime: now,
      durationMs,
      segIndex: 0,
      targetBuilding,
    };

    characterEl.classList.add('is-walking');
    rafId = window.requestAnimationFrame(stepWalk);
  }

  function stepWalk(now: number): void {
    if (!walkState || destroyed) return;

    const progress = advanceWalkToTime(now);
    renderCharacter();

    if (progress >= 1) {
      const arrivedId = walkState.targetBuilding;
      const finalPoint = walkState.points[walkState.points.length - 1];
      charPos = clonePoint(finalPoint);
      stopWalkAnimation();
      currentBuilding = arrivedId;
      renderCharacter();
      updateActiveHighlight(arrivedId);
      if (arrivedId !== null) {
        options.onBuildingArrive(arrivedId);
      }
      return;
    }

    rafId = window.requestAnimationFrame(stepWalk);
  }

  function handleBuildingSelect(id: BuildingId): void {
    if (paused || destroyed) return;

    const isSameInProgress = walkState !== null && walkState.targetBuilding === id;
    const isAlreadyDocked = walkState === null && currentBuilding === id;

    // Fast-track: second click on the active or docked building skips walking immediately.
    if (isSameInProgress || isAlreadyDocked) {
      stopWalkAnimation();
      const door = currentLayout.buildings[id].doorPoint;
      const dx = door.x - charPos.x;
      if (Math.abs(dx) > 0.1) {
        facing = dx < 0 ? -1 : 1;
      }
      charPos = clonePoint(door);
      currentBuilding = id;
      renderCharacter();
      updateActiveHighlight(id);
      options.onBuildingArrive(id);
      return;
    }

    startWalk(id);
  }

  function handlePlazaSelect(): void {
    if (paused || destroyed) return;
    if (walkState === null && currentBuilding === null) return;
    startWalk(null);
  }

  plazaBtn.addEventListener('click', handlePlazaSelect);

  /** Render road rectangles directly from `layout.roads` (single source of truth). */
  function renderRoads(layout: LayoutConfig): void {
    pathsEl.textContent = '';
    const tile = layout.tileSize;
    const curbs = el('div', 'map-road-curbs');
    const fills = el('div', 'map-road-fills');

    for (const road of layout.roads) {
      const left = `${road.gridX * tile}px`;
      const top = `${road.gridY * tile}px`;
      const width = `${road.gridWidth * tile}px`;
      const height = `${road.gridHeight * tile}px`;

      const curb = el('span', 'map-road-curb');
      curb.style.left = left;
      curb.style.top = top;
      curb.style.width = width;
      curb.style.height = height;
      curbs.append(curb);

      const fill = el('span', 'map-road-fill');
      fill.style.left = left;
      fill.style.top = top;
      fill.style.width = width;
      fill.style.height = height;
      fills.append(fill);
    }

    pathsEl.append(curbs, fills);
  }

  function applyPauseAttributes(): void {
    viewportEl.classList.toggle('is-paused', paused);
    const tabIndex = paused ? -1 : 0;
    plazaBtn.tabIndex = tabIndex;
    plazaBtn.setAttribute('aria-disabled', String(paused));
    for (const id of BUILDING_IDS) {
      const b = buildingButtons.get(id);
      const l = labelButtons.get(id);
      if (b) {
        b.tabIndex = tabIndex;
        b.setAttribute('aria-disabled', String(paused));
      }
      if (l) {
        l.tabIndex = tabIndex;
        l.setAttribute('aria-disabled', String(paused));
      }
    }
  }

  function updateScaleAndOverlay(): void {
    if (destroyed) return;
    const logicalW = currentLayout.gridWidth * currentLayout.tileSize;
    const logicalH = currentLayout.gridHeight * currentLayout.tileSize;

    const vw = viewportEl.clientWidth || window.innerWidth;
    const vh = viewportEl.clientHeight || window.innerHeight;
    const topSafe = currentLayout.topSafeAreaPx;
    const padX = currentLayout.mode === 'portrait' ? 12 : 24;
    const padTop = currentLayout.mode === 'portrait' ? 8 : 12;
    const padBottom = currentLayout.mode === 'portrait' ? 20 : 24;

    const availW = Math.max(1, vw - padX * 2);
    const availH = Math.max(1, vh - topSafe - padTop - padBottom);
    const scale = Math.min(availW / logicalW, availH / logicalH);

    const renderedW = logicalW * scale;
    const renderedH = logicalH * scale;
    const left = (vw - renderedW) / 2;
    const top = topSafe + padTop + (availH - renderedH) / 2;

    stageEl.style.width = `${logicalW}px`;
    stageEl.style.height = `${logicalH}px`;
    stageEl.style.left = `${left}px`;
    stageEl.style.top = `${top}px`;
    stageEl.style.transform = `scale(${scale})`;

    labelsEl.style.left = `${left}px`;
    labelsEl.style.top = `${top}px`;
    labelsEl.style.width = `${renderedW}px`;
    labelsEl.style.height = `${renderedH}px`;
  }

  function rebuildSceneForLayout(layout: LayoutConfig): void {
    viewportEl.dataset.layoutMode = layout.mode;
    stageEl.textContent = '';
    labelsEl.textContent = '';
    buildingButtons.clear();
    labelButtons.clear();

    const tile = layout.tileSize;
    renderRoads(layout);

    decorationsEl.replaceChildren();
    for (const [kind, x, y] of DECORATIONS[layout.mode]) {
      const { file, width, height } = DECORATION_ART[kind];
      const image = createPixelImage(file, width, height);
      image.style.left = `${x}px`;
      image.style.top = `${y}px`;
      decorationsEl.append(image);
    }

    plazaBtn.style.left = `${layout.plaza.gridX * tile}px`;
    plazaBtn.style.top = `${layout.plaza.gridY * tile}px`;
    plazaBtn.style.width = `${layout.plaza.gridWidth * tile}px`;
    plazaBtn.style.height = `${layout.plaza.gridHeight * tile}px`;

    stageEl.append(pathsEl, plazaBtn, decorationsEl);

    for (const id of BUILDING_IDS) {
      const b = layout.buildings[id];
      const info = content[id];
      const art = LANDMARK_ART[id];

      const buildingBtn = el('button', `map-building map-building--${id}`);
      buildingBtn.type = 'button';
      buildingBtn.dataset.building = id;
      buildingBtn.setAttribute('aria-label', info.mapLabel);
      buildingBtn.style.left = `${b.gridX * tile}px`;
      buildingBtn.style.top = `${b.gridY * tile}px`;
      buildingBtn.style.width = `${b.gridWidth * tile}px`;
      buildingBtn.style.height = `${b.gridHeight * tile}px`;
      buildingBtn.style.zIndex = String(10 + (b.gridY + b.gridHeight) * tile);

      const image = createPixelImage(art.file, 64, art.height);
      image.className = 'map-landmark';
      buildingBtn.append(image);

      buildingBtn.addEventListener('click', () => handleBuildingSelect(id));
      buildingBtn.addEventListener('mouseenter', () => setHoverHighlight(id, true));
      buildingBtn.addEventListener('mouseleave', () => setHoverHighlight(id, false));
      stageEl.append(buildingBtn);
      buildingButtons.set(id, buildingBtn);

      const labelBtn = el('button', `map-label map-label--${id}`, info.mapLabel);
      labelBtn.type = 'button';
      labelBtn.dataset.building = id;
      const leftPct = ((b.gridX + b.gridWidth / 2) / layout.gridWidth) * 100;
      const artTop = (b.gridY + b.gridHeight) * tile - art.height + art.transparentTop;
      const topPct = (artTop / (layout.gridHeight * tile)) * 100;
      labelBtn.style.left = `${leftPct}%`;
      labelBtn.style.top = `${topPct}%`;

      labelBtn.addEventListener('click', () => handleBuildingSelect(id));
      labelBtn.addEventListener('mouseenter', () => setHoverHighlight(id, true));
      labelBtn.addEventListener('mouseleave', () => setHoverHighlight(id, false));
      labelsEl.append(labelBtn);
      labelButtons.set(id, labelBtn);
    }

    stageEl.append(characterEl);
    applyPauseAttributes();
    updateScaleAndOverlay();
  }

  function handleResize(): void {
    if (destroyed || viewportEl.hidden) return;
    const nextMode = detectLayoutMode();

    // Only reset walk & position when actually switching between landscape and portrait.
    if (nextMode !== currentMode) {
      stopWalkAnimation();
      currentMode = nextMode;
      currentLayout = LAYOUTS[currentMode];
      walkableGrid = buildWalkableGrid(currentLayout);
      charPos = clonePoint(currentLayout.spawnPoint);
      facing = 1;
      currentBuilding = null;
      rebuildSceneForLayout(currentLayout);
      renderCharacter();
      updateActiveHighlight(null);
      return;
    }

    // Same-mode resize (e.g. mobile address bar collapse/expand): rescale only, no teleport.
    updateScaleAndOverlay();
  }

  rebuildSceneForLayout(currentLayout);
  renderCharacter();

  window.addEventListener('resize', handleResize);
  window.visualViewport?.addEventListener('resize', handleResize);
  initRafId = window.requestAnimationFrame(() => {
    initRafId = null;
    updateScaleAndOverlay();
  });

  return {
    element: viewportEl,
    setPaused(nextPaused: boolean): void {
      paused = nextPaused;
      applyPauseAttributes();
    },
    syncLayout(): void {
      handleResize();
    },
    destroy(): void {
      destroyed = true;
      stopWalkAnimation();
      if (initRafId !== null) {
        window.cancelAnimationFrame(initRafId);
        initRafId = null;
      }
      window.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
      viewportEl.remove();
    },
  };
}
