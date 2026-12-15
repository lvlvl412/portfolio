import type { ResumeUiText } from '../data/types';

const COPIED_FEEDBACK_MS = 1600;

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

/** Prefer the async Clipboard API, then fall back for embedded browsers (e.g. WeChat). */
export async function copyText(text: string): Promise<boolean> {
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
export function createRevealRow(
  label: string,
  value: string,
  ui: ResumeUiText,
): HTMLElement {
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
