/* ============================================================
   GRID X — لوحة التحكم، المشاريع، المستخلصات، المصروفات، النقدية
   ============================================================ */
function periodRange(s, key) {
  const t = today();
  if (key === 'month') return [t.slice(0, 8) + '01', t];
  if (key === '90') return [G.addDays(t, -89), t];
  return [s.settings.fiscalYearStart, t > s.settings.fiscalYearEnd ? s.settings.fiscalYearEnd : t];
}
const PERIODS = [['month', 'الشهر الحالي'], ['90', 'آخر 90 يوماً'], ['fy', 'السنة المالية حتى اليوم']];

/* ======================= لوحة التحكم ======================= */
/* قائمة عمل اليوم: عدّادات مشتقة من دوال المحرك نفسها (التنبيهات والالتزامات والمستخلصات) دون أي معادلة جديدة */
function WorkQueue() {
  const { state: s, go, role, openModal } = useApp();
  const items = useMemo(() => {
    const pend = s.expenses.filter((e) => e.status === 'pending');
    const bills = G.obligations(s).filter((o) => o.src === 'bill' && o.days != null && o.days <= 7);
    const exOver = s.extracts.map((x) => ({ x, c: G.extractCalc(s, x) })).filter((o) => o.c.overdue);
    const exSub = s.extracts.filter((x) => x.status === 'submitted');
    const div = G.partnerObligations(s).filter((o) => o.type === 'dividend' && o.remaining > 0);
    const docs = G.alerts(s).filter((a) => a.type === 'docs');
    const contribDraft = s.contributions.filter((k) => k.status === 'draft');
    const list = [
      { k: 'pend', n: pend.length, amt: G.sum(pend, (e) => G.expenseCalc(s, e).total), label: 'طلبات ميدانية بانتظار الاعتماد', verb: 'مراجعة الطلبات', go: ['expenses', 'tab:pending'], tone: 'warn' },
      { k: 'bills', n: bills.length, amt: G.sum(bills, (o) => o.amount), label: 'فواتير متأخرة أو مستحقة خلال 7 أيام', verb: 'سداد الفواتير', go: ['liabilities'], tone: 'err' },
      { k: 'exOver', n: exOver.length, amt: G.sum(exOver, (o) => o.c.dueNow), label: 'مستخلصات متأخرة التحصيل', verb: 'متابعة التحصيل', go: ['extracts'], tone: 'err' },
      { k: 'exSub', n: exSub.length, amt: G.sum(exSub, (x) => G.extractCalc(s, x).total), label: 'مستخلصات مرفوعة بانتظار اعتماد العميل', verb: 'متابعة الاعتماد', go: ['extracts'], tone: 'info' },
      { k: 'div', n: div.length, amt: G.sum(div, (o) => o.remaining), label: 'حصص أرباح معتمدة غير مصروفة', verb: 'صرف الأرباح', go: ['distributions'], tone: 'warn' },
      { k: 'docs', n: docs.length, amt: null, label: 'مصروفات بلا مستند', verb: 'استكمال المستندات', go: ['expenses'], tone: 'warn' }
    ];
    // مهمة تسوية فرق البنك الموثق عند بدء التشغيل (تُغلق بالتسوية أو بتوثيق سبب الاستمرار)
    const glt = glOpenTask(s);
    if (glt) list.push({ k: 'glbank', n: 1, amt: Math.abs(glt.diff), label: GL_TASK_TITLE, verb: 'تسوية الفرق', go: ['data', 'tab:data'], open: 'glbank', tone: 'warn' });
    if (role === 'manager') list.push({ k: 'ctr', n: contribDraft.length, amt: G.sum(contribDraft, (k) => k.amount), label: 'مساهمات شركاء بانتظار اعتمادك', verb: 'اعتماد المساهمات', go: ['partners'], tone: 'warn' });
    return list.filter((it) => it.n > 0);
  }, [s, role]);
  const col = { err: 'var(--err)', warn: 'var(--warn)', info: 'var(--primary)' };
  return html`<section className="panel" aria-label="قائمة عمل اليوم">
    <div className="panel-h"><h2>يحتاج إجراءً منك</h2><span className="sub">اضغط أي بند للانتقال إليه مباشرة</span></div>
    ${!items.length ? html`<div className="panel-b"><${Empty} icon="check" title="لا يوجد ما يحتاج إجراءً منك الآن" /></div>` : null}
    <div className="queue" style=${{ '--qn': items.length }}>${items.map((it) => html`<button key=${it.k} className=${'q-item' + (it.n ? '' : ' zero')} onClick=${() => (it.open ? openModal(it.open, {}) : go(it.go[0], it.go[1]))}>
      <span className="qn"><i className="tile" style=${{ color: it.n ? col[it.tone] : 'var(--fg-3)' }}></i>${it.n}</span>
      <span className="ql">${it.label}</span>
      ${it.amt != null ? html`<span className="qa num">${it.n ? money(it.amt) + ' ر.س' : '—'}</span>` : null}
      <span className="qv">${it.n ? it.verb : 'لا يوجد'}</span>
    </button>`)}</div>
  </section>`;
}

/* ======================= بطاقات صاحب العمل الدائرية (v21) =======================
   كل بطاقة: مؤشر دائري بنسبة لها معنى محاسبي، والرقم (يفتح مصدره)، وتفاصيله في شريط بتدرّج لون البطاقة.
   كل الأرقام من المحرك نفسه؛ لا معادلة مالية جديدة. النسب للعرض فقط ولا تدخل في أي حساب. */
