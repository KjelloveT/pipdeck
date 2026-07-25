/** Bootstrap: load saved state, build the deck grid, wire the toolbar. */

import {
  state, load, setName, addExtraSlot, removeEmptyExtras, clearAllCards, snapshot, hydrate,
} from './state.js';
import * as deckView from './deck-view.js';
import { $, toast, downloadBlob, slugify } from './ui.js';

load();

deckView.init({
  onSlotClick: (slotId) => openSearch(slotId),
  onPoolDrop: (cardKey, slotId) => window.__pipdeckPoolDrop?.(cardKey, slotId),
});

/* ── deck name ───────────────────────────────────────────────────────────── */

$('#deck-name').addEventListener('input', (e) => setName(e.target.value));

/* ── extra slots ─────────────────────────────────────────────────────────── */

$('#btn-add-slot').addEventListener('click', () => addExtraSlot(1));
$('#btn-add-8').addEventListener('click', () => {
  const missing = Math.max(0, 60 - state.deck.length);
  if (!missing) return toast('The deck is already 60 cards or more.');
  addExtraSlot(missing);
});
$('#btn-remove-empty-slots').addEventListener('click', removeEmptyExtras);

/* ── overflow menu ───────────────────────────────────────────────────────── */

const menu = $('#menu');
const menuBtn = $('#btn-menu');

function setMenu(open) {
  menu.hidden = !open;
  menuBtn.setAttribute('aria-expanded', String(open));
}

menuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setMenu(menu.hidden);
});
document.addEventListener('click', () => setMenu(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });

menu.addEventListener('click', (e) => {
  const action = e.target.closest('button')?.dataset.action;
  if (!action) return;
  setMenu(false);
  menuActions[action]?.();
});

const menuActions = {
  'save-json'() {
    const blob = new Blob([JSON.stringify(snapshot(), null, 2)], { type: 'application/json' });
    downloadBlob(blob, `${slugify(state.name)}.pipdeck.json`);
  },
  'load-json'() {
    $('#file-input').click();
  },
  'fill-empty'() {
    window.__pipdeckFillEmpty?.();
  },
  clear() {
    if (confirm('Remove every Magic card from the deck? The playing cards stay.')) {
      clearAllCards();
      toast('Deck cleared.');
    }
  },
};

$('#file-input').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    hydrate(JSON.parse(await file.text()));
    deckView.render();
    toast(`Loaded ${file.name}.`);
  } catch {
    toast('That file did not look like a Pipdeck deck.', 'error');
  }
  e.target.value = '';
});

/* ── dialogs (wired by their own modules once loaded) ────────────────────── */

let openSearchImpl = null;
function openSearch(slotId) {
  if (openSearchImpl) openSearchImpl(slotId);
}

export function registerSearch(fn) { openSearchImpl = fn; }

$('#btn-decklist').addEventListener('click', () => $('#dlg-decklist').showModal());
$('#btn-export').addEventListener('click', () => $('#dlg-export').showModal());
