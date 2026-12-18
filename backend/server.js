import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import pool from './db.js';
import authRouter from './routes/auth.js';
import dataRouter from './routes/data.js';
import storageRouter from './routes/storage.js';
import rpcRouter from './routes/rpc.js';
import notificationsRouter from './routes/notifications.js';
import planRouter, { ensurePlanColumns, runPlanJobs } from './routes/plan.js';
import productMediaRouter, { ensureProductMediaTable } from './routes/product-media.js';
import bcrypt from 'bcryptjs';
import { BASE_SCHEMA } from './schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors({ origin: process.env.CORS_ORIGIN || '*', credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

app.use('/api/auth',    authRouter);
app.use('/api/data',    dataRouter);
app.use('/api/storage', storageRouter);
app.use('/api/rpc',     rpcRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/plan',    planRouter);       // GLP 3-Month Plan: prepaid months 2–3
app.use('/api', productMediaRouter);   // product cards, info cards, COAs
app.get('/api/health',  (_req, res) => res.json({ ok: true }));

// ── Public catalog feed (NO AUTH) ────────────────────────────────────────────
// Powers the public marketing site's category grid. Returns ONLY public product
// base-names + their category (no prices, no portal-only items, no client data),
// read live from the admin-editable pricelist. Safe to expose unauthenticated.
app.get('/api/public/catalog', async (_req, res) => {
  try {
    const { rows } = await pool.query("SELECT value FROM app_settings WHERE key = 'pricelist'");
    const pricelists = rows[0] && rows[0].value;
    if (!pricelists || typeof pricelists !== 'object') return res.json({ products: [] });
    const tier = pricelists.standard || Object.values(pricelists)[0] || { products: [] };
    const out = [];
    const byKey = new Map();
    for (const p of (tier.products || [])) {
      if (!p || p.public === false) continue;            // portal-only
      const [rawBase, rawStrength] = String(p.name || '').split(/[—–]/);
      const base = (rawBase || '').trim();                // strip strength
      const key = base.toLowerCase();
      if (!base) continue;
      const strength = (rawStrength || '').trim();
      if (byKey.has(key)) {                               // collect every strength (spec cards show them)
        const entry = byKey.get(key);
        if (strength && !entry.strengths.includes(strength)) entry.strengths.push(strength);
        continue;
      }
      const entry = { name: base, category: p.category || '', strengths: strength ? [strength] : [] };
      byKey.set(key, entry);
      out.push(entry);
    }
    res.json({ products: out });
  } catch (err) {
    res.json({ products: [], error: err.message });      // never break the public page
  }
});
// ── Serve frontend pages ────────────────────────────────────────────────────
const PUBLIC_FILES = [
  'index.html',
  'Admin.html',
  'ClientPortal.html',
  'PeakFormBio.html',
  'api-client.js',
  'inventory-helper.js',
  'pricelists.js',
  'supabase-config.js',
];

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use('/assets',  express.static(path.join(__dirname, 'assets')));

app.get('/admin',    (_req, res) => res.sendFile(path.join(__dirname, 'public', 'Admin.html')))
app.get('/telegram', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'telegram.html')));
app.get('/m',        (_req, res) => res.sendFile(path.join(__dirname, 'public', 'Admin-Mobile.html')));
app.get('/portal',   (_req, res) => res.sendFile(path.join(__dirname, 'public', 'ClientPortal.html')));
app.get('/groupbuy', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'groupbuy.html')));
// COA library (/coa) and one page per certificate (/coa/<code>) — QR codes land here.
app.get(['/coa', '/coa/:code'], (_req, res) => res.sendFile(path.join(__dirname, 'public', 'coa.html')));

app.get('/payment-config.js',        (_req, res) => res.sendFile(path.join(__dirname, 'public', 'payment-config.js')));
app.get('/payment-instructions.jsx', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'payment-instructions.jsx')));

