/**
 * Single source of truth for the deck, with localStorage persistence and a
 * minimal pub/sub so views can redraw. Every mutation goes through a function
 * here; nothing else writes to `state`.
 */

import { createDeck, makeExtraSlot, isExtra } from './deck.js';

const STORAGE_KEY = 'pipdeck.v1';
const SCHEMA = 1;

export const state = {
  name: '',
  deck: createDeck(),
  /** Export settings, remembered between sessions. */
  export: {
    paper: 'a4',
    quality: 'jpeg',
    pips: true,
    pipLayout: 'overlay',   // 'overlay' | 'frame'
    pipCount: 2,            // 2 badges in opposite corners, or 1
    pipCorner: 'tr',        // corner of the first badge; the second is opposite
    pipSize: 100,
    pipOpacity: 92,
    cropMarks: true,
    backs: false,
  },
};

const listeners = new Set();

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  save();
  for (const fn of listeners) fn(state);
}

/* ── persistence ─────────────────────────────────────────────────────────── */

function save() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ schema: SCHEMA, name: state.name, deck: state.deck, export: state.export }),
    );
  } catch (err) {
    // Quota or private-browsing. The app still works, it just will not persist.
    console.warn('Could not save deck to localStorage:', err);
  }
}

export function load() {
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return;
  }
  if (!raw) return;
  try {
    const data = JSON.parse(raw);
    if (data?.schema === SCHEMA) hydrate(data);
  } catch (err) {
    console.warn('Stored deck was unreadable, starting fresh:', err);
  }
}

/** Shared by load() and file import — validates enough to not blow up on junk. */
export function hydrate(data) {
  if (typeof data?.name === 'string') state.name = data.name;
  if (Array.isArray(data?.deck) && data.deck.length) {
    const base = createDeck();
    const incoming = new Map(data.deck.map((s) => [s.id, s]));
    // Keep the canonical 52 in canonical order, then append any extras.
    state.deck = base.map((slot) => ({ ...slot, card: incoming.get(slot.id)?.card ?? null }));
    for (const slot of data.deck) {
      if (isExtra(slot) && typeof slot.rank === 'string') {
        state.deck.push({ id: slot.id, suit: 'J', rank: slot.rank, card: slot.card ?? null });
      }
    }
  }
  if (data?.export && typeof data.export === 'object') {
    Object.assign(state.export, data.export);
  }
}

/* ── mutations ───────────────────────────────────────────────────────────── */

export const findSlot = (id) => state.deck.find((s) => s.id === id) ?? null;

export function setName(name) {
  state.name = name;
  emit();
}

export function setCard(slotId, card) {
  const slot = findSlot(slotId);
  if (!slot) return;
  slot.card = card;
  emit();
}

/** Bulk pairing writes many slots at once; one emit keeps it from thrashing. */
export function setCards(pairs) {
  for (const [slotId, card] of pairs) {
    const slot = findSlot(slotId);
    if (slot) slot.card = card;
  }
  emit();
}

export function swapSlots(idA, idB) {
  const a = findSlot(idA);
  const b = findSlot(idB);
  if (!a || !b || a === b) return;
  [a.card, b.card] = [b.card, a.card];
  emit();
}

export function addExtraSlot(count = 1) {
  for (let i = 0; i < count; i += 1) state.deck.push(makeExtraSlot(state.deck));
  emit();
}

export function removeEmptyExtras() {
  state.deck = state.deck.filter((s) => !isExtra(s) || s.card);
  emit();
}

export function clearAllCards() {
  for (const slot of state.deck) slot.card = null;
  emit();
}

export function setExportOption(key, value) {
  state.export[key] = value;
  emit();
}

export const filledCount = () => state.deck.filter((s) => s.card).length;
export const emptySlots = () => state.deck.filter((s) => !s.card);

/** Snapshot for file export. */
export const snapshot = () => ({
  schema: SCHEMA,
  name: state.name,
  deck: state.deck,
  export: state.export,
});
