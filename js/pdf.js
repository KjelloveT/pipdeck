/**
 * A minimal PDF writer, and the page layout on top of it.
 *
 * Writing the PDF by hand rather than pulling in a library is worth it here:
 * the document is nothing but images on a grid plus a few hairlines, JPEG data
 * embeds directly with /DCTDecode, and the browser's own CompressionStream
 * gives us /FlateDecode for the lossless path. That keeps the repo free of a
 * vendored blob and gives exact control over the millimetres, which is the one
 * thing that actually has to be right.
 *
 * PDF user space is 1/72 inch, y axis pointing up from the bottom-left.
 */

import { renderFaceToCanvas, CARD_MM } from './cardface.js';

const MM = 72 / 25.4;                     // millimetres → points
const mm = (v) => v * MM;

export const PAPER = {
  a4:     { name: 'A4',        w: 210,   h: 297   },
  letter: { name: 'US Letter', w: 215.9, h: 279.4 },
};

const COLS = 3;
const ROWS = 3;
export const PER_PAGE = COLS * ROWS;

const MARK_LEN = 4;      // mm of crop mark sticking out into the margin
const MARK_GAP = 1.5;    // mm of clear space between card edge and mark

/* ── byte plumbing ───────────────────────────────────────────────────────── */

/** Latin-1 encode: every character in the PDF skeleton is ASCII. */
function bytes(str) {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i += 1) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

function concat(chunks) {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

/** Numbers in content streams: short, and never in exponent notation. */
const f = (n) => (Math.round(n * 1000) / 1000).toString();

class PdfDoc {
  constructor() {
    /** @type {(Uint8Array|null)[]} index i holds object number i+1 */
    this.objects = [];
  }

  /** Claims an object number so objects can reference each other freely. */
  reserve() {
    this.objects.push(null);
    return this.objects.length;
  }

  set(id, body) {
    this.objects[id - 1] = body instanceof Uint8Array ? body : bytes(body);
  }

  add(body) {
    const id = this.reserve();
    this.set(id, body);
    return id;
  }

  /** A dictionary followed by raw stream bytes. */
  addStream(dict, data) {
    return this.add(concat([
      bytes(`<< ${dict} /Length ${data.length} >>\nstream\n`),
      data,
      bytes('\nendstream'),
    ]));
  }

  build(rootId) {
    const chunks = [bytes('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n')];
    let offset = chunks[0].length;
    const offsets = [];

    this.objects.forEach((body, i) => {
      if (!body) throw new Error(`PDF object ${i + 1} was reserved but never written`);
      offsets.push(offset);
      const head = bytes(`${i + 1} 0 obj\n`);
      const tail = bytes('\nendobj\n');
      chunks.push(head, body, tail);
      offset += head.length + body.length + tail.length;
    });

    const count = this.objects.length + 1;
    let xref = `xref\n0 ${count}\n0000000000 65535 f \n`;
    for (const o of offsets) xref += `${String(o).padStart(10, '0')} 00000 n \n`;
    xref += `trailer\n<< /Size ${count} /Root ${rootId} 0 R >>\nstartxref\n${offset}\n%%EOF\n`;

    chunks.push(bytes(xref));
    return new Blob([concat(chunks)], { type: 'application/pdf' });
  }
}

/* ── image encoding ──────────────────────────────────────────────────────── */

async function jpegBytes(canvas, quality = 0.92) {
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality));
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Raw RGB samples, zlib-deflated. CompressionStream('deflate') emits exactly
 * the zlib wrapper that /FlateDecode expects.
 */
async function flateRgbBytes(canvas) {
  const { data, width, height } = canvas.getContext('2d')
    .getImageData(0, 0, canvas.width, canvas.height);

  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
    rgb[j] = data[i];
    rgb[j + 1] = data[i + 1];
    rgb[j + 2] = data[i + 2];
  }

  const stream = new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/* ── layout ──────────────────────────────────────────────────────────────── */

/**
 * Cards sit flush against each other so neighbours share a cut line; the crop
 * marks live out in the margins where they will not be cut through.
 */
function grid(paper) {
  const gridW = COLS * CARD_MM.w;
  const gridH = ROWS * CARD_MM.h;
  if (gridW > paper.w || gridH > paper.h) {
    throw new Error(`${paper.name} is too small for a ${COLS}×${ROWS} grid of cards.`);
  }
  return {
    left: (paper.w - gridW) / 2,
    bottom: (paper.h - gridH) / 2,
    gridW,
    gridH,
  };
}

