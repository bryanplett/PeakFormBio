// coa-redact.js — blurs client details and lab verification info on COAs.
//
// What gets blurred automatically:
//   • the value next to labels like Client, Customer, Sponsor, Submitted by,
//     Manufacturer, Supplier, Company, Contact, Address (and its following
//     lines), Email, Phone, Website
//   • lab verification details: Task #, Verification key/code, Report number,
//     Order number, Unique key, and any URL, web address, email or phone number
//   • every QR code on the page (on COAs these link to the lab's verify page)
//
// How: each page is turned into an image (PDF pages are rendered, scans and
// photos are read with OCR), the areas are found, and each area is replaced by
// a smooth smear of its own average colours. The result is a new file with no
// text layer and no metadata, so nothing under the blur can be copied out or
// recovered. The original upload is kept separately and only admins can see it.
//
// Exports:
//   redactCoa(buffer, mime, { boxes })  → { data, mime, ext, boxes, autoCount, pages }
//        boxes omitted → find areas automatically; given → use exactly those
//   renderPages(buffer, mime, maxWidth) → [{ width, height, png }]  (for the admin editor)
// Boxes are { page, x, y, w, h, kind } with x/y/w/h as fractions of the page.

import sharp from 'sharp';
import jsQR from 'jsqr';
import { PDFDocument } from 'pdf-lib';
import { createRequire } from 'module';
import path from 'path';

const require = createRequire(import.meta.url);
const MAX_PAGES = 15;
const PDF_SCALE = 2.5;          // ≈180 dpi: sharp enough to read, small enough to store
const MAX_IMAGE_SIDE = 3200;

let mupdfP = null;
const getMupdf = () => (mupdfP ||= import('mupdf'));

// One OCR worker for the whole server, created on first use.
let workerP = null;
const getWorker = () => (workerP ||= (async () => {
  const { createWorker } = await import('tesseract.js');
  const langPath = path.join(path.dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int');
  return createWorker('eng', 1, { langPath, gzip: true, cacheMethod: 'none' });
})());

// Jobs run one at a time so a batch of uploads can't exhaust memory.
let chain = Promise.resolve();
const serial = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };

const isPdf = (mime) => /pdf/i.test(mime || '');

// ── Pages → images + words ────────────────────────────────────────────────
async function loadPages(buffer, mime) {
  if (isPdf(mime)) {
    const mupdf = await getMupdf();
    const doc = mupdf.Document.openDocument(buffer, 'application/pdf');
    if (doc.needsPassword && doc.needsPassword()) throw new Error('This PDF is password-protected.');
    const n = Math.min(doc.countPages(), MAX_PAGES);
    const pages = [];
    for (let i = 0; i < n; i++) {
      const page = doc.loadPage(i);
      const [x0, y0, x1, y1] = page.getBounds();
      const pix = page.toPixmap(mupdf.Matrix.scale(PDF_SCALE, PDF_SCALE), mupdf.ColorSpace.DeviceRGB, false, true);
      const png = Buffer.from(pix.asPNG());
      const words = [];
      let cur = null;
      const flush = () => { if (cur && cur.text.trim()) words.push(cur); cur = null; };
      page.toStructuredText('preserve-whitespace').walk({
        beginLine() { flush(); },
        endLine() { flush(); },
        onChar(c, _o, _f, _s, q) {
          if (/\s/.test(c)) { flush(); return; }
          const xs = [q[0], q[2], q[4], q[6]].map(v => (v - x0) * PDF_SCALE);
          const ys = [q[1], q[3], q[5], q[7]].map(v => (v - y0) * PDF_SCALE);
          const b = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
          if (!cur) cur = { text: '', ...b };
          cur.text += c;
          cur.x0 = Math.min(cur.x0, b.x0); cur.y0 = Math.min(cur.y0, b.y0);
          cur.x1 = Math.max(cur.x1, b.x1); cur.y1 = Math.max(cur.y1, b.y1);
        },
      });
      flush();
      const width = Math.round((x1 - x0) * PDF_SCALE), height = Math.round((y1 - y0) * PDF_SCALE);
      pages.push({ png, width, height, words, ptWidth: x1 - x0, ptHeight: y1 - y0 });
    }
    return pages;
  }
  // Image upload: normalise orientation and size, keep as PNG.
  const img = sharp(buffer, { failOn: 'none' }).rotate().flatten({ background: '#ffffff' })
    .resize({ width: MAX_IMAGE_SIDE, height: MAX_IMAGE_SIDE, fit: 'inside', withoutEnlargement: true });
  const { data, info } = await img.png().toBuffer({ resolveWithObject: true });
  return [{ png: data, width: info.width, height: info.height, words: [] }];
}