const RK_SHADES = [100, 74, 54, 38, 26];
const rkRatio = (a, b) => (b > 0 && isFinite(a) ? a / b : null);
// القابل للمطالبة من مستخلص معتمد: المستحق بعد الاستقطاعات، ويُستبعد الضمان المحتجز حتى تاريخ الإفراج
const claimable = (c) => (c.retentionReleased ? c.totalDue : c.collectibleNow);
function ownerCards(s, d, ex, nowC, held, per) {
  const T = today(), T30 = G.addDays(T, 30);
  const appr = s.extracts.map((x) => G.extractCalc(s, x)).filter((c) => c.isApproved);
  // تدقيق 27/10 (E7، E8): الإيراد والمرفوع يُقارنان قبل الضريبة؛ ونسبة التحصيل مقامها المستحق بعد الاستقطاعات (المستقطع لا يُحصَّل أبداً)
  const apprTot = G.sum(appr, (c) => c.approvedTotal), coll = G.sum(appr, (c) => c.collected);
  // التحقق النهائي 27/10 (E8 كما في مقترح التدقيق): المقام «القابل للمطالبة» = المستحق بعد الاستقطاعات ناقصاً الضمان المحتجز ما لم يحن الإفراج عنه
  const claimTot = G.sum(appr, claimable);
  const apprTx = G.sum(appr, (c) => c.approvedTaxable);
  const subTx = G.sum(s.extracts.filter((x) => x.status === 'submitted'), (x) => G.extractCalc(s, x).taxable);
  // تدقيق 27/10 (E6): المتاح للتوزيع يُقارن بربح الفترة نفسها (المفتوحة منذ آخر توزيع)، لا بربح الفترة المختارة في اللوحة
  const dn = G.distributableNow(s, T); const distOp = dn && dn.pv ? dn.pv.opProfit : null;
  void apprTot;
  const after = ex.afterNear.total;
  const PG = { expenses: 'فواتير موردين', liabilities: 'التزامات ورواتب', partners: 'مستحقات الشركاء', distributions: 'أرباح معتمدة', accounts: 'حسابات' };
  const grp = (rows, keyFn) => { const m = new Map(); rows.forEach((r) => { const k = keyFn(r); const o = m.get(k[0]) || { label: k[0], amount: 0, page: k[1] }; o.amount = G.r2(o.amount + Math.abs(r.amount)); m.set(k[0], o); }); return [...m.values()].sort((a, b) => b.amount - a.amount); };
  const obl = grp(ex.afterNear.rows.filter((r) => r.amount < 0), (r) => [PG[r.page] || 'أخرى', r.page]);
  const oblTot = G.sum(obl, (o) => o.amount);
  const pay = ex.payables.rows;
  const late = pay.filter((r) => r.date && r.date < T), soon = pay.filter((r) => r.date && r.date >= T && r.date <= T30), later = pay.filter((r) => !r.date || r.date > T30);
  const cats = Object.entries(d.pnl.byCat).map(([k, v]) => ({ label: k, amount: v, page: 'expenses' })).sort((a, b) => b.amount - a.amount);
  const catParts = cats.length > 4 ? cats.slice(0, 3).concat([{ label: 'فئات أخرى (' + (cats.length - 3) + ')', amount: G.sum(cats.slice(3), (c) => c.amount), page: 'expenses' }]) : cats;
  const rev = d.pnl.revenue + (d.pnl.otherIncome || 0), op = d.pnl.opProfit;
  const dist = ex.dist.total;
  return [
    { key: 'cash', label: 'النقد المتاح الآن', value: d.cash, src: 'cash', hue: 'var(--primary)', sub: 'الموجود فعلياً في البنك والصندوق والعهد الآن.',
      ratio: rkRatio(Math.max(0, after), d.cash), cap: 'يبقى بعد الالتزامات القريبة', bad: after < 0,
      parts: d.accts.map((a) => ({ label: a.name, amount: a.balance, page: 'accounts' })), partsOf: 'توزيع النقد على الحسابات' },
    { key: 'after', label: 'النقد المتوقع بعد الالتزامات القريبة', value: after, src: 'afterNear', hue: 'var(--primary)', sub: 'ما يبقى من النقد الحالي بعد سداد ما يستحق قريباً. لا يشمل تحصيلات لم تصل بعد.',
      ratio: rkRatio(oblTot, d.cash), cap: 'تستهلكه الالتزامات القريبة', bad: oblTot > d.cash,
      parts: obl, partsOf: 'الالتزامات القريبة المخصومة' },
    { key: 'recv', label: 'المستحق لنا', value: d.approvedUncollected, src: 'receivable', hue: 'var(--cyan-ink)', sub: 'مستخلصات معتمدة لم تُحصّل بعد، وليست نقداً متاحاً.',
      ratio: rkRatio(coll, claimTot), cap: 'المحصّل من القابل للمطالبة (الضمان المحتجز منفصل)',
      parts: [{ label: 'يمكن المطالبة به الآن', amount: nowC, page: 'extracts' }, { label: 'ضمان محتجز حتى الإفراج', amount: held, page: 'extracts' }], partsOf: 'ما المستحق لنا' },
    { key: 'pay', label: 'علينا للموردين والشركاء', value: ex.payables.total, src: 'payables', hue: 'var(--warn)', sub: 'فواتير ومبالغ لم تُسدد بعد للموردين والشركاء والجهات.',
      ratio: rkRatio(G.sum(late.concat(soon), (r) => r.amount), ex.payables.total), cap: 'مستحق خلال 30 يوماً',
      parts: [{ label: 'متأخر عن موعده (' + late.length + ')', amount: G.sum(late, (r) => r.amount), page: 'liabilities', alarm: late.length > 0 }, { label: 'خلال 30 يوماً (' + soon.length + ')', amount: G.sum(soon, (r) => r.amount), page: 'liabilities' }, { label: 'بعد 30 يوماً أو بلا موعد (' + later.length + ')', amount: G.sum(later, (r) => r.amount), page: 'liabilities' }], partsOf: 'متى يستحق' },
    { key: 'opex', label: 'مصروفات الفترة', value: d.pnl.opex, src: Object.assign({ k: 'opex' }, per), hue: 'var(--warn)', sub: 'المصروفات التشغيلية المعتمدة خلال الفترة، مدفوعة أو مستحقة الدفع. لا تشمل شراء الأصول ولا سداد القروض ولا الضريبة القابلة للاسترداد.',
      ratio: rkRatio(d.pnl.opex, rev), cap: 'من الإيرادات المعتمدة', bad: rev > 0 && d.pnl.opex > rev,
      parts: catParts, partsOf: 'أكبر الفئات' },
    { key: 'rev', label: 'إيرادات الفترة المعتمدة', value: d.pnl.revenue, src: Object.assign({ k: 'revenue' }, per), hue: 'var(--cyan-ink)', sub: 'قيمة الأعمال التي اعتمدها العميل خلال الفترة، وقد لا تكون حُصّلت بعد.',
      ratio: rkRatio(apprTx, apprTx + subTx), cap: 'نسبة المعتمد من المرفوع (قبل الضريبة)',
      parts: [{ label: 'قيمة الأعمال المعتمدة', amount: d.pnl.grossRevenue, page: 'extracts' }].concat(d.pnl.deductions ? [{ label: 'ناقص: خصومات واستقطاعات', amount: d.pnl.deductions, page: 'extracts' }] : []).concat(subTx ? [{ label: 'مرفوع بانتظار اعتماد العميل — قبل الضريبة (ليس إيراداً)', amount: subTx, page: 'extracts', aside: true }] : []), partsOf: 'مكونات الإيراد' },
    { key: 'op', label: 'الربح التقديري للفترة', value: op, src: Object.assign({ k: 'opProfit' }, per), hue: op < 0 ? 'var(--err)' : 'var(--ok)', sub: 'الإيرادات المعتمدة ناقص المصروفات. ربح على الورق، وليس نقداً في الحساب.',
      ratio: rev ? Math.abs(op) / rev : null, neg: op < 0, cap: op < 0 ? 'خسارة من الإيرادات' : 'هامش الربح التشغيلي', bad: op < 0,
      parts: op >= 0 ? [{ label: 'المصروفات التشغيلية', amount: d.pnl.opex, page: 'expenses' }, { label: 'الربح التشغيلي', amount: op, page: 'reports' }] : [{ label: 'الإيرادات', amount: rev, page: 'reports' }, { label: 'العجز (الخسارة)', amount: -op, page: 'reports', alarm: true }], partsOf: op >= 0 ? 'أين ذهبت الإيرادات' : 'الإيرادات مقابل العجز' },
    { key: 'dist', label: 'الأرباح المتاحة للتوزيع', value: dist, raw: dist == null ? 'غير متاح' : null, src: 'distributable', hue: 'var(--cyan-ink)',
      sub: dist == null ? 'السبب: ' + ex.dist.unavailable : 'أرباح محتملة للفترة المفتوحة منذ آخر توزيع (' + dn.from + ' — ' + dn.to + ')، وليست بالضرورة نقداً جاهزاً للصرف.',
      ratio: dist == null || distOp == null ? null : rkRatio(dist, distOp), cap: dist == null ? 'غير متاح' : 'من ربح الفترة المفتوحة منذ آخر توزيع',
      parts: dist == null || distOp == null ? [] : [{ label: 'المتاح للتوزيع', amount: dist, page: 'distributions' }, { label: 'غير قابل للتوزيع: خسائر مرحلة ومخصصات وقيد السيولة', amount: Math.max(0, G.r2(distOp - dist)), page: 'distributions' }], partsOf: 'من ربح الفترة ' + dn.from + ' — ' + dn.to }
  ];
}
/* مؤشر دائري حي: يتحرك من القيمة السابقة إلى الجديدة عند التحميل وتغيّر البيانات (ويثبت فوراً مع تقليل الحركة) */
function LiveRing({ value, color, cap, neg, size = 112, stroke = 10 }) {
  const target = value == null || !isFinite(value) ? null : Math.max(0, value);
  const [shown, setShown] = useState(0);
  const fromRef = useRef(0);
  useEffect(() => {
    if (target == null) { setShown(0); fromRef.current = 0; return; }
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { setShown(target); fromRef.current = target; return; }
    const a = fromRef.current, t0 = performance.now(), dur = 700; let raf;
    const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); const v = a + (target - a) * e; setShown(v); fromRef.current = v; if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, arc = Math.min(1, shown);
  const txt = target == null ? '—' : (neg ? '−' : '') + (Math.round(shown * 1000) / 10).toFixed(shown >= 0.995 || shown === 0 ? 0 : 1).replace(/\.0$/, '') + '%';
  return html`<div className="rk-ring" style=${{ width: size, height: size }} role="img" aria-label=${(target == null ? 'غير متاح' : (neg ? 'سالب ' : '') + pct(target)) + ' — ' + cap}>
    <svg width=${size} height=${size} viewBox=${'0 0 ' + size + ' ' + size} aria-hidden="true">
      <circle cx=${size / 2} cy=${size / 2} r=${r} fill="none" style=${{ stroke: 'var(--ring-track)' }} strokeWidth=${stroke} />
      ${arc > 0.001 ? html`<circle cx=${size / 2} cy=${size / 2} r=${r} fill="none" style=${{ stroke: color }} strokeWidth=${stroke} strokeLinecap=${arc >= 0.999 ? 'butt' : 'round'} strokeDasharray=${(c * arc) + ' ' + c} transform=${'rotate(-90 ' + size / 2 + ' ' + size / 2 + ')'} />` : null}
      ${shown > 1.001 ? html`<circle cx=${size / 2} cy=${size / 2} r=${r - stroke} fill="none" style=${{ stroke: 'var(--err)' }} strokeWidth="2" strokeDasharray=${(2 * Math.PI * (r - stroke) * Math.min(1, shown - 1)) + ' 999'} transform=${'rotate(-90 ' + size / 2 + ' ' + size / 2 + ')'} />` : null}
    </svg>
    <span className="rk-pv num">${txt}</span>
  </div>`;
}
function RingKpi({ c }) {
  const { openModal, go } = useApp();
  const [on, setOn] = useState(null);
  const tot = G.sum(c.parts.filter((p) => !p.aside), (p) => Math.max(0, p.amount));
  const shade = (i) => 'color-mix(in srgb, ' + c.hue + ' ' + RK_SHADES[Math.min(i, RK_SHADES.length - 1)] + '%, var(--surface))';
  const ringColor = c.bad ? 'var(--err)' : c.hue;
  const val = html`<span className="num">${c.raw != null ? c.raw : money(c.value)}</span>${c.raw == null ? SAR : null}`;
  const main = c.parts.filter((p) => !p.aside);
  const act = on != null ? main[on] : null;
  return html`<article className=${'kpi rk' + (c.bad ? ' rk-bad' : '')} aria-label=${c.label}>
    <div className="rk-top">
      <div className="rk-head">
        <div className="kpi-l">${c.label}</div>
        <div className="rk-cap">${c.ratio == null ? (c.raw ? 'النسبة غير متاحة' : '—') : 'النسبة: ' + c.cap}</div>
      </div>
      <${LiveRing} value=${c.ratio} color=${ringColor} cap=${c.cap} neg=${c.neg} size=${92} stroke=${9} />
    </div>
    <button className="kpi-v kpi-link rk-val" onClick=${() => openModal('source', typeof c.src === 'string' ? { k: c.src } : c.src)} aria-label=${'عرض مصدر الرقم: ' + c.label} title="عرض مصدر الرقم والعمليات التي كوّنته">${val}</button>
    <div className="kpi-s">${c.sub}</div>
    ${main.length && tot > 0 ? html`<div className="rk-detail">
      <div className="rk-dh"><span>${c.partsOf}</span><span className="rk-live num" aria-live="polite">${act ? act.label.replace(/ \(\d+\)$/, '') + ' ' + pct(Math.max(0, act.amount) / tot) : ''}</span></div>
      <div className="rk-bar" aria-hidden="true">${main.map((p, i) => p.amount > 0 ? html`<span key=${i} className=${on === i ? 'on' : on != null ? 'dim' : ''} style=${{ flexGrow: p.amount, background: p.alarm ? 'var(--err)' : shade(i) }} onMouseEnter=${() => setOn(i)} onMouseLeave=${() => setOn(null)}></span>` : null)}</div>
      <ul className="rk-rows">${c.parts.map((p, i) => html`<li key=${i}>
        <button type="button" className=${'rk-row' + (on === i && !p.aside ? ' on' : '') + (p.aside ? ' aside' : '')} onMouseEnter=${() => !p.aside && setOn(i)} onMouseLeave=${() => setOn(null)} onFocus=${() => !p.aside && setOn(i)} onBlur=${() => setOn(null)} onClick=${() => go(p.page)} title=${'فتح: ' + p.label}>
          <i className="rk-sw" style=${{ background: p.aside ? 'transparent' : p.alarm ? 'var(--err)' : shade(i), borderColor: p.aside ? 'var(--line-2)' : 'transparent' }}></i>
          <span className="rk-rl">${p.label}</span>
          <span className="rk-ra"><${M} v=${p.amount} /></span>
          <span className="rk-rp num">${p.aside ? '' : pct(Math.max(0, p.amount) / tot)}</span>
        </button></li>`)}</ul>
    </div>` : html`<div className="rk-detail rk-empty small muted">${c.raw ? 'تظهر التفاصيل عند توفر أرباح قابلة للتوزيع.' : 'لا توجد تفاصيل في هذه الفترة.'}</div>`}
  </article>`;
}
/* مؤشر «مباشر»: البطاقات تُحسب من البيانات لحظياً، ويظهر وقت آخر عملية مسجلة */
function LiveStamp({ s }) {
  const last = (s.log || [])[0];
  const t = last ? new Date(last.ts) : null;
  const p2 = (n) => String(n).padStart(2, '0');
  return html`<div className="rk-stamp" role="status"><span className="rk-dot" aria-hidden="true"></span><span>مباشر — تتحدث البطاقات فور تسجيل أي عملية${t && !isNaN(t) ? html` · آخر تحديث للبيانات <span className="num">${t.getFullYear() + '-' + p2(t.getMonth() + 1) + '-' + p2(t.getDate()) + ' ' + p2(t.getHours()) + ':' + p2(t.getMinutes())}</span>` : null}</span></div>`;
}

/* وضع صاحب العمل: مؤشرات مبسطة بلغة واضحة، وكل رقم قابل للنقر لعرض مصدره */

// مركز الخدمات (مستلهم من منصة الإرشاد التدريبي): كل صفحات المنصة مجمّعة بأوصافها، والأعداد على الطوابير التي تنتظر إجراءً فقط
const MA = ['manager', 'accountant'], MAP = ['manager', 'accountant', 'partner'];
const HUB = [
  ['ops', 'التشغيل', 'المشاريع والأعطال والفريق والمركبة', 'projects', '', [
    ['projects', 'المشاريع والمهام', 'أوامر العمل وحالة التنفيذ', 'projects', MA],
    ['faults', 'الأعطال والطوارئ', 'البلاغات الميدانية ومتابعة الإصلاح', 'zap', MA],
    ['technicians', 'الفنيون والموارد البشرية', 'الفريق والرواتب والدوام', 'technicians', MA],
    ['vehicles', 'المركبة والصيانة', 'الوقود والصيانة والوثائق', 'vehicles', MA]]],
  ['money', 'المال اليومي', 'المستخلصات والمصروفات والحسابات', 'wallet', 'c2', [
    ['extracts', 'المستخلصات والتحصيلات', 'ما فُوتر وما حُصّل وما بقي', 'extracts', MA, 'ext'],
    ['expenses', 'المصروفات والفواتير', 'الفواتير والسداد واعتماد طلبات الفنيين', 'expenses', MA, 'exp'],
    ['accounts', 'الحسابات النقدية والبنكية', 'البنك والصندوق والعهد وحركاتها', 'accounts', MA]]],
  ['partnersG', 'الشركاء والالتزامات', 'رأس المال والقروض والأرباح', 'partners', 'c3', [
    ['partners', 'الشركاء والمساهمات', 'ملف كل شريك وكشف حسابه', 'partners', MAP],
    ['loans', 'القروض والسلف', 'قروض الشركاء والسلف وسدادها', 'transfer', MAP],
    ['liabilities', 'الالتزامات والمستحقات', 'ما على المؤسسة ومواعيد استحقاقه', 'liabilities', MAP],
    ['distributions', 'الأرباح والتوزيعات', 'الربح القابل للتوزيع وتوزيعه', 'distributions', MAP]]],
  ['reportsG', 'التقارير', 'القوائم المالية والمراجعة', 'reports', '', [
    ['reports', 'التقارير الأساسية', 'الأرباح والتدفقات والميزانية', 'reports', MAP],
    ['review', 'مراجعة وفحص', 'مطابقة الأرصدة وفحص القيود', 'shield', MA],
    ['tools', 'أدوات متقدمة', 'ميزان المراجعة وسجل العمليات', 'list', MA]]],
  ['settingsG', 'الإعدادات والبيانات', 'إعدادات المؤسسة والنسخ الاحتياطي', 'settings', 'c2', [
    ['settings', 'الإعدادات', 'المؤسسة والسنة المالية والضريبة', 'settings', ['manager']],
    ['data', 'استيراد ونسخ احتياطي', 'ملفات Excel والنسخ الاحتياطية', 'download', MA],
    ['alerts', 'كل التنبيهات', 'الاستحقاقات والمخاطر التي تحتاج متابعة', 'alerts', MA, 'alr']]]
];
const nServ = (n) => n === 1 ? 'خدمة واحدة' : n === 2 ? 'خدمتان' : n <= 10 ? n + ' خدمات' : n + ' خدمة';
function ServicesHub() {
  const { state: s, go, role } = useApp();
  const counts = useMemo(() => ({
    exp: [s.expenses.filter((e) => e.status === 'pending').length, 'بانتظار الاعتماد'],
    ext: [s.extracts.filter((x) => x.status === 'submitted').length, 'بانتظار الاعتماد'],
    alr: [uiAlerts(s).filter((a) => a.sev === 'danger' || a.sev === 'warning').length, 'تنبيه']
  }), [s]);
  const groups = HUB.map((g) => [g, g[5].filter((it) => it[4].includes(role))]).filter(([, items]) => items.length);
  if (!groups.length) return null;
  return html`<section className="hub-wrap" aria-labelledby="hub-title">
    <h2 id="hub-title">الخدمات</h2>
    <p className="hub-sub">كل أقسام المنصة في مكان واحد؛ الرقم البرتقالي عدد ما ينتظر إجراءً منك.</p>
    <div className="hub">${groups.map(([[gk, gl, gd, gic, gc], items]) => html`<section key=${gk} className=${'hub-g ' + gc} aria-label=${gl}>
      <div className="hub-h"><span className="hub-ic"><${Icon} n=${gic} s=${22} /></span><div><h3>${gl}</h3><p>${gd}</p></div><span className="hub-n">${nServ(items.length)}</span></div>
      <div className="hub-list">${items.map(([k, l, d, ic, , ck]) => { const c = ck && counts[ck]; return html`<button key=${k} type="button" className="hub-i" onClick=${() => go(k)}>
        <span className="hub-iic"><${Icon} n=${ic} s=${19} /></span>
        <span className="hub-t"><b>${l}</b><span>${d}</span></span>
        ${c && c[0] ? html`<span className="hub-b" aria-label=${c[0] + ' ' + c[1]}>${c[0]}</span>` : null}
        <span className="hub-chev" aria-hidden="true"><${Icon} n="chevL" s=${16} /></span>
      </button>`; })}</div>
    </section>`)}</div>
  </section>`;
}
/* ======================= v25: بطاقات ورسمان للوحة التحكم =======================
   كل رقم هنا يأتي من البطاقات نفسها (ownerCards) أو من G.monthlySeries وG.dashboard؛ لا حساب جديد في الواجهة. */
const ST_STYLE = { cash: ['wallet', ''], recv: ['extracts', 'c-cyan'], pay: ['liabilities', 'c-warn'], op: ['reports', 'c-ok'], after: ['accounts', ''], rev: ['extracts', 'c-cyan'], opex: ['expenses', 'c-warn'], dist: ['distributions', 'c-cyan'] };
function StatCard({ c, compact }) {
  const { openModal } = useApp();
  const [ic, tone] = ST_STYLE[c.key] || ['info', ''];
  const t = c.key === 'op' && c.value < 0 ? 'c-err' : tone;
  return html`<article className=${'st ' + t + (compact ? ' compact' : '') + (c.bad && !compact ? ' st-bad' : '')} aria-label=${c.label}>
    <div className="st-h">${compact ? null : html`<span className="st-ic" aria-hidden="true"><${Icon} n=${ic} s=${20} /></span>`}<span className="st-l">${c.label}</span></div>
    <button className=${'st-v' + (c.raw != null ? ' raw' : '')} onClick=${() => openModal('source', typeof c.src === 'string' ? { k: c.src } : c.src)} aria-label=${'عرض مصدر الرقم: ' + c.label} title="عرض مصدر الرقم والعمليات التي كوّنته"><span className="num">${c.raw != null ? c.raw : money(c.value)}</span>${c.raw == null ? SAR : null}</button>
    ${compact ? null : html`<p className="st-s">${c.sub}</p>`}
  </article>`;
}
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const monthL = (key) => MONTHS_AR[+key.slice(5, 7) - 1] || key;
// تقريب المحور إلى رقم مقروء (1، 2، 2.5، 5 × قوة العشرة)
function niceMax(v) { if (!(v > 0)) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p; return 10 * p; }
const shortN = (v) => (v >= 1000 ? (Math.round(v / 100) / 10).toLocaleString('ar-SA-u-nu-latn') + ' ألف' : Math.round(v).toLocaleString('ar-SA-u-nu-latn'));
function MonthChart({ series }) {
  const { go } = useApp();
  const [on, setOn] = useState(null);
  if (!series.some((m) => m.revenue > 0 || m.opex > 0)) return html`<p className="small muted" style=${{ margin: 0 }}>لا توجد إيرادات معتمدة أو مصروفات في آخر ستة أشهر. يظهر الرسم بعد اعتماد أول مستخلص أو تسجيل أول مصروف.</p>`;
  const W = 640, H = 240, PL = 8, PR = 64, PT = 10, PB = 30;
  const max = niceMax(Math.max(1, ...series.map((m) => Math.max(m.revenue, m.opex))));
  const iw = W - PL - PR, ih = H - PT - PB, n = series.length, cw = iw / n, bw = Math.min(26, (cw - 18) / 2);
  const y = (v) => PT + ih - (v / max) * ih;
  // RTL: الشهر الأقدم يميناً
  const x0 = (i) => PL + (n - 1 - i) * cw;
  const ticks = [0, .25, .5, .75, 1].map((f) => f * max);
  const bar = (x, v, cls, color) => { const h = Math.max(0, (v / max) * ih); if (h <= 0) return null; const r = Math.min(4, h); const yy = PT + ih - h;
    return html`<path className=${'bar ' + cls} fill=${color} d=${`M${x},${PT + ih} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + bw - r} Q${x + bw},${yy} ${x + bw},${yy + r} V${PT + ih} Z`} />`; };
  const m = on != null ? series[on] : null;
  return html`<div className="ch-wrap">
    <ul className="ch-legend"><li><i style=${{ background: 'var(--ch-rev)' }}></i>الإيرادات المعتمدة</li><li><i style=${{ background: 'var(--ch-exp)' }}></i>المصروفات التشغيلية</li></ul>
    <svg className="ch-svg" viewBox=${`0 0 ${W} ${H}`} role="img" aria-label="الإيرادات المعتمدة والمصروفات التشغيلية لآخر ستة أشهر" onMouseLeave=${() => setOn(null)}>
      ${ticks.map((t, i) => html`<g key=${'t' + i}><line className="grid" x1=${PL} x2=${W - PR} y1=${y(t)} y2=${y(t)} /><text className="axis" x=${W - 2} y=${y(t) + 4} textAnchor="start" direction="rtl">${shortN(t)}</text></g>`)}
      ${series.map((mm, i) => { const x = x0(i); const gap = 2; const bx = x + (cw - (2 * bw + gap)) / 2;
        return html`<g key=${mm.key} className=${'col' + (on === i ? ' on' : on != null ? ' dim' : '')} onMouseEnter=${() => setOn(i)} onClick=${() => go('reports')}>
          <rect className="hit" x=${x + 2} y=${PT} width=${cw - 4} height=${ih} rx="6" />
          ${bar(bx + bw + gap, mm.revenue, 'rev', 'var(--ch-rev)')}${bar(bx, mm.opex, 'exp', 'var(--ch-exp)')}
          <text className="axis" x=${x + cw / 2} y=${H - 8} textAnchor="middle">${monthL(mm.key)}</text>
        </g>`; })}
    </svg>
    ${m ? html`<div className="ch-tip" style=${{ right: ((n - 1 - on) * cw + PL + cw / 2) / W * 100 + '%', transform: 'translateX(50%)' }} role="status">
      <b>${monthL(m.key)} ${m.key.slice(0, 4)}</b>
      <div><span><i style=${{ background: 'var(--ch-rev)' }}></i>الإيرادات</span><span className="num">${money(m.revenue)}</span></div>
      <div><span><i style=${{ background: 'var(--ch-exp)' }}></i>المصروفات</span><span className="num">${money(m.opex)}</span></div>
      <div><span>المحصّل نقداً</span><span className="num">${money(m.collected)}</span></div>
    </div>` : null}
    <div className="sr-table"><table><caption>الإيرادات والمصروفات شهرياً</caption><thead><tr><th>الشهر</th><th>الإيرادات المعتمدة</th><th>المصروفات التشغيلية</th><th>المحصّل</th></tr></thead>
      <tbody>${series.map((mm) => html`<tr key=${mm.key}><td>${monthL(mm.key)} ${mm.key.slice(0, 4)}</td><td>${money(mm.revenue)}</td><td>${money(mm.opex)}</td><td>${money(mm.collected)}</td></tr>`)}</tbody></table></div>
  </div>`;
}
function CatBars({ byCat }) {
  const { go } = useApp();
  const all = Object.entries(byCat || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (!all.length) return html`<p className="small muted" style=${{ margin: 0 }}>لا توجد مصروفات في هذه الفترة.</p>`;
  const rows = all.length > 6 ? all.slice(0, 5).concat([['فئات أخرى (' + (all.length - 5) + ')', G.sum(all.slice(5), (x) => x[1])]]) : all;
  const tot = G.sum(all, (x) => x[1]), mx = rows[0][1];
  return html`<ul className="cat-list">${rows.map(([k, v]) => html`<li key=${k}><button type="button" className="cat-row" onClick=${() => go('expenses')} title="فتح المصروفات">
    <span className="cat-n">${k}</span><span className="cat-a"><span className="num">${money(v)}</span><small className="num">${pct(v / tot)}</small></span>
    <span className="cat-bar" aria-hidden="true"><span style=${{ width: Math.max(2, (v / mx) * 100) + '%' }}></span></span>
  </button></li>`)}</ul>`;
}
function OwnerView({ d, from, to }) {
  const { state: s, go, can, role } = useApp();
  const series = useMemo(() => G.monthlySeries(s, 6), [s]);
  const ex = useMemo(() => ({ afterNear: G.explain(s, 'afterNear', from, to), payables: G.explain(s, 'payables', from, to), dist: G.explain(s, 'distributable', from, to) }), [s, from, to]);
  const calcs = s.extracts.map((x) => G.extractCalc(s, x)).filter((c) => c.isApproved);
  const nowC = G.sum(calcs, (c) => c.dueNow), held = G.sum(calcs, (c) => c.retentionHeld);
  // التنبيهات العاجلة فقط (خطر/متأخر) وبحد أقصى 5
  const urgentAll = uiAlerts(s).filter((a) => a.sev === 'danger');
  const urgent = urgentAll.slice(0, 5);
  const staff = role === 'manager' || role === 'accountant';
  const per = { from, to };
  // الأزرار السريعة تنقل إلى القسم المختص وتفتح النموذج داخله
  const cards = useMemo(() => ownerCards(s, d, ex, nowC, held, per), [s, d, ex, nowC, held, from, to]);
  const QA = [['extracts', 'new:extract', 'plus', 'إضافة مستخلص'], ['extracts', 'new:collection', 'wallet', 'تسجيل تحصيل'], ['expenses', 'new:expense', 'expenses', 'إضافة مصروف'], ['expenses', 'new:fuel', 'fuel', 'تسجيل وقود']];
  return html`<${Fragment}>
    ${can('edit') ? html`<section className="panel quick-actions" aria-label="إجراءات سريعة">
      <div className="qa-row">${QA.map(([pg, cmd, ic, l]) => html`<button key=${cmd} className="qa-btn" onClick=${() => go(pg, cmd)}><span className="qa-ic"><${Icon} n=${ic} s=${18} /></span><span>${l}</span></button>`)}</div>
    </section>` : null}
    <${LiveStamp} s=${s} />
    <div className="st-grid">${['cash', 'recv', 'pay', 'op'].map((k) => cards.find((c) => c.key === k)).map((c) => html`<${StatCard} key=${c.key} c=${c} />`)}</div>
    <div className="st-grid sm">${['after', 'rev', 'opex', 'dist'].map((k) => cards.find((c) => c.key === k)).map((c) => html`<${StatCard} key=${c.key} c=${c} compact=${true} />`)}</div>
    <div className="ch-grid">
      <${Panel} title="الإيرادات والمصروفات" sub="آخر ستة أشهر — على أساس الاستحقاق">
        <${MonthChart} series=${series} />
      <//>
      <${Panel} title="المصروفات حسب الفئة" sub=${'الفترة المختارة: ' + from + ' — ' + to}>
        <${CatBars} byCat=${d.pnl.byCat} />
      <//>
    </div>
    ${staff ? html`<${WorkQueue} />` : null}
    <${Panel} title="تنبيهات عاجلة" sub=${urgentAll.length ? (urgentAll.length > 5 ? 'أهم 5 من ' + urgentAll.length : urgentAll.length + ' تنبيه') : 'لا توجد تنبيهات عاجلة'} tight actions=${staff ? html`<button className="btn ghost sm" onClick=${() => go('alerts')}>كل التنبيهات</button>` : null}>
      ${urgent.length ? html`<div className="alist">${urgent.map((a) => html`<div key=${a.id} className="aitem"><span className=${'sev ' + a.sev}></span><div style=${{ flex: 1, minWidth: 0 }}><div className="t">${a.title}</div><div className="d">${a.detail}</div></div>${staff ? html`<button className="btn ghost sm" onClick=${() => go(a.page)}>فتح</button>` : null}</div>`)}</div>` : html`<${Empty} icon="check" title="لا توجد تنبيهات عاجلة الآن" />`}
    <//>
  <//>`;
}

// دليل البدء في النسخة الفارغة (2026-10-28): يظهر حتى تُسجَّل أول عملية
function StartGuide() {
  const { go, can } = useApp();
  return html`<div className="panel"><div className="panel-h"><h2>دليل البدء</h2><span className="sub">المنصة فارغة وجاهزة لبياناتك</span></div><div className="panel-b stack">
    <${Callout} kind="info"><div><b>أين تُحفظ بياناتك؟</b> في متصفحك على هذا الجهاز فقط، ولا تُرسل إلى أي خادم ولا يراها غيرك ممن يفتح الرابط؛ كل مستخدم له بياناته في متصفحه. لنقلها إلى جهاز أو متصفح آخر: «الإعدادات ← البيانات ← تصدير نسخة احتياطية»، ثم «استعادة من نسخة» هناك. مسح بيانات المتصفح أو التصفح الخاص يُفقدها، فاحتفظ بنسخة احتياطية خارج الجهاز بعد كل جلسة إدخال.</div><//>
    <ol className="small" style=${{ margin: 0, paddingInlineStart: 20, lineHeight: 2 }}>
      <li>الإعدادات: اسم المؤسسة، والسنة المالية، وحالة التسجيل في ضريبة القيمة المضافة وتاريخ سريانها.</li>
      <li>الحسابات النقدية والبنكية: أضف حساب البنك والصندوق والعهدة برصيدها الافتتاحي الفعلي.</li>
      <li>الشركاء والمساهمات: أضف الشركاء ومساهماتهم (رأس مال، قرض، سلفة…).</li>
      <li>المشاريع والفنيون، ثم المستخلصات والمصروفات والتحصيلات اليومية.</li>
    </ol>
    <div className="row">${can('settings') ? html`<button className="btn primary sm" onClick=${() => go('settings')}>فتح الإعدادات</button><button className="btn sm" onClick=${() => go('accounts')}>الحسابات النقدية</button>` : null}<button className="btn sm" onClick=${() => go('data')}>النسخ الاحتياطي والاستيراد</button></div>
  </div></div>`;
}
function Dashboard({ forceMode }) {
  const { state: s, go, openModal, role } = useApp();
  const [pk, setPk] = useState('fy');
  const [ring, setRing] = useState('collect');
  const [modeRaw, setModeRaw] = useState(() => { try { return localStorage.getItem('gridx.dashMode') || 'full'; } catch (e) { return 'full'; } });
  const mode = forceMode || modeRaw;
  const setMode = (m) => { setModeRaw(m); try { localStorage.setItem('gridx.dashMode', m); } catch (e) {} };
  const [from, to] = periodRange(s, pk);
  const d = useMemo(() => G.dashboard(s, from, to), [s, from, to]);
  const series = useMemo(() => G.monthlySeries(s, 6), [s]);
  const al = useMemo(() => uiAlerts(s).filter((a) => a.sev === 'danger' || a.sev === 'warning'), [s]);
  const resv = (k) => d.resBal.find((r) => r.key === k);

  /* بيانات المؤشرات الدائرية — كلها مشتقة من المحرك */
  const rings = useMemo(() => {
    const ex = s.extracts.map((x) => G.extractCalc(s, x)).filter((c) => !['cancelled', 'rejected'].includes(c.display));
    const appr = ex.filter((c) => c.isApproved);
    const apprTot = G.sum(appr, (c) => c.approvedTotal), coll = G.sum(appr, (c) => c.collected), claimTot = G.sum(appr, claimable);
    const subTot = d.submitted;
    const po = G.partnerObligations(s);
    const poP = G.sum(po, (o) => o.principal), poPaid = G.sum(po, (o) => o.paid);
    const tgt = G.sum(d.resBal, (r) => r.target), rbal = d.resTotal;
    const rev = d.pnl.revenue, op = d.pnl.opProfit;
    const cov = d.due30Total > 0 ? d.available / d.due30Total : null;
    return [
      { k: 'collect', label: 'نسبة التحصيل', sub: 'من المستخلصات المعتمدة', v: claimTot ? coll / claimTot : null, color: 'var(--cyan)', page: 'extracts', pageL: 'المستخلصات والتحصيلات',
        rows: [['القابل للمطالبة (بعد الاستقطاعات، دون الضمان المحتجز)', claimTot], ['المحصّل', coll], ['المتبقي القابل للمطالبة', G.r2(Math.max(0, claimTot - coll))], ['ضمان محتجز حتى الإفراج (خارج النسبة)', G.sum(appr, (c) => c.retentionHeld)]],
        formula: 'المحصّل ÷ القابل للمطالبة (المستحق بعد الاستقطاعات ناقصاً الضمان المحتجز قبل الإفراج)', why: 'تقيس سرعة تحويل الأعمال المعتمدة إلى نقد. الضمان المحتجز لا يُطالب به قبل الإفراج، فيُعرض منفصلاً ولا يدخل في النسبة حتى يحين موعده.' },
      { k: 'approve', label: 'نسبة الاعتماد', sub: 'المعتمد من المرفوع', v: apprTot + subTot ? apprTot / (apprTot + subTot) : null, color: 'var(--primary)', page: 'extracts', pageL: 'المستخلصات والتحصيلات',
        rows: [['معتمد (شاملاً الضريبة)', apprTot], ['مرفوع قيد الاعتماد', subTot]], formula: 'المعتمد ÷ (المعتمد + المرفوع قيد الاعتماد)', why: 'المستخلص المرفوع لا يُعد إيراداً حتى يعتمده العميل؛ انخفاض النسبة يعني أعمالاً منفذة لم تتحول إلى إيراد بعد.' },
      { k: 'margin', label: 'هامش الربح التشغيلي', sub: 'للفترة المختارة', v: rev ? Math.abs(op / rev) : null, neg: op < 0, color: op < 0 ? 'var(--err)' : 'var(--ok)', page: 'reports', pageL: 'التقارير المالية',
        rows: [['الإيرادات المعتمدة', rev], ['المصروفات التشغيلية', -d.pnl.opex], ['الربح التشغيلي', op]], formula: 'الربح التشغيلي ÷ الإيرادات المعتمدة', why: 'أساس الاستحقاق، ولا يمثل النقد المتاح. لا يشمل المصروفات الرأسمالية ولا الإهلاك.' },
      { k: 'cover', label: 'تغطية الالتزامات', sub: 'النقد المتاح مقابل 30 يوماً', v: cov == null ? 1 : Math.min(1, cov), text: cov == null ? 'لا التزامات' : cov >= 1 ? '×' + (cov >= 10 ? Math.round(cov) : cov.toFixed(1)) : pct(cov), color: cov != null && cov < 1 ? 'var(--err)' : 'var(--primary)', page: 'liabilities', pageL: 'الالتزامات والمستحقات',
        rows: [['النقد المتاح', d.available], ['التزامات مستحقة خلال 30 يوماً', d.due30Total]], formula: 'النقد المتاح ÷ الالتزامات المستحقة خلال 30 يوماً', why: 'قيمة أكبر من ×1 تعني أن النقد الحالي يغطي التزامات الشهر القادم دون انتظار تحصيلات جديدة.' },
      { k: 'partners', label: 'تسوية مستحقات الشركاء', sub: 'المسدد من الإجمالي', v: poP ? poPaid / poP : null, color: 'var(--cyan)', page: 'partners', pageL: 'الشركاء والمساهمات',
        rows: [['إجمالي المستحقات (قروض وسلف ومصروفات وأرباح)', poP], ['المسدد', poPaid], ['المتبقي', G.r2(poP - poPaid)]], formula: 'المسدد ÷ إجمالي المستحقات الناشئة للشركاء', why: 'يجمع أنواعاً مختلفة محاسبياً لغرض المتابعة فقط؛ التفاصيل منفصلة في مركز الشركاء.' },
      { k: 'reserves', label: 'اكتمال المخصصات', sub: 'الرصيد من الأهداف', v: tgt ? rbal / tgt : null, color: 'var(--primary)', page: 'distributions', pageL: 'الأرباح والتوزيعات',
        rows: d.resBal.filter((r) => r.target > 0).map((r) => [r.label + ' (الهدف ' + money0(r.target) + ')', r.balance]), formula: 'أرصدة المخصصات ÷ الأهداف المالية المحددة لها', why: 'المخصصات تخصيصات داخلية من الأرباح، وليست حسابات بنكية مستقلة.' }
    ];
  }, [s, d]);
  const cur = rings.find((r) => r.k === ring) || rings[0];
  const cats = Object.entries(d.pnl.byCat).map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v);
  const catItems = cats.length > 7 ? cats.slice(0, 6).concat([{ k: 'فئات أخرى', v: G.sum(cats.slice(6), (c) => c.v) }]) : cats;
  const full = (k) => fmonth(k) + ' ' + k.slice(0, 4);
  return html`<${Fragment}>
    ${s.meta && s.meta.clean && !s.expenses.length && !s.extracts.length && !s.contributions.length ? html`<${StartGuide} />` : null}
    <div className="row period-row">${forceMode ? null : html`<${Seg} value=${mode} onChange=${setMode} options=${[['owner', 'وضع صاحب العمل'], ['full', 'العرض التفصيلي']]} label="طريقة العرض" />`}<${Seg} value=${pk} onChange=${setPk} options=${PERIODS} label="الفترة" /><span className="small muted">${fdate(from)} — ${fdate(to)}</span><span className="sp"></span>
      <span className="small muted">الأرصدة والالتزامات حتى اليوم؛ الربح والتدفقات للفترة المختارة. اضغط أي رقم لعرض مصدره.</span></div>
    ${mode === 'owner' ? html`<${OwnerView} d=${d} from=${from} to=${to} />` : html`<${Fragment}>


    <section className="panel cash-hero" aria-label="الوضع النقدي">
      <div style=${{ color: 'var(--primary)' }}><${Watermark} />
        <div className="lbl row" style=${{ gap: 6 }}>الرصيد النقدي المتاح <${Tip} t="إجمالي النقد في الحسابات مطروحاً منه المخصصات المغطاة نقداً. لا يشمل المستخلصات غير المحصلة." /></div>
        <button className="big big-link" style=${{ color: 'var(--primary)' }} onClick=${() => openModal('source', { k: 'available' })} aria-label="عرض مصدر الرصيد النقدي المتاح"><span className="num">${money(d.available)}</span>${SAR}</button>
        <div style=${{ marginTop: 10, color: 'var(--fg)' }}>
          <div className="kv"><span>إجمالي النقد في الحسابات والمحافظ</span><${M} v=${d.cash} /></div>
          ${d.accts.map((a) => html`<div key=${a.id} className="kv" style=${{ paddingInlineStart: 12 }}><span>${a.name}</span><${M} v=${a.balance} /></div>`)}
          <div className="kv"><span>ناقص: مخصصات مغطاة نقداً</span><${M} v=${-(s.settings.reservesBackedByCash ? d.resTotal : 0)} /></div>
        </div>
      </div>
      <div>
        <div className="lbl row" style=${{ gap: 6 }}>أيام الأمان النقدي <${Tip} t="النقد المتاح فعلياً ÷ متوسط المصروفات النقدية اليومية (سداد الفواتير فقط)." /></div>
        <div className="big"><span className="num">${d.runway == null ? 'غير متاح' : nf0.format(Math.floor(d.runway))}</span>${d.runway == null ? null : html`<small>يوماً</small>`}</div>
        <div className="formula">${d.burn.ok ? html`<span className="num">${money(d.available)}</span> ÷ <span className="num">${money(d.burn.daily)}</span> يومياً<br />المتوسط: <span className="num">${money(d.burn.total)}</span> ر.س مدفوعات خلال ${d.burn.days} يوماً (${fdate(d.burn.from)} — اليوم)` : 'البيانات غير كافية: يلزم 14 يوماً على الأقل من المدفوعات النقدية.'}</div>
        <div className="kv" style=${{ marginTop: 8 }}><span>بعد خصم التزامات 30 يوماً <${Tip} t="(النقد المتاح − الالتزامات المستحقة خلال 30 يوماً) ÷ متوسط المصروف اليومي." /></span><span className="num strong">${d.runwayNet == null ? 'غير متاح' : nf0.format(Math.floor(d.runwayNet)) + ' يوماً'}</span></div>
      </div>
      <div>
        <div className="lbl row" style=${{ gap: 6 }}>السيولة المتوقعة خلال 30 يوماً <${Tip} t="النقد المتاح + التحصيلات المعتمدة المستحقة خلال 30 يوماً − الالتزامات المستحقة خلال 30 يوماً. كل التزام يُخصم مرة واحدة." /></div>
        <button className="big big-link" style=${{ color: d.expectedLiquidity < 0 ? 'var(--err)' : 'var(--cyan-ink)' }} onClick=${() => openModal('source', { k: 'expected' })} aria-label="عرض مصدر السيولة المتوقعة"><span className="num">${money(d.expectedLiquidity)}</span>${SAR}</button>
        <div style=${{ marginTop: 10 }}>
          <div className="kv"><span>النقد المتاح</span><${M} v=${d.available} /></div>
          <div className="kv"><span>+ تحصيلات معتمدة متوقعة</span><${M} v=${d.expectedIn} /></div>
          <div className="kv"><span>− التزامات مستحقة خلال 30 يوماً</span><${M} v=${-d.due30Total} /></div>
        </div>
      </div>
    </section>

    <section className="panel" aria-label="المؤشرات النسبية">
      <div className="panel-h"><h2>المؤشرات النسبية</h2><span className="sub">اختر مؤشراً لعرض طريقة حسابه ومكوناته</span></div>
      <div className="rings" role="tablist">
        ${rings.map((r) => html`<button key=${r.k} role="tab" aria-selected=${ring === r.k} className=${'ring-card' + (ring === r.k ? ' on' : '')} onClick=${() => setRing(r.k)}>
          <${Ring} value=${r.v} color=${r.color} text=${r.text || (r.v == null ? '—' : (r.neg ? '−' : '') + pct(r.v))} />
          <span className="rl">${r.label}</span><span className="rs">${r.sub}</span>
        </button>`)}
      </div>
      <div className="ring-detail fade-in" key=${cur.k} role="tabpanel">
        <div><div className="small strong" style=${{ marginBottom: 6 }}>المكونات</div>
          ${cur.rows.map(([l, v], i) => html`<div key=${i} className="kv"><span>${l}</span><${M} v=${v} /></div>`)}
        </div>
        <div><div className="small strong" style=${{ marginBottom: 6 }}>طريقة الحساب</div><div className="formula" style=${{ marginTop: 0 }}>${cur.formula}</div><p className="small muted" style=${{ margin: '8px 0 0', lineHeight: 1.7 }}>${cur.why}</p></div>
        <button className="btn" onClick=${() => go(cur.page)}>فتح ${cur.pageL}<${Icon} n="chevL" s=${15} /></button>
      </div>
    </section>

    <div className="kpis">
      <${Kpi} label="مستخلصات معتمدة غير محصلة" value=${d.approvedUncollected} tone="teal" src="receivable" tip="الرصيد المتبقي على المستخلصات المعتمدة شاملاً الضريبة والمحتجزات. ليست نقداً متاحاً." />
      <${Kpi} label="مستخلصات مرفوعة قيد الاعتماد" value=${d.submitted} src="submitted" tip="المستخلصات المرفوعة للعميل ولم تُعتمد بعد. لا تُعد إيراداً." />
      <${Kpi} label="الربح التشغيلي للفترة" value=${d.pnl.opProfit} tone=${d.pnl.opProfit < 0 ? 'err' : 'ok'} src=${{ k: 'opProfit', from, to }} sub=${'إيرادات ' + money0(d.pnl.revenue) + ' − مصروفات ' + money0(d.pnl.opex)} tip="أساس الاستحقاق: المستخلصات المعتمدة − المصروفات التشغيلية المعتمدة." />
      <${Kpi} label="المصروفات المدفوعة خلال الفترة" value=${d.paidExpenses} src=${{ k: 'paidExpenses', from, to }} tip="مدفوعات نقدية لسداد الفواتير خلال الفترة، بما فيها الرأسمالية." />
      <${Kpi} label="صافي التدفق النقدي" value=${d.netFlow} tone=${d.netFlow < 0 ? 'err' : ''} src=${{ k: 'netFlow', from, to }} sub=${'تشغيلي ' + money0(d.flows.operating) + ' | استثماري ' + money0(d.flows.investing) + ' | تمويلي ' + money0(d.flows.financing)} tip="المقبوضات − المدفوعات خلال الفترة، دون التحويلات الداخلية." />
      <${Kpi} label="التزامات مستحقة خلال 30 يوماً" value=${d.due30Total} tone="warn" src="due30" sub=${d.due30.length + ' بند'} />
      <${Kpi} label="التزامات مستحقة للشركاء" value=${d.partnerLiab} src="partnerLiab" sub="قروض وسلف ومصروفات دفعوها" />
      <${Kpi} label="أرباح معتمدة غير مصروفة" value=${d.divUnpaid} tone=${d.divUnpaid > 0 ? 'warn' : ''} src="divUnpaid" />
      <${Kpi} label="رصيد مخصص الطوارئ" value=${resv('emergency').balance} src="reserve:emergency" sub=${'الهدف ' + money0(resv('emergency').target)} />
      <${Kpi} label="رصيد مخصص التوسع" value=${resv('expansion').balance} src="reserve:expansion" sub=${'الهدف ' + money0(resv('expansion').target)} />
    </div>

    <div className="grid g-main">
      <${Panel} title="الإيرادات المعتمدة والمصروفات التشغيلية" sub="آخر ستة أشهر · مرّر فوق أي شهر" actions=${html`<div className="legend"><span><i style=${{ background: 'var(--chart-a)' }}></i>إيرادات</span><span><i style=${{ background: 'var(--chart-muted)' }}></i>مصروفات</span></div>`}>
        <${BarChart} data=${series.map((m) => ({ label: fmonth(m.key), full: full(m.key), a: m.revenue, b: m.opex, note: ['النتيجة', money(m.revenue - m.opex)] }))} series=${[{ key: 'a', label: 'إيرادات', color: 'var(--chart-a)' }, { key: 'b', label: 'مصروفات', color: 'var(--chart-muted)' }]} />
      <//>
      <${Panel} title="المصروفات حسب الفئة" sub="الفترة المختارة · قبل الضريبة">
        <${Donut} items=${catItems} />
      <//>
    </div>
    <div className="grid g2">
      <${Panel} title="تطور الرصيد النقدي" sub="نهاية كل شهر">
        <${LineChart} data=${series.map((m) => ({ label: fmonth(m.key), v: m.cashEnd }))} />
      <//>
      <${Panel} title="المعتمد مقابل المحصّل" sub="شاملاً الضريبة" actions=${html`<div className="legend"><span><i style=${{ background: 'var(--chart-a)' }}></i>معتمد</span><span><i style=${{ background: 'var(--chart-b)' }}></i>محصّل</span></div>`}>
        <${BarChart} h=${210} data=${series.map((m) => ({ label: fmonth(m.key), full: full(m.key), a: m.approved, b: m.collected }))} series=${[{ key: 'a', label: 'معتمد', color: 'var(--chart-a)' }, { key: 'b', label: 'محصّل', color: 'var(--chart-b)' }]} />
      <//>
    </div>
    <div className="grid g2">
      <${Panel} title="الالتزامات القريبة الاستحقاق" sub="خلال 30 يوماً أو متأخرة" tight actions=${html`<button className="btn ghost sm" onClick=${() => go('liabilities')}>عرض كل الالتزامات</button>`}>
        <${Table} rows=${d.due30.slice().sort((a, b) => a.days - b.days)} empty=${html`<${Empty} title="لا التزامات خلال 30 يوماً" />`} cols=${[
          { key: 'label', label: 'البند', render: (r) => html`<div>${r.label}</div><div className="sub">${r.party}</div>` },
          { key: 'amount', label: 'المبلغ', n: true, render: (r) => html`<${M} v=${r.amount} />` },
          { key: 'days', label: 'الاستحقاق', render: (r) => html`<span className="days" style=${{ color: r.days < 0 ? 'var(--err)' : r.days <= 7 ? 'var(--warn)' : 'var(--fg-2)' }}>${daysLabel(r.days)}</span>` }]} />
      <//>
      <${Panel} title="عمليات تتطلب إجراءً" sub=${al.length + ' تنبيه'} tight actions=${html`<button className="btn ghost sm" onClick=${() => go('alerts')}>فتح مركز التنبيهات</button>`}>
        ${al.length ? html`<div className="alist">${al.slice(0, 6).map((a) => html`<div key=${a.id} className="aitem"><span className=${'sev ' + a.sev}></span><div style=${{ flex: 1, minWidth: 0 }}><div className="t">${a.title}</div><div className="d">${a.detail}</div></div>${a.type === 'pending' ? html`<button className="btn sm" onClick=${() => openModal('review', { e: s.expenses.find((e) => a.id.endsWith(e.id)) })}>مراجعة الطلب</button>` : html`<button className="btn ghost sm" onClick=${() => go(a.page)}>فتح</button>`}</div>`)}</div>` : html`<${Empty} title="لا توجد إجراءات معلقة" />`}
      <//>
    </div>
    <div className="note"><b>للتفريق بين المفاهيم:</b> الربح التشغيلي يُحسب عند اعتماد المستخلص (استحقاق)، والنقد يتغير فقط عند التحصيل أو الدفع. مساهمات الشركاء وقروضهم تزيد النقد ولا تُعد إيراداً، وسداد القروض يخفض النقد ولا يُعد مصروفاً.</div>
    <//>`}
  <//>`;
}

