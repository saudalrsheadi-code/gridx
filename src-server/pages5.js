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
const P5_CLS = [['tax_invoice', 'فاتورة ضريبية'], ['simplified', 'فاتورة ضريبية مبسطة'], ['receipt', 'إيصال عادي (غير ضريبي)'], ['none', 'بدون مستند']];

/* ======================= 1) لوحة المالك ======================= */
// فترات جاهزة (المرحلة الرابعة): اليوم، هذا الشهر، الشهر الماضي، هذا الربع، هذه السنة
function p5Preset(k, today) {
  const t = today || G.todayISO(); const y = +t.slice(0, 4), m = +t.slice(5, 7); const pad = (x) => String(x).padStart(2, '0');
  const last = (yy, mm) => yy + '-' + pad(mm) + '-' + pad(new Date(Date.UTC(yy, mm, 0)).getUTCDate());
  if (k === 'today') return [t, t];
  if (k === 'month') return [t.slice(0, 8) + '01', t];
  if (k === 'prev') { const yy = m === 1 ? y - 1 : y, mm = m === 1 ? 12 : m - 1; return [yy + '-' + pad(mm) + '-01', last(yy, mm)]; }
  if (k === 'quarter') { const q0 = Math.floor((m - 1) / 3) * 3 + 1; return [y + '-' + pad(q0) + '-01', t]; }
  return [y + '-01-01', t];
}
const P5_PRESETS = [['month', 'هذا الشهر'], ['prev', 'الشهر الماضي'], ['quarter', 'هذا الربع'], ['year', 'هذه السنة']];
const P5_ASEV = { err: 'err', warn: 'warn', info: 'info' };
const p5List = { listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 8 };

