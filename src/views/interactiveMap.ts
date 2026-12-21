import './interactiveMap.css';
import { content, mapUiText } from '../data/content';
import type { BuildingId, LayoutConfig, Point } from '../data/types';
import { landscapeLayout } from '../layouts/landscape';
import { portraitLayout } from '../layouts/portrait';
import {
  CHAR_FRAME_SIZE,
  CHAR_WAVE_DURATION_MS,
  CHARACTER_ART,
  createPixelImage,
  DECORATION_ART,
  DECORATIONS,
  LANDMARK_ART,
  LANDMARK_PROP_ZONES,
  PET_ART,
  PET_EMERGE_MS,
  type PetArtState,
  PET_FRAME_SIZE,
  PET_RETREAT_MS,
} from './mapArt';
import { createActorRenderer, type ActorDrawItem } from './mapActors';
import { createGroundRenderer } from './mapGround';
import {
  createSpriteBank,
  createSpritePlayback,
  currentCompiledFrame,
  currentFrameIndex,
  playSprite,
  reorientSprite,
} from './spriteBank';
import {
  buildWalkableGrid,
  findShortestRoadPath,
  isPointWalkable,
  type WalkableGrid,
} from '../utils/pathfinding';

export interface InteractiveMapOptions {
  onBuildingArrive: (id: BuildingId) => void;
}

export interface InteractiveMapView {
  element: HTMLElement;
  setPaused: (paused: boolean) => void;
  triggerEntranceWave: () => void;
  syncLayout: () => void;
  destroy: () => void;
}

type LayoutMode = LayoutConfig['mode'];
type CharacterAnimation = 'idle' | 'walk' | 'wave';
type PetState = 'hidden' | 'emerging' | 'idle' | 'retreating';
type FacingDir = 1 | -1;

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

