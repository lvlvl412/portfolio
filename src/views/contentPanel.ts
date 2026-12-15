import './contentPanel.css';
import { content, panelUiText, resumeUiText } from '../data/content';
import type { BuildingId, ProjectPanel, ResumeUiText } from '../data/types';
import { createRevealRow } from '../utils/contactAction';

export interface ContentPanelOptions {
  /** Mount container; defaults to `document.body` so the overlay never inherits map layout. */
  container?: HTMLElement;
  /** Fired after the panel has been closed, so the caller can restore the map. */
  onClose?: () => void;
}

export interface ContentPanel {
  open: (id: BuildingId) => void;
  close: () => void;
  isOpen: () => boolean;
  destroy: () => void;
}

/** Non-CJK glyph for the close button; the accessible name comes from content.ts. */
const CLOSE_GLYPH = '\u00d7';

let panelCount = 0;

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

/** Label + value row; reuses the text resume field classes for a consistent hierarchy. */
function field(label: string, value: string, className = 'field'): HTMLElement {
  const row = el('div', className);
  row.append(el('span', 'field-label', label), el('span', 'field-value', value));
  return row;
}

function renderIntro(ui: ResumeUiText): HTMLElement {
  const c = content.intro;
  const block = el('div', 'cp-block');

  block.append(el('p', 'cp-name', c.name));
  block.append(
    field(ui.introFields.targetRole, c.targetRole, 'field role-field'),
  );
  block.append(el('p', 'cp-tagline', c.tagline));

  const meta = el('div', 'meta-grid');
  meta.append(
    field(ui.introFields.availability, c.availability),
    field(ui.introFields.preferredCities, c.preferredCities),
  );
  block.append(meta);

  block.append(el('h3', 'block-title', ui.introFields.education));
  const e = c.education;
  const eduGrid = el('div', 'edu-grid');
  eduGrid.append(
    field(ui.educationFields.school, e.school),
    field(ui.educationFields.major, e.major),
    field(ui.educationFields.degree, e.degree),
    field(ui.educationFields.period, e.period),
    field(ui.educationFields.englishLevel, e.englishLevel),
    field(ui.educationFields.mainCourses, e.mainCourses),
  );
  block.append(eduGrid);

  return block;
}

function renderProject(project: ProjectPanel, ui: ResumeUiText): HTMLElement {
  const block = el('article', 'cp-block');

  const meta = el('div', 'project-meta');
  meta.append(
    field(ui.projectFields.period, project.period),
    field(ui.projectFields.role, project.role),
  );
  block.append(meta);

  const tagList = el('div', 'tag-list');
  tagList.append(el('span', 'field-label', ui.projectFields.techTags));
  const tags = el('span', 'tags');
  for (const tag of project.techTags) tags.append(el('span', 'tag', tag));
  tagList.append(tags);
  block.append(tagList);

  const summary = el('p', 'summary');
  summary.append(
    el('span', 'inline-label', ui.projectFields.summary),
    document.createTextNode(project.summary),
  );
  block.append(summary);

  block.append(el('h3', 'block-title', ui.projectFields.highlights));
  const highlights = el('ol', 'highlight-list');
  for (const highlight of project.highlights) {
    highlights.append(el('li', '', highlight));
  }
  block.append(highlights);

  block.append(el('h3', 'block-title', ui.projectFields.metrics));
  const metrics = el('div', 'metrics-grid');
  for (const metric of project.metrics) {
    const item = el('div', 'metric-card');
    item.append(el('div', 'metric-value', metric.value));
    item.append(el('div', 'metric-label', metric.label));
    if (metric.note) item.append(el('div', 'metric-note', metric.note));
    metrics.append(item);
  }
  block.append(metrics);

  const openSource = project.openSource;
  if (openSource && (openSource.upstreamName || openSource.license)) {
    const source = el('div', 'open-source');
    source.append(el('h3', 'block-title', ui.projectFields.openSource));
    if (openSource.upstreamName) {
      source.append(field(ui.projectFields.upstream, openSource.upstreamName));
    }
    if (openSource.license) {
      source.append(field(ui.projectFields.license, openSource.license));
    }
    source.append(el('p', 'source-note', openSource.contributionNote));
    block.append(source);
  }

  return block;
}

function renderSkills(ui: ResumeUiText): HTMLElement {
  const c = content.skills;
  const block = el('div', 'cp-block');

  block.append(el('h3', 'block-title', ui.skills.groups));
  const groupGrid = el('div', 'skill-groups');
  for (const group of c.skillGroups) {
    const item = el('div', 'skill-group');
    item.append(el('h4', 'group-name', group.groupName));
    const tags = el('div', 'tags');
    for (const tag of group.tags) tags.append(el('span', 'tag', tag));
    item.append(tags);
    groupGrid.append(item);
  }
  block.append(groupGrid);

  block.append(el('h3', 'block-title', ui.skills.methods));
  const methodGrid = el('div', 'method-grid');
  c.methods.forEach((method, index) => {
    const item = el('div', 'method-card');
    item.append(el('span', 'method-index', String(index + 1).padStart(2, '0')));
    item.append(el('h4', 'method-title', method.title));
    item.append(el('p', 'method-body', method.body));
    methodGrid.append(item);
  });
  block.append(methodGrid);

  return block;
}