/* ======================= المشاريع والمهام ======================= */
const PR_ST = { active: ['teal', 'نشط'], planned: ['blue', 'مخطط'], onhold: ['warn', 'متوقف'], done: ['gray', 'منتهٍ'] };
function Projects({ focus }) {
  return focus === 'tab:faults' ? html`<${FaultsView} />` : html`<${ProjectsMain} />`;
}
function ProjectsMain() {
  const { state: s, openModal, can } = useApp();
  const [tab, setTab] = useState('projects');
  const [detail, setDetail] = useState(null);
  const [pst, setPst] = useState('');
  const [fp, setFp] = useState(''); const [fs, setFs] = useState(''); const [ft, setFt] = useState(''); const [fa, setFa] = useState('');
  const t = today();
  const stats = s.projects.map((p) => Object.assign({ p }, G.projectStats(s, p)));
  const statsF = stats.filter((x) => !pst || x.p.status === pst);
  const tasks = s.tasks.filter((k) => (!fp || k.projectId === fp) && (!fs || (fs === 'late' ? k.status !== 'done' && k.due && k.due < t : fs === 'notdone' ? k.status !== 'done' : k.status === fs)) && (!ft || k.type === ft) && (!fa || k.assignee === fa));
  const open = s.tasks.filter((k) => k.status !== 'done');
  const late = open.filter((k) => k.due && k.due < t);
  const faults = open.filter((k) => k.type === 'fault');
  const clearT = () => { setFp(''); setFs(''); setFt(''); setFa(''); };
  // كل رقم يعرض القائمة المصفّاة المرتبطة به
  const showT = (o) => { setTab('tasks'); clearT(); if (o.fs) setFs(o.fs); if (o.ft) setFt(o.ft); };
  const which = tab === 'projects' ? (pst === 'active' ? 'active' : '') : !fp && !fa && fs === 'notdone' && !ft ? 'open' : fs === 'late' && !ft ? 'late' : ft === 'fault' && fs === 'notdone' ? 'faults' : '';
  return html`<${Fragment}>
    <${PageIntro} text="متابعة المشاريع وأوامر العمل الميدانية: ما المفتوح، وما المتأخر، وأين وصل كل مشروع مالياً.">${can('edit') ? html`
      <button className="btn primary sm" onClick=${() => openModal('project', {})}><${Icon} n="plus" s=${15} />إضافة مشروع</button>
      <button className="btn sm" onClick=${() => openModal('task', {})}><${Icon} n="plus" s=${15} />إضافة مهمة</button>
      <button className="btn sm" onClick=${() => openModal('task', { type: 'fault' })}><${Icon} n="zap" s=${15} />الإبلاغ عن عطل</button>` : null}<//>
    <div className="kpis">
      <${Kpi} label="المشاريع النشطة" raw=${s.projects.filter((p) => p.status === 'active').length} unit=${false} active=${which === 'active'} onGo=${() => { setTab('projects'); setPst('active'); }} />
      <${Kpi} label="المهام المفتوحة" raw=${open.length} unit=${false} active=${which === 'open'} onGo=${() => showT({ fs: 'notdone' })} />
      <${Kpi} label="المهام المتأخرة" raw=${late.length} unit=${false} tone=${late.length ? 'err' : ''} active=${which === 'late'} onGo=${() => showT({ fs: 'late' })} />
      <${Kpi} label="الأعطال والطوارئ المفتوحة" raw=${faults.length} unit=${false} tone=${faults.length ? 'warn' : ''} active=${which === 'faults'} onGo=${() => showT({ fs: 'notdone', ft: 'fault' })} />
    </div>
    <div className="panel">
      <div className="panel-h" style=${{ paddingBlock: 0 }}><${Tabs} value=${tab} onChange=${setTab} tabs=${[['projects', 'المشاريع', s.projects.length], ['tasks', 'أوامر العمل والمهام', s.tasks.length]]} /></div>
      ${tab === 'projects' ? html`
        <${FilterBar} count=${stats.length} active=${!!pst} onClear=${() => setPst('')}><${Sel} value=${pst} onChange=${setPst} placeholder="كل الحالات" options=${Object.entries(PR_ST).map(([k, v]) => [k, v[1]])} /><//>
        <${Table} rows=${statsF} rowKey="code" onRow=${(r) => setDetail(r.p.id)} empty=${html`<${FilteredEmpty} onClear=${() => setPst('')} />`} cols=${[
        { key: 'code', label: 'رقم المشروع', sort: (r) => r.p.code, render: (r) => html`<span className="num strong">${r.p.code}</span>` },
        { key: 'name', label: 'اسم المشروع', sort: (r) => r.p.name, render: (r) => html`<div className="strong">${r.p.name}</div>` },
        { key: 'client', label: 'العميل', sort: (r) => r.p.client, render: (r) => html`<span className="small">${r.p.client}</span>` },
        { key: 'st', label: 'الحالة', sort: (r) => r.p.status, render: (r) => html`<${Badge} c=${PR_ST[r.p.status][0]}>${PR_ST[r.p.status][1]}<//>` },
        { key: 'tasks', label: 'المهام المنجزة', c: true, sort: (r) => r.tasks ? r.done / r.tasks : 0, render: (r) => html`<span><span className="num">${r.done}</span> من <span className="num">${r.tasks}</span></span>${r.late ? html` <${Badge} c="err" plain>${r.late} متأخرة<//>` : null}` },
        { key: 'approvedTotal', label: 'إجمالي المستخلصات المعتمدة', n: true, render: (r) => html`<${M} v=${r.approvedTotal} />` },
        { key: 'collected', label: 'إجمالي التحصيلات', n: true, render: (r) => html`<${M} v=${r.collected} />` },
        { key: 'cost', label: 'إجمالي المصروفات', n: true, render: (r) => html`<${M} v=${r.spend} />` }]} />
        <div className="panel-b"><div className="note">اضغط على المشروع لعرض تفاصيله: البيانات، المهام، المستخلصات، التحصيلات، المصروفات، والربحية التقديرية.</div></div>` : html`
        <${FilterBar} count=${s.tasks.length} active=${!!(fp || fs || ft || fa)} onClear=${clearT}>
          <${Sel} value=${fp} onChange=${setFp} placeholder="كل المشاريع" options=${s.projects.map((p) => [p.id, p.code])} />
          <${Sel} value=${fs} onChange=${setFs} placeholder="كل الحالات" options=${[['notdone', 'غير منجزة'], ['open', 'مفتوحة'], ['progress', 'قيد التنفيذ'], ['done', 'منجزة'], ['late', 'متأخرة']]} />
          <${Sel} value=${ft} onChange=${setFt} placeholder="كل الأنواع" options=${Object.entries(TASK_TYPES)} />
          <${Sel} value=${fa} onChange=${setFa} placeholder="كل الفنيين" options=${s.technicians.map((x) => [x.id, x.name])} />
        <//>
        ${tasks.length || !(fp || fs || ft || fa) ? html`<${TaskTable} tasks=${tasks} />` : html`<${FilteredEmpty} onClear=${clearT} />`}`}
    </div>
    ${detail ? html`<${ProjectDetail} id=${detail} onClose=${() => setDetail(null)} />` : null}
  <//>`;
}
/* الأعطال والطوارئ: عرض مصفّى من أوامر العمل من نوع «عطل / طوارئ» (ليست وحدة مستقلة) */
function FaultsView() {
  const { state: s, openModal, can, act } = useApp();
  const t = today();
  const all = s.tasks.filter((k) => k.type === 'fault');
  const isLate = (k) => k.status !== 'done' && k.due && k.due < t;
  const [view, setView] = useState('open');
  const [fp, setFp] = useState(''); const [fa, setFa] = useState('');
  const groups = { open: all.filter((k) => k.status !== 'done'), late: all.filter(isLate), done: all.filter((k) => k.status === 'done') };
  const rows = (view ? groups[view] : all).filter((k) => (!fp || k.projectId === fp) && (!fa || k.assignee === fa));
  return html`<${Fragment}>
    <${PageIntro} text="الأعطال والطوارئ المبلَّغ عنها في الشبكة ومتابعة إغلاقها. هي أوامر عمل من نوع «عطل / طوارئ»، وتظهر أيضاً في «المشاريع والمهام».">${can('edit') ? html`<button className="btn primary sm" style=${{ background: 'var(--err)', borderColor: 'var(--err)' }} onClick=${() => openModal('task', { type: 'fault' })}><${Icon} n="zap" s=${15} />الإبلاغ عن عطل</button>` : null}<//>
    <div className="kpis">
      <${Kpi} label="أعطال مفتوحة" raw=${groups.open.length} unit=${false} tone=${groups.open.length ? 'warn' : ''} active=${view === 'open'} onGo=${() => setView('open')} />
      <${Kpi} label="متأخرة عن موعدها" raw=${groups.late.length} unit=${false} tone=${groups.late.length ? 'err' : ''} active=${view === 'late'} onGo=${() => setView('late')} />
      <${Kpi} label="منجزة" raw=${groups.done.length} unit=${false} tone="ok" active=${view === 'done'} onGo=${() => setView('done')} />
      <${Kpi} label="كل البلاغات" raw=${all.length} unit=${false} active=${view === ''} onGo=${() => setView('')} />
    </div>
    <div className="panel">
      <${FilterBar} count=${all.length} active=${!!(fp || fa)} onClear=${() => { setFp(''); setFa(''); }}>
        <${Sel} value=${fp} onChange=${setFp} placeholder="كل المشاريع" options=${s.projects.map((p) => [p.id, p.code])} />
        <${Sel} value=${fa} onChange=${setFa} placeholder="كل الفنيين" options=${s.technicians.map((x) => [x.id, x.name])} />
      <//>
      <${Table} rows=${rows} initialSort=${{ key: 'date', dir: -1 }} empty=${html`<${Empty} icon="check" title=${view === 'open' ? 'لا أعطال مفتوحة' : view === 'late' ? 'لا أعطال متأخرة' : 'لا توجد بلاغات'} />`} cols=${[
        { key: 'title', label: 'العطل أو الطارئ', render: (r) => html`<div className="strong">${r.title}</div>${r.location ? html`<div className="sub">${r.location}</div>` : null}${r.priority === 'high' ? html` <${Badge} c="err" plain>عاجل<//>` : null}` },
        { key: 'project', label: 'المشروع', sort: (r) => prName(s, r.projectId), render: (r) => html`<span className="small">${prName(s, r.projectId)}</span>` },
        { key: 'assignee', label: 'الفني المسؤول', render: (r) => r.assignee ? techName(s, r.assignee) : '—' },
        { key: 'date', label: 'تاريخ الإبلاغ', render: (r) => html`<span className="num">${sd(r.date)}</span>` },
        { key: 'due', label: 'الموعد', render: (r) => html`<span className="num">${r.due ? sd(r.due) : '—'}</span>${isLate(r) ? html` <${Badge} c="err" plain>متأخر<//>` : null}` },
        { key: 'status', label: 'الحالة', render: (r) => can('edit') ? html`<select className="small" value=${r.status} aria-label="حالة البلاغ" onChange=${(e) => act('setTaskStatus', { id: r.id, status: e.target.value })} style=${{ border: '1px solid var(--line)', borderRadius: 6, padding: '3px 6px' }}>${Object.entries(TASK_ST).map(([k, v]) => html`<option key=${k} value=${k}>${v[1]}</option>`)}</select>` : html`<${Badge} c=${TASK_ST[r.status][0]}>${TASK_ST[r.status][1]}<//>` }]} />
    </div>
  <//>`;
}
function TaskTable({ tasks }) {
  const { state: s, act, can, openModal } = useApp();
  const t = today();
  return html`<${Table} rows=${tasks} empty=${html`<${Empty} title="لا توجد مهام مطابقة" />`} initialSort=${{ key: 'due', dir: 1 }} cols=${[
    { key: 'no', label: 'الأمر', render: (r) => html`<span className="num">${r.no}</span>` },
    { key: 'title', label: 'المهمة', render: (r) => html`<div className="strong">${r.title}</div><div className="sub">${prName(s, r.projectId)}${r.location ? ' · ' + r.location : ''}</div>` },
    { key: 'type', label: 'النوع', render: (r) => html`<${Badge} c=${r.type === 'fault' ? (r.priority === 'high' ? 'err' : 'warn') : 'gray'} plain>${TASK_TYPES[r.type]}${r.priority === 'high' ? ' · عاجل' : ''}<//>` },
    { key: 'assignee', label: 'المسند إليه', render: (r) => r.assignee ? techName(s, r.assignee) : '—' },
    { key: 'due', label: 'الموعد', render: (r) => html`<span className="num">${fdate(r.due)}</span>${r.status !== 'done' && r.due && r.due < t ? html` <${Badge} c="err" plain>متأخرة<//>` : null}` },
    { key: 'status', label: 'الحالة', render: (r) => can('edit') ? html`<select className="small" value=${r.status} aria-label="حالة المهمة" onChange=${(e) => act('setTaskStatus', { id: r.id, status: e.target.value })} style=${{ border: '1px solid var(--line)', borderRadius: 6, padding: '3px 6px' }}>${Object.entries(TASK_ST).map(([k, v]) => html`<option key=${k} value=${k}>${v[1]}</option>`)}</select>` : html`<${Badge} c=${TASK_ST[r.status][0]}>${TASK_ST[r.status][1]}<//>` },
    { key: 'ed', label: '', nosort: true, render: (r) => can('edit') ? html`<button className="btn ghost sm" aria-label=${'تعديل ' + r.no} onClick=${() => openModal('task', { t: r })}>تعديل</button>` : null }]} />`;
}
function ProjectDetail({ id, onClose }) {
  const { state: s, openModal, can } = useApp();
  const [tab, setTab] = useState('info');
  const p = s.projects.find((x) => x.id === id);
  const st = G.projectStats(s, p);
  const xs = s.extracts.filter((x) => x.projectId === id);
  const cols = s.collections.filter((c) => xs.some((x) => x.id === c.extractId));
  const es = s.expenses.filter((e) => e.projectId === id && e.status === 'approved');
  const pt = s.tasks.filter((k) => k.projectId === id);
  // الربحية التقديرية تُعرض فقط إذا اكتملت البيانات: إيرادات معتمدة ومصروفات مسجلة على المشروع
  const missing = [].concat(st.revenue > 0 ? [] : ['لا توجد مستخلصات معتمدة (إيرادات) للمشروع']).concat(st.spend > 0 ? [] : ['لا توجد مصروفات مسجلة على المشروع']);
  return html`<${Modal} title=${p.name} sub=${p.code + ' · ' + p.client} size="xl" onClose=${onClose} footer=${can('edit') ? html`<button className="btn" onClick=${() => { onClose(); openModal('project', { p }); }}><${Icon} n="edit" s=${15} />تعديل المشروع</button><button className="btn" onClick=${() => { onClose(); openModal('task', { projectId: id }); }}><${Icon} n="plus" s=${15} />إضافة مهمة</button>` : null}>
    <${Tabs} value=${tab} onChange=${setTab} tabs=${[['info', 'البيانات', null], ['tasks', 'المهام', pt.length], ['ext', 'المستخلصات', xs.length], ['col', 'التحصيلات', cols.length], ['exp', 'المصروفات', es.length], ['profit', 'الربحية التقديرية', null]]} />
    ${tab === 'info' ? html`<div className="grid g3 small">
        <div className="calc-box"><div className="kv"><span>الموقع</span><span>${p.location || '—'}</span></div><div className="kv"><span>مدير المشروع</span><span>${p.manager || '—'}</span></div><div className="kv"><span>العميل</span><span>${p.client}</span></div></div>
        <div className="calc-box"><div className="kv"><span>البداية</span><span>${fdate(p.start)}</span></div><div className="kv"><span>النهاية المتوقعة</span><span>${fdate(p.end)}</span></div><div className="kv"><span>الحالة</span><${Badge} c=${PR_ST[p.status][0]}>${PR_ST[p.status][1]}<//></div></div>
        <div className="calc-box"><div className="kv"><span>قيمة العقد</span>${p.contractValue == null ? html`<span>غير محددة</span>` : html`<${M} v=${p.contractValue} />`}</div><div className="kv"><span>ميزانية التكاليف</span>${p.budget ? html`<${M} v=${p.budget} />` : html`<span>غير محددة</span>`}</div><div className="kv"><span>استهلاك الميزانية</span><span className="num">${st.budgetUse == null ? '—' : Math.round(st.budgetUse * 100) + '%'}</span></div></div>
      </div>
      <div className="kpis">
        <${Kpi} label="المهام المنجزة / الإجمالي" raw=${st.done + ' / ' + st.tasks} unit=${false} sub=${st.late ? st.late + ' متأخرة' : ''} />
        <${Kpi} label="المستخلصات المعتمدة" value=${st.approvedTotal} />
        <${Kpi} label="المحصّل" value=${st.collected} tone="teal" />
        <${Kpi} label="المصروفات التشغيلية" value=${st.cost} sub=${st.capex ? 'ومشتريات رأسمالية ' + money(st.capex) + ' ر.س خارج الربحية' : ''} />
      </div>
      ${p.notes ? html`<div className="note">${p.notes}</div>` : null}` : null}
    ${tab === 'tasks' ? html`<div className="panel"><${TaskTable} tasks=${pt} /></div>` : null}
    ${tab === 'ext' ? html`<div className="panel"><${Table} rows=${xs} empty=${html`<${Empty} title="لا مستخلصات لهذا المشروع" />`} cols=${[{ key: 'no', label: 'الرقم', render: (r) => html`<span className="num">${r.no}</span>` }, { key: 'st', label: 'الحالة', render: (r) => html`<${ExBadge} c=${G.extractCalc(s, r)} />` }, { key: 't', label: 'الإجمالي', n: true, render: (r) => html`<${M} v=${G.extractCalc(s, r).total} />` }, { key: 'a', label: 'المعتمد', n: true, render: (r) => html`<${M} v=${G.extractCalc(s, r).approvedTotal} />` }, { key: 'r', label: 'المتبقي', n: true, render: (r) => html`<${M} v=${G.extractCalc(s, r).isApproved ? G.extractCalc(s, r).remaining : 0} />` }]} /></div>` : null}
    ${tab === 'col' ? html`<div className="panel"><${Table} rows=${cols} empty=${html`<${Empty} title="لا تحصيلات لهذا المشروع" />`} cols=${[{ key: 'no', label: 'السند', render: (r) => html`<span className="num">${r.no}</span>${r.cancelledDate ? html` <${Badge} c="err">ملغى<//>` : null}` }, { key: 'date', label: 'التاريخ', render: (r) => html`<span className="num">${sd(r.date)}</span>` }, { key: 'x', label: 'المستخلص', render: (r) => (s.extracts.find((x) => x.id === r.extractId) || {}).no }, { key: 'ref', label: 'المرجع', render: (r) => html`<span className="small">${r.ref || '—'}</span>` }, { key: 'amount', label: 'المبلغ', n: true, render: (r) => html`<${M} v=${r.amount} />` }]} foot=${cols.length ? html`<td colSpan="4">الإجمالي (دون الملغى)</td><td className="n"><${M} v=${G.sum(cols.filter((c) => !c.cancelledDate), (c) => c.amount)} /></td>` : null} /></div>` : null}
    ${tab === 'exp' ? html`<div className="panel"><${Table} maxH=${360} rows=${es} empty=${html`<${Empty} title="لا مصروفات معتمدة على المشروع" />`} cols=${[{ key: 'date', label: 'التاريخ', render: (r) => html`<span className="num">${sd(r.date)}</span>` }, { key: 'desc', label: 'الوصف' }, { key: 'cat', label: 'التصنيف', render: (r) => html`<span className="small">${r.category}</span>` }, { key: 'a', label: 'قبل الضريبة', n: true, render: (r) => html`<${M} v=${r.amount} />` }]} foot=${es.length ? html`<td colSpan="3">الإجمالي (التكلفة)</td><td className="n"><${M} v=${st.cost} /></td>` : null} /></div>` : null}
    ${tab === 'profit' ? (missing.length ? html`<div className="calc-box"><div className="kv tot"><span>الربحية التقديرية</span><span className="strong" style=${{ color: 'var(--warn)' }}>بيانات غير مكتملة</span></div>${missing.map((m, i) => html`<div key=${i} className="small muted">• ${m}</div>`)}<div className="small muted" style=${{ marginTop: 6 }}>لا يُعرض رقم ربحية قبل اكتمال الإيرادات والمصروفات حتى لا يكون مضللاً.</div></div>`
      : html`<div className="calc-box"><div className="kv"><span>الإيرادات المعتمدة (قبل الضريبة)</span><${M} v=${st.grossRevenue} /></div>${st.deductions ? html`<div className="kv"><span>استقطاعات العميل (غرامات وخصومات نهائية)</span><${M} v=${-st.deductions} /></div><div className="kv"><span>صافي الإيراد</span><${M} v=${st.revenue} /></div>` : null}<div className="kv"><span>المصروفات التشغيلية المسجلة على المشروع</span><${M} v=${-st.cost} /></div><div className="kv tot"><span>الهامش التقديري</span><${M} v=${st.margin} cls=${st.margin < 0 ? 'neg' : ''} /></div>${st.capex ? html`<div className="kv"><span>مشتريات رأسمالية على المشروع (غير مخصومة من الهامش)</span><${M} v=${st.capex} /></div>` : null}<div className="small muted" style=${{ marginTop: 6 }}>تقديري، بأساس قائمة الدخل نفسه: لا يشمل الرواتب والمصروفات العامة غير المسجلة على المشروع، ولا يخصم المشتريات الرأسمالية لأن النموذج لا يحتسب الإهلاك بعد.${G.vatRegNow(s) ? '' : ' المؤسسة غير مسجلة ضريبياً حالياً، فالمصروفات تشمل الضريبة.'}</div></div>`) : null}
  <//>`;
}