interface BoxRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface PetPlacement {
  x: number;
  feetY: number;
  side: FacingDir;
  facing: FacingDir;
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

const CHAR_FEET_OFFSET_Y = 4;
const ENTRANCE_WAVE_DELAY_MS = 300;
const HOVER_WAVE_DWELL_MS = 150;
const PET_IDLE_DELAY_MS = 2500;
const WAVE_COOLDOWN_MS = 3000;
const WALK_SPEED_PX_PER_SEC = 200;
const MIN_WALK_MS = 350;
const MAX_WALK_MS = 1300;
const EPSILON = 0.01;

// Native pixel geometry (16px = 1 tile):
// PET_OFFSET_X = 16 leaves a 2-3px breathing gap between character silhouette and snake body.
const PET_OFFSET_X = 16;
const PET_OFFSET_Y = 2;
const PET_BODY_HALF_W = 6;
const PET_BODY_HEIGHT = 9;
const MAP_SAFE_MARGIN_X = 6;
const MAP_SAFE_MARGIN_TOP = 6;
const MAP_SAFE_MARGIN_BOTTOM = 4;
const DECO_AVOID_PAD = 2;

// Desktop hover interaction radii (16px = 1 tile):
const LOOK_RADIUS_PX = 3.75 * 16;
const LOOK_DEADZONE_PX = 0.4 * 16;
const WAVE_RADIUS_PX = 1.5 * 16;
const WAVE_EXIT_RADIUS_PX = 1.9 * 16;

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

function rectsOverlap(a: BoxRect, b: BoxRect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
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

  // 静态地表与角色层都挂在 viewport 下，离开 transform: scale() 的 stage，
  // 内部像素直接对齐设备像素，WebKit 不需要二次插值。
  const ground = createGroundRenderer();
  const actors = createActorRenderer();
  viewportEl.append(ground.element, stageEl, actors.element);

  const decorationsEl = el('div', 'map-decorations');
  decorationsEl.setAttribute('aria-hidden', 'true');

  const plazaBtn = el('button', 'map-plaza');
  plazaBtn.type = 'button';
  plazaBtn.setAttribute('aria-label', mapUiText.plazaAriaLabel);

  // Character hit wrapper (visuals are drawn on the actor canvas)
  const characterEl = el('div', 'map-character');
  characterEl.setAttribute('aria-hidden', 'true');
  characterEl.dataset.animation = 'idle';

  const characterBank = createSpriteBank(CHARACTER_ART, CHAR_FRAME_SIZE);
  const characterPlayback = createSpritePlayback();

  const characterHitBtn = el('button', 'map-character-hit');
  characterHitBtn.type = 'button';
  characterHitBtn.tabIndex = -1;
  characterHitBtn.setAttribute('aria-hidden', 'true');
  characterEl.append(characterHitBtn);

  // Independent Python pet hit wrapper (sibling of characterEl)
  const petEl = el('div', 'map-pet');
  petEl.setAttribute('aria-hidden', 'true');
  petEl.dataset.state = 'hidden';

  const petBank = createSpriteBank(PET_ART, PET_FRAME_SIZE);
  const petPlayback = createSpritePlayback();

  const petHitBtn = el('button', 'map-pet-hit');
  petHitBtn.type = 'button';
  petHitBtn.tabIndex = -1;
  petHitBtn.setAttribute('aria-hidden', 'true');
  petEl.append(petHitBtn);

  viewportEl.append(characterEl, petEl, labelsEl);

  const waveReady = characterBank.ready.then(() => true);
  const petAssetsReady = petBank.ready.then(() => true);

  void characterBank.ready.then(() => {
    if (destroyed) return;
    lastActorKey = '';
    renderActors(performance.now());
  });
  void petBank.ready.then(() => {
    if (destroyed) return;
    lastActorKey = '';
    renderActors(performance.now());
  });

  const hoverPointerMedia = window.matchMedia('(hover: hover) and (pointer: fine)');

  let currentMode: LayoutMode = detectLayoutMode();
  let currentLayout: LayoutConfig = LAYOUTS[currentMode];
  let walkableGrid: WalkableGrid = buildWalkableGrid(currentLayout);
  let paused = false;
  let destroyed = false;

  let charPos: Point = clonePoint(currentLayout.spawnPoint);
  let facing: FacingDir = 1;
  /** 当前角色精灵朝向（与 facing 同步，用于切换镜像帧组）。 */
  let characterOrientation: FacingDir = 1;
  let currentBuilding: BuildingId | null = null;
  let walkState: WalkState | null = null;
  let rafId: number | null = null;
  let initRafId: number | null = null;
  let actorRafId: number | null = null;
  let lastActorKey = '';
  let mapOverlay = { left: 0, top: 0, width: 0, height: 0, scaleX: 1, scaleY: 1 };

  // Wave interaction state
  let waveTimer: number | null = null;
  let entranceWaveTimer: number | null = null;
  let hoverWaveDwellTimer: number | null = null;
  let hasPlayedEntranceWave = false;
  let lastWaveAt = -Infinity;
  let wasInWaveZone = false;

  // Independent Python pet state machine (strict single-snake lock)
  let petState: PetState = 'hidden';
  let petPos: Point = { x: charPos.x + PET_OFFSET_X, y: charPos.y + CHAR_FEET_OFFSET_Y + PET_OFFSET_Y };
  let petFacing: FacingDir = 1;
  let petSide: FacingDir = 1;
  /** 当前小蛇精灵朝向。 */
  let petOrientation: FacingDir = 1;
  let petIdleTimer: number | null = null;
  let petPhaseTimer: number | null = null;
  let pendingPetSpawn = false;

  const buildingButtons = new Map<BuildingId, HTMLButtonElement>();
  const labelButtons = new Map<BuildingId, HTMLButtonElement>();

  function getCharFeetY(): number {
    return charPos.y + CHAR_FEET_OFFSET_Y;
  }

  function setCharacterAnimation(anim: CharacterAnimation): void {
    characterEl.dataset.animation = anim;
    // 与原行为一致：同名状态不重启动画（待机 / 招手循环不会被重置）
    if (characterPlayback.state === anim && characterPlayback.frameCount > 0) {
      return;
    }
    const definition = CHARACTER_ART[anim];
    playSprite(
      characterPlayback,
      anim,
      definition.frames,
      definition.durationMs,
      true,
      performance.now(),
    );
  }

  function placeHitWrapper(
    node: HTMLElement,
    logicalLeft: number,
    logicalTop: number,
    logicalWidth: number,
    logicalHeight: number,
  ): void {
    node.style.left = `${mapOverlay.left + logicalLeft * mapOverlay.scaleX}px`;
    node.style.top = `${mapOverlay.top + logicalTop * mapOverlay.scaleY}px`;
    node.style.width = `${logicalWidth * mapOverlay.scaleX}px`;
    node.style.height = `${logicalHeight * mapOverlay.scaleY}px`;
  }

  function renderActors(now: number): void {
    if (destroyed) return;

    const charFeetY = getCharFeetY();
    const charWorldX = charPos.x - CHAR_FRAME_SIZE / 2;
    const charWorldY = charFeetY - CHAR_FRAME_SIZE;
    const charFrame = currentFrameIndex(characterPlayback, now);
    const petFrame = petState === 'hidden' ? -1 : currentFrameIndex(petPlayback, now);

    const key = [
      charPos.x,
      charPos.y,
      facing,
      characterPlayback.state,
      charFrame,
      petState,
      petPos.x,
      petPos.y,
      petFacing,
      petFrame,
      mapOverlay.width,
      mapOverlay.height,
      currentLayout.mode,
    ].join('|');

    if (key === lastActorKey) return;
    lastActorKey = key;

    const items: ActorDrawItem[] = [];
    const characterFrame = currentCompiledFrame(characterBank, characterPlayback, now);
    if (characterFrame) {
      items.push({
        worldX: charWorldX,
        worldY: charWorldY,
        feetY: charFeetY,
        spans: characterFrame.spans,
      });
    }
    if (petState !== 'hidden') {
      const petFrameData = currentCompiledFrame(petBank, petPlayback, now);
      if (petFrameData) {
        items.push({
          worldX: petPos.x - PET_FRAME_SIZE / 2,
          worldY: petPos.y - PET_FRAME_SIZE,
          feetY: petPos.y,
          spans: petFrameData.spans,
        });
      }
    }
    actors.draw(currentLayout, items);
    characterEl.dataset.frame = String(charFrame);
    petEl.dataset.frame = String(Math.max(0, petFrame));
  }

  function syncHitZOrder(): void {
    const charFeetY = getCharFeetY();
    const petVisible = petState !== 'hidden';
    // 热区必须低于招牌（z-index 20），角色 / 小蛇之间仍按脚底 Y 排序。
    characterEl.style.zIndex = String(!petVisible || charFeetY >= petPos.y ? 6 : 5);
    petEl.style.zIndex = String(petVisible && petPos.y > charFeetY ? 6 : 5);
  }

  function renderCharacter(): void {
    const feetY = getCharFeetY();
    const left = charPos.x - CHAR_FRAME_SIZE / 2;
    const top = feetY - CHAR_FRAME_SIZE;
    placeHitWrapper(characterEl, left, top, CHAR_FRAME_SIZE, CHAR_FRAME_SIZE);
    syncHitZOrder();
    if (facing !== characterOrientation) {
      characterOrientation = facing;
      reorientSprite(characterPlayback, facing);
    }
    characterEl.dataset.x = String(Math.round(charPos.x));
    characterEl.dataset.y = String(Math.round(charPos.y));
    characterEl.dataset.feetY = String(Math.round(feetY));
    characterEl.dataset.facing = facing === 1 ? 'right' : 'left';
    renderActors(performance.now());
  }

  function renderPet(): void {
    const feetY = petPos.y;
    const left = petPos.x - PET_FRAME_SIZE / 2;
    const top = feetY - PET_FRAME_SIZE;
    placeHitWrapper(petEl, left, top, PET_FRAME_SIZE, PET_FRAME_SIZE);
    syncHitZOrder();
    if (petFacing !== petOrientation) {
      petOrientation = petFacing;
      reorientSprite(petPlayback, petFacing);
    }
    petEl.dataset.x = String(Math.round(petPos.x));
    petEl.dataset.y = String(Math.round(feetY));
    petEl.dataset.feetY = String(Math.round(feetY));
    petEl.dataset.facing = petFacing === 1 ? 'right' : 'left';
    petEl.dataset.side = petSide === 1 ? 'right' : 'left';
    renderActors(performance.now());
  }

  function stopActorTicker(): void {
    if (actorRafId !== null) {
      window.cancelAnimationFrame(actorRafId);
      actorRafId = null;
    }
  }

  function tickActors(now: number): void {
    actorRafId = null;
    if (destroyed || viewportEl.hidden) return;
    renderActors(now);
    actorRafId = window.requestAnimationFrame(tickActors);
  }

  function startActorTicker(): void {
    if (destroyed || viewportEl.hidden || actorRafId !== null) return;
    actorRafId = window.requestAnimationFrame(tickActors);
  }

  function scorePetSide(side: FacingDir): number {
    const tile = currentLayout.tileSize;
    const logicalW = currentLayout.gridWidth * tile;
    const logicalH = currentLayout.gridHeight * tile;
    const petX = charPos.x + side * PET_OFFSET_X;
    const petFeetY = getCharFeetY() + PET_OFFSET_Y;
    const petRect: BoxRect = {
      left: petX - PET_BODY_HALF_W,
      right: petX + PET_BODY_HALF_W,
      top: petFeetY - PET_BODY_HEIGHT,
      bottom: petFeetY,
    };

    let penalty = 0;

    // 1. Safe map visual bounds
    if (
      petRect.left < MAP_SAFE_MARGIN_X ||
      petRect.right > logicalW - MAP_SAFE_MARGIN_X ||
      petRect.top < MAP_SAFE_MARGIN_TOP ||
      petRect.bottom > logicalH - MAP_SAFE_MARGIN_BOTTOM
    ) {
      penalty += 1000;
    }

    // 2. Building wall footprints & landmark side-prop zones (anvil, signpost, foliage)
    for (const id of BUILDING_IDS) {
      const b = currentLayout.buildings[id];
      const bLeft = b.gridX * tile;
      const bTop = b.gridY * tile;
      const bRight = (b.gridX + b.gridWidth) * tile;
      const bBottom = (b.gridY + b.gridHeight) * tile;

      if (rectsOverlap(petRect, { left: bLeft, top: bTop, right: bRight, bottom: bBottom })) {
        penalty += 500;
      }

      for (const zone of LANDMARK_PROP_ZONES[id]) {
        const zoneRect: BoxRect = {
          left: bLeft + zone.offsetX,
          right: bLeft + zone.offsetX + zone.width,
          top: bBottom - zone.topFromBottom,
          bottom: bBottom + zone.extendBelow,
        };
        if (rectsOverlap(petRect, zoneRect)) {
          penalty += 400;
        }
      }
    }

    // 3. Map decorations (trees, bushes, flowers, signs)
    for (const [kind, dx, dy] of DECORATIONS[currentLayout.mode]) {
      const art = DECORATION_ART[kind];
      const decoRect: BoxRect = {
        left: dx - DECO_AVOID_PAD,
        top: dy - DECO_AVOID_PAD,
        right: dx + art.width + DECO_AVOID_PAD,
        bottom: dy + art.height + DECO_AVOID_PAD,
      };
      if (rectsOverlap(petRect, decoRect)) {
        penalty += 300;
      }
    }

    // 4. Prefer staying cleanly on walkable road/plaza surface
    const checkY = charPos.y;
    if (!isPointWalkable(walkableGrid, { x: petX, y: checkY })) {
      penalty += 80;
    }
    if (!isPointWalkable(walkableGrid, { x: petX - (PET_BODY_HALF_W - 1), y: checkY })) {
      penalty += 40;
    }
    if (!isPointWalkable(walkableGrid, { x: petX + (PET_BODY_HALF_W - 1), y: checkY })) {
      penalty += 40;
    }

    return penalty;
  }

  function resolvePetPlacement(preferredSide: FacingDir): PetPlacement {
    const alternateSide: FacingDir = preferredSide === 1 ? -1 : 1;
    const preferredScore = scorePetSide(preferredSide);
    const alternateScore = scorePetSide(alternateSide);
    const chosenSide: FacingDir = alternateScore < preferredScore ? alternateSide : preferredSide;
    return {
      x: charPos.x + chosenSide * PET_OFFSET_X,
      feetY: getCharFeetY() + PET_OFFSET_Y,
      side: chosenSide,
      facing: chosenSide,
    };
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
  }

  function clearWaveTimer(): void {
    if (waveTimer !== null) {
      window.clearTimeout(waveTimer);
      waveTimer = null;
    }
  }

  function clearEntranceWaveTimer(): void {
    if (entranceWaveTimer !== null) {
      window.clearTimeout(entranceWaveTimer);
      entranceWaveTimer = null;
    }
  }

  function clearHoverWaveDwellTimer(): void {
    if (hoverWaveDwellTimer !== null) {
      window.clearTimeout(hoverWaveDwellTimer);
      hoverWaveDwellTimer = null;
    }
  }

  function stopWave(): void {
    clearWaveTimer();
    if (characterEl.dataset.animation === 'wave') {
      setCharacterAnimation('idle');
    }
  }

  function tryTriggerWave(bypassCooldown = false): boolean {
    if (destroyed || paused || viewportEl.hidden || walkState !== null) return false;
    if (characterEl.dataset.animation === 'wave') return false;

    const now = performance.now();
    if (!bypassCooldown && now - lastWaveAt < WAVE_COOLDOWN_MS) return false;

    lastWaveAt = now;
    clearHoverWaveDwellTimer();
    clearWaveTimer();
    setCharacterAnimation('wave');
    waveTimer = window.setTimeout(() => {
      waveTimer = null;
      if (!destroyed && walkState === null && characterEl.dataset.animation === 'wave') {
        setCharacterAnimation('idle');
        if (!paused && !viewportEl.hidden) {
          schedulePetEmerge();
        }
      }
    }, CHAR_WAVE_DURATION_MS);
    return true;
  }

  function clearPetIdleTimer(): void {
    if (petIdleTimer !== null) {
      window.clearTimeout(petIdleTimer);
      petIdleTimer = null;
    }
  }

  function clearPetPhaseTimer(): void {
    if (petPhaseTimer !== null) {
      window.clearTimeout(petPhaseTimer);
      petPhaseTimer = null;
    }
  }

  function setPetState(next: PetState): void {
    petState = next;
    petEl.dataset.state = next;

    if (next === 'hidden') {
      petPlayback.state = null;
      petPlayback.frameCount = 0;
      lastActorKey = '';
      syncHitZOrder();
      renderActors(performance.now());
      return;
    }

    const artState: PetArtState =
      next === 'emerging' ? 'emerge' : next === 'retreating' ? 'retreat' : 'idle';
    const definition = PET_ART[artState];
    playSprite(
      petPlayback,
      artState,
      definition.frames,
      definition.durationMs,
      artState === 'idle',
      performance.now(),
    );
    lastActorKey = '';
    syncHitZOrder();
    renderActors(performance.now());
  }

  function resetPetImmediately(): void {
    clearPetIdleTimer();
    clearPetPhaseTimer();
    pendingPetSpawn = false;
    setPetState('hidden');
  }

  function spawnPetAtCharacter(): void {
    if (destroyed || paused || viewportEl.hidden || walkState !== null) return;

    // Hard single-snake lock: if old pet is still retreating, queue spawn until retreat completes.
    if (petState === 'retreating') {
      pendingPetSpawn = true;
      return;
    }
    if (petState !== 'hidden') return;

    const placement = resolvePetPlacement(facing);
    petPos = { x: placement.x, y: placement.feetY };
    petSide = placement.side;
    petFacing = placement.facing;
    renderPet();

    clearPetPhaseTimer();
    setPetState('emerging');
    petPhaseTimer = window.setTimeout(() => {
      petPhaseTimer = null;
      if (destroyed || petState !== 'emerging') return;
      setPetState('idle');
    }, PET_EMERGE_MS);
  }

  function retreatPetInPlace(): void {
    clearPetIdleTimer();
    pendingPetSpawn = false;

    if (petState === 'hidden' || petState === 'retreating') return;

    clearPetPhaseTimer();
    setPetState('retreating');
    petPhaseTimer = window.setTimeout(() => {
      petPhaseTimer = null;
      if (destroyed || petState !== 'retreating') return;
      setPetState('hidden');

      // Fulfill queued spawn if character already settled elsewhere while old pet was retreating.
      if (pendingPetSpawn) {
        pendingPetSpawn = false;
        if (!paused && !viewportEl.hidden && walkState === null) {
          spawnPetAtCharacter();
        }
      }
    }, PET_RETREAT_MS);
  }

  function schedulePetEmerge(): void {
    if (
      destroyed ||
      paused ||
      viewportEl.hidden ||
      walkState !== null ||
      petIdleTimer !== null ||
      petState === 'emerging' ||
      petState === 'idle'
    ) {
      return;
    }

    const timer = window.setTimeout(async () => {
      await petAssetsReady;
      if (petIdleTimer !== timer) return;
      petIdleTimer = null;
      if (destroyed || paused || viewportEl.hidden || walkState !== null) return;
      spawnPetAtCharacter();
    }, PET_IDLE_DELAY_MS);
    petIdleTimer = timer;
  }

  function enterIdle(startPetCountdown = true): void {
    clearWaveTimer();
    clearPetIdleTimer();
    setCharacterAnimation('idle');
    if (startPetCountdown && !paused && !viewportEl.hidden) {
      schedulePetEmerge();
    }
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
    wasInWaveZone = false;
    clearEntranceWaveTimer();
    clearHoverWaveDwellTimer();
    stopWave();
    clearPetIdleTimer();
    pendingPetSpawn = false;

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
      enterIdle(targetBuilding === null);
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
      enterIdle(targetBuilding === null);
      updateActiveHighlight(targetBuilding);
      if (targetBuilding !== null) {
        options.onBuildingArrive(targetBuilding);
      }
      return;
    }

    // Character leaves immediately (zero latency); pet stays in place and retreats asynchronously.
    retreatPetInPlace();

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

    setCharacterAnimation('walk');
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
      enterIdle(arrivedId === null);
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
      if (isSameInProgress) {
        stopWalkAnimation();
        retreatPetInPlace();
      }
      clearEntranceWaveTimer();
      clearHoverWaveDwellTimer();
      stopWave();
      const door = currentLayout.buildings[id].doorPoint;
      const dx = door.x - charPos.x;
      if (Math.abs(dx) > 0.1) {
        facing = dx < 0 ? -1 : 1;
      }
      charPos = clonePoint(door);
      currentBuilding = id;
      renderCharacter();
      enterIdle(false);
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

  function handleCompanionTap(event: MouseEvent): void {
    event.stopPropagation();
    tryTriggerWave();
  }

  function handlePointerMove(event: PointerEvent): void {
    if (event.pointerType !== 'mouse' || !hoverPointerMedia.matches) return;
    if (destroyed || paused || viewportEl.hidden || walkState !== null) {
      wasInWaveZone = false;
      clearHoverWaveDwellTimer();
      return;
    }

    const rect = stageEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const logicalW = currentLayout.gridWidth * currentLayout.tileSize;
    const logicalH = currentLayout.gridHeight * currentLayout.tileSize;
    const mx = ((event.clientX - rect.left) / rect.width) * logicalW;
    const my = ((event.clientY - rect.top) / rect.height) * logicalH;

    const charCenterX = charPos.x;
    const charCenterY = charPos.y - 6;
    const distToChar = Math.hypot(mx - charCenterX, my - charCenterY);

    const petVisible = petState === 'emerging' || petState === 'idle';
    const petCenterX = petPos.x;
    const petCenterY = petPos.y - 5;
    const distToPet = petVisible ? Math.hypot(mx - petCenterX, my - petCenterY) : Infinity;

    // 1. Horizontal gaze tracking with 0.4-tile deadzone around center X
    if (distToChar <= LOOK_RADIUS_PX || distToPet <= LOOK_RADIUS_PX) {
      const charDx = mx - charCenterX;
      if (Math.abs(charDx) >= LOOK_DEADZONE_PX) {
        const nextFacing: FacingDir = charDx < 0 ? -1 : 1;
        if (nextFacing !== facing) {
          facing = nextFacing;
          renderCharacter();
        }
      }

      if (petVisible) {
        const petDx = mx - petCenterX;
        if (Math.abs(petDx) >= LOOK_DEADZONE_PX) {
          const nextPetFacing: FacingDir = petDx < 0 ? -1 : 1;
          if (nextPetFacing !== petFacing) {
            petFacing = nextPetFacing;
            renderPet();
          }
        }
      }
    }

    // 2. Proximity wave trigger (1.5 tiles) with 150ms dwell, 1.9-tile exit hysteresis & 3000ms cooldown
    const inWaveZone = distToChar <= WAVE_RADIUS_PX || (petVisible && distToPet <= WAVE_RADIUS_PX);
    const outsideExitZone =
      distToChar > WAVE_EXIT_RADIUS_PX && (!petVisible || distToPet > WAVE_EXIT_RADIUS_PX);

    if (inWaveZone) {
      if (!wasInWaveZone && hoverWaveDwellTimer === null && entranceWaveTimer === null) {
        hoverWaveDwellTimer = window.setTimeout(() => {
          hoverWaveDwellTimer = null;
          if (destroyed || paused || viewportEl.hidden || walkState !== null) return;
          wasInWaveZone = true;
          tryTriggerWave();
        }, HOVER_WAVE_DWELL_MS);
      }
    } else {
      clearHoverWaveDwellTimer();
      if (outsideExitZone) {
        wasInWaveZone = false;
      }
    }
  }

  function handlePointerLeave(): void {
    wasInWaveZone = false;
    clearHoverWaveDwellTimer();
  }

  plazaBtn.addEventListener('click', handlePlazaSelect);
  characterHitBtn.addEventListener('click', handleCompanionTap);
  petHitBtn.addEventListener('click', handleCompanionTap);
  viewportEl.addEventListener('pointermove', handlePointerMove);
  viewportEl.addEventListener('pointerleave', handlePointerLeave);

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

    mapOverlay = {
      left,
      top,
      width: renderedW,
      height: renderedH,
      scaleX: renderedW / logicalW,
      scaleY: renderedH / logicalH,
    };

    // 地表 / 角色 canvas 与舞台使用同一套矩形，保证路面与建筑、小人严丝合缝
    const overlayRect = {
      left,
      top,
      width: renderedW,
      height: renderedH,
    };
    ground.update(currentLayout, overlayRect);
    actors.update(currentLayout, overlayRect);
    lastActorKey = '';
    renderCharacter();
    renderPet();
  }

