import { content, resumeUiText } from '../data/content';
import type { ProjectPanel, ResumeUiText } from '../data/types';

const COPIED_FEEDBACK_MS = 1600;

/** Tiny typed element factory. All visible strings are passed in from the content source. */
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

/** Label + value row. */
function field(label: string, value: string, className = 'field'): HTMLElement {
  const row = el('div', className);
  row.append(el('span', 'field-label', label), el('span', 'field-value', value));
  return row;
}

/** Section wrapper with a title from the content source. */
function section(title: string, className = 'section'): HTMLElement {
  const sec = el('section', className);
  sec.append(el('h2', 'section-title', title));
  return sec;
}

/** Prefer the async Clipboard API, then fall back for embedded browsers (e.g. WeChat). */
async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the legacy path below.
    }
  }

  const textarea = el('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  textarea.setSelectionRange(0, text.length);

  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  textarea.remove();
  return copied;
}

/** Contact row whose value enters the DOM only after an explicit reveal click. */
function revealRow(label: string, value: string, ui: ResumeUiText): HTMLElement {
  const row = el('div', 'contact-row');
  row.append(el('span', 'field-label', label));

  const actions = el('span', 'reveal-actions');
  const revealBtn = el('button', 'btn btn-small', ui.contact.reveal);
  revealBtn.type = 'button';
  const copyBtn = el('button', 'btn btn-small btn-copy', ui.contact.copy);
  copyBtn.type = 'button';
  copyBtn.hidden = true;
  actions.append(revealBtn, copyBtn);
  row.append(actions);

  revealBtn.addEventListener('click', () => {
    row.insertBefore(el('span', 'contact-value', value), actions);
    revealBtn.hidden = true;
    copyBtn.hidden = false;
  });

  copyBtn.addEventListener('click', async () => {
    if (!(await copyText(value))) return;
    copyBtn.textContent = ui.contact.copied;
    window.setTimeout(() => {
      copyBtn.textContent = ui.contact.copy;
    }, COPIED_FEEDBACK_MS);
  });

  return row;
}

/** Shared renderer for both project cards. */
function projectCard(project: ProjectPanel, ui: ResumeUiText): HTMLElement {
  const card = el('article', 'card project-card');
  card.append(el('h3', 'project-title', project.title));

  const meta = el('div', 'project-meta');
  meta.append(
    field(ui.projectFields.period, project.period),
    field(ui.projectFields.role, project.role),
  );
  card.append(meta);

  const tagList = el('div', 'tag-list');
  tagList.append(el('span', 'field-label', ui.projectFields.techTags));
  const tags = el('span', 'tags');
  for (const tag of project.techTags) tags.append(el('span', 'tag', tag));
  tagList.append(tags);
  card.append(tagList);

  const summary = el('p', 'summary');
  summary.append(el('span', 'inline-label', ui.projectFields.summary), document.createTextNode(project.summary));
  card.append(summary);

  card.append(el('h4', 'block-title', ui.projectFields.highlights));
  const highlights = el('ol', 'highlight-list');
  for (const highlight of project.highlights) highlights.append(el('li', '', highlight));
  card.append(highlights);

  card.append(el('h4', 'block-title', ui.projectFields.metrics));
  const metrics = el('div', 'metrics-grid');
  for (const metric of project.metrics) {
    const item = el('div', 'metric-card');
    item.append(el('div', 'metric-value', metric.value));
    item.append(el('div', 'metric-label', metric.label));
    if (metric.note) item.append(el('div', 'metric-note', metric.note));
    metrics.append(item);
  }
  card.append(metrics);

  const openSource = project.openSource;
  if (openSource && (openSource.upstreamName || openSource.license)) {
    const source = el('div', 'open-source');
    source.append(el('h4', 'block-title', ui.projectFields.openSource));
    if (openSource.upstreamName) {
      source.append(field(ui.projectFields.upstream, openSource.upstreamName));
    }
    if (openSource.license) {
      source.append(field(ui.projectFields.license, openSource.license));
    }
    source.append(el('p', 'source-note', openSource.contributionNote));
    card.append(source);
  }

  return card;
}

