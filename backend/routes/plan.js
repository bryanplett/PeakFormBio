// GLP 3-Month Plan — prepaid months 2 and 3.
// ─────────────────────────────────────────────────────────────────────────────
// At checkout the client prepays 3 months. Month 1 is a normal order
// ("PFB-123456"); months 2 and 3 are saved as prepaid placeholder orders
// ("PFB-123456-M2", "-M3") with status 'scheduled'.
//
// The client orders each later month themselves from the portal, at no
// charge, choosing to stay on their current vial or move up to the next size:
//   • a month can be ordered no sooner than MIN_GAP_DAYS after the previous
//     month was ordered;
//   • if it hasn't been ordered AUTO_AFTER_DAYS after the previous month, it
//     is generated automatically at the next size up and held as
//     'needs confirmation' until the admin has reached the client.
// Reminder emails go to the client (and a portal notification); the admin is
// emailed when a month is ordered or auto-generated.
//
// Endpoints:
//   GET  /api/plan/mine     — the signed-in client's plans
//   POST /api/plan/claim    — client orders a prepaid month { ref, choices }
//   POST /api/plan/cancel   — admin cancels a plan's remaining months { ref }
// and runPlanJobs(), run hourly by server.js.

import { Router } from 'express';
import pool from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { sendEmail } from '../lib/email.js';

const router = Router();

export const MIN_GAP_DAYS = 14;
export const AUTO_AFTER_DAYS = 30;
const REMIND_BEFORE_AUTO_DAYS = 3;
const RENEW_REMINDER_DAYS = 25;      // after the last month is ordered
export const HOLD_STATUS = 'needs confirmation';
const DAY = 864e5;

const GLP_RE = /\b(semaglutide|tirzepatide|retatrutide|cagrilintide)\b/i;
const PLAN_REF_RE = /^(.+)-M(\d+)$/;
const SITE = () => (process.env.PUBLIC_URL || 'https://www.peakformbio.com').replace(/\/$/, '');
const ADMIN_TO = () => process.env.ORDER_NOTIFY_EMAIL || process.env.ADMIN_NOTIFY_EMAILS || process.env.ADMIN_NOTIFY_EMAIL || 'bryan@peakformbio.com';

// "Tirzepatide — 30mg — $125" → "Tirzepatide — 30mg"
const stockName = (label) => String(label || '').replace(/\s+[—–]\s+\$[\d,.]+\s*$/, '').trim();
const priceOf = (label) => { const m = String(label || '').match(/\$([\d,.]+)\s*$/); return m ? m[1] : null; };
const mgOf = (base) => { const m = /[—–]\s*([\d.]+)\s*mg\b/i.exec(base || ''); return m ? parseFloat(m[1]) : NaN; };
const productOf = (base) => String(base || '').split(/\s+[—–]\s+/)[0].trim();
const fmtDate = (d) => new Date(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'America/Los_Angeles' });
const isVial = (o) => GLP_RE.test(o.product || '') && !/accessory/i.test(o.product || '');

async function ensurePlanColumns() {
  await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS plan_meta JSONB`);
  await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS order_reference TEXT`);
}
export { ensurePlanColumns };

// Next vial size up for a product, from the live pricelist (client's tier
// first). Returns the base name ("Tirzepatide — 40mg") or null at the top.
async function nextSizeUp(base, tierKey) {
  const { rows } = await pool.query("SELECT value FROM app_settings WHERE key = 'pricelist'");
  const lists = (rows[0] && rows[0].value) || {};
  const tiers = [lists[tierKey], ...Object.values(lists)].filter(t => t && Array.isArray(t.products));
  const product = productOf(base).toLowerCase();
  const cur = mgOf(base);
  if (!product || !Number.isFinite(cur)) return null;
  for (const tier of tiers) {
    const sizes = tier.products
      .filter(p => p && !p.hidden && productOf(p.name).toLowerCase() === product && Number.isFinite(mgOf(p.name)))
      .map(p => ({ name: String(p.name).trim(), mg: mgOf(p.name) }))
      .sort((a, b) => a.mg - b.mg);
    if (!sizes.length) continue;
    const up = sizes.find(s => s.mg > cur);
    return up ? up.name : null;
  }
  return null;
}

