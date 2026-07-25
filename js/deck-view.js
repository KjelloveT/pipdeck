/**
 * The deck grid: four suit rows of thirteen, plus any extra slots.
 *
 * Rebuilds from state on every change. At 52–60 cards a full rebuild is
 * cheaper than diffing, and it keeps the drag-and-drop logic simple — but the
 * images are keyed by src, so the browser's cache means no refetching.
 */

import { SUITS, RANKS, slotName, slotPip, suitOf, isExtra } from './deck.js';
import { state, subscribe, swapSlots, findSlot } from './state.js';
import { renderFace } from './cardface.js';
import { $ } from './ui.js';

let onSlotClick = () => {};

function slotButton(slot) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'slot';
  btn.dataset.slotId = slot.id;
  btn.draggable = Boolean(slot.card);
  btn.title = slot.card ? `${slotName(slot)} — ${slot.card.name}` : `${slotName(slot)} — no card yet`;
  btn.setAttribute('aria-label', btn.title);

  const caption = document.createElement('span');
  caption.className = 'slot-caption';
  caption.textContent = slot.card ? slot.card.name : slotPip(slot);

  // The grid shows exactly what will print, so pip changes are visible without
  // reopening the export dialog.
  btn.append(renderFace(slot, state.export), caption);
  btn.addEventListener('click', () => onSlotClick(slot.id));
  return btn;
}

function suitRow(suit) {
  const row = document.createElement('div');
  row.className = 'suit-row';

  const label = document.createElement('div');
  label.className = `suit-label ${suit.color}`;
  label.innerHTML = `<span aria-hidden="true">${suit.glyph}</span><small>${suit.name}</small>`;

  const slots = document.createElement('div');
  slots.className = 'slot-row';
  for (const rank of RANKS) {
    const slot = findSlot(`${suit.key}-${rank}`);
    if (slot) slots.append(slotButton(slot));
  }

  row.append(label, slots);
  return row;
}

export function render() {
  const grid = $('#deck-grid');
  grid.replaceChildren(...SUITS.map(suitRow));

  const extras = state.deck.filter(isExtra);
  $('#extras-row').replaceChildren(...extras.map(slotButton));

  $('#stat-filled').textContent = String(state.deck.filter((s) => s.card).length);
  $('#stat-total').textContent = String(state.deck.length);

  const nameInput = $('#deck-name');
  if (nameInput.value !== state.name) nameInput.value = state.name;
}

/* ── drag and drop ───────────────────────────────────────────────────────── */

/**
 * Two drag sources land here: a slot (reorder — swap the two cards) and a card
 * from the pairing pool (assign). They are told apart by the drag payload.
 */
function wireDragAndDrop(getPoolCard) {
  let dragSlotId = null;

  document.addEventListener('dragstart', (e) => {
    const slot = e.target.closest?.('.slot');
    if (!slot) return;
    dragSlotId = slot.dataset.slotId;
    slot.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/pipdeck-slot', dragSlotId);
  });

  document.addEventListener('dragend', (e) => {
    e.target.closest?.('.slot')?.classList.remove('dragging');
    dragSlotId = null;
  });

  document.addEventListener('dragover', (e) => {
    const slot = e.target.closest?.('.slot');
    if (!slot) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    slot.classList.add('drop-target');
  });

  document.addEventListener('dragleave', (e) => {
    e.target.closest?.('.slot')?.classList.remove('drop-target');
  });

  document.addEventListener('drop', (e) => {
    const target = e.target.closest?.('.slot');
    if (!target) return;
    e.preventDefault();
    target.classList.remove('drop-target');

    const fromSlot = e.dataTransfer.getData('text/pipdeck-slot');
    const fromPool = e.dataTransfer.getData('text/pipdeck-card');
    if (fromSlot) {
      swapSlots(fromSlot, target.dataset.slotId);
    } else if (fromPool) {
      getPoolCard(fromPool, target.dataset.slotId);
    }
  });
}

export function init({ onSlotClick: handler, onPoolDrop }) {
  onSlotClick = handler;
  wireDragAndDrop(onPoolDrop);
  subscribe(render);
  render();
}
