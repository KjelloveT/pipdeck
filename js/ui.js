/** Small shared UI helpers: toasts, element lookup, download. */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

let toastStack;

/**
 * @param {string} message
 * @param {'info'|'error'} [kind]
 * @param {{ms?: number, action?: {label: string, onClick: () => void}}} [opts]
 *   `action` adds a button to the toast — used for undoing something that
 *   rewrote more than the user can comfortably put back by hand.
 */
export function toast(message, kind = 'info', opts = {}) {
  const { ms = 3200, action } = opts;
  toastStack ??= $('#toasts');

  const el = document.createElement('div');
  el.className = `toast ${kind === 'error' ? 'error' : ''}`;
  el.append(document.createTextNode(message));

  if (action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      action.onClick();
      el.remove();
    });
    el.append(btn);
    el.classList.add('has-action');
  }

  toastStack.append(el);
  setTimeout(() => el.remove(), action ? Math.max(ms, 8000) : ms);
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  // Revoke on the next tick; Safari needs the URL to survive the click.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Turns "Mono-red burn" into "mono-red-burn" for filenames. */
export function slugify(text, fallback = 'pipdeck') {
  const slug = text
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || fallback;
}

export function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
