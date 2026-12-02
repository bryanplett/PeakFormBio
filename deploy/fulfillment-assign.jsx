// Fulfillment assignments: "Sent Kaia / Victor / Melissa" checklist modal + Fulfillment board.
// Persists to the backend (/api/admin/fulfillment/*), which stores in app_settings
// and sends the email + SMS.

const FA_TEAM = ['Kaia', 'Victor', 'Melissa', 'Christi', 'Bryan'];
const FA_SELF = ['Kaia', 'Victor', 'Melissa', 'Christi'];
// What goes in the box is no longer picked by hand — fulfillment-rules.js
// derives it from the order (vial prep + how it leaves here).
const faToken = () => localStorage.getItem('_pfb_token');
const faApi = async (path, opts = {}) => {
  const r = await fetch('/api/admin/fulfillment/' + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + faToken(), ...(opts.headers || {}) },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || 'Request failed');
  return j;
};
const faIsShipped = (o) => !!o && !!o.shipping_address && !String(o.shipping_method || '').startsWith('Pickup');
const faItemLines = (orders) => orders.map(o => {
  const qty = parseInt(o.quantity ?? o.qty ?? 1, 10) || 1;
  return `${qty}× ${o.product || o.item || 'Item'}`;
});
const faGroupKey = (orders) => String(orders[0].order_reference || orders[0].id);

// Match an order line ("Semaglutide — 10mg — $95") to a calculator preset by
// peptide name + vial size, then build the same instructions the client
// portal's Reconstitution Calculator shows.
const faFmt = (n, d = 2) => Number(n).toLocaleString(undefined, { maximumFractionDigits: d });
const faReconFor = (orders) => {
  const presets = window.RECON_PRESETS || [];
  const out = [];
  orders.forEach(o => {
    const label = String(o.product || o.item || '');
    const parts = label.split(/\s*—\s*/);
    const base = (parts[0] || '').trim().toLowerCase();
    const sizeSeg = parts.slice(1).find(s => /\d\s*(mg|iu)\b/i.test(s)) || '';
    const m = sizeSeg.match(/([\d.]+)\s*(mg|iu)/i);
    if (!base || !m) return;
    const vial = parseFloat(m[1]);
    const p = presets.find(x => x.name.replace(/\s*—.*$/, '').trim().toLowerCase() === base && +x.vial === vial);
    if (!p) { out.push({ label: `${parts[0]} ${m[1]}${m[2]}`, missing: true }); return; }
    const d = window.reconDoseOf ? window.reconDoseOf(p) : null;
    const isIU = p.vialUnit === 'IU';
    const units = d && window.reconUnitsFor ? window.reconUnitsFor(p.vial, p.vialUnit, p.bac, d.amt, isIU ? 'IU' : d.unit) : p.units;
    const syr = window.reconSyringeFor ? window.reconSyringeFor(units, p.syringe) : (p.syringe || 1);
    const doseTxt = p.doseText || (d ? `${faFmt(d.amt)} ${d.unit}` : '');
    out.push({
      label: `${parts[0]} ${faFmt(p.vial)}${p.vialUnit || 'mg'}`,
      text: `${parts[0]} ${faFmt(p.vial)}${p.vialUnit || 'mg'}: add ${faFmt(p.bac)} mL BAC water. Dose ${doseTxt} = ${faFmt(units, 1)} units on a ${syr} mL syringe.`,
    });
  });
  return out;
};
const FA_RECON_STEPS = [
  'Wipe the tops of the peptide vial and the BAC water with an alcohol wipe.',
  'Draw the amount of BAC water listed above.',
  'Inject it slowly down the inside wall of the peptide vial.',
  'Gently swirl until clear. Do not shake.',
  'Label the vial with a recon sticker and refrigerate.',
];

