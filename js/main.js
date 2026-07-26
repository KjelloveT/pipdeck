/** Bootstrap: load saved state, build the deck grid, wire the toolbar. */

import {
  state, load, setName, setCards, addExtraSlot, removeEmptyExtras, clearAllCards, snapshot, hydrate,
} from './state.js';
import * as scry from './scryfall.js';
import * as deckView from './deck-view.js';
import { openSearch } from './search.js';
import { openDecklist, placeFromPool } from './pairing.js';
import { openExport } from './export-ui.js';
import { SORT_KEYS, sortDeck, undoSort } from './sort.js';
import { $, toast, downloadBlob, slugify } from './ui.js';

load();

deckView.init({
  onSlotClick: openSearch,
  onPoolDrop: placeFromPool,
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
  sort() {
    if (!state.deck.some((s) => s.card)) return toast('Pair some cards first.');
    $('#dlg-sort').showModal();
  },
  async 'fill-empty'() {
    const empty = state.deck.filter((s) => !s.card);
    if (!empty.length) return toast('Every slot already has a card.');
    toast(`Fetching ${empty.length} random cards…`);
    const pairs = [];
    for (const slot of empty) {
      try {
        // A handful of cards have no image; take the next one rather than
        // leaving a blank in the middle of the deck.
        let card = null;
        for (let tries = 0; tries < 3 && !card?.image_png; tries += 1) {
          card = await scry.randomCard('-is:funny -t:token');
        }
        if (card?.image_png) pairs.push([slot.id, card]);
      } catch (err) {
        toast(err.message, 'error');
        break;
      }
    }
    setCards(pairs);
    toast(`Filled ${pairs.length} slots.`);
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

/* ── dialogs ─────────────────────────────────────────────────────────────── */

$('#btn-decklist').addEventListener('click', openDecklist);
$('#btn-export').addEventListener('click', openExport);

/* ── sort dialog ─────────────────────────────────────────────────────────── */

const sortKey = $('#opt-sortkey');
sortKey.append(...Object.entries(SORT_KEYS).map(([value, { label }]) =>
  Object.assign(document.createElement('option'), { value, textContent: label })));

const showSortNote = () => { $('#sort-note').textContent = SORT_KEYS[sortKey.value]?.note ?? ''; };
sortKey.addEventListener('change', showSortNote);
showSortNote();

$('#btn-sort').addEventListener('click', () => {
  const moved = sortDeck(sortKey.value, $('#opt-sortdir').value === 'high');
  $('#dlg-sort').close();
  if (!moved) return toast('There was nothing to sort.');
  // Sorting rewrites every slot, so hand back a way out of it.
  toast(`Sorted ${moved} cards by ${SORT_KEYS[sortKey.value].label.toLowerCase()}.`, 'info', {
    action: { label: 'Undo', onClick: () => { undoSort(); toast('Put back.'); } },
  });
});
