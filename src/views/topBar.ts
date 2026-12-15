import './topBar.css';
import { content, topBarUiText } from '../data/content';

export type AppViewMode = 'interactive' | 'text';

export interface TopBarOptions {
  /** Mount container; defaults to `document.body`. */
  container?: HTMLElement;
  /** Fired when the visitor clicks the mode toggle button. */
  onToggleMode: () => void;
}

export interface TopBar {
  element: HTMLElement;
  setMode: (mode: AppViewMode) => void;
  setVisible: (visible: boolean) => void;
  destroy: () => void;
}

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

/** Create the persistent top-right control bar (mode toggle + PDF shortcut). */
export function createTopBar(options: TopBarOptions): TopBar {
  const container = options.container ?? document.body;

  const navEl = el('nav', 'tb-root');
  navEl.setAttribute('aria-label', topBarUiText.navAriaLabel);
  navEl.hidden = true;

  const modeBtn = el('button', 'tb-btn tb-btn--mode', topBarUiText.toTextResume);
  modeBtn.type = 'button';
  modeBtn.dataset.action = 'toggle-mode';

  const pdfLink = el('a', 'tb-btn tb-btn--pdf', topBarUiText.pdfResume);
  pdfLink.href = content.contact.pdfPath;
  pdfLink.target = '_blank';
  pdfLink.rel = 'noopener noreferrer';
  pdfLink.dataset.action = 'open-pdf';

  navEl.append(modeBtn, pdfLink);

  function stopPointerDown(event: Event): void {
    event.stopPropagation();
  }

  function handleModeClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    options.onToggleMode();
  }

  function setMode(mode: AppViewMode): void {
    navEl.dataset.mode = mode;
    modeBtn.textContent =
      mode === 'interactive'
        ? topBarUiText.toTextResume
        : topBarUiText.toInteractiveMap;
  }

  function setVisible(visible: boolean): void {
    navEl.hidden = !visible;
  }

  navEl.addEventListener('pointerdown', stopPointerDown);
  modeBtn.addEventListener('click', handleModeClick);
  setMode('interactive');
  container.append(navEl);

  return {
    element: navEl,
    setMode,
    setVisible,
    destroy(): void {
      navEl.removeEventListener('pointerdown', stopPointerDown);
      modeBtn.removeEventListener('click', handleModeClick);
      navEl.remove();
    },
  };
}