function renderHonors(ui: ResumeUiText): HTMLElement {
  const c = content.honors;
  const block = el('div', 'cp-block');

  const honorList = el('div', 'honor-list');
  for (const honor of c.honors) {
    const row = el('div', 'honor-row');
    row.append(el('span', 'honor-name', honor.name));
    const meta = el('div', 'honor-meta');
    meta.append(
      field(ui.honors.level, honor.level, 'field honor-field'),
      field(ui.honors.date, honor.date, 'field honor-field'),
    );
    row.append(meta);
    honorList.append(row);
  }
  block.append(honorList, el('p', 'footnote', c.footnote));

  return block;
}

function renderContact(ui: ResumeUiText): HTMLElement {
  const c = content.contact;
  const block = el('div', 'cp-block');

  const contactList = el('div', 'contact-list');
  contactList.append(
    createRevealRow(ui.contact.phone, c.phone, ui),
    createRevealRow(ui.contact.email, c.email, ui),
  );

  const githubRow = el('div', 'contact-row');
  githubRow.append(el('span', 'field-label', ui.contact.github));
  const github = el('a', 'contact-link', c.githubUrl);
  github.href = c.githubUrl;
  github.target = '_blank';
  github.rel = 'noopener noreferrer';
  githubRow.append(github);
  contactList.append(githubRow);
  block.append(contactList);

  const pdfActions = el('div', 'pdf-actions');
  const preview = el('a', 'btn btn-primary', ui.contact.previewPdf);
  preview.href = c.pdfPath;
  preview.target = '_blank';
  preview.rel = 'noopener noreferrer';
  const download = el('a', 'btn btn-secondary', ui.contact.downloadPdf);
  download.href = c.pdfPath;
  download.download = c.pdfDownloadName;
  pdfActions.append(preview, download);
  block.append(pdfActions);

  return block;
}

function renderBody(id: BuildingId): HTMLElement {
  const ui = resumeUiText;
  switch (id) {
    case 'intro':
      return renderIntro(ui);
    case 'projectA':
      return renderProject(content.projectA, ui);
    case 'projectB':
      return renderProject(content.projectB, ui);
    case 'skills':
      return renderSkills(ui);
    case 'honors':
      return renderHonors(ui);
    case 'contact':
      return renderContact(ui);
  }
}

/** Create the pixel-shell content panel. All visible strings come from content.ts. */
export function createContentPanel(
  options: ContentPanelOptions = {},
): ContentPanel {
  const container = options.container ?? document.body;
  panelCount += 1;

  const rootEl = el('div', 'cp-root');
  rootEl.hidden = true;

  const backdropEl = el('div', 'cp-backdrop');

  const wrapEl = el('div', 'cp-wrap');
  const frameEl = el('div', 'cp-frame');
  frameEl.tabIndex = -1;
  frameEl.setAttribute('role', 'dialog');
  frameEl.setAttribute('aria-modal', 'true');

  const surfaceEl = el('div', 'cp-surface');

  const headerEl = el('header', 'cp-header');
  const titlesEl = el('div', 'cp-titles');
  const chipEl = el('span', 'cp-chip');
  const titleEl = el('h2', 'cp-title');
  titleEl.id = `cp-title-${panelCount}`;
  frameEl.setAttribute('aria-labelledby', titleEl.id);

  const closeBtn = el('button', 'cp-close', CLOSE_GLYPH);
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', panelUiText.closeLabel);

  titlesEl.append(chipEl, titleEl);
  headerEl.append(titlesEl, closeBtn);

  const bodyEl = el('div', 'cp-body');

  surfaceEl.append(headerEl, bodyEl);
  frameEl.append(surfaceEl);
  wrapEl.append(frameEl);
  rootEl.append(backdropEl, wrapEl);

  let opened = false;
  let previousFocus: HTMLElement | null = null;

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }

  function handleBackdropClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (event.target !== backdropEl) return;
    close();
  }

  function handleCloseClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    close();
  }

  /** Keep every pointer sequence inside the overlay so nothing reaches the map below. */
  function handleRootPointerDown(event: Event): void {
    event.stopPropagation();
  }

  function open(id: BuildingId): void {
    const info = content[id];

    if (!opened) {
      opened = true;
      previousFocus =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      rootEl.hidden = false;
      document.addEventListener('keydown', handleKeydown, true);
    }

    chipEl.textContent = info.mapLabel;
    titleEl.textContent = info.title;
    bodyEl.textContent = '';
    bodyEl.append(renderBody(id));
    // Must run while the panel is visible: scroll offsets are ignored on a
    // display:none box, and the browser would restore the previous offset.
    bodyEl.scrollTop = 0;

    frameEl.focus({ preventScroll: true });
  }

  function close(): void {
    if (!opened) return;
    opened = false;
    document.removeEventListener('keydown', handleKeydown, true);
    // Dropping the nodes also drops any revealed phone / email plaintext.
    bodyEl.textContent = '';
    bodyEl.scrollTop = 0;
    rootEl.hidden = true;

    const target = previousFocus;
    previousFocus = null;
    if (target && target.isConnected) target.focus({ preventScroll: true });

    options.onClose?.();
  }

  backdropEl.addEventListener('click', handleBackdropClick);
  closeBtn.addEventListener('click', handleCloseClick);
  rootEl.addEventListener('pointerdown', handleRootPointerDown);
  container.append(rootEl);

  return {
    open,
    close,
    isOpen: () => opened,
    destroy(): void {
      document.removeEventListener('keydown', handleKeydown, true);
      backdropEl.removeEventListener('click', handleBackdropClick);
      closeBtn.removeEventListener('click', handleCloseClick);
      rootEl.removeEventListener('pointerdown', handleRootPointerDown);
      opened = false;
      rootEl.remove();
    },
  };
}