/* ======================= عرض متقدم: القيود والأثر المالي ======================= */
// للعرض فقط — القيود تُولَّد من المحرك (G.journal) ولا تُعدَّل من هنا
function JournalAdv({ match, title, sub }) {
  const { state: s } = useApp();
  const [open, setOpen] = useState(false);
  const entries = open ? G.journal(s).filter(match) : [];
  const accN = (c) => (G.COA[c] || [c])[0];
  return html`<details className="adv" onToggle=${(e) => setOpen(e.currentTarget.open)}>
    <summary>${title || 'عرض متقدم — القيود والأثر المالي'}</summary>
    ${open ? html`<div className="stack" style=${{ gap: 10 }}>
      <div className="small muted">${sub || 'قيود مزدوجة تُنشأ تلقائياً من العملية الأصلية؛ لا تُعدَّل يدوياً. التصحيح يكون بعملية عكسية أو تسوية.'}</div>
      ${entries.length ? entries.map((j) => html`<div key=${j.id} className="jv">
        <div className="row small"><span className="num strong">${j.no}</span><span className="num muted">${sd(j.date)}</span><span>${j.desc}</span></div>
        <div className="tbl-wrap"><table className="tbl jv-t"><thead><tr><th>الحساب</th><th className="n">مدين</th><th className="n">دائن</th></tr></thead>
          <tbody>${j.lines.map((l, i) => html`<tr key=${i}><td data-label="الحساب"><span className="num muted">${l.acc}</span> ${accN(l.acc)}${l.sub && G.COA[l.acc] && l.acc === '1110' ? ' — ' + accName(s, l.sub) : ''}</td>
            <td className="n" data-label="مدين">${G.C(l.dr) ? html`<${M} v=${l.dr} />` : ''}</td><td className="n" data-label="دائن">${G.C(l.cr) ? html`<${M} v=${l.cr} />` : ''}</td></tr>`)}</tbody></table></div>
      </div>`) : html`<div className="note">لا توجد قيود لهذه العملية بعد (القيود تُنشأ عند الاعتماد أو عند تسجيل حركة نقدية).</div>`}
    </div>` : null}
  </details>`;
}