async function ocrWords(png) {
  const worker = await getWorker();
  const { data } = await worker.recognize(png, {}, { blocks: true });
  const words = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) for (const w of l.words || []) {
    if (w.text && w.text.trim() && w.confidence > 20) words.push({ text: w.text.trim(), x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 });
  }
  return words;
}

// ── Find what to blur ─────────────────────────────────────────────────────
const LABEL = new RegExp('^(' + [
  'client', 'clients', 'customer', 'customers', 'sponsor', 'submitted\\s*by', 'submitter', 'submitting\\s*(party|company)',
  'requested\\s*by', 'requester', 'requestor', 'ordered\\s*by', 'prepared\\s*for', 'issued\\s*to', 'report\\s*to',
  'company', 'company\\s*name', 'organi[sz]ation', 'manufacturer', 'manufactured\\s*by', 'mfr', 'mfg', 'producer', 'produced\\s*by',
  'supplier', 'supplied\\s*by', 'vendor', 'source', 'distributor', 'brand', 'contact', 'contact\\s*person', 'contact\\s*name',
  'address', 'addr', 'e-?mail', 'phone', 'tel', 'telephone', 'mobile', 'fax', 'website', 'web\\s*site', 'web', 'url',
  'attn', 'attention', 'bill\\s*to', 'ship\\s*to', 'sold\\s*to', 'customer\\s*(id|no|number|#)', 'client\\s*(id|no|number|#)', 'account(\\s*(no|number|#))?',
  'task', 'task\\s*(#|no|number|id)', 'order\\s*(#|no|number|id)', 'job\\s*(#|no|number|id)', 'work\\s*order',
  'verification', 'verification\\s*(key|code|id|no|number|#|link|url)', 'verify(\\s*(key|code|at|online|here))?', 'validation\\s*(key|code)',
  'unique\\s*(key|code|id)', 'access\\s*(key|code)', 'security\\s*code', 'key', 'secret',
  'report\\s*(#|no|number|id)', 'certificate\\s*(#|no|number|id)', 'coa\\s*(#|no|number|id)', 'ref(erence)?\\s*(#|no|number)?',
].sort((a, b) => b.length - a.length).join('|') + ')(?![a-z])\\s*[:#.]?', 'i');   // longest first: "verification key" before "verification"

const URL_RE = /\b((https?:\/\/|www\.)\S+|[a-z0-9][a-z0-9-]{1,62}(\.[a-z0-9-]{2,63})*\.(com|net|org|io|co|cn|us|uk|de|eu|info|biz|lab|labs|bio|science|tech|app|ai|xyz|online|site|shop|store|me|hk|tw|in|ca|au|nl|fr|es|it|ch|se|pl|ru|jp|kr|example)(\/\S*)?)\b/i;
const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE_RE = /(\+?\d{1,3}[\s.-]?)?(\(?\d{2,4}\)?[\s.-]){1,4}\d{3,5}/g;

const area = (ws) => ({ x0: Math.min(...ws.map(w => w.x0)), y0: Math.min(...ws.map(w => w.y0)), x1: Math.max(...ws.map(w => w.x1)), y1: Math.max(...ws.map(w => w.y1)) });

function groupRows(words) {
  const sorted = [...words].sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1));
  const rows = [];
  for (const w of sorted) {
    const h = w.y1 - w.y0;
    const row = rows.find(r => {
      const ov = Math.min(r.y1, w.y1) - Math.max(r.y0, w.y0);
      return ov > 0.5 * Math.min(h, r.y1 - r.y0);
    });
    if (row) { row.words.push(w); row.y0 = Math.min(row.y0, w.y0); row.y1 = Math.max(row.y1, w.y1); }
    else rows.push({ words: [w], y0: w.y0, y1: w.y1 });
  }
  rows.forEach(r => r.words.sort((a, b) => a.x0 - b.x0));
  rows.sort((a, b) => a.y0 - b.y0);
  return rows;
}

// Split a row into cells wherever there is a wide horizontal gap (table columns).
function cells(row) {
  const h = row.y1 - row.y0;
  const out = [];
  let cur = [row.words[0]];
  for (let i = 1; i < row.words.length; i++) {
    const gap = row.words[i].x0 - row.words[i - 1].x1;
    if (gap > Math.max(1.6 * h, 18)) { out.push(cur); cur = []; }
    cur.push(row.words[i]);
  }
  out.push(cur);
  return out;
}

