/* ============================================================
   GRID X — صفحات المرحلة الثانية (نسخة الخادم فقط)
   1) لوحة المالك      — أرقام المحرك نفسه + ما ينتظر القرار + المشاريع + غير المعتاد + الالتزامات القادمة
   2) عهد الفنيين      — صرف العهدة لفني محدد، استلام المرتجع، التسوية، ونسبة التحويلات القديمة
   3) المستندات الواردة — رفع فاتورة/إشعار، المستخرج والمقترح، الفحوص، ثم اعتماد بشري أو رفض
   لا منطق مالي هنا: كل عملية تمر بعمليات المحرك في الخادم، وكل رقم من دوال المحرك والتحليلات القائمة.
   ============================================================ */
const P5 = { GA: window.GXA };
const srv = () => window.GXServer;
function useSrv(url, deps) {
  const [d, setD] = useState(null); const [err, setErr] = useState(null); const [n, setN] = useState(0);
  useEffect(() => { let on = true; srv().get(url).then((r) => { if (!on) return; if (r.data && r.data.ok) { setD(r.data); setErr(null); } else setErr((r.data && r.data.error) || 'تعذّر التحميل.'); }); return () => { on = false; }; }, (deps || []).concat([n, url]));
  return [d, err, () => setN((x) => x + 1)];
}
const p5Range = (s) => { const t = G.todayISO(); return [(s.settings && s.settings.fiscalYearStart) || t.slice(0, 4) + '-01-01', t]; };
const P5_STATUS = { received: ['مستلم', 'gray'], extracted: ['مستخرج — يحتاج إدخالاً', 'warn'], suggested: ['مقترح — بانتظار المراجعة', 'blue'], posted: ['مسجل', 'ok'], rejected: ['مرفوض', 'err'] };
const P5_SRC = { extracted: ['من المستند', 'teal'], suggested: ['استنتاج النظام', 'warn'], user: ['أدخله إنسان', 'blue'] };
const P5_SEV = { error: 'err', warn: 'warn', info: 'info' };