/* ======================= المستخلصات والتحصيلات ======================= */
const EX_KF = {
  open: ['المستخلصات المفتوحة', (r) => r.display !== 'coll_full'],
  await: ['بانتظار الاعتماد', (r) => ['draft', 'review', 'submitted'].includes(r.x.status)],
  apprUnc: ['معتمدة غير محصّلة بالكامل', (r) => r.isApproved && r.remaining > 0],
  overdue: ['متأخرة عن الاستحقاق', (r) => r.overdue],
  due: ['المعتمدة (المستحق لنا)', (r) => r.isApproved],
  coll: ['عليها تحصيلات', (r) => r.collected > 0],
  rem: ['عليها مبالغ متبقية', (r) => r.isApproved && r.remaining > 0]
};
function Extracts({ focus: focusIn }) {
  const { state: s, openModal, can, openDoc, notice } = useApp();
  // focus: معرّف مستخلص، أو «tab:cols» لسجل التحصيلات، أو «new:extract»/«new:collection» من الأزرار السريعة
  const cmd = focusIn && /^(new|tab):/.test(String(focusIn)) ? String(focusIn) : null;
  const focus = cmd ? null : focusIn;
  const [tab, setTab] = useState(cmd === 'tab:cols' || cmd === 'new:collection' ? 'cols' : 'list');
  const [q, setQ] = useState(''); const [st, setSt] = useState(''); const [pr, setPr] = useState(''); const [kf, setKf] = useState('');
  const [detail, setDetail] = useState(focus || null);
  useEffect(() => { if (focus) setDetail(focus); }, [focus]);
  const collectible = s.extracts.filter((x) => { const c = G.extractCalc(s, x); return c.isApproved && c.collectLimit > 0; });
  const newCollection = () => {
    if (collectible.length) openModal('collection', { quick: 'collection' });
    else notice({ err: 'لا يوجد مستخلص معتمد متاح للتحصيل. الرجاء إنشاء مستخلص واعتماده أولاً.' });
  };
  useEffect(() => {
    if (!can('edit')) return;
    if (cmd === 'new:extract') openModal('extract', { quick: 'extract' });
    if (cmd === 'new:collection') newCollection();
  }, []);
  const rows = s.extracts.map((x) => Object.assign({ x }, G.extractCalc(s, x), { id: x.id }));
  const live = rows.filter((r) => !['cancelled', 'rejected'].includes(r.x.status));
  const appr = live.filter((r) => r.isApproved);
  const cnt = (k) => live.filter(EX_KF[k][1]).length;
  const filtered = (kf ? live.filter(EX_KF[kf][1]) : rows).filter((r) => (!st || r.display === st || r.x.status === st) && (!pr || r.x.projectId === pr) && (!q || (r.x.no + ' ' + prName(s, r.x.projectId) + ' ' + (r.x.notes || '')).includes(q)));
  const go = (k) => { setTab('list'); setQ(''); setSt(''); setPr(''); setKf(kf === k ? '' : k); };
  const clear = () => { setQ(''); setSt(''); setPr(''); setKf(''); };
  const retHeld = G.sum(appr, (r) => r.retentionHeld);
  const colRows = collectible.map((x) => Object.assign({ x, id: x.id }, G.extractCalc(s, x)));
  return html`<${Fragment}>
    <${PageIntro} text="متابعة المستخلصات من الإعداد حتى التحصيل: ما بانتظار الاعتماد، وما المستحق لنا، وما حُصّل، وما بقي.">${can('edit') ? html`
      <button className="btn primary sm" onClick=${() => openModal('extract', { quick: 'extract' })}><${Icon} n="plus" s=${15} />إضافة مستخلص</button>
      <button className="btn sm" onClick=${newCollection}><${Icon} n="wallet" s=${15} />تسجيل تحصيل</button>` : null}<//>
    <div className="kpis">
      <${Kpi} label="المستخلصات المفتوحة" raw=${cnt('open')} unit=${false} sub="غير محصّلة بالكامل" active=${kf === 'open'} onGo=${() => go('open')} />
      <${Kpi} label="بانتظار الاعتماد" raw=${cnt('await')} unit=${false} tone=${cnt('await') ? 'warn' : ''} sub=${money0(G.sum(live.filter(EX_KF.await[1]), (r) => r.total)) + ' ر.س — ليست إيراداً بعد'} active=${kf === 'await'} onGo=${() => go('await')} />
      <${Kpi} label="معتمدة غير محصّلة" raw=${cnt('apprUnc')} unit=${false} tone="teal" active=${kf === 'apprUnc'} onGo=${() => go('apprUnc')} />
      <${Kpi} label="متأخرة عن الاستحقاق" raw=${cnt('overdue')} unit=${false} tone=${cnt('overdue') ? 'err' : ''} active=${kf === 'overdue'} onGo=${() => go('overdue')} />
      <${Kpi} label="إجمالي المستحق لنا" value=${G.sum(appr, (r) => r.totalDue)} sub="المعتمد + الضريبة − الاستقطاعات" active=${kf === 'due'} onGo=${() => go('due')} />
      <${Kpi} label="إجمالي ما تم تحصيله" value=${G.sum(appr, (r) => r.collected)} tone="ok" active=${kf === 'coll'} onGo=${() => go('coll')} />
      <${Kpi} label="إجمالي المتبقي" value=${G.sum(appr, (r) => r.remaining)} sub=${'قابل للتحصيل الآن ' + money0(G.sum(appr, (r) => r.collectLimit)) + ' | استبقاء محتجز ' + money0(retHeld)} active=${kf === 'rem'} onGo=${() => go('rem')} />
    </div>
    <div className="panel">
      <div className="panel-h" style=${{ paddingBlock: 0 }}><${Tabs} value=${tab} onChange=${setTab} tabs=${[['list', 'المستخلصات', s.extracts.length], ['cols', 'التحصيلات', s.collections.length]]} /></div>
      ${tab === 'list' ? html`
        ${kf ? html`<div className="panel-b tight"><div className="row small"><${Badge} c="blue" plain>القائمة: ${EX_KF[kf][0]}<//><button className="btn ghost sm" onClick=${() => setKf('')}>عرض الكل</button></div></div>` : null}
        <${FilterBar} count=${rows.length} active=${!!(q || st || pr)} onClear=${() => { setQ(''); setSt(''); setPr(''); }}>
          <label className="search-wrap"><span className="search-name">بحث</span><span className="search"><${Icon} n="search" s=${15} /><input type="search" placeholder="بحث برقم المستخلص أو المشروع" value=${q} onInput=${(e) => setQ(e.target.value)} /></span></label>
          <${Sel} value=${st} onChange=${setSt} placeholder="كل الحالات" options=${Object.entries(G.EXTRACT_STATUS)} />
          <${Sel} value=${pr} onChange=${setPr} placeholder="كل المشاريع" options=${s.projects.map((p) => [p.id, p.code + ' — ' + p.name])} />
        <//>
        <div className="dense"><${Table} rows=${filtered} onRow=${(r) => setDetail(r.id)} empty=${q || st || pr || kf ? html`<${FilteredEmpty} onClear=${clear} />` : html`<${Empty} title="لا توجد مستخلصات بعد" action=${can('edit') ? html`<button className="btn primary sm" onClick=${() => openModal('extract', {})}>إضافة مستخلص</button>` : null}>أضف أول مستخلص لمشروع قائم.<//>`} cols=${[
          { key: 'no', label: 'رقم المستخلص', sort: (r) => r.x.no, render: (r) => html`<span className="num strong">${r.x.no}</span>` },
          { key: 'p', label: 'المشروع', sort: (r) => prName(s, r.x.projectId), render: (r) => { const p = s.projects.find((y) => y.id === r.x.projectId); return html`<span className="small num" style=${{ whiteSpace: 'nowrap' }} title=${prName(s, r.x.projectId)}>${p ? p.code : '—'}</span>`; } },
          { key: 'per', label: 'فترة العمل', sort: (r) => r.x.periodFrom || '', render: (r) => html`<div className="num small">${r.x.periodFrom ? sd(r.x.periodFrom) : '—'}</div><div className="num small muted">${r.x.periodTo ? sd(r.x.periodTo) : '—'}</div>` },
          { key: 'wv', label: 'قيمة الأعمال', n: true, sort: (r) => r.x.workValue, render: (r) => html`<${M} v=${r.x.workValue} />` },
          { key: 'total', label: 'صافي المستخلص', n: true, render: (r) => html`<${M} v=${r.total} />` },
          { key: 'collectibleNow', label: 'المعتمد القابل للتحصيل', n: true, render: (r) => r.isApproved ? html`<${M} v=${r.collectibleNow} />` : html`<span className="sub">غير معتمد</span>` },
          { key: 'collected', label: 'المحصّل', n: true, render: (r) => html`<${M} v=${r.collected} />` },
          { key: 'collectLimit', label: 'المتبقي', n: true, render: (r) => r.isApproved ? html`<${M} v=${r.collectLimit} />` : html`<span className="sub">—</span>` },
          { key: 'retentionHeld', label: 'الاستبقاء المحتجز', n: true, render: (r) => r.isApproved && r.retentionHeld > 0 ? html`<${M} v=${r.retentionHeld} />` : html`<span className="sub">—</span>` },
          { key: 'display', label: 'الحالة', render: (r) => html`<${ExBadge} c=${r} />` },
          { key: 'due', label: 'تاريخ الاستحقاق', sort: (r) => r.x.dueDate || '', render: (r) => html`<span className=${'num small' + (r.overdue ? ' neg' : '')}>${sd(r.x.dueDate)}</span>` }]} /></div>
        <div className="panel-b"><div className="note">المشروع يظهر برقمه (مرّر المؤشر لرؤية الاسم). صافي المستخلص = قيمة الأعمال − الخصومات + الضريبة. «المعتمد القابل للتحصيل» لا يشمل الاستبقاء؛ الاستبقاء يظهر في عمود مستقل حتى تاريخ الإفراج عنه. اضغط على المستخلص لعرض تفاصيله.</div></div>` : html`
        <div className="panel-b"><h3 className="sec-t">المستخلصات القابلة للتحصيل الآن</h3></div>
        <${Table} rows=${colRows} onRow=${(r) => setDetail(r.id)} empty=${html`<${Empty} icon="check" title="لا توجد مستخلصات معتمدة بمبالغ قابلة للتحصيل الآن" />`} cols=${[
          { key: 'no', label: 'المستخلص', render: (r) => html`<span className="num strong">${r.x.no}</span>` },
          { key: 'p', label: 'المشروع', render: (r) => html`<span className="small">${prName(s, r.x.projectId)}</span>` },
          { key: 'collectibleNow', label: 'القابل للتحصيل', n: true, render: (r) => html`<${M} v=${r.collectibleNow} />` },
          { key: 'collected', label: 'المحصّل', n: true, render: (r) => html`<${M} v=${r.collected} />` },
          { key: 'collectLimit', label: 'المتبقي الآن', n: true, render: (r) => html`<span className="strong"><${M} v=${r.collectLimit} /></span>` },
          { key: 'retentionHeld', label: 'استبقاء محتجز', n: true, render: (r) => html`<${M} v=${r.retentionHeld} />` },
          { key: 'a', label: '', nosort: true, render: (r) => can('edit') ? html`<button className="btn sm" onClick=${(ev) => { ev.stopPropagation(); openModal('collection', { x: r.x, quick: 'collection' }); }}>تسجيل تحصيل</button>` : null }]} />
        <div className="panel-b"><h3 className="sec-t">التحصيلات المسجلة</h3></div>
        <${Table} rows=${s.collections.slice().reverse()} empty=${html`<${Empty} title="لا توجد تحصيلات مسجلة بعد" />`} cols=${[
          { key: 'no', label: 'سند القبض', render: (r) => html`<span className="num strong">${r.no}</span>` },
          { key: 'date', label: 'التاريخ', render: (r) => html`<span className="num">${sd(r.date)}</span>` },
          { key: 'x', label: 'المستخلص', render: (r) => (s.extracts.find((x) => x.id === r.extractId) || {}).no },
          { key: 'acc', label: 'الحساب', render: (r) => accName(s, r.accountId) },
          { key: 'method', label: 'طريقة الدفع' },
          { key: 'ref', label: 'رقم المرجع', render: (r) => html`<span className="num small">${r.ref || '—'}</span>` },
          { key: 'amount', label: 'المبلغ', n: true, render: (r) => html`<${M} v=${r.amount} />` },
          { key: 'rem', label: 'المتبقي على المستخلص', n: true, render: (r) => { const x = s.extracts.find((e) => e.id === r.extractId); return x ? html`<${M} v=${G.extractCalc(s, x).collectLimit} />` : '—'; } },
          { key: 'rv', label: 'الحالة', nosort: true, render: (r) => html`<${RevCell} coll="collections" r=${r} />` },
          { key: 'doc', label: '', nosort: true, render: (r) => html`<button className="btn ghost sm" onClick=${() => openDoc(Docs.receipt(s, r))}><${Icon} n="doc" s=${15} />سند قبض</button>` }]} />`}
    </div>
    ${detail ? html`<${ExtractDetail} id=${detail} onClose=${() => setDetail(null)} />` : null}
  <//>`;
}
function ExtractDetail({ id, onClose }) {
  const { state: s, openModal, can, openDoc } = useApp();
  const x = s.extracts.find((e) => e.id === id);
  if (!x) return null;
  const c = G.extractCalc(s, x);
  const editable = ['draft', 'review', 'submitted'].includes(x.status);
  const colIds = c.collections.map((k) => k.id);
  return html`<${Modal} title=${'المستخلص ' + x.no} sub=${prName(s, x.projectId)} size="wide" onClose=${onClose} footer=${html`
    ${can('edit') && c.isApproved && c.collectLimit > 0 ? html`<button className="btn primary" onClick=${() => { onClose(); openModal('collection', { x, quick: 'collection' }); }}><${Icon} n="wallet" s=${15} />تسجيل تحصيل</button>` : null}
    ${can('edit') && !['collecting', 'cancelled'].includes(x.status) ? html`<button className="btn" onClick=${() => { onClose(); openModal('extractStatus', { x }); }}>تغيير الحالة</button>` : null}
    ${can('edit') ? html`<button className="btn" onClick=${() => { onClose(); openModal('extract', { x }); }}><${Icon} n="edit" s=${15} />${editable ? 'تعديل' : 'تعديل الملاحظات'}</button>` : null}
    <button className="btn" onClick=${() => openDoc(Docs.extract(s, x))}><${Icon} n="doc" s=${15} />تقرير المستخلص</button>`}>
    <div className="row"><${ExBadge} c=${c} /><span className="small muted">فترة العمل ${x.periodFrom || '—'} إلى ${x.periodTo || '—'}</span><span className="small muted">الاستحقاق <span className="num">${sd(x.dueDate)}</span></span></div>
    <div className="grid g2">
      <div className="calc-box">
        <div className="kv"><span>قيمة الأعمال</span><${M} v=${x.workValue} /></div>
        <div className="kv"><span>الخصومات</span><${M} v=${-x.discounts} /></div>
        <div className="kv"><span>صافي القيمة (الإيراد)</span><${M} v=${c.taxable} /></div>
        <div className="kv"><span>ضريبة القيمة المضافة ${c.rate}%</span><${M} v=${c.vat} /></div>
        <div className="kv tot"><span>صافي المستخلص (شامل الضريبة)</span><${M} v=${c.total} /></div>
        <div className="kv"><span>الاستقطاعات</span><${M} v=${-(x.deductions || 0)} /></div>
        <div className="kv"><span>الاستبقاء (ضمان محتجز)</span><${M} v=${x.retentions} /></div>
        <div className="kv"><span>تاريخ الإفراج عن الاستبقاء</span><span className="num">${c.retentionRelease ? sd(c.retentionRelease) : 'غير محدد'}</span></div>
      </div>
      <div className="calc-box">
        <div className="kv"><span>المعتمد قبل الضريبة</span><${M} v=${c.approvedTaxable} /></div>
        <div className="kv"><span>المعتمد شاملاً الضريبة</span><${M} v=${c.approvedTotal} /></div>
        <div className="kv"><span>إجمالي المستحق لنا (بعد الاستقطاعات)</span><${M} v=${c.totalDue} /></div>
        <div className="kv"><span>المستحق القابل للتحصيل الآن</span><${M} v=${c.collectibleNow} /></div>
        <div className="kv"><span>المحصّل</span><${M} v=${c.collected} /></div>
        <div className="kv tot"><span>المتبقي للتحصيل الآن</span><${M} v=${c.collectLimit} /></div>
        <div className="kv"><span>استبقاء محتجز ${c.retentionReleased ? '(أُفرج عنه)' : 'لا يُطالب به الآن'}</span><${M} v=${c.retentionHeld} /></div>
        <div className="kv"><span>إجمالي المتبقي لنا (يشمل الاستبقاء)</span><${M} v=${c.remaining} /></div>
      </div>
    </div>
    <div className="row small">${(x.history || []).map((h, i) => html`<${Fragment} key=${i}>${i ? html`<span className="muted">←</span>` : null}<span><${Badge} c=${EX_BADGE[h.status] || 'gray'} plain>${G.EXTRACT_STATUS[h.status]}<//> <span className="num muted">${sd(h.date)}</span></span><//>`)}</div>
    <h3 className="sec-t">التحصيلات المسجلة</h3>
    ${c.collections.length ? html`<div className="panel"><${Table} rows=${c.collections} cols=${[{ key: 'no', label: 'سند القبض' }, { key: 'date', label: 'التاريخ', render: (r) => html`<span className="num">${sd(r.date)}</span>` }, { key: 'acc', label: 'الحساب', render: (r) => accName(s, r.accountId) }, { key: 'method', label: 'الطريقة' }, { key: 'ref', label: 'المرجع', render: (r) => html`<span className="num small">${r.ref || '—'}</span>` }, { key: 'amount', label: 'المبلغ', n: true, render: (r) => html`<${M} v=${r.amount} />` }, { key: 'd', label: '', nosort: true, render: (r) => html`<button className="btn ghost sm" onClick=${() => openDoc(Docs.receipt(s, r))}>سند قبض</button>` }]} /></div>` : html`<div className="small muted">لا توجد تحصيلات على هذا المستخلص بعد.</div>`}
    <h3 className="sec-t">المرفقات والملاحظات</h3>
    <div className="row"><button className="btn ghost sm" onClick=${() => openDoc(Docs.extract(s, x))}><${Icon} n="doc" s=${15} />تقرير المستخلص (يُولَّد من النظام)</button>${c.collections.length ? html`<span className="small muted">${c.collections.length} سند قبض مرتبط</span>` : null}</div>
    ${x.notes ? html`<div className="note"><b>ملاحظات:</b> ${x.notes}</div>` : html`<div className="small muted">لا توجد ملاحظات.</div>`}
    <${JournalAdv} title="عرض متقدم — تفاصيل محاسبية وقيود المستخلص" match=${(j) => j.src && ((j.src.coll === 'extracts' && j.src.id === x.id) || (j.src.coll === 'collections' && colIds.includes(j.src.id)))} sub="عند الاعتماد: يُثبت الإيراد وضريبة المخرجات والمستحق على العميل والاستبقاء. عند التحصيل: ينتقل المبلغ من المستحق إلى النقدية — لا يُثبت إيراد مرة ثانية." />
  <//>`;
}

