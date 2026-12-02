/* ============================================================
   GRID X — التحليلات الإدارية والمالية (المرحلة صفر، قراءة فقط)
   - لا تُنشئ قيوداً ولا تعدّل البيانات ولا تغيّر أي معادلة في المحرك.
   - كل رقم مشتق من دوال المحرك القائمة: القيود الداخلية (G.journal)، الحركات النقدية (G.cashMovements)،
     الأرصدة (G.accountBalances)، ومصدر الرقم (G.explain).
   - لا يُفترض أي توزيع للمصروفات غير المربوطة بمشروع: تُعرض كما هي في بند مستقل.
   ============================================================ */
(function (root) {
  'use strict';
  const G = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.GX;
  const C = G.C, F = G.F, r2 = G.r2, inR = G.inRange;

  const SALARY_RE = /رواتب|أجور/;
  const isSalaryCat = (c) => SALARY_RE.test(c || '');
  const SHORT_CAT = 'عجز وفروقات نقدية';
  const pct = (a, b) => (b ? r2(a / b * 100) : null);
  const addC = (o, k, v) => { o[k] = (o[k] || 0) + v; };
  const fromCents = (o) => { const r = {}; Object.keys(o).forEach((k) => { if (o[k]) r[k] = F(o[k]); }); return r; };
  const expTotal = (e) => r2((Number(e.amount) || 0) + (Number(e.vat) || 0));
  const fmt = (x) => (Number(x) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const prLabel = (p) => (p ? p.code + ' — ' + p.name : '');

  /* ============================================================
     1) تقرير تكلفة المشاريع
     الإيراد = المستخلصات المعتمدة في الفترة قبل الضريبة − الاستقطاعات (الحسابان 4100 و4190) — الأساس نفسه لقائمة الدخل.
     المصروفات المباشرة = بنود المصروفات التشغيلية (5100) المربوطة بالمشروع في القيد.
     غير الموزعة = بنود 5100 بلا مشروع + العجز النقدي (5900). لا توزَّع على المشاريع.
     نتيجة المساهمة = الإيراد − المصروفات المباشرة. هامش المساهمة مبدئي ما دامت توجد تكاليف غير موزعة.
     الربح التشغيلي = مجموع نتائج المساهمة + إيراد غير مرتبط بمشروع + الإيرادات الأخرى − غير الموزعة، ويُطابق G.pnl.
     ============================================================ */
  function projectCost(s, from, to) {
    const J = G.journal(s).filter((j) => inR(j.date, from, to));
    const P = {};
    const blank = () => ({ rev: 0, ded: 0, direct: 0, salary: 0, capex: 0, byCat: {}, docs: {} });
    (s.projects || []).forEach((p) => { P[p.id] = blank(); });
    const orphan = blank();               // مشروع محذوف أو غير معروف (لا يحدث عادة)
    const un = { total: 0, salaries: 0, other: 0, shortage: 0, capex: 0, byCat: {}, rows: [] };
    let otherIncome = 0, revNoProj = 0;
    J.forEach((j) => j.lines.forEach((l) => {
      const net = C(l.dr) - C(l.cr);
      if (!net) return;
      const pid = l.projectId || null;
      const p = pid ? (P[pid] || orphan) : null;
      if (l.acc === '4100') { if (p) p.rev -= net; else revNoProj -= net; }
      else if (l.acc === '4190') { if (p) p.ded += net; else revNoProj -= net; }
      else if (l.acc === '4900') otherIncome -= net;
      else if (l.acc === '5100') {
        if (p) { p.direct += net; addC(p.byCat, l.cat || 'غير مصنف', net); if (isSalaryCat(l.cat)) p.salary += net; p.docs[j.src.id] = 1; }
        else {
          un.total += net; addC(un.byCat, l.cat || 'غير مصنف', net);
          if (isSalaryCat(l.cat)) un.salaries += net; else un.other += net;
          un.rows.push({ ref: j.src.no || j.no, date: j.date, desc: j.desc, cat: l.cat || 'غير مصنف', salary: isSalaryCat(l.cat), amount: F(net), page: 'expenses', focus: j.src.id });
        }
      } else if (l.acc === '5900') {
        un.total += net; un.shortage += net; addC(un.byCat, SHORT_CAT, net);
        un.rows.push({ ref: j.src.no || j.no, date: j.date, desc: j.desc, cat: SHORT_CAT, salary: false, amount: F(net), page: 'accounts', focus: null });
      } else if (l.acc === '1510') { if (p) p.capex += net; else un.capex += net; }
    }));
    // التحصيل النقدي لكل مشروع في الفترة (معلومة إضافية؛ ليس أساس الإيراد)
    const colProj = {};
    (s.collections || []).forEach((c) => { const x = (s.extracts || []).find((e) => e.id === c.extractId); colProj[c.id] = x ? x.projectId : null; });
    const collected = {};
    G.cashMovements(s, to).forEach((m) => {
      if (m.kind !== 'collection' || !inR(m.date, from, to)) return;
      const pid = colProj[String(m.id).replace(/:r$/, '')];
      if (pid) addC(collected, pid, C(m.amount));
    });
    const today = to || G.todayISO();
    const unTotal = F(un.total);
    const projects = (s.projects || []).map((pr) => {
      const p = P[pr.id];
      const revenue = F(p.rev - p.ded), direct = F(p.direct), contribution = F(p.rev - p.ded - p.direct);
      const pending = (s.expenses || []).filter((e) => e.projectId === pr.id && e.status === 'pending' && inR(e.date, from, to));
      const pendingAmt = G.sum(pending, expTotal);
      const submitted = (s.extracts || []).filter((x) => x.projectId === pr.id && x.status === 'submitted');
      const submittedAmt = G.sum(submitted, (x) => G.extractCalc(s, x, today).taxable);
      const limits = [];
      if (unTotal > 0) limits.push('توجد مصروفات غير موزعة على المشاريع في الفترة بقيمة ' + fmt(unTotal) + ' ر.س' + (un.salaries ? ' (منها رواتب وأجور ' + fmt(F(un.salaries)) + ')' : '') + ' لا يشملها الهامش.');
      if (!p.salary && (revenue || direct)) limits.push('لا توجد رواتب أو أجور مربوطة بهذا المشروع في الفترة.');
      if (pendingAmt > 0) limits.push('طلبات مصروف بانتظار الاعتماد مرتبطة بالمشروع (' + fmt(pendingAmt) + ' ر.س) لم تُحتسب.');
      if (submittedAmt > 0) limits.push('مستخلصات مرفوعة غير معتمدة (' + fmt(submittedAmt) + ' ر.س قبل الضريبة) لا تدخل الإيراد حتى تُعتمد.');
      if (p.capex) limits.push('مشتريات رأسمالية مرتبطة (' + fmt(F(p.capex)) + ' ر.س) خارج النتيجة، ولا يحتسب النظام إهلاكاً لها.');
      const costIncomplete = unTotal > 0 || (!p.salary && (revenue || direct));
      const marginStatus = revenue <= 0 ? 'none' : costIncomplete ? 'preliminary' : 'recorded';
      return { id: pr.id, code: pr.code, name: pr.name, status: pr.status, budget: pr.budget || null,
        grossRevenue: F(p.rev), deductions: F(p.ded), revenue, collected: F(collected[pr.id] || 0), direct, directSalary: F(p.salary), directByCat: fromCents(p.byCat),
        directDocs: Object.keys(p.docs).length, capex: F(p.capex), contribution, margin: revenue > 0 ? pct(contribution, revenue) : null, marginStatus,
        pendingAmt, submittedAmt, limits };
    });
    const pnl = G.pnl(s, from, to);
    const sumRev = G.sum(projects, (x) => x.revenue) + F(orphan.rev - orphan.ded) + F(revNoProj);
    const sumDirect = G.sum(projects, (x) => x.direct) + F(orphan.direct);
    const totals = {
      revenue: r2(sumRev), direct: r2(sumDirect), contribution: r2(sumRev - sumDirect), unallocated: unTotal,
      unallocatedSalaries: F(un.salaries), unallocatedOther: F(un.other), shortage: F(un.shortage), unallocatedCapex: F(un.capex),
      otherIncome: F(otherIncome), revenueNoProject: r2(F(revNoProj) + F(orphan.rev - orphan.ded)), directOrphan: F(orphan.direct)
    };
    totals.opProfit = r2(totals.contribution + totals.otherIncome - totals.unallocated);
    totals.opex = r2(totals.direct + totals.unallocated);
    totals.allocatedShare = pct(totals.direct, totals.opex);         // نسبة المصروفات التشغيلية المربوطة بمشاريع
    totals.companyMargin = pct(totals.opProfit, totals.revenue);
    const rec = { revenue: C(totals.revenue) === C(pnl.revenue), opex: C(totals.opex) === C(pnl.opex), opProfit: C(totals.opProfit) === C(pnl.opProfit) };
    rec.all = rec.revenue && rec.opex && rec.opProfit;
    un.rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const unallocated = { total: unTotal, salaries: F(un.salaries), other: F(un.other), shortage: F(un.shortage), capex: F(un.capex), byCat: fromCents(un.byCat), rows: un.rows };
    return { from, to, projects, unallocated, totals, pnl: { revenue: pnl.revenue, opex: pnl.opex, opProfit: pnl.opProfit, otherIncome: pnl.otherIncome, capex: pnl.capex }, reconciled: rec };
  }

  // مصدر رقم «المصروفات غير الموزعة» بصيغة G.explain نفسها (تعريف، طريقة حساب، عمليات، مطابقة)
  function explainUnallocated(s, from, to) {
    const pc = projectCost(s, from, to);
    const rows = pc.unallocated.rows.map((r) => ({ ref: r.ref, date: r.date, desc: r.desc + ' — ' + r.cat, amount: r.amount, page: r.page, focus: r.focus }));
    return { key: 'unallocated', title: 'المصروفات غير الموزعة على المشاريع', from, to, asOf: to,
      def: 'مصروفات تشغيلية معتمدة في الفترة غير مربوطة بأي مشروع، ومنها الرواتب والأجور والعجز النقدي. لا تُوزَّع آلياً على المشاريع، ولذلك هامش كل مشروع مبدئي ما دامت موجودة.',
      formula: 'مجموع بنود المصروفات التشغيلية (5100) بلا مشروع + العجز النقدي (5900) في قيود الفترة', total: pc.unallocated.total, rows,
      reconciled: C(G.sum(rows, (r) => r.amount)) === C(pc.unallocated.total), unavailable: null };
  }

  /* ============================================================
     2) الميزانية مقابل الفعلي
     - المشروع: الميزانية المسجلة في المشروع (ميزانية تكاليف لكامل مدته) مقابل الإنفاق الفعلي حتى تاريخ التقرير
       (تشغيلي 5100 + رأسمالي 1510 بالمشروع) — الأساس نفسه لاستهلاك الميزانية في G.projectStats.
     - التصنيف: لا يخزن النظام ميزانيات للتصنيفات؛ يُعرض الفعلي فقط ولا تُخترع ميزانية.
     - الشهر: الميزانية المرحلية تقدير خطي بعدد الأيام لميزانية كل مشروع له تاريخ بداية ونهاية، ومُعلَنة كتقدير.
     ============================================================ */
  const clampPct = (x) => Math.max(0, Math.min(100, x));
  function projectSpend(J, pid, from, to) {
    let op = 0, cap = 0;
    J.forEach((j) => { if (!inR(j.date, from, to)) return; j.lines.forEach((l) => { if (l.projectId !== pid) return; const net = C(l.dr) - C(l.cr); if (l.acc === '5100') op += net; else if (l.acc === '1510') cap += net; }); });
    return { op, cap, all: op + cap };
  }
  function monthsBetween(from, to) {
    const out = [];
    if (!from || !to || from > to) return out;
    let y = +from.slice(0, 4), m = +from.slice(5, 7);
    for (;;) {
      const key = y + '-' + String(m).padStart(2, '0');
      if (key > to.slice(0, 7)) break;
      const mStart = key + '-01';
      const mEnd = G.iso(new Date(y, m, 0));
      out.push({ key, from: mStart < from ? from : mStart, to: mEnd > to ? to : mEnd });
      m++; if (m > 12) { m = 1; y++; }
    }
    return out;
  }
  const overlapDays = (a1, a2, b1, b2) => { const s1 = a1 > b1 ? a1 : b1, e1 = a2 < b2 ? a2 : b2; return s1 > e1 ? 0 : G.daysBetween(s1, e1) + 1; };

  function budgetVsActual(s, from, to) {
    const asOf = to || G.todayISO();
    const J = G.journal(s);
    const byProject = (s.projects || []).map((pr) => {
      const budget = Number(pr.budget) > 0 ? r2(pr.budget) : null;
      const td = projectSpend(J, pr.id, null, asOf), pd = projectSpend(J, pr.id, from, to);
      const actual = F(td.all);
      const pending = G.sum((s.expenses || []).filter((e) => e.projectId === pr.id && e.status === 'pending'), expTotal);
      let elapsed = null;
      if (pr.start && pr.end && pr.end >= pr.start) elapsed = r2(clampPct((G.daysBetween(pr.start, asOf) + 1) / (G.daysBetween(pr.start, pr.end) + 1) * 100));
      const used = budget ? pct(actual, budget) : null;
      const variance = budget != null ? r2(budget - actual) : null;
      const overrun = budget != null && actual > budget ? r2(actual - budget) : 0;
      const overrunPct = budget != null && actual > budget ? pct(actual - budget, budget) : 0;
      let status = 'none';
      if (budget != null) status = actual > budget ? 'over' : used >= 90 ? 'near' : 'ok';
      // مؤشر تقديري (يفترض إنفاقاً متساوياً على مدة المشروع) — للمعلومة فقط، لا يُعد تجاوزاً
      const paceAhead = budget != null && status === 'ok' && elapsed != null && used > elapsed + 15;
      return { id: pr.id, code: pr.code, name: pr.name, start: pr.start || null, end: pr.end || null, budget, actual, actualOpex: F(td.op), actualCapex: F(td.cap),
        periodActual: F(pd.all), variance, used, elapsed, overrun, overrunPct, pending, status, paceAhead };
    });
    const withB = byProject.filter((p) => p.budget != null);
    const bT = G.sum(withB, (p) => p.budget), aT = G.sum(withB, (p) => p.actual);
    const totals = { budget: bT, actual: aT, variance: r2(bT - aT), overrun: G.sum(withB, (p) => p.overrun), overrunCount: withB.filter((p) => p.status === 'over').length,
      overrunPct: bT && aT > bT ? pct(aT - bT, bT) : 0, used: pct(aT, bT), noBudgetActual: G.sum(byProject.filter((p) => p.budget == null), (p) => p.actual), noBudgetCount: byProject.length - withB.length };

    // حسب التصنيف (الفترة): الفعلي فقط — موزع على المشاريع / غير موزع، والرأسمالي منفصل
    const cat = {};
    J.filter((j) => inR(j.date, from, to)).forEach((j) => j.lines.forEach((l) => {
      const net = C(l.dr) - C(l.cr); if (!net) return;
      let k = null, f = null;
      if (l.acc === '5100') { k = l.cat || 'غير مصنف'; f = l.projectId ? 'proj' : 'un'; }
      else if (l.acc === '5900') { k = SHORT_CAT; f = 'un'; }
      else if (l.acc === '1510') { k = l.cat || 'غير مصنف'; f = 'cap'; }
      if (!k) return;
      const o = cat[k] || (cat[k] = { proj: 0, un: 0, cap: 0, docs: {} });
      o[f] += net; o.docs[j.src.id] = 1;
    }));
    const pnl = G.pnl(s, from, to);
    const byCategory = Object.keys(cat).map((k) => { const o = cat[k]; const opex = F(o.proj + o.un);
      return { category: k, salary: isSalaryCat(k), budget: null, opex, allocated: F(o.proj), unallocated: F(o.un), capex: F(o.cap), docs: Object.keys(o.docs).length, share: pct(opex, pnl.opex) };
    }).sort((a, b) => b.opex - a.opex || b.capex - a.capex);

    // حسب الشهر
    const phased = byProject.filter((p) => p.budget != null && p.start && p.end && p.end >= p.start);
    const unphased = byProject.filter((p) => p.budget != null && !(p.start && p.end && p.end >= p.start)).map((p) => p.code);
    const byMonth = monthsBetween(from, to).map((mo) => {
      let bud = 0, act = 0, noB = 0;
      phased.forEach((p) => {
        const days = G.daysBetween(p.start, p.end) + 1;
        bud += Math.round(C(p.budget) * overlapDays(mo.from, mo.to, p.start, p.end) / days);
        act += projectSpend(J, p.id, mo.from, mo.to).all;
      });
      byProject.filter((p) => !phased.includes(p)).forEach((p) => { noB += projectSpend(J, p.id, mo.from, mo.to).all; });
      const pm = G.pnl(s, mo.from, mo.to);
      const pcm = projectCost(s, mo.from, mo.to);
      return { key: mo.key, from: mo.from, to: mo.to, phasedBudget: F(bud), projectActual: F(act), estDiff: F(bud - act), aboveEstimate: act > bud ? F(act - bud) : 0,
        otherProjects: F(noB), unallocated: pcm.unallocated.total, opex: pm.opex, capex: pm.capex };
    });
    // الأشهر الأولى الخالية تماماً (قبل بدء التشغيل) لا تُعرض؛ لا أثر لها على الإجماليات
    let trimmed = 0;
    while (byMonth.length > 1 && ['phasedBudget', 'projectActual', 'otherProjects', 'unallocated', 'opex', 'capex'].every((k) => !byMonth[0][k])) { byMonth.shift(); trimmed++; }
    const monthTotals = { phasedBudget: G.sum(byMonth, (m) => m.phasedBudget), projectActual: G.sum(byMonth, (m) => m.projectActual), estDiff: G.sum(byMonth, (m) => m.estDiff),
      aboveEstimate: G.sum(byMonth, (m) => m.aboveEstimate), otherProjects: G.sum(byMonth, (m) => m.otherProjects), unallocated: G.sum(byMonth, (m) => m.unallocated), opex: G.sum(byMonth, (m) => m.opex), capex: G.sum(byMonth, (m) => m.capex) };
    return { from, to, asOf, byProject, totals, byCategory, categoryTotals: { opex: G.sum(byCategory, (c) => c.opex), allocated: G.sum(byCategory, (c) => c.allocated), unallocated: G.sum(byCategory, (c) => c.unallocated), capex: G.sum(byCategory, (c) => c.capex) },
      byMonth, monthTotals, trimmed, unphased, categoryBudgetsAvailable: false,
      // الأعمدة التقديرية في العرض الشهري (ليست أرقاماً مسجلة في القيود)
      monthEstimateFields: ['phasedBudget', 'estDiff', 'aboveEstimate'] };
  }

  /* ============================================================
     3) العهد والاستهلاك
     - الاستهلاك من العهدة = سندات صرف قائمة من حساب من نوع «عهدة ميدانية» (بعد عكس الملغى) — لا يُحتسب الطلب قبل اعتماده وصرفه.
     - الطلب المعلّق لا يُعد عهدة مستلمة ولا مصروفاً مدفوعاً؛ يُعرض منفصلاً.
     - المعتمد غير المسدد التزام على المؤسسة وليس استهلاكاً من العهدة.
     - العهدة المستلمة لكل فني والمبالغ غير المسواة لكل فني لا تُثبت من البيانات الحالية: التمويل يُسجَّل تحويلاً إلى حساب العهدة
       دون تحديد الفني. على مستوى الحساب: الرصيد = ما في أيدي الفنيين ولم يُسوَّ بمستندات.
     ============================================================ */
  function custody(s, from, to) {
    const asOf = to || G.todayISO();
    const custAcc = (s.accounts || []).filter((a) => a.type === 'custody');
    const isCust = (id) => custAcc.some((a) => a.id === id);
    const mv = G.cashMovements(s, asOf);
    const bal = G.accountBalances(s, asOf);
    const payById = {}; (s.payments || []).forEach((p) => { payById[p.id] = p; });
    const expById = {}; (s.expenses || []).forEach((e) => { expById[e.id] = e; });
    const pendingAll = (s.expenses || []).filter((e) => e.status === 'pending');
    const accounts = custAcc.map((a) => {
      const m = mv.filter((x) => x.accountId === a.id);
      const opening = r2((Number(a.opening) || 0) + G.sum(m.filter((x) => from && x.date < from), (x) => x.amount));
      const inP = m.filter((x) => inR(x.date, from, to));
      const funded = G.sum(inP.filter((x) => x.kind === 'transfer' && x.amount > 0), (x) => x.amount);
      const returned = G.sum(inP.filter((x) => x.kind === 'transfer' && x.amount < 0), (x) => -x.amount);
      const spent = G.sum(inP.filter((x) => x.kind === 'payment'), (x) => -x.amount);
      const other = G.sum(inP.filter((x) => x.kind !== 'transfer' && x.kind !== 'payment'), (x) => x.amount);
      const closing = r2(opening + funded - returned - spent + other);
      const book = (bal.find((b) => b.id === a.id) || {}).balance;
      const pend = pendingAll.filter((e) => e.pendingPayment && e.pendingPayment.accountId === a.id);
      const pendingAmt = G.sum(pend, expTotal);
      return { id: a.id, name: a.name, active: a.active !== false, opening, funded, returned, spent, other, closing, book, reconciled: C(closing) === C(book),
        pendingCount: pend.length, pendingAmt, afterPending: r2(closing - pendingAmt) };
    });
    // الصرف من العهدة في الفترة، منسوباً إلى الفني صاحب الطلب إن وُجد
    const custPays = mv.filter((x) => x.kind === 'payment' && isCust(x.accountId) && inR(x.date, from, to)).map((x) => {
      const p = payById[String(x.id).replace(/:r$/, '')]; const e = p ? expById[p.expenseId] : null;
      return { m: x, p, e, by: e ? e.submittedBy || null : null };
    });
    const otherPays = mv.filter((x) => x.kind === 'payment' && !isCust(x.accountId) && inR(x.date, from, to)).map((x) => {
      const p = payById[String(x.id).replace(/:r$/, '')]; const e = p ? expById[p.expenseId] : null;
      return { m: x, by: e ? e.submittedBy || null : null };
    });
    const today = G.todayISO();
    const techList = (s.technicians || []).slice();
    // طلبات من معرّف فني غير موجود في السجل
    const known = new Set(techList.map((t) => t.id));
    (s.expenses || []).forEach((e) => { if (e.submittedBy && !known.has(e.submittedBy)) { known.add(e.submittedBy); techList.push({ id: e.submittedBy, name: 'فني غير مسجل (' + e.submittedBy + ')' }); } });
    const technicians = techList.map((t) => {
      const reqs = (s.expenses || []).filter((e) => e.submittedBy === t.id && inR(e.date, from, to));
      const by = (st) => reqs.filter((e) => e.status === st);
      const appr = by('approved'), pend = by('pending');
      const byCat = {}; appr.forEach((e) => addC(byCat, e.category || 'غير مصنف', C(expTotal(e))));
      const byProj = {}; appr.forEach((e) => { const pr = (s.projects || []).find((x) => x.id === e.projectId); addC(byProj, pr ? pr.code : 'بلا مشروع', C(expTotal(e))); });
      const paidCust = G.sum(custPays.filter((x) => x.by === t.id), (x) => -x.m.amount);
      const paidOther = G.sum(otherPays.filter((x) => x.by === t.id), (x) => -x.m.amount);
      const unpaid = G.sum(appr, (e) => G.expenseCalc(s, e).remaining);
      const oldest = pend.length ? Math.max.apply(null, pend.map((e) => G.daysBetween(e.date, today))) : null;
      const dates = reqs.map((e) => e.date).sort();
      return { id: t.id, name: t.name, title: t.title || '', requests: reqs.length, approvedCount: appr.length, pendingCount: pend.length, rejectedCount: by('rejected').length, cancelledCount: by('cancelled').length,
        approvedAmt: G.sum(appr, expTotal), pendingAmt: G.sum(pend, expTotal), rejectedAmt: G.sum(by('rejected'), expTotal), paidFromCustody: paidCust, paidOtherAccounts: paidOther, approvedUnpaid: unpaid,
        oldestPendingDays: oldest, lastDate: dates.length ? dates[dates.length - 1] : null, byCat: fromCents(byCat), byProject: fromCents(byProj),
        received: null, unsettled: null };
    });
    const unattributed = custPays.filter((x) => !x.by).map((x) => ({ ref: x.p ? x.p.no + (x.m.reversal ? ' (عكس)' : '') : x.m.id, date: x.m.date, desc: x.m.desc, amount: r2(-x.m.amount), page: 'expenses', focus: x.e ? x.e.id : null }));
    const totals = { funded: G.sum(accounts, (a) => a.funded), returned: G.sum(accounts, (a) => a.returned), spent: G.sum(accounts, (a) => a.spent), closing: G.sum(accounts, (a) => a.closing),
      pendingAmt: G.sum(accounts, (a) => a.pendingAmt), afterPending: G.sum(accounts, (a) => a.afterPending),
      techPaidFromCustody: G.sum(technicians, (t) => t.paidFromCustody), unattributed: G.sum(unattributed, (r) => r.amount),
      approvedAmt: G.sum(technicians, (t) => t.approvedAmt), pendingReqAmt: G.sum(technicians, (t) => t.pendingAmt), requests: technicians.reduce((a, t) => a + t.requests, 0) };
    // مطابقة: الصرف من العهدة = المنسوب للفنيين + غير المنسوب
    totals.spendReconciled = C(totals.spent) === C(r2(totals.techPaidFromCustody + totals.unattributed));
    totals.balanceReconciled = accounts.every((a) => a.reconciled);
    return { from, to, asOf, accounts, technicians, unattributed, totals,
      perTechReceivedProvable: false,
      perTechNote: 'العهدة المستلمة لكل فني والمبالغ غير المسواة لكل فني لا يمكن إثباتها من البيانات الحالية: تمويل العهدة يُسجَّل تحويلاً داخلياً إلى حساب العهدة دون تحديد الفني المستلم. الثابت هو رصيد كل حساب عهدة (ما لدى الفنيين ولم يُسوَّ بمستندات حتى تاريخ التقرير).',
      perTechFutureNote: 'استكمال هذا الجزء (العهدة المستلمة والرصيد الشخصي لكل فني) يتطلب في مرحلة لاحقة ربط كل تحويل إلى العهدة بالفني المستلم عند التسجيل. لا يُستنتج أي رقم شخصي قبل ذلك.' };
  }

  /* ============================================================
     4) لوحة التحليل المالي للإدارة — تجمع الأرقام من G.explain (مع المطابقة) ومن التقارير أعلاه
     ============================================================ */
  function management(s, from, to) {
    const asOf = to || G.todayISO();
    const ex = (k) => G.explain(s, k, from, to, asOf);
    const card = (key, label, e, note) => ({ key, label, value: e.total, reconciled: e.total == null ? null : !!e.reconciled, src: key, def: e.def, note: note || '' });
    const pc = projectCost(s, from, to);
    const bva = budgetVsActual(s, from, to);
    const cu = custody(s, from, to);
    const eu = explainUnallocated(s, from, to);
    const cards = [
      card('revenue', 'الإيرادات المعتمدة', ex('revenue'), 'مستخلصات معتمدة قبل الضريبة؛ ليست نقداً'),
      card('opex', 'المصروفات التشغيلية', ex('opex'), 'لا تشمل المشتريات الرأسمالية'),
      card('opProfit', 'الربح التشغيلي', ex('opProfit'), 'أساس الاستحقاق؛ لا يشمل الإهلاك'),
      card('cash', 'النقد المتاح الآن', ex('cash'), 'البنك والصندوق والعهد كما في ' + asOf),
      card('payables', 'الالتزامات القائمة', ex('payables'), 'موردون، شركاء، ضريبة، التزامات مجدولة'),
      card('near', 'الالتزامات القريبة', ex('near'), 'ما يستحق خلال الأفق المحدد في الإعدادات'),
      card('receivable', 'المستحق لنا من العميل', ex('receivable'), 'مستخلصات معتمدة غير محصلة'),
      Object.assign(card('unallocated', 'المصروفات غير الموزعة', eu, 'منها رواتب ' + fmt(pc.unallocated.salaries) + ' ر.س'), { local: true })
    ];
    const tb = G.trialBalance(s, asOf);
    const capexBook = G.accBal(tb, '1510');
    const quality = [];
    if (pc.unallocated.total > 0) quality.push({ sev: 'warn', text: 'نسبة المصروفات التشغيلية المربوطة بمشاريع ' + (pc.totals.allocatedShare == null ? '—' : pc.totals.allocatedShare.toFixed(1) + '%') + '؛ المتبقي (' + fmt(pc.unallocated.total) + ' ر.س، منها رواتب ' + fmt(pc.unallocated.salaries) + ') غير موزع، فهوامش المشاريع مبدئية.' });
    if (capexBook > 0) quality.push({ sev: 'warn', text: 'مشتريات رأسمالية مسجلة بقيمة ' + fmt(capexBook) + ' ر.س دون إهلاك؛ الربح التشغيلي لا يتضمن تكلفة استهلاكها.' });
    const pendN = (s.expenses || []).filter((e) => e.status === 'pending');
    if (pendN.length) quality.push({ sev: 'info', text: pendN.length + ' طلب مصروف بانتظار الاعتماد (' + fmt(G.sum(pendN, expTotal)) + ' ر.س) غير محتسبة في المصروفات.' });
    const subm = (s.extracts || []).filter((x) => x.status === 'submitted');
    if (subm.length) quality.push({ sev: 'info', text: subm.length + ' مستخلص مرفوع غير معتمد (' + fmt(G.sum(subm, (x) => G.extractCalc(s, x).taxable)) + ' ر.س قبل الضريبة) لا يدخل الإيراد.' });
    if (!pc.reconciled.all) quality.push({ sev: 'err', text: 'تقرير تكلفة المشاريع لا يطابق قائمة الدخل في الفترة. راجع فحص سلامة المنصة.' });
    const projects = pc.projects.map((p) => { const b = bva.byProject.find((x) => x.id === p.id) || {}; return Object.assign({}, p, { budgetUsed: b.used, budgetStatus: b.status, actualToDate: b.actual, elapsed: b.elapsed }); });
    return { from, to, asOf, cards, projects, totals: pc.totals, reconciled: pc.reconciled, quality, capexBook,
      custody: { closing: cu.totals.closing, pendingAmt: cu.totals.pendingAmt, afterPending: cu.totals.afterPending }, budget: bva.totals };
  }

  const api = { projectCost, explainUnallocated, budgetVsActual, custody, management, monthsBetween, isSalaryCat, SALARY_RE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GXA = api;
})(typeof window !== 'undefined' ? window : globalThis);
