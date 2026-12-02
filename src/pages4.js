/* ============================================================
   GRID X — التحليل المالي للإدارة (المرحلة صفر — قراءة فقط)
   الصفحة لا تستدعي act() ولا setState: تعرض فقط ما تحسبه GXA (analytics.js) من دوال المحرك.
   ============================================================ */
const GA = window.GXA;
const pctTxt = (x) => (x == null || isNaN(x) ? '—' : x.toFixed(1) + '%');
const ANA_TABS = [['overview', 'لوحة التحليل'], ['projects', 'تكلفة المشاريع'], ['budget', 'الميزانية مقابل الفعلي'], ['custody', 'العهد والاستهلاك']];
const MARGIN_L = { preliminary: ['warn', 'مبدئي — التكاليف غير مكتملة'], recorded: ['blue', 'وفق المسجل فقط'], none: ['gray', 'لا إيراد معتمد في الفترة'] };
const BUD_L = { over: ['err', 'تجاوز الميزانية'], near: ['warn', 'قارب الحد (90% فأكثر)'], ok: ['ok', 'ضمن الميزانية'], none: ['gray', 'لا ميزانية مسجلة'] };
const MARGIN_NOTE = 'هامش المساهمة = (الإيراد المعتمد − المصروفات المربوطة مباشرة بالمشروع) ÷ الإيراد. لا يشمل الرواتب والمصروفات العامة غير الموزعة ولا الإهلاك، ولذلك لا يُعد هامش ربح نهائياً للمشروع.';
const anaMonth = (k) => (MONTHS_AR[+k.slice(5, 7) - 1] || k) + ' ' + k.slice(0, 4);
const UNPROVEN = 'غير قابل للإثبات';
const PACE_TXT = 'تقديري: الإنفاق أسرع من المدة';
const PACE_TIP = 'مؤشر تقديري للمعلومة فقط: يفترض أن الإنفاق يتوزع بالتساوي على مدة المشروع. ليس تجاوزاً للميزانية.';
/* وسم الأرقام التقديرية: تمييز بصري عن الأرقام الفعلية المسجلة في القيود */
const EstTag = () => html`<span className="ana-est-tag">تقديري</span>`;
const EstHead = ({ t }) => html`<span>${t} <${EstTag} /></span>`;
const ActLegend = () => html`<div className="ana-legend small" role="note"><span><i className="sw act" aria-hidden="true"></i>فعلي: مسجل في القيود</span><span><i className="sw est" aria-hidden="true"></i>تقديري: توزيع زمني متساوٍ للميزانية، وليس رقماً مسجلاً</span></div>`;
// النسبة داخل جملة عربية: اتجاه من اليسار لليمين حتى لا تظهر «%18.6»
const Pct = ({ v }) => html`<bdi className="num" dir="ltr">${pctTxt(v)}</bdi>`;

/* ---------- تصدير Excel متعدد الأوراق (بنمط تصدير التقارير نفسه، ويُرفض عند الاستيراد) ---------- */
function anaXlsx(title, period, sheets, demo) {
  const X = window.XLSX;
  const wb = X.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
  const used = {};
  sheets.forEach((sh) => {
    const info = [[title + ' — ' + sh.name], ['الفترة: ' + period], ['صدر في ' + today() + ' — تقرير إداري للقراءة، لا يُستورد إلى المنصة' + (demo ? ' — بيانات تجريبية' : '')]];
    const body = sh.rows.concat(sh.total ? [sh.total.map((t, i) => (i === 0 ? 'الإجمالي' : t == null ? '' : t))] : []);
    const notes = (sh.notes || []).filter(Boolean);
    const aoa = info.concat([[]], [sh.head], body, notes.length ? [[]].concat(notes.map((n) => [n])) : []);
    const ws = X.utils.aoa_to_sheet(aoa);
    const h0 = info.length + 1;
    const len = (v) => (v == null ? 0 : typeof v === 'number' ? v.toFixed(2).length + 3 : String(v).length);
    ws['!cols'] = sh.head.map((h, c) => ({ wch: Math.min(48, Math.max(10, len(h) + 2, ...body.map((r) => len(r[c]) + 2))) }));
    body.forEach((r, ri) => r.forEach((v, c) => { if (typeof v === 'number') { const a = X.utils.encode_cell({ r: h0 + 1 + ri, c }); if (ws[a]) ws[a].z = (sh.pct || []).includes(c) ? '0.0"%"' : (sh.int || []).includes(c) ? '0' : '#,##0.00'; } }));
    const last = Math.max(0, sh.head.length - 1);
    ws['!merges'] = info.map((_, r) => ({ s: { r, c: 0 }, e: { r, c: last } })).concat(notes.map((_, i) => ({ s: { r: aoa.length - notes.length + i, c: 0 }, e: { r: aoa.length - notes.length + i, c: last } })));
    if (sh.rows.length) ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: h0, c: 0 }, e: { r: h0 + sh.rows.length, c: last } }) };
    let nm = String(sh.name).replace(/[\\/?*\[\]:]/g, ' ').slice(0, 31); while (used[nm]) nm = nm.slice(0, 28) + ' ' + (++used[nm]); used[nm] = 1;
    X.utils.book_append_sheet(wb, ws, nm);
  });
  const meta = window.GXImport.metaRows({ kind: 'report', tid: 'ANA' + Date.now().toString(36).toUpperCase(), title });
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(meta), window.GXImport.META);
  wb.Workbook.Sheets = wb.SheetNames.map((n) => ({ name: n, Hidden: n === window.GXImport.META ? 1 : 0 }));
  return X.write(wb, { bookType: 'xlsx', type: 'array' });
}

