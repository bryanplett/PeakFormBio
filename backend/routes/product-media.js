// Product media — Admin → Catalog → Product Media
// Product cards, info cards and certificates of analysis (COAs) uploaded per
// product. Files live in Postgres (bytea) so they survive redeploys; nothing is
// written to the container's disk.
//
//   GET    /api/public/product-media              index of every file (no bytes)
//   GET    /api/public/product-media/:id/:name    the file itself (long cache: ids change on replace)
//   POST   /api/admin/product-media               multipart: file, key, kind, label, mode, replace_id
//   PATCH  /api/admin/product-media/:id           { label?, mode? }
//   DELETE /api/admin/product-media/:id
//
// key  = product base name, lower-cased ("bpc", "cjc-1295 + ipamorelin")
// kind = 'photo' (product card) | 'info' (info card) | 'coa'
// mode = 'add'     shown alongside what the product already has (extra gallery image)
//        'replace' takes the place of the built-in product photo / generated info card
//                  (one per product and kind; choosing it moves the flag off the others)
// Nothing is ever deleted unless the admin removes it, or swaps the file of one
// upload (replace_id), which keeps that upload's label and mode.
//
// COA library + QR codes. Every COA gets a permanent short `code` (e.g. K7QH2M)
// that survives "Replace file", so a printed QR code never goes stale.
//   GET    /api/public/coa                        every COA (no bytes)
//   GET    /api/public/coa/:code                  one COA
//   GET    /api/public/coa/:code/qr.svg|qr.png    QR code that opens /coa/:code (?color=white for dark backgrounds)
// The pages themselves (/coa and /coa/:code) are served by server.js → coa.html.
// Set PUBLIC_SITE_URL (e.g. https://www.peakformbio.com) to fix the domain the
// QR codes point at; otherwise the domain of the request is used.
import { Router } from 'express';
import multer from 'multer';
import crypto from 'crypto';
import QRCode from 'qrcode';
import pool from '../db.js';
import { requireAdmin } from '../middleware/auth.js';

const router = Router();

const KINDS = ['photo', 'info', 'coa'];
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const TYPES = { photo: IMAGE_TYPES, info: IMAGE_TYPES, coa: [...IMAGE_TYPES, 'application/pdf'] };
const MAX_BYTES = 15 * 1024 * 1024;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1 } });

export const normKey = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 120);
// No 0/O/1/I so codes are easy to read off a label.
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 6 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');
const normCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
export const siteBase = (req) => {
  if (process.env.PUBLIC_SITE_URL) return process.env.PUBLIC_SITE_URL.replace(/\/+$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  return `${proto}://${req.get('host')}`;
};

const safeName = (s) => String(s || 'file').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-120) || 'file';

export async function ensureProductMediaTable() {
  await pool.query(`CREATE TABLE IF NOT EXISTS product_media (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    product_key text NOT NULL,
    product     text,
    kind        text NOT NULL,
    label       text,
    filename    text NOT NULL,
    mime        text NOT NULL,
    size        integer NOT NULL,
    data        bytea NOT NULL,
    uploaded_at timestamptz NOT NULL DEFAULT now()
  );`);
  await pool.query("ALTER TABLE product_media ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'add'");
  await pool.query('CREATE INDEX IF NOT EXISTS product_media_key_idx ON product_media (product_key, kind)');
  await pool.query('ALTER TABLE product_media ADD COLUMN IF NOT EXISTS code text');
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS product_media_code_idx ON product_media (code) WHERE code IS NOT NULL');
  // Give every COA uploaded before codes existed its permanent code.
  const { rows } = await pool.query("SELECT id FROM product_media WHERE kind = 'coa' AND code IS NULL");
  for (const r of rows) {
    for (let i = 0; i < 5; i++) {
      try { await pool.query('UPDATE product_media SET code = $1 WHERE id = $2', [newCode(), r.id]); break; }
      catch (e) { if (e.code !== '23505') throw e; }          // retry on the rare duplicate
    }
  }
}

const row = (r) => ({
  id: r.id, key: r.product_key, product: r.product, kind: r.kind, label: r.label || '', mode: r.mode || 'add',
  filename: r.filename, mime: r.mime, size: r.size, uploaded_at: r.uploaded_at,
  url: `/api/public/product-media/${r.id}/${encodeURIComponent(r.filename)}`,
  ...(r.code ? { code: r.code, page: `/coa/${r.code}` } : {}),
});
const COLS = 'id, product_key, product, kind, label, mode, filename, mime, size, uploaded_at, code';

router.get('/public/product-media', async (_req, res) => {
  try {
    const { rows } = await pool.query(`SELECT ${COLS} FROM product_media ORDER BY product_key, kind, uploaded_at`);
    res.set('Cache-Control', 'no-cache');
    res.json({ media: rows.map(row) });
  } catch (e) {
    res.json({ media: [] });                     // never break the store
  }
});

router.get('/public/product-media/:id/:name?', async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).end();
  try {
    const { rows } = await pool.query('SELECT filename, mime, data FROM product_media WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).end();
    res.set('Content-Type', rows[0].mime);
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    res.set('Content-Disposition', `inline; filename="${safeName(rows[0].filename)}"`);
    res.set('X-Content-Type-Options', 'nosniff');
    res.send(rows[0].data);
  } catch (e) {
    res.status(500).end();
  }
});