  function rebuildSceneForLayout(layout: LayoutConfig): void {
    viewportEl.dataset.layoutMode = layout.mode;
    stageEl.textContent = '';
    labelsEl.textContent = '';
    buildingButtons.clear();
    labelButtons.clear();

    const tile = layout.tileSize;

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

    stageEl.append(plazaBtn, decorationsEl);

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

    applyPauseAttributes();
    updateScaleAndOverlay();
  }

  function handleResize(): void {
    if (destroyed || viewportEl.hidden) return;
    const nextMode = detectLayoutMode();

    // Only reset walk & companion when actually switching between landscape and portrait.
    if (nextMode !== currentMode) {
      wasInWaveZone = false;
      clearEntranceWaveTimer();
      clearHoverWaveDwellTimer();
      stopWalkAnimation();
      stopWave();
      resetPetImmediately();
      currentMode = nextMode;
      currentLayout = LAYOUTS[currentMode];
      walkableGrid = buildWalkableGrid(currentLayout);
      charPos = clonePoint(currentLayout.spawnPoint);
      facing = 1;
      currentBuilding = null;
      rebuildSceneForLayout(currentLayout);
      renderCharacter();
      renderPet();
      enterIdle(!paused);
      updateActiveHighlight(null);
      return;
    }

    // Same-mode resize (e.g. mobile address bar collapse/expand): rescale only, no teleport.
    updateScaleAndOverlay();
  }

