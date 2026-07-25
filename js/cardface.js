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

/** Overlay badges. Fractions of card *width*. Mirrored in css/card.css. */
export const PIP = {
  w: 0.105,
  h: 0.160,
  insetX: 0.026,
  insetY: 0.020,
  radius: 0.020,
  rankFont: 0.078,
  suitFont: 0.072,
  rankOffset: -0.24,   // fraction of badge height, from badge centre
  suitOffset: 0.25,
  stroke: 0.0035,
};

/** Frame layout. `strip` is a fraction of card *height*, the rest of width. */
export const FRAME = {
  strip: 0.085,
  side: 0.022,
  pad: 0.045,
  font: 0.62,          // fraction of strip height
};

const PIP_COLOR = { red: '#c8102e', black: '#101216' };

const OPPOSITE = { tl: 'br', tr: 'bl', br: 'tl', bl: 'tr' };
const IS_TOP = (corner) => corner === 'tl' || corner === 'tr';
const IS_LEFT = (corner) => corner === 'tl' || corner === 'bl';

/**
 * Which corners get a badge, and which of them is upside down.
 *
 * With two badges the lower one is rotated, so the card reads correctly from
 * either end when it is fanned in a hand — the same reason real playing cards
 * print their index twice.
 */
export function pipPlacements({ pipCount = 2, pipCorner = 'tr' } = {}) {
  const primary = OPPOSITE[pipCorner] ? pipCorner : 'tr';
  if (Number(pipCount) === 1) return [{ corner: primary, rotated: false }];
  const secondary = OPPOSITE[primary];
  return [
    { corner: primary, rotated: !IS_TOP(primary) },
    { corner: secondary, rotated: !IS_TOP(secondary) },
  ];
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
  pipCount: 2,
  pipCorner: 'tr',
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

function drawPip(ctx, slot, { corner, rotated }, o) {
  const { rank, suit, color } = pipParts(slot);
  const scale = o.pipSize / 100;
  const bw = PIP.w * W * scale;
  const bh = PIP.h * W * scale;
  const x = IS_LEFT(corner) ? PIP.insetX * W : W - PIP.insetX * W - bw;
  const y = IS_TOP(corner) ? PIP.insetY * W : H - PIP.insetY * W - bh;

  ctx.save();
  if (rotated) {
    ctx.translate(x + bw / 2, y + bh / 2);
    ctx.rotate(Math.PI);
    ctx.translate(-bw / 2, -bh / 2);
  } else {
    ctx.translate(x, y);
  }

  ctx.beginPath();
  ctx.roundRect(0, 0, bw, bh, PIP.radius * W);
  ctx.fillStyle = `rgba(255,255,255,${o.pipOpacity / 100})`;
  ctx.fill();
  ctx.lineWidth = PIP.stroke * W;
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.stroke();

  ctx.fillStyle = PIP_COLOR[color];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (rank) {
    ctx.font = serifFont(PIP.rankFont * W * scale);
    ctx.fillText(rank, bw / 2, bh / 2 + PIP.rankOffset * bh);
    ctx.font = serifFont(PIP.suitFont * W * scale);
    ctx.fillText(suit, bw / 2, bh / 2 + PIP.suitOffset * bh);
  } else {
    ctx.font = serifFont(PIP.suitFont * W * scale * 1.25);
    ctx.fillText(suit, bw / 2, bh / 2);
  }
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
