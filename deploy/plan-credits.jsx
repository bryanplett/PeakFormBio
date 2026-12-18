// GLP 3-Month Plan — prepaid months the client can order from the portal.
// Shows the vial they ordered last and lets them stay on that dose or move up.
// Talks to /api/plan (backend/routes/plan.js).
(function () {
  const fmt = (d) => d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
  const api = async (path, body) => {
    const token = localStorage.getItem('_pfb_token');
    const r = await fetch('/api/plan/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.message || 'Something went wrong.');
    return j;
  };

  const card = { background: '#161617', border: '1px solid rgba(41,151,255,0.35)', borderRadius: 16, padding: 20, marginBottom: 20 };

  function MonthCard({ plan, mo, onDone }) {
    const [choice, setChoice] = React.useState({});
    const [busy, setBusy] = React.useState(false);
    const [err, setErr] = React.useState('');
    const pick = (id) => choice[id] || 'same';
    const submit = async () => {
      setBusy(true); setErr('');
      try {
        const choices = {};
        mo.options.forEach(o => { choices[o.id] = pick(o.id); });
        await api('claim', { ref: mo.ref, choices });
        onDone(`Month ${mo.n} is ordered. We'll let you know when it ships.`);
      } catch (e) { setErr(e.message); }
      setBusy(false);
    };
    const radio = (o, val, title, sub) => (
      <label key={val} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 10, cursor: 'pointer',
        border: '1px solid ' + (pick(o.id) === val ? '#2997ff' : 'rgba(255,255,255,0.08)'),
        background: pick(o.id) === val ? 'rgba(41,151,255,0.08)' : 'transparent' }}>
        <input type="radio" name={'pc-' + o.id} checked={pick(o.id) === val} disabled={!mo.canOrder}
          onChange={() => setChoice(c => ({ ...c, [o.id]: val }))} style={{ marginTop: 2, accentColor: '#2997ff' }} />
        <span>
          <span style={{ display: 'block', fontSize: 14, color: '#f5f5f7', fontWeight: 600 }}>{title}</span>
          <span style={{ display: 'block', fontSize: 12.5, color: 'rgba(255,255,255,0.6)' }}>{sub}</span>
        </span>
      </label>
    );
    return (
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 6 }}>
          <div style={{ fontSize: 17, fontWeight: 700, color: '#f5f5f7' }}>3-Month Plan · Month {mo.n} of {mo.total}</div>
          <span style={{ fontSize: 12, fontWeight: 600, color: '#30d158', background: 'rgba(48,209,88,0.12)', borderRadius: 999, padding: '3px 10px' }}>Prepaid</span>
        </div>
        <p style={{ fontSize: 13.5, color: 'rgba(255,255,255,0.7)', margin: '0 0 14px', lineHeight: 1.5 }}>
          {mo.canOrder
            ? <>Ready to order, no payment needed. Please order by <strong style={{ color: '#f5f5f7' }}>{fmt(mo.autoAt)}</strong>.</>
            : <>You can order this month from <strong style={{ color: '#f5f5f7' }}>{fmt(mo.availableAt)}</strong> (2 weeks after your last order).</>}
        </p>
        {mo.options.map(o => (
          <div key={o.id} style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.6)', marginBottom: 8 }}>
              Last time you ordered: <strong style={{ color: '#f5f5f7' }}>{o.current}</strong>
            </div>
            <div style={{ display: 'grid', gap: 8 }}>
              {radio(o, 'same', `Stay on ${o.current}`, 'Keep my current dose')}
              {o.up && radio(o, 'up', `Move up to ${o.up}`, 'Next dose up, no extra charge: your plan price covers any dose')}
            </div>
          </div>
        ))}
        <p style={{ fontSize: 12.5, color: '#ffb340', margin: '4px 0 14px', lineHeight: 1.5 }}>
          If you haven't ordered by {fmt(mo.autoAt)}, we'll prepare this month at the next dose up and contact you to confirm before it ships.
        </p>
        {err && <p style={{ fontSize: 13, color: '#ff8a8a', margin: '0 0 10px' }}>{err}</p>}
        <button type="button" className="btn-blue" disabled={!mo.canOrder || busy} onClick={submit}
          style={{ width: '100%', opacity: (!mo.canOrder || busy) ? 0.5 : 1 }}>
          {busy ? 'Ordering…' : mo.canOrder ? `Order month ${mo.n}: no payment needed` : `Available ${fmt(mo.availableAt)}`}
        </button>
      </div>
    );
  }

  function PlanCredits() {
    const [plans, setPlans] = React.useState(null);
    const [msg, setMsg] = React.useState('');
    const load = React.useCallback(() => { api('mine').then(j => setPlans(j.plans || [])).catch(() => setPlans([])); }, []);
    React.useEffect(load, [load]);
    if (!plans) return null;
    // For each plan, the next month still to order (only once the month before was ordered).
    const next = [];
    plans.forEach(p => {
      if (p.months[0] && p.months[0].status === 'cancelled') return;
      const mo = p.months.find(m => m.n > 1 && m.status === 'scheduled' && m.availableAt);
      if (mo) next.push({ plan: p, mo });
    });
    if (!next.length && !msg) return null;
    return (
      <div>
        {msg && <div style={{ ...card, borderColor: 'rgba(48,209,88,0.4)', color: '#30d158', fontSize: 14 }}>{msg}</div>}
        {next.map(({ plan, mo }) => (
          <MonthCard key={mo.ref} plan={plan} mo={mo} onDone={(m) => { setMsg(m); load(); }} />
        ))}
      </div>
    );
  }

  window.PlanCredits = PlanCredits;
})();
