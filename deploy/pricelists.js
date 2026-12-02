// Shared pricelists for both Admin (reference) and ClientPortal (order form).
// Two pricelists: 'standard' (default — retail clients) and 'wholesale'
// (discounted — for resellers / VIP / bulk buyers).
//
// To change a price: edit the number next to the product name and redeploy.
// To add a product: add it to BOTH pricelists with the appropriate price.
// To rename a pricelist: change the `name` field — but DO NOT change the
// key (e.g. 'standard') because that's what's stored on each client row.

window.PRICELISTS = {
  wholesale: {
    name: 'Wholesale',
    description: 'Discounted pricing — for resellers, VIPs, or bulk buyers.',
    products: [
      { name: 'Nutrition Plan — 1 Month',                       price: 195, category: 'Programs / Services' },
      { name: 'Workout Plan — 12 weeks',                        price: 150, category: 'Programs / Services' },
      { name: 'Nutrition / Workout / Hormone Bundle — 1 Month', price: 395, category: 'Programs / Services', public: false },
      { name: 'Selank — 10mg',         price:  50, category: 'Cognitive / Mood / Sleep' },
      { name: 'Semax — 10mg',          price:  50, category: 'Cognitive / Mood / Sleep' },
      { name: 'Semax-Selank Blend — 10mg', price:  65, category: 'Cognitive / Mood / Sleep' },
      { name: 'KPV — 10mg',            price:  45, category: 'Skin / Beauty / Anti-Aging' },
      { name: 'DSIP — 10mg',           price:  55, category: 'Cognitive / Mood / Sleep' },
      { name: 'SS-31 — 10mg',          price:  65, category: 'Longevity / Cellular Health / Mitochondrial' },
      { name: 'SS-31 — 30mg',          price: 110, category: 'Longevity / Cellular Health / Mitochondrial' },
      { name: 'CJC 1295 DAC — 5mg',    price:  45, category: 'Growth Hormone / Recovery / Muscle' },
      { name: 'BPC — 10mg',            price:  65, category: 'Growth Hormone / Recovery / Muscle' },
      { name: '5 Amino — 50mg',        price:  85, category: 'Metabolic / Weight Management' },
      { name: 'SNAP-8 — 8mg',          price:  40, category: 'Skin / Beauty / Anti-Aging' },
      { name: 'TB-500 — 10mg',         price:  70, category: 'Growth Hormone / Recovery / Muscle' },
      { name: 'PT-141 — 10mg',         price:  45, category: 'Hormonal / Sexual Wellness' },
      { name: 'Mito Magic — 120mg',    price:  65, category: 'Longevity / Cellular Health / Mitochondrial' },
      { name: 'MOTS-c — 10mg',         price:  40, category: 'Longevity / Cellular Health / Mitochondrial' },
      { name: 'MOTS-c — 40mg',         price: 110, category: 'Longevity / Cellular Health / Mitochondrial' },
      { name: 'Epithalon — 50mg',      price:  85, category: 'Longevity / Cellular Health / Mitochondrial' },
      { name: 'GHRP-2 — 10mg',         price:  40, category: 'Growth Hormone / Recovery / Muscle' },
      { name: 'GHRP-6 — 10mg',         price:  40, category: 'Growth Hormone / Recovery / Muscle' },
      { name: 'HCG — 5000IU',          price:  55, category: 'Hormonal / Sexual Wellness' },
      { name: 'CJC-1295 + Ipamorelin — 5+5mg', price:  65, category: 'Growth Hormone / Recovery / Muscle' },
      { name: 'Ipamorelin — 10mg',     price:  50, category: 'Growth Hormone / Recovery / Muscle' },
      { name: 'IGF LR3 — 1mg',         price:  85, category: 'Growth Hormone / Recovery / Muscle' },
      { name: 'Cagrilintide — 10mg',   price:  95, category: 'Metabolic / Weight Management', public: false },
      { name: 'KLOW — 80mg',           price: 100, category: 'Growth Hormone / Recovery / Muscle' },
      { name: 'NAD+ — 1000mg',         price:  75, category: 'Longevity / Cellular Health / Mitochondrial' },
      { name: 'Glutathione — 1200mg',  price:  55, category: 'Wellness' },
      { name: 'Tesamorelin — 10mg',    price:  75, category: 'Growth Hormone / Recovery / Muscle' },
      { name: 'Wolverine — 10mg',      price:  65, category: 'Growth Hormone / Recovery / Muscle' },
      { name: 'GHK-Cu — 50mg',         price:  35, category: 'Skin / Beauty / Anti-Aging' },
      { name: 'HGH — 10IU',            price:  45, category: 'Growth Hormone / Recovery / Muscle', public: false },
      { name: 'HGH — 36IU',            price:  85, category: 'Growth Hormone / Recovery / Muscle', public: false },
      { name: 'Lipo-C',                price:  55, category: 'Wellness' },
      { name: 'Supershred',            price:  55, category: 'Wellness' },
      { name: 'B12',                   price:  35, category: 'Wellness' },
      { name: 'L-Carnitine',           price:  55, category: 'Metabolic / Weight Management' },
      { name: 'Semaglutide — 10mg',    price:  95, category: 'Metabolic / Weight Management', public: false },
      { name: 'Semaglutide — 15mg',    price: 115, category: 'Metabolic / Weight Management', public: false },
      { name: 'Tirzepatide — 10mg',    price:  90, category: 'Metabolic / Weight Management', public: false },
      { name: 'Tirzepatide — 20mg',    price: 120, category: 'Metabolic / Weight Management', public: false },
      { name: 'Tirzepatide — 30mg',    price: 140, category: 'Metabolic / Weight Management', public: false },
      { name: 'Tirzepatide — 40mg',    price: 155, category: 'Metabolic / Weight Management', public: false },
      { name: 'Tirzepatide — 60mg',    price: 175, category: 'Metabolic / Weight Management', public: false },
      { name: 'Retatrutide — 10mg',    price: 100, category: 'Metabolic / Weight Management', public: false },
      { name: 'Retatrutide — 15mg',    price: 120, category: 'Metabolic / Weight Management', public: false },
      { name: 'Retatrutide — 20mg',    price: 125, category: 'Metabolic / Weight Management', public: false },
      { name: 'Retatrutide — 30mg',    price: 150, category: 'Metabolic / Weight Management', public: false },
      { name: 'Retatrutide — 60mg',    price: 195, category: 'Metabolic / Weight Management', public: false },
      { name: 'BAC Water — 10mL',        price:  10, category: 'Accessories', public: false },
      { name: 'Accessory Kit',           price:   5, category: 'Accessories', public: false },
      { name: 'V2 Reusable Research Peptide Pen Injector', price: 25, category: 'Accessories', public: false },
      { name: 'Disposable Peptide Pen | Adjustable 0–60 Unit Dial', price: 10, category: 'Accessories', public: false },
      { name: 'Trenergy Caffeine Pouches, Watermelon, 100mg (20 Pouches)', price: 7, category: 'Supplements', public: false },
    ],
  },

};

