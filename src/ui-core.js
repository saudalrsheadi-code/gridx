/* ============================================================
   GRID X — مكونات الواجهة المشتركة
   ============================================================ */
const { useState, useMemo, useEffect, useRef, useCallback, createContext, useContext, Fragment } = React;
const html = htm.bind(React.createElement);
const G = window.GX;
const Ctx = createContext(null);
const useApp = () => useContext(Ctx);

/* ---------- تنسيق ---------- */
const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const money = (x) => (x == null || isNaN(x) ? '—' : (x < 0 ? '−' : '') + nf2.format(Math.abs(G.r2(x))));
const money0 = (x) => (x == null || isNaN(x) ? '—' : (x < 0 ? '−' : '') + nf0.format(Math.abs(Math.round(x))));
const kfmt = (x) => { const a = Math.abs(x); return (x < 0 ? '−' : '') + (a >= 1e6 ? (a / 1e6).toFixed(1) + 'M' : a >= 1e3 ? (a / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'K' : nf0.format(a)); };
let dfmt;
try { dfmt = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { dfmt = null; }
const fdate = (s) => { if (!s) return '—'; try { return dfmt ? dfmt.format(new Date(s + 'T00:00:00')) : s; } catch (e) { return s; } };
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const fmonth = (k) => MONTHS[Number(k.slice(5, 7)) - 1];
const sd = (s) => { if (!s) return '—'; const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); return m ? m[3] + '/' + m[2] + '/' + m[1] + s.slice(10) : s; };
const daysLabel = (d) => d == null ? '—' : d < 0 ? 'متأخر ' + (-d) + ' يوم' : d === 0 ? 'اليوم' : 'بعد ' + d + ' يوم';
const pct = (x) => (x == null || !isFinite(x) ? '—' : (Math.round(x * 1000) / 10) + '%');
const SAR = html`<small>ر.س</small>`;
const M = ({ v, cls }) => html`<span className=${'num ' + (cls || '')}>${money(v)}</span>`;

/* ---------- أيقونات (خطية بأسلوب Lucide) ---------- */
const IC = {
  dashboard: ['r3,3,7,7,1', 'r14,3,7,7,1', 'r14,14,7,7,1', 'r3,14,7,7,1'],
  projects: ['M2 18a1 1 0 0 0 1 1h18a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v2z', 'M10 10V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5', 'M4 15v-3a6 6 0 0 1 6-6', 'M14 6a6 6 0 0 1 6 6v3'],
  extracts: ['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z', 'M14 2v4a2 2 0 0 0 2 2h4', 'M10 9H8', 'M16 13H8', 'M16 17H8'],
  expenses: ['M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z', 'M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8', 'M12 17.5v-11'],
  accounts: ['M3 22h18', 'M6 18v-7', 'M10 18v-7', 'M14 18v-7', 'M18 18v-7', 'M12 2 20 7H4z'],
  partners: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'c9,7,4', 'M22 21v-2a4 4 0 0 0-3-3.87', 'M16 3.13a4 4 0 0 1 0 7.75'],
  distributions: ['M21.21 15.89A10 10 0 1 1 8 2.83', 'M22 12A10 10 0 0 0 12 2v10z'],
  liabilities: ['M16 16l3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z', 'M2 16l3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z', 'M7 21h10', 'M12 3v18', 'M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2'],
  vehicles: ['M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2', 'M15 18H9', 'M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14', 'c17,18,2', 'c7,18,2'],
  technicians: ['M18 21a8 8 0 0 0-16 0', 'c10,8,5', 'M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3'],
  reports: ['M3 3v18h18', 'M18 17V9', 'M13 17V5', 'M8 17v-3'],
  alerts: ['M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9', 'M10.3 21a1.94 1.94 0 0 0 3.4 0'],
  settings: ['M20 7h-9', 'M14 17H5', 'c17,17,3', 'c7,7,3'],
  plus: ['M5 12h14', 'M12 5v14'], x: ['M18 6 6 18', 'm6 6 12 12'], search: ['c11,11,8', 'm21 21-4.3-4.3'], check: ['M20 6 9 17l-5-5'],
  warn: ['m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z', 'M12 9v4', 'M12 17h.01'],
  info: ['c12,12,10', 'M12 16v-4', 'M12 8h.01'], menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  collapse: ['r3,3,18,18,2', 'M15 3v18', 'm8 9 3 3-3 3'], expand: ['r3,3,18,18,2', 'M15 3v18', 'm10 15-3-3 3-3'],
  chevL: ['m15 18-6-6 6-6'], chevR: ['m9 18 6-6-6-6'], download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3'],
  copy: ['r8,8,14,14,2', 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2'],
  camera: ['M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z', 'c12,13,3'],
  fuel: ['M3 22h12', 'M4 9h10', 'M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18', 'M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5'],
  wrench: ['M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z'],
  zap: ['M13 2 3 14h9l-1 8 10-12h-9l1-8z'], list: ['m3 17 2 2 4-4', 'm3 7 2 2 4-4', 'M13 6h8', 'M13 12h8', 'M13 18h8'],
  eye: ['M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z', 'c12,12,3'], doc: ['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z', 'M14 2v4a2 2 0 0 0 2 2h4'],
  transfer: ['m16 3 4 4-4 4', 'M20 7H4', 'm8 21-4-4 4-4', 'M4 17h16'], reset: ['M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5'],
  shield: ['M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z', 'm9 12 2 2 4-4'],
  wallet: ['M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1', 'M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4'],
  edit: ['M12 20h9', 'M16.38 3.62a1 1 0 0 1 3 3L7.37 18.64a2 2 0 0 1-.86.5l-2.87.84a.5.5 0 0 1-.62-.62l.84-2.87a2 2 0 0 1 .5-.86z'],
  back: ['M5 12h14', 'm12 5 7 7-7 7'], clock: ['c12,12,10', 'M12 6v6l4 2'], pin: ['M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z', 'c12,10,3'],
  ban: ['c12,12,10', 'm4.9 4.9 14.2 14.2'], moon: ['M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z'], sun: ['c12,12,4', 'M12 2v2', 'M12 20v2', 'm4.93 4.93 1.41 1.41', 'm17.66 17.66 1.41 1.41', 'M2 12h2', 'M20 12h2', 'm6.34 17.66-1.41 1.41', 'm19.07 4.93-1.41 1.41'], user: ['M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2', 'c12,7,4']
};
function Icon({ n, s = 18, w = 1.8 }) {
  const parts = IC[n] || IC.info;
  return html`<svg width=${s} height=${s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth=${w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    ${parts.map((p, i) => {
      if (p[0] === 'r' && p.indexOf(',') > 0) { const [x, y, ww, hh, rx] = p.slice(1).split(',').map(Number); return html`<rect key=${i} x=${x} y=${y} width=${ww} height=${hh} rx=${rx} />`; }
      if (p[0] === 'c' && p.indexOf(',') > 0) { const [cx, cy, r] = p.slice(1).split(',').map(Number); return html`<circle key=${i} cx=${cx} cy=${cy} r=${r} />`; }
      return html`<path key=${i} d=${p} />`;
    })}
  </svg>`;
}
/* شعار GRID X: أربع بلاطات مدوّرة مُدارة 45° — العلوية والسفلية كحلية، الجانبيتان سماويتان */
function BrandMark({ s = 34, mono }) {
  const navy = mono ? '#FFFFFF' : 'var(--primary)', cyan = mono ? '#8FD9FA' : 'var(--cyan)';
  return html`<svg className="brand-svg" width=${s} height=${s} viewBox="0 0 40 40" aria-hidden="true"><g transform="rotate(45 20 20)">
    <rect x="7.5" y="7.5" width="11.6" height="11.6" rx="2.6" style=${{ fill: navy }} /><rect x="20.9" y="7.5" width="11.6" height="11.6" rx="2.6" style=${{ fill: cyan }} />
    <rect x="7.5" y="20.9" width="11.6" height="11.6" rx="2.6" style=${{ fill: cyan }} /><rect x="20.9" y="20.9" width="11.6" height="11.6" rx="2.6" style=${{ fill: navy }} /></g></svg>`;
}
const Watermark = () => html`<svg className="watermark" viewBox="0 0 40 40" aria-hidden="true"><g transform="rotate(45 20 20)" style=${{ fill: 'currentColor' }}><rect x="7.5" y="7.5" width="11.6" height="11.6" rx="2.6" /><rect x="20.9" y="7.5" width="11.6" height="11.6" rx="2.6" /><rect x="7.5" y="20.9" width="11.6" height="11.6" rx="2.6" /><rect x="20.9" y="20.9" width="11.6" height="11.6" rx="2.6" /></g></svg>`;

/* ---------- عناصر صغيرة ---------- */
const Tip = ({ t }) => html`<span className="tip" tabIndex="0" data-t=${t} aria-label=${t}>؟</span>`;
const Badge = ({ c = 'gray', children, plain }) => html`<span className=${'badge b-' + c + (plain ? ' plain' : '')}>${children}</span>`;
// الإلغاء بقيد عكسي (تطوير 2026-10-27): شارة «ملغى» للعملية الملغاة، أو زر الإلغاء لمن يملك الصلاحية
const REV_MGR = (coll, r) => coll === 'contributions' || coll === 'adjustments' || (coll === 'settlements' && r.kind === 'capital_return');
function RevCell({ coll, r }) {
  const { can, openModal } = useApp();
  if (!r) return null;
  if (r.cancelledDate) return html`<span title=${'سبب الإلغاء: ' + (r.cancelReason || '')}><${Badge} c="err">ملغى بقيد عكسي <span className="num">${r.cancelledDate}</span><//></span>`;
  if (!(REV_MGR(coll, r) ? can('settings') : can('edit'))) return null;
  return html`<button className="btn ghost sm" aria-label=${'إلغاء ' + (r.no || '') + ' بقيد عكسي'} onClick=${(ev) => { ev.stopPropagation(); openModal('reverse', { coll, id: r.id }); }}>إلغاء</button>`;
}
function Callout({ kind = 'info', children }) {
  const ic = { err: 'warn', warn: 'warn', info: 'info', ok: 'check' }[kind];
  return html`<div className=${'callout ' + kind} role=${kind === 'err' ? 'alert' : undefined}><${Icon} n=${ic} s=${16} /><div>${children}</div></div>`;
}
function Empty({ icon = 'list', title, children, action }) {
  return html`<div className="empty"><span style=${{ opacity: .5 }}><${BrandMark} s=${30} /></span><b>${title}</b>${children ? html`<div className="small">${children}</div>` : null}${action || null}</div>`;
}
function Kpi({ label, value, sub, tip, tone, unit = true, raw, src, onGo, active }) {
  // src: مفتاح مصدر الرقم — النقر يعرض تعريفه وطريقة حسابه والعمليات التي كوّنته
  // onGo: النقر يعرض القائمة المصفّاة المرتبطة بالرقم داخل الصفحة نفسها
  const app = useApp();
  const val = html`<span className="num">${raw != null ? raw : money(value)}</span>${unit && raw == null ? SAR : null}`;
  return html`<div className=${'kpi' + (tone ? ' t-' + tone : '') + (active ? ' kpi-on' : '')}>
    <div className="kpi-l">${label}${tip ? html`<${Tip} t=${tip} />` : null}</div>
    ${onGo ? html`<button className="kpi-v kpi-link" onClick=${onGo} aria-pressed=${!!active} aria-label=${'عرض القائمة: ' + label} title="عرض القائمة المرتبطة بهذا الرقم">${val}</button>`
      : src && app ? html`<button className="kpi-v kpi-link" onClick=${() => app.openModal('source', typeof src === 'string' ? { k: src } : src)} aria-label=${'عرض مصدر الرقم: ' + label} title="عرض مصدر الرقم والعمليات التي كوّنته">${val}</button>` : html`<div className="kpi-v">${val}</div>`}
    ${sub ? html`<div className="kpi-s">${sub}</div>` : null}
  </div>`;
}
function Seg({ value, onChange, options, label }) {
  return html`<div className="seg" role="group" aria-label=${label || ''}>${options.map(([v, l]) => html`<button key=${v} type="button" className=${value === v ? 'on' : ''} aria-pressed=${value === v} onClick=${() => onChange(v)}>${l}</button>`)}</div>`;
}
function Tabs({ value, onChange, tabs }) {
  return html`<div className="tabs" role="tablist">${tabs.map(([v, l, c]) => html`<button key=${v} role="tab" aria-selected=${value === v} className=${value === v ? 'on' : ''} onClick=${() => onChange(v)}>${l}${c != null ? html`<span className="cnt">${c}</span>` : null}</button>`)}</div>`;
}
/* سطر هدف الصفحة + أزرار الإجراء السريع */
function PageIntro({ text, children }) {
  return html`<div className="page-intro"><p>${text}</p>${children ? html`<div className="row pi-actions">${children}</div>` : null}</div>`;
}
/* شريط التصفية: يظهر تلقائياً عند أكثر من 10 سجلات، وإلا يبقى خلف زر «تصفية» */
function FilterBar({ count, active, onClear, children }) {
  const [open, setOpen] = useState(false);
  const show = count > 10 || open || active;
  return html`<div className="filters">${show ? children : html`<button className="btn sm" onClick=${() => setOpen(true)}><${Icon} n="search" s=${14} />تصفية</button><span className="small muted">${count} سجل</span>`}
    ${active && onClear ? html`<button className="btn ghost sm" onClick=${() => { onClear(); setOpen(false); }}>إزالة التصفية</button>` : null}</div>`;
}
function Panel({ title, sub, actions, children, tight, id }) {
  return html`<section className="panel" id=${id}>
    ${title ? html`<div className="panel-h"><h2>${title}</h2>${sub ? html`<span className="sub">${sub}</span>` : null}<span className="sp"></span>${actions || null}</div>` : null}
    <div className=${'panel-b' + (tight ? ' tight' : '')}>${children}</div>
  </section>`;
}

/* ---------- الحالات ---------- */
const EX_BADGE = { draft: 'gray', review: 'blue', submitted: 'blue', approved: 'teal', partial: 'warn', collecting: 'teal', coll_partial: 'warn', coll_full: 'ok', rejected: 'err', cancelled: 'gray' };
const PAY_BADGE = { pending: 'warn', rejected: 'err', cancelled: 'gray', partner: 'blue', unpaid: 'err', paid: 'ok', partial: 'warn' };
const ExBadge = ({ c }) => html`<${Badge} c=${EX_BADGE[c.display] || 'gray'}>${G.EXTRACT_STATUS[c.display]}${c.overdue ? ' · متأخر' : ''}<//>`;
const PayBadge = ({ st }) => html`<${Badge} c=${PAY_BADGE[st]}>${G.PAY_STATUS[st]}<//>`;
const OBL_BADGE = { open: ['err', 'قائم'], partial: ['warn', 'مسدد جزئياً'], settled: ['ok', 'مسوّى'] };
const ContribBadge = ({ s }) => html`<${Badge} c=${s === 'approved' ? 'ok' : s === 'draft' ? 'warn' : 'gray'}>${s === 'approved' ? 'معتمد' : s === 'draft' ? 'بانتظار الاعتماد' : 'ملغى'}<//>`;
const dueTone = (d) => d == null ? '' : d < 0 ? 'neg' : d <= 7 ? 'warnc' : '';

/* ---------- جدول قابل للفرز ---------- */
function Table({ cols, rows, empty, onRow, foot, rowKey = 'id', initialSort, maxH }) {
  const [sort, setSort] = useState(initialSort || null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const c = cols.find((x) => x.key === sort.key); if (!c) return rows;
    const val = c.sort || ((r) => r[c.key]);
    return rows.slice().sort((a, b) => { const A = val(a), B = val(b); const r = A == null ? 1 : B == null ? -1 : A < B ? -1 : A > B ? 1 : 0; return sort.dir * r; });
  }, [rows, sort, cols]);
  if (!rows.length) return empty || html`<${Empty} title="لا توجد سجلات" />`;
  const click = (c) => { if (c.nosort) return; setSort((s) => (s && s.key === c.key ? { key: c.key, dir: -s.dir } : { key: c.key, dir: 1 })); };
  return html`<div className="tbl-wrap" style=${maxH ? { maxHeight: maxH, overflowY: 'auto' } : null}><table className="tbl">
    <thead><tr>${cols.map((c) => html`<th key=${c.key} className=${(c.n ? 'n ' : '') + (c.c ? 'c ' : '') + (c.nosort ? '' : 'sortable')} onClick=${() => click(c)} aria-sort=${sort && sort.key === c.key ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined} style=${c.w ? { width: c.w } : null}>${c.label}${sort && sort.key === c.key ? html`<span className="arr">${sort.dir > 0 ? '▲' : '▼'}</span>` : null}</th>`)}</tr></thead>
    <tbody>${sorted.map((r, i) => html`<tr key=${r[rowKey] || i} className=${onRow ? 'click' : ''} onClick=${onRow ? () => onRow(r) : undefined} tabIndex=${onRow ? 0 : undefined} onKeyDown=${onRow ? (e) => { if (e.key === 'Enter') onRow(r); } : undefined}>
      ${cols.map((c) => html`<td key=${c.key} data-label=${typeof c.label === 'string' && c.label ? c.label : undefined} className=${(c.n ? 'n ' : '') + (c.c ? 'c ' : '') + (c.cls ? c.cls(r) : '')}>${c.render ? c.render(r) : r[c.key]}</td>`)}
    </tr>`)}</tbody>
    ${foot ? html`<tfoot><tr>${foot}</tr></tfoot>` : null}
  </table></div>`;
}

