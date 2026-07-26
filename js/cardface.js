/**
 * Renders one slot as a card face — to either the DOM (for the UI) or a canvas
 * (for the PDF). Both paths share the geometry below, expressed as fractions of
 * the card's width or height.
 *
 * Two layouts:
 *
 *   overlay — pips sit on top of the Magic art, in two opposite corners or in
 *             one corner only. Nothing is hidden except what the badges cover.
 *   frame   — the art is shrunk and the pips get their own strips above and
 *             below it, so nothing at all is covered.
 *
 * The DOM path reaches this geometry via `cqw` units in css/card.css. Careful:
 * an element cannot query itself, so `cqw` only works on *descendants* of
 * .card-face — anything set on .card-face itself must use % or px.
 */

import { suitOf, slotName, isExtra, JOKER } from './deck.js';

/** Scryfall's `png` image: 744 x 1040 px, which is exactly 300 dpi at 63 x 88 mm. */
export const CARD_PX = { w: 744, h: 1040 };
export const CARD_MM = { w: 63, h: 88 };

/**
 * Overlay badges. Fractions of card *width*, mirrored in css/card.css.
 *
 * The badge is laid out horizontally — rank beside suit, like "A♠" — and sizes
 * itself to its text, so "10♦" gets the room it needs and "A♠" is not padded
 * out to match.
 */
export const PIP = {
  rankFont: 0.068,
  suitFont: 0.062,
  gap: 0.012,
  padX: 0.022,
  padY: 0.016,
  radius: 0.018,
  stroke: 0.0035,
};

/** Where a pair of badges sits. Single-corner values place just one. */
const PLACEMENTS = {
  left:      ['tl', 'bl'],
  right:     ['tr', 'br'],
  'diag-tr': ['tr', 'bl'],
  'diag-tl': ['tl', 'br'],
  tl: ['tl'], tr: ['tr'], bl: ['bl'], br: ['br'],
};

export const PLACEMENT_KEYS = Object.keys(PLACEMENTS);

/** Frame layout. `strip` is a fraction of card *height*, the rest of width. */
export const FRAME = {
  strip: 0.085,
  side: 0.022,
  pad: 0.045,
  font: 0.62,          // fraction of strip height
};

const PIP_COLOR = { red: '#c8102e', black: '#101216' };

const IS_TOP = (corner) => corner === 'tl' || corner === 'tr';
const IS_LEFT = (corner) => corner === 'tl' || corner === 'bl';

/**
 * Which corners get a badge, and which of them is upside down.
 *
 * With two badges the lower one is rotated, so that turning the card end over
 * end still puts an upright index at the top — the same reason real playing
 * cards print their index twice.
 */
export function pipPlacements({ pipPlacement = 'left' } = {}) {
  const corners = PLACEMENTS[pipPlacement] ?? PLACEMENTS.left;
  const pair = corners.length > 1;
  return corners.map((corner) => ({ corner, rotated: pair && !IS_TOP(corner) }));
}

/** The text on a badge: rank above suit, or a single star for joker slots. */
function pipParts(slot) {
  const suit = suitOf(slot);
  return isExtra(slot)
    ? { rank: '', suit: JOKER.glyph, color: suit.color }
    : { rank: slot.rank, suit: suit.glyph, color: suit.color };
}

const defaults = (opts) => ({
  pips: true,
  pipSize: 100,
  pipOpacity: 92,
  pipLayout: 'overlay',
  pipPlacement: 'left',
  // Distances in millimetres from the nearest edge of the 63 x 88 mm card.
  // The top badge sits low enough to clear the card name; the bottom one sits
  // as close to the edge as it can, over the collector line, which nobody
  // reads mid-game.
  pipInsetX: 2,
  pipInsetTop: 10,
  pipInsetBottom: 1.5,
  face: 'front',
  ...opts,
});

/* ── DOM ─────────────────────────────────────────────────────────────────── */

function pipEl({ corner, rotated }, slot) {
  const { rank, suit, color } = pipParts(slot);
  const el = document.createElement('div');
  el.className = `pip pip-${corner} ${color}${rotated ? ' is-rotated' : ''}`;
  if (rank) el.append(Object.assign(document.createElement('span'), { className: 'rank', textContent: rank }));
  el.append(Object.assign(document.createElement('span'), { className: 'suit', textContent: suit }));
  return el;
}

