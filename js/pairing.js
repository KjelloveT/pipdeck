/**
 * Bulk pairing: paste a decklist, resolve it in as few requests as possible,
 * then hand the cards out to the 52 playing cards.
 *
 * Owns both the decklist dialog and the pairing dialog, since they are two
 * steps of one flow.
 */

import { parseDecklist, uniqueIdentifiers, totalCards } from './decklist.js';
import * as scry from './scryfall.js';
import { state, setCards, addExtraSlot, subscribe } from './state.js';
import { RANKS, SUITS, isExtra } from './deck.js';
import { renderCardPreview } from './cardface.js';
import { $, toast, debounce } from './ui.js';

const dlgDecklist = $('#dlg-decklist');
const dlgPairing = $('#dlg-pairing');
const input = $('#decklist-input');
const countEl = $('#decklist-count');
const btnResolve = $('#btn-resolve');
const reportEl = $('#pairing-report');
const poolEl = $('#pairing-pool');

/** @type {{card: object, count: number}[]} */
let pool = [];
let leftoverCount = 0;

/* ── ordering helpers ────────────────────────────────────────────────────── */

const rankIndex = new Map(RANKS.map((r, i) => [r, i]));
const suitIndex = new Map(SUITS.map((s, i) => [s.key, i]));

/**
 * Low ranks first, so "cheapest on low ranks" lands the way you would expect:
 * aces and twos get the one-drops.
 */
function byRankThenSuit(a, b) {
  if (isExtra(a) !== isExtra(b)) return isExtra(a) ? 1 : -1;
  if (isExtra(a)) return Number(a.rank) - Number(b.rank);
  const r = rankIndex.get(a.rank) - rankIndex.get(b.rank);
  return r !== 0 ? r : suitIndex.get(a.suit) - suitIndex.get(b.suit);
}

/* ── decklist dialog ─────────────────────────────────────────────────────── */

const updateCount = debounce(() => {
  const { entries } = parseDecklist(input.value);
  const total = totalCards(entries);
  const unique = uniqueIdentifiers(entries).length;
  countEl.textContent = total
    ? `${total} card${total === 1 ? '' : 's'}, ${unique} distinct`
    : '';
  btnResolve.disabled = !total;
}, 200);

input.addEventListener('input', updateCount);

btnResolve.addEventListener('click', async () => {
  const { entries, ignored } = parseDecklist(input.value);
  const identifiers = uniqueIdentifiers(entries);
  if (!identifiers.length) return toast('No cards found in that text.', 'error');

  btnResolve.disabled = true;
  const original = btnResolve.textContent;
  btnResolve.textContent = 'Looking up…';

  try {
    const { found, notFound } = await scry.resolveMany(identifiers, (done, total) => {
      btnResolve.textContent = `Looking up… ${done}/${total}`;
    });

    pool = [];
    for (const [i, identifier] of identifiers.entries()) {
      const card = found.get(i);
      if (card) pool.push({ card, count: identifier.count });
    }

    const missing = notFound.map((i) => identifiers[i]);
    dlgDecklist.close();
    openPairing({ missing, ignored, requested: totalCards(entries) });
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btnResolve.textContent = original;
    btnResolve.disabled = false;
  }
});

/* ── pairing dialog ──────────────────────────────────────────────────────── */

/**
 * Report lines are assembled as nodes, not markup: the text quotes back lines
 * the user pasted, and the CSP forbids the inline style attributes a markup
 * version would want.
 */
function reportLine(kind, ...nodes) {
  const div = document.createElement('div');
  div.className = `report-line ${kind}`;
  div.append(...nodes);
  return div;
}

function bulletList(items) {
  const ul = document.createElement('ul');
  ul.append(...items.map((text) => {
    const li = document.createElement('li');
    li.textContent = text;
    return li;
  }));
  return ul;
}

function renderReport({ missing = [], ignored = [], requested = 0 } = {}) {
  const resolved = pool.reduce((sum, p) => sum + p.count, 0);
  const lines = [];

  lines.push(reportLine('ok',
    `Resolved ${resolved} of ${requested} cards (${pool.length} distinct).`));

  if (missing.length) {
    lines.push(reportLine('warn',
      `Scryfall could not find ${missing.length} entr${missing.length === 1 ? 'y' : 'ies'}:`,
      bulletList(missing.map((m) => m.raw ?? m.name))));
  }
  if (ignored.length) {
    lines.push(reportLine('warn',
      `Skipped ${ignored.length} line${ignored.length === 1 ? '' : 's'} that did not look like cards.`));
  }

  const slots = state.deck.length;
  if (resolved > slots) {
    lines.push(reportLine('warn',
      `The deck has ${slots} slots but the list has ${resolved} cards. ` +
      `Auto-pair will place the first ${slots}; add extra slots to fit the rest.`));
  }

  reportEl.replaceChildren(...lines);
}