/* ---------- نماذج ---------- */
const FieldErrCtx = createContext(null);
const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
function Field({ label, req, hint, err, full, children, id, f, past }) {
  // التحقق الفوري عند مغادرة الحقل (blur) ويزول الخطأ عند التركيز أو أول تعديل.
  // f: اسم الحقل في المحرك؛ إذا رفض المحرك العملية بسبب هذا الحقل تظهر الرسالة بجانبه.
  // past: تاريخ عملية فعلية لا يقبل المستقبل.
  const [local, setLocal] = useState(null);
  const fe = useContext(FieldErrCtx);
  const onBlur = (e) => {
    const t = e.target; if (!t || !('value' in t) || t.type === 'file' || t.type === 'checkbox' || t.type === 'radio') return;
    const v = String(t.value || '').trim();
    const bad = t.validity && t.validity.badInput;
    if (bad) setLocal('أدخل رقماً صحيحاً بدون حروف أو مسافات');
    else if (req && !v) setLocal('هذا الحقل مطلوب');
    else if (t.type === 'number' && t.step === '0.01' && t.dataset && t.dataset.signed && v !== '' && !/^-?\d+(\.\d{1,2})?$/.test(v)) setLocal('المبلغ يقبل منزلتين عشريتين كحد أقصى');
    else if (t.type === 'number' && t.step === '0.01' && !(t.dataset && t.dataset.signed) && v !== '' && !/^\d+(\.\d{1,2})?$/.test(v)) setLocal(Number(v) < 0 ? 'المبلغ لا يقبل قيمة سالبة' : 'المبلغ يقبل منزلتين عشريتين كحد أقصى');
    else if (t.type === 'number' && t.step === '0.01' && !(t.dataset && t.dataset.signed) && req && v !== '' && Number(v) <= 0) setLocal('المبلغ يجب أن يكون أكبر من صفر');
    else if (t.type === 'number' && t.min === '0' && v !== '' && Number(v) < 0) setLocal('القيمة لا يمكن أن تكون سالبة');
    else if (t.type === 'date' && past && v && v > todayStr()) setLocal('تاريخ العملية الفعلية لا يكون في المستقبل');
    else setLocal(null);
  };
  const clear = () => { if (local) setLocal(null); };
  const engine = fe && f && fe.field === f ? fe.msg : null;
  const shown = err || local || engine;
  return html`<div className=${'field' + (full ? ' full' : '') + (shown ? ' bad' : '')} data-f=${f || undefined} onBlur=${onBlur} onFocus=${clear} onInput=${clear} onChange=${clear}>
    ${label ? html`<label htmlFor=${id}>${label}${req ? html`<span className="req" aria-hidden="true">*</span>` : null}</label>` : null}
    ${children}
    ${shown ? html`<span className="ferr" role="alert">${shown}</span>` : hint ? html`<span className="hint">${hint}</span>` : null}
  </div>`;
}
function MoneyIn({ id, value, onChange, placeholder, readOnly }) {
  return html`<div className="inp-money"><input id=${id} type="number" inputMode="decimal" step="0.01" min="0" value=${value == null ? '' : value} readOnly=${readOnly} placeholder=${placeholder || '0.00'} onInput=${(e) => onChange && onChange(e.target.value)} /><span>ر.س</span></div>`;
}
function Sel({ id, value, onChange, options, placeholder, label }) {
  const aria = label || (!id && typeof placeholder === 'string' && /^(كل|أي) /.test(placeholder) ? 'تصفية: ' + placeholder : undefined);
  return html`<select id=${id} aria-label=${aria} value=${value == null ? '' : value} onChange=${(e) => onChange(e.target.value)}>
    ${placeholder !== false ? html`<option value="">${placeholder || '— اختر —'}</option>` : null}
    ${options.map((o) => Array.isArray(o) ? html`<option key=${o[0]} value=${o[0]}>${o[1]}</option>` : html`<option key=${o} value=${o}>${o}</option>`)}
  </select>`;
}
/* نموذج مع حفظ مسودة اختياري: المسودة تُحفظ محلياً أثناء الكتابة وتُستعاد عند العودة، وتُحذف عند الحفظ أو التجاهل.
   لا تُحفظ المرفقات والصور في المسودة. */
