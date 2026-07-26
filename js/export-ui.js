/** The export dialog: pip tuning, a live preview, and the PDF download. */

import { state, setExportOption } from './state.js';
import { renderFace, pipPlacements } from './cardface.js';
import { generatePdf, PAPER, PER_PAGE } from './pdf.js';
import { $, toast, downloadBlob, slugify } from './ui.js';

const dlg = $('#dlg-export');
const previewEl = $('#export-preview');
const noteEl = $('#export-note');
const btnMake = $('#btn-make-pdf');
const progress = $('#export-progress');
const progressFill = $('#export-progress-fill');
const progressText = $('#export-progress-text');

/** Every control, paired with the state.export key it drives. */
const CONTROLS = [
  ['#opt-paper', 'paper', 'value'],
  ['#opt-quality', 'quality', 'value'],
  ['#opt-pips', 'pips', 'checked'],
  ['#opt-piplayout', 'pipLayout', 'value'],
  ['#opt-pipplacement', 'pipPlacement', 'value'],
  ['#opt-pipinsetx', 'pipInsetX', 'number'],
  ['#opt-pipinsettop', 'pipInsetTop', 'number'],
  ['#opt-pipinsetbottom', 'pipInsetBottom', 'number'],
  ['#opt-pipsize', 'pipSize', 'number'],
  ['#opt-pipopacity', 'pipOpacity', 'number'],
  ['#opt-cropmarks', 'cropMarks', 'checked'],
  ['#opt-backs', 'backs', 'checked'],
];

function readInto(el, prop) {
  if (prop === 'checked') return el.checked;
  if (prop === 'number') return Number(el.value);
  return el.value;
}

function writeFrom(el, prop, value) {
  if (prop === 'checked') el.checked = Boolean(value);
  else el.value = String(value);
}

for (const [sel, key, prop] of CONTROLS) {
  $(sel).addEventListener('input', (e) => {
    setExportOption(key, readInto(e.target, prop));
    refresh();
  });
}

/** The slots that will actually be printed, in deck order. */
const printable = () => state.deck.filter((s) => s.card);

function refresh() {
  const o = state.export;
  $('#out-pipsize').textContent = `${o.pipSize}%`;
  $('#out-pipopacity').textContent = `${o.pipOpacity}%`;
  $('#out-pipinsetx').textContent = `${Number(o.pipInsetX).toFixed(1)} mm`;
  $('#out-pipinsettop').textContent = `${Number(o.pipInsetTop).toFixed(1)} mm`;
  $('#out-pipinsetbottom').textContent = `${Number(o.pipInsetBottom).toFixed(1)} mm`;

  // Placement and offsets only mean anything when the pips sit on the art.
  const overlay = o.pips && o.pipLayout === 'overlay';
  $('#group-overlay').hidden = !overlay;
  $('#opt-piplayout').disabled = !o.pips;
  $('#opt-pipsize').disabled = !o.pips;

  // Grey out the offset that has no pip to move.
  const corners = pipPlacements(o).map((p) => p.corner);
  const hasTop = corners.some((c) => c === 'tl' || c === 'tr');
  const hasBottom = corners.some((c) => c === 'bl' || c === 'br');
  $('#opt-pipinsettop').disabled = !hasTop;
  $('#opt-pipinsetbottom').disabled = !hasBottom;

  const slots = printable();
  const sample = slots[0];
  previewEl.replaceChildren(
    sample
      ? renderFace(sample, { ...o, lazy: false })
      : Object.assign(document.createElement('p'), {
          className: 'export-note',
          textContent: 'Pair at least one card to see a preview.',
        }),
  );

  const backs = o.backs ? slots.filter((s) => s.card.back).length : 0;
  const total = slots.length + backs;
  const pages = Math.ceil(total / PER_PAGE) || 0;
  const paper = PAPER[o.paper] ?? PAPER.a4;

  noteEl.textContent = total
    ? `${total} card${total === 1 ? '' : 's'}${backs ? ` (${backs} back${backs === 1 ? '' : 's'})` : ''}`
      + ` on ${pages} ${paper.name} page${pages === 1 ? '' : 's'}. Print at 100%, not "fit to page".`
    : 'Nothing to print yet.';

  btnMake.disabled = total === 0;
}

btnMake.addEventListener('click', async () => {
  const slots = printable();
  btnMake.disabled = true;
  progress.hidden = false;
  progressFill.style.width = '0%';
  progressText.textContent = 'Preparing…';

  try {
    const blob = await generatePdf(slots, state.export, (done, total, label) => {
      progressFill.style.width = `${Math.round((done / total) * 100)}%`;
      progressText.textContent = done < total
        ? `Rendering ${done + 1} of ${total}${label ? ` — ${label}` : ''}`
        : 'Writing the PDF…';
    });
    downloadBlob(blob, `${slugify(state.name)}-proxies.pdf`);
    progressText.textContent = `Done — ${(blob.size / 1024 / 1024).toFixed(1)} MB.`;
    toast('PDF ready.');
  } catch (err) {
    progressText.textContent = '';
    toast(err.message, 'error');
    console.error(err);
  } finally {
    btnMake.disabled = false;
    setTimeout(() => { progress.hidden = true; }, 4000);
  }
});

export function openExport() {
  for (const [sel, key, prop] of CONTROLS) writeFrom($(sel), prop, state.export[key]);
  progress.hidden = true;
  refresh();
  dlg.showModal();
}
