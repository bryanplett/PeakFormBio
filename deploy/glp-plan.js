// GLP 3-Month Plan
// ─────────────────────────────────────────────────────────────────────────────
// A reduced GLP (a product with a `was` price in Admin → Pricelist) is only
// sold at its reduced price on the 3-Month Plan: the client prepays three
// months, and one vial ships each month. Month to month is charged the full
// (`was`) price.
//
// Cart labels carry the price, like every other line in the store:
//   3-Month Plan    "Tirzepatide — 60mg · 3-Month Plan — $375"   (3 × $125)
//   Month to month  "Tirzepatide — 60mg — $199"                  (the was price)
// Each cart item also keeps `glpSale`, the store label it came from
// ("Tirzepatide — 60mg — $125"), so a line can switch between the two.
//
// To change the plan: edit PFB_GLP_PLAN below and redeploy.

window.PFB_GLP_PLAN = {
  months: 3,            // months prepaid on the plan
  shipPerMonth: 8,      // shipping per monthly shipment when shipped
  name: '3-Month Plan',
  daysBetween: 30,      // days between shipments, for the scheduled dates
};

(function () {
  var PLAN = window.PFB_GLP_PLAN;
  var GLP_RE = /\b(semaglutide|tirzepatide|retatrutide|cagrilintide)\b/i;
  var PRICE_RE = /\s*—\s*\$([\d,.]+)\s*$/;
  var PLAN_RE = new RegExp('^(.*?)\\s*·\\s*' + PLAN.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*—\\s*\\$([\\d,.]+)\\s*$', 'i');

  function money(n) {
    var r = Math.round(n * 100) / 100;
    return Number.isInteger(r) ? String(r) : r.toFixed(2);
  }
  function priceOf(label) {
    var m = String(label || '').match(PRICE_RE);
    return m ? parseFloat(m[1].replace(/,/g, '')) : NaN;
  }
  function baseOf(label) {
    return String(label || '').replace(PRICE_RE, '').trim();
  }

  // A store label that must be bought on the plan to get its price:
  // a GLP whose current price is below its was price.
  // Returns { base, sale, was, saleLabel } or null.
  window.pfbGlpSaleInfo = function (label) {
    if (!label || !GLP_RE.test(label) || PLAN_RE.test(label)) return null;
    var was = window.getWasPriceFor ? window.getWasPriceFor(label) : null;
    var sale = priceOf(label);
    if (!was || !(sale > 0) || !(was > sale)) return null;
    return { base: baseOf(label), sale: sale, was: was, saleLabel: label };
  };

  // The plan label for a store label ("… · 3-Month Plan — $375").
  window.pfbGlpPlanLabel = function (saleLabel) {
    var info = window.pfbGlpSaleInfo(saleLabel);
    if (!info) return null;
    return info.base + ' · ' + PLAN.name + ' — $' + money(info.sale * PLAN.months);
  };

  // The month-to-month label for a store label (full price).
  window.pfbGlpMonthlyLabel = function (saleLabel) {
    var info = window.pfbGlpSaleInfo(saleLabel);
    if (!info) return null;
    return info.base + ' — $' + money(info.was);
  };

  // Reads a plan label back. Returns
  // { base, months, perMonth, total, monthLabel } or null.
  // monthLabel is one month's vial at the plan price ("Tirzepatide — 60mg — $125"),
  // which is what each monthly shipment is saved as.
  window.pfbGlpPlanInfo = function (label) {
    var m = String(label || '').match(PLAN_RE);
    if (!m) return null;
    var total = parseFloat(m[2].replace(/,/g, ''));
    var perMonth = Math.round(total / PLAN.months * 100) / 100;
    return {
      base: m[1].trim(),
      months: PLAN.months,
      perMonth: perMonth,
      total: total,
      monthLabel: m[1].trim() + ' — $' + money(perMonth),
    };
  };

  // The product name for any GLP line (plan, monthly or store label), for
  // stock checks and accessory-kit lookups.
  window.pfbGlpBaseName = function (label) {
    var p = window.pfbGlpPlanInfo(label);
    return p ? p.base : baseOf(label);
  };

  // Ship-on date for month n (1-based) of a plan started today.
  window.pfbGlpShipDate = function (n, from) {
    var d = new Date(from || Date.now());
    d.setDate(d.getDate() + (n - 1) * PLAN.daysBetween);
    return d;
  };
})();