function OwnerBoard() {
  const { state: s, go } = useApp();
  const [per, setPer] = useState('month');
  const [from, to] = p5Preset(per); const today = G.todayISO();
  const d = useMemo(() => G.dashboard(s, from, to, today), [s, per]);
  const pc = useMemo(() => P5.GA.projectCost(s, from, to), [s, per]);
  const receivable = useMemo(() => G.sum((s.extracts || []).map((x) => G.extractCalc(s, x, today)), (c) => (c.isApproved ? c.collectLimit : 0)), [s]);
  const oblAll = useMemo(() => G.obligations(s, today).filter((o) => o.amount > 0).map((o) => Object.assign({ d: o.due ? G.daysBetween(today, o.due) : null }, o)).sort((a, b) => ((a.due || '9') < (b.due || '9') ? -1 : 1)), [s]);
  const overdue = oblAll.filter((o) => o.d != null && o.d < 0), near = oblAll.filter((o) => o.d != null && o.d >= 0 && o.d <= 30);
  const custBal = useMemo(() => G.sum((d.accts || []).filter((a) => a.type === 'custody'), (a) => a.balance), [s]);
  const [ap] = useSrv('/api/p2/approvals', [s]);
  const [cu] = useSrv('/api/p2/custody', [s]);
  const [fu] = useSrv('/api/fm/followup?from=' + from + '&asOf=' + today, [s, per]);
  const [dy] = useSrv('/api/fm/daily', [s]);
  const partnerContrib = useMemo(() => G.sum(s.partners || [], (p) => { const x = G.partnerSummary(s, p.id); return x.original + x.additional; }), [s]);
  const q = ap ? [['طلبات مصروف من الفنيين', ap.expenses.count, ap.expenses.amount, 'vatdocs'], ['مستندات واردة للمراجعة', ap.documents.count, null, 'inbox'], ['مساهمات شركاء مسودة', ap.contributions.count, ap.contributions.amount, 'partners'], ['مستخلصات مرفوعة للاعتماد', ap.extracts.count, null, 'extracts'], ['طلبات إقفال شهري', fu ? fu.closeRequests.length : 0, null, 'close']] : [];
  const perLabel = (P5_PRESETS.find((x) => x[0] === per) || [])[1];
  return html`<div className="stack">
    <${PageIntro} text=${perLabel + ': من ' + sd(from) + ' إلى ' + sd(to) + '. كل رقم من المحرك نفسه؛ اضغط الرقم لعرض العمليات التي كوّنته.'}><${Seg} label="الفترة" value=${per} onChange=${setPer} options=${P5_PRESETS} /><//>
    ${fu && fu.alerts.length ? html`<${Panel} title="تنبيهات مهمة" sub=${fu.alerts.length + ' تنبيه'}><ul style=${p5List}>${fu.alerts.map((a, i) => html`<li key=${i}><${Callout} kind=${P5_ASEV[a.sev] || 'info'}><button className="link" onClick=${() => go(a.go)}>${a.text}</button><//></li>`)}</ul><//>` : null}
    <div className="kpis">
      <${Kpi} label="النقد والبنوك" value=${d.cash} src=${{ k: 'cash', from, to }} sub="البنك والصندوق والعهد الآن" />
      <${Kpi} label=${'إيرادات ' + perLabel} value=${d.pnl.revenue} src=${{ k: 'revenue', from, to }} sub="مستخلصات معتمدة قبل الضريبة" />
      <${Kpi} label=${'مصروفات ' + perLabel} value=${d.pnl.opex} src=${{ k: 'opex', from, to }} sub="تشغيلية، دون الرأسمالية والضريبة القابلة للخصم" />
      <${Kpi} label="الربح التشغيلي" value=${d.pnl.opProfit} src=${{ k: 'opProfit', from, to }} tone=${d.pnl.opProfit < 0 ? 'err' : null} sub="الربح ليس نقداً" />
      <${Kpi} label="المستحقات من العميل" value=${d.approvedUncollected} src=${{ k: 'receivable', from, to }} sub=${'قابل للتحصيل الآن ' + money(receivable) + ' · استبقاء محتجز ' + money(G.r2(d.approvedUncollected - receivable))} />
      <${Kpi} label="الالتزامات المستحقة" value=${G.r2(G.sum(overdue, (o) => o.amount) + G.sum(near, (o) => o.amount))} src=${{ k: 'payables', from, to }} tone=${overdue.length ? 'err' : null} sub=${'متأخرة ' + money(G.sum(overdue, (o) => o.amount)) + ' · خلال 30 يوماً ' + money(G.sum(near, (o) => o.amount)) + ' · كل المفتوحة ' + money(G.sum(oblAll, (o) => o.amount))} />
      <${Kpi} label="العهد لدى الفنيين" value=${custBal} sub=${cu ? (cu.technicians.filter((x) => x.tracked && !x.settled).length + ' فني بعهدة غير مسواة' + (cu.unassigned ? ' · غير منسوب ' + money(cu.unassigned) : '')) : 'رصيد حسابات العهدة في الدفاتر'} onGo=${() => go('custody')} />
      <${Kpi} label="مستحقات الشركاء" value=${G.r2((d.partnerLiab || 0) + (d.divUnpaid || 0))} src=${{ k: 'partnerLiab', from, to }} sub=${'قروض وسلف ومصروفات ' + money(d.partnerLiab || 0) + ' · أرباح غير مدفوعة ' + money(d.divUnpaid || 0)} />
      <${Kpi} label="مساهمات الشركاء" value=${partnerContrib} sub="رأس المال الأصلي والإضافي المعتمد" onGo=${() => go('partners')} />
    </div>
    <${Panel} title="تحتاج قرارك" sub="عمليات بانتظار الاعتماد">
      ${!ap ? html`<p className="small muted">جارٍ التحميل…</p>` : html`<div className="grid g2">${q.map(([l, n, a, pg]) => html`<button key=${l} className="btn" style=${{ justifyContent: 'space-between' }} onClick=${() => go(pg)} disabled=${!n}><span style=${{ whiteSpace: 'normal', textAlign: 'start', minWidth: 0 }}>${l}</span><span className="num strong" style=${{ flexShrink: 0 }}>${n}${a ? ' · ' + money(a) : ''}</span></button>`)}</div>`}
    <//>
    ${dy ? html`<${Panel} title=${'ملخص اليوم ' + sd(dy.date)} sub="ما دخل وما خرج اليوم، وأين النقد الآن" actions=${html`<button className="btn sm" onClick=${() => go('followup', 'daily')}>الملخص الكامل</button>`}>
      <div className="grid g2">
        <div className="calc-box"><div className="kv"><span>دخل اليوم</span><span className="num">${money(dy.today.in)}</span></div><div className="kv"><span>خرج اليوم</span><span className="num">${money(dy.today.out)}</span></div><div className="kv"><span>الصافي</span><span className="num strong">${money(dy.today.net)}</span></div></div>
        <div className="calc-box">${dy.accounts.filter((a) => Math.abs(a.balance) > 0.005).map((a) => html`<div key=${a.id} className="kv"><span>${a.name}</span><span className="num">${money(a.balance)}</span></div>`)}</div>
      </div>
    <//>` : null}
    <${Panel} title="أداء المشاريع" sub=${perLabel + ': الإيراد − المصروفات المباشرة؛ غير الموزعة في بند مستقل'} actions=${html`<button className="btn sm" onClick=${() => go('projects')}>المشاريع</button>`}>
      <div className="dense"><${Table} rows=${pc.projects} onRow=${() => go('projects')} cols=${[
        { key: 'name', label: 'المشروع', render: (p) => p.code + ' — ' + p.name },
        { key: 'revenue', label: 'الإيراد', n: 1, render: (p) => money(p.revenue) },
        { key: 'direct', label: 'المصروفات المباشرة', n: 1, render: (p) => money(p.direct) },
        { key: 'contribution', label: 'نتيجة المشروع', n: 1, render: (p) => html`<span className=${p.contribution < 0 ? 'neg' : ''}>${money(p.contribution)}</span>` },
        { key: 'margin', label: 'الهامش', n: 1, render: (p) => (p.margin == null ? '—' : p.margin.toFixed(1) + '%') }]} /></div>
      <div className="small muted" style=${{ marginTop: 8 }}>غير موزعة على المشاريع: ${money(pc.unallocated.total)} — ${pc.reconciled.all ? 'المجموع يطابق قائمة الدخل.' : 'تنبيه: لا يطابق قائمة الدخل.'}</div>
    <//>
    <div className="grid g2">
      <${Panel} title="عمليات غير معتادة" sub="أكبر من 3 أضعاف المعتاد، أو مشابهة لعملية أخرى، أو كبيرة بلا مستند">
        ${fu && fu.unusual.length ? html`<ul style=${p5List}>${fu.unusual.slice(0, 8).map((e, i) => html`<li key=${i} className="row" style=${{ justifyContent: 'space-between' }}><button className="link" onClick=${() => go('expenses', e.id)}>${e.no} — ${e.why}</button><span className="num">${money(e.amount)}</span></li>`)}</ul>` : html`<p className="small muted">لا عمليات غير معتادة في الفترة.</p>`}
      <//>
      <${Panel} title="التزامات متأخرة وقادمة" sub="المتأخرة ثم خلال 30 يوماً">
        ${overdue.length + near.length ? html`<ul style=${p5List}>${overdue.concat(near).slice(0, 10).map((o, i) => html`<li key=${i} className="row" style=${{ justifyContent: 'space-between' }}><button className="link" onClick=${() => go('liabilities')}>${o.label || o.ref}${o.party ? ' — ' + o.party : ''}</button><span className="num">${money(o.amount)} <small className=${o.d < 0 ? 'neg' : 'muted'}>${sd(o.due)}${o.d < 0 ? ' (متأخر ' + -o.d + ' يوماً)' : ''}</small></span></li>`)}</ul>` : html`<p className="small muted">لا التزامات متأخرة أو مستحقة خلال 30 يوماً.</p>`}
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
  const save = async (chain) => { setBusy(true); const r = await srv().post('/api/docs/' + id + '/update', { payload: p, dims, op }); setBusy(false); if (r.data.ok) { setMsg({ k: 'ok', t: 'حُفظ التصحيح. ما زال مقترحاً ولم يُسجَّل.' }); if (chain !== true) { reload(); onChanged(); } } else setMsg({ k: 'err', t: r.data.error }); return r.data.ok; };
  const approve = async () => {
    if (!(await save(true))) return;
    setBusy(true); const r = await srv().post('/api/docs/' + id + '/approve', { baseVersion: srv().version, ack: ack ? { reason: ack } : null }); await srv().poll(); setBusy(false);
    if (r.data.ok) { toast('ok', 'اعتُمد وسُجّل: ' + (r.data.msg || '')); onChanged(); onClose(); } else setMsg({ k: 'err', t: r.data.stale ? 'البيانات تغيّرت من جهاز آخر؛ حُدّثت. أعد الاعتماد.' : r.data.error });
  };
  const reject = async () => { if (rej.trim().length < 3) { setMsg({ k: 'err', t: 'اكتب سبب الرفض.' }); return; } const r = await srv().post('/api/docs/' + id + '/reject', { reason: rej }); if (r.data.ok) { toast('ok', 'رُفض المستند وحُفظ سببه.'); onChanged(); onClose(); } else setMsg({ k: 'err', t: r.data.error }); };
  const dupOnly = doc.checks.filter((c) => c.sev === 'error').length && doc.checks.filter((c) => c.sev === 'error').every((c) => /^dup_/.test(c.code));
  const F = doc.fields || {};
  const meta = { name: doc.name, type: doc.type, size: doc.size, sha: doc.sha, att: doc.att_id };
  return html`<${Modal} title=${'مستند ' + doc.id} sub=${(doc.suggestion && doc.suggestion.kindLabel) || ''} size="wide" onClose=${onClose}
    footer=${open ? html`<button className="btn primary" disabled=${busy} onClick=${approve}>اعتماد وتسجيل</button><button className="btn" disabled=${busy} onClick=${() => save()}>حفظ التصحيح</button><button className="btn" onClick=${onClose}>إغلاق</button>` : html`<button className="btn" onClick=${onClose}>إغلاق</button>`}>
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
          <${Field} label="نوع العملية" id="dd-op"><${Sel} id="dd-op" value=${op} onChange=${setOp} placeholder=${false} options=${[['saveExpense', 'مصروف / فاتورة مورد'], ['addCollection', 'تحصيل من العميل (إيراد)'], ['payExpense', 'سداد فاتورة مورد (حوالة صادرة)']]} /><//>
          <${Field} label="التاريخ" id="dd-d"><input id="dd-d" type="date" value=${p.date || ''} onInput=${set('date')} /><//>
          ${op === 'saveExpense' ? html`
            <${Field} label="التصنيف" id="dd-c"><${Sel} id="dd-c" value=${p.category || ''} onChange=${set('category')} options=${s.settings.categories} /><//>
            <${Field} label="المورد" id="dd-v"><input id="dd-v" value=${p.vendor || ''} onInput=${set('vendor')} /><//>
            <${Field} label="الوصف" id="dd-ds" full><input id="dd-ds" value=${p.desc || ''} onInput=${set('desc')} /><//>
            <${Field} label="المبلغ قبل الضريبة" id="dd-a"><${MoneyIn} id="dd-a" value=${p.amount} onChange=${set('amount')} /><//>
            <${Field} label="الضريبة" id="dd-t"><${MoneyIn} id="dd-t" value=${p.vat} onChange=${set('vat')} /><//>
            <${Field} label="الإجمالي في الفاتورة" id="dd-tot" hint="كما هو مطبوع في الفاتورة؛ يجب أن يساوي المبلغ + الضريبة"><${MoneyIn} id="dd-tot" value=${p.total} onChange=${set('total')} /><//>
            <${Field} label="رقم الفاتورة" id="dd-r"><input id="dd-r" value=${p.docRef || ''} onInput=${set('docRef')} /><//>
            <${Field} label="نوع المستند" id="dd-dc" hint="ضريبة المدخلات لا تُخصم إلا بفاتورة ضريبية مستوفية"><${Sel} id="dd-dc" value=${p.docClass || ''} onChange=${set('docClass')} placeholder="اختر نوع المستند" options=${P5_CLS} /><//>
            ${p.docClass === 'tax_invoice' || p.docClass === 'simplified' ? html`<${Field} label="الرقم الضريبي للمورد" id="dd-vn" hint="15 رقماً يبدأ وينتهي بـ 3"><input id="dd-vn" inputMode="numeric" value=${p.vendorVatNo || ''} onInput=${set('vendorVatNo')} /><//>` : null}
            <${Field} label="المشروع" id="dd-p"><${Sel} id="dd-p" value=${p.projectId || ''} onChange=${set('projectId')} placeholder="غير مرتبط (مصروف عام)" options=${s.projects.map((x) => [x.id, x.code + ' — ' + x.name])} /><//>
            <${Field} label="المركبة" id="dd-vh"><${Sel} id="dd-vh" value=${dims.vehicle || ''} onChange=${(v) => setDims((o) => Object.assign({}, o, { vehicle: v }))} placeholder="غير مرتبط" options=${[[(s.vehicle && s.vehicle.id) || 'V1', 'المركبة ' + ((s.vehicle && s.vehicle.plate) || '')]]} /><//>
            <${Field} label="الفني" id="dd-tc"><${Sel} id="dd-tc" value=${dims.technician || ''} onChange=${(v) => setDims((o) => Object.assign({}, o, { technician: v }))} placeholder="غير مرتبط" options=${(s.technicians || []).map((t) => [t.id, t.name])} /><//>
            <${Field} label="تاريخ استحقاق السداد" id="dd-due"><input id="dd-due" type="date" value=${p.dueDate || ''} onInput=${set('dueDate')} /><//>` : op === 'payExpense' ? html`
            <${Field} label="الفاتورة المسددة" id="dd-bill" full><${Sel} id="dd-bill" value=${p.expenseId || ''} onChange=${set('expenseId')} placeholder="اختر الفاتورة" options=${(s.expenses || []).filter((e) => e.status === 'approved' && e.funding !== 'partner').map((e) => ({ e, c: G.expenseCalc(s, e) })).filter((o) => o.c.remaining > 0.005).map((o) => [o.e.id, o.e.no + ' — ' + (o.e.vendor || o.e.desc) + ' — المتبقي ' + money(o.c.remaining)])} /><//>
            ${doc.suggestion && doc.suggestion.matches && doc.suggestion.matches.length ? html`<div className="full small"><div className="muted">فواتير مطابقة (اضغط للاختيار):</div>${doc.suggestion.matches.map((m) => html`<button key=${m.id} type="button" className=${'btn sm' + (p.expenseId === m.id ? ' primary' : '')} style=${{ margin: 2 }} onClick=${() => setP((o) => Object.assign({}, o, { expenseId: m.id }))}>${m.no} · ${money(m.remaining)} · ${(m.why || []).join('، ')}</button>`)}</div>` : null}
            <${Field} label="المبلغ" id="dd-pa"><${MoneyIn} id="dd-pa" value=${p.amount} onChange=${set('amount')} /><//>
            <${Field} label="من حساب" id="dd-pacc"><${Sel} id="dd-pacc" value=${p.accountId || ''} onChange=${set('accountId')} options=${(s.accounts || []).filter((a) => a.type !== 'custody').map((a) => [a.id, a.name])} /><//>
            <${Field} label="مرجع الحوالة" id="dd-pref"><input id="dd-pref" value=${p.ref || ''} onInput=${set('ref')} /><//>` : html`
            <${Field} label="المستخلص" id="dd-x"><${Sel} id="dd-x" value=${p.extractId || ''} onChange=${set('extractId')} options=${(s.extracts || []).map((x) => ({ x, c: G.extractCalc(s, x) })).filter((o) => o.c.collectLimit > 0.005).map((o) => [o.x.id, o.x.no + ' — المتبقي ' + money(o.c.collectLimit)])} /><//>
            <${Field} label="المبلغ" id="dd-ca"><${MoneyIn} id="dd-ca" value=${p.amount} onChange=${set('amount')} /><//>
            <${Field} label="إلى حساب" id="dd-acc"><${Sel} id="dd-acc" value=${p.accountId || ''} onChange=${set('accountId')} options=${(s.accounts || []).filter((a) => a.type !== 'custody').map((a) => [a.id, a.name])} /><//>
            <${Field} label="مرجع الحوالة" id="dd-ref"><input id="dd-ref" value=${p.ref || ''} onInput=${set('ref')} /><//>`}
        </div>
        ${d.preview ? html`<div className="calc-box"><div className="small strong">القيد المقترح عند الاعتماد${d.preview.vatNote ? ' — ' + d.preview.vatNote : ''}</div>
          ${d.preview.ok ? (d.preview.lines.length ? d.preview.lines.map((l, i) => html`<div key=${i} className="kv"><span>${l.acc} ${l.name}</span><span className="num">${l.dr ? 'مدين ' + money(l.dr) : 'دائن ' + money(l.cr)}</span></div>`) : html`<div className="small muted">${d.preview.note}</div>`) : html`<div className="small muted">لا يمكن توليد القيد بعد: ${d.preview.error}</div>`}
          <div className="small muted">اقتراح للمراجعة فقط؛ لا يُسجَّل شيء قبل «اعتماد وتسجيل». يتحدّث بعد «حفظ التصحيح».</div></div>` : null}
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

/* ======================= المرحلة الرابعة: المستندات والضريبة ======================= */
const P5_VST = { deductible: 'ok', not_deductible: 'warn', no_vat: 'gray', not_registered: 'gray', pending: 'blue', legacy: 'gray', imported: 'warn' };
function ClassifyForm({ e, claim, onClose, onDone }) {
  const { toast } = useApp();
  const total = G.r2(e.amount + e.vat);
  const [f, setF] = useState({ docClass: '', vendorVatNo: '', vat: claim || '', docRef: e.docRef === 'صورة مرفقة' ? '' : (e.docRef || ''), vendor: e.vendor || '' });
  const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((o) => Object.assign({}, o, { [k]: v && v.target ? v.target.value : v }));
  const vatOk = f.docClass === 'tax_invoice' || f.docClass === 'simplified';
  const go = async () => {
    if (!f.docClass) { setErr('اختر نوع المستند.'); return; }
    setBusy(true); const r = await srv().post('/api/expenses/' + e.id + '/classify', Object.assign({}, f, { vat: vatOk ? Number(f.vat) || 0 : 0, baseVersion: srv().version })); await srv().poll(); setBusy(false);
    if (r.data.ok) { toast('ok', r.data.msg || 'صُنّف واعتُمد.'); onDone(); onClose(); } else setErr(r.data.stale ? 'البيانات تغيّرت من جهاز آخر؛ حُدّثت. أعد المحاولة.' : r.data.error);
  };
  return html`<${Modal} title=${'تصنيف المستند واعتماد ' + e.no} sub=${(e.desc || '') + ' — الإجمالي ' + money(total)} onClose=${onClose}
    footer=${html`<button className="btn primary" disabled=${busy} onClick=${go}>تصنيف واعتماد</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    ${err ? html`<${Callout} kind="err">${err}<//>` : null}
    ${e.receipt ? html`<${AttView} meta=${e.receipt} />` : html`<${Callout} kind="warn">لا صورة مرفقة بالطلب: لا يمكن خصم الضريبة؛ اختر «إيصال عادي» أو «بدون مستند».<//>`}
    <div className="form">
      <${Field} label="نوع المستند" id="cf-dc" full><${Sel} id="cf-dc" value=${f.docClass} onChange=${set('docClass')} placeholder="اختر نوع المستند" options=${P5_CLS} /><//>
      ${vatOk ? html`
        <${Field} label="الرقم الضريبي للمورد" id="cf-vn" hint="15 رقماً يبدأ وينتهي بـ 3"><input id="cf-vn" inputMode="numeric" value=${f.vendorVatNo} onInput=${set('vendorVatNo')} /><//>
        <${Field} label="الضريبة في الفاتورة" id="cf-vat" hint=${'تقدير الفني ' + money(claim || 0)}><${MoneyIn} id="cf-vat" value=${f.vat} onChange=${set('vat')} /><//>
        <${Field} label="رقم الفاتورة" id="cf-ref"><input id="cf-ref" value=${f.docRef} onInput=${set('docRef')} /><//>` : null}
      <${Field} label="المورد" id="cf-v"><input id="cf-v" value=${f.vendor} onInput=${set('vendor')} /><//>
    </div>
    <div className="note">${vatOk ? 'يُسجَّل المصروف ' + money(G.r2(total - (Number(f.vat) || 0))) + ' وضريبة مدخلات قابلة للخصم ' + money(Number(f.vat) || 0) + ' إذا استوفى المستند الشروط.' : f.docClass ? 'يُسجَّل المبلغ كاملاً ' + money(total) + ' مصروفاً دون ضريبة مدخلات.' + (f.docClass === 'none' ? ' ويظهر تنبيه «غير موثق» للمالك والمحاسب.' : '') : 'اختر نوع المستند كما هو أمامك.'}</div>
  <//>`;
}
function VatDocs() {
  const { state: s, go } = useApp();
  const [tab, setTab] = useState('pending');
  const [per, setPer] = useState('month'); const [from, to] = p5Preset(per);
  const [c, err, reload] = useSrv('/api/expenses/classes', [s]);
  const [m, setM] = useState(null);
  if (err) return html`<${Callout} kind="err">${err}<//>`;
  if (!c) return html`<p className="small muted">جارٍ التحميل…</p>`;
  const L = c.labels; const K = c.classes;
  const pend = (s.expenses || []).filter((e) => e.status === 'pending');
  const rows = (s.expenses || []).filter((e) => e.status === 'approved' && G.inRange(e.date, from, to)).map((e) => { const k = K[e.id]; return Object.assign({ cls: k ? k.class : 'legacy', vst: k ? k.vat_status : 'legacy', shown: k ? k.vat_shown : e.vat, total: G.r2(e.amount + e.vat), missing: k && k.missing ? JSON.parse(k.missing) : [] }, e); });
  const sumBy = (key) => { const o = {}; rows.forEach((r) => { const x = (o[r[key]] = o[r[key]] || { n: 0, total: 0, vat: 0, shown: 0 }); x.n++; x.total += r.total; x.vat += r.vat; x.shown += r.shown || 0; }); return o; };
  const byC = sumBy('cls'), byV = sumBy('vst');
  const ded = G.r2(G.sum(rows, (r) => r.vat)), lost = G.r2(G.sum(rows.filter((r) => r.vst === 'not_deductible'), (r) => r.shown || 0));
  const lbl = (k) => L.classes[k] || (k === 'legacy' ? 'قبل تطبيق السياسة' : k);
  return html`<div className="stack">
    <${PageIntro} text="نوع مستند كل مصروف وحالة ضريبته. ضريبة المدخلات لا تُخصم إلا بفاتورة ضريبية مستوفية؛ الإيصال العادي يُسجَّل مبلغه كاملاً مصروفاً، والمصروف بلا مستند يُنبَّه عليه." />
    <${Tabs} value=${tab} onChange=${setTab} tabs=${[['pending', 'بانتظار التصنيف', pend.length], ['register', 'سجل المستندات والضريبة', null]]} />
    ${tab === 'pending' ? html`<${Panel} title="طلبات الفنيين بانتظار التصنيف والاعتماد" sub="الفني يرسل الإجمالي فقط؛ المحاسب يحدد نوع المستند">
      <div className="dense"><${Table} rows=${pend} empty="لا طلبات بانتظار التصنيف." cols=${[
        { key: 'no', label: 'الرقم' }, { key: 'date', label: 'التاريخ', render: (e) => sd(e.date) }, { key: 'desc', label: 'الوصف' },
        { key: 't', label: 'الإجمالي', n: 1, render: (e) => money(G.r2(e.amount + e.vat)) },
        { key: 'cl', label: 'ضريبة يقدّرها الفني', n: 1, render: (e) => money((K[e.id] && K[e.id].vat_shown) || 0) },
        { key: 'r', label: 'المستند', render: (e) => (e.receipt ? 'صورة مرفقة' : html`<${Badge} c="warn">بلا صورة<//>`) },
        { key: 'a', label: '', render: (e) => html`<button className="btn sm primary" onClick=${() => setM(e)}>تصنيف واعتماد</button>` }]} /></div>
    <//>` : html`
      <div className="row"><${Seg} label="الفترة" value=${per} onChange=${setPer} options=${P5_PRESETS} /><span className="small muted">${sd(from)} — ${sd(to)}</span></div>
      <div className="kpis">
        <${Kpi} label="ضريبة مدخلات قابلة للخصم" value=${ded} sub="من فواتير ضريبية مستوفية فقط" />
        <${Kpi} label="ضريبة حُمّلت على المصروف" value=${lost} sub="إيصالات ومصروفات دون فاتورة ضريبية" />
        <${Kpi} label="مصروفات غير موثقة" value=${G.r2(((byC.none || {}).total) || 0)} raw=${null} sub=${((byC.none || {}).n || 0) + ' مصروف بلا مستند'} tone=${(byC.none || {}).n ? 'warn' : null} />
      </div>
      <div className="grid g2">
        <${Panel} title="حسب نوع المستند">${!rows.length ? html`<p className="small muted">لا مصروفات معتمدة في الفترة.</p>` : null}<div className="calc-box" hidden=${!rows.length}>${Object.keys(byC).map((k) => html`<div key=${k} className="kv"><span>${lbl(k)} (${byC[k].n})</span><span className="num">${money(byC[k].total)}</span></div>`)}</div><//>
        <${Panel} title="حسب حالة الضريبة">${!rows.length ? html`<p className="small muted">لا مصروفات معتمدة في الفترة.</p>` : null}<div className="calc-box" hidden=${!rows.length}>${Object.keys(byV).map((k) => html`<div key=${k} className="kv"><span>${L.vat[k] || k} (${byV[k].n})</span><span className="num">${money(k === 'deductible' ? byV[k].vat : byV[k].shown)}</span></div>`)}</div><//>
      </div>
      <${Panel} title="سجل المصروفات المعتمدة" sub=${rows.length + ' سجل'}>
        <div className="dense"><${Table} rows=${rows} onRow=${(r) => go('expenses', r.id)} empty="لا مصروفات معتمدة في الفترة." cols=${[
          { key: 'no', label: 'الرقم' }, { key: 'date', label: 'التاريخ', render: (r) => sd(r.date) }, { key: 'vendor', label: 'المورد' },
          { key: 'cls', label: 'نوع المستند', render: (r) => html`<${Badge} c=${r.cls === 'none' ? 'warn' : r.cls === 'tax_invoice' || r.cls === 'simplified' ? 'teal' : 'gray'} plain>${lbl(r.cls)}<//>` },
          { key: 'vst', label: 'حالة الضريبة', render: (r) => html`<${Badge} c=${P5_VST[r.vst] || 'gray'} plain>${L.vat[r.vst] || r.vst}<//>` },
          { key: 'amount', label: 'المصروف', n: 1, render: (r) => money(r.amount) },
          { key: 'vat', label: 'ضريبة مخصومة', n: 1, render: (r) => money(r.vat) },
          { key: 'total', label: 'الإجمالي', n: 1, render: (r) => money(r.total) }]} /></div>
      <//>`}
    ${m ? html`<${ClassifyForm} e=${m} claim=${(K[m.id] && K[m.id].vat_shown) || 0} onClose=${() => setM(null)} onDone=${reload} />` : null}
  </div>`;
}

/* ======================= المرحلة الرابعة: الإقفال الشهري ======================= */
const P5_CST = { open: ['مفتوح', 'gray'], requested: ['طلب إقفال بانتظار المالك', 'blue'], closed: ['مقفل', 'ok'] };
const P5_CEV = { requested: 'طلب الإقفال', closed: 'اعتماد الإقفال', request_rejected: 'رفض الطلب', reopened: 'إعادة فتح' };
const P5_SNAP = { revenue: 'الإيرادات', opex: 'المصروفات', opProfit: 'الربح التشغيلي', cashEnd: 'النقد آخر الشهر', receivable: 'المستحق من العميل', suppliers: 'الموردون', partnerDues: 'مستحقات الشركاء', vatIn: 'ضريبة المدخلات', vatOut: 'ضريبة المخرجات', entries: 'عدد القيود', dr: 'مجموع المدين' };
function CloseDetail({ ym, onClose, onDone }) {
  const { toast } = useApp();
  const owner = srv().user.role === 'owner';
  const [d, err, reload] = useSrv('/api/close/' + ym, []);
  const [txt, setTxt] = useState(''); const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false);
  const act = async (a) => { setBusy(true); const r = await srv().post('/api/close/' + ym + '/' + a, a === 'request' ? { note: txt, ack: txt } : { reason: txt }); setBusy(false);
    if (r.data.ok) { toast('ok', r.data.msg); setTxt(''); reload(); onDone(); } else setMsg(r.data.error); };
  if (err) return html`<${Modal} title="الإقفال" onClose=${onClose}><${Callout} kind="err">${err}<//><//>`;
  if (!d) return html`<${Modal} title="الإقفال" onClose=${onClose}><p className="small muted">جارٍ التحميل…</p><//>`;
  const st = d.row.status, rv = d.review;
  const btns = [];
  if (st === 'open') btns.push(html`<button key="rq" className="btn primary" disabled=${busy || rv.errors.length} onClick=${() => act('request')}>طلب الإقفال</button>`);
  if (st === 'requested' && owner) { btns.push(html`<button key="ap" className="btn primary" disabled=${busy} onClick=${() => act('approve')}>اعتماد الإقفال</button>`); btns.push(html`<button key="rj" className="btn" disabled=${busy} onClick=${() => act('reject')}>رفض الطلب</button>`); }
  if (st === 'closed' && owner) btns.push(html`<button key="ro" className="btn" disabled=${busy} onClick=${() => act('reopen')}>إعادة فتح الشهر</button>`);
  btns.push(html`<button key="x" className="btn" onClick=${onClose}>إغلاق</button>`);
  const label = st === 'open' ? (rv.warnings.length ? 'تأكيدك بعد مراجعة الملاحظات (إلزامي)' : 'ملاحظة للمالك (اختياري)') : st === 'requested' ? 'سبب الرفض (للرفض فقط)' : 'سبب إعادة الفتح (10 أحرف على الأقل، يُحفظ في سجل التدقيق)';
  return html`<${Modal} title=${'إقفال ' + rv.label} sub=${(P5_CST[st] || [st])[0]} size="wide" onClose=${onClose} footer=${btns}>
    ${msg ? html`<${Callout} kind="err">${msg}<//>` : null}
    ${rv.errors.map((x, i) => html`<${Callout} key=${'e' + i} kind="err">${x}<//>`)}
    ${rv.warnings.map((x, i) => html`<${Callout} key=${'w' + i} kind="warn">${x}<//>`)}
    ${rv.info.map((x, i) => html`<${Callout} key=${'i' + i} kind="info">${x}<//>`)}
    <div className="grid g2">
      <div className="calc-box"><div className="small strong">${st === 'closed' && d.row.snapshot ? 'الأرقام عند الإقفال' : 'أرقام الشهر الآن'}</div>${Object.entries((st === 'closed' && d.row.snapshot) || rv.snapshot).map(([k, v]) => html`<div key=${k} className="kv"><span>${P5_SNAP[k] || k}</span><span className="num">${k === 'entries' ? v : money(v)}</span></div>`)}</div>
      <div className="stack">
        ${st !== 'closed' || owner ? html`<${Field} label=${label} id="cl-t" full><input id="cl-t" value=${txt} onInput=${(e) => setTxt(e.target.value)} /><//>` : null}
        <div className="note">${st === 'closed' ? 'الشهر مقفل: لا إضافة ولا تعديل ولا حذف بتاريخ فيه. التصحيح بقيد عكسي أو تسوية بتاريخ في فترة مفتوحة، أو بإعادة فتح يقررها المالك.' : 'المحاسب يراجع ويطلب الإقفال، والمالك يعتمده. بعد الإقفال تُرفض أي عملية تمسّ قيود الشهر.'}</div>
        <details open=${d.events.length > 0}><summary className="small">سجل الإقفال (${d.events.length})</summary><ul className="small muted">${d.events.map((e, i) => html`<li key=${i}>${e.ts.slice(0, 16).replace('T', ' ')} — ${e.actor} — ${P5_CEV[e.action] || e.action}${e.detail && (e.detail.reason || e.detail.note) ? ': ' + (e.detail.reason || e.detail.note) : ''}</li>`)}</ul></details>
      </div>
    </div>
  <//>`;
}
function MonthClose() {
  const { state: s } = useApp();
  const [d, err, reload] = useSrv('/api/close', [s]);
  const [open, setOpen] = useState(null);
  if (err) return html`<${Callout} kind="err">${err}<//>`;
  if (!d) return html`<p className="small muted">جارٍ التحميل…</p>`;
  return html`<div className="stack">
    <${PageIntro} text="المحاسب يراجع الشهر بعد انتهائه ويطلب إقفاله، والمالك يعتمد. الشهر المقفل لا يُعدَّل؛ إعادة فتحه للمالك فقط مع سبب مكتوب. كل خطوة في سجل التدقيق." />
    <${Panel} title="الأشهر">
      <div className="dense"><${Table} rows=${d.months} rowKey="ym" onRow=${(m) => setOpen(m.ym)} cols=${[
        { key: 'label', label: 'الشهر' },
        { key: 'status', label: 'الحالة', render: (m) => html`<${Badge} c=${(P5_CST[m.status] || [, 'gray'])[1]} plain>${(P5_CST[m.status] || [m.status])[0]}<//>${!m.ended ? html` <small className="muted">لم ينتهِ</small>` : null}` },
        { key: 'by', label: 'طلبه / اعتمده', render: (m) => [m.requested_by, m.approved_by].filter(Boolean).join(' / ') || '—' },
        { key: 'drift', label: 'تغيّر بعد الإقفال', render: (m) => (m.drift ? (m.drift.length ? html`<${Badge} c="err" plain>${m.drift.map((x) => P5_SNAP[x.k] || x.k).join('، ')}<//>` : 'لا') : '—') },
        { key: 'a', label: '', render: (m) => html`<button className="btn sm" onClick=${(e) => { e.stopPropagation(); setOpen(m.ym); }}>مراجعة</button>` }]} /></div>
    <//>
    ${open ? html`<${CloseDetail} ym=${open} onClose=${() => setOpen(null)} onDone=${reload} />` : null}
  </div>`;
}

/* ======================= المرحلة الرابعة: المتابعة المالية والملخص اليومي ======================= */
function FollowUp({ focus }) {
  const { state: s, go, toast } = useApp();
  const [tab, setTab] = useState(focus === 'daily' ? 'daily' : 'due');
  const [per, setPer] = useState('year'); const [from] = p5Preset(per); const today = G.todayISO();
  const [f, err] = useSrv('/api/fm/followup?from=' + from + '&asOf=' + today, [s, per]);
  const [dy] = useSrv('/api/fm/daily', [s]);
  if (err) return html`<${Callout} kind="err">${err}<//>`;
  if (!f) return html`<p className="small muted">جارٍ التحميل…</p>`;
  const O = f.obligations; const sumA = (xs) => G.sum(xs, (o) => o.amount);
  const oblT = (xs) => html`<div className="dense"><${Table} rows=${xs.map((o, i) => Object.assign({ _k: i }, o))} rowKey="_k" onRow=${() => go('liabilities')} empty="لا شيء." cols=${[{ key: 'label', label: 'البند', render: (o) => (o.label || o.ref) + (o.party ? ' — ' + o.party : '') }, { key: 'due', label: 'الاستحقاق', render: (o) => (o.due ? sd(o.due) : '—') }, { key: 'd', label: 'الأيام', n: 1, render: (o) => (o.d == null ? '—' : o.d < 0 ? html`<span className="neg">متأخر ${-o.d}</span>` : o.d) }, { key: 'amount', label: 'المبلغ', n: 1, render: (o) => money(o.amount) }]} /></div>`;
  return html`<div className="stack">
    <${PageIntro} text="متابعة يومية: ما يجب سداده وتحصيله، وما يحتاج تصحيحاً. قراءة فقط — لا يُسجَّل شيء من هنا." ><${Seg} label="الفترة" value=${per} onChange=${setPer} options=${P5_PRESETS} /><//>
    <${Tabs} value=${tab} onChange=${setTab} tabs=${[['due', 'الالتزامات والفواتير', O.overdue.length + O.week.length], ['recv', 'التحصيل', f.receivablesLate.length], ['check', 'تحتاج مراجعة', f.unusual.length + f.unlinked.length + f.undocumented.length], ['daily', 'الملخص اليومي', null]]} />
    ${tab === 'due' ? html`
      <div className="kpis">
        <${Kpi} label="متأخرة" value=${sumA(O.overdue)} tone=${O.overdue.length ? 'err' : null} sub=${O.overdue.length + ' بند'} />
        <${Kpi} label="خلال 7 أيام" value=${sumA(O.week)} sub=${O.week.length + ' بند'} />
        <${Kpi} label="خلال 30 يوماً" value=${sumA(O.month)} sub=${O.month.length + ' بند'} />
        <${Kpi} label="فواتير موردين غير مسددة" value=${f.unpaidTotal} sub=${f.unpaid.length + ' فاتورة'} src=${{ k: 'payables' }} />
      </div>
      <${Panel} title="متأخرة">${oblT(O.overdue)}<//>
      <${Panel} title="خلال 7 أيام">${oblT(O.week)}<//>
      <${Panel} title="خلال 30 يوماً ثم لاحقاً">${oblT(O.month.concat(O.later))}<//>
      <${Panel} title="فواتير الموردين غير المسددة" sub="حسب الاستحقاق">
        <div className="dense"><${Table} rows=${f.unpaid} onRow=${(u) => go('expenses', u.id)} empty="لا فواتير غير مسددة." cols=${[{ key: 'no', label: 'الرقم' }, { key: 'vendor', label: 'المورد' }, { key: 'date', label: 'التاريخ', render: (u) => sd(u.date) }, { key: 'due', label: 'الاستحقاق', render: (u) => (u.due ? sd(u.due) : '—') }, { key: 'age', label: 'العمر (يوم)', n: 1 }, { key: 'remaining', label: 'المتبقي', n: 1, render: (u) => money(u.remaining) }]} /></div>
      <//>` : tab === 'recv' ? html`
      <${Panel} title="مستخلصات معتمدة لم تُحصّل" sub="المتأخر: أكثر من 60 يوماً من الاعتماد">
        <div className="dense"><${Table} rows=${f.receivables} onRow=${(r) => go('extracts', r.id)} empty="لا مستحقات مفتوحة." cols=${[{ key: 'no', label: 'المستخلص' }, { key: 'date', label: 'الاعتماد', render: (r) => sd(r.date) }, { key: 'age', label: 'العمر (يوم)', n: 1, render: (r) => html`<span className=${r.age > 60 ? 'neg' : ''}>${r.age}</span>` }, { key: 'due', label: 'قابل للتحصيل', n: 1, render: (r) => money(r.due) }]} /></div>
      <//>` : tab === 'check' ? html`
      <${Panel} title="عمليات غير معتادة"><div className="dense"><${Table} rows=${f.unusual.map((u, i) => Object.assign({ _k: i }, u))} rowKey="_k" onRow=${(u) => go('expenses', u.id)} empty="لا شيء." cols=${[{ key: 'no', label: 'الرقم' }, { key: 'date', label: 'التاريخ', render: (u) => sd(u.date) }, { key: 'why', label: 'السبب' }, { key: 'amount', label: 'المبلغ', n: 1, render: (u) => money(u.amount) }]} /></div><//>
      <${Panel} title="مصروفات غير مرتبطة بمشروع" sub="اربطها بمشروع إن كانت تخصه، أو اتركها مصروفاً عاماً"><div className="dense"><${Table} rows=${f.unlinked} onRow=${(u) => go('expenses', u.id)} empty="لا شيء." cols=${[{ key: 'no', label: 'الرقم' }, { key: 'date', label: 'التاريخ', render: (u) => sd(u.date) }, { key: 'category', label: 'التصنيف' }, { key: 'vendor', label: 'المورد' }, { key: 'total', label: 'الإجمالي', n: 1, render: (u) => money(u.total) }]} /></div><//>
      <${Panel} title="مصروفات غير موثقة" sub="بلا مستند"><div className="dense"><${Table} rows=${f.undocumented} onRow=${(u) => go('expenses', u.id)} empty="لا شيء." cols=${[{ key: 'no', label: 'الرقم' }, { key: 'date', label: 'التاريخ', render: (u) => sd(u.date) }, { key: 'vendor', label: 'المورد' }, { key: 'total', label: 'الإجمالي', n: 1, render: (u) => money(u.total) }]} /></div><//>` : !dy ? html`<p className="small muted">جارٍ التحميل…</p>` : html`
      <div className="print-area stack">
        <${Panel} title=${'الملخص المالي اليومي — ' + sd(dy.date)} actions=${html`<button className="btn sm" onClick=${() => printDoc(toast)}>طباعة</button>`}>
          <div className="grid g2">
            <div className="calc-box"><div className="small strong">اليوم</div><div className="kv"><span>دخل</span><span className="num">${money(dy.today.in)}</span></div><div className="kv"><span>خرج</span><span className="num">${money(dy.today.out)}</span></div><div className="kv"><span>الصافي</span><span className="num strong">${money(dy.today.net)}</span></div></div>
            <div className="calc-box"><div className="small strong">الشهر حتى اليوم</div><div className="kv"><span>الإيرادات</span><span className="num">${money(dy.month.revenue)}</span></div><div className="kv"><span>المصروفات</span><span className="num">${money(dy.month.opex)}</span></div><div className="kv"><span>الربح التشغيلي</span><span className="num strong">${money(dy.month.opProfit)}</span></div></div>
            <div className="calc-box"><div className="small strong">النقد الآن ${money(dy.cash)}</div>${dy.accounts.filter((a) => Math.abs(a.balance) > 0.005).map((a) => html`<div key=${a.id} className="kv"><span>${a.name}</span><span className="num">${money(a.balance)}</span></div>`)}</div>
            <div className="calc-box"><div className="small strong">ينتظر</div><div className="kv"><span>متأخرات</span><span className="num">${money(dy.overdue)}</span></div><div className="kv"><span>يستحق خلال 7 أيام</span><span className="num">${money(dy.due7)}</span></div><div className="kv"><span>طلبات بانتظار التصنيف</span><span className="num">${dy.pending}</span></div></div>
          </div>
          ${dy.today.moves.length ? html`<div className="dense" style=${{ marginTop: 8 }}><${Table} rows=${dy.today.moves.map((m, i) => Object.assign({ _k: i }, m))} rowKey="_k" cols=${[{ key: 'desc', label: 'الحركة', render: (m) => m.desc || m.ref || m.kind }, { key: 'amount', label: 'المبلغ', n: 1, render: (m) => html`<span className=${m.amount < 0 ? 'neg' : ''}>${money(m.amount)}</span>` }]} /></div>` : html`<p className="small muted">لا حركات نقدية اليوم.</p>`}
          ${dy.ops.length ? html`<div className="small muted" style=${{ marginTop: 8 }}>عمليات اليوم: ${dy.ops.map((o) => o.actor + ' ' + o.action.replace(/^op\./, '') + ' ×' + o.n).join(' · ')}</div>` : null}
          ${dy.alerts.length ? html`<ul className="small" style=${{ marginTop: 8 }}>${dy.alerts.map((a, i) => html`<li key=${i}>${a.text}</li>`)}</ul>` : null}
        <//>
      </div>`}
  </div>`;
}