// Words in `ws` that a regex matches when the words are read as one string.
function regexWords(ws, re) {
  const hits = new Set();
  let s = '', idx = [];
  ws.forEach((w, i) => { const start = s.length; s += (i ? ' ' : '') + w.text; idx.push([start + (i ? 1 : 0), s.length, w]); });
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  let m;
  while ((m = g.exec(s))) {
    if (!m[0]) { g.lastIndex++; continue; }
    const a = m.index, b = m.index + m[0].length;
    if (re === PHONE_RE) {
      const digits = m[0].replace(/\D/g, '');
      if (digits.length < 9 || /^\d{4}[-./]\d{1,2}[-./]\d{1,2}$/.test(m[0].trim())) continue;
    }
    idx.forEach(([x, y, w]) => { if (x < b && y > a) hits.add(w); });
  }
  return [...hits];
}

function findTextAreas(words, width) {
  const found = [];
  const rows = groupRows(words);
  let carry = null;                 // { x, until, left } — continuation lines of an address etc.
  rows.forEach((row) => {
    const rowH = row.y1 - row.y0;
    const cs = cells(row);
    let hit = false;
    for (let ci = 0; ci < cs.length; ci++) {
      const text = cs[ci].map(w => w.text).join(' ');
      const m = text.match(LABEL);
      if (!m) continue;
      // Label words = the words the label match covers.
      let n = 0, len = 0;
      while (n < cs[ci].length && len < m[0].trim().length) { len += (n ? 1 : 0) + cs[ci][n].text.length; n++; }
      const sameCell = cs[ci].slice(n);
      let value = sameCell.length ? sameCell : (cs[ci + 1] || []);
      // A label standing alone at the end of a row: the value is on the next row.
      if (!value.length) { carry = { x: cs[ci][0].x0 - 4, until: row.y1 + 2.2 * rowH, left: 2, any: true }; hit = true; continue; }
      found.push({ ...area(value), kind: 'client' });
      carry = { x: value[0].x0 - Math.max(6, rowH * 0.6), labelX: cs[ci][0].x0, until: row.y1 + 1.8 * rowH, left: 3 };
      hit = true;
      ci++;                          // the next cell was the value
    }
    if (!hit && carry && row.y0 <= carry.until && carry.left > 0) {
      // Continuation: text starting under the value column, nothing in the label column.
      const ws = carry.any ? row.words : row.words.filter(w => w.x0 >= carry.x);
      const inLabelCol = carry.labelX != null && row.words.some(w => w.x0 < carry.x && w.x1 > carry.labelX - 4);
      if (ws.length && !inLabelCol && !LABEL.test(row.words.map(w => w.text).join(' '))) {
        found.push({ ...area(ws), kind: 'client' });
        carry = { ...carry, until: row.y1 + 1.8 * rowH, left: carry.left - 1, any: false, x: carry.any ? ws[0].x0 - 6 : carry.x };
        return;
      }
      carry = null;
    } else if (!hit) carry = null;
    // Anywhere on the page: web addresses, emails, phone numbers.
    [URL_RE, EMAIL_RE, PHONE_RE].forEach(re => regexWords(row.words, re).forEach(w => found.push({ ...w, kind: 'link' })));
  });
  return found;
}

// Every QR code on the page (jsQR finds one at a time; hide each and look again).
async function findQrCodes(png) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = new Uint8ClampedArray(data.buffer, data.byteOffset, data.length);
  const found = [];
  for (let i = 0; i < 8; i++) {
    const r = jsQR(px, info.width, info.height, { inversionAttempts: 'attemptBoth' });
    if (!r) break;
    const L = r.location;
    const xs = [L.topLeftCorner.x, L.topRightCorner.x, L.bottomLeftCorner.x, L.bottomRightCorner.x];
    const ys = [L.topLeftCorner.y, L.topRightCorner.y, L.bottomLeftCorner.y, L.bottomRightCorner.y];
    const b = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    const pad = 0.12 * (b.x1 - b.x0);
    const box = { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad, kind: 'qr' };
    found.push(box);
    for (let y = Math.max(0, box.y0 | 0); y < Math.min(info.height, box.y1); y++)
      for (let x = Math.max(0, box.x0 | 0); x < Math.min(info.width, box.x1); x++) { const k = (y * info.width + x) * 4; px[k] = px[k + 1] = px[k + 2] = 255; }
  }
  return found;
}