  rebuildSceneForLayout(currentLayout);
  renderCharacter();
  renderPet();
  setCharacterAnimation('idle');
  startActorTicker();

  // Switching to text resume hides viewportEl: reset companion and idle cycle cleanly.
  const visibilityObserver = new MutationObserver(() => {
    if (viewportEl.hidden) {
      wasInWaveZone = false;
      clearEntranceWaveTimer();
      clearHoverWaveDwellTimer();
      stopWalkAnimation();
      stopWave();
      resetPetImmediately();
      setCharacterAnimation('idle');
      stopActorTicker();
    } else {
      startActorTicker();
    }
  });
  visibilityObserver.observe(viewportEl, { attributes: true, attributeFilter: ['hidden'] });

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
      if (paused) {
        wasInWaveZone = false;
        clearEntranceWaveTimer();
        clearHoverWaveDwellTimer();
        clearPetIdleTimer();
        stopWave();
      } else if (
        !viewportEl.hidden &&
        walkState === null &&
        entranceWaveTimer === null &&
        characterEl.dataset.animation !== 'wave' &&
        (petState === 'hidden' || petState === 'retreating')
      ) {
        schedulePetEmerge();
      }
    },
    triggerEntranceWave(): void {
      if (
        hasPlayedEntranceWave ||
        destroyed ||
        viewportEl.hidden ||
        walkState !== null ||
        entranceWaveTimer !== null
      ) {
        return;
      }
      hasPlayedEntranceWave = true;
      clearPetIdleTimer();
      const timer = window.setTimeout(async () => {
        await waveReady;
        if (entranceWaveTimer !== timer) return;
        entranceWaveTimer = null;
        if (destroyed || paused || viewportEl.hidden || walkState !== null) return;
        if (!tryTriggerWave(true)) {
          schedulePetEmerge();
        }
      }, ENTRANCE_WAVE_DELAY_MS);
      entranceWaveTimer = timer;
    },
    syncLayout(): void {
      handleResize();
    },
    destroy(): void {
      destroyed = true;
      wasInWaveZone = false;
      clearEntranceWaveTimer();
      clearHoverWaveDwellTimer();
      stopWalkAnimation();
      stopWave();
      resetPetImmediately();
      stopActorTicker();
      visibilityObserver.disconnect();
      if (initRafId !== null) {
        window.cancelAnimationFrame(initRafId);
        initRafId = null;
      }
      plazaBtn.removeEventListener('click', handlePlazaSelect);
      characterHitBtn.removeEventListener('click', handleCompanionTap);
      petHitBtn.removeEventListener('click', handleCompanionTap);
      viewportEl.removeEventListener('pointermove', handlePointerMove);
      viewportEl.removeEventListener('pointerleave', handlePointerLeave);
      window.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
      ground.destroy();
      actors.destroy();
      viewportEl.remove();
    },
  };
}