function cropMarkOps(paper) {
  const g = grid(paper);
  let ops = `q\n0.4 w\n0.5 G\n`;

  for (let c = 0; c <= COLS; c += 1) {
    const x = mm(g.left + c * CARD_MM.w);
    const below = mm(g.bottom - MARK_GAP);
    const above = mm(g.bottom + g.gridH + MARK_GAP);
    ops += `${f(x)} ${f(below)} m ${f(x)} ${f(below - mm(MARK_LEN))} l S\n`;
    ops += `${f(x)} ${f(above)} m ${f(x)} ${f(above + mm(MARK_LEN))} l S\n`;
  }
  for (let r = 0; r <= ROWS; r += 1) {
    const y = mm(g.bottom + r * CARD_MM.h);
    const leftOf = mm(g.left - MARK_GAP);
    const rightOf = mm(g.left + g.gridW + MARK_GAP);
    ops += `${f(leftOf)} ${f(y)} m ${f(leftOf - mm(MARK_LEN))} ${f(y)} l S\n`;
    ops += `${f(rightOf)} ${f(y)} m ${f(rightOf + mm(MARK_LEN))} ${f(y)} l S\n`;
  }
  return `${ops}Q\n`;
}

/** Where the nth card on a page goes, filling left to right, top row first. */
function cellRect(paper, index) {
  const g = grid(paper);
  const col = index % COLS;
  const row = Math.floor(index / COLS);
  return {
    x: mm(g.left + col * CARD_MM.w),
    // Row 0 is the top row, but PDF y counts up from the bottom.
    y: mm(g.bottom + (ROWS - 1 - row) * CARD_MM.h),
    w: mm(CARD_MM.w),
    h: mm(CARD_MM.h),
  };
}

/* ── the export itself ───────────────────────────────────────────────────── */

/**
 * @param {object[]} slots         slots that have a card, in print order
 * @param {object} opts            state.export plus {paper, quality, ...}
 * @param {(done:number,total:number,label:string)=>void} [onProgress]
 * @returns {Promise<Blob>}
 */
export async function generatePdf(slots, opts, onProgress) {
  const paper = PAPER[opts.paper] ?? PAPER.a4;

  // One entry per physical card. A double-faced card needs its back printed
  // too, as a separate card you sleeve behind the front.
  const faces = [];
  for (const slot of slots) {
    faces.push({ slot, face: 'front' });
    if (opts.backs && slot.card?.back?.image_png) faces.push({ slot, face: 'back' });
  }
  if (!faces.length) throw new Error('There are no cards to export yet.');

  const doc = new PdfDoc();
  const catalogId = doc.reserve();
  const pagesId = doc.reserve();
  const pageIds = [];

  const marks = opts.cropMarks ? cropMarkOps(paper) : '';
  const pageCount = Math.ceil(faces.length / PER_PAGE);

  for (let p = 0; p < pageCount; p += 1) {
    const onPage = faces.slice(p * PER_PAGE, (p + 1) * PER_PAGE);
    const resources = [];
    let content = '';

    for (const [i, entry] of onPage.entries()) {
      const done = p * PER_PAGE + i;
      onProgress?.(done, faces.length, entry.slot.card.name);

      // Forward every option rather than listing the ones we know about:
      // cherry-picking silently dropped pipLayout, pipCount and pipCorner when
      // those were added, and renderFaceToCanvas filled the gaps with its own
      // defaults, so the PDF ignored the chosen pip placement entirely.
      const canvas = await renderFaceToCanvas(entry.slot, { ...opts, face: entry.face });

      const imgId = opts.quality === 'png'
        ? doc.addStream(
            '/Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /BitsPerComponent 8 '
            + `/Width ${canvas.width} /Height ${canvas.height} /Filter /FlateDecode`,
            await flateRgbBytes(canvas),
          )
        : doc.addStream(
            '/Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /BitsPerComponent 8 '
            + `/Width ${canvas.width} /Height ${canvas.height} /Filter /DCTDecode`,
            await jpegBytes(canvas),
          );

      const name = `Im${i}`;
      resources.push(`/${name} ${imgId} 0 R`);
      const r = cellRect(paper, i);
      content += `q\n${f(r.w)} 0 0 ${f(r.h)} ${f(r.x)} ${f(r.y)} cm\n/${name} Do\nQ\n`;
    }

    const contentId = doc.addStream('', bytes(content + marks));
    const pageId = doc.add(
      `<< /Type /Page /Parent ${pagesId} 0 R `
      + `/MediaBox [0 0 ${f(mm(paper.w))} ${f(mm(paper.h))}] `
      + `/Resources << /XObject << ${resources.join(' ')} >> >> `
      + `/Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  onProgress?.(faces.length, faces.length, '');

  doc.set(pagesId,
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`);
  doc.set(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  return doc.build(catalogId);
}