// Helper used by ClientPortal: get the right product list for a client.
// Falls back to 'wholesale' if pricelist is missing or unknown.
window.getPricelist = function(key) {
  return window.PRICELISTS[key] || window.PRICELISTS.wholesale;
};

// Helper: flat list of "Name — $price" strings, for the simple <select> dropdown.
window.getPricelistAsLabels = function(key) {
  const pl = window.getPricelist(key);
  return pl.products.map(p => `${p.name} — $${p.price}`);
};

// ─── Sale ("was") prices ─────────────────────────────────────────────────────
// A product may carry an optional `was`: what it cost before a reduction, set
// per product in Admin → Pricelist. When `was` is higher than the current
// price the store shows both, and coupons skip that line — an already reduced
// item isn't discounted twice.
//
// Takes a cart/store label ("Retatrutide — 10mg — $125") and returns the old
// price as a number, or null when the product isn't reduced.
window.getWasPriceFor = function (label, key) {
  const text = String(label || '');
  const m = text.match(/\$([\d,.]+)\s*$/);
  const now = m ? parseFloat(m[1].replace(/,/g, '')) : NaN;
  const name = text.replace(/\s*—\s*\$[\d,.]+\s*$/, '').trim().toLowerCase();
  if (!name) return null;
  const lists = window.PRICELISTS || {};
  const tiers = (key && lists[key]) ? [lists[key]] : Object.keys(lists).map(k => lists[k]);
  for (let i = 0; i < tiers.length; i++) {
    const p = ((tiers[i] || {}).products || []).find(
      x => x && String(x.name).trim().toLowerCase() === name);
    if (p && p.was != null && p.was !== '') {
      const was = Number(p.was);
      // Only a genuine reduction counts: a stale `was` at or below the current
      // price shows nothing and keeps coupons working.
      if (was > 0 && (isNaN(now) || was > now)) return was;
    }
  }
  return null;
};

// True when a label is on sale — used to keep coupons off reduced items.
window.isReducedLabel = function (label, key) {
  return window.getWasPriceFor(label, key) != null;
};

// Convenience: list of pricelist keys + names for dropdowns.
window.getPricelistOptions = function() {
  return Object.entries(window.PRICELISTS).filter(([k]) => k !== 'telegram').map(([key, pl]) => ({
    value: key, label: pl.name,
  }));
};

