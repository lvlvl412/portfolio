import './style.css';
import type { BuildingId } from './data/types';
import { createContentPanel } from './views/contentPanel';
import { createInteractiveMapView } from './views/interactiveMap';

const app = document.querySelector<HTMLElement>('#app');
if (!app) {
  throw new Error('Mount point #app not found');
}

/**
 * Grace period before the map accepts input again. Closing happens on `click`,
 * so no further event is queued, but keeping the map paused for a moment also
 * blocks any late synthetic click from a touch sequence.
 */
const RESUME_DELAY_MS = 180;

let resumeTimer: number | null = null;

const panel = createContentPanel({
  onClose: () => {
    if (resumeTimer !== null) {
      window.clearTimeout(resumeTimer);
    }
    resumeTimer = window.setTimeout(() => {
      resumeTimer = null;
      if (!panel.isOpen()) {
        mapView.setPaused(false);
      }
    }, RESUME_DELAY_MS);
  },
});

const mapView = createInteractiveMapView({
  onBuildingArrive(id: BuildingId): void {
    if (resumeTimer !== null) {
      window.clearTimeout(resumeTimer);
      resumeTimer = null;
    }
    mapView.setPaused(true);
    panel.open(id);
  },
});

app.textContent = '';
app.append(mapView.element);