// All plans for one client (or every client when clientId is null), built
// from the order rows. A plan = month 1 rows + "<ref>-M<n>" rows.
async function loadPlans(clientId) {
  const { rows } = await pool.query(
    `SELECT o.*, c.email AS client_email, c.name AS client_name, c.phone AS client_phone, c.pricelist AS client_pricelist
       FROM orders o LEFT JOIN clients c ON c.id = o.client_id
      WHERE o.order_reference IS NOT NULL ${clientId ? 'AND o.client_id = $1' : ''}
        AND (o.order_reference ~ '-M[0-9]+$' OR EXISTS (
              SELECT 1 FROM orders x WHERE x.order_reference LIKE o.order_reference || '-M%' AND x.client_id = o.client_id))
      ORDER BY o.created_at`, clientId ? [clientId] : []);
  const plans = new Map();
  for (const o of rows) {
    const m = PLAN_REF_RE.exec(o.order_reference);
    const ref = m ? m[1] : o.order_reference;
    const n = m ? parseInt(m[2], 10) : 1;
    const key = ref + '|' + o.client_id;
    if (!plans.has(key)) plans.set(key, { ref, clientId: o.client_id, client: { email: o.client_email, name: o.client_name, phone: o.client_phone, pricelist: o.client_pricelist }, months: new Map() });
    const p = plans.get(key);
    if (!p.months.has(n)) p.months.set(n, { n, ref: o.order_reference, rows: [] });
    p.months.get(n).rows.push(o);
  }
  const out = [];
  for (const p of plans.values()) {
    const months = [...p.months.values()].sort((a, b) => a.n - b.n);
    if (!months.length || months[0].n !== 1) continue;
    const total = months[months.length - 1].n;
    let prevAt = null;     // when the previous month was ordered
    let lastVials = [];
    for (const mo of months) {
      const vials = mo.rows.filter(isVial);
      const meta = (vials[0] && vials[0].plan_meta) || {};
      mo.total = total;
      mo.status = (vials[0] || mo.rows[0]).status;
      mo.meta = meta;
      mo.orderedAt = mo.n === 1
        ? new Date(Math.min(...mo.rows.map(r => new Date(r.ordered_at || r.created_at).getTime())))
        : (meta.claimed_at ? new Date(meta.claimed_at) : null);
      mo.vials = vials;
      if (mo.n > 1) {
        mo.availableAt = prevAt ? new Date(prevAt.getTime() + MIN_GAP_DAYS * DAY) : null;
        mo.autoAt = prevAt ? new Date(prevAt.getTime() + AUTO_AFTER_DAYS * DAY) : null;
        mo.lastVials = lastVials;
      }
      // The next month opens only once this one has been ordered.
      if (mo.orderedAt) { prevAt = mo.orderedAt; lastVials = vials.map(v => stockName(v.product)); }
      else prevAt = null;
    }
    p.months = months;
    out.push(p);
  }
  return out;
}

const monthLabel = (mo) => `month ${mo.n} of ${mo.total}`;

async function notifyClient(plan, subject, text) {
  try {
    await pool.query(`INSERT INTO client_notifications (client_id, kind, message) VALUES ($1, 'plan_reminder', $2)`, [plan.clientId, subject]);
  } catch (e) { /* notifications table optional */ }
  if (plan.client.email) await sendEmail({ to: plan.client.email, subject, text }).catch(() => {});
}
async function notifyAdmin(subject, text) {
  await sendEmail({ to: ADMIN_TO().split(',').map(s => s.trim()).filter(Boolean), subject, text }).catch(() => {});
}

