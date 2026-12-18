import './style.css';
import type { BuildingId } from './data/types';
import { createContentPanel } from './views/contentPanel';
import { createInteractiveMapView } from './views/interactiveMap';
import { createOpeningOverlay } from './views/openingOverlay';
import { createTextResumeView } from './views/textResume';
import { createTopBar, type AppViewMode } from './views/topBar';

const appRoot = document.querySelector<HTMLElement>('#app');
if (!appRoot) {
  throw new Error('Mount point #app not found');
}
const app: HTMLElement = appRoot;

/**
 * Grace period before the map accepts input again after dismissing a full-screen
 * overlay (content panel or opening overlay), blocking late touch clicks.
 */
const RESUME_DELAY_MS = 180;

function isInitialTextMode(): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.get('mode') === 'text';
}

function applyRootModeClass(mode: AppViewMode): void {
  const isInteractive = mode === 'interactive';
  document.documentElement.classList.toggle('mode-interactive', isInteractive);
  document.documentElement.classList.toggle('mode-text', !isInteractive);
  document.body.classList.toggle('mode-interactive', isInteractive);
  document.body.classList.toggle('mode-text', !isInteractive);
}

let currentMode: AppViewMode = 'interactive';
let resumeTimer: number | null = null;
let textResumeEl: HTMLElement | null = null;

function clearResumeTimer(): void {
  if (resumeTimer !== null) {
    window.clearTimeout(resumeTimer);
    resumeTimer = null;
  }
}

function scheduleMapResume(): void {
  clearResumeTimer();
  resumeTimer = window.setTimeout(() => {
    resumeTimer = null;
    if (
      currentMode === 'interactive' &&
      !panel.isOpen() &&
      !opening.isOpen()
    ) {
      mapView.setPaused(false);
    }
  }, RESUME_DELAY_MS);
}

function ensureTextResumeMounted(): HTMLElement {
  if (!textResumeEl) {
    textResumeEl = createTextResumeView();
    app.append(textResumeEl);
  }
  return textResumeEl;
}

function enterTextMode(): void {
  currentMode = 'text';
  clearResumeTimer();

  if (panel.isOpen()) {
    panel.close();
  }
  clearResumeTimer();

  mapView.setPaused(true);
  mapView.element.hidden = true;

  const resumeEl = ensureTextResumeMounted();
  resumeEl.hidden = false;

  applyRootModeClass('text');
  topBar.setMode('text');
  topBar.setVisible(true);
  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
}

function enterInteractiveMode(): void {
  currentMode = 'interactive';
  clearResumeTimer();

  if (textResumeEl) {
    textResumeEl.hidden = true;
  }

  applyRootModeClass('interactive');
  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });

  mapView.element.hidden = false;
  mapView.syncLayout();

  topBar.setMode('interactive');
  topBar.setVisible(true);
  mapView.setPaused(false);
}

const panel = createContentPanel({
  onClose: () => {
    if (currentMode === 'interactive') {
      scheduleMapResume();
    }
  },
});

const mapView = createInteractiveMapView({
  onBuildingArrive(id: BuildingId): void {
    if (currentMode !== 'interactive') return;
    clearResumeTimer();
    mapView.setPaused(true);
    panel.open(id);
  },
});

const topBar = createTopBar({
  onToggleMode: () => {
    if (currentMode === 'interactive') {
      enterTextMode();
    } else {
      enterInteractiveMode();
    }
  },
});

const opening = createOpeningOverlay({
  onEnterInteractive: () => {
    topBar.setMode('interactive');
    topBar.setVisible(true);
    mapView.triggerEntranceWave();
    scheduleMapResume();
  },
  onSelectTextMode: () => {
    enterTextMode();
  },
});

app.textContent = '';
app.append(mapView.element);

if (isInitialTextMode()) {
  enterTextMode();
} else {
  applyRootModeClass('interactive');
  mapView.setPaused(true);
  topBar.setVisible(false);
  opening.open();
}