// ── Apply the blur ────────────────────────────────────────────────────────
async function applyBoxes(png, width, height, boxes) {
  const layers = [];
  for (const b of boxes) {
    const boxH = b.h * height;
    const padX = Math.max(3, Math.round(0.004 * width)), padY = b.kind === 'qr' ? padX : Math.max(2, Math.round(0.12 * boxH));
    const left = Math.max(0, Math.floor(b.x * width) - padX), top = Math.max(0, Math.floor(b.y * height) - padY);
    const w = Math.min(width - left, Math.ceil(b.w * width) + 2 * padX), h = Math.min(height - top, Math.ceil(boxH) + 2 * padY);
    if (w < 2 || h < 2) continue;
    // Shrink the area to a handful of pixels (each one wider than a line of
    // text, so no letter survives), then stretch and soften it back.
    const cell = Math.max(h, 28);
    const sw = Math.max(2, Math.round(w / cell)), shh = Math.max(2, Math.round(h / cell));
    const tiny = await sharp(png).extract({ left, top, width: w, height: h }).resize(sw, shh, { fit: 'fill', kernel: 'cubic' }).png().toBuffer();
    const smear = await sharp(tiny).resize(w, h, { fit: 'fill', kernel: 'cubic' }).blur(Math.max(2, Math.min(w, h) / 6)).png().toBuffer();
    layers.push({ input: smear, left, top });
  }
  return layers.length ? sharp(png).composite(layers).png().toBuffer() : png;
}

const toFrac = (b, W, H, page) => ({
  page, kind: b.kind, auto: true,
  x: Math.max(0, b.x0 / W), y: Math.max(0, b.y0 / H),
  w: Math.min(1, (b.x1 - b.x0) / W), h: Math.min(1, (b.y1 - b.y0) / H),
});

export function redactCoa(buffer, mime, opts = {}) {
  return serial(async () => {
    const pages = await loadPages(buffer, mime);
    let boxes = Array.isArray(opts.boxes) ? opts.boxes : null;
    if (!boxes) {
      boxes = [];
      for (let i = 0; i < pages.length; i++) {
        const p = pages[i];
        // Always OCR too: many COAs are scans, or put the client table in an image.
        // OCR words that sit on top of real PDF text are dropped as duplicates.
        const ocr = await ocrWords(p.png);
        const overlaps = (a, b) => {
          const ix = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), iy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
          return ix > 0 && iy > 0 && ix * iy > 0.4 * (a.x1 - a.x0) * (a.y1 - a.y0);
        };
        const words = p.words.concat(ocr.filter(o => !p.words.some(w => overlaps(o, w))));
        const textAreas = findTextAreas(words, p.width);
        const qr = await findQrCodes(p.png);
        [...textAreas, ...qr].forEach(b => boxes.push(toFrac(b, p.width, p.height, i)));
      }
    }
    const outPages = [];
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      const mine = boxes.filter(b => b.page === i);
      outPages.push(await applyBoxes(p.png, p.width, p.height, mine));
    }
    let data, outMime, ext;
    if (isPdf(mime)) {
      const pdf = await PDFDocument.create();
      pdf.setTitle('Certificate of Analysis'); pdf.setProducer('PeakForm Bio'); pdf.setCreator('PeakForm Bio');
      for (let i = 0; i < pages.length; i++) {
        const jpg = await sharp(outPages[i]).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
        const img = await pdf.embedJpg(jpg);
        const page = pdf.addPage([pages[i].ptWidth, pages[i].ptHeight]);
        page.drawImage(img, { x: 0, y: 0, width: pages[i].ptWidth, height: pages[i].ptHeight });
      }
      data = Buffer.from(await pdf.save()); outMime = 'application/pdf'; ext = 'pdf';
    } else {
      data = await sharp(outPages[0]).png({ compressionLevel: 9 }).toBuffer(); outMime = 'image/png'; ext = 'png';
    }
    return { data, mime: outMime, ext, boxes, autoCount: boxes.filter(b => b.auto).length, pages: pages.length };
  });
}

// Original pages as PNG images for the admin blur editor.
export function renderPages(buffer, mime, maxWidth = 1100) {
  return serial(async () => {
    const pages = await loadPages(buffer, mime);
    const out = [];
    for (const p of pages) {
      const png = await sharp(p.png).resize({ width: Math.min(maxWidth, p.width) }).png().toBuffer();
      out.push({ width: p.width, height: p.height, png: png.toString('base64') });
    }
    return out;
  });
}