// Order a prepaid month: swap in the chosen vials, take the stock, mark the
// rows as ordered. `choices` maps vial row id → 'same' | 'up'.
async function orderMonth(plan, mo, choices, { auto = false } = {}) {
  const now = new Date();
  const changes = [];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const v of mo.vials) {
      const cur = mo.lastVials[mo.vials.indexOf(v)] || stockName(v.product);
      let base = cur;
      const choice = choices[v.id] || (auto ? 'up' : 'same');
      if (choice === 'up') base = (await nextSizeUp(cur, plan.client.pricelist)) || cur;
      const label = `${base} — $${priceOf(v.product) || '0'}`;
      changes.push({ from: cur, to: base });
      await client.query('UPDATE orders SET product = $1 WHERE id = $2', [label, v.id]);
    }
    const summary = changes.map(c => c.from === c.to ? `stayed on ${c.to}` : `moved up from ${c.from} to ${c.to}`).join('; ');
    const note = auto
      ? `AUTO-GENERATED ${fmtDate(now)}: client didn't order ${monthLabel(mo)} within ${AUTO_AFTER_DAYS} days, so it was made at the next size up (${summary}). Reach out to ${plan.client.name || plan.client.email || 'the client'}${plan.client.phone ? ' at ' + plan.client.phone : ''} to confirm before shipping. Prepaid with ${plan.ref}.`
      : `3-MONTH PLAN ${monthLabel(mo)}: ordered by client ${fmtDate(now)} (${summary}). Prepaid with ${plan.ref}.`;
    for (const r of mo.rows) {
      const meta = { ...(r.plan_meta || {}), claimed_at: now.toISOString(), auto_generated: auto, changes };
      await client.query(
        `UPDATE orders SET status = $1, ordered_at = now(), notes = $2, plan_meta = $3 WHERE id = $4 AND status = 'scheduled'`,
        [auto ? HOLD_STATUS : 'pending', note, JSON.stringify(meta), r.id]);
      // Take the stock now (same as a normal portal order).
      const fresh = (await client.query('SELECT product, quantity, inventory_applied FROM orders WHERE id = $1', [r.id])).rows[0];
      if (fresh && !fresh.inventory_applied) {
        const name = stockName(fresh.product);
        const qty = parseInt(fresh.quantity || 1, 10) || 1;
        await client.query(
          `INSERT INTO inventory (product_name, stock, updated_at) VALUES ($1, -($2::int), now())
           ON CONFLICT (product_name) DO UPDATE SET stock = inventory.stock - $2::int, updated_at = now()`, [name, qty]);
        await client.query('UPDATE orders SET inventory_applied = true WHERE id = $1', [r.id]);
      }
    }
    await client.query('COMMIT');
    return { summary, changes };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

function planForClient(p) {
  const now = Date.now();
  return {
    ref: p.ref,
    months: p.months.map(mo => ({
      n: mo.n, total: mo.total, ref: mo.ref, status: mo.status,
      orderedAt: mo.orderedAt, availableAt: mo.availableAt || null, autoAt: mo.autoAt || null,
      autoGenerated: !!mo.meta.auto_generated,
      canOrder: mo.n > 1 && mo.status === 'scheduled' && !!mo.availableAt && now >= mo.availableAt.getTime(),
      vials: mo.vials.map(v => ({ id: v.id, product: stockName(v.product), qty: v.quantity })),
      lastVials: mo.lastVials || [],
    })),
  };
}

