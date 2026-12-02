// Fulfillment rules — one source of truth for what goes in a box.
//
// The packer no longer ticks boxes. Everything below is derived from the order
// itself (vial prep + how it leaves here), and the result is rendered as an
// instruction sheet in Admin → Fulfillment and in the email/SMS that goes out.
//
// The rules:
//   • Lyophilized  -> do NOT reconstitute. Premixed -> reconstitute.
//   • Local pickup, premixed       -> kit = 4 syringes + 4 alcohol wipes.
//   • Anything the customer mixes  -> kit = 4 syringes, 4 wipes, 3 mL
//     (delivery, or pickup as powder)  reconstitution syringe, recon sticker,
//                                      3 mL BAC water.
//   • Every order gets an information sheet.
//   • Every box is sealed with a PeakFormBio sticker.
//
// Load this BEFORE fulfillment-assign.jsx.

(function () {
  'use strict';

  var KIT_LABEL = 'Accessory Kit';

  // count: how many per kit. Items with count > 1 multiply ("8 syringes");
  // single items repeat ("2× 3 mL BAC water") so sizes stay intact.
  var KIT_PREMIXED = [
    { count: 4, label: 'syringes' },
    { count: 4, label: 'alcohol wipes' },
  ];

  var KIT_SELF_MIX = KIT_PREMIXED.concat([
    { count: 1, label: '3 mL reconstitution syringe' },
    { count: 1, label: 'Reconstitution sticker' },
    { count: 1, label: '3 mL BAC water' },
  ]);

  function kitLine(entry, kits) {
    if (entry.count > 1) return (entry.count * kits) + ' ' + entry.label;
    return kits > 1 ? kits + '× ' + entry.label : entry.label;
  }

  var INFO_SHEET = 'Information sheet';
  var SEAL = 'Seal the box with a PeakFormBio sticker.';

  var PICKUP_SITES = [
    { re: /Pickup\s+San\s+Jose/i,      code: 'SJ', name: 'San Jose' },
    { re: /Pickup\s+Morgan\s+Hill/i,   code: 'MH', name: 'Morgan Hill' },
    { re: /Pickup\s+Mountain\s+View/i, code: 'MV', name: 'Mountain View' },
  ];

  function methodOf(order) {
    return String((order && order.shipping_method) || '');
  }

  // Premixed only when the order says so — everything else is powder.
  function prepOf(order) {
    return /premixed/i.test(methodOf(order)) ? 'Premixed' : 'Lyophilized';
  }

  // How the order leaves here: pickup at a site, local delivery, or shipped.
  function channelOf(order) {
    var sm = methodOf(order);
    for (var i = 0; i < PICKUP_SITES.length; i++) {
      if (PICKUP_SITES[i].re.test(sm)) {
        return { kind: 'pickup', code: PICKUP_SITES[i].code, name: PICKUP_SITES[i].name };
      }
    }
    if (/^Pickup/i.test(sm)) return { kind: 'pickup', code: '', name: '' };
    if (/Local\s+Delivery/i.test(sm)) return { kind: 'delivery', code: '', name: 'Local delivery' };
    return { kind: 'shipped', code: '', name: '' };
  }

  function isKitLine(label) {
    return /accessory\s*(kit|pack)/i.test(String(label || ''));
  }

  function qtyOf(order) {
    var q = parseInt((order && (order.quantity != null ? order.quantity : order.qty)) || 1, 10);
    return q > 0 ? q : 1;
  }

  function nameOf(order) {
    return String((order && (order.product || order.item)) || 'Item');
  }

  // Product lines on the order, kit lines excluded — the kit is spelled out
  // separately so the packer sees the contents, not just "1× Accessory Kit".
  function itemLines(orders) {
    return (orders || [])
      .filter(function (o) { return !isKitLine(nameOf(o)); })
      .map(function (o) { return qtyOf(o) + '× ' + nameOf(o); });
  }

  function kitCount(orders) {
    var n = 0;
    (orders || []).forEach(function (o) { if (isKitLine(nameOf(o))) n += qtyOf(o); });
    return n;
  }

  // The sheet. Everything the modal, the board and the email render comes from here.
  function build(orders) {
    orders = (orders || []).slice();
    var first = orders[0] || {};
    var prep = prepOf(first);
    var channel = channelOf(first);
    var reconstitute = prep === 'Premixed';

    // Premixed vials go out ready to use. Anything the customer mixes — shipped,
    // delivered, or picked up as powder — needs the mixing supplies too.
    var kits = kitCount(orders);
    var kitType = reconstitute ? 'premixed' : 'self-mix';
    var kitContents = (reconstitute ? KIT_PREMIXED : KIT_SELF_MIX).map(function (e) {
      return kitLine(e, Math.max(kits, 1));
    });

    var pack = itemLines(orders);
    if (kits > 0) kitContents.forEach(function (line) { pack.push(line); });
    pack.push(INFO_SHEET);

    var handoff;
    if (channel.kind === 'pickup') {
      handoff = {
        kind: 'pickup',
        label: channel.code ? ('Packed for pickup — ' + channel.name + ' (' + channel.code + ')')
                            : 'Packed for pickup',
        address: '',
      };
    } else if (channel.kind === 'delivery') {
      handoff = { kind: 'delivery', label: 'Local delivery', address: first.shipping_address || '' };
    } else {
      handoff = { kind: 'shipped', label: 'Shipped', address: first.shipping_address || '' };
    }

    return {
      prep: prep,
      reconstitute: reconstitute,
      channel: channel,
      items: itemLines(orders),
      kit: { count: kits, type: kitType, contents: kits > 0 ? kitContents : [] },
      pack: pack,
      handoff: handoff,
      seal: SEAL,
    };
  }

  // Flat text version — what the email and SMS send.
  function toText(sheet, extras) {
    extras = extras || {};
    var L = [];
    if (extras.orderRef) L.push('PeakFormBio order ' + extras.orderRef);
    if (extras.clientName) L.push('Client: ' + extras.clientName);
    if (extras.shippingMethod) L.push('Method: ' + extras.shippingMethod);
    L.push('');
    L.push('VIALS: ' + sheet.prep.toUpperCase() +
      (sheet.reconstitute ? ' — reconstitute before it goes out' : ' — do not reconstitute'));

    if (sheet.reconstitute && (extras.recon || []).length) {
      L.push('');
      L.push('Reconstitution:');
      (extras.recon || []).forEach(function (r) { L.push('- ' + r); });
    }
    (extras.reconMissing || []).forEach(function (r) {
      L.push('- ' + r + ': no calculator recommendation, check with Bryan');
    });
    if (sheet.reconstitute && (extras.reconSteps || []).length) {
      L.push('');
      L.push('How to reconstitute:');
      (extras.reconSteps || []).forEach(function (s, i) { L.push((i + 1) + '. ' + s); });
    }

    L.push('');
    L.push('PACK:');
    sheet.pack.forEach(function (p) { L.push('- ' + p); });

    L.push('');
    L.push(sheet.handoff.label.toUpperCase() + (sheet.handoff.address ? ':' : ''));
    if (sheet.handoff.address) L.push(sheet.handoff.address);

    L.push('');
    L.push(sheet.seal);

    if (extras.note) { L.push(''); L.push('Note: ' + extras.note); }
    return L.join('\n');
  }

  window.PFB_FULFILLMENT = {
    KIT_LABEL: KIT_LABEL,
    KIT_PREMIXED: KIT_PREMIXED,
    KIT_SELF_MIX: KIT_SELF_MIX,
    INFO_SHEET: INFO_SHEET,
    SEAL: SEAL,
    prepOf: prepOf,
    channelOf: channelOf,
    isKitLine: isKitLine,
    itemLines: itemLines,
    build: build,
    toText: toText,
  };
})();
