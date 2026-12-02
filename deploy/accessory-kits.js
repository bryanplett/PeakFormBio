// Which products come with an accessory kit.
//
// There is now ONE kit — "Accessory Kit". What's inside depends on how the
// order goes out, not on which product it is (see fulfillment-rules.js):
//   - Local pickup, premixed -> 4 syringes + 4 alcohol wipes
//   - Anything the customer mixes themselves (shipped, delivered, or picked up
//     as powder) -> 4 syringes, 4 wipes, 3 mL reconstitution syringe,
//     reconstitution sticker, 3 mL BAC water
//
// The list below is only "does this product get a kit" — the old 01/02/03/04
// pack numbers are retired.

window.ACCESSORY_KIT_LABEL = 'Accessory Kit';

// Product name (lowercase, no price) -> gets a kit.
window.ACCESSORY_KIT_MAP = {
 "ara-290 — 10mg": true,
 "dsip — 10mg": true,
 "dsip — 15mg": true,
 "selank — 10mg": true,
 "selank — 30mg": true,
 "semax — 10mg": true,
 "semax — 30mg": true,
 "semax-selank blend — 20mg": true,
 "bpc — 10mg": true,
 "btk — 30mg": true,
 "cartalax — 10mg": true,
 "cjc 1295 dac — 5mg": true,
 "cjc-1295 + ipamorelin — 5+5mg": true,
 "cjc-1295 + ipamorelin no dac — 10+10mg": true,
 "ghrp-2 — 10mg": true,
 "ghrp-6 — 10mg": true,
 "glow — 70mg": true,
 "hair growth helper — 10iu": true,
 "hair growth helper — 36iu": true,
 "igf lr3 — 1mg": true,
 "ipamorelin — 10mg": true,
 "klow — 80mg": true,
 "tb-500 — 10mg": true,
 "tesamorelin — 10mg": true,
 "wolverine — 10mg": true,
 "wolverine — 20mg": true,
 "hcg — 10000iu": true,
 "hcg — 5000iu": true,
 "pt-141 — 10mg": true,
 "epithalon — 50mg": true,
 "mito magic — 120mg": true,
 "mots-c — 10mg": true,
 "mots-c — 40mg": true,
 "nad+ — 1000mg": true,
 "nad+ — 500mg": true,
 "ss-31 — 50mg": true,
 "thymosin alpha 1 — 10mg": true,
 "5 amino — 50mg": true,
 "cagrilintide — 10mg": true,
 "retatrutide — 10mg": true,
 "retatrutide — 12mg": true,
 "retatrutide — 15mg": true,
 "retatrutide — 20mg": true,
 "retatrutide — 30mg": true,
 "retatrutide — 40mg": true,
 "retatrutide — 5mg": true,
 "retatrutide — 60mg": true,
 "semaglutide — 10mg": true,
 "semaglutide — 15mg": true,
 "tirzepatide — 10mg": true,
 "tirzepatide — 20mg": true,
 "tirzepatide — 30mg": true,
 "tirzepatide — 40mg": true,
 "tirzepatide — 60mg": true,
 "ghk-cu — 100mg": true,
 "ghk-cu — 50mg": true,
 "kpv — 10mg": true,
 "kpv — 30mg": true,
 "melanotan 1 — 10mg": true,
 "l-carnitine": true,
 "lipo-c fatblaster": true,
 "b12": true,
 "glutathione — 1200mg": true,
 "lipo-c": true,
 "supershred": true
};

// Retired pack names. Kept so stored pricelists and old carts can be cleaned up.
window.ACCESSORY_PACK_LEGACY_NAMES = [
  'Accessory Pack \u2014 01',
  'Accessory Pack \u2014 02',
  'Accessory Pack \u2014 03',
  'Accessory Pack \u2014 04',
];

// Shown to the customer when the kit is auto-added. It covers both cases on
// purpose: at add-to-cart time we don't know yet how they'll receive it.
window.ACCESSORY_KIT_SUMMARY =
  '4 syringes and 4 alcohol wipes \u2014 plus a 3 mL reconstitution syringe, a recon sticker ' +
  'and 3 mL BAC water on anything you reconstitute yourself';

window.getAccessoryKitFor = function (label) {
  var base = String(label || '').replace(/\s*\u2014\s*\$[\d,.]+\s*$/, '').trim().toLowerCase();
  return window.ACCESSORY_KIT_MAP[base] ? window.ACCESSORY_KIT_LABEL : null;
};