// ─── Runtime (DB-backed) pricelist ───────────────────────────────────────────
// The object above (window.PRICELISTS) is the BAKED-IN default that ships with
// the code. The admin can override it at runtime by editing the pricelist in
// Admin → Pricelist, which saves to the `app_settings` table (key='pricelist').
//
// On load, both Admin and ClientPortal call window.loadPricelists(sb). If an
// admin-saved version exists in the DB it replaces window.PRICELISTS (so every
// helper above automatically returns the live prices); otherwise the baked-in
// defaults are used. This mirrors how payment methods work (app_settings /
// key='payment_methods'), so it needs the same 2026_app_settings.sql table.

// Frozen deep-copy of the shipped defaults, so "Reset to defaults" in the editor
// and the fallback path always have a clean copy to return to.
window.PRICELISTS_DEFAULT = JSON.parse(JSON.stringify(window.PRICELISTS));

// Products added after the pricelist was first saved in Admin. Each is added
// once to every tier that doesn't have it; the marker stops it coming back if
// you later delete it in Admin → Pricelist.
const _NEW_DEFAULT_PRODUCTS = [
  { mark: 'pens_v1', products: [
    { name: 'V2 Reusable Research Peptide Pen Injector', price: 25, category: 'Accessories', public: false },
    { name: 'Disposable Peptide Pen | Adjustable 0–60 Unit Dial', price: 10, category: 'Accessories', public: false },
  ] },
  { mark: 'trenergy_v1', products: [
    { name: 'Trenergy Caffeine Pouches, Watermelon, 100mg (20 Pouches)', price: 7, category: 'Supplements', public: false },
  ] },
];
// One-time fixes to pricelists already saved in Admin: rename a product (prices
// and overrides ride along) and retire ones that no longer exist. Marked the
// same way as _NEW_DEFAULT_PRODUCTS so a deliberate re-add isn't undone.
const _PRODUCT_MIGRATIONS = [
  {
    mark: 'accessory_kit_v1',
    rename: { 'Accessory Pack — 01': 'Accessory Kit' },
    retire: ['Accessory Pack — 02', 'Accessory Pack — 03', 'Accessory Pack — 04'],
    ensure: { name: 'Accessory Kit', price: 5, category: 'Accessories', public: false },
  },
];
function _applyProductMigrations(v) {
  Object.keys(v).forEach(k => {
    const tier = v[k];
    if (!tier || !Array.isArray(tier.products)) return;
    tier._migrated = tier._migrated || [];
    _PRODUCT_MIGRATIONS.forEach(m => {
      if (tier._migrated.includes(m.mark)) return;
      if (m.rename) {
        tier.products.forEach(p => {
          if (p && m.rename[p.name] && !tier.products.some(q => q && q.name === m.rename[p.name])) {
            p.name = m.rename[p.name];
          }
        });
      }
      if (m.retire) {
        const gone = new Set(m.retire);
        // A renamed entry may leave a duplicate behind; drop retired names only.
        tier.products = tier.products.filter(p => !(p && gone.has(p.name)));
      }
      if (m.ensure && !tier.products.some(p => p && p.name === m.ensure.name)) {
        tier.products.push({ ...m.ensure });
      }
      tier._migrated.push(m.mark);
    });
  });
  return v;
}

function _addNewDefaultProducts(v) {
  Object.keys(v).forEach(k => {
    const tier = v[k];
    if (!tier || !Array.isArray(tier.products)) return;
    tier._added = tier._added || [];
    _NEW_DEFAULT_PRODUCTS.forEach(batch => {
      if (tier._added.includes(batch.mark)) return;
      batch.products.forEach(np => {
        if (!tier.products.some(p => p && p.name === np.name)) tier.products.push({ ...np });
      });
      tier._added.push(batch.mark);
    });
  });
  return v;
}

// Basic shape check so a malformed/empty DB row never blanks out the catalog.
function _validPricelists(v) {
  if (!v || typeof v !== 'object') return false;
  return Object.keys(v).some(k =>
    v[k] && Array.isArray(v[k].products) && v[k].products.length > 0);
}

// Load the admin-saved pricelist from the DB and make it the active one.
// Returns the active pricelists object (DB version if present, else defaults).
// Never throws — on any error it leaves the baked-in defaults in place.
window.loadPricelists = async function(sb) {
  if (!sb) return window.PRICELISTS;
  try {
    const { data, error } = await sb.from('app_settings')
      .select('*').eq('key', 'pricelist').maybeSingle();
    if (error || !data || !_validPricelists(data.value)) return window.PRICELISTS;
    // Replace the active object IN PLACE-style (reassign) so all helpers that
    // read window.PRICELISTS pick up the live version immediately.
    const _v = { ...data.value }; delete _v.telegram; // Telegram tier retired
    window.PRICELISTS = _applyProductMigrations(_addNewDefaultProducts(_v));
    if (window.applyProductCategories) window.applyProductCategories(window.PRICELISTS);
    return window.PRICELISTS;
  } catch (_err) {
    return window.PRICELISTS;
  }
};