// ── COA library ────────────────────────────────────────────────────────────
router.get('/public/coa', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT ${COLS} FROM product_media WHERE kind = 'coa' AND code IS NOT NULL ORDER BY product_key, uploaded_at DESC`);
    res.set('Cache-Control', 'no-cache');
    res.json({ coas: rows.map(row) });
  } catch (e) {
    res.json({ coas: [] });
  }
});

router.get('/public/coa/:code', async (req, res) => {
  const code = normCode(req.params.code);
  if (!code) return res.status(404).json({ message: 'Not found.' });
  try {
    const { rows } = await pool.query(`SELECT ${COLS} FROM product_media WHERE kind = 'coa' AND code = $1`, [code]);
    if (!rows[0]) return res.status(404).json({ message: 'Not found.' });
    res.set('Cache-Control', 'no-cache');
    res.json({ coa: row(rows[0]) });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.get('/public/coa/:code/qr.:fmt', async (req, res) => {
  const code = normCode(req.params.code);
  const fmt = req.params.fmt === 'png' ? 'png' : req.params.fmt === 'svg' ? 'svg' : null;
  if (!code || !fmt) return res.status(404).end();
  try {
    const { rows } = await pool.query("SELECT 1 FROM product_media WHERE kind = 'coa' AND code = $1", [code]);
    if (!rows[0]) return res.status(404).end();
    const target = `${siteBase(req)}/coa/${code}`;
    // ?color=white → white code on a transparent background, for dark labels and boxes.
    const white = req.query.color === 'white';
    const opts = { errorCorrectionLevel: 'M', margin: 2,
      color: white ? { dark: '#ffffffff', light: '#00000000' } : { dark: '#000000', light: '#ffffff' } };
    res.set('Cache-Control', 'public, max-age=86400');
    if (req.query.download) res.set('Content-Disposition', `attachment; filename="PeakFormBio-COA-${code}${white ? '-white' : ''}.${fmt}"`);
    if (fmt === 'svg') {
      res.type('image/svg+xml').send(await QRCode.toString(target, { ...opts, type: 'svg' }));
    } else {
      const width = Math.min(2000, Math.max(120, parseInt(req.query.size, 10) || 600));
      res.type('image/png').send(await QRCode.toBuffer(target, { ...opts, width }));
    }
  } catch (e) {
    res.status(500).end();
  }
});

router.post('/admin/product-media', requireAdmin, (req, res) => {
  upload.single('file')(req, res, async (err) => {
    if (err) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (15 MB max).' : err.message;
      return res.status(400).json({ message: msg });
    }
    const f = req.file;
    const kind = String(req.body.kind || '');
    const key = normKey(req.body.key);
    if (!f) return res.status(400).json({ message: 'No file received.' });
    if (!KINDS.includes(kind)) return res.status(400).json({ message: 'Unknown upload type.' });
    if (!key) return res.status(400).json({ message: 'Pick a product first.' });
    if (!TYPES[kind].includes(f.mimetype)) {
      return res.status(400).json({ message: kind === 'coa' ? 'COAs must be a PDF or an image (PNG, JPG, WebP).' : 'Use a PNG, JPG or WebP image.' });
    }
    let mode = req.body.mode === 'replace' && kind !== 'coa' ? 'replace' : 'add';
    let label = String(req.body.label || '').slice(0, 120);
    const replaceId = /^[0-9a-f-]{36}$/i.test(req.body.replace_id || '') ? req.body.replace_id : null;
    let code = null;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (replaceId) {                                  // swap the file of one existing upload
        const old = await client.query('SELECT label, mode, code FROM product_media WHERE id = $1 AND product_key = $2 AND kind = $3', [replaceId, key, kind]);
        if (old.rows[0]) {
          code = old.rows[0].code || null;               // a swapped COA keeps its QR code
          if (!req.body.label) label = old.rows[0].label || '';
          if (!req.body.mode) mode = old.rows[0].mode || 'add';
          await client.query('DELETE FROM product_media WHERE id = $1', [replaceId]);
        }
      }
      if (mode === 'replace') await client.query("UPDATE product_media SET mode = 'add' WHERE product_key = $1 AND kind = $2", [key, kind]);
      if (kind === 'coa' && !code) {
        for (let i = 0; i < 5 && !code; i++) {
          const c = newCode();
          const taken = await client.query('SELECT 1 FROM product_media WHERE code = $1', [c]);
          if (!taken.rows[0]) code = c;
        }
      }
      const { rows } = await client.query(
        `INSERT INTO product_media (product_key, product, kind, label, mode, filename, mime, size, data, code)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING ${COLS}`,
        [key, String(req.body.product || '').slice(0, 120), kind, label, mode,
         safeName(f.originalname), f.mimetype, f.size, f.buffer, kind === 'coa' ? code : null]);
      await client.query('COMMIT');
      res.json({ ok: true, item: row(rows[0]) });
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      res.status(500).json({ message: e.message });
    } finally {
      client.release();
    }
  });
});

router.patch('/admin/product-media/:id', requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT product_key, kind FROM product_media WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ message: 'Not found.' });
    if (typeof req.body?.label === 'string') {
      await pool.query('UPDATE product_media SET label = $1 WHERE id = $2', [req.body.label.slice(0, 120), req.params.id]);
    }
    if (req.body?.mode === 'replace' || req.body?.mode === 'add') {
      if (req.body.mode === 'replace' && rows[0].kind !== 'coa') {
        await pool.query("UPDATE product_media SET mode = 'add' WHERE product_key = $1 AND kind = $2", [rows[0].product_key, rows[0].kind]);
        await pool.query("UPDATE product_media SET mode = 'replace' WHERE id = $1", [req.params.id]);
      } else {
        await pool.query("UPDATE product_media SET mode = 'add' WHERE id = $1", [req.params.id]);
      }
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.delete('/admin/product-media/:id', requireAdmin, async (req, res) => {
  try {
    await pool.query('DELETE FROM product_media WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

export default router;