const faS = {
  overlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(6px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 },
  modal: { background: '#161617', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 18, width: '100%', maxWidth: 520, maxHeight: '90vh', overflowY: 'auto', padding: 28, color: '#f5f5f7' },
  label: { fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', marginBottom: 10 },
  row: { display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', borderRadius: 10, cursor: 'pointer', fontSize: 14, border: '1px solid rgba(255,255,255,0.06)', background: 'rgba(255,255,255,0.03)' },
  box: (on) => ({ width: 20, height: 20, borderRadius: 6, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', border: on ? 'none' : '1.5px solid rgba(255,255,255,0.3)', background: on ? '#2997ff' : 'transparent', color: '#fff', fontSize: 13, fontWeight: 700 }),
};

// One line of the instruction sheet.
const FaSheetLine = ({ children }) => (
  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '6px 0', fontSize: 14, lineHeight: 1.45 }}>
    <span style={{ color: '#2997ff', flexShrink: 0, marginTop: 1 }}>•</span>
    <span>{children}</span>
  </div>
);

const FaSection = ({ title, children, tone }) => (
  <div style={{
    background: tone === 'warn' ? 'rgba(255,159,10,0.08)' : 'rgba(255,255,255,0.03)',
    border: '1px solid ' + (tone === 'warn' ? 'rgba(255,159,10,0.3)' : 'rgba(255,255,255,0.07)'),
    borderRadius: 12, padding: '14px 16px', marginBottom: 12,
  }}>
    <div style={{ fontSize: 11, fontWeight: 700, color: tone === 'warn' ? '#ff9f0a' : 'rgba(255,255,255,0.5)', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 8 }}>{title}</div>
    {children}
  </div>
);

// ── Instruction sheet modal ─────────────────────────────────────────────────
// Nothing to tick: the sheet is built from the order and sent as-is.
window.FulfillmentChecklistModal = ({ orders, assignee, clientName, onCancel, onDone }) => {
  const first = orders[0];
  const [note, setNote] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState('');
  const [prepOverride, setPrepOverride] = React.useState(null);
  const shipped = faIsShipped(first);
  const [presetTick, setPresetTick] = React.useState(0);
  React.useEffect(() => { if (window.loadReconPresets) window.loadReconPresets().then(() => setPresetTick(t => t + 1)); }, []);

  // Everything in the box, worked out from the order itself.
  const sheet = React.useMemo(() => {
    const rules = window.PFB_FULFILLMENT;
    if (!rules) return null;
    const base = rules.build(orders);
    if (!prepOverride || prepOverride === base.prep) return base;
    // Manual correction when the order data is wrong about the vial form.
    return rules.build(orders.map(o => ({
      ...o,
      shipping_method: String(o.shipping_method || '').replace(/premixed|lyophilized/ig, '') + ' — ' + prepOverride,
    })));
  }, [orders, prepOverride]);

  const recon = React.useMemo(() => faReconFor(orders), [orders, presetTick]);
  const reconLines = sheet && sheet.reconstitute ? recon : [];

  const send = async () => {
    if (!sheet) { setError('Fulfillment rules failed to load — reload the page.'); return; }
    setSending(true); setError('');
    try {
      const res = await faApi('assign', { method: 'POST', body: JSON.stringify({
        key: faGroupKey(orders), assignee, orderRef: first.order_reference || '', clientName: clientName || '',
        items: sheet.pack, note, shippingMethod: first.shipping_method || '',
        address: sheet.handoff.address || (shipped ? first.shipping_address : ''),
        prep: sheet.prep,
        sheet,
        recon: reconLines.filter(r => !r.missing).map(r => r.text),
        reconMissing: reconLines.filter(r => r.missing).map(r => r.label),
        reconSteps: sheet.reconstitute ? FA_RECON_STEPS : [],
      }) });
      onDone(res);
    } catch (e) { setError(e.message); setSending(false); }
  };

  return (
    <div style={faS.overlay} onClick={onCancel}>
      <div style={faS.modal} onClick={e => e.stopPropagation()}>
        <div style={{ fontSize: 12, color: '#2997ff', fontWeight: 600, letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 6 }}>Send to {assignee}</div>
        <h3 style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em', marginBottom: 4 }}>{first.order_reference || 'Order'}</h3>
        <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)', marginBottom: 22 }}>{clientName}{first.shipping_method ? ` · ${first.shipping_method}` : ''}</p>

        {!sheet && <div style={{ color: '#ff9f0a', fontSize: 13.5, marginBottom: 16 }}>fulfillment-rules.js didn't load — reload the page before sending.</div>}

        {sheet && (<>
          <FaSection title="Vials" tone={sheet.reconstitute ? undefined : undefined}>
            <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 2 }}>
              {sheet.prep} — {sheet.reconstitute ? 'reconstitute before it goes out' : 'do not reconstitute'}
            </div>
            <button type="button"
              onClick={() => setPrepOverride(sheet.prep === 'Premixed' ? 'Lyophilized' : 'Premixed')}
              style={{ background: 'none', border: 'none', padding: 0, marginTop: 6, color: 'rgba(255,255,255,0.4)', fontSize: 12, fontFamily: 'inherit', cursor: 'pointer', textDecoration: 'underline' }}>
              Order data wrong? Switch to {sheet.prep === 'Premixed' ? 'lyophilized' : 'premixed'}
            </button>
          </FaSection>

          {sheet.reconstitute && (
            <FaSection title="Reconstitution">
              {reconLines.length === 0 && <div style={{ fontSize: 13.5, color: 'rgba(255,255,255,0.5)' }}>No peptide vials on this order.</div>}
              {reconLines.map(r => r.missing
                ? <FaSheetLine key={r.label}><span style={{ color: '#ff9f0a' }}>{r.label}: no calculator recommendation for this vial size. Add one in Client Tools → Calculator Guide.</span></FaSheetLine>
                : <FaSheetLine key={r.label}>{r.text}</FaSheetLine>)}
              {reconLines.some(r => !r.missing) && (
                <ol style={{ margin: '10px 0 0 0', paddingLeft: 20, fontSize: 13, lineHeight: 1.6, color: 'rgba(255,255,255,0.65)' }}>
                  {FA_RECON_STEPS.map(s => <li key={s}>{s}</li>)}
                </ol>
              )}
            </FaSection>
          )}

          <FaSection title={'Pack' + (sheet.kit.count ? ` · ${sheet.kit.count}× accessory kit` : '')}>
            {sheet.pack.map((p, i) => <FaSheetLine key={p + i}>{p}</FaSheetLine>)}
          </FaSection>

          <FaSection title={sheet.handoff.kind === 'pickup' ? 'Handoff' : 'Send to'}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>{sheet.handoff.label}</div>
            {sheet.handoff.address && (
              <div style={{ fontSize: 14, whiteSpace: 'pre-wrap', marginTop: 6, lineHeight: 1.5, color: 'rgba(255,255,255,0.8)' }}>{sheet.handoff.address}</div>
            )}
          </FaSection>

          <FaSection title="Before it goes out">
            <FaSheetLine>{sheet.seal}</FaSheetLine>
          </FaSection>
        </>)}

        <span style={faS.label}>Note for {assignee} (optional)</span>
        <textarea className="field-input" rows={2} value={note} onChange={e => setNote(e.target.value)} style={{ width: '100%', resize: 'vertical', marginBottom: 18 }} />

        {error && <div style={{ color: '#ff453a', fontSize: 13, marginBottom: 12 }}>{error}</div>}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button className="btn-ghost" onClick={onCancel} disabled={sending}>Cancel</button>
          <button className="btn-primary" onClick={send} disabled={sending || !sheet} style={{ opacity: sheet ? 1 : 0.5 }}>
            {sending ? 'Sending…' : `Send to ${assignee}`}
          </button>
        </div>
      </div>
    </div>
  );
};