/** How many copies of a card are already sitting in the deck. */
function placedCount(cardId) {
  return state.deck.filter((s) => s.card?.id === cardId).length;
}

function renderPool() {
  poolEl.replaceChildren(...pool.map(({ card, count }) => {
    const placed = placedCount(card.id);
    const wrap = document.createElement('div');
    wrap.className = `pool-card${placed >= count ? ' is-placed' : ''}`;
    wrap.draggable = true;
    wrap.dataset.cardId = card.id;
    wrap.title = `${card.name} — ${placed} of ${count} placed. Drag onto a card in the deck.`;

    const badge = document.createElement('span');
    badge.className = 'pool-count';
    badge.textContent = `${placed}/${count}`;

    wrap.append(badge, renderCardPreview(card));
    wrap.addEventListener('dragstart', (e) => {
      e.dataTransfer.effectAllowed = 'copy';
      e.dataTransfer.setData('text/pipdeck-card', card.id);
    });
    return wrap;
  }));
}

function openPairing(reportData) {
  renderReport(reportData);
  renderPool();
  dlgPairing.showModal();
}

/* ── auto-pair ───────────────────────────────────────────────────────────── */

/**
 * The copies still waiting for a home.
 *
 * Without overwrite, a card that is already in the deck does not need placing
 * again — otherwise a second auto-pair pass (which is exactly what the
 * "add slots and place them" button does) would count every placed card as
 * leftover.
 */
function pendingCopies(order, overwrite) {
  const items = [...pool];
  if (order === 'cmc') items.sort((a, b) => a.card.cmc - b.card.cmc || a.card.name.localeCompare(b.card.name));
  else if (order === 'name') items.sort((a, b) => a.card.name.localeCompare(b.card.name));

  const copies = [];
  for (const { card, count } of items) {
    const wanted = overwrite ? count : Math.max(0, count - placedCount(card.id));
    for (let i = 0; i < wanted; i += 1) copies.push(card);
  }
  return copies;
}

function autoPair() {
  const order = $('#pair-order').value;
  const overwrite = $('#pair-overwrite').checked;
  const copies = pendingCopies(order, overwrite);
  if (!copies.length) return toast('Every card in the list is already in the deck.');

  const targets = [...state.deck].sort(byRankThenSuit).filter((s) => overwrite || !s.card);
  const n = Math.min(copies.length, targets.length);
  setCards(targets.slice(0, n).map((slot, i) => [slot.id, copies[i]]));

  leftoverCount = copies.length - n;
  renderPool();
  updateLeftoverNotice();
  toast(leftoverCount
    ? `Paired ${n} cards. ${leftoverCount} did not fit.`
    : `Paired ${n} cards.`);
}

function updateLeftoverNotice() {
  $('#pairing-leftover')?.remove();
  if (!leftoverCount) return;

  const line = reportLine('warn',
    `${leftoverCount} card${leftoverCount === 1 ? '' : 's'} did not fit in the deck. `);
  line.id = 'pairing-leftover';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn-sm';
  btn.textContent = `Add ${leftoverCount} extra slot${leftoverCount === 1 ? '' : 's'} and place them`;
  btn.addEventListener('click', () => {
    addExtraSlot(leftoverCount);
    autoPair();
  });
  line.append(btn);
  reportEl.append(line);
}

$('#btn-autopair').addEventListener('click', autoPair);

/* ── drag from the pool onto a deck slot ─────────────────────────────────── */

export function placeFromPool(cardId, slotId) {
  const item = pool.find((p) => p.card.id === cardId);
  if (!item) return;
  setCards([[slotId, item.card]]);
}

// Counts on the pool cards have to follow the deck, however it changed.
subscribe(() => {
  if (dlgPairing.open) renderPool();
});

export function openDecklist() {
  updateCount();
  dlgDecklist.showModal();
  input.focus();
}