// ── Group Buy public API ──────────────────────────────────────────────────────
// Verify password server-side (never exposes the stored password)
app.post('/api/public/groupbuy-verify', async (req, res) => {
  const { password } = req.body || {};
  try {
    const { rows } = await pool.query("SELECT value FROM app_settings WHERE key = 'groupbuy_settings'");
    const s = rows[0]?.value || {};
    const stored = (s.password || 'PFBVIP2026').toUpperCase();
    if ((password || '').trim().toUpperCase() === stored) return res.json({ ok: true });
    return res.status(401).json({ ok: false });
  } catch (e) {
    if ((password || '').trim().toUpperCase() === 'PFBVIP2026') return res.json({ ok: true });
    res.status(401).json({ ok: false });
  }
});
// Kits sold on the group buy page and their starting stock. DEFAULT_STOCK only
// applies the very first time (before Admin has ever saved settings) — after
// that, the real remaining counts live in app_settings.value.stock and are
// decremented atomically as orders come in (see routes/notifications.js).
const DEFAULT_STOCK = { reta10: 60, reta20: 35, lc526: 8 };
// Per-kit price tiers [1 kit, 2 kits, 3+ kits] — editable in Admin → Specials → Group Buy.
const DEFAULT_PRICES = { reta10: [90, 89, 87], reta20: [150, 147, 145], lc526: [90, 89, 87] };

// Return non-sensitive settings (dates + test status + remaining stock, no password)
app.get('/api/public/groupbuy-settings', async (_req, res) => {
  try {
    const { rows } = await pool.query("SELECT value FROM app_settings WHERE key = 'groupbuy_settings'");
    const s = rows[0]?.value || {};
    res.json({
      round:         s.round         || 2,
      testResultsIn: s.testResultsIn || false,
      openDate:      s.openDate      || '2026-08-13',
      closeDate:     s.closeDate     || '2026-08-27',
      stock:         Object.assign({}, DEFAULT_STOCK, s.stock || {}),
      prices:        Object.assign({}, DEFAULT_PRICES, s.prices || {}),
    });
  } catch (e) {
    res.json({ round: 2, testResultsIn: false, openDate: '2026-08-13', closeDate: '2026-08-27', stock: DEFAULT_STOCK, prices: DEFAULT_PRICES });
  }
});

// Save settings (admin auth required)
app.post('/api/admin/groupbuy-settings', async (req, res) => {
  const auth = req.headers.authorization || '';
  const token = auth.replace('Bearer ', '');
  if (!token) return res.status(401).json({ message: 'Unauthorized' });
  try {
    const jwt = await import('jsonwebtoken');
    const secret = process.env.JWT_SECRET || 'change-me-in-production';
    const user = jwt.default.verify(token, secret);
    if (user.role !== 'admin') return res.status(403).json({ message: 'Admin access required.' });
    const { password, round, testResultsIn, openDate, closeDate, stock, prices } = req.body || {};
    const value = { password, round, testResultsIn, openDate, closeDate, stock, prices };
    await pool.query(
      `INSERT INTO app_settings (key, value) VALUES ('groupbuy_settings', $1)
       ON CONFLICT (key) DO UPDATE SET value = $1`,
      [JSON.stringify(value)]
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── Weekly Specials (BOGO) — replaces the old Group Buy admin button ────────
app.get('/api/public/special-settings', async (_req, res) => {
  try {
    const { rows } = await pool.query("SELECT value FROM app_settings WHERE key = 'weekly_special'");
    const s = rows[0]?.value || {};
    res.json({
      active:      !!s.active,
      dealType:    s.dealType || 'bogo',
      badgeText:   s.badgeText || '',
      peptideName: s.peptideName || '',
      couponCode:  s.couponCode || '',
      bannerTextOverride: s.bannerTextOverride || '',
    });
  } catch (e) {
    res.json({ active: false, dealType: 'bogo', badgeText: '', peptideName: '', couponCode: '', bannerTextOverride: '' });
  }
});

app.post('/api/admin/special-settings', async (req, res) => {
  const auth = req.headers.authorization || '';
  const token = auth.replace('Bearer ', '');
  if (!token) return res.status(401).json({ message: 'Unauthorized' });
  try {
    const jwt = await import('jsonwebtoken');
    const secret = process.env.JWT_SECRET || 'change-me-in-production';
    const user = jwt.default.verify(token, secret);
    if (user.role !== 'admin') return res.status(403).json({ message: 'Admin access required.' });
    const { active, dealType, badgeText, peptideName, couponCode, bannerTextOverride } = req.body || {};
    const value = { active, dealType, badgeText, peptideName, couponCode, bannerTextOverride };
    await pool.query(
      `INSERT INTO app_settings (key, value) VALUES ('weekly_special', $1)
       ON CONFLICT (key) DO UPDATE SET value = $1`,
      [JSON.stringify(value)]
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── Fulfillment assignments (Sent Kaia / Victor / Melissa) ──────────────────
// Email via Resend (RESEND_API_KEY, EMAIL_FROM). SMS via Twilio
// (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM). Recipients are set in
// Admin → Orders → Fulfillment → Team contacts (falls back to env vars
// FULFILL_EMAIL_KAIA, FULFILL_SMS_KAIA, etc.).
async function faAdmin(req) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return false;
  const jwt = await import('jsonwebtoken');
  const user = jwt.default.verify(token, process.env.JWT_SECRET || 'change-me-in-production');
  return user.role === 'admin';
}
async function faGet(key, fallback) {
  const { rows } = await pool.query('SELECT value FROM app_settings WHERE key = $1', [key]);
  return rows[0]?.value || fallback;
}
async function faSet(key, value) {
  await pool.query(`INSERT INTO app_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2`, [key, JSON.stringify(value)]);
}
async function faSendEmail(to, subject, text) {
  if (!to) return 'no email on file';
  if (!process.env.RESEND_API_KEY) return 'email not set up (RESEND_API_KEY missing)';
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM || 'PeakFormBio <onboarding@resend.dev>', to: String(to).split(',').map(x => x.trim()).filter(Boolean), subject, text }),
  });
  return r.ok ? 'sent' : 'failed (' + (await r.text()).slice(0, 120) + ')';
}
async function faSendSms(to, body) {
  if (!to) return 'no number on file';
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: tok, TWILIO_FROM: from } = process.env;
  if (!sid || !tok || !from) return 'SMS not set up (Twilio keys missing)';
  let num = String(to).replace(/[^\d+]/g, '');
  if (!num.startsWith('+')) num = (num.length === 10 ? '+1' : '+') + num;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { 'Authorization': 'Basic ' + Buffer.from(sid + ':' + tok).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: num, From: from, Body: body }),
  });
  return r.ok ? 'sent' : 'failed (' + (await r.text()).slice(0, 120) + ')';
}