const DRAFT_SKIP = ['receipt', 'attachment', 'photo', 'attachments'];
function useForm(init, draftKey) {
  const key = draftKey ? 'gridx.draft.' + draftKey : null;
  const [restored, setRestored] = useState(false);
  const [f, setF] = useState(() => {
    if (!key) return init;
    try { const raw = localStorage.getItem(key); if (raw) { const d = JSON.parse(raw); if (d && typeof d === 'object') { setTimeout(() => setRestored(true), 0); return Object.assign({}, init, d); } } } catch (e) {}
    return init;
  });
  const dirty = useRef(false);
  useEffect(() => {
    if (!key || !dirty.current) return;
    try { const o = {}; Object.keys(f).forEach((k) => { if (!DRAFT_SKIP.includes(k)) o[k] = f[k]; }); localStorage.setItem(key, JSON.stringify(o)); } catch (e) {}
  }, [f]);
  const set = (k) => (v) => { dirty.current = true; setF((o) => Object.assign({}, o, { [k]: v && v.target ? (v.target.type === 'checkbox' ? v.target.checked : v.target.value) : v })); };
  const clear = () => { dirty.current = false; try { if (key) localStorage.removeItem(key); } catch (e) {} setRestored(false); };
  const discard = () => { clear(); setF(init); };
  const setAll = (v) => { dirty.current = true; setF(v); };
  return [f, set, setAll, { restored, clear, discard }];
}
function DraftNote({ draft }) {
  if (!draft || !draft.restored) return null;
  return html`<div className="callout info" role="status"><${Icon} n="info" s=${16} /><div style=${{ flex: 1 }}>استُعيدت مسودة لم تُحفظ من آخر مرة.</div><button type="button" className="btn sm" onClick=${draft.discard}>تجاهل المسودة</button></div>`;
}
function FilteredEmpty({ onClear, title = 'لا توجد نتائج مطابقة للفلاتر' }) {
  return html`<${Empty} title=${title} action=${html`<button className="btn sm" onClick=${onClear}>مسح جميع الفلاتر</button>`}>غيّر الفلاتر أو امسحها لعرض كل السجلات.<//>`;
}
function shrinkImage(file, cb) {
  if (!file) return cb(null);
  if (!/^image\//.test(file.type)) { cb({ name: file.name, type: file.type, data: null }); return; }
  const rd = new FileReader();
  rd.onload = () => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 720 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      try { cb({ name: file.name, type: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.6) }); } catch (e) { cb({ name: file.name, type: file.type, data: null }); }
    };
    img.onerror = () => cb({ name: file.name, type: file.type, data: null });
    img.src = rd.result;
  };
  rd.readAsDataURL(file);
}
// المرفق يُحفظ محتواه في التخزين المحلي (IndexedDB) والسجل يحمل بياناته الوصفية فقط (تطوير 2026-10-27)
function Upload({ value, onChange, label = 'إرفاق صورة أو مستند', capture, id }) {
  const [busy, setBusy] = useState(false);
  const [er, setEr] = useState(null);
  const pick = (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    setBusy(true); setEr(null);
    window.GXAtt.fromFile(f).then((m) => { setBusy(false); onChange(m); }).catch((x) => { setBusy(false); setEr('تعذّر حفظ المرفق: ' + (x && x.message || x)); });
  };
  return html`<div className="upload">
    ${value ? html`<${AttThumb} meta=${value} />` : html`<${Icon} n="camera" s=${22} />`}
    <div className="stack" style=${{ gap: 4, minWidth: 0 }}>
      <span className="small strong">${busy ? 'جارٍ حفظ الملف…' : value ? value.name : label}</span>
      ${value && value.size ? html`<span className="xs muted num">${value.size < 1024 ? value.size + ' بايت' : (value.size / 1024).toFixed(0) + ' ك.ب'} — ${/pdf/.test(value.type || '') ? 'PDF' : /^image\//.test(value.type || '') ? 'صورة' : 'ملف'}</span>` : null}
      <input id=${id} aria-label=${label} type="file" accept="image/*,application/pdf" capture=${capture ? 'environment' : undefined} onChange=${pick} />
      ${er ? html`<span className="ferr" role="alert">${er}</span>` : null}
      ${value ? html`<button type="button" className="link small" onClick=${() => onChange(null)}>إزالة المرفق</button>` : null}
    </div>
  </div>`;
}
// معاينة مرفق: الصور تُعرض، وPDF وغيره رابط فتح/تنزيل. المحتوى يُقرأ من التخزين المحلي عند الحاجة
function useAttUrl(meta) {
  const [u, setU] = useState(meta && meta.data ? meta.data : null);
  const [miss, setMiss] = useState(false);
  useEffect(() => { let on = true; setMiss(false); if (!meta) { setU(null); return; } if (meta.data) { setU(meta.data); return; }
    window.GXAtt.urlOf(meta).then((x) => { if (on) { setU(x); setMiss(!x); } }).catch(() => { if (on) setMiss(true); }); return () => { on = false; }; }, [meta && (meta.att || meta.data)]);
  return [u, miss];
}
function AttThumb({ meta }) {
  const [u] = useAttUrl(meta);
  const img = /^image\//.test(meta.type || '') || /^data:image/.test(meta.data || '');
  return img && u ? html`<img src=${u} alt=${'معاينة ' + meta.name} />` : html`<${Icon} n=${/pdf/.test(meta.type || '') ? 'doc' : 'camera'} s=${22} />`;
}
function AttView({ meta, big }) {
  const [u, miss] = useAttUrl(meta);
  if (!meta) return null;
  const img = /^image\//.test(meta.type || '') || /^data:image/.test(meta.data || '');
  if (miss) return html`<div className="note">المرفق «${meta.name}» مسجل، لكن محتواه غير موجود في هذا المتصفح (استعد نسخة احتياطية أو حزمة تبادل تحتويه).</div>`;
  if (img && u) return html`<img src=${u} alt=${meta.name} style=${{ width: '100%', borderRadius: 8, border: '1px solid var(--line)', marginTop: big ? 8 : 0 }} />`;
  return html`<div className="row small" style=${{ gap: 8 }}><${Icon} n="doc" s=${16} /><span>${meta.name}</span>${u ? html`<a className="link" href=${u} download=${meta.name} target="_blank" rel="noopener">فتح المستند</a>` : html`<span className="muted">جارٍ التحميل…</span>`}</div>`;
}
// كل مرفقات السجل: الرئيسي ثم الإضافية
function AttList({ rec, fld }) {
  const list = [rec[fld || 'receipt']].concat(rec.docs || []).filter(Boolean);
  if (!list.length) return null;
  return html`<div className="stack" style=${{ gap: 8 }}>${list.map((m, i) => html`<${AttView} key=${i} meta=${m} big />`)}</div>`;
}

/* ---------- نافذة منبثقة ---------- */
function Modal({ title, onClose, children, footer, size, sub }) {
  const ref = useRef(null);
  const app = useApp();
  const [err, setErrRaw] = useState(null);
  const [atField, setAtField] = useState(false);
  const [lockReason, setLockReason] = useState('');
  // يستقبل رسالة المحرك واسم الحقل، ومسار إعادة المحاولة كتسوية على فترة موزعة
  const setErr = useCallback((msg, r, retry) => setErrRaw(msg ? { msg, field: r && r.field, locked: !!(r && r.locked), retry } : null), []);
  useEffect(() => { if (app && app.registerModal) return app.registerModal(setErr); }, []);
  useEffect(() => {
    const el = ref.current; const t = err && err.field && el ? el.querySelector('[data-f="' + err.field + '"]') : null;
    setAtField(!!t);
    if (t) { const i = t.querySelector('input,select,textarea'); if (i) { try { i.focus({ preventScroll: true }); } catch (x) {} } t.scrollIntoView && t.scrollIntoView({ block: 'nearest' }); }
  }, [err]);
  useEffect(() => {
    const prev = document.activeElement;
    const el = ref.current;
    const first = el && (el.querySelector('[data-autofocus]') || el.querySelector('input:not([type=hidden]):not([readonly]), select, textarea, button.primary'));
    if (first) setTimeout(() => first.focus(), 30);
    const key = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && el) {
        const f = Array.from(el.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter((x) => !x.disabled && x.offsetParent !== null);
        if (!f.length) return; const a = f[0], b = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); b.focus(); } else if (!e.shiftKey && document.activeElement === b) { e.preventDefault(); a.focus(); }
      }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); if (prev && prev.focus) prev.focus(); };
  }, []);
  return html`<div className="ov" onMouseDown=${(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className=${'modal ' + (size || '')} role="dialog" aria-modal="true" aria-label=${title} ref=${ref}>
      <div className="modal-h"><h3 aria-level="2">${title}${sub ? html`<div className="small muted" style=${{ fontWeight: 400 }}>${sub}</div>` : null}</h3><button className="icon-btn" onClick=${onClose} aria-label="إغلاق النافذة" data-tip="إغلاق"><${Icon} n="x" s=${16} /></button></div>
      <div className="modal-b">
        ${err && err.locked ? html`<div className="callout warn" role="alert" style=${{ display: 'block' }}><div style=${{ marginBottom: 8 }}>${err.msg}</div>
          ${app && app.role === 'manager' && err.retry ? html`<div className="stack" style=${{ gap: 8 }}>
            <label className="small strong" htmlFor="lock-r">اعتماد كتسوية أو تصحيح (المدير العام)</label>
            <input id="lock-r" value=${lockReason} onInput=${(e) => setLockReason(e.target.value)} placeholder="سبب التسوية — مثال: فاتورة تأخر استلامها عن فترة التوزيع" style=${{ padding: '8px 10px', border: '1px solid var(--line-2)', borderRadius: 8 }} />
            <div className="row"><button className="btn sm" style=${{ borderColor: 'var(--warn)' }} onClick=${() => { const r = err.retry({ reason: lockReason }); if (r && r.ok) onClose(); }}>اعتماد كتسوية على فترة موزعة</button><span className="xs muted">تُوسم العملية وتظهر في سجل العمليات وفحص السلامة.</span></div>
          </div>` : html`<div className="small">يتطلب اعتماد المدير العام. اطلب منه إدخال العملية.</div>`}
        </div>` : err && !atField ? html`<${Callout} kind="err">${err.msg}<//>` : null}
        <${FieldErrCtx.Provider} value=${err && !err.locked ? err : null}>${children}<//>
      </div>
      ${footer ? html`<div className="modal-f">${footer}</div>` : null}
    </div>
  </div>`;
}
// typed: عبارة يجب كتابتها حرفياً قبل تفعيل زر التأكيد (للاستعادة وإعادة الضبط)
function Confirm({ title, children, confirmLabel, danger, onConfirm, onClose, typed }) {
  const [t, setT] = useState('');
  const ok = !typed || t.trim() === typed;
  return html`<${Modal} title=${title} onClose=${onClose} footer=${html`<button className=${'btn ' + (danger ? 'danger' : 'primary')} disabled=${!ok} onClick=${() => { if (ok) onConfirm(); }}>${confirmLabel}</button><button className="btn" data-autofocus="1" onClick=${onClose}>تراجع</button>`}>${children}
    ${typed ? html`<div className="field" style=${{ marginTop: 12 }}><label className="flabel" htmlFor="cf-typed">للتأكيد اكتب كلمة «${typed}»</label><input id="cf-typed" value=${t} onInput=${(e) => setT(e.target.value)} autoComplete="off" /></div>` : null}<//>`;
}

/* ---------- تنزيل الملفات (قدرة downloads) ---------- */
let _dl = null, _dlReady = false;
const dlListeners = [];
(function initDownloads() {
  try {
    if (window.claude && window.claude.use) window.claude.use('downloads').then((d) => { _dl = d; _dlReady = true; dlListeners.forEach((f) => f()); }).catch(() => { _dlReady = true; dlListeners.forEach((f) => f()); });
    else _dlReady = true;
  } catch (e) { _dlReady = true; }
})();
function useDownloads() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); dlListeners.push(f); return () => { const i = dlListeners.indexOf(f); if (i > -1) dlListeners.splice(i, 1); }; }, []);
  return _dl;
}
async function saveFile(filename, data, toast) {
  if (!_dl) {
    // بديل خارج بيئة Claude: تنزيل عادي من المتصفح
    try {
      const type = /\.csv$/i.test(filename) ? 'text/csv;charset=utf-8' : /\.json$/i.test(filename) ? 'application/json' : /\.html?$/i.test(filename) ? 'text/html;charset=utf-8' : /\.xlsx$/i.test(filename) ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/octet-stream';
      const url = URL.createObjectURL(new Blob([data], { type }));
      const a = document.createElement('a'); a.href = url; a.download = filename; a.style.display = 'none';
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
      toast('ok', 'سُلّم الملف ' + filename + ' للتنزيل.'); return true;
    } catch (e) { toast('err', 'تنزيل الملفات غير متاح في هذا العرض. استخدم زر النسخ بدلاً منه.'); return false; }
  }
  try { await _dl.save({ filename, data }); toast('ok', 'سُلّم الملف ' + filename + ' للتنزيل.'); return true; }
  catch (e) { const c = e && e.code; if (c === 'declined') toast('warn', 'أُلغي التنزيل.'); else if (c === 'rate_limited') toast('warn', 'يوجد طلب تنزيل مفتوح؛ أكمله ثم أعد المحاولة.'); else toast('err', 'تعذّر التنزيل (' + (c || 'غير معروف') + ').'); return false; }
}
async function copyText(text, toast) {
  try { await navigator.clipboard.writeText(text); toast('ok', 'نُسخ المحتوى إلى الحافظة.'); }
  catch (e) { toast('err', 'تعذّر النسخ تلقائياً في هذا العرض.'); }
}
const csvEsc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const toCSV = (head, rows) => '﻿' + [head].concat(rows).map((r) => r.map(csvEsc).join(',')).join('\r\n');