// ── Fulfillment board (Orders → Fulfillment) ───────────────────────────────
window.FulfillmentBoard = ({ sb, clients, onBack }) => {
  const [orders, setOrders] = React.useState(null);
  const [assign, setAssign] = React.useState({});
  const [team, setTeam] = React.useState({});
  const [showTeam, setShowTeam] = React.useState(false);
  const [saveMsg, setSaveMsg] = React.useState('');
  const [selfAssign, setSelfAssign] = React.useState(null); // { orders, assignee, clientName }
  const clientById = React.useMemo(() => Object.fromEntries((clients || []).map(c => [c.id, c])), [clients]);

  const load = React.useCallback(async () => {
    setOrders(null);
    const [{ data }, a] = await Promise.all([sb.from('orders').select('*'), faApi('assignments').catch(() => ({}))]);
    // Only pending orders (and ones already sent to a team member) belong here.
    setOrders((data || []).filter(o => { const s = o.status || 'pending'; return s === 'pending' || /^Sent /.test(s); }));
    setAssign(a.assignments || {});
    setTeam(a.team || {});
  }, []);
  React.useEffect(() => { load(); }, [load]);

  const groups = React.useMemo(() => {
    const m = new Map();
    (orders || []).forEach(o => {
      const k = String(o.order_reference || o.id);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(o);
    });
    return [...m.values()].sort((a, b) => new Date(b[0].created_at || 0) - new Date(a[0].created_at || 0));
  }, [orders]);

  const saveTeam = async () => {
    try { await faApi('team', { method: 'POST', body: JSON.stringify({ team }) }); setSaveMsg('Saved.'); }
    catch (e) { setSaveMsg('Error: ' + e.message); }
    setTimeout(() => setSaveMsg(''), 2500);
  };

  // An order only counts as assigned while its status is still "Sent <name>".
  const aOf = (g) => /^Sent /.test(g[0].status || '') ? (assign[faGroupKey(g)] || { assignee: g[0].status.slice(5), items: [], sentAt: g[0].created_at }) : null;
  const filters = ['All', ...FA_TEAM, 'Unassigned'];
  const [filter, setFilter] = React.useState('All');
  const shown = groups.filter(g => {
    const a = aOf(g);
    if (filter === 'All') return true;
    if (filter === 'Unassigned') return !a;
    return a && a.assignee === filter;
  });

  return (
    <div className="fade-in">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 24 }}>
        <div>
          <h2 style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-0.025em' }}>Fulfillment</h2>
          <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.5)', marginTop: 4 }}>Pending orders and the instructions sent to each person. Tap a name on any unassigned order to take it.</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-ghost" onClick={() => setShowTeam(s => !s)}>{showTeam ? 'Hide' : 'Team contacts'}</button>
          <button className="btn-ghost" onClick={load}>Refresh</button>
          <button className="btn-ghost" onClick={onBack}>← Back</button>
        </div>
      </div>

      {selfAssign && window.FulfillmentChecklistModal && (
        <window.FulfillmentChecklistModal {...selfAssign}
          onCancel={() => setSelfAssign(null)}
          onDone={async (res) => {
            const sa = selfAssign; setSelfAssign(null);
            await Promise.all(sa.orders.map(o => sb.from('orders').update({ status: 'Sent ' + sa.assignee }).eq('id', o.id)));
            const warn = [res.emailStatus, res.smsStatus].filter(x => x && x !== 'sent');
            if (warn.length) window.alert(`Saved, but delivery had a problem:\nEmail: ${res.emailStatus}\nSMS: ${res.smsStatus}`);
            load();
          }} />
      )}

      {showTeam && (
        <div className="card" style={{ marginBottom: 20 }}>
          <span style={faS.label}>Where each person's instructions are sent</span>
          <div style={{ display: 'grid', gap: 12 }}>
            {FA_TEAM.map(n => (
              <div key={n} style={{ display: 'grid', gridTemplateColumns: '90px minmax(0,1fr) minmax(0,1fr)', gap: 10, alignItems: 'center' }}>
                <strong style={{ fontSize: 14 }}>{n}</strong>
                <input className="field-input" placeholder="Email" value={team[n]?.email || ''} onChange={e => setTeam(t => ({ ...t, [n]: { ...t[n], email: e.target.value } }))} />
                <input className="field-input" placeholder="Mobile (e.g. 4085551234)" value={team[n]?.phone || ''} onChange={e => setTeam(t => ({ ...t, [n]: { ...t[n], phone: e.target.value } }))} />
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 16 }}>
            <button className="btn-primary" onClick={saveTeam}>Save contacts</button>
            {saveMsg && <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.6)' }}>{saveMsg}</span>}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 20 }}>
        {filters.map(f => {
          const active = filter === f;
          const n = f === 'All' ? groups.length : f === 'Unassigned' ? groups.filter(g => !aOf(g)).length : groups.filter(g => aOf(g)?.assignee === f).length;
          return (
            <button key={f} onClick={() => setFilter(f)} style={{
              background: active ? 'rgba(41,151,255,0.18)' : 'rgba(255,255,255,0.04)', color: active ? '#2997ff' : 'rgba(255,255,255,0.7)',
              border: '1px solid ' + (active ? 'rgba(41,151,255,0.45)' : 'rgba(255,255,255,0.08)'), borderRadius: 980, padding: '7px 14px', fontSize: 13, cursor: 'pointer', fontWeight: active ? 600 : 400,
            }}>{f} <span style={{ color: 'rgba(255,255,255,0.4)', marginLeft: 4 }}>{n}</span></button>
          );
        })}
      </div>

      {orders === null && <div className="card" style={{ padding: 32, textAlign: 'center', color: 'rgba(255,255,255,0.5)' }}>Loading…</div>}
      {orders !== null && shown.length === 0 && <div className="card" style={{ padding: 32, textAlign: 'center', color: 'rgba(255,255,255,0.4)' }}>No open orders here.</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14 }}>
        {shown.map(g => {
          const first = g[0];
          const a = aOf(g);
          const c = clientById[first.client_id];
          return (
            <div key={faGroupKey(g)} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
                <div>
                  <div style={{ fontSize: 13, color: '#2997ff', fontWeight: 600 }}>{first.order_reference || '—'}</div>
                  <div style={{ fontSize: 15, fontWeight: 600, marginTop: 2 }}>{c ? (c.name || c.email) : 'Unknown client'}</div>
                  <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', marginTop: 2 }}>{new Date(first.created_at || first.ordered_at).toLocaleDateString()} · {first.shipping_method || '—'} · {first.status || 'pending'}</div>
                </div>
                <span style={{ fontSize: 12, fontWeight: 600, borderRadius: 980, padding: '4px 11px', whiteSpace: 'nowrap',
                  background: a ? 'rgba(41,151,255,0.14)' : 'rgba(255,159,10,0.14)', color: a ? '#2997ff' : '#ff9f0a' }}>{a ? `Sent ${a.assignee}` : 'Unassigned'}</span>
              </div>
              {a ? (
                <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 10, padding: '12px 14px' }}>
                  <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600, marginBottom: 8 }}>Instructions · {new Date(a.sentAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>
                  {a.prep && <div style={{ fontSize: 13.5, marginBottom: 8 }}><strong>Prep:</strong> {a.prep}</div>}
                  {(a.recon || []).length > 0 && <div style={{ fontSize: 13, marginBottom: 8, color: 'rgba(255,255,255,0.75)', lineHeight: 1.5 }}>{a.recon.map(t => <div key={t}>{t}</div>)}</div>}
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, lineHeight: 1.6 }}>{a.items.map(i => <li key={i}>{i}</li>)}</ul>
                  {a.sheet && a.sheet.handoff && (
                    <div style={{ fontSize: 13, marginTop: 10, whiteSpace: 'pre-wrap', color: 'rgba(255,255,255,0.75)' }}>
                      <strong>{a.sheet.handoff.label}{a.sheet.handoff.address ? ':' : ''}</strong>{a.sheet.handoff.address ? ' ' + a.sheet.handoff.address : ''}
                    </div>
                  )}
                  {!a.sheet && a.address && <div style={{ fontSize: 13, marginTop: 10, whiteSpace: 'pre-wrap', color: 'rgba(255,255,255,0.75)' }}><strong>Ship to:</strong> {a.address}</div>}
                  {a.sheet && a.sheet.seal && <div style={{ fontSize: 12.5, marginTop: 8, color: 'rgba(255,255,255,0.55)' }}>{a.sheet.seal}</div>}
                  {a.note && <div style={{ fontSize: 13, marginTop: 8, color: 'rgba(255,255,255,0.75)' }}><strong>Note:</strong> {a.note}</div>}
                  <div style={{ fontSize: 11.5, marginTop: 10, color: 'rgba(255,255,255,0.4)' }}>Email: {a.emailStatus || '—'} · SMS: {a.smsStatus || '—'}</div>
                </div>
              ) : (
                <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.75)', lineHeight: 1.6 }}>
                  {faItemLines(g).map(l => <div key={l}>{l}</div>)}
                </div>
              )}
              {!a && (
                <div>
                  <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600, marginBottom: 8 }}>I'll take it</div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {FA_SELF.map(n => (
                      <button key={n} type="button" onClick={() => setSelfAssign({ orders: g, assignee: n, clientName: c ? (c.name || c.email) : '' })}
                        style={{ fontFamily: 'inherit', fontSize: 13, fontWeight: 600, color: '#2997ff', background: 'rgba(41,151,255,0.1)', border: '1px solid rgba(41,151,255,0.3)', borderRadius: 980, padding: '7px 14px', cursor: 'pointer' }}>{n}</button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

window.FA_TEAM = FA_TEAM;