/* ---------- معاينة الطباعة: مستند بعدة أقسام (يستخدم #doc-print وأنماط الطباعة القائمة) ---------- */
const cellTxt = (c, pc) => (c == null ? '' : typeof c === 'number' ? (pc ? pctTxt(c) : money(c)) : /^\d{4}-\d{2}-\d{2}$/.test(String(c)) ? sd(c) : String(c));
function AnaDoc({ d, org }) {
  return html`<div className="doc" id="doc-print">
    <div className="doc-h">
      <div>
        <div className="row" style=${{ gap: 8, direction: 'ltr', justifyContent: 'flex-end' }}><span dangerouslySetInnerHTML=${{ __html: LOGO_SVG }} style=${{ display: 'flex' }}></span><span style=${{ fontFamily: 'var(--f-brand)', fontWeight: 800, fontSize: 24, color: '#0B5CAD' }}>GRIDX</span></div>
        <div style=${{ fontSize: 13, marginTop: 4 }}>${org}</div>
      </div>
      <div style=${{ textAlign: 'left', fontSize: 12 }}><div>الفترة: <b className="num">${d.period}</b></div><div>تاريخ الإصدار: <b className="num">${sd(d.date)}</b></div>${d.demo ? html`<div><b>بيانات تجريبية</b></div>` : null}</div>
    </div>
    <div className="doc-title">${d.title}</div>
    ${d.rows && d.rows.length ? html`<table><tbody>${d.rows.map(([k, v], i) => html`<tr key=${i}><th>${k}</th><td className=${typeof v === 'number' ? 'num' : ''}>${typeof v === 'number' ? money(v) + ' ر.س' : v}</td></tr>`)}</tbody></table>` : null}
    ${d.sections.map((sc, si) => html`<div key=${si} className="ana-doc-sec">
      <h3>${sc.name}</h3>
      ${sc.rows.length ? html`<table><thead><tr>${sc.head.map((h, i) => html`<th key=${i} style=${{ width: 'auto' }} className=${(sc.est || []).includes(i) ? 'ana-est' : ''}>${h}</th>`)}</tr></thead><tbody>
        ${sc.rows.concat(sc.total ? [sc.total.map((t, i) => (i === 0 ? 'الإجمالي' : t))] : []).map((r, i) => html`<tr key=${i}>${r.map((c, j) => html`<td key=${j} className=${(typeof c === 'number' ? 'num' : '') + ((sc.est || []).includes(j) ? ' ana-est' : '')}>${cellTxt(c, (sc.pct || []).includes(j))}</td>`)}</tr>`)}
      </tbody></table>` : html`<p className="small">لا توجد بيانات في الفترة.</p>`}
      ${(sc.notes || []).filter(Boolean).map((n, i) => html`<p key=${i} className="small" style=${{ margin: '6px 0' }}>${n}</p>`)}
    </div>`)}
    <div className="doc-foot">تقرير إداري للقراءة مشتق من سجلات المنصة دون أي قيد أو تعديل. ليس قوائم مالية مدققة ولا يتضمن الإهلاك أو الزكاة. ${new Date().toLocaleString('en-GB')}</div>
  </div>`;
}
function anaDocHTML(d, org) {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const kv = (d.rows || []).map(([k, v]) => '<tr><th>' + esc(k) + '</th><td>' + esc(typeof v === 'number' ? money(v) + ' ر.س' : v) + '</td></tr>').join('');
  const secs = d.sections.map((sc) => '<h3>' + esc(sc.name) + '</h3>' + (sc.rows.length ? '<table><thead><tr>' + sc.head.map((h, i) => '<th' + ((sc.est || []).includes(i) ? ' class="e"' : '') + '>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>'
    + sc.rows.concat(sc.total ? [sc.total.map((t, i) => (i === 0 ? 'الإجمالي' : t))] : []).map((r) => '<tr>' + r.map((c, j) => '<td class="' + (typeof c === 'number' ? 'n' : '') + ((sc.est || []).includes(j) ? ' e' : '') + '">' + esc(cellTxt(c, (sc.pct || []).includes(j))) + '</td>').join('') + '</tr>').join('') + '</tbody></table>' : '<p>لا توجد بيانات في الفترة.</p>')
    + (sc.notes || []).filter(Boolean).map((n) => '<p class="s">' + esc(n) + '</p>').join('')).join('');
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>' + esc(d.title) + '</title><style>body{font-family:Tahoma,Arial,sans-serif;margin:24px;color:#111;font-size:12px}h1{font-size:19px;text-align:center;color:#0B5CAD;font-weight:600}h3{font-size:14px;margin:18px 0 4px;color:#0B5CAD}table{width:100%;border-collapse:collapse;margin-top:6px}td,th{border:1px solid #ccc;padding:5px 7px;text-align:right}th{background:#F3F6FA}.n{white-space:nowrap;direction:ltr;text-align:left}.s{color:#444;margin:4px 0}.e{background:#F1F3F6;color:#333;border-style:dashed}.h{display:flex;justify-content:space-between;border-bottom:2px solid #0B5CAD;padding-bottom:10px}.logo{display:flex;align-items:center;gap:8px;direction:ltr}.logo b{font:800 22px Arial,sans-serif;color:#0B5CAD}.f{margin-top:24px;font-size:11px;color:#666;border-top:1px dashed #bbb;padding-top:8px}@page{size:A4 landscape;margin:10mm}</style></head><body>'
    + '<div class="h"><div><div class="logo">' + LOGO_SVG + '<b>GRIDX</b></div><div>' + esc(org) + '</div></div><div>الفترة: <b>' + esc(d.period) + '</b><br>تاريخ الإصدار: ' + esc(sd(d.date)) + (d.demo ? '<br><b>بيانات تجريبية</b>' : '') + '</div></div>'
    + '<h1>' + esc(d.title) + '</h1>' + (kv ? '<table>' + kv + '</table>' : '') + secs
    + '<div class="f">تقرير إداري للقراءة مشتق من سجلات المنصة دون أي قيد أو تعديل. ليس قوائم مالية مدققة ولا يتضمن الإهلاك أو الزكاة.</div></body></html>';
}
function AnaDocModal({ d, onClose }) {
  const { state, toast } = useApp();
  return html`<${Modal} title=${'معاينة الطباعة: ' + d.title} size="wide" onClose=${onClose} footer=${html`
    <button className="btn primary" onClick=${() => printDoc(toast)}><${Icon} n="doc" s=${16} /> طباعة</button>
    <button className="btn" onClick=${() => saveFile('تقرير-' + d.title.replace(/\s+/g, '-') + '-' + today() + '.html', anaDocHTML(d, state.settings.orgName), toast)}><${Icon} n="download" s=${16} /> تنزيل نسخة للطباعة</button>
    <button className="btn" onClick=${onClose}>إغلاق</button>`}>
    <div className="doc-wrap"><${AnaDoc} d=${d} org=${state.settings.orgName} /></div>
  <//>`;
}

/* ---------- مصدر رقم محلي بصيغة G.explain (للمصروفات غير الموزعة) ---------- */
function AnaSource({ e, onClose }) {
  const { go } = useApp();
  return html`<${Modal} title=${'مصدر الرقم: ' + e.title} size="wide" onClose=${onClose} footer=${html`<button className="btn" onClick=${onClose}>إغلاق</button>`}>
    <div className="calc-box">
      <div className="kv tot"><span>${e.title}</span><${M} v=${e.total} /></div>
      <div className="kv"><span>المعنى</span><span className="small" style=${{ maxWidth: '70%', textAlign: 'start' }}>${e.def}</span></div>
      <div className="kv"><span>طريقة الحساب</span><span className="small" style=${{ maxWidth: '70%', textAlign: 'start' }}>${e.formula}</span></div>
      <div className="kv"><span>الفترة</span><span className="num small">${sd(e.from)} — ${sd(e.to)}</span></div>
      <div className="kv"><span>المطابقة</span>${e.reconciled ? html`<${Badge} c="ok">مجموع العمليات = الرقم المعروض<//>` : html`<${Badge} c="err">مجموع العمليات لا يطابق الرقم<//>`}</div>
    </div>
    <${Table} rows=${e.rows.map((r, i) => Object.assign({ id: i }, r))} empty=${html`<${Empty} title="لا توجد عمليات مكوّنة لهذا الرقم" />`}
      foot=${e.rows.length ? [html`<td key="a">الإجمالي (${e.rows.length})</td>`, html`<td key="b"></td>`, html`<td key="c"></td>`, html`<td key="d" className="n"><${M} v=${G.sum(e.rows, (r) => r.amount)} /></td>`, html`<td key="e"></td>`] : null}
      cols=${[{ key: 'ref', label: 'المرجع', render: (r) => html`<span className="num small">${r.ref}</span>` },
        { key: 'date', label: 'التاريخ', render: (r) => html`<span className="num small">${sd(r.date)}</span>` },
        { key: 'desc', label: 'البيان', render: (r) => html`<span className="small">${r.desc}</span>` },
        { key: 'amount', label: 'المبلغ', n: true, render: (r) => html`<${M} v=${r.amount} cls=${r.amount < 0 ? 'neg' : ''} />` },
        { key: 'open', label: '', nosort: true, render: (r) => html`<button className="btn ghost sm" onClick=${() => { onClose(); go(r.page, r.focus); }}>فتح</button>` }]} />
  <//>`;
}

/* ---------- بطاقة رقم بمصدره ---------- */
function AnaCard({ c, onOpen }) {
  return html`<article className="st compact ana-card" aria-label=${c.label}>
    <div className="st-h"><span className="st-l">${c.label}</span></div>
    <button className="st-v" onClick=${onOpen} aria-label=${'عرض مصدر الرقم: ' + c.label} title="عرض مصدر الرقم والعمليات التي كوّنته"><span className="num">${money(c.value)}</span>${SAR}</button>
    <p className="st-s">${c.note}</p>
    <div>${c.reconciled === true ? html`<${Badge} c="ok">مطابق لمصدره<//>` : c.reconciled === false ? html`<${Badge} c="err">لا يطابق مصدره<//>` : null}</div>
  </article>`;
}
const StatusBadge = ({ map, k }) => { const v = map[k] || ['gray', k]; return html`<${Badge} c=${v[0]}>${v[1]}<//>`; };
const mCell = (v) => html`<${M} v=${v} cls=${v < 0 ? 'neg' : ''} />`;
const totRow = (vals, est) => vals.map((v, i) => { const e = (est || []).includes(i); return html`<td key=${i} className=${(typeof v === 'number' ? 'n' : '') + (e ? ' ana-est' : '')}>${i === 0 ? 'الإجمالي' : typeof v === 'number' ? (e ? html`<${M} v=${v} />` : mCell(v)) : v || ''}</td>`; });

/* ---------- الصفحة ---------- */
function Analytics({ focus }) {
  const { state: s, openModal, go, toast } = useApp();
  const f0 = String(focus || '');
  const [tab, setTab] = useState(ANA_TABS.some((t) => 'tab:' + t[0] === f0) ? f0.slice(4) : 'overview');
  const [pk, setPk] = useState('fy');
  const [[from, to], setRange] = useState(() => periodRange(s, 'fy'));
  const [bView, setBView] = useState('project');
  const [doc, setDoc] = useState(null);
  const [src, setSrc] = useState(null);
  const [pDet, setPDet] = useState(null);
  const okRange = from && to && from <= to;
  const pickP = (k) => { setPk(k); setRange(periodRange(s, k)); };
  const mg = useMemo(() => (okRange ? GA.management(s, from, to) : null), [s, from, to]);
  const pc = useMemo(() => (okRange ? GA.projectCost(s, from, to) : null), [s, from, to]);
  const bv = useMemo(() => (okRange ? GA.budgetVsActual(s, from, to) : null), [s, from, to]);
  const cu = useMemo(() => (okRange ? GA.custody(s, from, to) : null), [s, from, to]);
  const period = sd(from) + ' — ' + sd(to);
  const demo = !(s.meta && s.meta.demo === false);
  const openSrc = (k) => (k === 'unallocated' ? setSrc(GA.explainUnallocated(s, from, to)) : openModal('source', { k, from, to }));

  /* ----- محتوى التصدير والطباعة لكل تبويب ----- */
  const projSheet = () => ({ name: 'تكلفة المشاريع', head: ['المشروع', 'الإيراد المعتمد (صافي قبل الضريبة)', 'المحصّل نقداً في الفترة', 'المصروفات المباشرة', 'منها رواتب مباشرة', 'نتيجة المساهمة', 'هامش المساهمة %', 'حالة الدقة', 'حدود الدقة'],
    rows: pc.projects.map((p) => [p.code + ' — ' + p.name, p.revenue, p.collected, p.direct, p.directSalary, p.contribution, p.margin, MARGIN_L[p.marginStatus][1], p.limits.join(' | ')]),
    total: [null, pc.totals.revenue, G.sum(pc.projects, (p) => p.collected), pc.totals.direct, G.sum(pc.projects, (p) => p.directSalary), pc.totals.contribution, null, null, null], pct: [6], notes: [MARGIN_NOTE] });
  const unSheet = () => ({ name: 'غير الموزعة حسب التصنيف', head: ['التصنيف', 'المبلغ', 'رواتب وأجور؟'], rows: Object.entries(pc.unallocated.byCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, GA.isSalaryCat(k) ? 'نعم' : '']), total: [null, pc.unallocated.total, null],
    notes: ['هذه المصروفات غير مربوطة بأي مشروع ولم تُوزَّع على المشاريع. توزيعها يتطلب سياسة توزيع يعتمدها المالك.'] });
  const unRowsSheet = () => ({ name: 'غير الموزعة — العمليات', head: ['المرجع', 'التاريخ', 'البيان', 'التصنيف', 'المبلغ'], rows: pc.unallocated.rows.map((r) => [r.ref, r.date, r.desc, r.cat, r.amount]), total: [null, null, null, null, pc.unallocated.total] });
  const recSheet = () => ({ name: 'المطابقة', head: ['البند', 'المبلغ'], rows: [['مجموع نتائج المساهمة للمشاريع', pc.totals.contribution], ['إيراد غير مرتبط بمشروع', pc.totals.revenueNoProject], ['إيرادات أخرى (زيادة نقدية)', pc.totals.otherIncome], ['ناقص: المصروفات غير الموزعة', -pc.totals.unallocated], ['= الربح التشغيلي حسب هذا التقرير', pc.totals.opProfit], ['الربح التشغيلي في قائمة الدخل (المحرك)', pc.pnl.opProfit]],
    notes: [pc.reconciled.all ? 'التقرير مطابق لقائمة الدخل في الفترة (الإيرادات والمصروفات والربح التشغيلي).' : 'تنبيه: التقرير لا يطابق قائمة الدخل.'] });
  const bProjSheet = () => ({ name: 'الميزانية حسب المشروع', head: ['المشروع', 'ميزانية التكاليف', 'الفعلي حتى ' + to + ' (تشغيلي + رأسمالي)', 'فعلي الفترة', 'الانحراف (الميزانية − الفعلي)', 'نسبة الاستهلاك %', 'نسبة المدة المنقضية %', 'نسبة التجاوز %', 'طلبات معلقة غير محتسبة', 'الحالة (من الفعلي)', 'مؤشر السرعة (تقديري)'],
    rows: bv.byProject.map((p) => [p.code + ' — ' + p.name, p.budget == null ? 'غير محددة' : p.budget, p.actual, p.periodActual, p.variance == null ? '—' : p.variance, p.used, p.elapsed, p.budget == null ? null : p.overrunPct, p.pending, BUD_L[p.status][1], p.paceAhead ? PACE_TXT : '']),
    total: [null, bv.totals.budget, bv.totals.actual, G.sum(bv.byProject, (p) => p.periodActual), bv.totals.variance, bv.totals.used, null, bv.totals.overrunPct, null, null, null], pct: [5, 6, 7], est: [11],
    notes: ['الميزانية هي ميزانية التكاليف المسجلة في المشروع لكامل مدته. الإجماليات تشمل المشاريع ذات الميزانية فقط.', 'الحالة والتجاوز يُحسبان من الفعلي مقابل الميزانية الكاملة فقط. مؤشر السرعة تقديري للمعلومة ولا يُعد تجاوزاً.', bv.totals.noBudgetCount ? 'مشاريع بلا ميزانية: ' + bv.totals.noBudgetCount + ' بإنفاق ' + money(bv.totals.noBudgetActual) + ' ر.س.' : ''] });
  const bCatSheet = () => ({ name: 'حسب التصنيف', head: ['التصنيف', 'الميزانية', 'الفعلي التشغيلي', 'منه مربوط بمشاريع', 'منه غير موزع', 'مشتريات رأسمالية', 'النسبة من التشغيلي %'],
    rows: bv.byCategory.map((c) => [c.category, 'غير محددة', c.opex, c.allocated, c.unallocated, c.capex, c.share]), total: [null, null, bv.categoryTotals.opex, bv.categoryTotals.allocated, bv.categoryTotals.unallocated, bv.categoryTotals.capex, null], pct: [6],
    notes: ['لا يخزن النظام ميزانيات للتصنيفات، فلا يُعرض انحراف لها ولا تُفترض ميزانية. إضافتها تحتاج موافقة المالك في مرحلة لاحقة.'] });
  const bMonSheet = () => ({ name: 'حسب الشهر', head: ['الشهر', 'الميزانية المرحلية (تقديري)', 'الفعلي للمشاريع ذات الميزانية (فعلي)', 'الفرق عن التقدير (تقديري)', 'فوق التقدير (تقديري)', 'مشاريع بلا ميزانية (فعلي)', 'مصروفات غير موزعة (فعلي)', 'إجمالي التشغيلي (فعلي)', 'رأسمالي (فعلي)'],
    rows: bv.byMonth.map((m) => [anaMonth(m.key), m.phasedBudget, m.projectActual, m.estDiff, m.aboveEstimate, m.otherProjects, m.unallocated, m.opex, m.capex]),
    total: [null, bv.monthTotals.phasedBudget, bv.monthTotals.projectActual, bv.monthTotals.estDiff, bv.monthTotals.aboveEstimate, bv.monthTotals.otherProjects, bv.monthTotals.unallocated, bv.monthTotals.opex, bv.monthTotals.capex],
    est: [1, 3, 4], notes: ['الأعمدة المعلّمة «تقديري» مبنية على توزيع زمني متساوٍ لميزانية كل مشروع على أيام مدته، لأن النظام لا يخزن ميزانية شهرية. الفرق عنها ليس انحرافاً ولا تجاوزاً مثبتاً، ولا يُبنى عليه حكم بتجاوز الميزانية.', 'الأعمدة المعلّمة «فعلي» مسجلة في القيود.', bv.unphased.length ? 'مشاريع لم تُوزَّع ميزانيتها زمنياً لنقص تاريخ البداية أو النهاية: ' + bv.unphased.join('، ') : ''] });
  const cAccSheet = () => ({ name: 'حسابات العهدة', head: ['الحساب', 'رصيد أول الفترة', 'تمويل وارد', 'مرتجع من العهدة', 'صرف بمستندات معتمدة', 'حركات أخرى', 'الرصيد آخر الفترة', 'مطابق للأرصدة', 'طلبات معلقة', 'الرصيد بعد المعلقة (تقديري)'],
    rows: cu.accounts.map((a) => [a.name, a.opening, a.funded, a.returned, a.spent, a.other, a.closing, a.reconciled ? 'نعم' : 'لا', a.pendingAmt, a.afterPending]),
    total: [null, G.sum(cu.accounts, (a) => a.opening), cu.totals.funded, cu.totals.returned, cu.totals.spent, G.sum(cu.accounts, (a) => a.other), cu.totals.closing, null, cu.totals.pendingAmt, cu.totals.afterPending], est: [9],
    notes: ['الرصيد آخر الفترة = ما لدى الفنيين من عهدة لم يُسوَّ بمستندات معتمدة. الطلب المعلّق لا يُخصم حتى يُعتمد.'] });
  const cTechSheet = () => ({ name: 'استهلاك الفنيين', head: ['الفني', 'عدد الطلبات', 'معتمدة', 'معلقة', 'مرفوضة', 'إجمالي المعتمد', 'صُرف من العهدة', 'صُرف من حسابات أخرى', 'معتمد غير مسدد', 'معلق (غير محتسب)', 'أقدم طلب معلق (يوم)', 'العهدة المستلمة', 'غير المسوّى'],
    rows: cu.technicians.map((t) => [t.name, t.requests, t.approvedCount, t.pendingCount, t.rejectedCount, t.approvedAmt, t.paidFromCustody, t.paidOtherAccounts, t.approvedUnpaid, t.pendingAmt, t.oldestPendingDays == null ? '—' : t.oldestPendingDays, UNPROVEN, UNPROVEN]),
    total: [null, cu.totals.requests, null, null, null, cu.totals.approvedAmt, cu.totals.techPaidFromCustody, G.sum(cu.technicians, (t) => t.paidOtherAccounts), G.sum(cu.technicians, (t) => t.approvedUnpaid), cu.totals.pendingReqAmt, null, null, null], int: [1, 2, 3, 4, 10], notes: [cu.perTechNote, cu.perTechFutureNote] });
  const exportSets = () => {
    if (tab === 'projects') return ['تقرير تكلفة المشاريع', [projSheet(), unSheet(), unRowsSheet(), recSheet()]];
    if (tab === 'budget') return ['تقرير الميزانية مقابل الفعلي', [bProjSheet(), bCatSheet(), bMonSheet()]];
    if (tab === 'custody') return ['تقرير العهد والاستهلاك', [cAccSheet(), cTechSheet()].concat(cu.unattributed.length ? [{ name: 'صرف عهدة غير منسوب', head: ['المرجع', 'التاريخ', 'البيان', 'المبلغ'], rows: cu.unattributed.map((r) => [r.ref, r.date, r.desc, r.amount]), total: [null, null, null, cu.totals.unattributed] }] : [])];
    return ['لوحة التحليل المالي للإدارة', [{ name: 'المؤشرات', head: ['المؤشر', 'القيمة', 'مطابق لمصدره', 'ملاحظة'], rows: mg.cards.map((c) => [c.label, c.value, c.reconciled ? 'نعم' : 'لا', c.note]), notes: mg.quality.map((q) => q.text) },
      { name: 'مؤشرات المشاريع', head: ['المشروع', 'الإيراد', 'المصروفات المباشرة', 'نتيجة المساهمة', 'هامش المساهمة %', 'حالة الهامش', 'استهلاك الميزانية %', 'المدة المنقضية %'], rows: mg.projects.map((p) => [p.code + ' — ' + p.name, p.revenue, p.direct, p.contribution, p.margin, MARGIN_L[p.marginStatus][1], p.budgetUsed, p.elapsed]), pct: [4, 6, 7], notes: [MARGIN_NOTE] }]];
  };
  const doExcel = () => {
    if (!window.XLSX) return toast('err', 'مكتبة Excel لم تُحمَّل. تحقق من الاتصال ثم أعد تحميل الصفحة.');
    try { const [title, sheets] = exportSets(); saveFile(title.replace(/\s+/g, '-') + '-' + to + '.xlsx', anaXlsx(title, period, sheets, demo), toast); }
    catch (e) { toast('err', 'تعذّر إنشاء ملف Excel: ' + e.message); }
  };
  const doPrint = () => {
    const [title, sheets] = exportSets();
    const rows = tab === 'overview' ? [] : tab === 'projects' ? [['الإيرادات المعتمدة', pc.totals.revenue], ['المصروفات المباشرة للمشاريع', pc.totals.direct], ['المصروفات غير الموزعة', pc.totals.unallocated], ['الربح التشغيلي', pc.totals.opProfit]]
      : tab === 'budget' ? [['إجمالي الميزانيات', bv.totals.budget], ['الفعلي حتى ' + sd(to), bv.totals.actual], ['إجمالي الانحراف', bv.totals.variance], ['عدد المشاريع المتجاوزة', String(bv.totals.overrunCount)]]
        : [['رصيد العهد آخر الفترة', cu.totals.closing], ['صُرف من العهدة في الفترة', cu.totals.spent], ['طلبات معلقة غير محتسبة', cu.totals.pendingAmt]];
    setDoc({ title, period, date: today(), demo, rows, sections: sheets });
  };

  const body = !okRange ? html`<${Callout} kind="warn">حدد فترة صحيحة: تاريخ البداية قبل تاريخ النهاية.<//>`
    : tab === 'overview' ? html`<${AnaOverview} mg=${mg} openSrc=${openSrc} go=${go} setTab=${setTab} />`
      : tab === 'projects' ? html`<${AnaProjects} pc=${pc} openSrc=${openSrc} onRow=${setPDet} />`
        : tab === 'budget' ? html`<${AnaBudget} bv=${bv} view=${bView} setView=${setBView} to=${to} />`
          : html`<${AnaCustody} cu=${cu} />`;
  return html`<${Fragment}>
    <${PageIntro} text="تقارير إدارية للقراءة فقط: مشتقة من القيود والحركات القائمة دون إنشاء أي قيد أو تعديل أي رقم. انقر أي رقم لرؤية مصدره والعمليات التي كوّنته." />
    <section className="panel ana-bar">
      <div className="filters" style=${{ borderBottom: 0 }}>
        <${Seg} label="الفترة" value=${pk} onChange=${pickP} options=${PERIODS} />
        <label className="small">من <input type="date" value=${from} onInput=${(e) => { setPk(''); setRange([e.target.value, to]); }} /></label>
        <label className="small">إلى <input type="date" value=${to} onInput=${(e) => { setPk(''); setRange([from, e.target.value]); }} /></label>
        <span className="sp"></span>
        ${okRange ? html`<button className="btn sm" onClick=${doPrint}><${Icon} n="doc" s=${15} />طباعة</button><button className="btn sm" onClick=${doExcel}><${Icon} n="download" s=${15} />تصدير Excel</button>` : null}
      </div>
      ${demo ? html`<div className="small muted" style=${{ padding: '0 16px 10px' }}>بيانات تجريبية.</div>` : null}
    </section>
    <${Tabs} value=${tab} onChange=${setTab} tabs=${ANA_TABS} />
    ${body}
    ${doc ? html`<${AnaDocModal} d=${doc} onClose=${() => setDoc(null)} />` : null}
    ${src ? html`<${AnaSource} e=${src} onClose=${() => setSrc(null)} />` : null}
    ${pDet ? html`<${AnaProjectModal} p=${pDet} onClose=${() => setPDet(null)} go=${go} />` : null}
  <//>`;
}

function AnaOverview({ mg, openSrc, setTab }) {
  return html`<${Fragment}>
    <div className="st-grid sm ana-grid">${mg.cards.map((c) => html`<${AnaCard} key=${c.key} c=${c} onOpen=${() => openSrc(c.key)} />`)}</div>
    <${Panel} title="حدود دقة الأرقام" sub="ما يجب معرفته قبل الاعتماد على هذه المؤشرات">
      ${mg.quality.length ? html`<div className="stack" style=${{ gap: 8 }}>${mg.quality.map((q, i) => html`<${Callout} key=${i} kind=${q.sev === 'err' ? 'err' : q.sev === 'warn' ? 'warn' : 'info'}>${q.text}<//>`)}</div>` : html`<div className="small muted">لا توجد ملاحظات على اكتمال البيانات في الفترة.</div>`}
    <//>
    <${Panel} title="مؤشرات المشاريع" sub="هامش المساهمة مبدئي ما دامت توجد مصروفات غير موزعة" tight actions=${html`<button className="btn ghost sm" onClick=${() => setTab('projects')}>تقرير تكلفة المشاريع</button>`}>
      <${Table} rows=${mg.projects} cols=${[
        { key: 'name', label: 'المشروع', render: (p) => html`<span className="small"><span className="num">${p.code}</span> — ${p.name}</span>` },
        { key: 'revenue', label: 'الإيراد', n: true, render: (p) => mCell(p.revenue) },
        { key: 'direct', label: 'المصروفات المباشرة', n: true, render: (p) => mCell(p.direct) },
        { key: 'contribution', label: 'نتيجة المساهمة', n: true, render: (p) => mCell(p.contribution) },
        { key: 'margin', label: 'هامش المساهمة', n: true, render: (p) => html`<span className="num">${pctTxt(p.margin)}</span>` },
        { key: 'marginStatus', label: 'حالة الهامش', render: (p) => html`<${StatusBadge} map=${MARGIN_L} k=${p.marginStatus} />` },
        { key: 'budgetUsed', label: 'استهلاك الميزانية', n: true, render: (p) => html`<span className="num">${pctTxt(p.budgetUsed)}</span>` },
        { key: 'elapsed', label: 'المدة المنقضية', n: true, render: (p) => html`<span className="num">${pctTxt(p.elapsed)}</span>` }]} />
    <//>
    <${Panel} title="العهد الميدانية" sub="كما في نهاية الفترة" actions=${html`<button className="btn ghost sm" onClick=${() => setTab('custody')}>تقرير العهد</button>`}>
      <div className="calc-box">
        <div className="kv"><span>رصيد العهد (لم يُسوَّ بمستندات)</span><${M} v=${mg.custody.closing} /></div>
        <div className="kv"><span>طلبات معلقة غير محتسبة</span><${M} v=${mg.custody.pendingAmt} /></div>
        <div className="kv tot"><span>الرصيد بعد الطلبات المعلقة (تقديري)</span><${M} v=${mg.custody.afterPending} /></div>
      </div>
    <//>
  <//>`;
}

function AnaProjects({ pc, openSrc, onRow }) {
  const un = pc.unallocated, T = pc.totals;
  return html`<${Fragment}>
    ${un.total > 0 ? html`<${Callout} kind="warn"><div><b>التكاليف غير مكتملة على مستوى المشاريع.</b> ${money(un.total)} ر.س من المصروفات التشغيلية في الفترة غير مربوطة بأي مشروع${un.salaries ? '، منها رواتب وأجور ' + money(un.salaries) + ' ر.س' : ''}. تُعرض أدناه كما هي ولم تُوزَّع. نسبة المصروفات المربوطة بمشاريع <${Pct} v=${T.allocatedShare} />.</div><//>` : null}
    <${Panel} title="تكلفة المشاريع ونتيجتها" sub="انقر سطر المشروع لعرض تفاصيله وحدود دقته" tight>
      <${Table} rows=${pc.projects} onRow=${onRow}
        foot=${totRow([null, T.revenue, G.sum(pc.projects, (p) => p.collected), T.direct, G.sum(pc.projects, (p) => p.directSalary), T.contribution, '', ''])}
        cols=${[
          { key: 'name', label: 'المشروع', render: (p) => html`<span className="small"><span className="num">${p.code}</span> — ${p.name}</span>` },
          { key: 'revenue', label: 'الإيراد المعتمد', n: true, render: (p) => mCell(p.revenue) },
          { key: 'collected', label: 'المحصّل نقداً', n: true, render: (p) => mCell(p.collected) },
          { key: 'direct', label: 'المصروفات المباشرة', n: true, render: (p) => mCell(p.direct) },
          { key: 'directSalary', label: 'منها رواتب', n: true, render: (p) => mCell(p.directSalary) },
          { key: 'contribution', label: 'نتيجة المساهمة', n: true, render: (p) => mCell(p.contribution) },
          { key: 'margin', label: 'هامش المساهمة', n: true, render: (p) => html`<span className="num">${pctTxt(p.margin)}</span>` },
          { key: 'marginStatus', label: 'حالة الدقة', render: (p) => html`<${StatusBadge} map=${MARGIN_L} k=${p.marginStatus} />` }]} />
      <div className="panel-b"><div className="note">${MARGIN_NOTE}</div></div>
    <//>
    <${Panel} title="المصروفات غير الموزعة" sub="غير مربوطة بمشروع — لم تُوزَّع ولم تُخفَ" actions=${html`<button className="btn sm" onClick=${() => openSrc('unallocated')}>عرض العمليات المكوّنة</button>`}>
      <div className="calc-box">
        <div className="kv"><span>رواتب وأجور غير موزعة</span><${M} v=${un.salaries} /></div>
        <div className="kv"><span>مصروفات تشغيلية أخرى غير موزعة</span><${M} v=${un.other - 0} /></div>
        ${un.shortage ? html`<div className="kv"><span>عجز وفروقات نقدية</span><${M} v=${un.shortage} /></div>` : null}
        <div className="kv tot"><span>الإجمالي</span><button type="button" className="num-link" onClick=${() => openSrc('unallocated')}><${M} v=${un.total} /></button></div>
        ${un.capex ? html`<div className="kv"><span>مشتريات رأسمالية غير مربوطة بمشروع (خارج الربح، دون إهلاك)</span><${M} v=${un.capex} /></div>` : null}
      </div>
      <${Table} rows=${Object.entries(un.byCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ id: k, k, v }))} empty=${html`<${Empty} icon="check" title="لا توجد مصروفات غير موزعة في الفترة" />`}
        cols=${[{ key: 'k', label: 'التصنيف', render: (r) => html`<span className="small">${r.k} ${GA.isSalaryCat(r.k) ? html`<${Badge} c="warn">رواتب<//>` : null}</span>` }, { key: 'v', label: 'المبلغ', n: true, render: (r) => mCell(r.v) }]} />
    <//>
    <${Panel} title="المطابقة مع قائمة الدخل">
      <div className="calc-box">
        <div className="kv"><span>مجموع نتائج المساهمة للمشاريع</span><${M} v=${T.contribution} /></div>
        ${T.revenueNoProject ? html`<div className="kv"><span>+ إيراد غير مرتبط بمشروع</span><${M} v=${T.revenueNoProject} /></div>` : null}
        ${T.otherIncome ? html`<div className="kv"><span>+ إيرادات أخرى (زيادة نقدية)</span><${M} v=${T.otherIncome} /></div>` : null}
        <div className="kv"><span>− المصروفات غير الموزعة</span><${M} v=${-T.unallocated} cls="neg" /></div>
        <div className="kv tot"><span>= الربح التشغيلي حسب هذا التقرير</span><${M} v=${T.opProfit} /></div>
        <div className="kv"><span>الربح التشغيلي في قائمة الدخل</span><button type="button" className="num-link" onClick=${() => openSrc('opProfit')}><${M} v=${pc.pnl.opProfit} /></button></div>
        <div className="kv"><span>النتيجة</span>${pc.reconciled.all ? html`<${Badge} c="ok">مطابق: الإيرادات والمصروفات والربح<//>` : html`<${Badge} c="err">غير مطابق — راجع فحص سلامة المنصة<//>`}</div>
      </div>
    <//>
  <//>`;
}

function AnaProjectModal({ p, onClose, go }) {
  return html`<${Modal} title=${'تكلفة المشروع: ' + p.code + ' — ' + p.name} onClose=${onClose} footer=${html`<button className="btn" onClick=${() => { onClose(); go('projects'); }}>فتح المشاريع</button><button className="btn" onClick=${onClose}>إغلاق</button>`}>
    <div className="calc-box">
      <div className="kv"><span>الإيراد المعتمد قبل الاستقطاعات</span><${M} v=${p.grossRevenue} /></div>
      ${p.deductions ? html`<div className="kv"><span>− استقطاعات العميل</span><${M} v=${-p.deductions} cls="neg" /></div>` : null}
      <div className="kv"><span>= الإيراد المعتمد (صافي قبل الضريبة)</span><${M} v=${p.revenue} /></div>
      <div className="kv"><span>− المصروفات المباشرة (${p.directDocs} مستند)</span><${M} v=${-p.direct} cls="neg" /></div>
      <div className="kv tot"><span>= نتيجة المساهمة</span><${M} v=${p.contribution} /></div>
      <div className="kv"><span>هامش المساهمة</span><span className="row" style=${{ gap: 6 }}><span className="num">${pctTxt(p.margin)}</span><${StatusBadge} map=${MARGIN_L} k=${p.marginStatus} /></span></div>
      <div className="kv"><span>المحصّل نقداً في الفترة (للمعلومية)</span><${M} v=${p.collected} /></div>
    </div>
    ${Object.keys(p.directByCat).length ? html`<h3 className="sec-t">المصروفات المباشرة حسب التصنيف</h3><div className="calc-box">${Object.entries(p.directByCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => html`<div key=${k} className="kv"><span>${k}</span><${M} v=${v} /></div>`)}</div>` : null}
    <h3 className="sec-t">حدود الدقة</h3>
    ${p.limits.length ? html`<ul className="small" style=${{ lineHeight: 1.8, margin: 0, paddingInlineStart: 18 }}>${p.limits.map((l, i) => html`<li key=${i}>${l}</li>`)}</ul>` : html`<div className="small muted">لا توجد ملاحظات من البيانات المسجلة. الهامش لا يشمل الإهلاك.</div>`}
  <//>`;
}

function AnaBudget({ bv, view, setView, to }) {
  const T = bv.totals;
  return html`<${Fragment}>
    <div className="st-grid sm">
      ${[['إجمالي ميزانيات المشاريع', T.budget], ['الفعلي حتى ' + sd(to), T.actual], ['إجمالي الانحراف (المتبقي)', T.variance], ['إجمالي مبالغ التجاوز', T.overrun]].map(([l, v]) => html`<article key=${l} className="st compact"><div className="st-h"><span className="st-l">${l}</span></div><div className="st-v" style=${{ cursor: 'default' }}><span className="num">${money(v)}</span>${SAR}</div></article>`)}
    </div>
    <div className="row" style=${{ gap: 10, flexWrap: 'wrap', margin: '12px 0' }}>
      <${Seg} label="عرض" value=${view} onChange=${setView} options=${[['project', 'حسب المشروع'], ['category', 'حسب التصنيف'], ['month', 'حسب الشهر']]} />
      <span className="small muted">مشاريع تجاوز فعليُّها ميزانيتها: <b className="num">${T.overrunCount}</b> · نسبة التجاوز الإجمالية: <b><${Pct} v=${T.overrunPct} /></b> · نسبة الاستهلاك: <b><${Pct} v=${T.used} /></b></span>
    </div>
    ${view === 'project' ? html`<${Panel} title="الميزانية مقابل الفعلي — حسب المشروع" sub="ميزانية التكاليف لكامل مدة المشروع مقابل الإنفاق التشغيلي والرأسمالي حتى نهاية الفترة" tight>
      <${Table} rows=${bv.byProject} foot=${totRow([null, T.budget, T.actual, G.sum(bv.byProject, (p) => p.periodActual), T.variance, pctTxt(T.used), '', pctTxt(T.overrunPct), ''])} cols=${[
        { key: 'name', label: 'المشروع', render: (p) => html`<span className="small"><span className="num">${p.code}</span> — ${p.name}</span>` },
        { key: 'budget', label: 'الميزانية', n: true, render: (p) => (p.budget == null ? html`<span className="small muted">غير محددة</span>` : mCell(p.budget)) },
        { key: 'actual', label: 'الفعلي حتى التاريخ', n: true, render: (p) => mCell(p.actual) },
        { key: 'periodActual', label: 'فعلي الفترة', n: true, render: (p) => mCell(p.periodActual) },
        { key: 'variance', label: 'الانحراف', n: true, render: (p) => (p.variance == null ? '—' : mCell(p.variance)) },
        { key: 'used', label: 'الاستهلاك', n: true, render: (p) => html`<span className="num">${pctTxt(p.used)}</span>` },
        { key: 'elapsed', label: 'المدة المنقضية', n: true, render: (p) => html`<span className="num">${pctTxt(p.elapsed)}</span>` },
        { key: 'overrunPct', label: 'نسبة التجاوز', n: true, render: (p) => html`<span className=${'num' + (p.overrunPct > 0 ? ' neg' : '')}>${p.budget == null ? '—' : pctTxt(p.overrunPct)}</span>` },
        { key: 'status', label: 'الحالة (من الفعلي)', render: (p) => html`<${StatusBadge} map=${BUD_L} k=${p.status} />` },
        { key: 'paceAhead', label: html`<${EstHead} t="مؤشر السرعة" />`, nosort: true, cls: () => 'ana-est', render: (p) => (p.paceAhead ? html`<span className="small" title=${PACE_TIP}>أسرع من المدة</span>` : html`<span className="small muted">—</span>`) }]} />
      <div className="panel-b"><div className="note">الانحراف = الميزانية − الفعلي (سالب يعني تجاوزاً). الحالة والتجاوز يُحسبان من الفعلي مقابل الميزانية الكاملة للمشروع فقط. «مؤشر السرعة» تقديري يفترض إنفاقاً متساوياً على مدة المشروع، وهو للمعلومة ولا يُعد تجاوزاً. الطلبات المعلقة غير محتسبة في الفعلي${G.sum(bv.byProject, (p) => p.pending) ? ' (مجموعها ' + money(G.sum(bv.byProject, (p) => p.pending)) + ' ر.س)' : ''}. ${T.noBudgetCount ? 'مشاريع بلا ميزانية: ' + T.noBudgetCount + ' — خارج الإجماليات.' : ''}</div></div>
    <//>` : null}
    ${view === 'category' ? html`<${Fragment}><${Callout} kind="info">النظام لا يخزن ميزانيات للتصنيفات، لذلك يُعرض الفعلي فقط دون انحراف، ولا تُفترض أي ميزانية. إضافة ميزانية للتصنيفات تحتاج موافقتك في مرحلة لاحقة.<//>
      <${Panel} title="الفعلي حسب التصنيف" sub="مصروفات الفترة: المربوط بمشاريع وغير الموزع، والرأسمالي منفصلاً" tight>
        <${Table} rows=${bv.byCategory.map((c) => Object.assign({ id: c.category }, c))} empty=${html`<${Empty} title="لا توجد مصروفات في الفترة" />`}
          foot=${totRow([null, 'غير محددة', bv.categoryTotals.opex, bv.categoryTotals.allocated, bv.categoryTotals.unallocated, bv.categoryTotals.capex, ''])} cols=${[
          { key: 'category', label: 'التصنيف', render: (c) => html`<span className="small">${c.category} ${c.salary ? html`<${Badge} c="warn">رواتب<//>` : null}</span>` },
          { key: 'budget', label: 'الميزانية', render: () => html`<span className="small muted">غير محددة</span>` },
          { key: 'opex', label: 'الفعلي التشغيلي', n: true, render: (c) => mCell(c.opex) },
          { key: 'allocated', label: 'مربوط بمشاريع', n: true, render: (c) => mCell(c.allocated) },
          { key: 'unallocated', label: 'غير موزع', n: true, render: (c) => mCell(c.unallocated) },
          { key: 'capex', label: 'رأسمالي', n: true, render: (c) => mCell(c.capex) },
          { key: 'share', label: 'من التشغيلي', n: true, render: (c) => html`<span className="num">${pctTxt(c.share)}</span>` }]} />
      <//><//>` : null}
    ${view === 'month' ? html`<${Fragment}><${Callout} kind="info"><b>توزيع الميزانية على الأشهر تقديري</b>: النظام لا يخزن ميزانية شهرية، فوُزعت ميزانية كل مشروع على أيام مدته بالتساوي. الفرق بين الفعلي وهذا التقدير للمعلومة فقط، وليس انحرافاً ولا تجاوزاً للميزانية. التجاوز الفعلي يظهر في عرض «حسب المشروع». المصروفات غير الموزعة في عمود مستقل.${bv.trimmed ? ' لم تُعرض الأشهر السابقة لأول حركة (' + (bv.trimmed === 1 ? 'شهر واحد' : bv.trimmed === 2 ? 'شهران' : bv.trimmed <= 10 ? bv.trimmed + ' أشهر' : bv.trimmed + ' شهراً') + ') لأنها بلا أرقام.' : ''}${bv.unphased.length ? ' مشاريع لم تُوزَّع ميزانيتها لنقص التواريخ: ' + bv.unphased.join('، ') + '.' : ''}<//>
      <${Panel} title="الميزانية مقابل الفعلي — حسب الشهر" tight>
        <${ActLegend} />
        <${Table} rows=${bv.byMonth.map((m) => Object.assign({ id: m.key }, m))} foot=${totRow([null, bv.monthTotals.phasedBudget, bv.monthTotals.projectActual, bv.monthTotals.estDiff, bv.monthTotals.aboveEstimate, bv.monthTotals.otherProjects, bv.monthTotals.unallocated, bv.monthTotals.opex, bv.monthTotals.capex], [1, 3, 4])} cols=${[
          { key: 'key', label: 'الشهر', render: (m) => html`<span className="small">${anaMonth(m.key)}</span>` },
          { key: 'phasedBudget', label: html`<${EstHead} t="الميزانية المرحلية" />`, n: true, cls: () => 'ana-est', render: (m) => html`<${M} v=${m.phasedBudget} />` },
          { key: 'projectActual', label: 'فعلي المشاريع ذات الميزانية', n: true, render: (m) => mCell(m.projectActual) },
          { key: 'estDiff', label: html`<${EstHead} t="الفرق عن التقدير" />`, n: true, cls: () => 'ana-est', render: (m) => html`<${M} v=${m.estDiff} />` },
          { key: 'aboveEstimate', label: html`<${EstHead} t="فوق التقدير" />`, n: true, cls: () => 'ana-est', render: (m) => html`<${M} v=${m.aboveEstimate} />` },
          { key: 'otherProjects', label: 'مشاريع بلا ميزانية', n: true, render: (m) => mCell(m.otherProjects) },
          { key: 'unallocated', label: 'غير موزعة', n: true, render: (m) => mCell(m.unallocated) },
          { key: 'opex', label: 'إجمالي التشغيلي', n: true, render: (m) => mCell(m.opex) },
          { key: 'capex', label: 'رأسمالي', n: true, render: (m) => mCell(m.capex) }]} />
      <//><//>` : null}
  <//>`;
}

function AnaCustody({ cu }) {
  const T = cu.totals;
  return html`<${Fragment}>
    <${Callout} kind="info"><div>يُحتسب <b>الصرف من العهدة</b> فقط عند وجود سند صرف معتمد من حساب عهدة. الطلب المعلّق لا يُعد عهدة مستلمة ولا مصروفاً مدفوعاً، والمعتمد غير المسدد التزام على المؤسسة وليس صرفاً من العهدة. تُعرض هنا الأرقام القابلة للإثبات فقط.</div><//>
    <${Panel} title="حسابات العهدة" sub="الحركة في الفترة والرصيد في نهايتها" tight>
      <${Table} rows=${cu.accounts} empty=${html`<${Empty} title="لا يوجد حساب من نوع «عهدة ميدانية»">أضفه من «الحسابات النقدية والبنكية».<//>`}
        foot=${cu.accounts.length > 1 ? totRow([null, G.sum(cu.accounts, (a) => a.opening), T.funded, T.returned, T.spent, T.closing, '', T.pendingAmt, T.afterPending], [8]) : null} cols=${[
        { key: 'name', label: 'الحساب', render: (a) => html`<span className="small">${a.name}</span>` },
        { key: 'opening', label: 'رصيد أول الفترة', n: true, render: (a) => mCell(a.opening) },
        { key: 'funded', label: 'تمويل وارد', n: true, render: (a) => mCell(a.funded) },
        { key: 'returned', label: 'مرتجع', n: true, render: (a) => mCell(a.returned) },
        { key: 'spent', label: 'صرف بمستندات معتمدة', n: true, render: (a) => mCell(a.spent) },
        { key: 'closing', label: 'الرصيد آخر الفترة', n: true, render: (a) => mCell(a.closing) },
        { key: 'reconciled', label: 'المطابقة', render: (a) => (a.reconciled ? html`<${Badge} c="ok">مطابق للأرصدة<//>` : html`<${Badge} c="err">غير مطابق<//>`) },
        { key: 'pendingAmt', label: 'طلبات معلقة', n: true, render: (a) => mCell(a.pendingAmt) },
        { key: 'afterPending', label: html`<${EstHead} t="الرصيد لو اعتُمدت المعلقة" />`, n: true, cls: () => 'ana-est', render: (a) => html`<${M} v=${a.afterPending} />` }]} />
    <//>
    <${Panel} title="استهلاك كل فني" sub="طلبات الفترة حسب تاريخ المصروف، والصرف حسب تاريخ سند الصرف" tight>
      <${Table} rows=${cu.technicians} empty=${html`<${Empty} title="لا يوجد فنيون مسجلون" />`}
        foot=${totRow([null, String(T.requests), '', T.approvedAmt, T.techPaidFromCustody, G.sum(cu.technicians, (t) => t.paidOtherAccounts), G.sum(cu.technicians, (t) => t.approvedUnpaid), T.pendingReqAmt, '', ''])} cols=${[
        { key: 'name', label: 'الفني', render: (t) => html`<span className="small">${t.name}</span>` },
        { key: 'requests', label: 'الطلبات', n: true, render: (t) => html`<span className="num">${t.requests}</span>` },
        { key: 'approvedCount', label: 'معتمدة / معلقة / مرفوضة', n: true, render: (t) => html`<span className="num small">${t.approvedCount} / ${t.pendingCount} / ${t.rejectedCount}</span>` },
        { key: 'approvedAmt', label: 'إجمالي المعتمد', n: true, render: (t) => mCell(t.approvedAmt) },
        { key: 'paidFromCustody', label: 'صُرف من العهدة', n: true, render: (t) => mCell(t.paidFromCustody) },
        { key: 'paidOtherAccounts', label: 'صُرف من حسابات أخرى', n: true, render: (t) => mCell(t.paidOtherAccounts) },
        { key: 'approvedUnpaid', label: 'معتمد غير مسدد', n: true, render: (t) => mCell(t.approvedUnpaid) },
        { key: 'pendingAmt', label: 'معلق (غير محتسب)', n: true, render: (t) => mCell(t.pendingAmt) },
        { key: 'oldestPendingDays', label: 'أقدم معلق', n: true, render: (t) => (t.oldestPendingDays == null ? '—' : html`<span className="num">${t.oldestPendingDays}</span> يوم`) },
        { key: 'received', label: 'العهدة المستلمة / غير المسوّى', nosort: true, render: () => html`<span className="small muted">${UNPROVEN}</span>` }]} />
      <div className="panel-b"><${Callout} kind="info"><div><b>لماذا لا تظهر العهدة المستلمة والرصيد الشخصي لكل فني؟</b> ${cu.perTechNote}</div><div style=${{ marginTop: 6 }}>${cu.perTechFutureNote}</div><//></div>
    <//>
    ${cu.unattributed.length ? html`<${Panel} title="صرف من العهدة غير منسوب لفني" sub="سندات صرف من حساب العهدة لفواتير لم يرسلها فني" tight>
      <${Table} rows=${cu.unattributed.map((r, i) => Object.assign({ id: i }, r))} cols=${[{ key: 'ref', label: 'المرجع', render: (r) => html`<span className="num small">${r.ref}</span>` }, { key: 'date', label: 'التاريخ', render: (r) => html`<span className="num small">${sd(r.date)}</span>` }, { key: 'desc', label: 'البيان', render: (r) => html`<span className="small">${r.desc}</span>` }, { key: 'amount', label: 'المبلغ', n: true, render: (r) => mCell(r.amount) }]} />
    <//>` : null}
    <${Panel} title="المطابقة">
      <div className="calc-box">
        <div className="kv"><span>الصرف من العهدة في الفترة</span><${M} v=${T.spent} /></div>
        <div className="kv"><span>المنسوب إلى الفنيين</span><${M} v=${T.techPaidFromCustody} /></div>
        <div className="kv"><span>غير المنسوب</span><${M} v=${T.unattributed} /></div>
        <div className="kv"><span>النتيجة</span>${T.spendReconciled && T.balanceReconciled ? html`<${Badge} c="ok">مطابق: الصرف والأرصدة<//>` : html`<${Badge} c="err">غير مطابق<//>`}</div>
      </div>
    <//>
  <//>`;
}