/** One "A♠" as it appears in a frame strip: rank and suit side by side. */
function stripPip(slot) {
  const { rank, suit, color } = pipParts(slot);
  const el = document.createElement('span');
  el.className = `fpip ${color}`;
  el.textContent = `${rank}${suit}`;
  return el;
}

function stripEl(position, slot) {
  const strip = document.createElement('div');
  strip.className = `fstrip fstrip-${position}`;
  strip.append(stripPip(slot), stripPip(slot));
  return strip;
}

function cardImage(slot, { face, lazy }) {
  const src = face === 'back' ? slot.card.back?.image_png : slot.card.image_png;
  const img = document.createElement('img');
  img.src = src;
  img.alt = `${slot.card.name} — ${slotName(slot)}`;
  img.crossOrigin = 'anonymous';
  if (lazy) img.loading = 'lazy';
  img.decoding = 'async';
  return img;
}

function emptyFace(slot, face) {
  const { rank, suit, color } = pipParts(slot);
  face.classList.add('is-empty');
  const box = document.createElement('div');
  box.className = `empty-pip ${color}`;
  if (rank) box.append(Object.assign(document.createElement('span'), { className: 'rank', textContent: rank }));
  box.append(Object.assign(document.createElement('span'), { className: 'suit', textContent: suit }));
  face.append(box);
  return face;
}

/**
 * @param {object} slot
 * @param {object} [opts] see defaults() above, plus {lazy}
 * @returns {HTMLElement} a `.card-face` element
 */
export function renderFace(slot, opts = {}) {
  const o = defaults(opts);
  const lazy = opts.lazy ?? true;

  const face = document.createElement('div');
  face.className = 'card-face';
  face.dataset.layout = o.pips ? o.pipLayout : 'plain';
  face.style.setProperty('--pip-scale', String(o.pipSize / 100));
  face.style.setProperty('--pip-opacity', String(o.pipOpacity / 100));
  // mm converted to a share of the card, so the DOM matches the canvas.
  face.style.setProperty('--pip-x', `${(o.pipInsetX / CARD_MM.w) * 100}%`);
  face.style.setProperty('--pip-top', `${(o.pipInsetTop / CARD_MM.h) * 100}%`);
  face.style.setProperty('--pip-bottom', `${(o.pipInsetBottom / CARD_MM.h) * 100}%`);

  if (!slot.card) return emptyFace(slot, face);

  if (o.pips && o.pipLayout === 'frame') {
    const art = document.createElement('div');
    art.className = 'fart';
    art.append(cardImage(slot, { face: o.face, lazy }));
    face.append(stripEl('top', slot), art, stripEl('bottom', slot));
    return face;
  }

  face.append(cardImage(slot, { face: o.face, lazy }));
  if (o.pips) face.append(...pipPlacements(o).map((p) => pipEl(p, slot)));
  return face;
}

/** A bare Magic card with no playing-card identity, for search previews. */
export function renderCardPreview(card) {
  const face = document.createElement('div');
  face.className = 'card-face';
  face.dataset.layout = 'plain';
  const img = document.createElement('img');
  img.src = card.image_png;
  img.alt = card.name;
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  face.append(img);
  return face;
}

/* ── images ──────────────────────────────────────────────────────────────── */

const imgCache = new Map();

/**
 * Loads a Scryfall image with CORS so the canvas stays untainted and
 * `toDataURL` keeps working. cards.scryfall.io sends the right headers.
 */