/* ======================= 1) لوحة المالك ======================= */
function OwnerBoard() {
  const { state: s, go, openModal } = useApp();
  const [from, to] = p5Range(s);
  const d = useMemo(() => G.dashboard(s, from, to, to), [s]);
  const pc = useMemo(() => P5.GA.projectCost(s, from, to), [s]);
  const near = useMemo(() => G.obligations(s, to).filter((o) => o.amount > 0 && o.due && G.daysBetween(to, o.due) <= 30).sort((a, b) => (a.due < b.due ? -1 : 1)), [s]);
  const collected = useMemo(() => G.sum((s.collections || []).filter((c) => !c.cancelledDate && G.inRange(c.date, from, to)), (c) => c.amount), [s]);
  const receivable = useMemo(() => G.sum((s.extracts || []).map((x) => G.extractCalc(s, x, to)), (c) => (c.isApproved ? c.collectLimit : 0)), [s]);
  // غير المعتاد: مصروف معتمد في الفترة أكبر من 3 أضعاف وسيط تصنيفه (3 سجلات على الأقل)
  const unusual = useMemo(() => {
    const by = {}; (s.expenses || []).filter((e) => e.status === 'approved').forEach((e) => { (by[e.category] = by[e.category] || []).push(e.amount); });
    const med = {}; Object.keys(by).forEach((k) => { const xs = by[k].slice().sort((a, b) => a - b); if (xs.length >= 3) med[k] = xs[Math.floor(xs.length / 2)]; });
    return (s.expenses || []).filter((e) => e.status === 'approved' && G.inRange(e.date, from, to) && med[e.category] && e.amount > med[e.category] * 3).map((e) => Object.assign({ med: med[e.category] }, e)).sort((a, b) => b.amount - a.amount).slice(0, 8);
  }, [s]);
  const [ap] = useSrv('/api/p2/approvals', [s]);
  // المرحلة الثالثة: بقية مؤشرات المالك من المحرك نفسه — الالتزامات كلها، العهد غير المسواة، مستحقات الشركاء ومساهماتهم
  const oblAll = useMemo(() => G.obligations(s, to).filter((o) => o.amount > 0), [s]);
  const custBal = useMemo(() => G.sum((d.accts || []).filter((a) => a.type === 'custody'), (a) => a.balance), [s]);
  const [cu] = useSrv('/api/p2/custody', [s]);
  const partnerContrib = useMemo(() => G.sum(s.partners || [], (p) => { const x = G.partnerSummary(s, p.id); return x.original + x.additional; }), [s]);
  const q = ap ? [['طلبات مصروف من الفنيين', ap.expenses.count, ap.expenses.amount, 'expenses'], ['مستندات واردة للمراجعة', ap.documents.count, null, 'inbox'], ['مساهمات شركاء مسودة', ap.contributions.count, ap.contributions.amount, 'partners'], ['مستخلصات مرفوعة للاعتماد', ap.extracts.count, null, 'extracts']] : [];
  return html`<div className="stack">
    <${PageIntro} text=${'من ' + sd(from) + ' إلى ' + sd(to) + '. كل رقم من المحرك نفسه؛ اضغط الرقم لعرض مصدره.'} />
    <div className="kpis">
      <${Kpi} label="إجمالي الإيرادات" value=${d.pnl.revenue} src=${{ k: 'revenue', from, to }} sub="مستخلصات معتمدة قبل الضريبة" />
      <${Kpi} label="إجمالي المصروفات" value=${d.pnl.opex} src=${{ k: 'opex', from, to }} sub="تشغيلية، دون الرأسمالية" />
      <${Kpi} label="صافي الربح التشغيلي" value=${d.pnl.opProfit} src=${{ k: 'opProfit', from, to }} tone=${d.pnl.opProfit < 0 ? 'err' : null} />
      <${Kpi} label="رصيد النقد" value=${d.cash} src=${{ k: 'cash', from, to }} sub="البنك والصندوق والعهد الآن" />
      <${Kpi} label="المستحق من العميل" value=${d.approvedUncollected} src=${{ k: 'receivable', from, to }} sub=${'قابل للتحصيل الآن ' + money(receivable) + ' · استبقاء محتجز ' + money(G.r2(d.approvedUncollected - receivable)) + ' · المحصّل في الفترة ' + money(collected)} />
      <${Kpi} label="الالتزامات المفتوحة" value=${G.sum(oblAll, (o) => o.amount)} sub=${'منها خلال 30 يوماً ' + money(G.sum(near, (o) => o.amount)) + ' (' + near.length + ')'} onGo=${() => go('liabilities')} />
      <${Kpi} label="عهد لدى الفنيين" value=${custBal} sub=${cu ? (cu.technicians.filter((x) => x.tracked && !x.settled).length + ' فني بعهدة غير مسواة' + (cu.unassigned ? ' · غير منسوب ' + money(cu.unassigned) : '')) : 'رصيد حسابات العهدة في الدفاتر'} onGo=${() => go('custody')} />
      <${Kpi} label="مستحقات الشركاء" value=${G.r2((d.partnerLiab || 0) + (d.divUnpaid || 0))} src=${{ k: 'partnerLiab', from, to }} sub=${'قروض وسلف ومصروفات ' + money(d.partnerLiab || 0) + ' · أرباح غير مدفوعة ' + money(d.divUnpaid || 0)} />
      <${Kpi} label="مساهمات الشركاء" value=${partnerContrib} sub="رأس المال الأصلي والإضافي المعتمد" onGo=${() => go('partners')} />
    </div>
    <${Panel} title="تحتاج قرارك" sub="عمليات بانتظار الاعتماد">
      ${!ap ? html`<p className="small muted">جارٍ التحميل…</p>` : html`<div className="grid g2">${q.map(([l, n, a, pg]) => html`<button key=${l} className="btn" style=${{ justifyContent: 'space-between' }} onClick=${() => go(pg)} disabled=${!n}><span>${l}</span><span className="num strong">${n}${a ? ' · ' + money(a) : ''}</span></button>`)}</div>`}
    <//>
    <${Panel} title="أداء المشاريع" sub="الإيراد − المصروفات المباشرة؛ غير الموزعة في بند مستقل">
      <div className="dense"><${Table} rows=${pc.projects} cols=${[
        { key: 'name', label: 'المشروع', render: (p) => p.code + ' — ' + p.name },
        { key: 'revenue', label: 'الإيراد', n: 1, render: (p) => money(p.revenue) },
        { key: 'direct', label: 'المصروفات المباشرة', n: 1, render: (p) => money(p.direct) },
        { key: 'contribution', label: 'نتيجة المشروع', n: 1, render: (p) => html`<span className=${p.contribution < 0 ? 'neg' : ''}>${money(p.contribution)}</span>` },
        { key: 'margin', label: 'الهامش', n: 1, render: (p) => (p.margin == null ? '—' : p.margin.toFixed(1) + '%') }]} /></div>
      <div className="small muted" style=${{ marginTop: 8 }}>غير موزعة على المشاريع: ${money(pc.unallocated.total)} — ${pc.reconciled.all ? 'المجموع يطابق قائمة الدخل.' : 'تنبيه: لا يطابق قائمة الدخل.'}</div>
    <//>
    <div className="grid g2">
      <${Panel} title="مصروفات غير معتادة" sub="أكبر من 3 أضعاف المعتاد لتصنيفها">
        ${unusual.length ? html`<ul style=${{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 8 }}>${unusual.map((e) => html`<li key=${e.id} className="row" style=${{ justifyContent: 'space-between' }}><button className="link" onClick=${() => go('expenses', e.id)}>${e.no} — ${e.desc}</button><span className="num">${money(e.amount)} <small className="muted">(المعتاد ${money(e.med)})</small></span></li>`)}</ul>` : html`<p className="small muted">لا توجد مصروفات غير معتادة في الفترة.</p>`}
      <//>
      <${Panel} title="التزامات قادمة" sub="خلال 30 يوماً">
        ${near.length ? html`<ul style=${{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 8 }}>${near.slice(0, 8).map((o, i) => html`<li key=${i} className="row" style=${{ justifyContent: 'space-between' }}><span>${o.label || o.desc || o.title || o.no}</span><span className="num">${money(o.amount)} <small className="muted">${sd(o.due)}</small></span></li>`)}</ul>` : html`<p className="small muted">لا التزامات مستحقة خلال 30 يوماً.</p>`}
      <//>
    </div>
  </div>`;
}