/* ---------- الرسوم البيانية (SVG بمقياس واحد، الزمن من اليمين إلى اليسار، ألوان من رموز الهوية) ---------- */
function niceMax(v) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
function BarChart({ data, series, h = 230 }) {
  const [hov, setHov] = useState(null);
  const W = 640, pad = { t: 14, r: 48, b: 28, l: 8 };
  const mx = niceMax(Math.max(1, ...data.flatMap((d) => series.map((s) => d[s.key] || 0))));
  const iw = W - pad.l - pad.r, ih = h - pad.t - pad.b;
  const gw = iw / data.length, n = series.length, bw = Math.min(24, (gw - 14) / n);
  const y = (v) => pad.t + ih - (v / mx) * ih;
  const gx0 = (i) => W - pad.r - (i + 1) * gw;
  const ticks = [0, .25, .5, .75, 1].map((k) => k * mx);
  const d = hov == null ? null : data[hov];
  return html`<div style=${{ position: 'relative' }} onMouseLeave=${() => setHov(null)}>
    <svg className="chart" viewBox=${'0 0 ' + W + ' ' + h} role="img" aria-label=${'رسم بالأعمدة: ' + series.map((s) => s.label).join(' و')}>
      ${ticks.map((t, i) => html`<g key=${i}><line className="grid" x1=${pad.l} x2=${W - pad.r} y1=${y(t)} y2=${y(t)} strokeDasharray=${i ? '3 3' : ''} /><text x=${W - pad.r + 8} y=${y(t) + 4} textAnchor="start">${kfmt(t)}</text></g>`)}
      ${data.map((row, i) => {
        const gx = gx0(i) + (gw - bw * n - 4 * (n - 1)) / 2;
        return html`<g key=${i} onMouseEnter=${() => setHov(i)} onClick=${() => setHov(hov === i ? null : i)} onFocus=${() => setHov(i)} onBlur=${() => setHov(null)} tabIndex="0" role="button" aria-label=${row.label + ': ' + series.map((s) => s.label + ' ' + money(row[s.key] || 0)).join('، ')}>
          <rect className=${'hit' + (hov === i ? ' on' : '')} x=${gx0(i) + 3} y=${pad.t} width=${gw - 6} height=${ih} rx="6" />
          ${series.map((s, j) => { const v = row[s.key] || 0; return html`<rect key=${j} x=${gx + (n - 1 - j) * (bw + 4)} y=${y(v)} width=${bw} height=${Math.max(0, pad.t + ih - y(v))} rx="3" style=${{ fill: s.color, opacity: hov == null || hov === i ? 1 : .45, transition: 'opacity 150ms' }} />`; })}
          <text x=${gx0(i) + gw / 2} y=${h - 8} textAnchor="middle" className=${hov === i ? 'ink' : ''}>${row.label}</text></g>`;
      })}
    </svg>
    ${d ? html`<div className="chart-tip" style=${{ top: 8, left: Math.min(70, Math.max(2, (gx0(hov) + gw / 2) / W * 100 - 14)) + '%' }}><b>${d.full || d.label}</b>${series.map((s) => html`<div key=${s.key} className="kv"><span><i className="tile" style=${{ color: s.color, width: 6, height: 6, marginInlineEnd: 6 }}></i>${s.label}</span><span className="num">${money(d[s.key] || 0)}</span></div>`)}${d.note ? html`<div className="kv"><span>${d.note[0]}</span><span className="num">${d.note[1]}</span></div>` : null}</div>` : null}
  </div>`;
}
function LineChart({ data, h = 210, color = 'var(--cyan)', key = 'v' }) {
  const [hov, setHov] = useState(null);
  const W = 640, pad = { t: 24, r: 52, b: 28, l: 16 };
  const vals = data.map((d) => d[key]);
  const mx = niceMax(Math.max(1, ...vals));
  const iw = W - pad.l - pad.r, ih = h - pad.t - pad.b;
  const x = (i) => W - pad.r - (data.length === 1 ? iw / 2 : (i / (data.length - 1)) * iw);
  const y = (v) => pad.t + ih - (v / mx) * ih;
  const pts = data.map((d, i) => x(i) + ',' + y(d[key])).join(' ');
  const area = 'M' + x(0) + ',' + (pad.t + ih) + ' L' + pts.split(' ').join(' L') + ' L' + x(data.length - 1) + ',' + (pad.t + ih) + ' Z';
  const last = data.length - 1;
  const sel = hov == null ? last : hov;
  return html`<div style=${{ position: 'relative' }} onMouseLeave=${() => setHov(null)}>
    <svg className="chart" viewBox=${'0 0 ' + W + ' ' + h} role="img" aria-label="منحنى الرصيد النقدي">
      ${[0, .5, 1].map((k, i) => html`<g key=${i}><line className="grid" x1=${pad.l} x2=${W - pad.r} y1=${y(k * mx)} y2=${y(k * mx)} strokeDasharray=${i ? '3 3' : ''} /><text x=${W - pad.r + 8} y=${y(k * mx) + 4} textAnchor="start">${kfmt(k * mx)}</text></g>`)}
      <path d=${area} style=${{ fill: color, opacity: .1 }} />
      <polyline points=${pts} fill="none" style=${{ stroke: color }} strokeWidth="2.4" strokeLinejoin="round" />
      <line x1=${x(sel)} x2=${x(sel)} y1=${pad.t} y2=${pad.t + ih} className="grid" strokeDasharray="2 3" />
      ${data.map((d, i) => html`<g key=${i} onMouseEnter=${() => setHov(i)} onFocus=${() => setHov(i)} tabIndex="0" role="button" aria-label=${d.label + ': ' + money(d[key])}>
        <rect className="hit" x=${x(i) - iw / Math.max(1, data.length - 1) / 2} y=${pad.t} width=${iw / Math.max(1, data.length - 1)} height=${ih} />
        <circle cx=${x(i)} cy=${y(d[key])} r=${i === sel ? 5 : 3} style=${{ fill: i === sel ? color : 'var(--surface)', stroke: color }} strokeWidth="2" />
        <text x=${x(i)} y=${h - 8} textAnchor=${i === last ? 'start' : i === 0 ? 'end' : 'middle'} className=${i === sel ? 'ink' : ''}>${d.label}</text></g>`)}
      ${data.length ? html`<text x=${x(sel)} y=${y(data[sel][key]) - 11} textAnchor="middle" className="ink">${kfmt(data[sel][key])}</text>` : null}
    </svg>
  </div>`;
}
function HBars({ items, color }) {
  const mx = Math.max(1, ...items.map((i) => i.v));
  if (!items.length) return html`<${Empty} title="لا توجد مصروفات معتمدة في الفترة" />`;
  return html`<div className="hbar">${items.map((it) => html`<${Fragment} key=${it.k}><span className="small" style=${{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title=${it.k}>${it.k}</span><div className="trk"><i style=${{ width: (it.v / mx * 100) + '%', background: color || 'var(--primary)' }}></i></div><span className="num small strong">${money0(it.v)}</span><//>`)}</div>`;
}
/* حلقة نسبة: القيمة داخل الدائرة */
function Ring({ value, size = 108, stroke = 10, color = 'var(--primary)', text, sub }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const v = value == null || !isFinite(value) ? 0 : Math.max(0, Math.min(1, value));
  return html`<div className="ring" style=${{ width: size, height: size }}>
    <svg width=${size} height=${size} viewBox=${'0 0 ' + size + ' ' + size} aria-hidden="true">
      <circle cx=${size / 2} cy=${size / 2} r=${r} fill="none" style=${{ stroke: 'var(--ring-track)' }} strokeWidth=${stroke} />
      ${v > 0 ? html`<circle cx=${size / 2} cy=${size / 2} r=${r} fill="none" style=${{ stroke: color }} strokeWidth=${stroke} strokeLinecap="round" strokeDasharray=${(c * v) + ' ' + c} transform=${'rotate(-90 ' + size / 2 + ' ' + size / 2 + ')'} />` : null}
      <text x="50%" y=${sub ? '47%' : '52%'} textAnchor="middle" dominantBaseline="middle" className="pv" style=${{ fill: 'var(--fg)', fontSize: size * 0.2 }}>${text}</text>
      ${sub ? html`<text x="50%" y="66%" textAnchor="middle" dominantBaseline="middle" style=${{ fill: 'var(--fg-2)', fontSize: 12, fontFamily: 'var(--f-body)' }}>${sub}</text>` : null}
    </svg>
  </div>`;
}
/* دونات تفاعلية: المقاطع والقائمة مترابطتان، والمركز يعرض المحدد */
const CAT_COLORS = ['var(--cat-1)', 'var(--cat-2)', 'var(--cat-3)', 'var(--cat-4)', 'var(--cat-5)', 'var(--cat-6)', 'var(--cat-7)'];
function Donut({ items, size = 180, stroke = 26, centerLabel = 'الإجمالي' }) {
  const [sel, setSel] = useState(null);
  const total = items.reduce((a, i) => a + i.v, 0);
  if (!items.length || total <= 0) return html`<${Empty} title="لا توجد بيانات في الفترة" />`;
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, gap = items.length > 1 ? 2 : 0;
  let acc = 0;
  const segs = items.map((it, i) => { const len = (it.v / total) * c; const seg = { it, i, off: acc, len: Math.max(0.5, len - gap), color: CAT_COLORS[i % CAT_COLORS.length] }; acc += len; return seg; });
  const cur = sel == null ? null : segs[sel];
  return html`<div className="donut-wrap">
    <svg width=${size} height=${size} viewBox=${'0 0 ' + size + ' ' + size} role="img" aria-label="توزيع المصروفات حسب الفئة">
      <g transform=${'rotate(-90 ' + size / 2 + ' ' + size / 2 + ')'}>
        ${segs.map((sg) => html`<circle key=${sg.i} className="donut-seg" cx=${size / 2} cy=${size / 2} r=${r} fill="none" style=${{ stroke: sg.color, opacity: sel == null || sel === sg.i ? 1 : .3 }} strokeWidth=${sel === sg.i ? stroke + 4 : stroke} strokeDasharray=${sg.len + ' ' + (c - sg.len)} strokeDashoffset=${-sg.off} onMouseEnter=${() => setSel(sg.i)} onMouseLeave=${() => setSel(null)} onClick=${() => setSel(sel === sg.i ? null : sg.i)}><title>${sg.it.k}</title></circle>`)}
      </g>
      <text x="50%" y="40%" textAnchor="middle" dominantBaseline="middle" style=${{ fill: 'var(--fg-2)', fontSize: 12, fontFamily: 'var(--f-body)' }}>${cur ? (cur.it.k.length > 16 ? cur.it.k.slice(0, 15) + '…' : cur.it.k) : centerLabel}</text>
      <text x="50%" y="53%" textAnchor="middle" dominantBaseline="middle" className="pv" style=${{ fill: 'var(--fg)', fontSize: 20, fontFamily: 'var(--f-num)', fontWeight: 600 }}>${cur ? pct(cur.it.v / total) : kfmt(total)}</text>
      <text x="50%" y="65%" textAnchor="middle" dominantBaseline="middle" style=${{ fill: 'var(--fg-2)', fontSize: 12, fontFamily: 'var(--f-num)' }}>${cur ? money0(cur.it.v) + ' ر.س' : 'ر.س'}</text>
    </svg>
    <div className="legend-list">${segs.map((sg) => html`<button key=${sg.i} className=${sel === sg.i ? 'on' : ''} onMouseEnter=${() => setSel(sg.i)} onMouseLeave=${() => setSel(null)} onFocus=${() => setSel(sg.i)} onBlur=${() => setSel(null)} onClick=${() => setSel(sel === sg.i ? null : sg.i)}>
      <span className="sw" style=${{ background: sg.color }}></span><span style=${{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>${sg.it.k}</span><span className="num">${money0(sg.it.v)}</span><span className="pc num">${pct(sg.it.v / total)}</span></button>`)}</div>
  </div>`;
}
function wrapWords(t, max) { const out = []; let cur = ''; t.split(' ').forEach((w) => { if (cur && (cur + ' ' + w).length > max) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w; }); if (cur) out.push(cur); return out.slice(0, 3); }
function Waterfall({ stages, selected, onSelect }) {
  const W = 780, h = 310, pad = { t: 22, r: 56, b: 70, l: 8 };
  let run = 0; const bars = [];
  stages.forEach((s) => {
    if (s.kind === 'total') { bars.push({ s, a: 0, b: s.value }); run = s.value; }
    else { const a = run, b = run + s.value; bars.push({ s, a, b }); run = b; }
  });
  const hi = Math.max(0, ...bars.map((b) => Math.max(b.a, b.b)));
  const lo = Math.min(0, ...bars.map((b) => Math.min(b.a, b.b)));
  let mx = hi > 0 ? niceMax(hi) : 0, mn = lo < 0 ? -niceMax(-lo) : 0;
  if (mx === mn) mx = 1;
  const iw = W - pad.l - pad.r, ih = h - pad.t - pad.b;
  const y = (v) => pad.t + ih - ((v - mn) / (mx - mn)) * ih;
  const bw = iw / bars.length;
  const bx = (i) => W - pad.r - (i + 1) * bw;
  const ticks = mn < 0 && mx > 0 ? [mn, 0, mx] : [mn, (mn + mx) / 2, mx];
  return html`<svg className="chart" viewBox=${'0 0 ' + W + ' ' + h} role="img" aria-label="الشلال المالي">
    ${ticks.map((t, i) => html`<g key=${i}><line x1=${pad.l} x2=${W - pad.r} y1=${y(t)} y2=${y(t)} style=${{ stroke: t === 0 ? 'var(--chart-axis)' : 'var(--chart-grid)' }} strokeDasharray=${t === 0 ? '' : '3 3'} /><text x=${W - pad.r + 8} y=${y(t) + 4} textAnchor="start">${kfmt(t)}</text></g>`)}
    ${bars.map((b, i) => {
      const top = y(Math.max(b.a, b.b)), bot = y(Math.min(b.a, b.b));
      const fill = b.s.kind === 'total' ? (b.s.key === 'chosen' ? 'var(--cyan)' : b.s.value < 0 ? 'var(--err)' : 'var(--chart-a)') : b.s.value < 0 ? 'var(--err)' : 'var(--ok)';
      const cx = bx(i) + bw / 2;
      const lines = wrapWords(b.s.label, 12);
      return html`<g key=${i} className=${'wf-stage' + (selected === b.s.key ? ' on' : '')} onClick=${() => onSelect(b.s.key)} tabIndex="0" role="button" aria-pressed=${selected === b.s.key} aria-label=${b.s.label + ' ' + money(b.s.value)} onKeyDown=${(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(b.s.key); } }}>
        <rect className=${'hit' + (selected === b.s.key ? ' on' : '')} x=${bx(i) + 2} y=${pad.t - 8} width=${bw - 4} height=${ih + pad.b + 4} rx="6" />
        <rect className="b" x=${cx - bw * 0.3} y=${top} width=${bw * 0.6} height=${Math.max(1.5, bot - top)} rx="3" style=${{ fill, opacity: b.s.kind === 'total' ? 1 : 0.85 }} />
        <text x=${cx} y=${top - 6} textAnchor="middle" className="ink">${kfmt(b.s.value)}</text>
        ${lines.map((l, k) => html`<text key=${k} x=${cx} y=${h - pad.b + 18 + k * 14} textAnchor="middle" className=${selected === b.s.key ? 'ink' : ''}>${l}</text>`)}
      </g>`;
    })}
  </svg>`;
}

/* ---------- المستندات القابلة للطباعة (ورقة بيضاء دائماً بألوان الشعار) ---------- */
const LOGO_SVG = '<svg width="34" height="34" viewBox="0 0 40 40"><g transform="rotate(45 20 20)"><rect x="7.5" y="7.5" width="11.6" height="11.6" rx="2.6" fill="#0B5CAD"/><rect x="20.9" y="7.5" width="11.6" height="11.6" rx="2.6" fill="#1CAAE8"/><rect x="7.5" y="20.9" width="11.6" height="11.6" rx="2.6" fill="#1CAAE8"/><rect x="20.9" y="20.9" width="11.6" height="11.6" rx="2.6" fill="#0B5CAD"/></g></svg>';
function DocView({ d, org }) {
  return html`<div className="doc" id="doc-print">
    <div className="doc-h">
      <div>
        <div className="row" style=${{ gap: 8, direction: 'ltr', justifyContent: 'flex-end' }}><span dangerouslySetInnerHTML=${{ __html: LOGO_SVG }} style=${{ display: 'flex' }}></span><span style=${{ fontFamily: 'var(--f-brand)', fontWeight: 800, fontSize: 24, color: '#0B5CAD' }}>GRIDX</span></div>
        <div style=${{ fontSize: 13, marginTop: 4 }}>${org}</div><div style=${{ fontSize: 12, color: '#6B7280' }}>مقاولات وتشغيل وصيانة شبكات توزيع الطاقة الكهربائية</div>
      </div>
      <div style=${{ textAlign: 'left', fontSize: 12 }}><div>رقم المستند: <b className="num">${d.no}</b></div><div>التاريخ: <b>${fdate(d.date)}</b></div>${d.status ? html`<div>الحالة: <b>${d.status}</b></div>` : null}</div>
    </div>
    <div className="doc-title">${d.title}</div>
    <table><tbody>
      ${(d.rows || []).map(([k, v], i) => html`<tr key=${i}><th>${k}</th><td>${v}</td></tr>`)}
    </tbody></table>
    ${d.lines && d.lines.length ? html`<table><thead><tr>${d.lineHead.map((x, i) => html`<th key=${i} style=${{ width: 'auto' }}>${x}</th>`)}</tr></thead><tbody>${d.lines.map((l, i) => html`<tr key=${i}>${l.map((c, j) => html`<td key=${j} className=${typeof c === 'number' || /^\d{2}\/\d{2}\/\d{4}$/.test(String(c)) || /^[A-Z]{2,4}-\d+$/.test(String(c)) ? 'num' : ''}>${typeof c === 'number' ? money(c) : c}</td>`)}</tr>`)}</tbody></table>` : null}
    ${d.total != null ? html`<table><tbody><tr><th>${d.totalLabel || 'المبلغ الإجمالي'}</th><td><span className="amt num">${money(d.total)}</span> ريال سعودي</td></tr></tbody></table>` : null}
    ${d.notes ? html`<p style=${{ marginTop: 12 }}><b>ملاحظات:</b> ${d.notes}</p>` : null}
    <div className="doc-sign"><div>المُعِد</div><div>المحاسب</div><div>الاعتماد — المدير العام</div></div>
    <div className="doc-foot">صادر من نموذج أولي تجريبي لنظام GRID X — البيانات افتراضية، والمستند غير معتمد رسمياً ولا يُعد فاتورة ضريبية. ${new Date().toLocaleString('en-GB')}</div>
  </div>`;
}
function docHTML(d, org) {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  function flat(v) { if (v == null || typeof v === 'boolean') return ''; if (typeof v === 'string' || typeof v === 'number') return String(v); if (Array.isArray(v)) return v.map(flat).join(''); if (v.props) return flat(v.props.children); return ''; }
  const tr = (d.rows || []).map(([k, v]) => '<tr><th>' + esc(k) + '</th><td>' + esc(flat(v)) + '</td></tr>').join('');
  const lines = d.lines && d.lines.length ? '<table><thead><tr>' + d.lineHead.map((x) => '<th style="width:auto">' + esc(x) + '</th>').join('') + '</tr></thead><tbody>' + d.lines.map((l) => '<tr>' + l.map((c) => '<td' + (typeof c === 'number' || /^\d{2}\/\d{2}\/\d{4}$/.test(String(c)) || /^[A-Z]{2,4}-\d+$/.test(String(c)) ? ' class="n"' : '') + '>' + esc(typeof c === 'number' ? money(c) : flat(c)) + '</td>').join('') + '</tr>').join('') + '</tbody></table>' : '';
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>' + esc(d.title + ' ' + d.no) + '</title><style>body{font-family:Tahoma,Arial,sans-serif;margin:24px;color:#111}h1{font-size:20px;text-align:center;color:#0B5CAD;font-weight:600}table{width:100%;border-collapse:collapse;margin-top:12px}td,th{border:1px solid #ccc;padding:7px 10px;text-align:right}th{background:#F3F6FA;width:34%}.n{white-space:nowrap}.h{display:flex;justify-content:space-between;border-bottom:2px solid #0B5CAD;padding-bottom:10px}.logo{display:flex;align-items:center;gap:8px;direction:ltr;justify-content:flex-end}.logo b{font:800 24px Arial,sans-serif;color:#0B5CAD}.sign{display:flex;justify-content:space-between;margin-top:40px}.sign div{width:30%;border-top:1px solid #999;text-align:center;padding-top:6px;font-size:12px}.f{margin-top:24px;font-size:12px;color:#666;border-top:1px dashed #ccc;padding-top:8px}@media print{body{margin:0;font-size:10px}td,th{padding:4px 5px}tr{break-inside:avoid}@page{size:A4;margin:10mm}}</style></head><body>'
    + '<div class="h"><div><div class="logo">' + LOGO_SVG + '<b>GRIDX</b></div><div>' + esc(org) + '</div></div><div>رقم المستند: <b>' + esc(d.no) + '</b><br>التاريخ: ' + esc(d.date) + (d.status ? '<br>الحالة: ' + esc(d.status) : '') + '</div></div>'
    + '<h1>' + esc(d.title) + '</h1><table>' + tr + '</table>' + lines
    + (d.total != null ? '<table><tr><th>' + esc(d.totalLabel || 'المبلغ الإجمالي') + '</th><td><b>' + money(d.total) + '</b> ريال سعودي</td></tr></table>' : '')
    + (d.notes ? '<p><b>ملاحظات:</b> ' + esc(d.notes) + '</p>' : '')
    + '<div class="sign"><div>المُعِد</div><div>المحاسب</div><div>الاعتماد — المدير العام</div></div><div class="f">صادر من نموذج أولي تجريبي لنظام GRID X — البيانات افتراضية، والمستند غير معتمد رسمياً ولا يُعد فاتورة ضريبية.</div></body></html>';
}
// طباعة المستند المعروض فقط (أنماط @media print تخفي بقية الواجهة)
function printDoc(toast) {
  try { document.body.classList.add('print-doc'); window.print(); }
  catch (e) { toast('warn', 'الطباعة المباشرة غير متاحة هنا؛ استخدم «تنزيل نسخة للطباعة».'); }
  finally { setTimeout(() => document.body.classList.remove('print-doc'), 500); }
}
function DocModal({ d, onClose }) {
  const { state, toast } = useApp();
  const dl = useDownloads();
  return html`<${Modal} title=${'معاينة: ' + d.title} size="wide" onClose=${onClose} footer=${html`
    <button className="btn primary" onClick=${() => printDoc(toast)}><${Icon} n="doc" s=${16} /> طباعة</button>
    <button className="btn" onClick=${() => saveFile((d.no || 'doc') + '.html', docHTML(d, state.settings.orgName), toast)}><${Icon} n="download" s=${16} /> تنزيل نسخة للطباعة</button>
    <button className="btn" onClick=${onClose}>إغلاق</button>
    <span className="small muted" style=${{ alignSelf: 'center' }}>إن لم تظهر نافذة الطباعة داخل إطار المعاينة، نزّل النسخة وافتحها في المتصفح ثم اطبعها.</span>`}>
    <div className="doc-wrap"><${DocView} d=${d} org=${state.settings.orgName} /></div>
  <//>`;
}