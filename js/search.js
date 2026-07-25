/**
 * The search dialog: find a Magic card and pair it with one playing card.
 *
 * Two search modes, picked automatically from what you type:
 *   plain text        → /cards/autocomplete, names only, cheap per keystroke
 *   Scryfall syntax   → /cards/search, full results with previews
 *
 * "Other printings" matters more here than in most Magic tools: you are going
 * to print this, so which art you get is the whole point.
 */

import * as scry from './scryfall.js';
import { renderCardPreview } from './cardface.js';
import { setCard, findSlot } from './state.js';
import { slotName, suitOf } from './deck.js';
import { $, toast, debounce } from './ui.js';

const dlg = $('#dlg-search');
const input = $('#search-input');
const hint = $('#search-hint');
const list = $('#search-results');
const preview = $('#search-preview');
const meta = $('#search-preview-meta');
const btnAttach = $('#btn-attach');
const btnDetach = $('#btn-detach');
const btnPrintings = $('#btn-printings');

let slotId = null;
let selected = null;
/** Current result rows: either {name} or {card}. */
let rows = [];
let cursor = -1;
/** Guards against a slow response overwriting a newer one. */
let requestSeq = 0;

/** `t:goblin`, `c>=2`, `!"Sol Ring"` — anything that is not just a name. */
const looksLikeSyntax = (q) => /[:<>=]|^!/.test(q);

/* ── results list ────────────────────────────────────────────────────────── */

function renderRows() {
  if (!rows.length) {
    list.innerHTML = `<li class="search-empty">No cards matched.</li>`;
    return;
  }
  list.replaceChildren(...rows.map((row, i) => {
    const li = document.createElement('li');
    li.setAttribute('aria-selected', String(i === cursor));
    const btn = document.createElement('button');
    btn.type = 'button';

    const name = document.createElement('span');
    name.className = 'res-name';
    name.textContent = row.card ? row.card.name : row.name;
    btn.append(name);

    if (row.card) {
      const info = document.createElement('span');
      info.className = 'res-meta';
      info.textContent = `${row.card.set.toUpperCase()} · ${row.card.collector_number}`;
      btn.append(info);
    }

    btn.addEventListener('click', () => choose(i));
    li.append(btn);
    return li;
  }));
}

function moveCursor(delta) {
  if (!rows.length) return;
  cursor = (cursor + delta + rows.length) % rows.length;
  renderRows();
  list.children[cursor]?.scrollIntoView({ block: 'nearest' });
}

async function choose(i) {
  cursor = i;
  renderRows();
  const row = rows[i];
  if (!row) return;
  if (row.card) return show(row.card);

  hint.textContent = 'Loading card…';
  try {
    show(await scry.byName(row.name));
  } catch (err) {
    hint.textContent = err.message;
  }
}

/* ── preview ─────────────────────────────────────────────────────────────── */

function show(card) {
  selected = card;
  hint.textContent = '';
  preview.replaceChildren(renderCardPreview(card));

  // textContent throughout: card names are third-party data, and the CSP
  // forbids the inline style attributes an innerHTML version would want.
  const line = (text, className = '') => {
    if (!text) return null;
    const p = document.createElement('p');
    if (className) p.className = className;
    p.textContent = text;
    return p;
  };

  meta.replaceChildren(...[
    line(card.name, 'meta-name'),
    line(card.type_line),
    line(`${card.set_name} · #${card.collector_number}`),
    line(card.artist && `Illustrated by ${card.artist}`),
    line(card.back && 'Double-faced — the back prints as a second card.'),
  ].filter(Boolean));

  btnAttach.disabled = false;
  btnPrintings.hidden = false;
}

async function showPrintings() {
  if (!selected) return;
  btnPrintings.disabled = true;
  hint.textContent = 'Loading printings…';
  try {
    const prints = await scry.search(`!"${selected.name.replaceAll('"', '')}"`, { unique: 'prints' });
    rows = prints.map((card) => ({ card }));
    cursor = prints.findIndex((c) => c.id === selected.id);
    renderRows();
    hint.textContent = `${prints.length} printing${prints.length === 1 ? '' : 's'} — pick the art you want to print.`;
  } catch (err) {
    hint.textContent = err.message;
  } finally {
    btnPrintings.disabled = false;
  }
}

/* ── searching ───────────────────────────────────────────────────────────── */

const runSearch = debounce(async (query) => {
  const seq = ++requestSeq;
  const q = query.trim();

  if (q.length < 2) {
    rows = [];
    cursor = -1;
    list.innerHTML = '';
    hint.textContent = 'Type at least two letters.';
    return;
  }

  hint.textContent = 'Searching…';
  try {
    if (looksLikeSyntax(q)) {
      const cards = await scry.search(q);
      if (seq !== requestSeq) return;
      rows = cards.map((card) => ({ card }));
      hint.textContent = cards.length
        ? `${cards.length} result${cards.length === 1 ? '' : 's'}`
        : 'No cards matched that query.';
    } else {
      const names = await scry.autocomplete(q);
      if (seq !== requestSeq) return;
      rows = names.map((name) => ({ name }));
      hint.textContent = names.length ? 'Pick a card, or keep typing.' : 'No card names matched.';
    }
    cursor = -1;
    renderRows();
  } catch (err) {
    if (seq !== requestSeq) return;
    hint.textContent = err.message;
  }
}, 250);

/* ── wiring ──────────────────────────────────────────────────────────────── */

input.addEventListener('input', () => runSearch(input.value));

input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); moveCursor(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); moveCursor(-1); }
  else if (e.key === 'Enter') {
    e.preventDefault();
    if (cursor >= 0) choose(cursor);
    else if (selected) attach();
  }
});

function attach() {
  if (!selected || !slotId) return;
  const slot = findSlot(slotId);
  setCard(slotId, selected);
  toast(`${selected.name} paired with the ${slotName(slot)}.`);
  dlg.close();
}

btnAttach.addEventListener('click', attach);
btnPrintings.addEventListener('click', showPrintings);
btnDetach.addEventListener('click', () => {
  setCard(slotId, null);
  dlg.close();
});

export function openSearch(id) {
  slotId = id;
  const slot = findSlot(id);
  if (!slot) return;

  const label = $('#search-slot-label');
  label.textContent = slotName(slot);
  label.className = `slot-label-inline ${suitOf(slot).color}`;

  selected = null;
  rows = [];
  cursor = -1;
  list.innerHTML = '';
  meta.innerHTML = '';
  btnAttach.disabled = true;
  btnPrintings.hidden = true;
  btnDetach.hidden = !slot.card;
  input.value = '';
  hint.textContent = 'Type at least two letters. Scryfall syntax works too.';

  // Show what is already there, so you can see what you are replacing.
  if (slot.card) {
    preview.replaceChildren(renderCardPreview(slot.card));
  } else {
    preview.replaceChildren();
  }

  dlg.showModal();
  input.focus();
}