/* ======================= 2) عهد الفنيين ======================= */
function CustodyForm({ mode, tech, onClose, onDone }) {
  const { state: s } = useApp();
  const cust = (s.accounts || []).filter((a) => a.type === 'custody' && a.active !== false);
  const other = (s.accounts || []).filter((a) => a.type !== 'custody' && a.active !== false);
  const [f, setF] = useState({ technician: tech ? tech.id : '', custody: cust[0] ? cust[0].id : '', account: other[0] ? other[0].id : '', amount: mode === 'return' && tech ? tech.balance : '', date: G.todayISO(), note: '' });
  const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((o) => Object.assign({}, o, { [k]: v && v.target ? v.target.value : v }));
  const submit = () => {
    if (!f.technician) { setErr('اختر الفني.'); return; }
    setBusy(true);
    const payload = mode === 'issue' ? { from: f.account, to: f.custody, amount: Number(f.amount), date: f.date, note: f.note || 'عهدة للفني' } : { from: f.custody, to: f.account, amount: Number(f.amount), date: f.date, note: f.note || 'رد باقي العهدة' };
    const r = srv().op('addTransfer', payload, { dims: { technician: f.technician }, requireCustodian: true });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    onDone(r.msg); onClose();
  };
  return html`<${Modal} title=${mode === 'issue' ? 'صرف عهدة لفني' : 'استلام مرتجع عهدة'} onClose=${onClose} footer=${html`<button className="btn primary" disabled=${busy} onClick=${submit}>${mode === 'issue' ? 'تسجيل صرف العهدة' : 'تسجيل الاستلام'}</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    ${err ? html`<${Callout} kind="err">${err}<//>` : null}
    <div className="form">
      <${Field} label="الفني" req id="cu-t"><${Sel} id="cu-t" value=${f.technician} onChange=${set('technician')} options=${(s.technicians || []).map((t) => [t.id, t.name])} /><//>
      <${Field} label=${mode === 'issue' ? 'من حساب' : 'إلى حساب'} req id="cu-a"><${Sel} id="cu-a" value=${f.account} onChange=${set('account')} placeholder=${false} options=${other.map((a) => [a.id, a.name])} /><//>
      <${Field} label="حساب العهدة" req id="cu-c"><${Sel} id="cu-c" value=${f.custody} onChange=${set('custody')} placeholder=${false} options=${cust.map((a) => [a.id, a.name])} /><//>
      <${Field} label="المبلغ" req id="cu-m"><${MoneyIn} id="cu-m" value=${f.amount} onChange=${set('amount')} /><//>
      <${Field} label="التاريخ" req id="cu-d"><input id="cu-d" type="date" value=${f.date} onInput=${set('date')} /><//>
      <${Field} label="ملاحظة" id="cu-n" full><input id="cu-n" value=${f.note} onInput=${set('note')} /><//>
    </div>
    <div className="note">تحويل داخلي بين حساباتك: لا يغيّر النقد الإجمالي ولا الربح. يُنسب إلى الفني المختار فيظهر في عهدته.</div>
  <//>`;
}
function Custody() {
  const { state: s, toast } = useApp();
  const [c, err, reload] = useSrv('/api/p2/custody', [s]);
  const [m, setM] = useState(null); const [tagSel, setTagSel] = useState({});
  if (err) return html`<${Callout} kind="err">${err}<//>`;
  if (!c) return html`<p className="small muted">جارٍ التحميل…</p>`;
  const untaggedTr = (s.transfers || []).filter((t) => !t.cancelledDate && c.accounts.some((a) => a.id === t.to || a.id === t.from) && c.untaggedMoves.some((x) => x.ref === t.id));
  const tag = async (tr) => { const tech = tagSel[tr.id]; if (!tech) return; const r = await srv().post('/api/p2/tag', { coll: 'transfers', recId: tr.id, dims: { technician: tech } }); if (r.data.ok) { toast('ok', 'نُسب ' + tr.no + ' إلى الفني.'); reload(); } else toast('err', r.data.error); };
  return html`<div className="stack">
    <${PageIntro} text="عهدة كل فني: ما استلمه، وما صرفه بمستندات معتمدة، وما ردّه. العهدة مسواة حين يصبح الرصيد صفراً.">
      <button className="btn primary sm" onClick=${() => setM({ mode: 'issue' })}><${Icon} n="plus" s=${15} />صرف عهدة</button>
      <button className="btn sm" onClick=${() => setM({ mode: 'return' })}><${Icon} n="transfer" s=${15} />استلام مرتجع</button>
    <//>
    <div className="kpis">
      <${Kpi} label="رصيد حسابات العهدة" value=${c.book} sub="في الدفاتر الآن" />
      <${Kpi} label="لدى الفنيين (منسوب)" value=${G.sum(c.technicians, (t) => t.balance)} />
      <${Kpi} label="غير منسوب لفني" value=${c.unassigned} sub="افتتاحي وقديم قبل المتابعة" />
    </div>
    ${c.reconciled ? html`<${Callout} kind="ok">مطابق: أرصدة الفنيين + غير المنسوب = رصيد العهدة في الدفاتر.<//>` : html`<${Callout} kind="err">غير مطابق لرصيد العهدة في الدفاتر. راجع فحص السلامة.<//>`}
    <${Panel} title="العهدة حسب الفني" tight>
      <div className="dense"><${Table} rows=${c.technicians} cols=${[
        { key: 'name', label: 'الفني' },
        { key: 'received', label: 'استلم', n: 1, render: (t) => money(t.received) },
        { key: 'spent', label: 'صرف بمستندات', n: 1, render: (t) => money(t.spent) },
        { key: 'returned', label: 'ردّ', n: 1, render: (t) => money(t.returned) },
        { key: 'balance', label: 'الرصيد لديه', n: 1, render: (t) => html`<b className="num">${money(t.balance)}</b>` },
        { key: 'pendingAmt', label: 'طلبات معلقة', n: 1, render: (t) => (t.pendingCount ? money(t.pendingAmt) + ' (' + t.pendingCount + ')' : '—') },
        { key: 'settled', label: 'الحالة', nosort: 1, render: (t) => (!t.tracked ? html`<${Badge} c="gray">لم تبدأ المتابعة<//>` : t.settled ? html`<${Badge} c="ok">مسواة<//>` : html`<${Badge} c="warn">مفتوحة<//>`) },
        { key: 'act', label: '', nosort: 1, render: (t) => (t.tracked && t.balance > 0 ? html`<button className="btn sm" onClick=${(e) => { e.stopPropagation(); setM({ mode: 'return', tech: t }); }}>تسوية</button>` : null) }]} /></div>
    <//>
    ${untaggedTr.length ? html`<${Panel} title="تحويلات عهدة قديمة غير منسوبة" sub="انسب كل تحويل إلى الفني الذي استلمه؛ لا يتغير أي مبلغ أو قيد">
      <ul style=${{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 8 }}>${untaggedTr.map((tr) => html`<li key=${tr.id} className="row" style=${{ gap: 8 }}><span className="num">${tr.no}</span><span>${sd(tr.date)}</span><span className="num">${money(tr.amount)}</span><span className="small muted">${c.accounts.some((a) => a.id === tr.to) ? 'إلى العهدة' : 'من العهدة'}</span>
        <${Sel} label=${'الفني المستلم لـ ' + tr.no} value=${tagSel[tr.id] || ''} onChange=${(v) => setTagSel((o) => Object.assign({}, o, { [tr.id]: v }))} options=${(s.technicians || []).map((t) => [t.id, t.name])} /><button className="btn sm" disabled=${!tagSel[tr.id]} onClick=${() => tag(tr)}>نسبة</button></li>`)}</ul>
    <//>` : null}
    <div className="small muted">${c.note}</div>
    ${m ? html`<${CustodyForm} mode=${m.mode} tech=${m.tech} onClose=${() => setM(null)} onDone=${(msg) => { toast('ok', msg); reload(); }} />` : null}
  </div>`;
}

/* ======================= 3) المستندات الواردة ======================= */
function DocDetail({ id, onClose, onChanged }) {
  const { state: s, toast } = useApp();
  const [d, err, reload] = useSrv('/api/docs/' + id, []);
  const [p, setP] = useState(null); const [dims, setDims] = useState({}); const [op, setOp] = useState(null);
  const [rej, setRej] = useState(''); const [ack, setAck] = useState(''); const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false);
  useEffect(() => { if (d && d.doc && d.doc.suggestion) { setP(Object.assign({}, d.doc.suggestion.payload, d.doc.fields && d.doc.fields.total && d.doc.fields.total.value != null ? { total: d.doc.fields.total.value } : {})); setDims(Object.assign({}, d.doc.suggestion.dims)); setOp(d.doc.suggestion.op); } }, [d]);
  if (err) return html`<${Modal} title="مستند" onClose=${onClose}><${Callout} kind="err">${err}<//><//>`;
  if (!d || !p) return html`<${Modal} title="مستند" onClose=${onClose}><p className="small muted">جارٍ التحميل…</p><//>`;
  const doc = d.doc; const open = doc.status === 'suggested' || doc.status === 'extracted';
  const set = (k) => (v) => setP((o) => Object.assign({}, o, { [k]: v && v.target ? (v.target.type === 'checkbox' ? v.target.checked : v.target.value) : v }));
  const save = async () => { setBusy(true); const r = await srv().post('/api/docs/' + id + '/update', { payload: p, dims, op }); setBusy(false); if (r.data.ok) { setMsg({ k: 'ok', t: 'حُفظ التصحيح. ما زال مقترحاً ولم يُسجَّل.' }); reload(); onChanged(); } else setMsg({ k: 'err', t: r.data.error }); return r.data.ok; };
  const approve = async () => {
    if (!(await save())) return;
    setBusy(true); const r = await srv().post('/api/docs/' + id + '/approve', { baseVersion: srv().version, ack: ack ? { reason: ack } : null }); await srv().poll(); setBusy(false);
    if (r.data.ok) { toast('ok', 'اعتُمد وسُجّل: ' + (r.data.msg || '')); onChanged(); onClose(); } else setMsg({ k: 'err', t: r.data.stale ? 'البيانات تغيّرت من جهاز آخر؛ حُدّثت. أعد الاعتماد.' : r.data.error });
  };
  const reject = async () => { if (rej.trim().length < 3) { setMsg({ k: 'err', t: 'اكتب سبب الرفض.' }); return; } const r = await srv().post('/api/docs/' + id + '/reject', { reason: rej }); if (r.data.ok) { toast('ok', 'رُفض المستند وحُفظ سببه.'); onChanged(); onClose(); } else setMsg({ k: 'err', t: r.data.error }); };
  const dupOnly = doc.checks.filter((c) => c.sev === 'error').length && doc.checks.filter((c) => c.sev === 'error').every((c) => /^dup_/.test(c.code));
  const F = doc.fields || {};
  const meta = { name: doc.name, type: doc.type, size: doc.size, sha: doc.sha, att: doc.att_id };
  return html`<${Modal} title=${'مستند ' + doc.id} sub=${(doc.suggestion && doc.suggestion.kindLabel) || ''} size="wide" onClose=${onClose}
    footer=${open ? html`<button className="btn primary" disabled=${busy} onClick=${approve}>اعتماد وتسجيل</button><button className="btn" disabled=${busy} onClick=${save}>حفظ التصحيح</button><button className="btn" onClick=${onClose}>إغلاق</button>` : html`<button className="btn" onClick=${onClose}>إغلاق</button>`}>
    ${msg ? html`<${Callout} kind=${msg.k}>${msg.t}<//>` : null}
    <div className="grid g2">
      <div className="stack">
        <${AttView} meta=${meta} />
        <div className="calc-box">${Object.keys(F).length ? Object.entries(F).map(([k, f]) => html`<div key=${k} className="kv"><span>${f.how || k}</span><span>${String(f.value)} <${Badge} c=${(P5_SRC[f.source] || ['', 'gray'])[1]} plain>${(P5_SRC[f.source] || [f.source])[0]}<//> <small className="muted">${Math.round((f.conf || 0) * 100)}%</small></span></div>`) : html`<div className="small muted">لم يُستخرج شيء آلياً. أدخل البيانات من المستند.</div>`}</div>
        ${doc.suggestion && doc.suggestion.reasons ? html`<ul className="small muted">${doc.suggestion.reasons.map((x, i) => html`<li key=${i}>${x}</li>`)}</ul>` : null}
      </div>
      <div className="stack">
        ${doc.checks.map((c, i) => html`<${Callout} key=${i} kind=${P5_SEV[c.sev] || 'info'}>${c.text}<//>`)}
        ${open ? html`<div className="form">
          <${Field} label="نوع العملية" id="dd-op"><${Sel} id="dd-op" value=${op} onChange=${setOp} placeholder=${false} options=${[['saveExpense', 'مصروف / فاتورة مورد'], ['addCollection', 'تحصيل من العميل (إيراد)']]} /><//>
          <${Field} label="التاريخ" id="dd-d"><input id="dd-d" type="date" value=${p.date || ''} onInput=${set('date')} /><//>
          ${op === 'saveExpense' ? html`
            <${Field} label="التصنيف" id="dd-c"><${Sel} id="dd-c" value=${p.category || ''} onChange=${set('category')} options=${s.settings.categories} /><//>
            <${Field} label="المورد" id="dd-v"><input id="dd-v" value=${p.vendor || ''} onInput=${set('vendor')} /><//>
            <${Field} label="الوصف" id="dd-ds" full><input id="dd-ds" value=${p.desc || ''} onInput=${set('desc')} /><//>
            <${Field} label="المبلغ قبل الضريبة" id="dd-a"><${MoneyIn} id="dd-a" value=${p.amount} onChange=${set('amount')} /><//>
            <${Field} label="الضريبة" id="dd-t"><${MoneyIn} id="dd-t" value=${p.vat} onChange=${set('vat')} /><//>
            <${Field} label="الإجمالي في الفاتورة" id="dd-tot" hint="كما هو مطبوع في الفاتورة؛ يجب أن يساوي المبلغ + الضريبة"><${MoneyIn} id="dd-tot" value=${p.total} onChange=${set('total')} /><//>
            <${Field} label="رقم الفاتورة" id="dd-r"><input id="dd-r" value=${p.docRef || ''} onInput=${set('docRef')} /><//>
            <${Field} label="المشروع" id="dd-p"><${Sel} id="dd-p" value=${p.projectId || ''} onChange=${set('projectId')} placeholder="غير مرتبط (مصروف عام)" options=${s.projects.map((x) => [x.id, x.code + ' — ' + x.name])} /><//>
            <${Field} label="المركبة" id="dd-vh"><${Sel} id="dd-vh" value=${dims.vehicle || ''} onChange=${(v) => setDims((o) => Object.assign({}, o, { vehicle: v }))} placeholder="غير مرتبط" options=${[[(s.vehicle && s.vehicle.id) || 'V1', 'المركبة ' + ((s.vehicle && s.vehicle.plate) || '')]]} /><//>
            <${Field} label="الفني" id="dd-tc"><${Sel} id="dd-tc" value=${dims.technician || ''} onChange=${(v) => setDims((o) => Object.assign({}, o, { technician: v }))} placeholder="غير مرتبط" options=${(s.technicians || []).map((t) => [t.id, t.name])} /><//>
            <${Field} label="تاريخ استحقاق السداد" id="dd-due"><input id="dd-due" type="date" value=${p.dueDate || ''} onInput=${set('dueDate')} /><//>` : html`
            <${Field} label="المستخلص" id="dd-x"><${Sel} id="dd-x" value=${p.extractId || ''} onChange=${set('extractId')} options=${(s.extracts || []).map((x) => ({ x, c: G.extractCalc(s, x) })).filter((o) => o.c.collectLimit > 0.005).map((o) => [o.x.id, o.x.no + ' — المتبقي ' + money(o.c.collectLimit)])} /><//>
            <${Field} label="المبلغ" id="dd-ca"><${MoneyIn} id="dd-ca" value=${p.amount} onChange=${set('amount')} /><//>
            <${Field} label="إلى حساب" id="dd-acc"><${Sel} id="dd-acc" value=${p.accountId || ''} onChange=${set('accountId')} options=${(s.accounts || []).filter((a) => a.type !== 'custody').map((a) => [a.id, a.name])} /><//>
            <${Field} label="مرجع الحوالة" id="dd-ref"><input id="dd-ref" value=${p.ref || ''} onInput=${set('ref')} /><//>`}
        </div>
        ${dupOnly ? html`<${Field} label="سبب الاعتماد رغم التكرار (إن كانت عملية مختلفة فعلاً)" id="dd-ack" full><input id="dd-ack" value=${ack} onInput=${(e) => setAck(e.target.value)} /><//>` : null}
        <div className="row" style=${{ gap: 6 }}><input aria-label="سبب الرفض" placeholder="سبب الرفض" value=${rej} onInput=${(e) => setRej(e.target.value)} style=${{ flex: 1 }} /><button className="btn" onClick=${reject}>رفض المستند</button></div>
        <div className="note">لا يُسجَّل أي قيد قبل ضغط «اعتماد وتسجيل». يُحفظ في سجل التدقيق ما اقترحه النظام وما غيّرته.</div>` : html`<${Callout} kind=${doc.status === 'posted' ? 'ok' : 'info'}>${doc.status === 'posted' ? 'سُجّل بالعملية ' + doc.posted_op + ' (' + doc.posted_rec_id + ') بواسطة ' + doc.reviewed_by + '.' : 'مرفوض: ' + (doc.review_note || '')}<//>`}
        <details><summary className="small">تاريخ المستند</summary><ul className="small muted">${d.events.map((e, i) => html`<li key=${i}>${e.ts.slice(0, 16).replace('T', ' ')} — ${e.actor || ''} — ${e.action}</li>`)}</ul></details>
      </div>
    </div>
  <//>`;
}
function Inbox() {
  const { toast } = useApp();
  const [tab, setTab] = useState('open');
  const [d, err, reload] = useSrv('/api/docs', []);
  const [open, setOpen] = useState(null); const [busy, setBusy] = useState(false);
  const docs = d ? d.docs : [];
  const rows = docs.filter((x) => (tab === 'open' ? ['received', 'extracted', 'suggested'].includes(x.status) : tab === 'posted' ? x.status === 'posted' : x.status === 'rejected'));
  const up = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    setBusy(true);
    try { const m = await window.GXAtt.fromFile(f); const r = await srv().post('/api/docs', { att: m.att }); if (r.data.ok) { toast('ok', 'استُلم المستند ' + r.data.doc.id + '. راجعه ثم اعتمده.'); reload(); setOpen(r.data.doc.id); } else toast('err', r.data.error); }
    catch (x) { toast('err', 'تعذّر رفع الملف: ' + x.message); }
    setBusy(false);
  };
  return html`<div className="stack">
    <${PageIntro} text="ارفع فاتورة مورد أو إشعار دفع من العميل. يقرأ النظام بياناته ويقترح التسجيل، ولا يُسجَّل شيء إلا باعتمادك.">
      <label className="btn primary sm"><${Icon} n="plus" s=${15} />${busy ? 'جارٍ الرفع…' : 'رفع مستند'}<input type="file" accept="application/pdf,image/*" onChange=${up} hidden aria-label="رفع مستند" /></label>
    <//>
    ${err ? html`<${Callout} kind="err">${err}<//>` : null}
    <${Tabs} value=${tab} onChange=${setTab} tabs=${[['open', 'بانتظار المراجعة', docs.filter((x) => ['received', 'extracted', 'suggested'].includes(x.status)).length], ['posted', 'مسجلة'], ['rejected', 'مرفوضة']]} />
    <div className="dense"><${Table} rows=${rows} onRow=${(r) => setOpen(r.id)} empty=${html`<${Empty} title="لا مستندات هنا">ارفع فاتورة PDF أو صورة.<//>`} cols=${[
      { key: 'received_at', label: 'الوصول', render: (x) => x.received_at.slice(0, 16).replace('T', ' ') },
      { key: 'name', label: 'الملف' },
      { key: 'kind', label: 'النوع', render: (x) => (x.suggestion && x.suggestion.kindLabel) || '—' },
      { key: 'amount', label: 'المبلغ', n: 1, render: (x) => { const t = x.fields && (x.fields.total || x.fields.amount); return t ? money(t.value) : '—'; } },
      { key: 'checks', label: 'الفحوص', render: (x) => { const e = x.checks.filter((c) => c.sev === 'error').length, w = x.checks.filter((c) => c.sev === 'warn').length; return e ? html`<${Badge} c="err">${e} يمنع الاعتماد<//>` : w ? html`<${Badge} c="warn">${w} تنبيه<//>` : html`<${Badge} c="ok">سليم<//>`; } },
      { key: 'status', label: 'الحالة', render: (x) => html`<${Badge} c=${P5_STATUS[x.status][1]}>${P5_STATUS[x.status][0]}<//>` }]} /></div>
    ${open ? html`<${DocDetail} id=${open} onClose=${() => setOpen(null)} onChanged=${reload} />` : null}
  </div>`;
}

/* ======================= الإضافة إلى القائمة ======================= */
window.GXPhase2 = {
  extendNav(NAV, SIDE) {
    NAV.push(['board', 'لوحة المالك', OwnerBoard, ['manager', 'accountant'], 'home']);
    NAV.push(['custody', 'عهد الفنيين', Custody, ['manager', 'accountant'], 'ops']);
    NAV.push(['inbox', 'المستندات الواردة', Inbox, ['manager', 'accountant'], 'money']);
    SIDE[0][1].push('board');
    SIDE[1][1].push('inbox');
    const res = SIDE.find((x) => x[0] === 'الموارد'); if (res) res[1].push('custody');
  },
  extendShort(SHORT) { Object.assign(SHORT, { board: 'لوحة المالك', custody: 'عهد الفنيين', inbox: 'المستندات الواردة' }); },
  extendIcons(IC) { Object.assign(IC, { board: 'dashboard', custody: 'wallet', inbox: 'doc' }); }
};
