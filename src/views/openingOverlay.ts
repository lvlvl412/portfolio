import './openingOverlay.css';
import { content, openingUiText } from '../data/content';

export interface OpeningOverlayOptions {
  /** Mount container; defaults to `document.body`. */
  container?: HTMLElement;
  /** Fired when the visitor chooses to enter the interactive map. */
  onEnterInteractive: () => void;
  /** Fired when the visitor chooses to jump straight to the text resume. */
  onSelectTextMode: () => void;
}

export interface OpeningOverlay {
  open: () => void;
  close: () => void;
  isOpen: () => boolean;
  destroy: () => void;
}

let overlayCount = 0;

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

/** Create the pixel-shell welcome overlay shown above the paused map on first visit. */
export function createOpeningOverlay(
  options: OpeningOverlayOptions,
): OpeningOverlay {
  const container = options.container ?? document.body;
  overlayCount += 1;

  const rootEl = el('div', 'oo-root');
  rootEl.hidden = true;

  const backdropEl = el('div', 'oo-backdrop');
  const wrapEl = el('div', 'oo-wrap');
  const frameEl = el('div', 'oo-frame');
  frameEl.tabIndex = -1;
  frameEl.setAttribute('role', 'dialog');
  frameEl.setAttribute('aria-modal', 'true');
  frameEl.setAttribute('aria-label', openingUiText.dialogAriaLabel);

  const surfaceEl = el('div', 'oo-surface');

  const headerEl = el('div', 'oo-header');
  const nameEl = el('h1', 'oo-name', content.intro.name);
  nameEl.id = `oo-name-${overlayCount}`;
  frameEl.setAttribute('aria-labelledby', nameEl.id);
  const roleEl = el('p', 'oo-role', content.intro.targetRole);
  headerEl.append(nameEl, roleEl);

  const bodyEl = el('div', 'oo-body');
  const taglineEl = el('p', 'oo-tagline', content.intro.tagline);
  const hintEl = el('p', 'oo-hint', openingUiText.hint);

  const actionsEl = el('div', 'oo-actions');
  const enterBtn = el(
    'button',
    'oo-btn oo-btn--primary',
    openingUiText.enterInteractive,
  );
  enterBtn.type = 'button';
  enterBtn.dataset.action = 'enter-interactive';

  const textBtn = el(
    'button',
    'oo-btn oo-btn--secondary',
    openingUiText.viewTextResume,
  );
  textBtn.type = 'button';
  textBtn.dataset.action = 'view-text-resume';

  actionsEl.append(enterBtn, textBtn);
  bodyEl.append(taglineEl, hintEl, actionsEl);
  surfaceEl.append(headerEl, bodyEl);
  frameEl.append(surfaceEl);
  wrapEl.append(frameEl);
  rootEl.append(backdropEl, wrapEl);

  let opened = false;

  /** Swallow pointer events on the overlay so nothing can leak to the map below. */
  function stopEvent(event: Event): void {
    event.stopPropagation();
  }

  function handleEnterClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (!opened) return;
    close();
    options.onEnterInteractive();
  }

  function handleTextClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (!opened) return;
    close();
    options.onSelectTextMode();
  }

  function open(): void {
    if (opened) return;
    opened = true;
    rootEl.hidden = false;
    enterBtn.focus({ preventScroll: true });
  }

  function close(): void {
    if (!opened) return;
    opened = false;
    rootEl.hidden = true;
  }

  rootEl.addEventListener('pointerdown', stopEvent);
  backdropEl.addEventListener('click', stopEvent);
  enterBtn.addEventListener('click', handleEnterClick);
  textBtn.addEventListener('click', handleTextClick);
  container.append(rootEl);

  return {
    open,
    close,
    isOpen: () => opened,
    destroy(): void {
      rootEl.removeEventListener('pointerdown', stopEvent);
      backdropEl.removeEventListener('click', stopEvent);
      enterBtn.removeEventListener('click', handleEnterClick);
      textBtn.removeEventListener('click', handleTextClick);
      opened = false;
      rootEl.remove();
    },
  };
}
