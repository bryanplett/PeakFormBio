/* PeakForm Bio — uploaded product media (Admin → Catalog → Product Media).
   Product cards, info cards and COAs are uploaded per product and keyed by the
   product's base name ("BPC — 10 MG" → "bpc"). Pages load the index once; when it
   arrives a 'pfb-media-change' event fires so they can re-render.

   window.loadProductMedia(force?)   → Promise<index>
   window.getProductMedia(label)     → {
       photo:  url of a product card set to REPLACE the built-in photo (else null)
       info:   url of an info card set to REPLACE the generated spec card (else null)
       photos: [{url,label}]  extra product images ADDED to the gallery
       infos:  [{url,label}]  extra info cards ADDED to the gallery
       coas:   [{url,label,mime,filename}] }
   window.productMediaKey(label)     → the key a label resolves to
   window.useProductMedia()          → React hook: re-renders the caller when media loads/changes
*/
(function (global) {
  var byKey = {};
  var pending = null;

  function key(label) {
    var base = String(label || '').split(/\s*[—–]\s*/)[0];
    return base.toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function build(list) {
    var map = {};
    (list || []).forEach(function (m) {
      var e = map[m.key] || (map[m.key] = { photo: null, info: null, photos: [], infos: [], coas: [] });
      var item = { id: m.id, url: m.url, label: m.label, mime: m.mime, filename: m.filename };
      if (m.kind === 'coa') e.coas.push(item);
      else if (m.mode === 'replace' && !e[m.kind]) e[m.kind] = m.url;
      else (m.kind === 'photo' ? e.photos : e.infos).push(item);
    });
    return map;
  }

  global.productMediaKey = key;

  global.loadProductMedia = function (force) {
    if (pending && !force) return pending;
    // Admin screens (window.PFB_MEDIA_ADMIN) also need hidden COAs and their blur status.
    var tok = '';
    try { tok = global.PFB_MEDIA_ADMIN ? (localStorage.getItem('_pfb_token') || '') : ''; } catch (e) {}
    pending = fetch(tok ? '/api/admin/product-media' : '/api/public/product-media',
      { headers: tok ? { Accept: 'application/json', Authorization: 'Bearer ' + tok } : { Accept: 'application/json' }, cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : { media: [] }; })
      .catch(function () { return { media: [] }; })
      .then(function (d) {
        byKey = build(d && d.media);
        global.PFB_MEDIA_RAW = (d && d.media) || [];
        try { global.dispatchEvent(new CustomEvent('pfb-media-change')); } catch (e) {}
        return byKey;
      });
    return pending;
  };

  global.getProductMedia = function (label) {
    var k = key(label);
    return byKey[k] || { photo: null, info: null, photos: [], infos: [], coas: [] };
  };

  global.useProductMedia = function () {
    var R = global.React;
    var st = R.useState(0);
    R.useEffect(function () {
      var f = function () { st[1](function (n) { return n + 1; }); };
      global.addEventListener('pfb-media-change', f);
      return function () { global.removeEventListener('pfb-media-change', f); };
    }, []);
    return st[0];
  };

  if (typeof fetch === 'function' && !global.PFB_MEDIA_NO_AUTOLOAD) global.loadProductMedia();
})(window);