/* ======================= المصروفات ======================= */
const EXP_KF = {
  all: ['كل المصروفات المعتمدة', (r) => r.e.status === 'approved'],
  paid: ['عليها مدفوعات من حسابات المؤسسة', (r) => r.e.status === 'approved' && r.paid > 0],
  unpaid: ['غير مدفوعة أو مدفوعة جزئياً', (r) => r.e.status === 'approved' && r.remaining > 0],
  partner: ['دفعها الشركاء نيابة عن المؤسسة', (r) => r.e.status === 'approved' && r.byPartner],
  vat: ['عليها ضريبة مدخلات', (r) => r.inputVat > 0]
};
const shortTxt = (t, n) => { t = t || ''; return t.length > n ? t.slice(0, n - 1) + '…' : t; };
function whoPaid(s, r) {
  if (r.byPartner) return 'الشريك ' + pName(s, r.e.partnerId);
  if (!r.payments.length) return r.e.status === 'approved' ? 'لم يُدفع بعد' : '—';
  const accs = Array.from(new Set(r.payments.map((p) => accName(s, p.accountId))));
  return accs.join('، ');
}
function Expenses({ focus: focusIn0 }) {
  const quickCmd = ['new:expense', 'new:fuel', 'new:pay'].includes(focusIn0) ? focusIn0 : null;
  const focusIn = quickCmd ? 'tab:list' : focusIn0;
  const focus = focusIn && String(focusIn).indexOf('tab:') === 0 ? null : focusIn;
  const tabFocus = focusIn && String(focusIn).indexOf('tab:') === 0 ? String(focusIn).slice(4) : null;
  const { state: s, openModal, can, openDoc, notice } = useApp();
  const [tab, setTab] = useState(tabFocus || 'list');
  const [q, setQ] = useState(''); const [cat, setCat] = useState(''); const [pr, setPr] = useState(''); const [st, setSt] = useState(''); const [df, setDf] = useState(''); const [dt, setDt] = useState(''); const [kf, setKf] = useState('');
  const [detail, setDetail] = useState(focus || null);
  useEffect(() => { if (focus) setDetail(focus); }, [focus]);
  const rows = s.expenses.map((e) => Object.assign({ e, id: e.id }, G.expenseCalc(s, e)));
  const pend = rows.filter((r) => r.e.status === 'pending');
  const approved = rows.filter((r) => r.e.status === 'approved');
  const payable = approved.filter((r) => r.remaining > 0);
  const fuel = () => openModal('expense', { quick: 'fuel', preset: { category: 'الوقود', vendor: 'محطة وقود', desc: 'تعبئة وقود — المركبة' } });
  const payQuick = () => { if (payable.length) openModal('payPick', {}); else notice({ err: 'لا توجد فواتير معتمدة غير مسددة حالياً.' }); };
  useEffect(() => {
    if (!can('edit') || !quickCmd) return;
    if (quickCmd === 'new:expense') openModal('expense', { quick: 'expense' });
    if (quickCmd === 'new:fuel') fuel();
    if (quickCmd === 'new:pay') payQuick();
  }, []);
  const base = kf ? rows.filter(EXP_KF[kf][1]) : rows.filter((r) => r.e.status !== 'pending' || st === 'pending');
  const filtered = base.filter((r) => (!cat || r.e.category === cat) && (!pr || r.e.projectId === pr) && (!st || r.pay === st) && (!df || r.e.date >= df) && (!dt || r.e.date <= dt) && (!q || (r.e.no + ' ' + r.e.desc + ' ' + r.e.vendor + ' ' + (r.e.docRef || '')).includes(q)));
  const anyF = !!(q || cat || pr || st || df || dt);
  const clearF = () => { setQ(''); setCat(''); setPr(''); setSt(''); setDf(''); setDt(''); };
  const go = (k) => { setTab('list'); clearF(); setKf(kf === k ? '' : k); };
  return html`<${Fragment}>
    <${PageIntro} text="تسجيل المصروفات والفواتير ومتابعة سدادها: ما دُفع، وما بقي، وما ينتظر الاعتماد، وما دفعه الشركاء نيابة عن المؤسسة.">${can('edit') ? html`
      <button className="btn primary sm" onClick=${() => openModal('expense', { quick: 'expense' })}><${Icon} n="plus" s=${15} />إضافة مصروف</button>
      <button className="btn sm" onClick=${fuel}><${Icon} n="fuel" s=${15} />تسجيل وقود</button>
      <button className="btn sm" onClick=${payQuick}><${Icon} n="wallet" s=${15} />تسجيل سداد مصروف</button>` : null}<//>
    <div className="kpis">
      <${Kpi} label="إجمالي المصروفات" value=${G.sum(approved, (r) => r.total)} sub=${'تشغيلية ' + money0(G.sum(approved.filter((r) => !r.e.capex), (r) => r.total)) + ' | رأسمالية ' + money0(G.sum(approved.filter((r) => r.e.capex), (r) => r.total))} active=${kf === 'all'} onGo=${() => go('all')} />
      <${Kpi} label="المدفوعة" value=${G.sum(approved, (r) => r.paid)} tone="ok" sub="من حسابات المؤسسة" active=${kf === 'paid'} onGo=${() => go('paid')} />
      <${Kpi} label="غير المدفوعة" value=${G.sum(approved, (r) => r.remaining)} tone=${payable.length ? 'err' : ''} sub=${payable.length + ' فاتورة'} active=${kf === 'unpaid'} onGo=${() => go('unpaid')} />
      <${Kpi} label="بانتظار الاعتماد" value=${G.sum(pend, (r) => r.total)} tone=${pend.length ? 'warn' : ''} sub=${pend.length + ' طلب — غير محتسبة'} active=${tab === 'pending'} onGo=${() => { setKf(''); setTab('pending'); }} />
      <${Kpi} label="دفعها الشركاء" value=${G.sum(approved.filter((r) => r.byPartner), (r) => r.total)} sub="دين على المؤسسة للشريك" active=${kf === 'partner'} onGo=${() => go('partner')} />
      <${Kpi} label="ضريبة المدخلات" value=${G.sum(rows, (r) => r.inputVat)} sub=${G.vatRegNow(s) ? 'قابلة للاسترداد — ليست مصروفاً' : 'غير مسجل ضريبياً: جزء من التكلفة'} active=${kf === 'vat'} onGo=${() => go('vat')} />
    </div>
    <div className="panel">
      <div className="panel-h" style=${{ paddingBlock: 0 }}><${Tabs} value=${tab} onChange=${setTab} tabs=${[['list', 'الفواتير والمصروفات', null], ['pending', 'بانتظار الاعتماد', pend.length], ['pays', 'سجل المدفوعات', s.payments.length]]} /></div>
      ${tab === 'list' ? html`
        ${kf ? html`<div className="panel-b tight"><div className="row small"><${Badge} c="blue" plain>القائمة: ${EXP_KF[kf][0]}<//><button className="btn ghost sm" onClick=${() => setKf('')}>عرض الكل</button></div></div>` : null}
        <${FilterBar} count=${rows.length} active=${anyF} onClear=${clearF}>
          <label className="search-wrap"><span className="search-name">بحث</span><span className="search"><${Icon} n="search" s=${15} /><input type="search" placeholder="بحث بالرقم أو الوصف أو المورد" value=${q} onInput=${(e) => setQ(e.target.value)} /></span></label>
          <${Sel} value=${cat} onChange=${setCat} placeholder="كل التصنيفات" options=${s.settings.categories} />
          <${Sel} value=${pr} onChange=${setPr} placeholder="كل المشاريع" options=${s.projects.map((p) => [p.id, p.code])} />
          <${Sel} value=${st} onChange=${setSt} placeholder="كل حالات السداد" options=${Object.entries(G.PAY_STATUS)} />
          <input type="date" value=${df} onInput=${(e) => setDf(e.target.value)} aria-label="من تاريخ" />
          <input type="date" value=${dt} onInput=${(e) => setDt(e.target.value)} aria-label="إلى تاريخ" />
        <//>
        <div className="dense"><${Table} rows=${filtered} initialSort=${{ key: 'date', dir: -1 }} onRow=${(r) => setDetail(r.id)} empty=${anyF || kf ? html`<${FilteredEmpty} onClear=${() => { clearF(); setKf(''); }} />` : html`<${Empty} title="لا توجد مصروفات بعد" action=${can('edit') ? html`<button className="btn primary sm" onClick=${() => openModal('expense', {})}>إضافة مصروف</button>` : null}>سجّل أول فاتورة أو مصروف.<//>`} cols=${[
          { key: 'date', label: 'التاريخ', sort: (r) => r.e.date, render: (r) => html`<div className="num">${sd(r.e.date)}</div><div className="sub num">${r.e.no}</div>` },
          { key: 'cat', label: 'التصنيف', sort: (r) => r.e.category, render: (r) => html`<span className="small">${r.e.category}</span>${r.e.capex ? html` <${Badge} c="blue" plain>رأسمالي<//>` : null}` },
          { key: 'vendor', label: 'المورد / المستفيد', sort: (r) => r.e.vendor, render: (r) => html`<span className="small">${r.e.vendor || '—'}</span>` },
          { key: 'desc', label: 'الوصف', sort: (r) => r.e.desc, render: (r) => html`<span title=${r.e.desc}>${shortTxt(r.e.desc, 34)}</span>` },
          { key: 'total', label: 'المبلغ', n: true, render: (r) => html`<${M} v=${r.total} />` },
          { key: 'paid', label: 'المدفوع', n: true, render: (r) => html`<${M} v=${r.paid} />` },
          { key: 'remaining', label: 'المتبقي', n: true, render: (r) => html`<${M} v=${r.remaining} cls=${r.remaining > 0 ? 'neg' : ''} />` },
          { key: 'pay', label: 'الحالة', render: (r) => html`<${PayBadge} st=${r.pay} />` },
          { key: 'pr', label: 'المشروع', sort: (r) => r.e.projectId || '', render: (r) => html`<span className="small num" style=${{ whiteSpace: 'nowrap' }}>${r.e.projectId ? (s.projects.find((p) => p.id === r.e.projectId) || {}).code : 'عام'}</span>` },
          { key: 'who', label: 'من دفع', sort: (r) => whoPaid(s, r), render: (r) => html`<span className="small">${whoPaid(s, r)}</span>` },
          { key: 'act', label: '', nosort: true, render: (r) => {
            const stop = (fn) => (ev) => { ev.stopPropagation(); fn(); };
            if (can('edit') && r.pay !== 'partner' && r.remaining > 0 && r.e.status === 'approved') return html`<button className="btn sm" onClick=${stop(() => openModal('pay', { e: r.e, quick: 'pay' }))}>تسجيل السداد</button>`;
            if (r.pay === 'paid' && r.payments.length === 1) return html`<button className="btn ghost sm" aria-label=${'سند صرف ' + r.e.no} onClick=${stop(() => openDoc(Docs.payment(s, r.payments[0])))}><${Icon} n="doc" s=${15} />سند الصرف</button>`;
            if (r.e.status === 'approved') return html`<button className="btn ghost sm" aria-label=${'خيارات ' + r.e.no} onClick=${stop(() => setDetail(r.id))}>${r.pay === 'paid' ? 'المدفوعات (' + r.payments.length + ')' : 'التفاصيل'}</button>`;
            return null; } }]} /></div>` : null}
      ${tab === 'pending' ? html`<${Table} rows=${pend} empty=${html`<${Empty} icon="check" title="لا توجد طلبات معلقة" >الطلبات الميدانية المرسلة من بوابة الفني تظهر هنا للمراجعة.<//>`} cols=${[
          { key: 'no', label: 'الطلب', render: (r) => html`<span className="num">${r.e.no}</span>` },
          { key: 'date', label: 'التاريخ', render: (r) => html`<span className="num">${sd(r.e.date)}</span>` },
          { key: 'by', label: 'المرسل', render: (r) => techName(s, r.e.submittedBy) },
          { key: 'desc', label: 'الوصف', render: (r) => html`${r.e.desc}${r.e.receipt ? html` <${Badge} c="teal" plain>${/pdf/.test(r.e.receipt.type || '') ? 'مرفق PDF' : 'مرفق'}${(r.e.docs || []).length ? ' +' + r.e.docs.length : ''}<//>` : null}` },
          { key: 'total', label: 'الإجمالي', n: true, render: (r) => html`<${M} v=${r.total} />` },
          { key: 'a', label: '', nosort: true, render: (r) => can('edit') ? html`<button className="btn sm primary" onClick=${() => openModal('review', { e: r.e })}>مراجعة</button>` : null }]} />` : null}
      ${tab === 'pays' ? html`<${Table} rows=${s.payments.slice().reverse()} empty=${html`<${Empty} title="لا توجد مدفوعات مسجلة بعد" />`} cols=${[
          { key: 'no', label: 'سند الصرف', render: (r) => html`<span className="num strong">${r.no}</span>` },
          { key: 'date', label: 'التاريخ', render: (r) => html`<span className="num">${sd(r.date)}</span>` },
          { key: 'e', label: 'الفاتورة', render: (r) => { const e = s.expenses.find((x) => x.id === r.expenseId) || {}; return html`<div>${e.desc}</div><div className="sub">${e.no} · ${e.vendor}</div>`; } },
          { key: 'acc', label: 'من حساب', render: (r) => html`<span className="small">${accName(s, r.accountId)}</span>` },
          { key: 'method', label: 'الطريقة', render: (r) => html`<span className="small">${r.method || '—'}</span>` },
          { key: 'amount', label: 'المبلغ', n: true, render: (r) => html`<${M} v=${r.amount} />` },
          { key: 'rv', label: 'الحالة', nosort: true, render: (r) => html`<${RevCell} coll="payments" r=${r} />` },
          { key: 'd', label: '', nosort: true, render: (r) => html`<button className="btn ghost sm" onClick=${() => openDoc(Docs.payment(s, r))}><${Icon} n="doc" s=${15} />سند صرف</button>` }]} />` : null}
    </div>
    ${detail ? html`<${ExpenseDetail} id=${detail} onClose=${() => setDetail(null)} />` : null}
  <//>`;
}
function ExpenseDetail({ id, onClose }) {
  const { state: s, openModal, can, openDoc } = useApp();
  const e = s.expenses.find((x) => x.id === id); if (!e) return null;
  const c = G.expenseCalc(s, e);
  if (e.status === 'pending') return html`<${ReviewExpense} e=${e} onClose=${onClose} />`;
  const payIds = c.payments.map((p) => p.id);
  const methods = Array.from(new Set(c.payments.map((p) => p.method).filter(Boolean)));
  return html`<${Modal} title=${e.no + ' — ' + e.desc} sub=${e.vendor} size="wide" onClose=${onClose} footer=${html`
    ${can('edit') && e.status === 'approved' && c.remaining > 0 ? html`<button className="btn primary" onClick=${() => { onClose(); openModal('pay', { e, quick: 'pay' }); }}>تسجيل سداد</button>` : null}
    ${can('edit') && e.status === 'approved' && c.paid === 0 ? html`<button className="btn danger" onClick=${() => { onClose(); openModal('cancelExpense', { e }); }}>إلغاء بقيد عكسي</button>` : null}
    <button className="btn" onClick=${() => openDoc(Docs.expense(s, e))}><${Icon} n="doc" s=${15} />تقرير المصروف</button>`}>
    <div className="row"><${PayBadge} st=${c.pay} />${e.capex ? html`<${Badge} c="blue" plain>رأسمالي<//>` : null}<span className="small muted">${e.category} · ${prName(s, e.projectId)}</span></div>
    <div className="grid g2">
      <div className="calc-box">
        <div className="kv"><span>التاريخ</span><span className="num">${sd(e.date)}</span></div>
        <div className="kv"><span>المورد / المستفيد</span><span>${e.vendor || '—'}</span></div>
        <div className="kv"><span>رقم الفاتورة</span><span>${e.docRef || html`<${Badge} c="warn" plain>غير مُدخل<//>`}</span></div>
        <div className="kv"><span>المبلغ قبل الضريبة</span><${M} v=${e.amount} /></div>
        <div className="kv"><span>ضريبة القيمة المضافة</span><${M} v=${e.vat} /></div>
        <div className="kv tot"><span>الإجمالي</span><${M} v=${c.total} /></div>
        <div className="kv"><span>المدفوع</span><${M} v=${c.paid} /></div>
        <div className="kv"><span>المتبقي</span><${M} v=${c.remaining} /></div>
        <div className="kv"><span>الاستحقاق</span><span className="num">${sd(c.due)}</span></div>
      </div>
      <div className="calc-box">
        <div className="kv"><span>مصدر التمويل</span><span>${e.funding === 'partner' ? 'الشريك ' + pName(s, e.partnerId) : 'حساب المؤسسة'}</span></div>
        <div className="kv"><span>طريقة الدفع</span><span>${e.funding === 'partner' ? 'دفعه الشريك مباشرة' : methods.length ? methods.join('، ') : 'لم يُسدد بعد'}</span></div>
        <div className="kv"><span>المشروع المرتبط</span><span>${prName(s, e.projectId)}</span></div>
        ${e.odometer ? html`<div className="kv"><span>العداد / الكمية</span><span className="num">${nf0.format(e.odometer)} كم · ${e.liters} لتر</span></div>` : null}
        ${e.notes ? html`<div className="kv"><span>ملاحظات</span><span>${e.notes}</span></div>` : null}
        ${e.funding === 'partner' ? html`<div className="note" style=${{ marginTop: 6 }}>أُثبت المصروف مرة واحدة، ونشأ مستحق للشريك برقم ${(s.contributions.find((k) => k.id === e.linkedContributionId) || {}).no}. يُسدَّد من «مركز الشركاء» دون خصم ثانٍ للمصروف.</div>` : null}
        ${e.receipt ? html`<div style=${{ marginTop: 8 }}><${AttList} rec=${e} /></div>` : html`<div className="small muted" style=${{ marginTop: 6 }}>لم يُرفق مستند.</div>`}
      </div>
    </div>
    ${c.payments.length ? html`<h3 className="sec-t">المدفوعات</h3><div className="panel"><${Table} rows=${c.payments} cols=${[{ key: 'no', label: 'سند الصرف' }, { key: 'date', label: 'التاريخ', render: (r) => html`<span className="num">${sd(r.date)}</span>` }, { key: 'acc', label: 'الحساب', render: (r) => accName(s, r.accountId) }, { key: 'method', label: 'الطريقة' }, { key: 'amount', label: 'المبلغ', n: true, render: (r) => html`<${M} v=${r.amount} />` }, { key: 'd', label: '', nosort: true, render: (r) => html`<div className="row" style=${{ gap: 4, flexWrap: 'nowrap' }}><button className="btn ghost sm" onClick=${() => openDoc(Docs.payment(s, r))}>سند صرف</button>${can('edit') ? html`<button className="btn ghost sm" aria-label=${'إلغاء ' + r.no + ' بقيد عكسي'} onClick=${() => { onClose(); openModal('reverse', { coll: 'payments', id: r.id }); }}>إلغاء السداد</button>` : null}</div>` }]} /></div>
    ${can('edit') && e.status === 'approved' ? html`<${Callout} kind="info">لتصحيح فاتورة عليها سداد خاطئ: ألغِ سند الصرف بقيد عكسي، فيعود المبلغ إلى الحساب وتعود الفاتورة مستحقة للمورد. بعدها يمكن تسجيل السداد الصحيح${c.payments.length === 1 ? '، أو إلغاء الفاتورة نفسها' : '، أو إلغاء الفاتورة بعد إلغاء كل مدفوعاتها'}.<//>` : null}` : null}
    <${JournalAdv} match=${(j) => j.src && ((j.src.coll === 'expenses' && j.src.id === e.id) || (j.src.coll === 'payments' && payIds.includes(j.src.id)))} sub="عند الاعتماد: يُثبت المصروف (أو الأصل الرأسمالي) وضريبة المدخلات والالتزام للمورد أو للشريك. عند السداد: يُخفَّض الالتزام والنقدية فقط — لا يُثبت المصروف مرة ثانية." />
  <//>`;
}

/* ======================= الحسابات النقدية ======================= */
const KIND_L = { collection: 'تحصيل', payment: 'سداد فاتورة', contribution: 'مساهمة شريك', settlement: 'سداد للشريك', transfer: 'تحويل داخلي', adjustment: 'تسوية', vat: 'سداد ضريبة' };
const RECENT_DAYS = 30;
function Accounts() {
  const { state: s, openModal, can } = useApp();
  // sel: معرّف حساب، أو «type:bank|cash|custody»، أو «all» لكل الحسابات
  const [sel, setSel] = useState('all'); const [kind, setKind] = useState(''); const [rec, setRec] = useState(false);
  const [pk, setPk] = useState('fy');
  const [from, to] = periodRange(s, pk);
  const since = (() => { const x = new Date(today() + 'T00:00:00'); x.setDate(x.getDate() - RECENT_DAYS + 1); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); })();
  const accts = G.accountBalances(s);
  const allMv = G.cashMovements(s);
  const inSel = (id) => sel === 'all' || sel === id || (sel.indexOf('type:') === 0 && (accts.find((a) => a.id === id) || {}).type === sel.slice(5));
  const selAccts = accts.filter((a) => inSel(a.id));
  let run = G.sum(selAccts, (a) => a.opening);
  const ledger = allMv.filter((m) => inSel(m.accountId)).map((m) => { run = G.r2(run + m.amount); return Object.assign({}, m, { bal: run }); }).filter((m) => (!kind || m.kind === kind) && (!rec || m.date >= since)).reverse();
  const v = G.vatPosition(s);
  const d = G.dashboard(s, from, to);
  const byType = (t) => G.sum(accts.filter((a) => a.type === t), (a) => a.balance);
  const recentT = (s.transfers || []).filter((t) => t.date >= since);
  const recentA = (s.adjustments || []).filter((a) => a.date >= since);
  const show = (sv, k, r) => { setSel(sv); setKind(k || ''); setRec(!!r); setTimeout(() => { const el = document.getElementById('acc-ledger'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 0); };
  const selName = sel === 'all' ? 'كل الحسابات' : sel.indexOf('type:') === 0 ? 'كل حسابات «' + G.ACCOUNT_TYPES[sel.slice(5)] + '»' : (accts.find((a) => a.id === sel) || {}).name;
  const isOn = (sv, k, r) => sel === sv && kind === (k || '') && rec === !!r;
  const tKpi = (t, label, tone) => { const one = accts.filter((a) => a.type === t); const sv = one.length === 1 ? one[0].id : 'type:' + t; return html`<${Kpi} label=${label} value=${byType(t)} tone=${tone} sub=${one.length + ' حساب'} active=${isOn(sv)} onGo=${() => show(sv)} />`; };
  const subIds = selAccts.map((a) => a.id);
  return html`<${Fragment}>
    <${PageIntro} text="أرصدة البنك والصندوق والعهد الميدانية وحركاتها. الرصيد يُحسب من الرصيد الافتتاحي والحركات المسجلة ولا يُعدَّل يدوياً.">${can('edit') ? html`
      <button className="btn primary sm" onClick=${() => openModal('transfer', {})}><${Icon} n="transfer" s=${15} />تحويل بين الحسابات</button>
      <button className="btn sm" onClick=${() => openModal('cashMove', { dir: 'in' })}><${Icon} n="plus" s=${15} />تسجيل إيداع</button>
      <button className="btn sm" onClick=${() => openModal('cashMove', { dir: 'out' })}><${Icon} n="wallet" s=${15} />تسجيل سحب</button>
      ${can('settings') ? html`<button className="btn sm" onClick=${() => openModal('adjust', {})}>تسجيل تسوية نقدية</button><button className="btn ghost sm" onClick=${() => openModal('account', {})}><${Icon} n="plus" s=${15} />حساب جديد</button>` : null}` : null}<//>
    <div className="kpis">
      <${Kpi} label="إجمالي النقد المتاح" value=${G.sum(accts, (a) => a.balance)} tone="teal" sub="بنك + صندوق + عهد" active=${isOn('all')} onGo=${() => show('all')} />
      ${tKpi('bank', 'رصيد البنك')}
      ${tKpi('cash', 'رصيد الصندوق')}
      ${tKpi('custody', 'رصيد العهد الميدانية')}
      <${Kpi} label=${'التحويلات الأخيرة (' + RECENT_DAYS + ' يوماً)'} raw=${recentT.length} unit=${false} sub=${money0(G.sum(recentT, (t) => t.amount)) + ' ر.س — لا تغيّر إجمالي النقد'} active=${isOn('all', 'transfer', true)} onGo=${() => show('all', 'transfer', true)} />
      <${Kpi} label=${'التسويات النقدية الأخيرة (' + RECENT_DAYS + ' يوماً)'} raw=${recentA.length} unit=${false} tone=${recentA.length ? 'warn' : ''} sub=${'صافي ' + money0(G.sum(recentA, (a) => a.amount)) + ' ر.س'} active=${isOn('all', 'adjustment', true)} onGo=${() => show('all', 'adjustment', true)} />
    </div>
    <div className="panel">
      <div className="panel-h"><h2>الحسابات</h2><span className="sub">اضغط على الحساب لعرض كشف حركاته</span></div>
      <${Table} rows=${accts} onRow=${(r) => show(r.id)} foot=${html`<td colSpan="2">الإجمالي</td><td className="n"><${M} v=${G.sum(accts, (x) => x.opening)} /></td><td className="n"><${M} v=${G.sum(accts, (x) => x.inflow)} /></td><td className="n"><${M} v=${G.sum(accts, (x) => x.outflow)} /></td><td className="n strong"><${M} v=${G.sum(accts, (x) => x.balance)} /></td><td></td>`} cols=${[
        { key: 'name', label: 'اسم الحساب', render: (r) => html`<span className=${r.id === sel ? 'strong' : ''} style=${{ color: r.id === sel ? 'var(--primary)' : '' }}>${r.name}</span>` },
        { key: 'type', label: 'نوع الحساب', render: (r) => G.ACCOUNT_TYPES[r.type] },
        { key: 'opening', label: 'الرصيد الافتتاحي', n: true, render: (r) => html`<${M} v=${r.opening} />` },
        { key: 'inflow', label: 'المقبوضات', n: true, render: (r) => html`<${M} v=${r.inflow} cls="pos" />` },
        { key: 'outflow', label: 'المدفوعات', n: true, render: (r) => html`<${M} v=${r.outflow} cls="neg" />` },
        { key: 'balance', label: 'الرصيد الحالي', n: true, render: (r) => html`<span className="strong"><${M} v=${r.balance} /></span>` },
        { key: 'active', label: 'الحالة', render: (r) => html`<${Badge} c=${r.active !== false ? 'ok' : 'gray'}>${r.active !== false ? 'نشط' : 'موقوف'}<//>` }]} />
    </div>
    <div className="panel" id="acc-ledger">
        <div className="panel-h"><h2>كشف الحركات: ${selName}</h2><span className="sp"></span>
          <${Sel} label="الحساب المعروض في كشف الحركات" value=${sel} onChange=${(v2) => setSel(v2)} placeholder=${false} options=${[['all', 'كل الحسابات']].concat(Object.entries(G.ACCOUNT_TYPES).map(([k, l]) => ['type:' + k, 'كل: ' + l]), accts.map((x) => [x.id, x.name]))} />
          <${Sel} value=${kind} onChange=${setKind} placeholder="كل الحركات" options=${Object.entries(KIND_L)} /></div>
        ${rec ? html`<div className="panel-b tight"><div className="row small"><${Badge} c="blue" plain>آخر ${RECENT_DAYS} يوماً فقط<//><button className="btn ghost sm" onClick=${() => setRec(false)}>كل التواريخ</button></div></div>` : null}
        <${Table} rows=${ledger} maxH=${520} empty=${html`<${Empty} title="لا توجد حركات مطابقة" />`} cols=${[
          { key: 'date', label: 'التاريخ', render: (r) => html`<span className="num">${sd(r.date)}</span>` },
          { key: 'kind', label: 'نوع الحركة', render: (r) => html`<span className="small">${KIND_L[r.kind] || r.kind}</span>` },
          { key: 'desc', label: 'الوصف', render: (r) => html`<div>${r.desc}</div>${sel.indexOf(':') > 0 || sel === 'all' ? html`<div className="sub">${accName(s, r.accountId)}</div>` : null}` },
          { key: 'amount', label: 'المبلغ', n: true, render: (r) => html`<${M} v=${r.amount} cls=${r.amount >= 0 ? 'pos' : 'neg'} />` },
          { key: 'bal', label: 'الرصيد بعد الحركة', n: true, render: (r) => html`<${M} v=${r.bal} />` },
          { key: 'ref', label: 'المرجع', render: (r) => html`<span className="num small">${r.ref || '—'}</span>` },
          { key: 'rv', label: '', nosort: true, render: (r) => !r.reversal && (r.kind === 'transfer' || r.kind === 'adjustment') ? html`<${RevCell} coll=${r.kind === 'transfer' ? 'transfers' : 'adjustments'} r=${(s[r.kind === 'transfer' ? 'transfers' : 'adjustments'] || []).find((x) => x.id === r.id.split(':')[0])} />` : r.reversal ? html`<${Badge} c="gray" plain>قيد عكسي<//>` : null }]} />
        <div className="panel-b"><${JournalAdv} key=${sel} title=${'عرض متقدم — قيود ' + selName} match=${(j) => j.lines.some((l) => l.acc === '1110' && subIds.includes(l.sub))} sub="كل قيد يمس حساب «النقدية والبنوك والعهد» للحساب المختار. التحويل الداخلي يُظهر طرفين متساويين فلا يتغير إجمالي النقد." /></div>
    </div>
    <div className="grid g2">
        <${Panel} title="التدفقات النقدية" actions=${html`<${Seg} value=${pk} onChange=${setPk} options=${PERIODS.slice(0, 2).concat([['fy', 'السنة']])} />`}>
          <div className="kv"><span>المقبوضات</span><${M} v=${d.cin} /></div>
          <div className="kv"><span>المدفوعات</span><${M} v=${-d.cout} /></div>
          <div className="kv tot"><span>صافي التدفق</span><${M} v=${d.netFlow} /></div>
          <div className="hr"></div>
          <div className="kv"><span>تشغيلي</span><${M} v=${d.flows.operating} /></div>
          <div className="kv"><span>استثماري (أصول)</span><${M} v=${d.flows.investing} /></div>
          <div className="kv"><span>تمويلي (شركاء)</span><${M} v=${d.flows.financing} /></div>
          <div className="formula">التحويلات الداخلية مستبعدة من التدفقات.</div>
        <//>
        <${Panel} title="ضريبة القيمة المضافة" sub="أساس الاستحقاق" actions=${can('settings') && v.payable > 0 ? html`<button className="btn sm" onClick=${() => openModal('vat', {})}>تسجيل سداد</button>` : null}>
          ${!G.vatRegNow(s) ? html`<div className="note">المؤسسة غير مسجلة في الضريبة حالياً وفق سجل التسجيل الضريبي؛ الضريبة جزء من تكلفة المصروفات.</div>` : html`
          <div className="kv"><span>ضريبة المخرجات</span><${M} v=${v.output} /></div>
          <div className="kv"><span>ضريبة المدخلات القابلة للاسترداد</span><${M} v=${-v.input} /></div>
          <div className="kv"><span>المسدد للهيئة</span><${M} v=${-v.settled} /></div>
          <div className="kv tot"><span>صافي المستحق</span><${M} v=${v.payable} /></div>
          <div className="formula">لا تُعامل الضريبة كإيراد أو مصروف. تحقّق من فترات الإقرار ومتطلبات الفوترة الإلكترونية مع مختص.</div>`}
        <//>
    </div>
  <//>`;
}