// Persist an edited pricelists object to the DB (admin only). Also updates the
// in-memory copy so the rest of the page reflects the change without a reload.
// Returns { error } — null on success.
window.savePricelists = async function(sb, pricelists) {
  if (!sb) return { error: { message: 'No backend connection.' } };
  if (!_validPricelists(pricelists)) {
    return { error: { message: 'Pricelist looks empty — every tier needs at least one product.' } };
  }
  const res = await sb.from('app_settings')
    .upsert({ key: 'pricelist', value: pricelists, updated_at: new Date().toISOString() }, { onConflict: 'key' })
    .select().single();
  if (!res.error) window.PRICELISTS = pricelists;
  return { error: res.error || null };
};

// ─── Pickup location settings ─────────────────────────────────────────────────
// A single app_settings row (key='pickup_settings') controls which pickup
// locations are offered at checkout. San Jose and Morgan Hill are toggles only
// (their address/hours copy is fixed in ClientPortal.html); Mountain View is
// fully admin-authored since it has no built-in copy yet.
window.PICKUP_SETTINGS_DEFAULT = {
  sanJose: true,
  morganHill: true,
  mountainView: { enabled: false, address: '', hours: '', ackText: '' },
};

window.loadPickupSettings = async (sb) => {
  if (!sb) return window.PICKUP_SETTINGS_DEFAULT;
  try {
    const { data, error } = await sb.from('app_settings')
      .select('*').eq('key', 'pickup_settings').maybeSingle();
    if (error || !data || !data.value) return window.PICKUP_SETTINGS_DEFAULT;
    return Object.assign({}, window.PICKUP_SETTINGS_DEFAULT, data.value, {
      mountainView: Object.assign({}, window.PICKUP_SETTINGS_DEFAULT.mountainView, data.value.mountainView || {}),
    });
  } catch (e) {
    return window.PICKUP_SETTINGS_DEFAULT;
  }
};

window.savePickupSettings = async (sb, settings) => {
  if (!sb) return { error: { message: 'No backend connection.' } };
  const res = await sb.from('app_settings')
    .upsert({ key: 'pickup_settings', value: settings, updated_at: new Date().toISOString() }, { onConflict: 'key' })
    .select().single();
  return res;
};

// ─── Per-client price overrides ──────────────────────────────────────────────
// A single app_settings row (key='price_overrides') holds a map of
//   { [clientId]: { [productName]: priceNumber } }
// When a client has an override for a product, that price wins over their tier
// price. Stored admin-write-only; read by the portal to price that client's
// catalog. Falls back to {} (no overrides) when the row is absent.
window.PRICE_OVERRIDES = {};

window.loadPriceOverrides = async function(sb) {
  if (!sb) return window.PRICE_OVERRIDES;
  try {
    const { data, error } = await sb.from('app_settings')
      .select('*').eq('key', 'price_overrides').maybeSingle();
    if (error || !data || !data.value || typeof data.value !== 'object') return window.PRICE_OVERRIDES;
    window.PRICE_OVERRIDES = data.value;
    return window.PRICE_OVERRIDES;
  } catch (_err) {
    return window.PRICE_OVERRIDES;
  }
};

window.savePriceOverrides = async function(sb, overrides) {
  if (!sb) return { error: { message: 'No backend connection.' } };
  const clean = overrides && typeof overrides === 'object' ? overrides : {};
  const res = await sb.from('app_settings')
    .upsert({ key: 'price_overrides', value: clean, updated_at: new Date().toISOString() }, { onConflict: 'key' })
    .select().single();
  if (!res.error) window.PRICE_OVERRIDES = clean;
  return { error: res.error || null };
};

// The base (tier) price for a product, ignoring overrides. Null if not in tier.
window.getBasePrice = function(tierKey, productName) {
  const pl = window.getPricelist(tierKey);
  const p = (pl.products || []).find(x => x.name === productName);
  return p ? p.price : null;
};

// The effective price for a specific client: their override if present, else
// their tier price. Null if the product isn't on their tier.
window.getClientPrice = function(clientId, tierKey, productName) {
  const ov = window.PRICE_OVERRIDES[clientId];
  if (ov && ov[productName] != null && !isNaN(Number(ov[productName]))) return Number(ov[productName]);
  return window.getBasePrice(tierKey, productName);
};

// Labels ("Name — $price") for a client, applying their overrides. Used by the
// portal so the cart, totals, and saved order all reflect the custom prices.
window.getPricelistAsLabelsForClient = function(clientId, tierKey) {
  const pl = window.getPricelist(tierKey);
  return pl.products.map(p => {
    const price = window.getClientPrice(clientId, tierKey, p.name);
    return `${p.name} — $${price}`;
  });
};
