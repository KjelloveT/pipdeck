/**
 * Renders one slot as a card face — Magic art with the playing-card pips laid
 * over it — to either the DOM (for the UI) or a canvas (for the PDF).
 *
 * Both paths use the same geometry, expressed as fractions of the card's
 * width. The DOM path gets there via `cqw` units in css/card.css; keep the two
 * in sync when changing PIP below.
 */

import { suitOf, slotName, isExtra, JOKER } from './deck.js';

/** Scryfall's `png` image: 744 x 1040 px, which is exactly 300 dpi at 63 x 88 mm. */
export const CARD_PX = { w: 744, h: 1040 };
export const CARD_MM = { w: 63, h: 88 };

/** Fractions of card width. Mirrored in css/card.css. */
export const PIP = {
  // Narrow enough that the badge only clips the first character or so of the
  // card name — the top-left corner is the least destructive place to put it,
  // since the mana cost (top right) and the rules text both stay clear.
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

const PIP_COLOR = { red: '#c8102e', black: '#101216' };

/* ── DOM ─────────────────────────────────────────────────────────────────── */

function pipEl(position, slot) {
  const suit = suitOf(slot);
  const el = document.createElement('div');
  el.className = `pip ${position} ${suit.color}`;
  if (isExtra(slot)) {
    el.innerHTML = `<span class="suit">${JOKER.glyph}</span>`;
  } else {
    el.innerHTML = `<span class="rank">${slot.rank}</span><span class="suit">${suit.glyph}</span>`;
  }
  return el;
}

/**
 * @param {object} slot
 * @param {{pips?: boolean, pipSize?: number, pipOpacity?: number, lazy?: boolean}} [opts]
 * @returns {HTMLElement} a `.card-face` element
 */
export function renderFace(slot, opts = {}) {
  const { pips = true, pipSize = 100, pipOpacity = 92, lazy = true } = opts;
  const face = document.createElement('div');
  face.className = 'card-face';
  face.dataset.pips = pips ? 'on' : 'off';
  face.style.setProperty('--pip-scale', String(pipSize / 100));
  face.style.setProperty('--pip-opacity', String(pipOpacity / 100));

  if (!slot.card) {
    const suit = suitOf(slot);
    face.classList.add('is-empty');
    face.innerHTML = isExtra(slot)
      ? `<div class="empty-pip ${suit.color}"><span class="suit">${JOKER.glyph}</span></div>`
      : `<div class="empty-pip ${suit.color}"><span class="rank">${slot.rank}</span><span class="suit">${suit.glyph}</span></div>`;
    return face;
  }

  const img = document.createElement('img');
  img.src = slot.card.image_png;
  img.alt = `${slot.card.name} — ${slotName(slot)}`;
  img.crossOrigin = 'anonymous';
  if (lazy) img.loading = 'lazy';
  img.decoding = 'async';
  face.append(img, pipEl('pip-tl', slot), pipEl('pip-br', slot));
  return face;
}

/** A bare Magic card with no playing-card identity, for search previews. */
export function renderCardPreview(card) {
  const face = document.createElement('div');
  face.className = 'card-face';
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

function drawPip(ctx, slot, corner, opts) {
  const W = CARD_PX.w;
  const suit = suitOf(slot);
  const bw = PIP.w * W * (opts.pipSize / 100);
  const bh = PIP.h * W * (opts.pipSize / 100);
  const x = corner === 'tl' ? PIP.insetX * W : CARD_PX.w - PIP.insetX * W - bw;
  const y = corner === 'tl' ? PIP.insetY * W : CARD_PX.h - PIP.insetY * W - bh;

  ctx.save();
  // Bottom-right is rotated 180°, so the card reads from either end.
  if (corner === 'br') {
    ctx.translate(x + bw / 2, y + bh / 2);
    ctx.rotate(Math.PI);
    ctx.translate(-bw / 2, -bh / 2);
  } else {
    ctx.translate(x, y);
  }

  ctx.beginPath();
  ctx.roundRect(0, 0, bw, bh, PIP.radius * W);
  ctx.fillStyle = `rgba(255,255,255,${opts.pipOpacity / 100})`;
  ctx.fill();
  ctx.lineWidth = PIP.stroke * W;
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.stroke();

  ctx.fillStyle = PIP_COLOR[suit.color];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const scale = opts.pipSize / 100;

  if (isExtra(slot)) {
    ctx.font = `700 ${PIP.suitFont * W * scale * 1.25}px Georgia, "Times New Roman", serif`;
    ctx.fillText(JOKER.glyph, bw / 2, bh / 2);
  } else {
    ctx.font = `700 ${PIP.rankFont * W * scale}px Georgia, "Times New Roman", serif`;
    ctx.fillText(slot.rank, bw / 2, bh / 2 + PIP.rankOffset * bh);
    ctx.font = `700 ${PIP.suitFont * W * scale}px Georgia, "Times New Roman", serif`;
    ctx.fillText(suit.glyph, bw / 2, bh / 2 + PIP.suitOffset * bh);
  }
  ctx.restore();
}

/** Cover-fit, so an image with a slightly different aspect still fills the card. */
function drawCover(ctx, img) {
  const scale = Math.max(CARD_PX.w / img.naturalWidth, CARD_PX.h / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  ctx.drawImage(img, (CARD_PX.w - w) / 2, (CARD_PX.h - h) / 2, w, h);
}

/**
 * Renders a print-resolution face.
 *
 * @param {object} slot
 * @param {{pips?: boolean, pipSize?: number, pipOpacity?: number, face?: 'front'|'back'}} [opts]
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function renderFaceToCanvas(slot, opts = {}) {
  const o = { pips: true, pipSize: 100, pipOpacity: 92, face: 'front', ...opts };
  const canvas = document.createElement('canvas');
  canvas.width = CARD_PX.w;
  canvas.height = CARD_PX.h;
  const ctx = canvas.getContext('2d');

  // Scryfall's png has rounded, *transparent* corners. Without a white base
  // those corners come out black once the canvas is flattened to JPEG.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CARD_PX.w, CARD_PX.h);

  const url = o.face === 'back' ? slot.card?.back?.image_png : slot.card?.image_png;
  if (url) drawCover(ctx, await loadImage(url));

  if (o.pips) {
    drawPip(ctx, slot, 'tl', o);
    drawPip(ctx, slot, 'br', o);
  }
  return canvas;
}