app.get('/api/admin/fulfillment/assignments', async (req, res) => {
  try {
    if (!(await faAdmin(req))) return res.status(403).json({ message: 'Admin access required.' });
    res.json({ assignments: await faGet('fulfillment_assignments', {}), team: await faGet('fulfillment_team', {}) });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

app.post('/api/admin/fulfillment/team', async (req, res) => {
  try {
    if (!(await faAdmin(req))) return res.status(403).json({ message: 'Admin access required.' });
    await faSet('fulfillment_team', req.body?.team || {});
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

app.post('/api/admin/fulfillment/assign', async (req, res) => {
  try {
    if (!(await faAdmin(req))) return res.status(403).json({ message: 'Admin access required.' });
    const { key, assignee, orderRef, clientName, items, note, shippingMethod, address, prep, sheet, recon, reconMissing, reconSteps } = req.body || {};
    if (!key || !assignee || !Array.isArray(items) || !items.length) return res.status(400).json({ message: 'Missing order, person, or items.' });
    const team = await faGet('fulfillment_team', {});
    const up = String(assignee).toUpperCase();
    const email = team[assignee]?.email || process.env['FULFILL_EMAIL_' + up];
    const phone = team[assignee]?.phone || process.env['FULFILL_SMS_' + up];

    // Instruction sheet. `sheet` comes from deploy/fulfillment-rules.js and
    // already knows the vial prep, the kit contents and where the box goes.
    const handoff = sheet && sheet.handoff;
    const lines = [
      `PeakFormBio order ${orderRef || ''}`.trim(),
      clientName ? `Client: ${clientName}` : '',
      shippingMethod ? `Method: ${shippingMethod}` : '',
      '',
      prep ? `VIALS: ${prep.toUpperCase()}${sheet ? (sheet.reconstitute ? ' — reconstitute before it goes out' : ' — do not reconstitute') : ''}` : '',
      ...(Array.isArray(recon) && recon.length ? ['', 'Reconstitution:', ...recon.map(r => '- ' + r)] : []),
      ...(Array.isArray(reconMissing) && reconMissing.length ? reconMissing.map(r => `- ${r}: no calculator recommendation, check with Bryan`) : []),
      ...(Array.isArray(reconSteps) && reconSteps.length ? ['', 'How to reconstitute:', ...reconSteps.map((s, i) => `${i + 1}. ${s}`)] : []),
      '', 'PACK:', ...items.map(i => '- ' + i),
      ...(handoff
        ? ['', handoff.label.toUpperCase() + (handoff.address ? ':' : ''), ...(handoff.address ? [handoff.address] : [])]
        : (address ? ['', 'SHIP TO:', address] : [])),
      ...(sheet && sheet.seal ? ['', sheet.seal] : []),
      note ? `\nNote: ${note}` : '',
    ].filter((l, i, a) => l !== '' || a[i - 1] !== '');
    const text = lines.join('\n');

    const [emailStatus, smsStatus] = await Promise.all([
      faSendEmail(email, `Order ${orderRef || ''} to pack`, text).catch(e => 'failed (' + e.message + ')'),
      faSendSms(phone, text).catch(e => 'failed (' + e.message + ')'),
    ]);

    const all = await faGet('fulfillment_assignments', {});
    all[key] = { assignee, orderRef, clientName, items, note: note || '', shippingMethod, address: address || '', prep: prep || '', sheet: sheet || null, recon: Array.isArray(recon) ? recon : [], sentAt: new Date().toISOString(), emailStatus, smsStatus };
    await faSet('fulfillment_assignments', all);
    res.json({ ok: true, emailStatus, smsStatus });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// ── Peptide spec database (Admin → Catalog → Spec Cards) ────────────────────
// Drives the auto-generated product spec cards on the public catalog. Stored as
// one JSON array in app_settings ('peptide_specs'); entries override the bundled
// seed in deploy/peptide-specs.js by id. Public read is safe: chemistry data only.
app.get('/api/public/peptide-specs', async (_req, res) => {
  try {
    const { rows } = await pool.query("SELECT value FROM app_settings WHERE key = 'peptide_specs'");
    const v = rows[0]?.value;
    res.json({ specs: Array.isArray(v) ? v : [] });
  } catch (e) {
    res.json({ specs: [] });                              // never break the public page
  }
});

const SPEC_FIELDS = ['id', 'name', 'aliases', 'mw', 'formula', 'cas', 'form', 'tagline', '_deleted',
  // Product page (Admin → Spec Cards → Product page). Free text written by the admin.
  'description', 'highlights', 'purity', 'storage', 'sequence', 'synonyms', 'coaUrl',
  'clinicalStatus', 'mechanism', 'effects', 'sideEffects', 'warnings', 'shelfLife', 'handling'];
const SPEC_LIMITS = { description: 6000, highlights: 3000, sequence: 1000, synonyms: 600, coaUrl: 600,
  clinicalStatus: 3000, mechanism: 6000, effects: 4000, sideEffects: 4000, warnings: 4000,
  shelfLife: 300, handling: 3000 };
app.post('/api/admin/peptide-specs', async (req, res) => {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return res.status(401).json({ message: 'Unauthorized' });
  try {
    const jwt = await import('jsonwebtoken');
    const secret = process.env.JWT_SECRET || 'change-me-in-production';
    const user = jwt.default.verify(token, secret);
    if (user.role !== 'admin') return res.status(403).json({ message: 'Admin access required.' });
    const specs = Array.isArray(req.body?.specs) ? req.body.specs : null;
    if (!specs) return res.status(400).json({ message: 'specs array required' });
    const clean = specs
      .filter(s => s && typeof s.id === 'string' && s.id.trim())
      .map(s => {
        const o = {};
        for (const k of SPEC_FIELDS) {
          if (s[k] === undefined) continue;
          if (k === 'aliases') o[k] = Array.isArray(s[k]) ? s[k].map(a => String(a).slice(0, 60)).slice(0, 20) : [];
          else if (k === '_deleted') o[k] = !!s[k];
          else o[k] = String(s[k]).slice(0, SPEC_LIMITS[k] || 200);
        }
        return o;
      });
    await pool.query(
      `INSERT INTO app_settings (key, value) VALUES ('peptide_specs', $1)
       ON CONFLICT (key) DO UPDATE SET value = $1`,
      [JSON.stringify(clean)]
    );
    res.json({ ok: true, count: clean.length });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Read settings (admin auth required)
// ── Reconstitution calculator recommendations (Admin → Calculator Guide) ─────
app.get('/api/public/recon-presets', async (_req, res) => {
  try {
    const { rows } = await pool.query("SELECT value FROM app_settings WHERE key = 'recon_presets'");
    const v = rows[0]?.value;
    res.json(Array.isArray(v) ? v : []);
  } catch (e) {
    res.json([]);
  }
});

app.post('/api/admin/recon-presets', async (req, res) => {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return res.status(401).json({ message: 'Unauthorized' });
  try {
    const jwt = await import('jsonwebtoken');
    const secret = process.env.JWT_SECRET || 'change-me-in-production';
    const user = jwt.default.verify(token, secret);
    if (user.role !== 'admin') return res.status(403).json({ message: 'Admin access required.' });
    const presets = Array.isArray(req.body?.presets) ? req.body.presets : null;
    if (!presets) return res.status(400).json({ message: 'presets array required' });
    await pool.query(
      `INSERT INTO app_settings (key, value) VALUES ('recon_presets', $1)
       ON CONFLICT (key) DO UPDATE SET value = $1`,
      [JSON.stringify(presets)]
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Read settings (admin auth required)
app.get('/api/admin/groupbuy-settings', async (req, res) => {
  const auth = req.headers.authorization || '';
  const token = auth.replace('Bearer ', '');
  if (!token) return res.status(401).json({ message: 'Unauthorized' });
  try {
    const jwt = await import('jsonwebtoken');
    const secret = process.env.JWT_SECRET || 'change-me-in-production';
    const user = jwt.default.verify(token, secret);
    if (user.role !== 'admin') return res.status(403).json({ message: 'Admin access required.' });
    const { rows } = await pool.query("SELECT value FROM app_settings WHERE key = 'groupbuy_settings'");
    const s = rows[0]?.value || {};
    res.json({
      password:      s.password      || 'PFBVIP2026',
      round:         s.round         || 2,
      testResultsIn: s.testResultsIn || false,
      openDate:      s.openDate      || '2026-08-13',
      closeDate:     s.closeDate     || '2026-08-27',
      stock:         Object.assign({}, DEFAULT_STOCK, s.stock || {}),
      prices:        Object.assign({}, DEFAULT_PRICES, s.prices || {}),
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── New-order email via Resend (ORDER_NOTIFY_EMAIL overrides the default) ───
app.post('/api/public/order-notify', async (req, res) => {
  try {
    const b = req.body || {};
    // Uses your existing ADMIN_NOTIFY_EMAILS variable if set (comma-separated OK).
    const to = process.env.ORDER_NOTIFY_EMAIL || process.env.ADMIN_NOTIFY_EMAILS || process.env.ADMIN_NOTIFY_EMAIL || 'bryan@peakformbio.com';
    const subject = String(b._subject || 'New Order').slice(0, 200);
    const label = {
      website_status: 'Website', order_reference: 'Order', client_name: 'Client', client_email: 'Email', client_phone: 'Phone',
      payment_method: 'Payment', shipping_method: 'Pickup / shipping', shipping_address: 'Address', order_summary: 'Items',
      total_items: 'Total items', subtotal: 'Subtotal', tax: 'Tax', coupon_code: 'Coupon', shipping_cost: 'Shipping', order_total: 'Order total', invoice_copy: 'SWIPESIMPLE INVOICE (copy into a new invoice)',
      notes: 'Notes', submitted_at: 'Placed',
    };
    const text = Object.keys(label).filter(k => b[k] != null && b[k] !== '')
      .map(k => k === 'order_summary' ? `${label[k]}:\n${b[k]}`
        : k === 'invoice_copy' ? `\n──────────\n${label[k]}\n${b[k]}\n──────────` : `${label[k]}: ${b[k]}`).join('\n');
    const status = await faSendEmail(to, subject, text);
    if (status !== 'sent') return res.status(502).json({ message: status });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// ── Order backups: orders whose save failed in the client portal ────────────
app.post('/api/public/order-backup', async (req, res) => {
  try {
    const b = req.body || {};
    await pool.query('INSERT INTO order_backups (reference, error, payload) VALUES ($1, $2, $3)',
      [String(b.reference || ''), String(b.error || '').slice(0, 500), JSON.stringify(b)]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ message: e.message }); }
});
app.get('/api/admin/order-backups', async (req, res) => {
  try {
    if (!(await faAdmin(req))) return res.status(403).json({ message: 'Admin access required.' });
    const { rows } = await pool.query('SELECT * FROM order_backups WHERE restored = false ORDER BY created_at DESC');
    res.json(rows);
  } catch (e) { res.status(500).json({ message: e.message }); }
});
app.post('/api/admin/order-backups/:id/restored', async (req, res) => {
  try {
    if (!(await faAdmin(req))) return res.status(403).json({ message: 'Admin access required.' });
    await pool.query('UPDATE order_backups SET restored = true WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// ── Telegram Orders (public submit) ──────────────────────────────────────────
app.post('/api/public/telegram-orders', async (req, res) => {
  try {
    const { reference, name, email, phone, shipping_method, shipping_address, payment_method, items, subtotal, shipping_cost, total } = req.body || {};
    await pool.query(
      `INSERT INTO telegram_orders (reference, name, email, phone, shipping_method, shipping_address, payment_method, items, subtotal, shipping_cost, total)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [reference||'', name||'', email||'', phone||'', shipping_method||'', shipping_address||'', payment_method||'', items||'', subtotal||0, shipping_cost||0, total||0]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Telegram order insert error:', err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ── Inquiries (public submit, admin read) ────────────────────────────────────
app.post('/api/public/inquiries', async (req, res) => {
  try {
    const { name, email, phone, preferred_contact, focus_area, message } = req.body || {};
    await pool.query(
      `INSERT INTO inquiries (name, email, phone, contact_method, focus_area, referral, message)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [name || '', email || '', phone || '', preferred_contact || '', focus_area || '', req.body.referral || '', message || '']
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Inquiry insert error:', err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/data/inquiries', async (req, res) => {
  const auth = req.headers.authorization || '';
  const token = auth.replace('Bearer ', '');
  if (!token) return res.status(401).json({ message: 'Unauthorized' });
  try {
    const jwt = await import('jsonwebtoken');
    const secret = process.env.JWT_SECRET || 'change-me-in-production';
    const user = jwt.default.verify(token, secret);
    if (user.role !== 'admin') return res.status(403).json({ message: 'Admin access required.' });
    const { rows } = await pool.query('SELECT * FROM inquiries ORDER BY created_at DESC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.patch('/api/data/inquiries/:id', async (req, res) => {
  const auth = req.headers.authorization || '';
  const token = auth.replace('Bearer ', '');
  if (!token) return res.status(401).json({ message: 'Unauthorized' });
  try {
    const jwt = await import('jsonwebtoken');
    const secret = process.env.JWT_SECRET || 'change-me-in-production';
    const user = jwt.default.verify(token, secret);
    if (user.role !== 'admin') return res.status(403).json({ message: 'Admin access required.' });
    const { status } = req.body || {};
    await pool.query('UPDATE inquiries SET status = $1 WHERE id = $2', [status, req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── pfbgb.com — serve group buy page for the separate vendor domain ──────────
app.use((req, res, next) => {
  const host = (req.headers.host || req.hostname || '').replace(/:\d+$/, '');
  if (host === 'pfbgb.com' || host === 'www.pfbgb.com') {
    // Only intercept root page requests — let assets, API, scripts pass through
    if (req.path === '/' || req.path === '/groupbuy') {
      return res.sendFile(path.join(__dirname, 'public', 'groupbuy.html'));
    }
  }
  next();
});
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

async function init() {
  console.log('Connecting to database...');
  let retries = 10;
  while (retries > 0) {
    try {
      await pool.query('SELECT 1');
      console.log('Database connected.');
      break;
    } catch (err) {
      retries--;
      console.log('DB not ready (' + retries + ' left): ' + err.message);
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  if (retries === 0) {
    console.error('Could not connect to database. Exiting.');
    process.exit(1);
  }
  // ── Base tables (builds an empty database; no-op on an existing one) ────
  try {
    await pool.query(BASE_SCHEMA);
    console.log('Base schema ensured.');
  } catch (err) {
    console.error('Base schema warning:', err.message);
  }
  // ── Schema reconciliation ───────────────────────────────────────────────
  // The frontend uses FLAT plan columns, but older DBs / the Supabase migration
  // packed everything into a `content` jsonb blob. Add the flat columns if
  // missing and backfill from content. Idempotent — safe on every boot.
  try {
    await pool.query(`
      ALTER TABLE nutrition_plans
        ADD COLUMN IF NOT EXISTS title          text,
        ADD COLUMN IF NOT EXISTS goal           text,
        ADD COLUMN IF NOT EXISTS daily_calories integer,
        ADD COLUMN IF NOT EXISTS protein_g      integer,
        ADD COLUMN IF NOT EXISTS carbs_g        integer,
        ADD COLUMN IF NOT EXISTS fats_g         integer,
        ADD COLUMN IF NOT EXISTS plan_data      jsonb;

      UPDATE nutrition_plans SET
        title          = COALESCE(title, content->>'title', 'Nutrition Plan'),
        goal           = COALESCE(goal, content->>'goal'),
        daily_calories = COALESCE(daily_calories, NULLIF(content->>'daily_calories','')::int),
        protein_g      = COALESCE(protein_g, NULLIF(content->>'protein_g','')::int),
        carbs_g        = COALESCE(carbs_g, NULLIF(content->>'carbs_g','')::int),
        fats_g         = COALESCE(fats_g, NULLIF(content->>'fats_g','')::int),
        plan_data      = COALESCE(plan_data, content->'plan')
      WHERE content IS NOT NULL AND content::text <> '{}';

      ALTER TABLE workout_plans
        ADD COLUMN IF NOT EXISTS title       text,
        ADD COLUMN IF NOT EXISTS goal        text,
        ADD COLUMN IF NOT EXISTS limitations text,
        ADD COLUMN IF NOT EXISTS plan_data   jsonb;

      UPDATE workout_plans SET
        title       = COALESCE(title, content->>'title', 'Workout Plan'),
        goal        = COALESCE(goal, content->>'goal'),
        limitations = COALESCE(limitations, content->>'limitations'),
        plan_data   = COALESCE(plan_data, content->'plan')
      WHERE content IS NOT NULL AND content::text <> '{}';

      ALTER TABLE plan_templates
        ADD COLUMN IF NOT EXISTS plan_data jsonb,
        ADD COLUMN IF NOT EXISTS meta      jsonb;

      UPDATE plan_templates SET
        meta      = COALESCE(meta, content->'_meta'),
        plan_data = COALESCE(plan_data, content - '_meta')
      WHERE content IS NOT NULL AND content::text <> '{}';
    `);
    console.log('Schema reconciled (flat plan columns ensured).');
  } catch (err) {
    console.error('Schema reconciliation warning:', err.message);
  }

  // ── Payments editor table ────────────────────────────────────────────────
  // Run as its OWN statement so it ALWAYS executes, even if the big schema
  // block above errors on this particular database. This is what the
  // Admin → Payments panel reads/writes (key = 'payment_methods').
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS app_settings (
      key        TEXT PRIMARY KEY,
      value      JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );`);
    await pool.query(`INSERT INTO app_settings (key, value) VALUES ('payment_methods', '[]'::jsonb) ON CONFLICT (key) DO NOTHING;`);
    console.log('app_settings table ensured.');
  } catch (err) {
    console.error('app_settings setup error:', err.message);
  }

  // ── Product media (Admin → Catalog → Product Media) ──────────────────────
  try {
    await ensureProductMediaTable();
    console.log('product_media table ensured.');
  } catch (err) {
    console.error('product_media setup error:', err.message);
  }

  // ── Telegram orders table ────────────────────────────────────────────────
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS telegram_orders (
      id              SERIAL PRIMARY KEY,
      reference       TEXT,
      name            TEXT,
      email           TEXT,
      phone           TEXT,
      shipping_method TEXT,
      shipping_address TEXT,
      payment_method  TEXT,
      items           TEXT,
      subtotal        NUMERIC,
      shipping_cost   NUMERIC,
      total           NUMERIC,
      status          TEXT NOT NULL DEFAULT 'new',
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    );`);
    console.log('telegram_orders table ensured.');
  } catch (err) { console.error('telegram_orders setup error:', err.message); }

  // ── Inquiries — add referral column if missing ───────────────────────────
  try {
    await pool.query(`ALTER TABLE inquiries ADD COLUMN IF NOT EXISTS referral TEXT;`);
  } catch (err) { console.error('inquiries referral migration:', err.message); }

  // ── Clients — retire the removed 'standard' pricing tier ─────────────────
  // The 'standard' tier was deleted; rows still carrying it are read as
  // wholesale at runtime. Rewrite them once so the data matches behaviour.
  try {
    const r = await pool.query(
      `UPDATE clients SET pricelist = 'wholesale'
        WHERE pricelist IS NULL OR pricelist = '' OR pricelist = 'standard';`
    );
    if (r.rowCount > 0) console.log(`Migrated ${r.rowCount} client(s) to wholesale tier.`);
  } catch (err) { console.error('client pricelist migration:', err.message); }

  // ── Orders — sales tax charged at checkout ───────────────────────────────
  try {
    await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(10,2);`);
    console.log('orders.tax_amount column ensured.');
  } catch (err) { console.error('tax_amount migration:', err.message); }

  // ── Clients — per-client pickup location overrides ───────────────────────
  try {
    await pool.query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS pickup_locations JSONB;`);
    console.log('clients.pickup_locations column ensured.');
  } catch (err) { console.error('pickup_locations migration:', err.message); }

  // ── Group buy — open Round 2, keeping $85 early-bird pricing ─────────────
  // The Round 1 record in app_settings outranks the code defaults, so the
  // page kept reading as closed. Advance it once; skip if already on 2+.
  try {
    const { rows } = await pool.query("SELECT value FROM app_settings WHERE key = 'groupbuy_settings'");
    const cur = rows[0]?.value || {};
    if (!cur.round || Number(cur.round) < 2) {
      const next = Object.assign({}, cur, {
        round:         2,
        testResultsIn: false,       // false = $85 early-bird price stays active
        openDate:      '2026-08-13',
        closeDate:     '2026-08-27',
        password:      cur.password || 'PFBVIP2026',
      });
      await pool.query(
        `INSERT INTO app_settings (key, value) VALUES ('groupbuy_settings', $1)
         ON CONFLICT (key) DO UPDATE SET value = $1`,
        [JSON.stringify(next)]
      );
      console.log('Group buy advanced to Round 2 (2026-08-13 to 2026-08-27, $85/kit).');
    }
  } catch (err) { console.error('groupbuy round migration:', err.message); }

  // ── Coupons — new constraint columns ────────────────────────────────────
  try {
    await pool.query(`
      ALTER TABLE coupons
        ADD COLUMN IF NOT EXISTS one_time_use BOOLEAN NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS min_order    NUMERIC,
        ADD COLUMN IF NOT EXISTS max_discount NUMERIC;
    `);
    console.log('Coupons constraint columns ensured.');
  } catch (err) {
    console.error('Coupons migration warning:', err.message);
  }

  // ── Inquiries table ──────────────────────────────────────────────────────
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS inquiries (
      id         SERIAL PRIMARY KEY,
      name       TEXT,
      email      TEXT,
      phone      TEXT,
      contact_method TEXT,
      focus_area TEXT,
      referral   TEXT,
      message    TEXT,
      status     TEXT NOT NULL DEFAULT 'new',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );`);
    console.log('inquiries table ensured.');
  } catch (err) {
    console.error('inquiries setup error:', err.message);
  }
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS order_backups (
      id         SERIAL PRIMARY KEY,
      reference  TEXT,
      error      TEXT,
      payload    JSONB NOT NULL,
      restored   BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );`);
    console.log('order_backups table ensured.');
  } catch (err) {
    console.error('order_backups setup error:', err.message);
  }

  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (adminEmail && adminPassword) {
    const hash = await bcrypt.hash(adminPassword, 12);
    await pool.query(
      'INSERT INTO admins (email, password_hash) VALUES ($1, $2) ON CONFLICT (email) DO UPDATE SET password_hash = $2',
      [adminEmail.trim().toLowerCase(), hash]
    );
    console.log('Admin account ensured for: ' + adminEmail);
  }

  // GLP 3-Month Plan: reminders + auto-generated months, checked hourly.
  try {
    await ensurePlanColumns();
    console.log('3-Month Plan columns ensured.');
    const tick = () => runPlanJobs().catch(e => console.warn('Plan jobs failed:', e.message));
    setTimeout(tick, 60 * 1000);
    setInterval(tick, 60 * 60 * 1000);
  } catch (e) { console.warn('3-Month Plan setup failed:', e.message); }

  app.listen(PORT, '0.0.0.0', () => {
    console.log('Server listening on 0.0.0.0:' + PORT);
  });
}

init().catch(err => {
  console.error('Startup error:', err);
  process.exit(1);
});
