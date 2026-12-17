// product-media-manager.jsx — Admin → Catalog → Product Media
// One row per pricelist product. Open a row to upload that product's:
//   • Product card  — the photo on the store card / product page
//   • Info card     — the card in the product page gallery (the white spec card today)
//   • COAs          — certificates of analysis (PDF or image), as many as needed
// Every photo / info card upload is either ADDED to the gallery (nothing else
// changes) or set to REPLACE the current one; that choice can be flipped later.
// Files are stored by the backend in Postgres (routes/product-media.js).
// Exports: window.ProductMediaManager

(function (global) {
  const BLUE = '#2997ff';
  global.PFB_MEDIA_ADMIN = true;     // product-media.js then loads hidden COAs + blur status too
  const tok = () => localStorage.getItem('_pfb_token') || '';
  const keyOf = (label) => (global.productMediaKey ? global.productMediaKey(label) : String(label || '').toLowerCase().trim());

  // Built-in photo only (ignores uploads), so the page can show what an upload would replace.
  const builtInPhoto = (label) => {
    const list = global.PFB_PRODUCT_PHOTOS || [];
    const lower = String(label || '').toLowerCase();
    let best = null;
    list.forEach(p => { if (lower.includes(p.match) && (!best || p.match.length > best.match.length)) best = p; });
    return best ? best.src : null;
  };

  // Every pricelist product, grouped by base name → { key, base, category, strengths[] }
  function pricelistProducts() {
    const PL = global.PRICELISTS || {};
    const map = {};
    Object.values(PL).forEach(t => (t.products || []).forEach(p => {
      const sp = global.splitProductName ? global.splitProductName(p.name) : { base: String(p.name || '').split(/[—–]/)[0].trim(), strength: '' };
      const k = keyOf(sp.base);
      if (!k) return;
      if (!map[k]) map[k] = { key: k, base: sp.base, category: p.category || '', strengths: [] };
      if (sp.strength && !map[k].strengths.includes(sp.strength)) map[k].strengths.push(sp.strength);
    }));
    return Object.values(map).sort((a, b) => a.base.localeCompare(b.base));
  }

  const api = async (method, url, body) => {
    const opts = { method, headers: { Authorization: 'Bearer ' + tok() } };
    if (body instanceof FormData) opts.body = body;
    else if (body) { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
    const r = await fetch(url, opts);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.message || ('Upload failed (' + r.status + ')'));
    return d;
  };

  const pill = (text, color) => (
    <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 9px', borderRadius: 980, whiteSpace: 'nowrap',
      color, background: color + '1f', border: '1px solid ' + color + '55' }}>{text}</span>
  );

  // ── Drop zone ────────────────────────────────────────────────────────────
  const DropZone = ({ accept, hint, onFiles, busy, multiple }) => {
    const [over, setOver] = React.useState(false);
    const ref = React.useRef(null);
    return (
      <div role="button" tabIndex={0}
        onClick={() => !busy && ref.current && ref.current.click()}
        onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && ref.current) { e.preventDefault(); ref.current.click(); } }}
        onDragOver={e => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); if (!busy && e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]); }}
        style={{ border: `1.5px dashed ${over ? BLUE : 'rgba(255,255,255,0.22)'}`, background: over ? 'rgba(41,151,255,0.08)' : 'rgba(255,255,255,0.02)',
          borderRadius: 12, padding: '16px 12px', textAlign: 'center', cursor: busy ? 'wait' : 'pointer', transition: 'all .15s' }}>
        <input ref={ref} type="file" accept={accept} multiple={!!multiple} style={{ display: 'none' }}
          onChange={e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) onFiles(f); }} />
        <div style={{ fontSize: 14, fontWeight: 600, color: busy ? 'rgba(255,255,255,0.5)' : '#f5f5f7' }}>
          {busy ? 'Uploading…' : 'Drop file here or click to choose'}
        </div>
        <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.45)', marginTop: 4 }}>{hint}</div>
      </div>
    );
  };

  // ── COA blur: status line ────────────────────────────────────────────────
  const BlurStatus = ({ m, onEdit, onAuto, onOriginal, busy }) => {
    const b = m.blur || { status: 'pending' };
    const link = { fontSize: 12, color: BLUE, background: 'none', border: 0, padding: 0, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' };
    let tone = BLUE, text = 'Blurring…', note = 'Hidden from the site until the blur is done.';
    if (b.status === 'done' && (b.auto > 0 || b.manual)) {
      tone = '#30d158';
      text = b.manual ? 'Blurred · edited by you' : 'Client name blurred';
      note = 'Live. Check it once: open Edit blur and look for anything that was missed.';
    } else if (b.status === 'done') {
      tone = '#ff9f0a'; text = 'Client name not found';
      note = 'Live, but no client name was detected. Open Edit blur and mark it by hand.';
    } else if (b.status === 'failed') {
      tone = '#ff6961'; text = 'Blur failed · hidden';
      note = /password/i.test(b.note || '')
        ? 'This PDF is password-protected, so it can’t be blurred. It stays off the site. Upload an unlocked copy with Replace file.'
        : 'Couldn’t read this file (it may be damaged or an unusual format). It stays off the site. Try Replace file with a PDF, PNG or JPG.';
    }
    return (
      <div style={{ flexBasis: '100%', display: 'grid', gap: 4, paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.07)' }}>
        <div>{pill(text, tone)}</div>
        <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.5)', lineHeight: 1.4 }}>{note}</div>
        <div style={{ display: 'flex', gap: '4px 14px', flexWrap: 'wrap' }}>
          <button type="button" style={link} disabled={busy} onClick={onEdit}>Edit blur</button>
          <button type="button" style={link} disabled={busy} onClick={onAuto} title="Finds the client name again; areas you drew are kept">Redo automatic blur</button>
          <button type="button" style={link} disabled={busy} onClick={onOriginal}>View original</button>
        </div>
      </div>
    );
  };

  // ── COA blur editor ──────────────────────────────────────────────────────
  // Shows the ORIGINAL pages with every blur area on top (frosted, so you see
  // the effect). Drag on a page to add an area; × removes one. Save re-renders
  // the public copy from the original with exactly these areas.
  const BlurEditor = ({ m, product, onClose, onSaved }) => {
    const [pages, setPages] = React.useState(null);
    const [boxes, setBoxes] = React.useState([]);
    const [err, setErr] = React.useState('');
    const [saving, setSaving] = React.useState(false);
    const [drawMode, setDrawMode] = React.useState(false);
    const [draft, setDraft] = React.useState(null);
    const start = React.useRef(null);
    React.useEffect(() => {
      api('GET', '/api/admin/coa/' + m.id + '/pages')
        .then(d => { setPages(d.pages); setBoxes(d.boxes || []); })
        .catch(e => setErr(e.message));
      const esc = (e) => { if (e.key === 'Escape') onClose(); };
      document.addEventListener('keydown', esc);
      const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
      return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = prev; };
    }, []);

    const rel = (e, el) => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) };
    };
    const down = (page) => (e) => {
      if (e.target.closest('[data-box]')) return;
      if (e.pointerType !== 'mouse' && !drawMode) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      const p = rel(e, e.currentTarget);
      start.current = { page, ...p };
      setDraft({ page, x: p.x, y: p.y, w: 0, h: 0 });
    };
    const move = (e) => {
      if (!start.current) return;
      const p = rel(e, e.currentTarget), s = start.current;
      setDraft({ page: s.page, x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) });
    };
    const up = () => {
      if (draft && draft.w > 0.006 && draft.h > 0.004) setBoxes(bs => [...bs, { ...draft, kind: 'manual', auto: false }]);
      start.current = null; setDraft(null);
    };
    const save = async () => {
      setSaving(true); setErr('');
      try { await api('PUT', '/api/admin/coa/' + m.id + '/blur', { boxes }); onSaved('Blur saved and published'); }
      catch (e) { setErr(e.message); setSaving(false); }
    };
    const frost = { position: 'absolute', backdropFilter: 'blur(7px)', WebkitBackdropFilter: 'blur(7px)', background: 'rgba(41,151,255,0.10)', border: '1.5px solid ' + BLUE, borderRadius: 3 };
    const btn = { background: 'rgba(255,255,255,0.06)', color: '#f5f5f7', border: '1px solid rgba(255,255,255,0.16)', borderRadius: 980, padding: '8px 14px', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' };

    return ReactDOM.createPortal(
      <div role="dialog" aria-modal="true" aria-label="Edit COA blur" style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.86)', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '12px 16px', background: '#111113', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>Blur areas · {product}{m.label ? ' · ' + m.label : ''}</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.55)' }}>
              Showing the original with blur areas on top. Drag on the page to add one{drawMode ? '' : ' (on a phone, turn on Draw first)'}; tap × to remove one.
            </div>
          </div>
          <button type="button" style={{ ...btn, ...(drawMode ? { background: BLUE, borderColor: BLUE } : {}) }} onClick={() => setDrawMode(d => !d)} aria-pressed={drawMode}>✎ Draw</button>
          <button type="button" style={btn} onClick={() => setBoxes(bs => bs.filter(b => !b.auto))} title="Remove every automatic area, keep yours">Clear automatic</button>
          <button type="button" style={btn} onClick={onClose}>Cancel</button>
          <button type="button" className="btn-blue" disabled={saving || !pages} onClick={save} style={{ padding: '8px 18px', fontSize: 13, opacity: saving ? 0.6 : 1 }}>
            {saving ? 'Saving…' : `Save & publish (${boxes.length})`}
          </button>
        </div>
        {err && <div role="alert" style={{ padding: '8px 16px', background: 'rgba(255,105,97,0.14)', color: '#ff8a80', fontSize: 13 }}>{err}</div>}
        <div style={{ flex: 1, overflow: 'auto', padding: 16 }}>
          {!pages && !err && <div style={{ color: 'rgba(255,255,255,0.6)', padding: 20 }}>Loading pages…</div>}
          {pages && pages.map((pg, i) => (
            <div key={i} style={{ maxWidth: 900, margin: '0 auto 18px' }}>
              {pages.length > 1 && <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>Page {i + 1} of {pages.length}</div>}
              <div onPointerDown={down(i)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
                style={{ position: 'relative', background: '#fff', lineHeight: 0, userSelect: 'none', cursor: 'crosshair', touchAction: drawMode ? 'none' : 'pan-y' }}>
                <img src={'data:image/png;base64,' + pg.png} alt={'Page ' + (i + 1) + ' of the original COA'} draggable={false} style={{ width: '100%', height: 'auto', display: 'block' }} />
                {boxes.map((b, bi) => b.page === i && (
                  <div key={bi} data-box style={{ ...frost, left: (b.x * 100) + '%', top: (b.y * 100) + '%', width: (b.w * 100) + '%', height: (b.h * 100) + '%',
                    borderStyle: b.auto ? 'solid' : 'dashed' }}>
                    <button type="button" aria-label="Remove this blur area" onClick={() => setBoxes(bs => bs.filter((_, k) => k !== bi))}
                      style={{ position: 'absolute', top: -11, right: -11, width: 22, height: 22, borderRadius: '50%', border: 0, background: '#ff453a', color: '#fff', fontSize: 14, lineHeight: '22px', cursor: 'pointer', padding: 0 }}>×</button>
                  </div>
                ))}
                {draft && draft.page === i && <div style={{ ...frost, left: (draft.x * 100) + '%', top: (draft.y * 100) + '%', width: (draft.w * 100) + '%', height: (draft.h * 100) + '%', borderStyle: 'dashed' }} />}
              </div>
            </div>
          ))}
        </div>
      </div>,
      document.body
    );
  };

  // ── One uploaded file ────────────────────────────────────────────────────
  const MediaItem = ({ m, kind, onChanged, setMsg, product }) => {
    const [busy, setBusy] = React.useState(false);
    const [editing, setEditing] = React.useState(false);
    const coaLive = kind !== 'coa' || (m.blur && m.blur.status === 'done');
    const viewOriginal = async () => {
      const w = window.open('', '_blank');
      try {
        const r = await fetch('/api/admin/coa/' + m.id + '/original', { headers: { Authorization: 'Bearer ' + tok() } });
        if (!r.ok) throw new Error('Could not load the original (' + r.status + ')');
        const url = URL.createObjectURL(await r.blob());
        if (w) w.location = url; else window.location = url;
      } catch (e) { if (w) w.close(); setMsg(e.message); }
    };
    const [label, setLabel] = React.useState(m.label || '');
    const fileRef = React.useRef(null);
    const pdf = /pdf/i.test(m.mime);
    const run = async (fn, ok) => {
      setBusy(true);
      try { await fn(); setMsg('✓ ' + ok); await onChanged(); }
      catch (e) { setMsg(e.message); }
      setBusy(false);
    };
    const swapFile = (f) => run(async () => {
      const fd = new FormData();
      fd.append('file', f); fd.append('key', m.key); fd.append('kind', kind); fd.append('product', product); fd.append('replace_id', m.id);
      await api('POST', '/api/admin/product-media', fd);
    }, 'File replaced');
    const btn = { background: 'rgba(255,255,255,0.06)', color: '#f5f5f7', border: '1px solid rgba(255,255,255,0.14)', borderRadius: 980,
      padding: '5px 11px', fontSize: 12, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' };
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', padding: 8, borderRadius: 12, background: 'rgba(255,255,255,0.03)',
        border: '1px solid rgba(255,255,255,0.07)', opacity: busy ? 0.55 : 1, minWidth: 0 }}>
        <a href={coaLive ? m.url : undefined} target="_blank" rel="noopener noreferrer" title={coaLive ? 'Open (as clients see it)' : 'Not public yet'}
          style={{ flex: 'none', width: 54, height: 54, borderRadius: 8, overflow: 'hidden', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>
          {!coaLive ? <span style={{ fontSize: 11, fontWeight: 700, color: '#888' }}>Hidden</span>
           : pdf ? <span style={{ fontSize: 12, fontWeight: 800, color: '#c0392b' }}>PDF</span>
               : <img src={m.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
        </a>
        <div style={{ flex: 1, minWidth: 0, display: 'grid', gap: 5 }}>
          {kind === 'coa' ? (
            <input className="field-input" value={label} placeholder="Label, e.g. 10 MG · Lot 0425"
              onChange={e => setLabel(e.target.value)}
              onBlur={() => label !== (m.label || '') && run(() => api('PATCH', '/api/admin/product-media/' + m.id, { label }), 'Label saved')}
              style={{ width: '100%', padding: '5px 9px', fontSize: 12.5 }} />
          ) : (
            <div>{m.mode === 'replace'
              ? pill(kind === 'photo' ? 'Replaces built-in photo' : 'Replaces generated card', '#30d158')
              : pill('Added to gallery', BLUE)}</div>
          )}
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.original_filename || m.filename}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {kind !== 'coa' && (m.mode === 'replace'
            ? <button style={btn} disabled={busy} onClick={() => run(() => api('PATCH', '/api/admin/product-media/' + m.id, { mode: 'add' }), 'Original restored; this one is now an added image')}>Use original</button>
            : <button style={btn} disabled={busy} onClick={() => run(() => api('PATCH', '/api/admin/product-media/' + m.id, { mode: 'replace' }), 'Now replacing the original')}>Make main</button>)}
          <button style={btn} disabled={busy} onClick={() => fileRef.current && fileRef.current.click()}>Replace file</button>
          <button style={{ ...btn, color: '#ff6961' }} disabled={busy}
            onClick={() => window.confirm(`Remove ${m.filename} from ${product}?`) && run(() => api('DELETE', '/api/admin/product-media/' + m.id), 'Removed')}>Remove</button>
          <input ref={fileRef} type="file" style={{ display: 'none' }} accept={kind === 'coa' ? 'application/pdf,image/png,image/jpeg,image/webp' : 'image/png,image/jpeg,image/webp'}
            onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) swapFile(f); }} />
        </div>
        {kind === 'coa' && (
          <BlurStatus m={m} busy={busy} onEdit={() => setEditing(true)} onOriginal={viewOriginal}
            onAuto={() => run(() => api('POST', '/api/admin/coa/' + m.id + '/blur/auto'), 'Automatic blur redone')} />
        )}
        {kind === 'coa' && m.code && <CoaQr m={m} setMsg={setMsg} />}
        {editing && (
          <BlurEditor m={m} product={product} onClose={() => setEditing(false)}
            onSaved={async (t) => { setEditing(false); setMsg('✓ ' + t); await onChanged(); }} />
        )}
      </div>
    );
  };

  // ── QR code + permanent link for one COA ─────────────────────────────────
  // The code stays the same when the file is replaced, so printed QR codes keep working.
  const CoaQr = ({ m, setMsg }) => {
    const link = location.origin + '/coa/' + m.code;
    const qr = '/api/public/coa/' + encodeURIComponent(m.code) + '/qr';
    const small = { fontSize: 12, color: BLUE, background: 'none', border: 0, padding: 0, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'none', whiteSpace: 'nowrap' };
    const copy = () => {
      const done = () => setMsg('✓ Link copied: ' + link);
      if (navigator.clipboard) navigator.clipboard.writeText(link).then(done, () => window.prompt('Copy this link', link));
      else window.prompt('Copy this link', link);
    };
    return (
      <div style={{ flexBasis: '100%', display: 'flex', gap: 12, alignItems: 'center', paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.07)' }}>
        <a href={qr + '.png?size=1000&download=1'} title="Download QR code" style={{ flex: 'none', lineHeight: 0 }}>
          <img src={qr + '.svg'} alt={'QR code for COA ' + m.code} width="56" height="56" style={{ background: '#fff', borderRadius: 6 }} />
        </a>
        <div style={{ display: 'grid', gap: 3, minWidth: 0 }}>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>
            COA code <b style={{ color: '#f5f5f7', fontFamily: 'ui-monospace, Menlo, monospace', letterSpacing: '0.05em' }}>{m.code}</b>
          </div>
          <div style={{ display: 'flex', gap: '4px 14px', flexWrap: 'wrap' }}>
            <a style={small} href={qr + '.png?size=1000&download=1'}>Download QR</a>
            <a style={small} href={qr + '.svg?download=1'}>SVG</a>
            <a style={small} href={qr + '.png?size=1000&color=white&download=1'} title="White code on a transparent background, for dark labels">White QR</a>
            <a style={small} href={qr + '.svg?color=white&download=1'}>White SVG</a>
            <button type="button" style={small} onClick={copy}>Copy link</button>
            <a style={small} href={'/coa/' + m.code} target="_blank" rel="noopener noreferrer">Open page</a>
          </div>
        </div>
      </div>
    );
  };

  // ── One slot (product card / info card / COAs) for one product ───────────
  const Slot = ({ product, kind, items, onChanged, setMsg }) => {
    const [mode, setMode] = React.useState('add');
    const [label, setLabel] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const T = {
      photo: { title: 'Product card', sub: 'The picture on the store card and product page.', accept: 'image/png,image/jpeg,image/webp', hint: 'PNG, JPG or WebP · up to 15 MB' },
      info:  { title: 'Info card', sub: 'The card in the product page gallery (next to the photo).', accept: 'image/png,image/jpeg,image/webp', hint: 'PNG, JPG or WebP · up to 15 MB' },
      coa:   { title: 'Certificates of analysis', sub: 'The client name is blurred automatically before a COA goes public; mark anything else with Edit blur. Each gets its own QR code. Add one per lot or strength.', accept: 'application/pdf,image/png,image/jpeg,image/webp', hint: 'PDF, PNG, JPG or WebP · up to 15 MB' },
    }[kind];

    // What clients see right now
    const replacing = items.find(m => m.mode === 'replace');
    const builtIn = kind === 'photo' ? builtInPhoto(product.base) : null;
    const spec = kind === 'info' && global.findPeptideSpec ? global.findPeptideSpec(product.base) : null;
    const hasGenerated = !!(spec && spec.cas && global.SpecCard);
    let current = null, currentNote = '';
    if (kind === 'photo') {
      if (replacing) { current = <img src={replacing.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />; currentNote = 'Your upload'; }
      else if (builtIn) { current = <img src={builtIn} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />; currentNote = 'Built-in photo'; }
    } else if (kind === 'info') {
      if (replacing) { current = <img src={replacing.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />; currentNote = 'Your upload'; }
      else if (hasGenerated) { current = <div style={{ height: '94%', aspectRatio: '746 / 1075', pointerEvents: 'none' }}><global.SpecCard spec={spec} strength={product.strengths[0] || ''} zoom={false} /></div>; currentNote = 'Generated card'; }
    }

    const upload = async (files) => {
      setBusy(true);
      let n = 0;
      for (const f of files) {
        const fd = new FormData();
        fd.append('file', f); fd.append('key', product.key); fd.append('kind', kind); fd.append('product', product.base);
        if (kind !== 'coa') fd.append('mode', mode);
        if (kind === 'coa') fd.append('label', label || (files.length > 1 ? f.name.replace(/\.[a-z0-9]+$/i, '') : ''));
        try { await api('POST', '/api/admin/product-media', fd); n++; }
        catch (e) { setMsg(`${f.name}: ${e.message}`); }
      }
      if (n) { setMsg(`✓ Uploaded ${n} file${n > 1 ? 's' : ''} to ${product.base}`); setLabel(''); setMode('add'); await onChanged(); }
      setBusy(false);
    };

    const seg = (val, text) => (
      <button type="button" onClick={() => setMode(val)}
        style={{ flex: 1, padding: '7px 8px', fontSize: 12.5, fontWeight: 600, borderRadius: 8, cursor: 'pointer', fontFamily: 'inherit',
          border: 'none', background: mode === val ? '#0066cc' : 'transparent', color: mode === val ? '#fff' : 'rgba(255,255,255,0.65)' }}>{text}</button>
    );

    return (
      <div style={{ background: '#161617', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: 14, display: 'grid', gap: 12, alignContent: 'start' }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 600 }}>{T.title}</div>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', marginTop: 2 }}>{T.sub}</div>
        </div>

        {kind !== 'coa' && (
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div style={{ flex: 'none', width: 84, height: 84, borderRadius: 10, overflow: 'hidden', background: '#0f0f10', border: '1px solid rgba(255,255,255,0.08)',
              display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {current || <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)' }}>None</span>}
            </div>
            <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.6)', lineHeight: 1.45 }}>
              <div style={{ fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)' }}>Showing now</div>
              {currentNote || (kind === 'photo' ? 'No photo yet' : 'No info card yet')}
              {items.filter(m => m.mode !== 'replace').length > 0 && <div style={{ color: BLUE }}>+ {items.filter(m => m.mode !== 'replace').length} added to gallery</div>}
            </div>
          </div>
        )}

        {kind === 'coa' && items.length > 0 && (
          <a href={'/coa?print=1&product=' + encodeURIComponent(product.key)} target="_blank" rel="noopener noreferrer"
            style={{ fontSize: 12.5, color: BLUE, textDecoration: 'none', fontWeight: 600 }}>Print QR labels for {product.base} →</a>
        )}

        {items.length > 0 && (
          <div style={{ display: 'grid', gap: 8 }}>
            {items.map(m => <MediaItem key={m.id} m={m} kind={kind} product={product.base} onChanged={onChanged} setMsg={setMsg} />)}
          </div>
        )}

        <div style={{ display: 'grid', gap: 8, paddingTop: items.length ? 4 : 0, borderTop: items.length ? '1px solid rgba(255,255,255,0.06)' : 'none' }}>
          <div style={{ fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', marginTop: items.length ? 8 : 0 }}>
            Upload {kind === 'coa' ? 'a COA' : 'new'} for {product.base}
          </div>
          {kind !== 'coa' ? (
            <>
              <div style={{ display: 'flex', gap: 4, padding: 3, borderRadius: 10, background: 'rgba(255,255,255,0.05)' }}>
                {seg('add', 'Add to gallery')}
                {seg('replace', kind === 'photo' ? 'Replace current photo' : 'Replace current card')}
              </div>
              <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.45)' }}>
                {mode === 'add'
                  ? 'Keeps everything that is there now and adds this as another image.'
                  : kind === 'photo' ? 'Becomes the store photo. The original stays saved and can be restored.'
                  : 'Shows instead of the current card. The original can be restored anytime.'}
              </div>
            </>
          ) : (
            <input className="field-input" value={label} onChange={e => setLabel(e.target.value)} placeholder="Label (optional), e.g. 10 MG · Lot 0425"
              style={{ width: '100%', padding: '7px 10px', fontSize: 13 }} />
          )}
          <DropZone accept={T.accept} hint={T.hint} busy={busy} multiple={kind === 'coa'} onFiles={upload} />
        </div>
      </div>
    );
  };

  // ── Page ─────────────────────────────────────────────────────────────────
  const ProductMediaManager = ({ onBack }) => {
    const [media, setMedia] = React.useState(global.PFB_MEDIA_RAW || []);
    const [q, setQ] = React.useState('');
    const [filter, setFilter] = React.useState('all');
    const [open, setOpen] = React.useState(null);
    const [msg, setMsg] = React.useState('');
    if (global.usePeptideSpecs) global.usePeptideSpecs();

    const reload = async () => {
      if (global.loadProductMedia) await global.loadProductMedia(true);
      setMedia([...(global.PFB_MEDIA_RAW || [])]);
    };
    React.useEffect(() => { reload(); }, []);
    React.useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(''), 4500); return () => clearTimeout(t); }, [msg]);

    const products = React.useMemo(() => {
      const list = pricelistProducts();
      const known = new Set(list.map(p => p.key));
      // Uploads for a product no longer on the pricelist stay reachable here.
      media.forEach(m => { if (!known.has(m.key)) { known.add(m.key); list.push({ key: m.key, base: m.product || m.key, category: 'Not on the pricelist', strengths: [] }); } });
      return list;
    }, [media]);

    const byKey = React.useMemo(() => {
      const map = {};
      media.forEach(m => { (map[m.key] = map[m.key] || { photo: [], info: [], coa: [] })[m.kind].push(m); });
      return map;
    }, [media]);
    const of = (k) => byKey[k] || { photo: [], info: [], coa: [] };

    const shown = products.filter(p => {
      if (q && !(p.base + ' ' + p.category).toLowerCase().includes(q.toLowerCase())) return false;
      const m = of(p.key);
      if (filter === 'nocoa') return m.coa.length === 0;
      if (filter === 'uploads') return m.photo.length + m.info.length + m.coa.length > 0;
      return true;
    });
    const missingCoa = products.filter(p => of(p.key).coa.length === 0).length;

    const chip = (val, text) => (
      <button type="button" onClick={() => setFilter(val)}
        style={{ padding: '7px 14px', borderRadius: 980, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit',
          background: filter === val ? 'rgba(41,151,255,0.16)' : 'rgba(255,255,255,0.04)',
          color: filter === val ? '#fff' : 'rgba(255,255,255,0.7)', border: `1px solid ${filter === val ? BLUE : 'rgba(255,255,255,0.12)'}` }}>{text}</button>
    );

    return (
      <div style={{ color: '#f5f5f7' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}>
          {onBack && <button className="btn-ghost" onClick={onBack}>← Back</button>}
          {onBack && <h2 style={{ fontSize: 24, fontWeight: 600, margin: 0 }}>Product Media</h2>}
          {msg && <span role="status" style={{ marginLeft: 'auto', fontSize: 13, color: msg.startsWith('✓') ? '#30d158' : '#ff9f0a' }}>{msg}</span>}
        </div>
        <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.55)', margin: '0 0 18px', lineHeight: 1.5, maxWidth: 760 }}>
          Each row is one product from your pricelist. Open a product and upload its product card, info card or COAs; files only go to that product.
          Uploads are added alongside what's there unless you choose <b style={{ color: '#f5f5f7' }}>Replace</b>, and the original can always be restored.
        </p>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
          <input className="field-input" placeholder="Search products…" value={q} onChange={e => setQ(e.target.value)}
            style={{ flex: '1 1 220px', maxWidth: 340, padding: '9px 14px', fontSize: 14 }} />
          {chip('all', `All (${products.length})`)}
          {chip('nocoa', `Missing COA (${missingCoa})`)}
          {chip('uploads', 'Has uploads')}
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 14, flexWrap: 'wrap' }}>
            <a href="/coa" target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, color: BLUE, textDecoration: 'none', fontWeight: 600 }}>Public COA library ↗</a>
            <a href="/coa?print=1" target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, color: BLUE, textDecoration: 'none', fontWeight: 600 }}>Print all COA QR codes ↗</a>
          </span>
        </div>

        <div style={{ display: 'grid', gap: 10 }}>
          {shown.map(p => {
            const m = of(p.key);
            const isOpen = open === p.key;
            const photo = m.photo.find(x => x.mode === 'replace');
            const thumb = photo ? photo.url : builtInPhoto(p.base);
            return (
              <div key={p.key} style={{ background: '#121213', border: `1px solid ${isOpen ? 'rgba(41,151,255,0.45)' : 'rgba(255,255,255,0.08)'}`, borderRadius: 16, overflow: 'hidden' }}>
                <button type="button" onClick={() => setOpen(isOpen ? null : p.key)} aria-expanded={isOpen}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 14, padding: '10px 14px', background: 'transparent', border: 'none',
                    color: '#f5f5f7', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
                  <span style={{ flex: 'none', width: 46, height: 46, borderRadius: 10, overflow: 'hidden', background: '#1c1c1e', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {thumb ? <img src={thumb} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)' }}>—</span>}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 15.5, fontWeight: 600 }}>{p.base}</span>
                    <span style={{ display: 'block', fontSize: 12, color: 'rgba(255,255,255,0.45)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {[p.category, p.strengths.join(' · ')].filter(Boolean).join('  ·  ')}
                    </span>
                  </span>
                  <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {m.photo.length > 0 && pill(`${m.photo.length} photo${m.photo.length > 1 ? 's' : ''}`, BLUE)}
                    {m.info.length > 0 && pill(`${m.info.length} info card${m.info.length > 1 ? 's' : ''}`, BLUE)}
                    {m.coa.length > 0 ? pill(`${m.coa.length} COA${m.coa.length > 1 ? 's' : ''}`, '#30d158') : pill('No COA', '#ff9f0a')}
                  </span>
                  <span aria-hidden="true" style={{ fontSize: 18, color: 'rgba(255,255,255,0.4)', transform: isOpen ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}>›</span>
                </button>
                {isOpen && (
                  <div style={{ padding: '4px 14px 14px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: 12 }}>
                    <Slot product={p} kind="photo" items={m.photo} onChanged={reload} setMsg={setMsg} />
                    <Slot product={p} kind="info" items={m.info} onChanged={reload} setMsg={setMsg} />
                    <Slot product={p} kind="coa" items={m.coa} onChanged={reload} setMsg={setMsg} />
                  </div>
                )}
              </div>
            );
          })}
          {!shown.length && <div style={{ padding: 30, textAlign: 'center', color: 'rgba(255,255,255,0.45)' }}>No products match.</div>}
        </div>
      </div>
    );
  };

  global.ProductMediaManager = ProductMediaManager;
})(window);
