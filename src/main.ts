import './style.css';
import { content, statusUiText } from './data/content';
import type { BuildingId } from './data/types';

const buildingIds: BuildingId[] = [
  'intro',
  'projectA',
  'projectB',
  'skills',
  'honors',
  'contact',
];

const mapLabels = buildingIds.map((id) => content[id].mapLabel);
const loadedCount = mapLabels.filter((label) => label.length > 0).length;

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) {
  throw new Error('Mount point #app not found');
}

const statusLine = document.createElement('p');
statusLine.className = 'status-line';

const summary = document.createElement('span');
summary.textContent = [
  content.intro.name,
  content.intro.targetRole,
  `${loadedCount}/${buildingIds.length} ${statusUiText.loadedSuffix}`,
].join(statusUiText.separator);

const detail = document.createElement('span');
detail.className = 'muted';
detail.textContent = `${statusUiText.detailOpen}${mapLabels.join(statusUiText.listSeparator)}${statusUiText.detailClose}`;

statusLine.append(summary, detail);
app.appendChild(statusLine);