/** Build the whole text resume view without touching the mount container. */
export function createTextResumeView(): HTMLElement {
  const ui = resumeUiText;
  const c = content;
  const root = el('main', 'resume-page');

  // Top name card
  const header = el('header', 'card resume-header');
  header.append(el('h1', 'resume-name', c.intro.name));
  header.append(field(ui.introFields.targetRole, c.intro.targetRole, 'role-field'));
  header.append(el('p', 'tagline', c.intro.tagline));

  const quick = el('div', 'quick-actions');
  const jump = el('a', 'btn btn-ghost', ui.quickActions.jumpToContact);
  jump.href = '#contact';
  const quickPreview = el('a', 'btn btn-ghost', ui.quickActions.previewPdf);
  quickPreview.href = c.contact.pdfPath;
  quickPreview.target = '_blank';
  quickPreview.rel = 'noopener noreferrer';
  quick.append(jump, quickPreview);
  header.append(quick);

  const introMeta = el('div', 'meta-grid');
  introMeta.append(
    field(ui.introFields.availability, c.intro.availability),
    field(ui.introFields.preferredCities, c.intro.preferredCities),
  );
  header.append(introMeta);

  const education = el('div', 'education');
  education.append(el('h3', 'block-title', ui.introFields.education));
  const e = c.intro.education;
  const eduGrid = el('div', 'edu-grid');
  eduGrid.append(
    field(ui.educationFields.school, e.school),
    field(ui.educationFields.major, e.major),
    field(ui.educationFields.degree, e.degree),
    field(ui.educationFields.period, e.period),
    field(ui.educationFields.englishLevel, e.englishLevel),
    field(ui.educationFields.mainCourses, e.mainCourses),
  );
  education.append(eduGrid);
  header.append(education);
  root.append(header);

  // Projects
  const projects = section(ui.sections.projects);
  projects.append(projectCard(c.projectA, ui), projectCard(c.projectB, ui));
  root.append(projects);

  // Skills and AI engineering methods
  const skills = section(c.skills.title);
  skills.append(el('h3', 'block-title', ui.skills.groups));
  const groupGrid = el('div', 'skill-groups');
  for (const group of c.skills.skillGroups) {
    const item = el('div', 'skill-group');
    item.append(el('h4', 'group-name', group.groupName));
    const tags = el('div', 'tags');
    for (const tag of group.tags) tags.append(el('span', 'tag', tag));
    item.append(tags);
    groupGrid.append(item);
  }
  skills.append(groupGrid);

  skills.append(el('h3', 'block-title', ui.skills.methods));
  const methodGrid = el('div', 'method-grid');
  c.skills.methods.forEach((method, index) => {
    const item = el('div', 'method-card');
    item.append(el('span', 'method-index', String(index + 1).padStart(2, '0')));
    item.append(el('h4', 'method-title', method.title));
    item.append(el('p', 'method-body', method.body));
    methodGrid.append(item);
  });
  skills.append(methodGrid);
  root.append(skills);

  // Honors
  const honors = section(c.honors.title);
  const honorList = el('div', 'honor-list');
  for (const honor of c.honors.honors) {
    const row = el('div', 'honor-row');
    row.append(el('span', 'honor-name', honor.name));
    const meta = el('div', 'honor-meta');
    meta.append(
      field(ui.honors.level, honor.level, 'honor-field'),
      field(ui.honors.date, honor.date, 'honor-field'),
    );
    row.append(meta);
    honorList.append(row);
  }
  honors.append(honorList, el('p', 'footnote', c.honors.footnote));
  root.append(honors);

  // Contact and resume files
  const contact = section(c.contact.title);
  contact.id = 'contact';
  const contactList = el('div', 'contact-list');
  contactList.append(
    revealRow(ui.contact.phone, c.contact.phone, ui),
    revealRow(ui.contact.email, c.contact.email, ui),
  );

  const githubRow = el('div', 'contact-row');
  githubRow.append(el('span', 'field-label', ui.contact.github));
  const github = el('a', 'contact-link', c.contact.githubUrl);
  github.href = c.contact.githubUrl;
  github.target = '_blank';
  github.rel = 'noopener noreferrer';
  githubRow.append(github);
  contactList.append(githubRow);
  contact.append(contactList);

  const pdfActions = el('div', 'pdf-actions');
  const preview = el('a', 'btn btn-primary', ui.contact.previewPdf);
  preview.href = c.contact.pdfPath;
  preview.target = '_blank';
  preview.rel = 'noopener noreferrer';
  const download = el('a', 'btn btn-secondary', ui.contact.downloadPdf);
  download.href = c.contact.pdfPath;
  download.download = c.contact.pdfDownloadName;
  pdfActions.append(preview, download);
  contact.append(pdfActions);
  root.append(contact);

  return root;
}

/** Mount function for main.ts; reusable when a mode switch is added later. */
export function mountTextResume(container: HTMLElement): void {
  container.textContent = '';
  container.append(createTextResumeView());
}
