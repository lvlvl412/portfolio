import './style.css';
import { content, mapUiText } from './data/content';
import type { BuildingId } from './data/types';
import { createInteractiveMapView } from './views/interactiveMap';

const app = document.querySelector<HTMLElement>('#app');
if (!app) {
  throw new Error('Mount point #app not found');
}

const statusBar = document.createElement('div');
statusBar.className = 'map-status-bar';
statusBar.setAttribute('role', 'status');
statusBar.setAttribute('aria-live', 'polite');
statusBar.textContent = mapUiText.statusHint;

let flashTimer: number | null = null;
let arriveCount = 0;

function handleBuildingArrive(id: BuildingId): void {
  const section = content[id];
  arriveCount += 1;
  statusBar.dataset.arrivedId = id;
  statusBar.dataset.arriveCount = String(arriveCount);
  statusBar.textContent = `${mapUiText.arrivedPrefix}${section.mapLabel} - ${section.title}`;

  statusBar.classList.remove('is-flash');
  void statusBar.offsetWidth;
  statusBar.classList.add('is-flash');

  if (flashTimer !== null) {
    window.clearTimeout(flashTimer);
  }
  flashTimer = window.setTimeout(() => {
    statusBar.classList.remove('is-flash');
    flashTimer = null;
  }, 240);
}

const mapView = createInteractiveMapView({
  onBuildingArrive: handleBuildingArrive,
});

app.textContent = '';
app.append(mapView.element, statusBar);