export function loadImage(url) {
  if (imgCache.has(url)) return imgCache.get(url);
  const p = new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load image: ${url}`));
    img.src = url;
  });
  imgCache.set(url, p);
  return p;
}

/* ── canvas ──────────────────────────────────────────────────────────────── */

const W = CARD_PX.w;
const H = CARD_PX.h;

function serifFont(px) {
  return `700 ${px}px Georgia, "Times New Roman", serif`;
}

const mmX = (mm) => (mm / CARD_MM.w) * W;
const mmY = (mm) => (mm / CARD_MM.h) * H;

function drawPip(ctx, slot, { corner, rotated }, o) {
  const { rank, suit, color } = pipParts(slot);
  const scale = o.pipSize / 100;
  const rankPx = PIP.rankFont * W * scale;
  const suitPx = PIP.suitFont * W * scale;
  const gap = rank ? PIP.gap * W * scale : 0;
  const padX = PIP.padX * W * scale;
  const padY = PIP.padY * W * scale;

  // Measure rather than assume: "10♦" needs noticeably more room than "A♠".
  ctx.font = serifFont(rankPx);
  const rankW = rank ? ctx.measureText(rank).width : 0;
  ctx.font = serifFont(suitPx);
  const suitW = ctx.measureText(suit).width;

  const bw = rankW + gap + suitW + 2 * padX;
  const bh = Math.max(rankPx, suitPx) + 2 * padY;

  const x = IS_LEFT(corner) ? mmX(o.pipInsetX) : W - mmX(o.pipInsetX) - bw;
  const y = IS_TOP(corner) ? mmY(o.pipInsetTop) : H - mmY(o.pipInsetBottom) - bh;

  ctx.save();
  if (rotated) {
    ctx.translate(x + bw / 2, y + bh / 2);
    ctx.rotate(Math.PI);
    ctx.translate(-bw / 2, -bh / 2);
  } else {
    ctx.translate(x, y);
  }

  ctx.beginPath();
  ctx.roundRect(0, 0, bw, bh, PIP.radius * W * scale);
  ctx.fillStyle = `rgba(255,255,255,${o.pipOpacity / 100})`;
  ctx.fill();
  ctx.lineWidth = PIP.stroke * W;
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.stroke();

  ctx.fillStyle = PIP_COLOR[color];
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  let cursor = padX;
  if (rank) {
    ctx.font = serifFont(rankPx);
    ctx.fillText(rank, cursor, bh / 2);
    cursor += rankW + gap;
  }
  ctx.font = serifFont(suitPx);
  ctx.fillText(suit, cursor, bh / 2);
  ctx.restore();
}

/** Cover-fit: fills the card, cropping whatever overflows. */
function drawCover(ctx, img) {
  const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
}

/** Contain-fit inside a box: shows the whole card, letterboxed. */
function drawContain(ctx, img, box) {
  const scale = Math.min(box.w / img.naturalWidth, box.h / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  ctx.drawImage(img, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h);
}

function drawStrip(ctx, slot, position, o) {
  const { rank, suit, color } = pipParts(slot);
  const scale = o.pipSize / 100;
  const stripH = FRAME.strip * H * scale;
  const font = stripH * FRAME.font;
  const pad = FRAME.pad * W;
  const text = `${rank}${suit}`;

  ctx.save();
  if (position === 'bottom') {
    // Rotate the whole strip so it reads the right way up from the other end.
    ctx.translate(W, H);
    ctx.rotate(Math.PI);
  }
  ctx.fillStyle = PIP_COLOR[color];
  ctx.font = serifFont(font);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, pad, stripH / 2);
  ctx.textAlign = 'right';
  ctx.fillText(text, W - pad, stripH / 2);
  ctx.restore();
}

/**
 * Renders a print-resolution face.
 *
 * @param {object} slot
 * @param {object} [opts] see defaults() above
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function renderFaceToCanvas(slot, opts = {}) {
  const o = defaults(opts);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Scryfall's png has rounded, *transparent* corners. Without a white base
  // those corners come out black once the canvas is flattened to JPEG — and in
  // frame layout the white is the card stock the art sits on.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  const url = o.face === 'back' ? slot.card?.back?.image_png : slot.card?.image_png;
  const img = url ? await loadImage(url) : null;

  if (o.pips && o.pipLayout === 'frame') {
    const stripH = FRAME.strip * H * (o.pipSize / 100);
    const side = FRAME.side * W;
    if (img) {
      drawContain(ctx, img, { x: side, y: stripH, w: W - 2 * side, h: H - 2 * stripH });
    }
    drawStrip(ctx, slot, 'top', o);
    drawStrip(ctx, slot, 'bottom', o);
    return canvas;
  }

  if (img) drawCover(ctx, img);
  if (o.pips) {
    for (const placement of pipPlacements(o)) drawPip(ctx, slot, placement, o);
  }
  return canvas;
}