// ── GET /api/plan/mine ─────────────────────────────────────────────────────
router.get('/mine', requireAuth, async (req, res) => {
  try {
    const plans = await loadPlans(req.user.id);
    const out = [];
    for (const p of plans) {
      const pc = planForClient(p);
      // Offer the next size up for each vial of the next month to order.
      for (const mo of pc.months) {
        if (mo.status !== 'scheduled') continue;
        mo.options = [];
        for (let i = 0; i < mo.vials.length; i++) {
          const cur = mo.lastVials[i] || mo.vials[i].product;
          mo.options.push({ id: mo.vials[i].id, current: cur, up: await nextSizeUp(cur, p.client.pricelist) });
        }
      }
      out.push(pc);
    }
    res.json({ plans: out, minGapDays: MIN_GAP_DAYS, autoAfterDays: AUTO_AFTER_DAYS });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── POST /api/plan/claim { ref: "PFB-123456-M2", choices: { <rowId>: 'same'|'up' } }
router.post('/claim', requireAuth, async (req, res) => {
  try {
    const { ref, choices = {} } = req.body || {};
    const m = PLAN_REF_RE.exec(ref || '');
    if (!m) return res.status(400).json({ message: 'Not a plan month.' });
    const plans = await loadPlans(req.user.role === 'admin' ? null : req.user.id);
    const plan = plans.find(p => p.ref === m[1] && (req.user.role === 'admin' || p.clientId === req.user.id));
    const mo = plan && plan.months.find(x => x.ref === ref);
    if (!mo) return res.status(404).json({ message: 'Plan month not found.' });
    if (plan.months[0].status === 'cancelled') return res.status(409).json({ message: 'This plan was cancelled.' });
    if (mo.status !== 'scheduled') return res.status(409).json({ message: 'This month has already been ordered or cancelled.' });
    if (!mo.availableAt) return res.status(409).json({ message: `Order month ${mo.n - 1} first.` });
    if (Date.now() < mo.availableAt.getTime()) {
      return res.status(409).json({ message: `Month ${mo.n} can be ordered from ${fmtDate(mo.availableAt)} (${MIN_GAP_DAYS} days after your last order).` });
    }
    const { summary } = await orderMonth(plan, mo, choices);
    const last = mo.n === mo.total;
    await notifyAdmin(
      `Plan order: ${plan.client.name || plan.client.email} — ${monthLabel(mo)} (${mo.ref})`,
      `${plan.client.name || ''} <${plan.client.email || ''}> ordered ${monthLabel(mo)} of 3-Month Plan ${plan.ref}.\n` +
      `${summary}\nPrepaid — nothing to collect. It's in Admin → All Orders as ${mo.ref}.`);
    if (last) {
      await notifyClient(plan, 'This is the last month of your 3-Month Plan',
        `Thanks for your order. Month ${mo.n} is the last prepaid month of your 3-Month Plan (${plan.ref}).\n\n` +
        `To keep the plan price, start a new 3-Month Plan from your portal before you run out: ${SITE()}/portal\n` +
        `Month to month orders are charged the full price.`);
    }
    res.json({ ok: true, summary });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── POST /api/plan/cancel { ref: "PFB-123456" } — admin ────────────────────
// Cancels every month that hasn't shipped yet (prepaid placeholders and
// held auto-generated months) and puts back any stock they had taken.
router.post('/cancel', requireAuth, async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ message: 'Admin access required.' });
  const ref = String((req.body || {}).ref || '').replace(/-M\d+$/, '');
  if (!ref) return res.status(400).json({ message: 'ref required.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT * FROM orders WHERE order_reference LIKE $1 AND order_reference ~ '-M[0-9]+$'
         AND status IN ('scheduled', $2) FOR UPDATE`,
      [ref.replace(/[%_\\]/g, '\\$&') + '-M%', HOLD_STATUS]);
    for (const r of rows) {
      if (r.inventory_applied) {
        await client.query('UPDATE inventory SET stock = stock + $1::int, updated_at = now() WHERE product_name = $2',
          [parseInt(r.quantity || 1, 10) || 1, stockName(r.product)]);
      }
      await client.query(
        `UPDATE orders SET status = 'cancelled', inventory_applied = false,
                notes = COALESCE(notes || ' | ', '') || $1 WHERE id = $2`,
        [`Plan cancelled by admin ${fmtDate(new Date())}.`, r.id]);
    }
    await client.query('COMMIT');
    res.json({ ok: true, cancelled: [...new Set(rows.map(r => r.order_reference))] });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ message: e.message });
  } finally {
    client.release();
  }
});

// ── Hourly job: reminders + auto-generation ────────────────────────────────
async function setReminder(mo, key) {
  const v = mo.vials[0] || mo.rows[0];
  const meta = { ...(v.plan_meta || {}), reminders: { ...((v.plan_meta || {}).reminders || {}), [key]: new Date().toISOString() } };
  v.plan_meta = meta;
  await pool.query('UPDATE orders SET plan_meta = $1 WHERE id = $2', [JSON.stringify(meta), v.id]);
}
const sent = (mo, key) => !!(((mo.vials[0] || mo.rows[0]).plan_meta || {}).reminders || {})[key];

export async function runPlanJobs() {
  const now = Date.now();
  const plans = await loadPlans(null);
  for (const plan of plans) {
    if (plan.months[0].status === 'cancelled') continue;   // month 1 cancelled → plan is off
    for (const mo of plan.months) {
      try {
        // Renewal reminder: some time after the last month was ordered.
        if (mo.n === mo.total && mo.n > 1 && mo.orderedAt && mo.status !== 'cancelled'
            && now >= mo.orderedAt.getTime() + RENEW_REMINDER_DAYS * DAY && !sent(mo, 'renew')) {
          await notifyClient(plan, 'Your 3-Month Plan is ending',
            `Your 3-Month Plan (${plan.ref}) is on its last month. To keep the plan price, start a new 3-Month Plan from your portal: ${SITE()}/portal\n` +
            `Month to month orders are charged the full price.`);
          await setReminder(mo, 'renew');
        }
        if (mo.n === 1 || mo.status !== 'scheduled' || !mo.availableAt) continue;
        const last = mo.lastVials.join(', ') || 'your current vial';
        const up = [];
        for (const l of mo.lastVials) up.push((await nextSizeUp(l, plan.client.pricelist)) || l);
        const upText = up.join(', ');
        if (now >= mo.autoAt.getTime()) {
          const { summary } = await orderMonth(plan, mo, {}, { auto: true });
          await notifyAdmin(
            `ACTION NEEDED — auto-generated plan order for ${plan.client.name || plan.client.email} (${mo.ref})`,
            `${plan.client.name || ''} didn't order ${monthLabel(mo)} of 3-Month Plan ${plan.ref} within ${AUTO_AFTER_DAYS} days, ` +
            `so it was generated at the next size up: ${summary}.\n\n` +
            `It's on hold as "${HOLD_STATUS}" in Admin → All Orders. Reach out before shipping:\n` +
            `${plan.client.name || ''}  ${plan.client.email || ''}  ${plan.client.phone || ''}\n\n` +
            `When they confirm, set it to pending. To change the vial, edit the order; to stop, set it to cancelled.`);
          await notifyClient(plan, `We've prepared month ${mo.n} of your 3-Month Plan`,
            `We didn't hear from you, so month ${mo.n} of your 3-Month Plan (${plan.ref}) has been prepared at the next dose up: ${upText}.\n` +
            `We'll contact you to confirm before anything ships. If you'd rather stay on ${last}, just reply or let us know.`);
          continue;
        }
        if (now >= mo.availableAt.getTime() && !sent(mo, 'available')) {
          await notifyClient(plan, `Month ${mo.n} of your 3-Month Plan is ready to order`,
            `Month ${mo.n} of your 3-Month Plan (${plan.ref}) is prepaid and ready to order — no payment needed.\n\n` +
            `Last time you ordered: ${last}. Log in to choose whether to stay on that dose or move up: ${SITE()}/portal\n\n` +
            `Please order by ${fmtDate(mo.autoAt)}. If we haven't heard from you by then, we'll prepare it at the next dose up (${upText}) and contact you to confirm.`);
          await setReminder(mo, 'available');
        }
        if (now >= mo.autoAt.getTime() - REMIND_BEFORE_AUTO_DAYS * DAY && !sent(mo, 'auto_soon')) {
          await notifyClient(plan, `Reminder: order month ${mo.n} of your 3-Month Plan by ${fmtDate(mo.autoAt)}`,
            `You haven't ordered month ${mo.n} of your 3-Month Plan (${plan.ref}) yet. It's prepaid — no payment needed.\n\n` +
            `Order by ${fmtDate(mo.autoAt)} at ${SITE()}/portal to choose your dose. After that we'll prepare it at the next dose up (${upText}) and contact you to confirm.`);
          await setReminder(mo, 'auto_soon');
        }
      } catch (e) {
        console.warn('Plan job failed for', mo.ref, e.message);
      }
    }
  }
}

export default router;