/* ======================= الإضافة إلى القائمة ======================= */
window.GXPhase2 = {
  extendNav(NAV, SIDE) {
    NAV.push(['board', 'لوحة المالك', OwnerBoard, ['manager', 'accountant'], 'home']);
    NAV.push(['custody', 'عهد الفنيين', Custody, ['manager', 'accountant'], 'ops']);
    NAV.push(['inbox', 'المستندات الواردة', Inbox, ['manager', 'accountant'], 'money']);
    NAV.push(['vatdocs', 'المستندات والضريبة', VatDocs, ['manager', 'accountant'], 'money']);
    NAV.push(['followup', 'المتابعة المالية', FollowUp, ['manager', 'accountant'], 'money']);
    NAV.push(['close', 'الإقفال الشهري', MonthClose, ['manager', 'accountant'], 'money']);
    SIDE[0][1].push('board');
    SIDE[1][1].push('inbox', 'vatdocs', 'followup', 'close');
    const res = SIDE.find((x) => x[0] === 'الموارد'); if (res) res[1].push('custody');
  },
  extendShort(SHORT) { Object.assign(SHORT, { board: 'لوحة المالك', custody: 'عهد الفنيين', inbox: 'المستندات الواردة', vatdocs: 'المستندات والضريبة', followup: 'المتابعة المالية', close: 'الإقفال الشهري' }); },
  extendIcons(IC) { Object.assign(IC, { board: 'dashboard', custody: 'wallet', inbox: 'doc', vatdocs: 'doc', followup: 'clock', close: 'shield' }); }
};
