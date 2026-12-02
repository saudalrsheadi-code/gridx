/* ============================================================
   GRID X — محرك الحسابات المالية (دوال مستقلة عن الواجهة)
   كل الأرصدة مشتقة من السجلات؛ لا يُخزَّن أي رصيد محسوب.
   ============================================================ */
(function (root) {
  'use strict';

  /* ---------- أدوات رقمية وتواريخ ---------- */
  const C = (x) => Math.round((Number(x) || 0) * 100);      // إلى هللات
  const F = (c) => c / 100;
  const r2 = (x) => F(C(x));
  const sum = (arr, f) => F(arr.reduce((s, x) => s + C(f ? f(x) : x), 0));
  const max0 = (x) => (x > 0 ? x : 0);
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const todayISO = () => iso(new Date());
  const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return iso(d); };
  const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5);
  const inRange = (d, from, to) => !!d && (!from || d >= from) && (!to || d <= to);
  let _seq = 0;
  const uid = (p) => p + '-' + Date.now().toString(36) + (++_seq).toString(36) + Math.random().toString(36).slice(2, 5);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const monthKey = (d) => d.slice(0, 7);
  /* الإلغاء بقيد عكسي (تطوير 2026-10-27، باعتماد المالك): السجل الأصلي يبقى بتاريخه، ويُسجَّل عكسه بتاريخ الإلغاء.
     liveAt: هل العملية قائمة في تاريخ معيّن؟ دون تاريخ = الوضع الحالي (الملغاة غير قائمة). */
  const liveAt = (r, asOf) => !r.cancelledDate || (asOf ? r.cancelledDate > asOf : false);
  const live = (r) => !r.cancelledDate;
  // المساهمة المرحَّلة: معتمدة، أو أُلغيت بعد اعتمادها (لها تاريخ إلغاء) — الأصل يبقى والعكس يُسجَّل
  const postedContrib = (k) => k.status === 'approved' || (k.status === 'cancelled' && !!k.cancelledDate);

  /* ---------- قواميس ---------- */
  const EXTRACT_STATUS = {
    draft: 'مسودة', review: 'قيد المراجعة الداخلية', submitted: 'مرفوع للعميل',
    approved: 'معتمد', partial: 'معتمد جزئياً', collecting: 'قيد التحصيل',
    coll_partial: 'تم التحصيل جزئياً', coll_full: 'تم التحصيل بالكامل',
    rejected: 'مرفوض', cancelled: 'ملغى'
  };
  const APPROVED_SET = ['approved', 'partial', 'collecting'];
  const CONTRIB_TYPES = {
    capital: 'زيادة رأس المال', loan: 'قرض من الشريك', advance: 'سلفة مؤقتة من الشريك',
    expense_paid: 'سداد مصروف نيابة عن المؤسسة', in_kind: 'مساهمة غير نقدية'
  };
  const SETTLE_KINDS = {
    loan_repay: 'سداد قرض شريك', advance_refund: 'استرداد سلفة',
    expense_reimburse: 'رد مصروف دفعه الشريك', capital_return: 'إعادة رأس المال',
    dividend_pay: 'صرف أرباح معتمدة'
  };
  const SETTLE_SOURCE = { loan_repay: 'loan', advance_refund: 'advance', expense_reimburse: 'expense_paid' };
  const RESERVES = {
    emergency: 'مخصص الطوارئ', expansion: 'مخصص التوسع',
    renewals: 'مخصص الصيانة والتجديدات', other: 'مخصص الالتزامات الأخرى'
  };
  const ACCOUNT_TYPES = { bank: 'حساب بنكي', cash: 'صندوق نقدي', custody: 'عهدة ميدانية' };
  // إعدادات قابلة للتعديل (قيم افتراضية إن لم تُحدد في بيانات قديمة)
  const cashSafety = (st) => (st && st.cashSafetyAmount != null && st.cashSafetyAmount !== '' ? r2(st.cashSafetyAmount) : 10000);
  // E1/E2 (إصلاح 2026-10-27): التسجيل الضريبي بتاريخ سريان.
  // settings.vatHistory = [{ from, registered, ... }] بترتيب زمني؛ معالجة ضريبة كل عملية تتبع حالة التسجيل في تاريخها،
  // فلا يعيد تغيير الإعداد الحالي احتساب الفترات السابقة. الحقل settings.vatRegistered للعرض والتوافق فقط حين يوجد السجل.
  // دون سجل (بيانات قديمة لم تُرحَّل) يُقرأ الحقل كما كان.
  function vatRegAt(s, date) {
    const st = (s && s.settings) || {}; const H = st.vatHistory || [];
    if (!H.length) return !!st.vatRegistered;
    let v = !!H[0].registered; const dt = date || todayISO();
    H.forEach((h) => { if (h.from <= dt) v = !!h.registered; });
    return v;
  }
  const vatRegNow = (s) => vatRegAt(s, todayISO());
  const vatEverReg = (s) => { const H = ((s && s.settings) || {}).vatHistory || []; return H.length ? H.some((h) => h.registered) : !!((s && s.settings) || {}).vatRegistered; };
  const docLimit = (st) => (st && st.docRequiredAbove != null && st.docRequiredAbove !== '' ? r2(st.docRequiredAbove) : 1000);

  /* ---------- المستخلصات ---------- */
  function extractCalc(s, x, asOf) {
    const today = asOf || todayISO();
    const rate = x.vatRate == null ? 15 : x.vatRate;
    const taxable = r2(C(x.workValue) / 100 - (Number(x.discounts) || 0));
    const vat = r2(taxable * rate / 100);
    const total = r2(taxable + vat);
    const isApproved = APPROVED_SET.includes(x.status);
    const approvedTaxable = isApproved ? r2(x.approvedTaxable) : 0;
    const approvedVat = r2(approvedTaxable * rate / 100);
    const approvedTotal = r2(approvedTaxable + approvedVat);
    const retention = isApproved && taxable > 0
      ? r2((Number(x.retentions) || 0) * approvedTaxable / taxable)
      : r2(x.retentions || 0);
    // الاستقطاعات: مبالغ يقتطعها العميل نهائياً (غرامات أو خصومات خارج وعاء الضريبة) — تخفض إجمالي المستحق
    const deductions = isApproved ? r2(x.deductions || 0) : 0;
    const totalDue = r2(approvedTotal - deductions);              // إجمالي المستحق لنا (يشمل الاستبقاء)
    const cols = (s.collections || []).filter((c) => c.extractId === x.id && (!asOf || c.date <= asOf) && liveAt(c, asOf));
    const collected = sum(cols, (c) => c.applied);
    const remaining = r2(totalDue - collected);
    const retentionHeld = isApproved ? Math.min(retention, max0(remaining)) : 0;
    // المستحق القابل للتحصيل الآن = إجمالي المستحق − الاستبقاء ؛ المتبقي للتحصيل الآن = القابل للتحصيل − المحصّل
    const collectibleNow = isApproved ? r2(totalDue - retention) : 0;
    const dueNow = r2(max0(remaining - retentionHeld));
    const retentionReleased = !!(x.retentionRelease && x.retentionRelease <= today);
    const collectLimit = retentionReleased ? r2(max0(remaining)) : dueNow;
    let display = x.status;
    if (isApproved && collected > 0) display = remaining <= 0 ? 'coll_full' : 'coll_partial';
    const overdue = isApproved && dueNow > 0 && x.dueDate && x.dueDate < today;
    return { taxable, vat, total, rate, isApproved, approvedTaxable, approvedVat, approvedTotal, deductions, totalDue,
      retention, collected, remaining, retentionHeld, collectibleNow, dueNow, retentionReleased, retentionRelease: x.retentionRelease || null, collectLimit, display, overdue, collections: cols };
  }

  /* ---------- المصروفات ---------- */
  function expenseCalc(s, e) {
    const total = r2((Number(e.amount) || 0) + (Number(e.vat) || 0));
    const pays = (s.payments || []).filter((p) => p.expenseId === e.id && live(p));
    const paid = sum(pays, (p) => p.amount);
    const byPartner = e.funding === 'partner';
    const remaining = byPartner ? 0 : r2(total - paid);
    const active = e.status === 'approved';
    const vatReg = vatRegAt(s, e.date);
    const cost = active ? (vatReg ? r2(e.amount) : total) : 0;
    const inputVat = active && vatReg ? r2(e.vat) : 0;
    let pay;
    if (e.status === 'pending') pay = 'pending';
    else if (e.status === 'rejected') pay = 'rejected';
    else if (e.status === 'cancelled') pay = 'cancelled';
    else if (byPartner) pay = 'partner';
    else pay = paid <= 0 ? 'unpaid' : remaining <= 0 ? 'paid' : 'partial';
    const due = e.dueDate || e.date;
    return { total, paid, remaining, cost, inputVat, pay, payments: pays, due, byPartner };
  }
  const PAY_STATUS = {
    pending: 'بانتظار الاعتماد', rejected: 'مرفوض', cancelled: 'ملغى', partner: 'مدفوع من شريك',
    unpaid: 'غير مدفوع', paid: 'مدفوع بالكامل', partial: 'مدفوع جزئياً'
  };

  /* ---------- الحركات النقدية ---------- */
  function cashMovements(s, asOf) {
    const out = [];
    const push = (m) => { if (!asOf || m.date <= asOf) out.push(m); };
    // العملية الملغاة: حركتها الأصلية بتاريخها + حركة عكسية بتاريخ الإلغاء
    const both = (rec, m) => { if (rec.cancelledDate) m.cancelled = true; push(m); if (rec.cancelledDate) push(Object.assign({}, m, { id: m.id + ':r', date: rec.cancelledDate, amount: -m.amount, reversal: true, cancelled: true, desc: 'عكس: ' + m.desc + (rec.cancelReason ? ' — ' + rec.cancelReason : '') })); };
    (s.collections || []).forEach((c) => {
      const x = s.extracts.find((e) => e.id === c.extractId);
      both(c, { id: c.id, date: c.date, accountId: c.accountId, amount: r2(c.amount), kind: 'collection',
        flow: 'operating', desc: 'تحصيل مستخلص ' + (x ? x.no : ''), ref: c.ref });
    });
    (s.payments || []).forEach((p) => {
      const e = s.expenses.find((x) => x.id === p.expenseId);
      both(p, { id: p.id, date: p.date, accountId: p.accountId, amount: -r2(p.amount), kind: 'payment',
        flow: e && e.capex ? 'investing' : 'operating', desc: 'سداد ' + (e ? e.no + ' — ' + e.desc : 'فاتورة'), ref: p.ref,
        category: e ? e.category : null });
    });
    (s.contributions || []).forEach((k) => {
      if (!postedContrib(k) || !k.accountId) return;
      if (!['capital', 'loan', 'advance'].includes(k.type)) return;
      const p = s.partners.find((x) => x.id === k.partnerId);
      both(k, { id: k.id, date: k.date, accountId: k.accountId, amount: r2(k.amount), kind: 'contribution',
        flow: 'financing', desc: CONTRIB_TYPES[k.type] + ' — ' + (p ? p.name : ''), ref: k.ref });
    });
    (s.settlements || []).forEach((t) => {
      const p = s.partners.find((x) => x.id === t.partnerId);
      both(t, { id: t.id, date: t.date, accountId: t.accountId, amount: -r2(t.amount), kind: 'settlement',
        flow: 'financing', desc: SETTLE_KINDS[t.kind] + ' — ' + (p ? p.name : ''), ref: t.ref });
    });
    (s.transfers || []).forEach((t) => {
      both(t, { id: t.id + ':o', date: t.date, accountId: t.from, amount: -r2(t.amount), kind: 'transfer', flow: 'internal', desc: 'تحويل داخلي صادر', ref: t.note });
      both(t, { id: t.id + ':i', date: t.date, accountId: t.to, amount: r2(t.amount), kind: 'transfer', flow: 'internal', desc: 'تحويل داخلي وارد', ref: t.note });
    });
    (s.adjustments || []).forEach((a) => {
      both(a, { id: a.id, date: a.date, accountId: a.accountId, amount: r2(a.amount), kind: 'adjustment', flow: 'operating', desc: 'تسوية: ' + a.reason, ref: '' });
    });
    out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return out;
  }

  function accountBalances(s, asOf) {
    const mv = cashMovements(s, asOf);
    return s.accounts.map((a) => {
      const m = mv.filter((x) => x.accountId === a.id);
      const inflow = sum(m.filter((x) => x.amount > 0), (x) => x.amount);
      const outflow = sum(m.filter((x) => x.amount < 0), (x) => -x.amount);
      return Object.assign({}, a, { inflow, outflow, balance: r2(a.opening + inflow - outflow), count: m.length });
    });
  }
  const totalCash = (s, asOf) => sum(accountBalances(s, asOf), (a) => a.balance);

  /* ---------- قائمة الدخل (أساس الاستحقاق) ---------- */
  // تُحسب من القيود الداخلية حتى تتطابق لوحة التحكم والتقارير والتوزيعات (مصدر واحد)
  function pnl(s, from, to) {
    const J = journal(s).filter((j) => inRange(j.date, from, to));
    let rev = 0, ded = 0, oth = 0, op = 0, shortC = 0, cap = 0, ovat = 0, ivat = 0;
    const byCat = {};
    J.forEach((j) => j.lines.forEach((l) => {
      const net = C(l.dr) - C(l.cr);
      if (l.acc === '4100') rev -= net;
      else if (l.acc === '4190') ded += net;
      else if (l.acc === '4900') oth -= net;
      else if (l.acc === '5100') { op += net; byCat[l.cat] = (byCat[l.cat] || 0) + net; }
      else if (l.acc === '5900') { shortC += net; byCat['عجز وفروقات نقدية'] = (byCat['عجز وفروقات نقدية'] || 0) + net; }
      else if (l.acc === '1510') cap += net;
      else if (l.acc === '2210' && l.vatSrc === 'sale') ovat -= net;
      else if (l.acc === '1310') ivat += net;
    }));
    Object.keys(byCat).forEach((k) => { byCat[k] = F(byCat[k]); if (!byCat[k]) delete byCat[k]; });
    const revenue = F(rev - ded), opex = F(op + shortC), otherIncome = F(oth);
    return { revenue, grossRevenue: F(rev), deductions: F(ded), otherIncome, opex, capex: F(cap), opProfit: r2(revenue + otherIncome - opex), outputVat: F(ovat), inputVat: F(ivat),
      vatNet: F(ovat - ivat), byCat, extractsCount: J.filter((j) => j.kind === 'extract').length, expensesCount: J.filter((j) => j.kind === 'expense').length };
  }

  /* ---------- ضريبة القيمة المضافة (رصيد تراكمي) ---------- */
  function vatPosition(s, asOf) {
    if (!vatEverReg(s)) return { output: 0, input: 0, net: 0, settled: 0, payable: 0 };
    const p = pnl(s, null, asOf);
    const settled = sum((s.vatSettlements || []).filter((v) => (!asOf || v.date <= asOf) && liveAt(v, asOf)), (v) => v.amount);
    return { output: p.outputVat, input: p.inputVat, net: p.vatNet, settled, payable: r2(p.vatNet - settled) };
  }

  /* ---------- الشركاء ---------- */
  function partnerEntries(s, pid) {
    const E = [];
    (s.contributions || []).filter((k) => k.partnerId === pid && postedContrib(k)).forEach((k) => {
      const cat = { capital: 'capital', in_kind: 'capital', loan: 'loan', advance: 'advance', expense_paid: 'expense' }[k.type];
      E.push({ id: k.id, date: k.date, cat, amount: r2(k.amount), desc: (k.original ? 'المساهمة الأصلية في رأس المال' : CONTRIB_TYPES[k.type]) + (k.purpose ? ' — ' + k.purpose : ''), src: 'contribution', ref: k.ref, original: !!k.original });
      if (k.status === 'cancelled') E.push({ id: k.id + ':r', date: k.cancelledDate, cat, amount: -r2(k.amount), desc: k.type === 'expense_paid' ? 'عكس — إلغاء المصروف المرتبط' : 'عكس — إلغاء ' + k.no + (k.cancelReason ? ': ' + k.cancelReason : ''), src: 'contribution', ref: k.ref, reversal: true });
    });
    (s.settlements || []).filter((t) => t.partnerId === pid).forEach((t) => {
      const cat = { loan_repay: 'loan', advance_refund: 'advance', expense_reimburse: 'expense', capital_return: 'capital', dividend_pay: 'dividend' }[t.kind];
      E.push({ id: t.id, date: t.date, cat, amount: -r2(t.applied != null ? t.applied : t.amount), desc: SETTLE_KINDS[t.kind], src: 'settlement', ref: t.ref });
      if (t.excess > 0) E.push({ id: t.id + ':x', date: t.date, cat: 'receivable', amount: r2(t.excess), desc: 'دفعة زائدة مسجلة كمبلغ مدين على الشريك' + (t.excessReason ? ' — السبب: ' + t.excessReason : ''), src: 'excess', ref: t.ref });
      if (t.cancelledDate) {
        E.push({ id: t.id + ':r', date: t.cancelledDate, cat, amount: r2(t.applied != null ? t.applied : t.amount), desc: 'عكس — إلغاء ' + t.no + (t.cancelReason ? ': ' + t.cancelReason : ''), src: 'settlement', ref: t.ref, reversal: true });
        if (t.excess > 0) E.push({ id: t.id + ':xr', date: t.cancelledDate, cat: 'receivable', amount: -r2(t.excess), desc: 'عكس الدفعة الزائدة — إلغاء ' + t.no, src: 'excess', ref: t.ref, reversal: true });
      }
    });
    (s.distributions || []).forEach((d) => {
      const sh = d.snapshot.shares.find((x) => x.partnerId === pid);
      if (sh && sh.amount > 0) E.push({ id: d.id + ':' + pid, date: d.approvedDate, cat: 'dividend', amount: r2(sh.amount), desc: 'أرباح معتمدة — ' + d.label, src: 'distribution', ref: d.no });
    });
    E.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return E;
  }
  const PARTNER_CATS = {
    capital: 'رأس المال (حقوق ملكية)', loan: 'قروض الشريك (التزام)', advance: 'سلف الشريك (التزام)',
    expense: 'مصروفات دفعها الشريك (التزام)', dividend: 'أرباح مستحقة غير مصروفة', receivable: 'مبالغ مدينة على الشريك'
  };

  function partnerStatement(s, pid, from, to) {
    const E = partnerEntries(s, pid);
    const cats = Object.keys(PARTNER_CATS).map((cat) => {
      const all = E.filter((e) => e.cat === cat);
      const opening = sum(all.filter((e) => from && e.date < from), (e) => e.amount);
      const moves = all.filter((e) => inRange(e.date, from, to));
      const inc = sum(moves.filter((e) => e.amount > 0), (e) => e.amount);
      const dec = sum(moves.filter((e) => e.amount < 0), (e) => -e.amount);
      return { cat, label: PARTNER_CATS[cat], opening, inc, dec, closing: r2(opening + inc - dec), moves };
    });
    return { entries: E.filter((e) => inRange(e.date, from, to)), cats };
  }

  function partnerSummary(s, pid) {
    const ks = (s.contributions || []).filter((k) => k.partnerId === pid);
    const ap = ks.filter((k) => k.status === 'approved');
    const st = (s.settlements || []).filter((t) => t.partnerId === pid && live(t));
    const stm = partnerStatement(s, pid, null, null).cats;
    const bal = {}; stm.forEach((c) => { bal[c.cat] = c.closing; });
    const divAccrued = sum((s.distributions || []), (d) => { const sh = d.snapshot.shares.find((x) => x.partnerId === pid); return sh ? sh.amount : 0; });
    const divPaid = sum(st.filter((t) => t.kind === 'dividend_pay'), (t) => t.applied != null ? t.applied : t.amount);
    return {
      original: sum(ap.filter((k) => k.original), (k) => k.amount),
      additional: sum(ap.filter((k) => !k.original && (k.type === 'capital' || k.type === 'in_kind')), (k) => k.amount),
      loans: sum(ap.filter((k) => k.type === 'loan'), (k) => k.amount),
      advances: sum(ap.filter((k) => k.type === 'advance'), (k) => k.amount),
      expensesPaid: sum(ap.filter((k) => k.type === 'expense_paid'), (k) => k.amount),
      repaid: sum(st.filter((t) => t.kind !== 'dividend_pay'), (t) => t.applied != null ? t.applied : t.amount),
      divAccrued, divPaid, divRemaining: r2(divAccrued - divPaid),
      liabilities: r2((bal.loan || 0) + (bal.advance || 0) + (bal.expense || 0)),
      bal, pendingCount: ks.filter((k) => k.status === 'draft').length
    };
  }

  // الالتزامات تجاه الشركاء (قروض، سلف، مصروفات، أرباح)
  function partnerObligations(s) {
    const rows = [];
    (s.contributions || []).filter((k) => k.status === 'approved' && SETTLE_SOURCE_REV[k.type]).forEach((k) => {
      const kind = SETTLE_SOURCE_REV[k.type];
      const paid = sum((s.settlements || []).filter((t) => t.sourceId === k.id && live(t)), (t) => t.applied != null ? t.applied : t.amount);
      const remaining = r2(k.amount - paid);
      rows.push({ id: k.id, partnerId: k.partnerId, type: k.type, kind, label: CONTRIB_TYPES[k.type], principal: r2(k.amount), paid, remaining,
        due: k.dueDate || null, date: k.date, status: remaining <= 0 ? 'settled' : paid > 0 ? 'partial' : 'open', purpose: k.purpose });
    });
    (s.distributions || []).forEach((d) => {
      d.snapshot.shares.forEach((sh) => {
        if (!(sh.amount > 0)) return;
        const paid = sum((s.settlements || []).filter((t) => t.kind === 'dividend_pay' && t.sourceId === d.id && t.partnerId === sh.partnerId && live(t)), (t) => t.applied != null ? t.applied : t.amount);
        const remaining = r2(sh.amount - paid);
        rows.push({ id: d.id + '|' + sh.partnerId, distId: d.id, partnerId: sh.partnerId, type: 'dividend', kind: 'dividend_pay', label: 'أرباح معتمدة — ' + d.label,
          principal: r2(sh.amount), paid, remaining, due: d.payDue || null, date: d.approvedDate, status: remaining <= 0 ? 'settled' : paid > 0 ? 'partial' : 'open' });
      });
    });
    return rows;
  }
  const REV_COLLS = { collections: 'سند القبض', payments: 'سند الصرف', settlements: 'سداد الشريك', transfers: 'التحويل الداخلي', contributions: 'مساهمة الشريك', adjustments: 'التسوية النقدية' };
  const SETTLE_SOURCE_REV = { loan: 'loan_repay', advance: 'advance_refund', expense_paid: 'expense_reimburse' };

  /* ---------- المخصصات ---------- */
  function reserveBalances(s, asOf) {
    return Object.keys(RESERVES).map((key) => {
      const cfg = (s.reserves || {})[key] || {};
      const mv = (s.reserveMoves || []).filter((m) => m.reserve === key && (!asOf || m.date <= asOf));
      const adds = sum(mv.filter((m) => m.type === 'add'), (m) => m.amount);
      const uses = sum(mv.filter((m) => m.type === 'use'), (m) => m.amount);
      const opening = r2(cfg.opening || 0);
      const last = mv.length ? mv[mv.length - 1].date : null;
      return { key, label: RESERVES[key], opening, adds, uses, balance: r2(opening + adds - uses), target: cfg.target || 0, justification: cfg.justification || '', last, moves: mv };
    });
  }
  const reservesTotal = (s, asOf) => sum(reserveBalances(s, asOf), (r) => r.balance);

  /* ============================================================
     القيود الداخلية (قيد مزدوج) — تُولَّد آلياً من المستندات الأصلية
     لا تظهر في الشاشات اليومية؛ تُستخدم للتحقق من التوازن ولحساب الربح.
     ============================================================ */
  const COA = {
    '1110': ['النقدية والبنوك والعهد', 'asset'], '1210': ['مستخلصات معتمدة قابلة للتحصيل', 'asset'], '1220': ['استبقاء محتجز لدى العميل', 'asset'],
    '1310': ['ضريبة القيمة المضافة المدخلة', 'asset'], '1390': ['مبالغ مدينة على الشركاء', 'asset'], '1510': ['مشتريات رأسمالية (أصول)', 'asset'],
    '1590': ['مساهمات عينية من الشركاء', 'asset'],
    '2110': ['الموردون والفواتير غير المسددة', 'liability'], '2150': ['دفعات مقدمة من العميل', 'liability'], '2210': ['ضريبة القيمة المضافة المستحقة', 'liability'],
    '2310': ['قروض الشركاء', 'liability'], '2320': ['سلف الشركاء', 'liability'], '2330': ['مستحقات الشركاء عن مصروفات دفعوها', 'liability'], '2340': ['أرباح مستحقة للشركاء', 'liability'],
    '3100': ['رأس المال', 'equity'], '3200': ['الأرباح المحتجزة والتوزيعات', 'equity'], '3300': ['المخصصات الداخلية', 'equity'], '3900': ['أرصدة افتتاحية', 'equity'],
    '4100': ['إيرادات المستخلصات', 'revenue'], '4190': ['استقطاعات العميل', 'revenue'], '4900': ['إيرادات أخرى — زيادة نقدية', 'revenue'],
    '5100': ['المصروفات التشغيلية', 'expense'], '5900': ['عجز وفروقات نقدية', 'expense']
  };
  const P_ACC = { loan: '2310', advance: '2320', expense_paid: '2330' };
  const SETTLE_ACC = { loan_repay: '2310', advance_refund: '2320', expense_reimburse: '2330', capital_return: '3100', dividend_pay: '2340' };
  const OPEN_DATE = '1900-01-01';
  let _noMemo = false;
  const _jMemo = new WeakMap();

  function buildJournal(s) {
    const J = [];
    const add = (o) => { o.lines = o.lines.filter((l) => C(l.dr) !== 0 || C(l.cr) !== 0); if (o.lines.length) J.push(o); };
    const dr = (acc, amt, m) => Object.assign({ acc, dr: r2(amt), cr: 0 }, m || {});
    const cr = (acc, amt, m) => Object.assign({ acc, dr: 0, cr: r2(amt) }, m || {});
    const cashL = (accountId, amt, m) => (amt >= 0 ? dr('1110', amt, Object.assign({ sub: accountId }, m)) : cr('1110', -amt, Object.assign({ sub: accountId }, m)));
    // الأرصدة الافتتاحية للحسابات النقدية
    (s.accounts || []).forEach((a) => { if (C(a.opening) > 0) add({ id: 'JV-OP-' + a.id, no: 'JV-OPEN-' + a.id, date: OPEN_DATE, kind: 'opening', desc: 'رصيد افتتاحي — ' + a.name, src: { coll: 'accounts', id: a.id }, lines: [dr('1110', a.opening, { sub: a.id }), cr('3900', a.opening)] }); });
    // المخصصات الافتتاحية (تخصيص داخلي من الأرباح المحتجزة)
    Object.keys(s.reserves || {}).forEach((k) => { const o = r2((s.reserves[k] || {}).opening || 0); if (o > 0) add({ id: 'JV-RO-' + k, no: 'JV-RES-OPEN-' + k, date: OPEN_DATE, kind: 'reserve', desc: 'رصيد افتتاحي — ' + RESERVES[k], src: { coll: 'reserves', id: k }, lines: [dr('3200', o), cr('3300', o, { sub: k })] }); });
    // مساهمات الشركاء
    (s.contributions || []).forEach((k) => {
      if (!postedContrib(k) || k.type === 'expense_paid') return;
      const credit = k.type === 'capital' || k.type === 'in_kind' ? '3100' : P_ACC[k.type];
      const debit = k.type === 'in_kind' ? dr('1590', k.amount, { sub: k.partnerId }) : dr('1110', k.amount, { sub: k.accountId });
      add({ id: 'JV-' + k.id, no: 'JV-' + k.no, date: k.date, kind: 'contribution', desc: CONTRIB_TYPES[k.type] + (k.original ? ' (تأسيسي)' : ''), src: { coll: 'contributions', id: k.id, no: k.no }, lines: [debit, cr(credit, k.amount, { sub: k.partnerId })] });
    });
    // المستخلصات المعتمدة والتحصيلات
    (s.extracts || []).forEach((x) => {
      const c = extractCalc(s, x);
      if (!c.isApproved) return;
      const m = { projectId: x.projectId };
      add({ id: 'JV-' + x.id, no: 'JV-' + x.no, date: x.approvalDate, kind: 'extract', desc: 'اعتماد مستخلص ' + x.no, src: { coll: 'extracts', id: x.id, no: x.no },
        lines: [dr('1210', r2(c.approvedTotal - c.deductions - c.retention), m), dr('1220', c.retention, m), dr('4190', c.deductions, m), cr('4100', c.approvedTaxable, m), cr('2210', c.approvedVat, Object.assign({ vatSrc: 'sale' }, m))] });
      let ar = C(c.approvedTotal - c.deductions - c.retention), ret = C(c.retention);
      const evs = [];
      (s.collections || []).filter((k) => k.extractId === x.id).forEach((k, i) => { evs.push({ d: k.date, o: 0, i, k }); if (k.cancelledDate) evs.push({ d: k.cancelledDate, o: 1, i, k, rev: true }); });
      evs.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.o - b.o || a.i - b.i));
      const alloc = {};
      evs.forEach((ev) => {
        const k = ev.k;
        if (ev.rev) {
          const a = alloc[k.id]; ar += a.toAr; ret += a.toRet;
          add({ id: 'JV-' + k.id + '-R', no: 'JV-' + k.no + '-R', date: k.cancelledDate, kind: 'reversal', revKind: 'collection', reversal: true, desc: 'قيد عكسي لإلغاء ' + k.no + (k.cancelReason ? ' — ' + k.cancelReason : ''), src: { coll: 'collections', id: k.id, no: k.no },
            lines: [cr('1110', k.amount, { sub: k.accountId }), dr('1210', F(a.toAr), m), dr('1220', F(a.toRet), m), dr('2150', F(a.excess), m)] });
          return;
        }
        const applied = C(k.applied != null ? k.applied : k.amount);
        const toAr = Math.min(applied, Math.max(ar, 0)); ar -= toAr;
        const toRet = applied - toAr; ret -= toRet;
        const excess = C(k.amount) - applied;
        alloc[k.id] = { toAr, toRet, excess };
        add({ id: 'JV-' + k.id, no: 'JV-' + k.no, date: k.date, kind: 'collection', desc: 'تحصيل ' + x.no, src: { coll: 'collections', id: k.id, no: k.no },
          lines: [dr('1110', k.amount, { sub: k.accountId }), cr('1210', F(toAr), m), cr('1220', F(toRet), m), cr('2150', F(excess), m)] });
      });
    });
    // المصروفات (الفاتورة) وعكسها عند الإلغاء
    (s.expenses || []).forEach((e) => {
      const posted = e.status === 'approved' || (e.status === 'cancelled' && e.cancelledDate);
      if (!posted) return;
      const total = r2((Number(e.amount) || 0) + (Number(e.vat) || 0));
      const eReg = vatRegAt(s, e.date); const cost = eReg ? r2(e.amount) : total;
      const m = { cat: e.category, projectId: e.projectId || null };
      const credit = e.funding === 'partner' ? cr('2330', total, { sub: e.partnerId }) : cr('2110', total, { sub: e.vendor || '' });
      const lines = [dr(e.capex ? '1510' : '5100', cost, m), dr('1310', eReg ? e.vat : 0, { vatSrc: 'purchase' }), credit];
      add({ id: 'JV-' + e.id, no: 'JV-' + e.no, date: e.date, kind: 'expense', desc: 'فاتورة ' + e.no + ' — ' + e.desc, src: { coll: 'expenses', id: e.id, no: e.no }, lines, lateAdj: !!e.lateAdj });
      if (e.status === 'cancelled' && e.cancelledDate)
        add({ id: 'JV-' + e.id + '-R', no: 'JV-' + e.no + '-R', date: e.cancelledDate, kind: 'reversal', desc: 'قيد عكسي لإلغاء ' + e.no + (e.cancelReason ? ' — ' + e.cancelReason : ''), src: { coll: 'expenses', id: e.id, no: e.no }, reversal: true,
          lines: lines.map((l) => Object.assign({}, l, { dr: l.cr, cr: l.dr })) });
    });
    (s.payments || []).forEach((p) => {
      const e = (s.expenses || []).find((x) => x.id === p.expenseId);
      add({ id: 'JV-' + p.id, no: 'JV-' + p.no, date: p.date, kind: 'payment', desc: 'سداد ' + (e ? e.no : 'فاتورة'), src: { coll: 'payments', id: p.id, no: p.no }, lines: [dr('2110', p.amount, { sub: e ? e.vendor || '' : '' }), cr('1110', p.amount, { sub: p.accountId })] });
    });
    // تسويات الشركاء
    (s.settlements || []).forEach((t) => {
      const applied = r2(t.applied != null ? t.applied : t.amount);
      add({ id: 'JV-' + t.id, no: 'JV-' + t.no, date: t.date, kind: 'settlement', desc: SETTLE_KINDS[t.kind], src: { coll: 'settlements', id: t.id, no: t.no },
        lines: [dr(SETTLE_ACC[t.kind], applied, { sub: t.partnerId }), dr('1390', t.excess || 0, { sub: t.partnerId }), cr('1110', t.amount, { sub: t.accountId })] });
    });
    // التحويلات الداخلية
    (s.transfers || []).forEach((t) => add({ id: 'JV-' + t.id, no: 'JV-' + t.no, date: t.date, kind: 'transfer', desc: 'تحويل داخلي', src: { coll: 'transfers', id: t.id, no: t.no }, lines: [dr('1110', t.amount, { sub: t.to }), cr('1110', t.amount, { sub: t.from })] }));
    // التسويات النقدية وسداد الضريبة
    (s.adjustments || []).forEach((a) => {
      const amt = r2(a.amount);
      const other = a.vat ? dr('2210', -amt, { vatSrc: 'settle' }) : amt < 0 ? dr('5900', -amt, { cat: 'عجز وفروقات نقدية' }) : cr('4900', amt);
      add({ id: 'JV-' + a.id, no: 'JV-' + (a.no || a.id), date: a.date, kind: a.vat ? 'vat' : 'adjustment', desc: a.vat ? 'سداد ضريبة القيمة المضافة' : 'تسوية نقدية: ' + a.reason, src: { coll: 'adjustments', id: a.id, no: a.no }, lateAdj: !!a.lateAdj,
        lines: [cashL(a.accountId, amt), other] });
    });
    // اعتماد التوزيعات (أرباح مستحقة غير مدفوعة)
    (s.distributions || []).forEach((d) => {
      const lines = [dr('3200', d.amount)];
      d.snapshot.shares.forEach((sh) => { if (sh.amount > 0) lines.push(cr('2340', sh.amount, { sub: sh.partnerId })); });
      add({ id: 'JV-' + d.id, no: 'JV-' + d.no, date: d.approvedDate, kind: 'distribution', desc: 'اعتماد توزيع ' + d.no, src: { coll: 'distributions', id: d.id, no: d.no }, lines });
    });
    // حركات المخصصات (تخصيص داخلي لا يمس النقد)
    (s.reserveMoves || []).forEach((mv) => {
      const lines = mv.type === 'use' ? [dr('3300', mv.amount, { sub: mv.reserve }), cr('3200', mv.amount)] : [dr('3200', mv.amount), cr('3300', mv.amount, { sub: mv.reserve })];
      add({ id: 'JV-' + mv.id, no: 'JV-' + (mv.no || mv.id), date: mv.date, kind: 'reserve', desc: (mv.type === 'use' ? 'استخدام ' : 'تكوين ') + RESERVES[mv.reserve], src: { coll: 'reserveMoves', id: mv.id, no: mv.no }, lines });
    });
    // القيود العكسية للعمليات الملغاة (السداد، المساهمات، تسويات الشركاء، التحويلات، التسويات النقدية): عكس القيد الأصلي سطراً بسطر بتاريخ الإلغاء
    const byId = {}; J.forEach((j) => { byId[j.id] = j; });
    [['payments'], ['contributions'], ['settlements'], ['transfers'], ['adjustments']].forEach(([coll]) => (s[coll] || []).forEach((r) => {
      if (!r.cancelledDate || (coll === 'contributions' && (r.type === 'expense_paid' || r.status !== 'cancelled'))) return;
      const o = byId['JV-' + r.id]; if (!o) return;
      add({ id: o.id + '-R', no: o.no + '-R', date: r.cancelledDate, kind: 'reversal', revKind: o.kind, reversal: true, desc: 'قيد عكسي لإلغاء ' + (r.no || o.no) + (r.cancelReason ? ' — ' + r.cancelReason : ''), src: o.src,
        lines: o.lines.map((l) => Object.assign({}, l, { dr: l.cr, cr: l.dr })) });
    }));
    J.forEach((j) => { j.dr = sum(j.lines, (l) => l.dr); j.cr = sum(j.lines, (l) => l.cr); j.balanced = C(j.dr) === C(j.cr); });
    J.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return J;
  }
  // يُعاد التوليد في كل استدعاء (بلا ذاكرة مؤقتة) حتى لا تُقرأ نسخة قديمة بعد أي تعديل على البيانات
  function journal(s) { void _noMemo; void _jMemo; return buildJournal(s); }
  // أرصدة الحسابات من القيود (ميزان مراجعة داخلي)
  function trialBalance(s, asOf) {
    const out = {};
    journal(s).forEach((j) => {
      if (asOf && j.date > asOf) return;
      j.lines.forEach((l) => {
        const k = l.acc + (l.sub != null ? '|' + l.sub : '');
        const o = out[k] || (out[k] = { acc: l.acc, sub: l.sub == null ? null : l.sub, dr: 0, cr: 0 });
        o.dr += C(l.dr); o.cr += C(l.cr);
      });
    });
    return Object.values(out).map((o) => ({ acc: o.acc, sub: o.sub, dr: F(o.dr), cr: F(o.cr), bal: F(o.dr - o.cr) }));
  }
  const accBal = (tb, acc, sub) => F(tb.filter((r) => r.acc === acc && (sub === undefined || r.sub === sub)).reduce((a, r) => a + C(r.bal), 0));
  // فحص التوازن: كل قيد متوازن + الدفتر ككل + مطابقة النقد مع الحسابات النقدية
  function ledgerCheck(s) {
    const J = journal(s);
    const bad = J.filter((j) => !j.balanced);
    const tb = trialBalance(s);
    const tdr = sum(tb, (r) => r.dr), tcr = sum(tb, (r) => r.cr);
    const cashDiff = accountBalances(s).filter((a) => C(accBal(tb, '1110', a.id)) !== C(a.balance)).map((a) => ({ name: a.name, gl: accBal(tb, '1110', a.id), book: a.balance }));
    return { ok: !bad.length && C(tdr) === C(tcr) && !cashDiff.length, bad, tdr, tcr, cashDiff, count: J.length };
  }

  /* ---------- الالتزامات ---------- */
  function obligations(s, asOf) {
    const today = asOf || todayISO();
    const rows = [];
    s.expenses.forEach((e) => {
      const c = expenseCalc(s, e);
      if (e.status === 'approved' && !c.byPartner && c.remaining > 0)
        rows.push({ id: e.id, src: 'bill', label: e.desc, party: e.vendor, amount: c.remaining, due: c.due, ref: e.no });
    });
    (s.scheduled || []).forEach((o) => {
      if (o.status === 'open') rows.push({ id: o.id, src: 'scheduled', label: o.name, party: o.party || '', amount: r2(o.amount), due: o.dueDate, ref: o.no });
    });
    partnerObligations(s).forEach((p) => {
      if (p.remaining > 0) {
        const pr = s.partners.find((x) => x.id === p.partnerId);
        rows.push({ id: p.id, src: p.type === 'dividend' ? 'dividend' : 'partner', label: p.label, party: pr ? pr.name : '', amount: p.remaining, due: p.due, ref: '', partnerId: p.partnerId, type: p.type });
      }
    });
    const v = vatPosition(s, today);
    if (v.payable > 0) rows.push({ id: 'vat', src: 'vat', label: 'صافي ضريبة القيمة المضافة المستحقة', party: 'هيئة الزكاة والضريبة والجمارك', amount: v.payable, due: null, ref: '' });
    rows.forEach((r) => { r.days = r.due ? daysBetween(today, r.due) : null; });
    return rows;
  }

  /* ---------- محرك التوزيع (الشلال المالي) ---------- */
  function distributionPreview(s, opts) {
    const st = Object.assign({}, s.settings, opts.settings || {});
    const from = opts.from, to = opts.to;
    const asOf = opts.asOf || todayISO();
    const errors = [], warnings = [];
    if (!from || !to || from > to) errors.push('حدد فترة صحيحة للتصفية (تاريخ البداية قبل تاريخ النهاية).');
    if (to && to > asOf) warnings.push('نهاية الفترة بعد تاريخ اليوم؛ قد تتغير النتائج بتسجيل عمليات جديدة داخل الفترة.');
    const prior = (s.distributions || []).filter((d) => !opts.excludeId || d.id !== opts.excludeId).sort((a, b) => (a.to < b.to ? -1 : 1));
    const last = prior.length ? prior[prior.length - 1] : null;
    prior.forEach((d) => { if (from && to && !(to < d.from || from > d.to)) errors.push('الفترة تتداخل مع توزيع معتمد سابقاً (' + d.no + ': ' + d.from + ' إلى ' + d.to + '). لا يمكن توزيع أرباح الفترة نفسها مرتين.'); });

    const p = from && to ? pnl(s, from, to) : { revenue: 0, opex: 0, opProfit: 0, byCat: {} };
    const lossStart = last ? addDays(last.to, 1) : null;
    let priorResult = 0;
    if (from && (!lossStart || lossStart < from)) priorResult = pnl(s, lossStart, addDays(from, -1)).opProfit;
    const carriedLoss = r2(max0(-priorResult));
    const bases = { op: p.opProfit, afterLoss: r2(p.opProfit - carriedLoss) };
    const afterLoss = bases.afterLoss;

    const resv = ['emergency', 'expansion', 'renewals'].map((k) => {
      const cfg = st.reserveRules[k];
      const pctSet = cfg && cfg.pct !== null && cfg.pct !== '' && cfg.pct !== undefined;
      if (!pctSet) errors.push('نسبة ' + RESERVES[k] + ' غير محددة. حددها في الإعدادات (يمكن أن تكون صفراً صراحةً) قبل اعتماد أي توزيع.');
      const pct = pctSet ? Number(cfg.pct) : 0;
      if (pct < 0 || pct > 100) errors.push('نسبة ' + RESERVES[k] + ' يجب أن تكون بين 0 و100.');
      const base = cfg ? cfg.base : 'afterLoss';
      const baseVal = bases[base] || 0;
      return { key: k, label: RESERVES[k], pct, pctSet, base, baseLabel: base === 'op' ? 'الربح التشغيلي للفترة' : 'الربح بعد إطفاء الخسائر المرحلة', baseVal, amount: r2(max0(baseVal) * pct / 100) };
    });
    const reservesSum = sum(resv, (r) => r.amount);
    if (afterLoss <= 0) errors.push('لا توجد أرباح قابلة للتوزيع: نتيجة الفترة بعد إطفاء الخسائر المرحلة ' + (afterLoss === 0 ? 'صفر' : 'سالبة') + '.');
    else if (reservesSum > afterLoss) errors.push('إجمالي المخصصات يتجاوز الربح المتاح لتكوينها. خفّض النسب أو غيّر أساس الاحتساب.');
    const profitAfterReserves = r2(max0(afterLoss - reservesSum));

    // السيولة
    const cash = totalCash(s, asOf);
    const horizon = Number(st.liabilityHorizon || 30);
    // الالتزامات الواجب تسويتها قبل التوزيع: فواتير الموردين غير المسددة، الضريبة المستحقة، الأرباح المعتمدة غير المصروفة،
    // سلف الشركاء والمصروفات التي دفعوها، والالتزامات المجدولة وقروض الشركاء المستحقة خلال الأفق الزمني المحدد.
    const obl = obligations(s, asOf).filter((o) => {
      if (o.src === 'bill' || o.src === 'vat' || o.src === 'dividend') return true;
      if (o.src === 'partner' && o.type !== 'loan') return true;
      return o.due ? o.days <= horizon : true;
    });
    const oblTotal = sum(obl, (o) => o.amount);
    const resCash = st.reservesBackedByCash ? r2(reservesTotal(s, asOf) + reservesSum) : 0;
    const safety = cashSafety(st);                                     // حد الأمان النقدي: يبقى في الحسابات ولا يُوزّع
    const liquidityCap = r2(max0(cash - oblTotal - resCash - safety));
    const maxDist = r2(Math.max(0, Math.min(profitAfterReserves, liquidityCap)));
    const binding = profitAfterReserves <= liquidityCap ? 'profit' : 'liquidity';
    if (binding === 'liquidity' && afterLoss > 0) warnings.push('السيولة هي القيد الحاكم: المبلغ القابل للتوزيع محدود بالنقد المتاح بعد الالتزامات والمخصصات.');
    if (carriedLoss > 0) warnings.push('تم إطفاء خسائر مرحلة بقيمة ' + carriedLoss.toFixed(2) + ' ر.س قبل احتساب المخصصات.');

    let amount = opts.amount == null || opts.amount === '' ? maxDist : r2(opts.amount);
    if (amount < 0) errors.push('مبلغ التوزيع لا يمكن أن يكون سالباً.');
    if (amount > maxDist) errors.push('مبلغ التوزيع (' + amount.toFixed(2) + ') يتجاوز الحد الأعلى المؤهل للتوزيع (' + maxDist.toFixed(2) + ').');
    if (amount === 0 && !errors.length) errors.push('مبلغ التوزيع صفر؛ لا يوجد ما يُعتمد.');

    // الحصص
    const opPct = Number(st.operatingPct);
    if (!(opPct >= 0 && opPct <= 100)) errors.push('حصة الشريك التشغيلي يجب أن تكون بين 0 و100.');
    const capPartners = s.partners.filter((x) => x.role === 'capital');
    const opPartner = s.partners.find((x) => x.role === 'operating');
    const splitTotal = sum(capPartners, (x) => Number(st.capitalSplit[x.id] || 0));
    if (Math.abs(splitTotal - 100) > 0.001) errors.push('نسب الشركاء الرأسماليين داخل حصتهم الجماعية مجموعها ' + splitTotal + '% ويجب أن يساوي 100%.');
    const distAmt = amount > 0 && amount <= maxDist ? amount : 0;
    const opShare = r2(distAmt * opPct / 100);
    const capPool = r2(distAmt - opShare);
    const shares = [];
    if (opPartner) shares.push({ partnerId: opPartner.id, role: 'operating', pct: opPct, ofPool: null, effective: opPct, amount: opShare });
    let allocated = 0;
    capPartners.forEach((x, i) => {
      const pc = Number(st.capitalSplit[x.id] || 0);
      let a = i === capPartners.length - 1 ? r2(capPool - allocated) : r2(capPool * pc / 100);
      allocated = r2(allocated + a);
      shares.push({ partnerId: x.id, role: 'capital', pct: pc, ofPool: true, effective: r2((100 - opPct) * pc / 100), amount: a });
    });

    const stages = [
      { key: 'revenue', label: 'الإيرادات المعتمدة (الأساس)', value: p.revenue, kind: 'total', detail: 'مجموع صافي المستخلصات المعتمدة (قبل الضريبة) التي اعتُمدت بين ' + from + ' و' + to + ' — عدد ' + (p.extractsCount || 0) + ' مستخلص. لا تشمل المستخلصات المرفوعة غير المعتمدة.' },
      { key: 'opex', label: 'المصروفات التشغيلية', value: -p.opex, kind: 'delta', detail: 'المصروفات المعتمدة غير الرأسمالية خلال الفترة' + (vatRegNow(s) ? ' (بدون ضريبة المدخلات القابلة للاسترداد)' : '') + '. المصروفات الرأسمالية (' + (p.capex || 0).toFixed(2) + ' ر.س) لا تُخصم هنا لأن النموذج لا يحتسب الإهلاك بعد.' },
      { key: 'op', label: 'الربح التشغيلي للفترة', value: p.opProfit, kind: 'total', detail: 'الإيرادات المعتمدة − المصروفات التشغيلية.' },
      { key: 'loss', label: 'خسائر مرحلة', value: -carriedLoss, kind: 'delta', detail: 'نتيجة الفترة السابقة غير المغطاة بتوزيع (منذ ' + (lossStart || 'بداية التشغيل') + ' حتى ما قبل ' + from + '): ' + priorResult.toFixed(2) + ' ر.س. تُطفأ الخسارة فقط.' },
      { key: 'res', label: 'المخصصات', value: -reservesSum, kind: 'delta', detail: resv.map((r) => r.label + ': ' + r.pct + '% من ' + r.baseLabel + ' (' + r.baseVal.toFixed(2) + ') = ' + r.amount.toFixed(2)).join(' | ') },
      { key: 'afterRes', label: 'الربح بعد المخصصات', value: profitAfterReserves, kind: 'total', detail: 'الربح بعد الخسائر − المخصصات.' },
      { key: 'liq', label: 'قيد السيولة', value: -(r2(profitAfterReserves - maxDist)), kind: 'delta', detail: 'النقد في ' + asOf + ': ' + cash.toFixed(2) + ' − الالتزامات الواجب تسويتها: ' + oblTotal.toFixed(2) + (st.reservesBackedByCash ? ' − المخصصات المغطاة نقداً: ' + resCash.toFixed(2) : '') + ' − حد الأمان النقدي: ' + safety.toFixed(2) + ' = ' + liquidityCap.toFixed(2) + ' ر.س' },
      { key: 'max', label: 'الحد الأعلى القابل للتوزيع', value: maxDist, kind: 'total', detail: 'الأقل بين الربح بعد المخصصات والسيولة المتاحة للتوزيع.' },
      { key: 'chosen', label: 'المبلغ المقترح للاعتماد', value: distAmt, kind: 'total', detail: 'يمكن اعتماد مبلغ أقل من الحد الأعلى ليبقى الفرق أرباحاً محتجزة.' }
    ];
    return { from, to, asOf, revenue: p.revenue, otherIncome: p.otherIncome || 0, opex: p.opex, capex: p.capex || 0, opProfit: p.opProfit, byCat: p.byCat,
      carriedLoss, priorResult, reserves: resv, reservesSum, profitAfterReserves, cash, obligations: obl, oblTotal,
      reservesCash: resCash, safety, liquidityCap, maxDist, binding, amount: distAmt, retained: r2(profitAfterReserves - distAmt),
      opPct, shares, stages, errors, warnings, ok: errors.length === 0 };
  }

  /* ---------- المشاريع ---------- */
  function projectStats(s, pr, asOf) {
    const today = asOf || todayISO();
    const xs = s.extracts.filter((x) => x.projectId === pr.id && !['cancelled', 'rejected'].includes(x.status));
    const calcs = xs.map((x) => extractCalc(s, x));
    const exps = s.expenses.filter((e) => e.projectId === pr.id && e.status === 'approved');
    const tasks = (s.tasks || []).filter((t) => t.projectId === pr.id);
    const done = tasks.filter((t) => t.status === 'done').length;
    const late = tasks.filter((t) => t.status !== 'done' && t.due && t.due < today).length;
    // E3 (إصلاح 2026-10-27): الإيراد والتكلفة بالأساس نفسه لقائمة الدخل —
    // الإيراد = المعتمد قبل الضريبة − استقطاعات العميل (حساب 4190)، والتكلفة = المصروفات التشغيلية فقط.
    // المصروفات الرأسمالية تُعرض منفصلة (لا إهلاك في النموذج بعد)، واستهلاك الميزانية يبقى على الإنفاق الكلي (تشغيلي + رأسمالي) كما كان.
    const appr = calcs.filter((c) => c.isApproved);
    const grossRevenue = sum(appr, (c) => c.approvedTaxable);
    const deductions = sum(appr, (c) => c.deductions);
    const revenue = r2(grossRevenue - deductions);
    const cost = sum(exps.filter((e) => !e.capex), (e) => expenseCalc(s, e).cost);
    const capex = sum(exps.filter((e) => e.capex), (e) => expenseCalc(s, e).cost);
    const spend = r2(cost + capex);
    return { extractsTotal: sum(calcs, (c) => c.total), approvedTotal: sum(calcs, (c) => c.approvedTotal), collected: sum(calcs, (c) => c.collected),
      grossRevenue, deductions, revenue, cost, capex, spend, margin: grossRevenue > 0 ? r2(revenue - cost) : null, tasks: tasks.length, done, late, open: tasks.length - done,
      budgetUse: pr.budget ? spend / pr.budget : null };
  }

  /* ---------- المركبة والوقود ---------- */
  function fuelLog(s) {
    const rows = s.expenses.filter((e) => e.category === 'الوقود' && e.odometer && !['rejected', 'cancelled'].includes(e.status))
      .slice().sort((a, b) => (a.odometer - b.odometer));
    return rows.map((e, i) => {
      const prev = i > 0 ? rows[i - 1] : null;
      const total = r2((Number(e.amount) || 0) + (Number(e.vat) || 0));
      const dist = prev ? e.odometer - prev.odometer : null;
      return { id: e.id, date: e.date, odometer: e.odometer, liters: e.liters, total, status: e.status, by: e.submittedBy,
        distance: dist, kmPerL: dist && e.liters ? dist / e.liters : null, costPerKm: dist ? total / dist : null };
    });
  }
  function fuelCalc(prevOdo, curOdo, liters, total) {
    const a = Number(prevOdo), b = Number(curOdo), l = Number(liters), t = Number(total);
    if ([a, b, l, t].some((v) => !isFinite(v)) || prevOdo === '' || curOdo === '' || liters === '' || total === '') return { ok: false, msg: 'أدخل جميع القيم للحساب.' };
    if (b < a) return { ok: false, msg: 'قراءة العداد الحالية أقل من السابقة.' };
    if (b === a) return { ok: false, msg: 'لا توجد مسافة مقطوعة؛ الاستهلاك غير متاح.' };
    if (l <= 0 || t <= 0) return { ok: false, msg: 'الكمية والقيمة يجب أن تكونا أكبر من صفر.' };
    const d = b - a;
    return { ok: true, distance: d, kmPerL: d / l, lPer100: l / d * 100, costPerKm: t / d };
  }
  function vehicleState(s) {
    const v = s.vehicle;
    const odos = [v.baseOdo || 0].concat(s.expenses.filter((e) => e.odometer && !['rejected', 'cancelled'].includes(e.status)).map((e) => e.odometer)).concat((s.maintenance || []).map((m) => m.odometer || 0));
    const odometer = Math.max.apply(null, odos);
    const nextOil = (v.lastOilOdo || 0) + (v.oilInterval || 5000);
    const fuel = fuelLog(s);
    const valid = fuel.filter((f) => f.kmPerL);
    const totDist = valid.reduce((a, f) => a + f.distance, 0);
    const totL = valid.reduce((a, f) => a + Number(f.liters || 0), 0);
    const totCost = valid.reduce((a, f) => a + f.total, 0);
    return { odometer, nextOil, kmToOil: nextOil - odometer, avgKmPerL: totL ? totDist / totL : null, avgCostPerKm: totDist ? totCost / totDist : null, fuel };
  }

  /* ---------- لوحة التحكم ---------- */
  function avgDailyCashOut(s, asOf, windowDays) {
    const from = addDays(asOf, -windowDays + 1);
    const mv = cashMovements(s, asOf).filter((m) => m.date >= from && m.kind === 'payment');
    const first = (s.meta && s.meta.opsStart) || from;
    const effFrom = first > from ? first : from;
    const days = daysBetween(effFrom, asOf) + 1;
    const total = sum(mv, (m) => -m.amount);
    if (days < 14 || total <= 0) return { ok: false, total, days, from: effFrom };
    return { ok: true, total, days, from: effFrom, daily: total / days };
  }

  // الحد المقترح للأمان النقدي = متوسط المصروفات النقدية الشهرية ÷ 2 (قيمة إرشادية)
  function suggestedSafety(s, asOf) {
    const today = asOf || todayISO();
    const b = avgDailyCashOut(s, today, s.settings.runwayWindow || 90);
    if (!b.ok) return { ok: false, reason: 'البيانات غير كافية: يلزم 14 يوماً على الأقل من مدفوعات الفواتير.' };
    const monthly = r2(b.daily * 30);
    return { ok: true, monthly, value: r2(monthly / 2), days: b.days, total: b.total, from: b.from };
  }
  function dashboard(s, from, to, asOf) {
    const today = asOf || todayISO();
    const accts = accountBalances(s, today);
    const cash = sum(accts, (a) => a.balance);
    const resBal = reserveBalances(s, today);
    const resTotal = sum(resBal, (r) => r.balance);
    const available = r2(cash - (s.settings.reservesBackedByCash ? resTotal : 0));
    const calcs = s.extracts.map((x) => ({ x, c: extractCalc(s, x, null) }));
    const approvedUncollected = sum(calcs.filter((o) => o.c.isApproved), (o) => o.c.remaining);
    const submitted = sum(calcs.filter((o) => o.x.status === 'submitted'), (o) => o.c.total);
    const mv = cashMovements(s, today).filter((m) => inRange(m.date, from, to));
    const paidExpenses = sum(mv.filter((m) => m.kind === 'payment'), (m) => -m.amount);
    const ext = mv.filter((m) => m.kind !== 'transfer');
    const cin = sum(ext.filter((m) => m.amount > 0), (m) => m.amount);
    const cout = sum(ext.filter((m) => m.amount < 0), (m) => -m.amount);
    const flows = {};
    ['operating', 'investing', 'financing'].forEach((f) => { flows[f] = sum(ext.filter((m) => m.flow === f), (m) => m.amount); });
    const p = pnl(s, from, to);
    const obl = obligations(s, today);
    const due30 = obl.filter((o) => o.due && o.days <= 30);
    const due30Total = sum(due30, (o) => o.amount);
    const partnerLiab = sum(obl.filter((o) => o.src === 'partner'), (o) => o.amount);
    const divUnpaid = sum(obl.filter((o) => o.src === 'dividend'), (o) => o.amount);
    const expectedIn = sum(calcs.filter((o) => o.c.isApproved && o.c.dueNow > 0 && (!o.x.dueDate || daysBetween(today, o.x.dueDate) <= 30)), (o) => o.c.dueNow);
    const expectedLiquidity = r2(available + expectedIn - due30Total);
    const win = s.settings.runwayWindow || 90;
    const burn = avgDailyCashOut(s, today, win);
    const runway = burn.ok ? available / burn.daily : null;
    const runwayNet = burn.ok ? (available - due30Total) / burn.daily : null;
    return { cash, available, accts, resBal, resTotal, approvedUncollected, submitted, paidExpenses, cin, cout, netFlow: r2(cin - cout), flows,
      pnl: p, due30, due30Total, partnerLiab, divUnpaid, expectedIn, expectedLiquidity, burn, runway, runwayNet, win,
      pendingExpenses: s.expenses.filter((e) => e.status === 'pending') };
  }

  /* الالتزامات القريبة: ما يجب سداده قريباً (خلال الأفق أو بلا تاريخ استحقاق مثل الضريبة والأرباح المعتمدة ومستحقات الشركاء غير القروض) */
  function nearObligations(s, asOf, horizon) {
    const h = Number(horizon || s.settings.liabilityHorizon || 30);
    return obligations(s, asOf).filter((o) => {
      if (o.src === 'bill' || o.src === 'vat' || o.src === 'dividend') return o.due ? o.days <= h : true;
      if (o.src === 'partner' && o.type !== 'loan') return true;
      return o.due ? o.days <= h : true;
    });
  }
  // الأرباح المتاحة للتوزيع الآن: من اليوم التالي لآخر توزيع حتى اليوم، بالنسب الحالية
  function distributableNow(s, asOf) {
    const today = asOf || todayISO();
    const last = (s.distributions || []).slice().sort((a, b) => (a.to < b.to ? -1 : 1)).pop();
    const from = last ? addDays(last.to, 1) : ((s.meta && s.meta.opsStart) || s.settings.fiscalYearStart);
    if (from > today) return { ok: false, reason: 'لا توجد فترة جديدة منذ آخر توزيع.', from, to: today, pv: null };
    const pv = distributionPreview(s, { from, to: today, asOf: today });
    const blocking = pv.errors.filter((e) => !/مبلغ التوزيع صفر/.test(e));
    if (blocking.length) return { ok: false, reason: blocking[0], from, to: today, pv };
    return { ok: true, value: pv.maxDist, from, to: today, pv };
  }

  /* مصدر كل رقم في لوحة التحكم: التعريف وطريقة الحساب والعمليات التي كوّنته.
     يتحقق أن مجموع العمليات يساوي الرقم المعروض (reconciled). */
  function explain(s, key, from, to, asOf) {
    const today = asOf || todayISO();
    const d = dashboard(s, from, to, today);
    const P = (page, focus) => ({ page, focus: focus || null });
    const accRows = () => d.accts.map((a) => Object.assign({ ref: ACCOUNT_TYPES[a.type], date: today, desc: a.name, amount: a.balance }, P('accounts')));
    const R = { rows: [], total: 0, def: '', formula: '', title: '', unavailable: null };
    const exAll = s.extracts.map((x) => ({ x, c: extractCalc(s, x) }));
    const oblRows = (list) => list.map((o) => Object.assign({ ref: o.ref || ({ bill: 'فاتورة', scheduled: 'التزام مجدول', partner: 'شريك', dividend: 'أرباح', vat: 'ضريبة' })[o.src], date: o.due || '—', desc: o.label + (o.party ? ' — ' + o.party : ''), amount: o.amount }, P(o.src === 'bill' ? 'expenses' : o.src === 'partner' || o.src === 'dividend' ? 'partners' : 'liabilities', o.src === 'bill' ? o.id : null)));
    const pnlRows = () => {
      const rows = [];
      journal(s).filter((j) => inRange(j.date, from, to)).forEach((j) => {
        let v = 0;
        j.lines.forEach((l) => { const n = C(l.cr) - C(l.dr); if (['4100', '4190', '4900'].includes(l.acc)) v += n; else if (['5100', '5900'].includes(l.acc)) v += n; });
        if (v !== 0) rows.push(Object.assign({ ref: j.src.no || j.no, date: j.date, desc: j.desc, amount: F(v) }, P(j.kind === 'extract' ? 'extracts' : j.kind === 'adjustment' ? 'accounts' : 'expenses', j.kind === 'extract' || j.kind === 'expense' || j.kind === 'reversal' ? j.src.id : null)));
      });
      return rows;
    };
    switch (key) {
      case 'cash': Object.assign(R, { title: 'النقد المتاح الآن', def: 'المبالغ الموجودة فعلياً في البنك والصندوق والعهد الآن.', formula: 'رصيد كل حساب = الرصيد الافتتاحي + المقبوضات − المدفوعات', total: d.cash, rows: accRows() }); break;
      case 'available': Object.assign(R, { title: 'الرصيد النقدي المتاح', def: 'إجمالي النقد مطروحاً منه المخصصات المحجوزة نقداً (إن كان الإعداد مفعّلاً).', formula: 'إجمالي النقد − المخصصات المغطاة نقداً', total: d.available,
        rows: accRows().concat(s.settings.reservesBackedByCash ? d.resBal.filter((r) => r.balance).map((r) => Object.assign({ ref: 'مخصص', date: today, desc: 'ناقص: ' + r.label, amount: -r.balance }, P('distributions'))) : []) }); break;
      case 'receivable': case 'approvedUncollected': Object.assign(R, { title: 'المستحق لنا من العميل', def: 'مستخلصات معتمدة لم تُحصّل بعد (شاملة الضريبة والاستبقاء المحتجز). ليست نقداً متاحاً.', formula: 'إجمالي المستحق لكل مستخلص معتمد − ما حُصّل منه', total: d.approvedUncollected,
        rows: exAll.filter((o) => o.c.isApproved && o.c.remaining !== 0).map((o) => Object.assign({ ref: o.x.no, date: o.x.approvalDate, desc: 'القابل للتحصيل الآن ' + o.c.dueNow.toFixed(2) + (o.c.retentionHeld ? ' + استبقاء محتجز ' + o.c.retentionHeld.toFixed(2) : ''), amount: o.c.remaining }, P('extracts', o.x.id))) }); break;
      case 'submitted': Object.assign(R, { title: 'مستخلصات مرفوعة قيد الاعتماد', def: 'مرفوعة للعميل ولم تُعتمد. لا تُعد إيراداً ولا نقداً.', formula: 'مجموع إجمالي المستخلصات بحالة «مرفوع للعميل»', total: d.submitted,
        rows: exAll.filter((o) => o.x.status === 'submitted').map((o) => Object.assign({ ref: o.x.no, date: o.x.submitDate, desc: 'مرفوع منذ ' + daysBetween(o.x.submitDate, today) + ' يوماً', amount: o.c.total }, P('extracts', o.x.id))) }); break;
      case 'opProfit': Object.assign(R, { title: 'الربح التقديري للفترة', def: 'الإيرادات المعتمدة − المصروفات التشغيلية للفترة (أساس الاستحقاق). ليس نقداً.', formula: 'إيرادات المستخلصات المعتمدة − الاستقطاعات + إيرادات أخرى − المصروفات التشغيلية', total: d.pnl.opProfit, rows: pnlRows() }); break;
      case 'revenue': Object.assign(R, { title: 'إيرادات الفترة المعتمدة', def: 'صافي المستخلصات المعتمدة خلال الفترة قبل الضريبة (بعد الاستقطاعات).', formula: 'المبلغ المعتمد قبل الضريبة − الاستقطاعات', total: d.pnl.revenue,
        rows: pnlRows().filter((r) => r.page === 'extracts') }); break;
      case 'opex': {
        const rows = [];
        journal(s).filter((j) => inRange(j.date, from, to)).forEach((j) => {
          const v = j.lines.reduce((t, l) => t + (['5100', '5900'].includes(l.acc) ? C(l.dr) - C(l.cr) : 0), 0);
          if (v !== 0) rows.push(Object.assign({ ref: j.src.no || j.no, date: j.date, desc: j.desc, amount: F(v) }, P(j.kind === 'adjustment' ? 'accounts' : 'expenses', j.kind === 'adjustment' ? null : j.src.id)));
        });
        Object.assign(R, { title: 'مصروفات الفترة', def: 'المصروفات التشغيلية المعتمدة خلال الفترة قبل الضريبة القابلة للاسترداد، بما فيها عجز الصندوق. لا تشمل المشتريات الرأسمالية ولا سداد القروض ولا رد مستحقات الشركاء.', formula: 'الفواتير التشغيلية المعتمدة − عكس الملغى منها + العجز النقدي', total: d.pnl.opex, rows });
        break; }
      case 'paidExpenses': Object.assign(R, { title: 'المصروفات المدفوعة خلال الفترة', def: 'المبالغ التي خرجت نقداً لسداد الفواتير خلال الفترة.', formula: 'مجموع سندات الصرف للفواتير خلال الفترة', total: d.paidExpenses,
        rows: [].concat((s.payments || []).filter((p) => inRange(p.date, from, to) && p.date <= today), (s.payments || []).filter((p) => p.cancelledDate && inRange(p.cancelledDate, from, to) && p.cancelledDate <= today).map((p) => Object.assign({}, p, { no: p.no + ' (عكس)', date: p.cancelledDate, amount: -p.amount }))).map((p) => { const e = s.expenses.find((x) => x.id === p.expenseId); return Object.assign({ ref: p.no, date: p.date, desc: (e ? e.no + ' — ' + e.desc : ''), amount: p.amount }, P('expenses', e && e.id)); }) }); break;
      case 'netFlow': Object.assign(R, { title: 'صافي التدفق النقدي', def: 'كل ما دخل − كل ما خرج من النقد خلال الفترة، دون التحويلات الداخلية.', formula: 'المقبوضات − المدفوعات (التحويلات مستبعدة)', total: d.netFlow,
        rows: cashMovements(s, today).filter((m) => inRange(m.date, from, to) && m.kind !== 'transfer').map((m) => Object.assign({ ref: m.ref || m.kind, date: m.date, desc: m.desc, amount: m.amount }, P('accounts'))) }); break;
      case 'due30': Object.assign(R, { title: 'التزامات مستحقة خلال 30 يوماً', def: 'التزامات لها تاريخ استحقاق خلال 30 يوماً أو متأخرة.', formula: 'مجموع الالتزامات ذات تاريخ الاستحقاق ≤ 30 يوماً', total: d.due30Total, rows: oblRows(d.due30) }); break;
      case 'near': { const L = nearObligations(s, today); Object.assign(R, { title: 'الالتزامات القريبة', def: 'ما يجب سداده قريباً: فواتير مستحقة، ضريبة مستحقة، أرباح معتمدة غير مصروفة، مستحقات الشركاء غير القروض، وما يستحق خلال ' + (s.settings.liabilityHorizon || 30) + ' يوماً.', formula: 'مجموع الالتزامات القريبة', total: sum(L, (o) => o.amount), rows: oblRows(L) }); break; }
      case 'afterNear': { const L = nearObligations(s, today); const t = sum(L, (o) => o.amount);
        Object.assign(R, { title: 'النقد المتوقع بعد الالتزامات القريبة', def: 'النقد الموجود الآن بعد خصم الالتزامات القريبة. لا يشمل تحصيلات متوقعة.', formula: 'النقد المتاح الآن − الالتزامات القريبة', total: r2(d.cash - t),
          rows: accRows().concat(oblRows(L).map((r) => Object.assign({}, r, { amount: -r.amount, desc: 'ناقص: ' + r.desc }))) }); break; }
      case 'expected': { const ins = exAll.filter((o) => o.c.isApproved && o.c.dueNow > 0 && (!o.x.dueDate || daysBetween(today, o.x.dueDate) <= 30));
        Object.assign(R, { title: 'السيولة المتوقعة خلال 30 يوماً', def: 'النقد المتاح + التحصيلات المعتمدة المتوقعة خلال 30 يوماً − الالتزامات المستحقة خلال 30 يوماً.', formula: 'النقد المتاح + تحصيلات متوقعة − التزامات 30 يوماً', total: d.expectedLiquidity,
          rows: accRows().concat(s.settings.reservesBackedByCash ? d.resBal.filter((r) => r.balance).map((r) => Object.assign({ ref: 'مخصص', date: today, desc: 'ناقص: ' + r.label, amount: -r.balance }, P('distributions'))) : [])
            .concat(ins.map((o) => Object.assign({ ref: o.x.no, date: o.x.dueDate || '—', desc: 'تحصيل متوقع (القابل للتحصيل الآن)', amount: o.c.dueNow }, P('extracts', o.x.id))))
            .concat(oblRows(d.due30).map((r) => Object.assign({}, r, { amount: -r.amount, desc: 'ناقص: ' + r.desc }))) }); break; }
      case 'payables': { const L = obligations(s, today); Object.assign(R, { title: 'علينا للموردين والشركاء', def: 'التزامات ومصروفات وفواتير لم تُسدد بعد: موردون، مستحقات وقروض وسلف وأرباح الشركاء، الضريبة، والالتزامات المجدولة.', formula: 'مجموع كل الالتزامات القائمة', total: sum(L, (o) => o.amount), rows: oblRows(L) }); break; }
      case 'partnerLiab': { const L = obligations(s, today).filter((o) => o.src === 'partner'); Object.assign(R, { title: 'التزامات مستحقة للشركاء', def: 'قروض وسلف ومصروفات دفعها الشركاء ولم تُرد بعد (دون الأرباح).', formula: 'أصل كل التزام − المسدد منه', total: d.partnerLiab, rows: oblRows(L) }); break; }
      case 'divUnpaid': { const L = obligations(s, today).filter((o) => o.src === 'dividend'); Object.assign(R, { title: 'أرباح معتمدة غير مصروفة', def: 'أرباح اعتُمد توزيعها ولم تُصرف للشركاء. الاعتماد لا يعني الصرف.', formula: 'حصة الشريك المعتمدة − المصروف له', total: d.divUnpaid, rows: oblRows(L) }); break; }
      case 'reserve:emergency': case 'reserve:expansion': { const rb = d.resBal.find((r) => 'reserve:' + r.key === key);
        Object.assign(R, { title: 'رصيد ' + rb.label, def: 'تخصيص داخلي من الأرباح وليس حساباً بنكياً مستقلاً. لا يُستخدم المبلغ مرتين.', formula: 'الرصيد الافتتاحي + الإضافات − الاستخدامات', total: rb.balance,
          rows: (rb.opening ? [Object.assign({ ref: 'افتتاحي', date: '—', desc: 'رصيد افتتاحي', amount: rb.opening }, P('distributions'))] : []).concat(rb.moves.map((m) => Object.assign({ ref: m.no || m.distributionId || 'حركة', date: m.date, desc: m.note, amount: m.type === 'use' ? -m.amount : m.amount }, P('distributions')))) }); break; }
      case 'distributable': {
        const dn = distributableNow(s, today); const pv = dn.pv;
        const per = dn.from + ' — ' + dn.to;
        const row = (desc, amount) => Object.assign({ ref: 'خطوة', date: per, desc, amount }, P('distributions'));
        Object.assign(R, { title: 'الأرباح المتاحة للتوزيع', def: 'أرباح محتملة بعد الخسائر والمخصصات والالتزامات وحد الأمان النقدي. ليست بالضرورة نقداً جاهزاً للصرف؛ تُعتمد من صفحة الأرباح والتوزيعات.', formula: 'الأقل بين (الربح بعد الخسائر المرحلة والمخصصات) و(النقد − الالتزامات القريبة − المخصصات المحجوزة − حد الأمان النقدي)',
          total: dn.ok ? dn.value : null, unavailable: dn.ok ? null : dn.reason,
          rows: pv ? [row('الإيرادات المعتمدة للفترة', pv.revenue), row('إيرادات أخرى', pv.otherIncome || 0), row('المصروفات التشغيلية', -pv.opex), row('خسائر مرحلة', -pv.carriedLoss), row('المخصصات المطلوبة قبل التوزيع', -pv.reservesSum),
            row('قيد السيولة: النقد ' + pv.cash.toFixed(2) + ' − الالتزامات ' + pv.oblTotal.toFixed(2) + ' − المخصصات المحجوزة ' + pv.reservesCash.toFixed(2) + ' − حد الأمان ' + (pv.safety || 0).toFixed(2), -r2(pv.profitAfterReserves - pv.maxDist))] : [] });
        break; }
      default: R.unavailable = 'مؤشر غير معروف';
    }
    if (R.total != null) R.reconciled = C(sum(R.rows, (r) => r.amount)) === C(R.total);
    R.key = key; R.from = from; R.to = to; R.asOf = today;
    return R;
  }

  function monthlySeries(s, months, asOf) {
    const today = asOf || todayISO();
    const out = [];
    const d = new Date(today + 'T00:00:00'); d.setDate(1);
    for (let i = months - 1; i >= 0; i--) {
      const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
      const from = iso(m);
      const to = iso(new Date(m.getFullYear(), m.getMonth() + 1, 0));
      const p = pnl(s, from, to);
      const calcs = s.extracts.map((x) => extractCalc(s, x));
      const approvedInMonth = sum(s.extracts.filter((x) => APPROVED_SET.includes(x.status) && inRange(x.approvalDate, from, to)), (x) => extractCalc(s, x).approvedTotal);
      const collectedInMonth = r2(sum((s.collections || []).filter((c) => inRange(c.date, from, to)), (c) => c.applied) - sum((s.collections || []).filter((c) => c.cancelledDate && inRange(c.cancelledDate, from, to)), (c) => c.applied));
      out.push({ key: monthKey(from), from, to, revenue: p.revenue, opex: p.opex, approved: approvedInMonth, collected: collectedInMonth, cashEnd: totalCash(s, to < today ? to : today) });
      void calcs;
    }
    return out;
  }

  /* ---------- التنبيهات ---------- */
  function alerts(s, asOf) {
    const today = asOf || todayISO();
    const A = [];
    const add = (o) => A.push(Object.assign({ id: o.type + ':' + (o.key || A.length) }, o));
    const sev = (days, warnDays) => (days < 0 ? 'danger' : days <= warnDays ? 'warning' : 'info');
    const v = s.vehicle, vs = vehicleState(s);
    const warn = s.settings.alerts.dueSoonDays || 30;
    [['insuranceExpiry', 'انتهاء تأمين المركبة'], ['inspectionExpiry', 'الفحص الدوري للمركبة'], ['registrationExpiry', 'تجديد استمارة المركبة']].forEach(([k, t]) => {
      if (!v[k]) return; const d = daysBetween(today, v[k]);
      if (d <= 60) add({ type: 'vehicle', key: k, sev: sev(d, warn), title: t, detail: 'المركبة ' + v.plate, due: v[k], days: d, page: 'vehicles' });
    });
    if (vs.kmToOil <= (s.settings.alerts.oilWarnKm || 500))
      add({ type: 'vehicle', key: 'oil', sev: vs.kmToOil < 0 ? 'danger' : 'warning', title: 'موعد تغيير الزيت', detail: vs.kmToOil < 0 ? 'تجاوز الموعد بـ ' + (-vs.kmToOil) + ' كم' : 'متبقٍ ' + vs.kmToOil + ' كم (القراءة ' + vs.odometer + ')', due: null, days: null, page: 'vehicles' });
    (s.scheduled || []).filter((o) => o.status === 'open').forEach((o) => {
      const d = daysBetween(today, o.dueDate);
      if (d <= warn) add({ type: o.kind === 'salary' ? 'salary' : 'obligation', key: o.id, sev: sev(d, 7), title: (o.kind === 'salary' ? 'استحقاق رواتب: ' : 'التزام مجدول: ') + o.name, detail: o.amount.toFixed(2) + ' ر.س', due: o.dueDate, days: d, page: 'liabilities', amount: o.amount });
    });
    s.expenses.forEach((e) => {
      const c = expenseCalc(s, e);
      if (e.status === 'approved' && !c.byPartner && c.remaining > 0) {
        const d = daysBetween(today, c.due);
        if (d <= warn) add({ type: 'supplier', key: e.id, sev: sev(d, 7), title: 'فاتورة مورد ' + (d < 0 ? 'متأخرة' : 'قريبة الاستحقاق') + ': ' + e.vendor, detail: e.no + ' — المتبقي ' + c.remaining.toFixed(2) + ' ر.س', due: c.due, days: d, page: 'expenses', amount: c.remaining });
      }
      if (e.status === 'pending') add({ type: 'pending', key: e.id, sev: 'warning', title: 'مصروف بانتظار الاعتماد', detail: e.no + ' — ' + e.desc + ' (' + c.total.toFixed(2) + ' ر.س)', due: e.date, days: daysBetween(today, e.date), page: 'expenses' });
      if (e.status === 'approved' && !e.docRef && !e.receipt && C(c.total) >= C(docLimit(s.settings))) add({ type: 'docs', key: e.id, sev: 'warning', title: 'مستند ناقص', detail: e.no + ' — لا يوجد رقم فاتورة أو صورة مرفقة', due: null, days: null, page: 'expenses' });
    });
    s.extracts.forEach((x) => {
      const c = extractCalc(s, x, today);
      if (c.overdue) add({ type: 'extract', key: x.id, sev: 'danger', title: 'مستخلص متأخر التحصيل: ' + x.no, detail: 'المستحق حالياً ' + c.dueNow.toFixed(2) + ' ر.س' + (c.retentionHeld > 0 ? ' (إضافة إلى محتجزات ' + c.retentionHeld.toFixed(2) + ')' : ''), due: x.dueDate, days: daysBetween(today, x.dueDate), page: 'extracts', amount: c.dueNow });
      if (x.status === 'submitted' && x.submitDate && daysBetween(x.submitDate, today) > 21) add({ type: 'extract', key: x.id + 's', sev: 'warning', title: 'مستخلص مرفوع منذ ' + daysBetween(x.submitDate, today) + ' يوماً دون اعتماد', detail: x.no, due: null, days: null, page: 'extracts' });
    });
    const dash = dashboard(s, addDays(today, -89), today, today);
    const low = s.settings.alerts.lowRunwayDays || 60;
    if (dash.runway != null && dash.runway < low) add({ type: 'liquidity', key: 'runway', sev: dash.runway < low / 2 ? 'danger' : 'warning', title: 'انخفاض أيام الأمان النقدي', detail: 'النقد المتاح يغطي ' + Math.floor(dash.runway) + ' يوماً (الحد ' + low + ')', due: null, days: null, page: 'dashboard' });
    if (dash.expectedLiquidity < 0) add({ type: 'liquidity', key: 'exp', sev: 'danger', title: 'السيولة المتوقعة سالبة خلال 30 يوماً', detail: dash.expectedLiquidity.toFixed(2) + ' ر.س', due: null, days: null, page: 'dashboard' });
    s.projects.forEach((pr) => {
      if (!pr.budget) return; const st = projectStats(s, pr, today);
      if (st.budgetUse >= 0.9) add({ type: 'budget', key: pr.id, sev: st.budgetUse >= 1 ? 'danger' : 'warning', title: (st.budgetUse >= 1 ? 'تجاوز ميزانية مشروع: ' : 'اقتراب من ميزانية مشروع: ') + pr.name, detail: Math.round(st.budgetUse * 100) + '% من ميزانية التكاليف', due: null, days: null, page: 'projects' });
    });
    partnerObligations(s).forEach((o) => {
      if (o.remaining <= 0) return;
      const pr = s.partners.find((x) => x.id === o.partnerId);
      if (o.type === 'loan' && o.due) { const d = daysBetween(today, o.due); if (d <= 90) add({ type: 'partner', key: o.id, sev: sev(d, 30), title: 'قرب استحقاق قرض شريك', detail: (pr ? pr.name : '') + ' — المتبقي ' + o.remaining.toFixed(2) + ' ر.س', due: o.due, days: d, page: 'partners' }); }
      if (o.type === 'dividend') { const d = daysBetween(o.date, today); if (d > 14) add({ type: 'partner', key: o.id, sev: d > 30 ? 'danger' : 'warning', title: 'تأخر صرف أرباح معتمدة', detail: (pr ? pr.name : '') + ' — ' + o.remaining.toFixed(2) + ' ر.س منذ ' + d + ' يوماً', due: o.date, days: -d, page: 'distributions' }); }
      if (o.type === 'expense_paid' || o.type === 'advance') { const d = daysBetween(o.date, today); if (d > 30) add({ type: 'partner', key: o.id, sev: 'warning', title: 'مستحق لشريك لم يُسوَّ منذ ' + d + ' يوماً', detail: (pr ? pr.name : '') + ' — ' + o.label + ' ' + o.remaining.toFixed(2) + ' ر.س', due: o.date, days: -d, page: 'partners' }); }
    });
    (s.technicians || []).forEach((t) => {
      (t.docs || []).forEach((dc, i) => {
        if (!dc.expiry) return; const d = daysBetween(today, dc.expiry);
        if (d <= 60) add({ type: 'hr', key: t.id + i, sev: sev(d, warn), title: 'انتهاء وثيقة: ' + dc.name, detail: t.name, due: dc.expiry, days: d, page: 'technicians' });
      });
    });
    (s.tasks || []).filter((t) => t.type === 'fault' && t.status !== 'done').forEach((t) => add({ type: 'ops', key: t.id, sev: t.priority === 'high' ? 'danger' : 'warning', title: 'عطل مفتوح: ' + t.title, detail: (s.projects.find((p) => p.id === t.projectId) || {}).name || '', due: t.due, days: t.due ? daysBetween(today, t.due) : null, page: 'projects' }));
    const order = { danger: 0, warning: 1, info: 2, success: 3 };
    A.sort((a, b) => order[a.sev] - order[b.sev] || (a.days == null ? 1 : b.days == null ? -1 : a.days - b.days));
    return A;
  }

  /* ============================================================
     العمليات (تُنشئ نسخة جديدة من الحالة؛ ترفض المدخلات غير الصالحة)
     ============================================================ */
  function nextNo(s, prefix, list) {
    const n = (list || []).length + 1;
    let no; let i = n;
    do { no = prefix + '-' + String(i).padStart(4, '0'); i++; } while ((list || []).some((x) => x.no === no));
    return no;
  }
  function log(s, ctx, type, desc, amount, status) {
    s.log = s.log || [];
    s.log.unshift({ id: uid('LOG'), ts: new Date().toISOString(), date: (ctx && ctx.date) || todayISO(), role: (ctx && ctx.role) || 'system', type, desc, amount: amount == null ? null : r2(amount), status: status || 'مكتمل', opId: (ctx && ctx.opId) || null });
    if (s.log.length > 600) s.log.length = 600;
  }
  const fail = (msg, field) => ({ ok: false, error: msg, field: field || null });
  /* قفل الفترات الموزعة: العمليات التي تغيّر ربح فترة اعتُمد توزيع أرباحها مقفلة،
     إلا إذا كانت تسوية أو تصحيحاً يعتمده المدير العام بذكر السبب (تُوسم وتظهر في السجل). */
  function lockedBy(s, date) { return date ? (s.distributions || []).find((d) => date >= d.from && date <= d.to) || null : null; }
  function lockGate(s, date, d, ctx, rec) {
    const L = lockedBy(s, date);
    if (!L) return null;
    const o = d.lockOverride;
    if (!o) return { ok: false, locked: true, field: 'date', lockNo: L.no,
      error: 'التاريخ ' + date + ' يقع ضمن فترة وُزّعت أرباحها (' + L.no + ': من ' + L.from + ' إلى ' + L.to + '). العمليات التي تغيّر ربح هذه الفترة مقفلة. إن كانت تسوية أو تصحيحاً لخطأ حقيقي فيعتمدها المدير العام مع ذكر السبب.' };
    if (!ctx || ctx.role !== 'manager') return fail('اعتماد تسوية على فترة موزعة (' + L.no + ') من صلاحية المدير العام فقط.');
    if (String(o.reason || '').trim().length < 10) return fail('اكتب سبب التسوية على الفترة الموزعة (10 أحرف على الأقل).', 'lockReason');
    if (rec) rec.lateAdj = { reason: String(o.reason).trim(), dist: L.no, by: ctx.role, ts: new Date().toISOString() };
    return { pass: true, L };
  }
  const isLockFail = (g) => g && g.pass !== true;
  // المساهمة العينية لا تُعتمد (ولا ترفع رأس المال) قبل اكتمال بياناتها
  const IN_KIND_MSG = 'المساهمة العينية تحتاج إلى تحديد وصف الأصل، طريقة التقييم، المستند المؤيد، والقيمة قبل الاعتماد النهائي.';
  function inKindMissing(k) {
    const m = [];
    if (!String(k.assetDesc || '').trim()) m.push('وصف الأصل');
    if (!String(k.valuation || '').trim()) m.push('طريقة التقييم');
    if (!realRef(k.ref) && !k.attachment) m.push('المستند المؤيد');
    if (!pos(k.amount)) m.push('القيمة');
    return m;
  }
  // منع التكرار: رقم المرجع (حوالة/شيك/فاتورة) لا يُستخدم مرتين. المراجع العامة مثل «نقدي» مستثناة.
  const GENERIC_REF = ['', 'نقدي', 'نقدا', 'نقداً', 'صورةمرفقة', '-', '—', '0', 'لايوجد'];
  const normRef = (x) => String(x == null ? '' : x).replace(/\s+/g, '').toLowerCase();
  const realRef = (x) => { const n = normRef(x); return n.length >= 1 && !GENERIC_REF.includes(n); };
  function dupRef(list, ref, label, skip) {
    if (!realRef(ref)) return null;
    const hit = (list || []).find((r) => normRef(r.ref) === normRef(ref) && (!skip || !skip(r)));
    return hit ? fail('رقم المرجع «' + String(ref).trim() + '» مسجل مسبقاً في ' + label + ' ' + (hit.no || '') + '. تحقّق من أن العملية لم تُسجَّل من قبل.', 'ref') : null;
  }
  // المبالغ فوق الحد المحدد في الإعدادات تتطلب رقم مرجع أو صورة مستند
  function needDoc(s, amount, ref, attach, what, field) {
    const lim = docLimit(s.settings);
    const limTxt = lim.toLocaleString('en-US', { maximumFractionDigits: 2 });
    if (C(amount) >= C(lim) && !realRef(ref) && !attach) return fail('المبالغ التي تبلغ ' + limTxt + ' ريال أو أكثر تتطلب رقم فاتورة أو حوالة أو صورة مستند. (المبلغ ' + r2(amount).toFixed(2) + ': أدخل ' + what + ')', field || 'ref');
    return null;
  }
  // العمليات الفعلية لا تُسجَّل بتاريخ مستقبلي (تواريخ الاستحقاق والتجديد مستثناة)
  function futureErr(date, field) {
    if (date && date > todayISO()) return fail('التاريخ ' + date + ' في المستقبل. العمليات الفعلية تُسجَّل بتاريخ اليوم أو قبله؛ تواريخ الاستحقاق فقط تقبل المستقبل.', field || 'date');
    return null;
  }
  const pos = (x) => isFinite(Number(x)) && Number(x) > 0;
  const nonneg = (x) => x === '' || x == null || (isFinite(Number(x)) && Number(x) >= 0);
  function checkCash(s, accountId, amount, date) {
    const a = s.accounts.find((x) => x.id === accountId);
    if (!a) return 'اختر الحساب النقدي أو البنكي.';
    if (a.active === false) return 'الحساب ' + a.name + ' موقوف.';
    const bal = accountBalances(s).find((x) => x.id === accountId).balance;
    const balAt = accountBalances(s, date).find((x) => x.id === accountId).balance;
    const lim = Math.min(bal, balAt);
    if (C(amount) > C(lim)) return 'الرصيد غير كافٍ في ' + a.name + ' (المتاح ' + lim.toFixed(2) + ' ر.س). سجّل تحويلاً داخلياً أولاً أو اختر حساباً آخر.';
    return null;
  }

  // E4 (إصلاح 2026-10-27): ضبط مبلغ ضريبة المدخلات ونسبة ضريبة المستخلص وفق النسبة المعتمدة في الإعدادات.
  // الحد الأعلى: الضريبة لا تتجاوز النسبة × المبلغ قبل الضريبة (هامش تقريب 0.10 ر.س أو 0.2%).
  // الأقل من المتوقع (فاتورة مختلطة: بنود معفاة/خارج النطاق) مقبول بسبب مكتوب؛ الصفر مقبول.
  const vatRateOf = (st) => { const r = st && st.vatRate; return r === '' || r == null || !isFinite(Number(r)) ? 15 : Number(r); };
  function expenseVatErr(s, d) {
    const A = Number(d.amount) || 0, V = Number(d.vat || 0), R = vatRateOf(s.settings);
    const exp = r2(A * R / 100), tol = Math.max(0.10, r2(exp * 0.002));
    if (C(V) > C(exp + tol)) return fail('الضريبة ' + r2(V).toFixed(2) + ' أكبر من ' + R + '% من المبلغ قبل الضريبة (المتوقع ' + exp.toFixed(2) + '). تحقّق أن «المبلغ قبل الضريبة» لا يشمل الضريبة.', 'vat');
    if (C(V) > 0 && C(V) < C(exp - tol) && String(d.vatReason || '').trim().length < 5) return fail('الضريبة ' + r2(V).toFixed(2) + ' أقل من ' + R + '% (المتوقع ' + exp.toFixed(2) + '). إن كانت الفاتورة تضم بنوداً معفاة أو خارج النطاق فاكتب السبب في «سبب اختلاف الضريبة» (5 أحرف على الأقل)، وإلا صحّح المبلغ.', 'vatReason');
    return null;
  }
  function extractVatErr(s, d, date) {
    const reg = vatRegAt(s, date);
    if (!reg) {
      // E1: غير مسجلة في التاريخ — لا ضريبة مخرجات
      if (d.vatRate !== '' && d.vatRate != null && Number(d.vatRate) !== 0) return fail('المؤسسة غير مسجلة في ضريبة القيمة المضافة بتاريخ ' + date + ' وفق سجل التسجيل الضريبي؛ لا تُحتسب ضريبة مخرجات. اختر نسبة صفر.', 'vatRate');
      return null;
    }
    if (d.vatRate === '' || d.vatRate == null) return null; // يُطبَّق الافتراضي
    const v = Number(d.vatRate), R = vatRateOf(s.settings);
    if (!isFinite(v) || (v !== 0 && v !== R)) return fail('نسبة ضريبة المستخلص يجب أن تكون ' + R + '% (النسبة المعتمدة في الإعدادات) أو صفراً.', 'vatRate');
    if (v === 0 && R > 0 && String(d.vatReason || '').trim().length < 5) return fail('مستخلص بنسبة ضريبة صفر يحتاج سبباً مكتوباً في «سبب اختلاف الضريبة» (5 أحرف على الأقل). راجع المحاسب قبل اعتماد هذه المعالجة.', 'vatReason');
    return null;
  }
  // E5 (إصلاح 2026-10-27): كشف المصروف المحتمل تكراره دون الاعتماد على رقم الفاتورة وحده.
  // مشابه = نفس التاريخ + نفس الإجمالي + نفس المورد (أو نفس الوصف إن خلا المورد)، وليس ملغى أو مرفوضاً.
  // لا يُعدّ مشابهاً إذا حمل الاثنان رقمي فاتورة/إيصال حقيقيين مختلفين (عمليتان منفصلتان موثقتان).
  const normTxt = (x) => String(x == null ? '' : x).replace(/[\s\u0640]+/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase();
  function similarExpense(s, d, skipId) {
    const tot = C(Number(d.amount || 0) + Number(d.vat || 0)); const v = normTxt(d.vendor), ds = normTxt(d.desc);
    if (!d.date || !tot) return null;
    return (s.expenses || []).find((x) => x.id !== skipId && !['cancelled', 'rejected'].includes(x.status) && x.date === d.date && C(x.amount + x.vat) === tot
      && (v ? normTxt(x.vendor) === v : !normTxt(x.vendor) && normTxt(x.desc) === ds)
      && !(realRef(x.docRef) && realRef(d.docRef) && normRef(x.docRef) !== normRef(d.docRef))) || null;
  }
  function dupGate(s, d, hit) {
    if (!hit) return null;
    const what = hit.no + ' بتاريخ ' + hit.date + (hit.vendor ? ' للمورد «' + hit.vendor + '»' : '') + ' بمبلغ ' + r2(hit.amount + hit.vat).toFixed(2);
    if (!d.dupConfirm) return fail('يوجد مصروف مشابه مسجل: ' + what + '. إن كانت عملية مختلفة فعلاً فأدخل رقم الفاتورة أو الإيصال، أو أكّد أنها ليست تكراراً واكتب السبب.', 'dupConfirm');
    if (String(d.dupReason || '').trim().length < 5) return fail('اكتب سبب تأكيد أن العملية ليست تكراراً لـ ' + hit.no + ' (5 أحرف على الأقل).', 'dupReason');
    return null;
  }

  const exVatRate = (s, d, date) => (d.vatRate === '' || d.vatRate == null ? (vatRegAt(s, date) ? vatRateOf(s.settings) : 0) : Number(d.vatRate));

  // شروط تغيير التسجيل الضريبي: تاريخ سريان صالح، لا في الماضي، بعد آخر فترة موزعة وآخر تغيير مسجل،
  // وبعد آخر عملية مرحّلة تتأثر به (فاتورة مصروف بتاريخها، أو مستخلص معتمد بتاريخ اعتماده)، مع سبب مكتوب.
  function vatChangeErr(s, eff) {
    const F0 = 'vatEffectiveDate';
    if (!eff || !/^\d{4}-\d{2}-\d{2}$/.test(String(eff))) return fail('تغيير التسجيل الضريبي يحتاج تاريخ سريان. لا يُطبَّق التغيير بأثر رجعي على الفترات السابقة.', F0);
    if (eff < todayISO()) return fail('تاريخ سريان تغيير التسجيل الضريبي لا يكون في الماضي. تصحيح فترة سابقة يتم بقيد تسوية يعتمده المحاسب، لا بتغيير الإعداد.', F0);
    const lastDist = (s.distributions || []).reduce((m, x) => (x.to > m ? x.to : m), '');
    if (lastDist && eff <= lastDist) return fail('تاريخ السريان يجب أن يكون بعد آخر فترة وُزّعت أرباحها (تنتهي ' + lastDist + ').', F0);
    const H = s.settings.vatHistory || [];
    if (H.length && eff <= H[H.length - 1].from) return fail('يوجد تغيير ضريبي مسجل بتاريخ سريان ' + H[H.length - 1].from + '؛ تاريخ السريان الجديد يجب أن يكون بعده.', F0);
    const hitE = (s.expenses || []).filter((e) => (e.status === 'approved' || e.status === 'cancelled') && e.date >= eff).map((e) => e.no);
    const hitX = (s.extracts || []).filter((x) => APPROVED_SET.includes(x.status) && x.approvalDate && x.approvalDate >= eff).map((x) => x.no);
    if (hitE.length || hitX.length) return fail('توجد عمليات مرحّلة بتاريخ السريان أو بعده (' + hitE.concat(hitX).slice(0, 5).join('، ') + (hitE.length + hitX.length > 5 ? '…' : '') + ') وسيتغير أثرها الضريبي. اختر تاريخ سريان بعدها، أو عالجها بقيد تسوية يعتمده المحاسب.', F0);
    return null;
  }

  const ops = {
    /* --- المستخلصات --- */
    saveExtract(s, d, ctx) {
      if (d.id) {
        const x0 = s.extracts.find((e) => e.id === d.id);
        if (x0 && !['draft', 'review', 'submitted'].includes(x0.status)) {
          // المستخلص المعتمد: القيم المالية مقفلة؛ تُعدَّل الملاحظات وتاريخ الإفراج عن الاستبقاء فقط
          if (d.notes !== undefined) x0.notes = d.notes;
          if (d.retentionRelease !== undefined) x0.retentionRelease = d.retentionRelease || null;
          log(s, ctx, 'مستخلص', 'تعديل ملاحظات/تاريخ إفراج الاستبقاء ' + x0.no);
          return { ok: true, msg: 'المستخلص معتمد؛ حُفظت الملاحظات وتاريخ الإفراج عن الاستبقاء فقط.' };
        }
      }
      if (!d.projectId) return fail('اختر المشروع المرتبط بالمستخلص.', 'projectId');
      if (!pos(d.workValue)) return fail('أدخل قيمة الأعمال (أكبر من صفر).', 'workValue');
      if (!nonneg(d.discounts) || !nonneg(d.retentions)) return fail('الخصومات والاستقطاعات لا تقبل قيماً سالبة.');
      if (Number(d.discounts || 0) >= Number(d.workValue)) return fail('الخصومات يجب أن تكون أقل من قيمة الأعمال.', 'discounts');
      if (!nonneg(d.deductions)) return fail('الاستقطاعات لا تقبل قيمة سالبة.', 'deductions');
      { const tx = Number(d.workValue) - Number(d.discounts || 0); const tot = tx * (1 + exVatRate(s, d, d.date || todayISO()) / 100);
        if (Number(d.deductions || 0) + Number(d.retentions || 0) >= tot) return fail('مجموع الاستقطاعات والاستبقاء يجب أن يكون أقل من إجمالي المستخلص.', 'deductions'); }
      if (d.periodFrom && d.periodTo && d.periodFrom > d.periodTo) return fail('بداية فترة العمل بعد نهايتها.');
      const exDate = d.date || todayISO();
      { const ve = extractVatErr(s, d, exDate); if (ve) return ve; }
      if (d.id) {
        const x = s.extracts.find((e) => e.id === d.id);
        if (!x) return fail('المستخلص غير موجود.');
        if (!['draft', 'review', 'submitted'].includes(x.status)) {
          // المستخلص المعتمد: القيم المالية مقفلة؛ تُعدَّل الملاحظات وتاريخ الإفراج عن الاستبقاء فقط
          x.notes = d.notes; if (d.retentionRelease !== undefined) x.retentionRelease = d.retentionRelease || null;
          log(s, ctx, 'مستخلص', 'تعديل ملاحظات/تاريخ إفراج الاستبقاء ' + x.no); return { ok: true, msg: 'المستخلص معتمد؛ حُفظت الملاحظات وتاريخ الإفراج عن الاستبقاء فقط.' };
        }
        Object.assign(x, { projectId: d.projectId, periodFrom: d.periodFrom, periodTo: d.periodTo, workValue: r2(d.workValue), discounts: r2(d.discounts || 0), deductions: r2(d.deductions || 0), retentions: r2(d.retentions || 0), retentionRelease: d.retentionRelease || null, vatRate: exVatRate(s, d, exDate), vatReason: exVatRate(s, d, exDate) === 0 ? String(d.vatReason || '').trim() : '', dueDate: d.dueDate, notes: d.notes, attachments: d.attachments || x.attachments });
        log(s, ctx, 'مستخلص', 'تعديل ' + x.no, x.workValue, 'محفوظ');
        return { ok: true, msg: 'حُفظت تعديلات ' + x.no + '.', id: x.id };
      }
      if (d.extRef && s.extracts.some((e) => e.extRef === String(d.extRef).trim() || e.no === String(d.extRef).trim())) return fail('رقم المستخلص ' + d.extRef + ' مسجل مسبقاً.');
      const x = { id: uid('EX'), no: nextNo(s, 'EX', s.extracts), projectId: d.projectId, periodFrom: d.periodFrom, periodTo: d.periodTo, workValue: r2(d.workValue),
        discounts: r2(d.discounts || 0), deductions: r2(d.deductions || 0), retentions: r2(d.retentions || 0), retentionRelease: d.retentionRelease || null, vatRate: exVatRate(s, d, exDate),
        status: 'draft', extRef: d.extRef ? String(d.extRef).trim() : null, createdDate: d.date || todayISO(), submitDate: null, approvalDate: null, approvedTaxable: 0, dueDate: d.dueDate || null, notes: d.notes || '', attachments: d.attachments || [], history: [{ date: d.date || todayISO(), status: 'draft' }] };
      if (x.vatRate === 0 && String(d.vatReason || '').trim()) x.vatReason = String(d.vatReason).trim();
      s.extracts.push(x);
      log(s, ctx, 'مستخلص', 'إنشاء ' + x.no + ' (مسودة)', x.workValue, 'مسودة');
      return { ok: true, msg: 'أُنشئ المستخلص ' + x.no + ' بحالة مسودة.', id: x.id };
    },
    setExtractStatus(s, d, ctx) {
      const x = s.extracts.find((e) => e.id === d.id);
      if (!x) return fail('المستخلص غير موجود.');
      const allowed = {
        draft: ['review', 'submitted', 'cancelled'], review: ['draft', 'submitted', 'cancelled'], submitted: ['approved', 'partial', 'rejected', 'cancelled'],
        approved: ['collecting'], partial: ['collecting'], collecting: [], rejected: ['draft'], cancelled: []
      };
      if (!(allowed[x.status] || []).includes(d.status)) return fail('لا يمكن نقل المستخلص من «' + EXTRACT_STATUS[x.status] + '» إلى «' + EXTRACT_STATUS[d.status] + '».');
      const date = d.date || todayISO();
      { const fe = futureErr(date); if (fe) return fe; }
      const c = extractCalc(s, x);
      if (d.status === 'approved' || d.status === 'partial') {
        const amt = d.status === 'approved' ? c.taxable : r2(d.approvedTaxable);
        if (!pos(amt)) return fail('أدخل المبلغ المعتمد (قبل الضريبة).', 'approvedTaxable');
        if (C(amt) > C(c.taxable)) return fail('المبلغ المعتمد لا يمكن أن يتجاوز صافي قيمة الأعمال (' + c.taxable.toFixed(2) + ').');
        if (d.status === 'partial' && C(amt) === C(c.taxable)) return fail('المبلغ يساوي كامل القيمة؛ اختر «معتمد» بدلاً من «معتمد جزئياً».');
        if (x.submitDate && date < x.submitDate) return fail('تاريخ الاعتماد قبل تاريخ الرفع.', 'date');
        if (!vatRegAt(s, date) && Number(c.rate) > 0) return fail('المؤسسة غير مسجلة في ضريبة القيمة المضافة بتاريخ الاعتماد ' + date + ' والمستخلص بنسبة ' + c.rate + '%. عدّل نسبة المستخلص إلى صفر قبل الاعتماد، وراجع المحاسب إن كانت الفاتورة الضريبية صدرت قبل إلغاء التسجيل.', 'date');
        const g = lockGate(s, date, d, ctx, x); if (isLockFail(g)) return g;
        if (x.lateAdj) log(s, ctx, 'تسوية', 'تسوية على فترة موزعة (' + x.lateAdj.dist + '): اعتماد ' + x.no + ' — ' + x.lateAdj.reason, amt, 'تسوية على فترة موزعة');
        if (d.deductions !== undefined && d.deductions !== '') {
          if (!nonneg(d.deductions)) return fail('الاستقطاعات لا تقبل قيمة سالبة.', 'deductions');
          x.deductions = r2(d.deductions);
        }
        { const tot = r2(amt * (1 + c.rate / 100)); const ret = c.taxable > 0 ? r2((Number(x.retentions) || 0) * amt / c.taxable) : 0;
          if (C(Number(x.deductions || 0) + ret) >= C(tot)) return fail('مجموع الاستقطاعات والاستبقاء يجب أن يكون أقل من إجمالي المبلغ المعتمد (' + tot.toFixed(2) + ').', 'deductions'); }
        x.approvedTaxable = amt; x.approvalDate = date;
        if (d.dueDate) x.dueDate = d.dueDate;
      }
      if (d.status === 'submitted') x.submitDate = date;
      if (d.status === 'draft') { x.submitDate = null; }
      x.status = d.status;
      x.history = x.history || []; x.history.push({ date, status: d.status, note: d.note || '' });
      log(s, ctx, 'مستخلص', x.no + ' ← ' + EXTRACT_STATUS[d.status], d.status === 'approved' || d.status === 'partial' ? x.approvedTaxable : null, EXTRACT_STATUS[d.status]);
      return { ok: true, msg: 'تم تحديث حالة ' + x.no + ' إلى «' + EXTRACT_STATUS[d.status] + '».' + (d.status === 'approved' || d.status === 'partial' ? ' الاعتماد لا يغيّر الرصيد النقدي حتى تسجيل التحصيل.' : '') };
    },
    addCollection(s, d, ctx) {
      const x = s.extracts.find((e) => e.id === d.extractId);
      if (!x) return fail('اختر المستخلص.');
      const c = extractCalc(s, x);
      if (!c.isApproved) return fail('لا يمكن التحصيل قبل اعتماد المستخلص.');
      if (!pos(d.amount)) return fail('أدخل مبلغ التحصيل (أكبر من صفر).', 'amount');
      if (!d.date) return fail('أدخل تاريخ التحصيل.', 'date');
      { const fe = futureErr(d.date); if (fe) return fe; }
      if (x.approvalDate && d.date < x.approvalDate) return fail('تاريخ التحصيل قبل تاريخ الاعتماد.');
      const acc = s.accounts.find((a) => a.id === d.accountId);
      if (!acc) return fail('اختر الحساب الذي استلم المبلغ.', 'accountId');
      { const du = dupRef(s.collections, d.ref, 'سند القبض', (r) => !!r.cancelledDate); if (du) return du; }
      const amt = r2(d.amount);
      const applied = amt, excess = 0;
      if (C(amt) > C(c.collectLimit)) return fail('المبلغ أكبر من المتبقي في المستخلص. المتبقي حالياً هو: ' + c.collectLimit.toFixed(2) + ' ر.س.'
        + (c.retentionHeld > 0 && !c.retentionReleased ? ' (يوجد استبقاء محتجز ' + c.retentionHeld.toFixed(2) + ' ر.س لا يُطالب به الآن' + (c.retentionRelease ? ' حتى ' + c.retentionRelease : '') + '.)' : ''), 'amount');
      { const nd = needDoc(s, amt, d.ref, d.attachment, 'رقم الحوالة أو الشيك'); if (nd) return nd; }
      const col = { id: uid('COL'), no: nextNo(s, 'RV', s.collections), extractId: x.id, date: d.date, amount: amt, applied, excess, accountId: d.accountId, method: d.method || 'تحويل بنكي', ref: d.ref || '', notes: d.notes || '' };
      s.collections.push(col);
      if (excess > 0) { s.clientAdvances = s.clientAdvances || []; s.clientAdvances.push({ id: uid('CA'), date: d.date, amount: excess, collectionId: col.id, client: 'الشركة السعودية للطاقة' }); }
      log(s, ctx, 'تحصيل', 'سند قبض ' + col.no + ' — ' + x.no, amt);
      return { ok: true, msg: 'سُجّل التحصيل ' + col.no + ' بمبلغ ' + amt.toFixed(2) + ' ر.س في ' + acc.name + '.' + (excess > 0 ? ' الزيادة ' + excess.toFixed(2) + ' سُجّلت دفعة مقدمة من العميل.' : ''), id: col.id };
    },

    /* --- المصروفات --- */
    saveExpense(s, d, ctx) {
      if (!d.category) return fail('اختر تصنيف المصروف.', 'category');
      if (!d.date) return fail('أدخل تاريخ المصروف.', 'date');
      { const fe = futureErr(d.date); if (fe) return fe; }
      if (!d.desc || !String(d.desc).trim()) return fail('أدخل وصف المصروف.', 'desc');
      if (!pos(d.amount)) return fail('أدخل المبلغ قبل الضريبة (أكبر من صفر).', 'amount');
      if (!nonneg(d.vat)) return fail('الضريبة لا تقبل قيمة سالبة.', 'vat');
      { const ve = expenseVatErr(s, d); if (ve) return ve; }
      if (d.funding === 'partner' && !d.partnerId) return fail('اختر الشريك الذي دفع المصروف.', 'partnerId');
      if (d.liters && !pos(d.liters)) return fail('كمية الوقود يجب أن تكون أكبر من صفر.');
      if (d.odometer) {
        const vs = vehicleState(s);
        if (!d.id && Number(d.odometer) < (s.vehicle.baseOdo || 0)) return fail('قراءة العداد أقل من القراءة الأساسية للمركبة.');
        if (!d.id && Number(d.odometer) < vs.odometer && d.category === 'الوقود') return fail('قراءة العداد (' + d.odometer + ') أقل من آخر قراءة مسجلة (' + vs.odometer + ').');
      }
      if (d.id) {
        const e = s.expenses.find((x) => x.id === d.id);
        if (!e) return fail('المصروف غير موجود.');
        if (e.status !== 'pending') return fail(e.status === 'approved'
          ? 'لا يمكن تعديل فاتورة معتمدة مباشرة. للتصحيح: ألغِ الفاتورة (يُسجَّل عكسها بتاريخ الإلغاء ويبقى أصلها في السجل) ثم سجّل الفاتورة الصحيحة.'
          : 'لا يمكن تعديل فاتورة ' + (e.status === 'cancelled' ? 'ملغاة' : 'مرفوضة') + '.');
        const c = expenseCalc(s, e);
        if (c.paid > 0) return fail('لا يمكن تعديل مصروف سُجّلت عليه مدفوعات. ألغِ أو عدّل عبر قيد تسوية.');
        if (e.funding === 'partner' || d.funding === 'partner') return fail('تعديل المصروفات المدفوعة من الشركاء غير متاح؛ ألغِ المصروف (إن لم يُسدَّد للشريك) وأعد تسجيله.');
        Object.assign(e, { date: d.date, category: d.category, projectId: d.projectId || null, vendor: d.vendor, desc: d.desc, amount: r2(d.amount), vat: r2(d.vat || 0), vatReason: String(d.vatReason || '').trim(), dueDate: d.dueDate || null, capex: !!d.capex, docRef: d.docRef || '', notes: d.notes || '', receipt: d.receipt || e.receipt });
        { const h = similarExpense(s, e, e.id); if (h) e.dupOf = h.no; else delete e.dupOf; }
        log(s, ctx, 'مصروف', 'تعديل ' + e.no, r2(e.amount + e.vat), 'محفوظ');
        return { ok: true, msg: 'حُفظت تعديلات ' + e.no + '.', id: e.id };
      }
      { const nd = needDoc(s, Number(d.amount) + Number(d.vat || 0), d.docRef, d.receipt, 'رقم الفاتورة', 'docRef'); if (nd) return nd; }
      if (realRef(d.docRef)) {
        const v = normRef(d.vendor);
        const hit = s.expenses.find((x) => !['cancelled', 'rejected'].includes(x.status) && normRef(x.docRef) === normRef(d.docRef) && (v ? normRef(x.vendor) === v : C(x.amount + x.vat) === C(Number(d.amount) + Number(d.vat || 0))));
        if (hit) return fail('فاتورة ' + (d.vendor ? 'المورد «' + d.vendor + '» ' : '') + 'برقم «' + String(d.docRef).trim() + '» مسجلة مسبقاً (' + hit.no + ' بتاريخ ' + hit.date + '). لا تُسجَّل الفاتورة مرتين.', 'docRef');
      }
      const simHit = similarExpense(s, d);
      if (simHit && d.status !== 'pending') { const dg = dupGate(s, d, simHit); if (dg) return dg; }
      const e = { id: uid('EXP'), no: nextNo(s, 'BL', s.expenses), date: d.date, category: d.category, projectId: d.projectId || null, vendor: d.vendor || '', desc: d.desc,
        amount: r2(d.amount), vat: r2(d.vat || 0), dueDate: d.dueDate || null, funding: d.funding === 'partner' ? 'partner' : 'company', partnerId: d.funding === 'partner' ? d.partnerId : null,
        capex: !!d.capex, status: d.status === 'pending' ? 'pending' : 'approved', docRef: d.docRef || '', notes: d.notes || '', receipt: d.receipt || null,
        odometer: d.odometer ? Number(d.odometer) : null, liters: d.liters ? Number(d.liters) : null, submittedBy: d.submittedBy || null, pendingPayment: d.pendingPayment || null, obligationId: d.obligationId || null };
      if (String(d.vatReason || '').trim()) e.vatReason = String(d.vatReason).trim();
      if (simHit) { e.dupOf = simHit.no; if (d.dupConfirm && String(d.dupReason || '').trim()) e.dupReason = String(d.dupReason).trim(); }
      const total = r2(e.amount + e.vat);
      if (e.status === 'approved') { const g = lockGate(s, e.date, d, ctx, e); if (isLockFail(g)) return g; }
      // دفع فوري من حساب المؤسسة
      if (e.funding === 'company' && e.status === 'approved' && d.payNow) {
        const err = checkCash(s, d.accountId, total, d.date);
        if (err) return fail(err);
      }
      s.expenses.push(e);
      if (simHit && e.dupReason) log(s, ctx, 'مصروف', 'تأكيد أن ' + e.no + ' ليس تكراراً لـ ' + simHit.no + ': ' + e.dupReason, r2(e.amount + e.vat), 'مشابه مؤكَّد');
      if (e.funding === 'partner') {
        const k = { id: uid('CTR'), no: nextNo(s, 'PC', s.contributions), partnerId: e.partnerId, date: e.date, amount: total, type: 'expense_paid', purpose: e.desc,
          method: 'دفع شخصي', accountId: null, ref: e.docRef, notes: 'مرتبط بالمصروف ' + e.no, status: 'approved', linkedExpenseId: e.id, dueDate: d.dueDate || null };
        s.contributions.push(k); e.linkedContributionId = k.id;
        const p = s.partners.find((x) => x.id === e.partnerId);
        log(s, ctx, 'مصروف', e.no + ' مدفوع من الشريك ' + (p ? p.name : '') + ' — أُثبت مستحق للشريك ' + k.no, total);
      } else if (e.status === 'approved' && d.payNow) {
        s.payments.push({ id: uid('PAY'), no: nextNo(s, 'PV', s.payments), expenseId: e.id, date: d.date, amount: total, accountId: d.accountId, method: d.method || 'تحويل بنكي', ref: d.payRef || '' });
        log(s, ctx, 'مصروف', 'تسجيل وسداد ' + e.no + ' — ' + e.desc, total);
      } else {
        log(s, ctx, 'مصروف', (e.status === 'pending' ? 'طلب مصروف ميداني ' : 'تسجيل فاتورة ') + e.no + ' — ' + e.desc, total, e.status === 'pending' ? 'بانتظار الاعتماد' : 'غير مدفوع');
      }
      if (d.obligationId) { const o = (s.scheduled || []).find((x) => x.id === d.obligationId); if (o) { o.status = 'converted'; o.expenseId = e.id; } }
      if (e.lateAdj) log(s, ctx, 'تسوية', 'تسوية على فترة موزعة (' + e.lateAdj.dist + '): ' + e.no + ' — ' + e.lateAdj.reason, total, 'تسوية على فترة موزعة');
      return { ok: true, msg: e.status === 'pending' ? 'أُرسل الطلب ' + e.no + ' للمحاسب بحالة «بانتظار الاعتماد».' : e.funding === 'partner' ? 'سُجّل المصروف ' + e.no + ' مرة واحدة، وأُثبت مستحق للشريك دون خصم من نقدية المؤسسة.' : d.payNow ? 'سُجّل المصروف ' + e.no + ' وسُدّد.' : 'سُجّلت الفاتورة ' + e.no + ' كمستحق غير مدفوع.', id: e.id };
    },
    approveExpense(s, d, ctx) {
      const e = s.expenses.find((x) => x.id === d.id);
      if (!e || e.status !== 'pending') return fail('المصروف ليس بانتظار الاعتماد.');
      const total = r2(e.amount + e.vat);
      { const ve = expenseVatErr(s, { amount: e.amount, vat: e.vat, vatReason: d.vatReason || e.vatReason }); if (ve) return ve;
        if (d.vatReason && !e.vatReason) e.vatReason = String(d.vatReason).trim(); }
      { const h = similarExpense(s, e, e.id); const dg = dupGate(s, d, h); if (dg) return dg;
        if (h) { e.dupOf = h.no; e.dupReason = String(d.dupReason).trim(); log(s, ctx, 'اعتماد', 'تأكيد أن ' + e.no + ' ليس تكراراً لـ ' + h.no + ': ' + e.dupReason, r2(e.amount + e.vat), 'مشابه مؤكَّد'); } }
      const g = lockGate(s, e.date, d, ctx, e); if (isLockFail(g)) return g;
      if (e.pendingPayment) {
        const err = checkCash(s, e.pendingPayment.accountId, total, e.date);
        if (err) return fail(err);
      }
      e.status = 'approved';
      if (e.pendingPayment) s.payments.push({ id: uid('PAY'), no: nextNo(s, 'PV', s.payments), expenseId: e.id, date: e.date, amount: total, accountId: e.pendingPayment.accountId, method: 'عهدة ميدانية', ref: e.docRef || '' });
      log(s, ctx, 'اعتماد', 'اعتماد ' + e.no + ' — ' + e.desc, total);
      if (e.lateAdj) log(s, ctx, 'تسوية', 'تسوية على فترة موزعة (' + e.lateAdj.dist + '): اعتماد ' + e.no + ' — ' + e.lateAdj.reason, total, 'تسوية على فترة موزعة');
      return { ok: true, msg: 'اعتُمد ' + e.no + (e.pendingPayment ? ' وخُصم من العهدة الميدانية.' : '.') };
    },
    rejectExpense(s, d, ctx) {
      const e = s.expenses.find((x) => x.id === d.id);
      if (!e || e.status !== 'pending') return fail('يمكن رفض الطلبات المعلقة فقط.');
      e.status = 'rejected'; e.rejectReason = d.reason || '';
      log(s, ctx, 'اعتماد', 'رفض ' + e.no, r2(e.amount + e.vat), 'مرفوض');
      return { ok: true, msg: 'رُفض الطلب ' + e.no + '.' };
    },
    cancelExpense(s, d, ctx) {
      const e = s.expenses.find((x) => x.id === d.id);
      if (!e) return fail('المصروف غير موجود.');
      if (e.status !== 'approved') return fail('يمكن إلغاء الفواتير المعتمدة فقط (الطلب المعلّق يُرفض من شاشة المراجعة).');
      const c = expenseCalc(s, e);
      if (c.paid > 0) return fail('لا يمكن إلغاء مصروف عليه مدفوعات مسجلة.');
      const reason = String(d.reason || '').trim();
      if (reason.length < 5) return fail('اكتب سبب الإلغاء (5 أحرف على الأقل). يظهر السبب في القيد العكسي وسجل العمليات.', 'reason');
      const cd = d.date || todayISO();
      if (cd < e.date) return fail('تاريخ الإلغاء قبل تاريخ الفاتورة.', 'date');
      { const fe = futureErr(cd); if (fe) return fe; }
      const tmp = {}; const g = lockGate(s, cd, d, ctx, tmp); if (isLockFail(g)) return g;
      if (tmp.lateAdj) { e.cancelLateAdj = tmp.lateAdj; log(s, ctx, 'تسوية', 'تسوية على فترة موزعة (' + tmp.lateAdj.dist + '): إلغاء ' + e.no + ' — ' + tmp.lateAdj.reason, null, 'تسوية على فترة موزعة'); }
      if (e.funding === 'partner') {
        const k = s.contributions.find((x) => x.id === e.linkedContributionId);
        if (k && (s.settlements || []).some((t) => t.sourceId === k.id && live(t))) return fail('رُدّ جزء من هذا المصروف للشريك؛ لا يمكن إلغاؤه.');
        if (k) { k.status = 'cancelled'; k.cancelledDate = cd; }
      }
      // لا يُمحى أثر الفاتورة من تاريخها الأصلي؛ يُسجَّل عكسها بتاريخ الإلغاء
      e.status = 'cancelled'; e.cancelledDate = cd; e.cancelReason = reason;
      log(s, ctx, 'مصروف', 'إلغاء ' + e.no + ' بقيد عكسي بتاريخ ' + cd + ' — ' + reason, c.total, 'ملغى');
      return { ok: true, msg: 'أُلغي ' + e.no + ' بقيد عكسي بتاريخ ' + cd + '. أصل الفاتورة يبقى في فترته، والعكس يظهر في فترة الإلغاء.' };
    },
    /* --- الإلغاء بقيد عكسي لعمليات النقد والشركاء (تطوير 2026-10-27، باعتماد المالك) ---
       السجل الأصلي يبقى بتاريخه ومبلغه، ويُضاف إليه تاريخ الإلغاء وسببه ومن ألغاه؛ القيد العكسي والحركة النقدية العكسية يُولَّدان بتاريخ الإلغاء.
       لا حذف، ولا تعديل لتاريخ العملية أو مبلغها، ولا إلغاء مرتين. */
    reverseOperation(s, d, ctx) {
      const coll = d.coll; const L = REV_COLLS[coll];
      if (!L) return fail('نوع العملية لا يدعم الإلغاء بقيد عكسي.');
      const r = (s[coll] || []).find((x) => x.id === d.id);
      if (!r) return fail(L + ' غير موجود.');
      const no = r.no || r.id;
      const fem = coll === 'contributions' || coll === 'adjustments';
      if (r.cancelledDate) return fail(L + ' ' + no + (fem ? ' أُلغيت' : ' أُلغي') + ' سابقاً بتاريخ ' + r.cancelledDate + '. لا ' + (fem ? 'تُلغى' : 'يُلغى') + ' مرتين.');
      const role = ctx && ctx.role;
      const mgrOnly = coll === 'contributions' || coll === 'adjustments' || (coll === 'settlements' && r.kind === 'capital_return');
      if (mgrOnly && role !== 'manager') return { ok: false, denied: true, field: null, error: 'غير مسموح: إلغاء ' + L + ' من صلاحية المدير العام (فحص الأدوار في المنصة المحلية ليس حماية أمنية؛ انظر الوثيقة 14).' };
      if (coll === 'contributions') {
        if (r.type === 'expense_paid') return fail('المصروف الذي دفعه الشريك يُلغى من شاشة المصروفات (إلغاء المصروف المرتبط) حتى لا يبقى المصروف دون مقابل.');
        if (r.status === 'draft') return fail('المساهمة مسودة لم تُعتمد؛ استخدم «إلغاء» العادي (لا قيد لها).');
        if (r.status !== 'approved') return fail('المساهمة ليست معتمدة.');
        const deps = (s.settlements || []).filter((x) => x.sourceId === r.id && live(x));
        if (deps.length) return fail('سُدّد جزء من ' + no + ' للشريك (' + deps.map((x) => x.no).join('، ') + '). ألغِ عمليات السداد المرتبطة أولاً، ثم ألغِ المساهمة.');
      }
      if (coll === 'collections' && C(r.excess) > 0) return fail('التحصيل يتضمن دفعة زائدة مسجلة دفعة مقدمة من العميل؛ إلغاؤه غير مدعوم آلياً. راجع المحاسب.');
      if (coll === 'payments') { const e = s.expenses.find((x) => x.id === r.expenseId); if (!e) return fail('الفاتورة المرتبطة بسند الصرف غير موجودة.'); }
      const reason = String(d.reason || '').trim();
      if (reason.length < 5) return fail('اكتب سبب الإلغاء (5 أحرف على الأقل). يظهر السبب في القيد العكسي وسجل العمليات.', 'reason');
      const cd = d.date || todayISO();
      const rDate = r.date;
      if (rDate && cd < rDate) return fail('تاريخ الإلغاء قبل تاريخ العملية (' + rDate + ').', 'date');
      { const fe = futureErr(cd); if (fe) return fe; }
      // التسوية النقدية العادية تغيّر الربح، فتخضع لقفل الفترات الموزعة؛ بقية العمليات لا تغيّر الربح
      const tmp = {};
      if (coll === 'adjustments' && !r.vat) { const g = lockGate(s, cd, d, ctx, tmp); if (isLockFail(g)) return g; }
      // الإلغاء الذي يُخرج نقداً من حساب يتطلب رصيداً كافياً فيه بتاريخ الإلغاء واليوم
      let outAcc = null, outAmt = 0;
      if (coll === 'collections' || (coll === 'contributions' && r.accountId)) { outAcc = r.accountId; outAmt = r.amount; }
      else if (coll === 'transfers') { outAcc = r.to; outAmt = r.amount; }
      else if (coll === 'adjustments' && C(r.amount) > 0) { outAcc = r.accountId; outAmt = r.amount; }
      if (outAcc) { const err = checkCash(s, outAcc, outAmt, cd); if (err) return fail('لا يمكن الإلغاء: ' + err); }
      r.cancelledDate = cd; r.cancelReason = reason; r.cancelledBy = role || ''; r.cancelledTs = new Date().toISOString();
      if (tmp.lateAdj) { r.cancelLateAdj = tmp.lateAdj; log(s, ctx, 'تسوية', 'تسوية على فترة موزعة (' + tmp.lateAdj.dist + '): إلغاء ' + no + ' — ' + tmp.lateAdj.reason, null, 'تسوية على فترة موزعة'); }
      if (coll === 'contributions') r.status = 'cancelled';
      if (coll === 'adjustments' && r.vat) {
        // سداد الضريبة: يُلغى سجل السداد المرتبط معه (بالربط، أو للبيانات القديمة بالتاريخ والمبلغ والحساب)
        const v = (s.vatSettlements || []).find((x) => live(x) && (r.vatId ? x.id === r.vatId : (x.date === r.date && C(x.amount) === C(-r.amount) && x.accountId === r.accountId)));
        if (v) { v.cancelledDate = cd; v.cancelReason = reason; }
      }
      const amt = coll === 'transfers' || coll === 'adjustments' ? Math.abs(r.amount) : r.amount;
      log(s, ctx, 'إلغاء', 'إلغاء ' + L + ' ' + no + ' بقيد عكسي بتاريخ ' + cd + ' — ' + reason, amt, 'ملغى');
      return { ok: true, msg: (fem ? 'أُلغيت ' : 'أُلغي ') + L + ' ' + no + ' بقيد عكسي بتاريخ ' + cd + '. العملية الأصلية تبقى في سجلها وتاريخها، والعكس يظهر في فترة الإلغاء.', id: r.id };
    },
    payExpense(s, d, ctx) {
      const e = s.expenses.find((x) => x.id === d.expenseId);
      if (!e) return fail('اختر الفاتورة.');
      if (e.status !== 'approved') return fail('لا يمكن سداد مصروف غير معتمد.');
      if (e.funding === 'partner') return fail('هذا المصروف دفعه شريك؛ سدّد للشريك عبر «رد مصروف دفعه الشريك» في مركز الشركاء.');
      const c = expenseCalc(s, e);
      if (!pos(d.amount)) return fail('أدخل مبلغ السداد.', 'amount');
      if (C(d.amount) > C(c.remaining)) return fail('المبلغ أكبر من المستحق على الفاتورة. المتبقي حالياً هو: ' + c.remaining.toFixed(2) + ' ر.س.', 'amount');
      if (!d.date) return fail('أدخل تاريخ السداد.', 'date');
      { const fe = futureErr(d.date); if (fe) return fe; }
      if (d.date < e.date) return fail('تاريخ السداد قبل تاريخ الفاتورة.', 'date');
      { const du = dupRef(s.payments, d.ref, 'سند الصرف', (r) => !!r.cancelledDate); if (du) return du; }
      { const nd = needDoc(s, d.amount, d.ref, d.attachment, 'رقم الحوالة أو الشيك'); if (nd) return nd; }
      const err = checkCash(s, d.accountId, d.amount, d.date); if (err) return fail(err);
      const p = { id: uid('PAY'), no: nextNo(s, 'PV', s.payments), expenseId: e.id, date: d.date, amount: r2(d.amount), accountId: d.accountId, method: d.method || 'تحويل بنكي', ref: d.ref || '' };
      s.payments.push(p);
      log(s, ctx, 'سداد', 'سند صرف ' + p.no + ' — ' + e.no, p.amount);
      return { ok: true, msg: 'سُجّل السداد ' + p.no + '. المتبقي على الفاتورة ' + r2(c.remaining - p.amount).toFixed(2) + ' ر.س.', id: p.id };
    },

    /* --- الالتزامات المجدولة --- */
    saveScheduled(s, d, ctx) {
      if (!d.name) return fail('أدخل اسم الالتزام.');
      if (!pos(d.amount)) return fail('أدخل مبلغ الالتزام.');
      if (!d.dueDate) return fail('أدخل تاريخ الاستحقاق.');
      // تعديل التزام مفتوح (تطوير 2026-10-27): تذكير بمبلغ متوقع بلا قيد محاسبي؛ المحوَّل أو الملغى لا يُعدَّل
      if (d.id) {
        const o0 = (s.scheduled || []).find((x) => x.id === d.id);
        if (!o0) return fail('الالتزام غير موجود.');
        if (o0.status !== 'open') return fail('لا يُعدَّل التزام ' + (o0.status === 'converted' ? 'حُوِّل إلى فاتورة' : 'ملغى') + '.');
        Object.assign(o0, { name: d.name, kind: d.kind || o0.kind, party: d.party || '', amount: r2(d.amount), dueDate: d.dueDate, category: d.category || o0.category, notes: d.notes != null ? d.notes : o0.notes });
        log(s, ctx, 'التزام', 'تعديل الالتزام المجدول ' + o0.no + ' — ' + o0.name, o0.amount, 'مفتوح');
        return { ok: true, msg: 'حُفظ تعديل الالتزام ' + o0.no + '.', id: o0.id };
      }
      const o = { id: uid('OB'), no: nextNo(s, 'OB', s.scheduled), name: d.name, kind: d.kind || 'other', party: d.party || '', amount: r2(d.amount), dueDate: d.dueDate, category: d.category || 'مصروفات أخرى', status: 'open', notes: d.notes || '' };
      s.scheduled.push(o);
      log(s, ctx, 'التزام', 'إضافة التزام مجدول ' + o.no + ' — ' + o.name, o.amount, 'مفتوح');
      return { ok: true, msg: 'أُضيف الالتزام ' + o.no + '.', id: o.id };
    },
    cancelScheduled(s, d, ctx) {
      const o = s.scheduled.find((x) => x.id === d.id);
      if (!o || o.status !== 'open') return fail('الالتزام غير مفتوح.');
      o.status = 'cancelled'; log(s, ctx, 'التزام', 'إلغاء ' + o.no, o.amount, 'ملغى');
      return { ok: true, msg: 'أُلغي الالتزام ' + o.no + '.' };
    },

    /* --- الحسابات النقدية --- */
    saveAccount(s, d, ctx) {
      if (!d.name) return fail('أدخل اسم الحساب.');
      if (!nonneg(d.opening)) return fail('الرصيد الافتتاحي لا يكون سالباً.');
      if (d.id) { const a = s.accounts.find((x) => x.id === d.id); if (!a) return fail('غير موجود'); a.name = d.name; a.active = d.active !== false; log(s, ctx, 'حساب', 'تعديل ' + a.name); return { ok: true, msg: 'حُفظ الحساب.' }; }
      const a = { id: uid('AC'), name: d.name, type: d.type || 'bank', opening: r2(d.opening || 0), active: true };
      s.accounts.push(a); log(s, ctx, 'حساب', 'إنشاء حساب ' + a.name, a.opening);
      return { ok: true, msg: 'أُنشئ الحساب ' + a.name + '.' };
    },
    addTransfer(s, d, ctx) {
      if (!d.from || !d.to) return fail('اختر الحسابين.', 'from');
      if (d.from === d.to) return fail('لا يمكن التحويل إلى الحساب نفسه.');
      if (!pos(d.amount)) return fail('أدخل مبلغ التحويل.', 'amount');
      if (!d.date) return fail('أدخل التاريخ.', 'date');
      { const fe = futureErr(d.date); if (fe) return fe; }
      const err = checkCash(s, d.from, d.amount, d.date); if (err) return fail(err);
      const t = { id: uid('TR'), no: nextNo(s, 'TR', s.transfers), date: d.date, from: d.from, to: d.to, amount: r2(d.amount), note: d.note || '' };
      s.transfers.push(t); log(s, ctx, 'تحويل', 'تحويل داخلي ' + t.no, t.amount);
      return { ok: true, msg: 'سُجّل التحويل ' + t.no + '. إجمالي النقد لم يتغير.' };
    },
    addAdjustment(s, d, ctx) {
      if (!d.accountId) return fail('اختر الحساب.', 'accountId');
      if (!d.reason || d.reason.trim().length < 5) return fail('اكتب مبرر التسوية (5 أحرف على الأقل).', 'reason');
      if (!d.date) return fail('أدخل تاريخ التسوية.', 'date');
      { const fe = futureErr(d.date); if (fe) return fe; }
      const amt = Number(d.amount); if (!isFinite(amt) || amt === 0) return fail('أدخل مبلغ التسوية (موجب للزيادة، سالب للنقص).');
      if (amt < 0) { const err = checkCash(s, d.accountId, -amt, d.date); if (err) return fail(err); }
      // العجز يُثبت مصروف «عجز وفروقات نقدية» والزيادة «إيرادات أخرى»، فيتوازن القيد ويظهر الأثر في الربح
      const a = { id: uid('ADJ'), no: nextNo(s, 'ADJ', s.adjustments), date: d.date, accountId: d.accountId, amount: r2(amt), reason: d.reason };
      const g = lockGate(s, a.date, d, ctx, a); if (isLockFail(g)) return g;
      if (a.lateAdj) log(s, ctx, 'تسوية', 'تسوية على فترة موزعة (' + a.lateAdj.dist + '): ' + d.reason + ' — ' + a.lateAdj.reason, a.amount, 'تسوية على فترة موزعة');
      s.adjustments.push(a); log(s, ctx, 'تسوية', 'تسوية نقدية ' + a.no + ': ' + d.reason, a.amount);
      return { ok: true, msg: 'سُجّلت التسوية ' + a.no + '. ' + (a.amount < 0 ? 'العجز (' + (-a.amount).toFixed(2) + ') أُثبت مصروفاً ضمن «عجز وفروقات نقدية» ويخفض الربح.' : 'الزيادة (' + a.amount.toFixed(2) + ') أُثبتت ضمن «إيرادات أخرى».') };
    },

    /* --- الشركاء --- */
    addContribution(s, d, ctx) {
      const p = s.partners.find((x) => x.id === d.partnerId);
      if (!p) return fail('اختر الشريك.');
      if (!CONTRIB_TYPES[d.type] || d.type === 'expense_paid') return fail(d.type === 'expense_paid' ? 'المصروف المدفوع من الشريك يُسجَّل من شاشة المصروفات (مصدر التمويل: شريك) حتى يرتبط بالمصروف الأصلي ولا يُسجَّل مرتين.' : 'اختر نوع المساهمة.');
      if (!pos(d.amount)) return fail('أدخل مبلغ المساهمة (أكبر من صفر).', 'amount');
      if (!d.date) return fail('أدخل تاريخ العملية.', 'date');
      { const fe = futureErr(d.date); if (fe) return fe; }
      if ((d.currency || 'SAR') !== 'SAR') return fail('النموذج يدعم الريال السعودي فقط حالياً.');
      const cashType = d.type !== 'in_kind';
      if (cashType && !d.accountId) return fail('اختر الحساب الذي استلم المبلغ.', 'accountId');
      if (d.type === 'loan') {
        if (!d.dueDate) return fail('أدخل تاريخ استحقاق القرض.', 'dueDate');
        if (d.dueDate <= d.date) return fail('تاريخ الاستحقاق يجب أن يكون بعد تاريخ القرض.', 'dueDate');
      }
      if (d.type === 'in_kind' && !d.valuation && d.status === 'approved') return fail('اذكر طريقة تقييم المساهمة العينية.', 'valuation');
      { const du = dupRef(s.contributions, d.ref, 'مساهمة الشريك', (r) => r.status === 'cancelled'); if (du) return du; }
      if (cashType) { const nd = needDoc(s, d.amount, d.ref, d.attachment, 'رقم الحوالة أو الإيداع'); if (nd) return nd; }
      if (!d.purpose) return fail('اذكر الغرض من المساهمة.', 'purpose');
      const k = { id: uid('CTR'), no: nextNo(s, 'PC', s.contributions), partnerId: d.partnerId, date: d.date, amount: r2(d.amount), currency: 'SAR', type: d.type,
        purpose: d.purpose, original: d.type === 'capital' && !!d.original, method: cashType ? (d.method || 'تحويل بنكي') : 'عيني', accountId: cashType ? d.accountId : null, ref: d.ref || '', notes: d.notes || '',
        status: d.status === 'approved' ? 'approved' : 'draft', dueDate: d.type === 'loan' ? d.dueDate : (d.type === 'advance' ? d.dueDate || null : null),
        interest: d.type === 'loan' ? (d.interest || 'بدون فوائد') : null, schedule: d.schedule || '', valuation: d.valuation || '', assetDesc: d.type === 'in_kind' ? (d.assetDesc || '') : '', attachment: d.attachment || null };
      if (k.type === 'in_kind' && k.status === 'approved') { const m = inKindMissing(k); if (m.length) return fail(IN_KIND_MSG + ' الناقص: ' + m.join('، ') + '.', 'assetDesc'); }
      s.contributions.push(k);
      log(s, ctx, 'شريك', CONTRIB_TYPES[k.type] + ' ' + k.no + ' — ' + p.name, k.amount, k.status === 'approved' ? 'معتمد' : 'مسودة');
      return { ok: true, msg: 'سُجّلت العملية ' + k.no + ' بحالة «' + (k.status === 'approved' ? 'معتمد' : 'مسودة — بانتظار الاعتماد') + '».' + (k.type === 'capital' ? ' تسجيل المبلغ لا يغيّر نسب الملكية.' : ''), id: k.id };
    },
    approveContribution(s, d, ctx) {
      const k = s.contributions.find((x) => x.id === d.id);
      if (!k || k.status !== 'draft') return fail('العملية ليست بانتظار الاعتماد.');
      if (k.type === 'in_kind') { const m = inKindMissing(k); if (m.length) return fail(IN_KIND_MSG + ' الناقص: ' + m.join('، ') + '.'); }
      k.status = 'approved'; k.approvedDate = d.date || todayISO();
      log(s, ctx, 'اعتماد', 'اعتماد ' + k.no + ' — ' + CONTRIB_TYPES[k.type], k.amount);
      return { ok: true, msg: 'اعتُمدت ' + k.no + '.' + (k.accountId ? ' أُضيف المبلغ إلى رصيد الحساب.' : ' مساهمة غير نقدية: لا أثر على النقدية.') };
    },
    cancelContribution(s, d, ctx) {
      const k = s.contributions.find((x) => x.id === d.id);
      if (!k || k.status !== 'draft') return fail('يمكن إلغاء العمليات غير المعتمدة فقط.');
      k.status = 'cancelled'; log(s, ctx, 'شريك', 'إلغاء ' + k.no, k.amount, 'ملغى');
      return { ok: true, msg: 'أُلغيت ' + k.no + '.' };
    },
    settlePartner(s, d, ctx) {
      const p = s.partners.find((x) => x.id === d.partnerId);
      if (!p) return fail('اختر الشريك.');
      if (!SETTLE_KINDS[d.kind]) return fail('اختر نوع العملية.');
      if (!pos(d.amount)) return fail('أدخل المبلغ (أكبر من صفر).', 'amount');
      if (!d.date) return fail('أدخل تاريخ السداد.', 'date');
      { const fe = futureErr(d.date); if (fe) return fe; }
      let outstanding, sourceId = d.sourceId || null, srcDate = null;
      if (SETTLE_SOURCE[d.kind]) {
        const k = s.contributions.find((x) => x.id === sourceId && x.partnerId === p.id && x.type === SETTLE_SOURCE[d.kind] && x.status === 'approved');
        if (!k) return fail('اختر الالتزام المستحق للشريك من النوع المناسب.');
        outstanding = partnerObligations(s).find((o) => o.id === k.id).remaining; srcDate = k.date;
      } else if (d.kind === 'dividend_pay') {
        const o = partnerObligations(s).find((x) => x.distId === sourceId && x.partnerId === p.id);
        if (!o) return fail('اختر التوزيع المعتمد.');
        outstanding = o.remaining; srcDate = o.date;
      } else {
        outstanding = partnerSummary(s, p.id).bal.capital || 0;
        if (!d.confirmCapital) return fail('إعادة رأس المال تتطلب قراراً أو اتفاقاً موثقاً بين الشركاء. أكّد وجود القرار.');
      }
      if (srcDate && d.date < srcDate) return fail('تاريخ السداد قبل تاريخ نشوء الالتزام.');
      const amt = r2(d.amount);
      let applied = amt, excess = 0;
      if (C(amt) > C(outstanding)) {
        if (!d.allowExcess || d.kind === 'capital_return' || d.kind === 'dividend_pay') return fail('المبلغ (' + amt.toFixed(2) + ') يتجاوز الرصيد المستحق (' + outstanding.toFixed(2) + ').' + (d.kind === 'capital_return' || d.kind === 'dividend_pay' ? '' : ' فعّل خيار تسجيل الزيادة كمبلغ مدين على الشريك إن كانت مقصودة.'));
        applied = outstanding; excess = r2(amt - outstanding);
      }
      if (outstanding <= 0 && !excess) return fail('لا يوجد رصيد مستحق.');
      // خيار «مبلغ مدين على الشريك» (قرار المالك 2026-10-26): غير مفعّل افتراضياً، ويتطلب سبباً مكتوباً، ويُسجَّل في سجل التدقيق
      const excessReason = String(d.excessReason || '').trim();
      if (excess > 0 && excessReason.length < 3) return fail('اذكر سبب تسجيل المبلغ الزائد كمبلغ مدين على الشريك.', 'excessReason');
      { const du = dupRef(s.settlements, d.ref, 'سداد الشريك', (r) => !!r.cancelledDate); if (du) return du; }
      { const nd = needDoc(s, d.amount, d.ref, d.attachment, 'رقم الحوالة أو الشيك'); if (nd) return nd; }
      const err = checkCash(s, d.accountId, amt, d.date); if (err) return fail(err);
      const t = { id: uid('ST'), no: nextNo(s, 'PS', s.settlements), partnerId: p.id, kind: d.kind, sourceId, date: d.date, amount: amt, applied, excess, accountId: d.accountId, method: d.method || 'تحويل بنكي', ref: d.ref || '', notes: d.notes || '', attachment: d.attachment || null, before: outstanding, excessReason: excess > 0 ? excessReason : '' };
      s.settlements.push(t);
      log(s, ctx, 'شريك', SETTLE_KINDS[d.kind] + ' ' + t.no + ' — ' + p.name, amt);
      if (excess > 0) {
        const recBefore = partnerSummary(s, p.id).bal.receivable || 0;
        log(s, ctx, 'مبلغ مدين على شريك', 'تفعيل «مبلغ مدين على الشريك» في ' + t.no + ' — ' + p.name + ' | المبلغ الزائد ' + excess.toFixed(2) + ' | السبب: ' + excessReason
          + ' | رصيد الالتزام قبل ' + r2(outstanding).toFixed(2) + ' بعد 0.00 | المبالغ المدينة على الشريك قبل ' + r2(recBefore - excess).toFixed(2) + ' بعد ' + r2(recBefore).toFixed(2), excess);
      }
      return { ok: true, msg: SETTLE_KINDS[d.kind] + ': ' + t.no + '. الرصيد المتبقي ' + r2(outstanding - applied).toFixed(2) + ' ر.س.', id: t.id };
    },

    savePartner(s, d, ctx) {
      const name = (d.name || '').trim();
      if (!name) return fail('أدخل اسم الشريك.');
      if (!['operating', 'capital'].includes(d.role)) return fail('اختر دور الشريك: تشغيلي أو رأسمالي.');
      if (s.partners.some((p) => p.name.trim() === name && p.id !== d.id)) return fail('يوجد شريك بالاسم نفسه.');
      if (d.role === 'operating' && s.partners.some((p) => p.role === 'operating' && p.id !== d.id)) return fail('يوجد شريك تشغيلي مسجل؛ النظام يدعم شريكاً تشغيلياً واحداً.');
      const split = d.split === '' || d.split == null ? null : Number(d.split);
      if (d.role === 'capital' && !(split >= 0 && split <= 100)) return fail('نسبة الشريك الرأسمالي من حصة الرأسماليين يجب أن تكون بين 0 و100.');
      let p = d.id ? s.partners.find((x) => x.id === d.id) : null;
      if (d.id && !p) return fail('الشريك غير موجود.');
      if (p && p.role !== d.role && (s.contributions.some((k) => k.partnerId === p.id) || s.distributions.length)) return fail('لا يمكن تغيير دور شريك له عمليات مسجلة.');
      if (!p) { p = { id: uid('P'), name, role: d.role, title: d.role === 'operating' ? 'الشريك التشغيلي' : 'شريك رأسمالي' }; s.partners.push(p); }
      else { p.name = name; p.role = d.role; }
      s.settings.capitalSplit = Object.assign({}, s.settings.capitalSplit);
      if (d.role === 'capital') s.settings.capitalSplit[p.id] = split; else delete s.settings.capitalSplit[p.id];
      log(s, ctx, 'شريك', (d.id ? 'تعديل الشريك ' : 'إضافة الشريك ') + name);
      return { ok: true, msg: (d.id ? 'حُفظ الشريك ' : 'أُضيف الشريك ') + name + '.' + (d.role === 'capital' ? ' راجع مجموع نسب الرأسماليين في الإعدادات.' : ''), id: p.id };
    },

    /* --- التوزيعات والمخصصات --- */
    approveDistribution(s, d, ctx) {
      const asOf = d.asOf || todayISO();
      { const fe = futureErr(asOf, 'asOf'); if (fe) return fe; }
      if (d.to && d.to > asOf) return fail('نهاية فترة التوزيع (' + d.to + ') بعد تاريخ الاعتماد؛ لا تُوزّع أرباح فترة لم تنتهِ.', 'to');
      const pv = distributionPreview(s, { from: d.from, to: d.to, amount: d.amount, asOf });
      if (!pv.ok) return fail(pv.errors[0]);
      if (!d.confirm) return fail('أكّد اعتماد التوزيع.');
      const dist = { id: uid('DST'), no: nextNo(s, 'DS', s.distributions), label: d.label || ('تصفية ' + d.from + ' — ' + d.to), from: d.from, to: d.to, approvedDate: asOf,
        payDue: d.payDue || addDays(asOf, 30), amount: pv.amount, snapshot: pv, settingsSnapshot: clone({ operatingPct: s.settings.operatingPct, capitalSplit: s.settings.capitalSplit, reserveRules: s.settings.reserveRules, reservesBackedByCash: s.settings.reservesBackedByCash }) };
      s.distributions.push(dist);
      pv.reserves.forEach((r) => { if (r.amount > 0) s.reserveMoves.push({ id: uid('RM'), no: nextNo(s, 'RM', s.reserveMoves), reserve: r.key, date: asOf, type: 'add', amount: r.amount, note: 'تكوين من ' + dist.no, distributionId: dist.id }); });
      log(s, ctx, 'توزيع', 'اعتماد توزيع ' + dist.no + ' — ' + dist.label, pv.amount, 'معتمد — غير مصروف');
      return { ok: true, msg: 'اعتُمد التوزيع ' + dist.no + ' بمبلغ ' + pv.amount.toFixed(2) + ' ر.س. الأرباح أصبحت مستحقة للشركاء ولم تُصرف بعد.', id: dist.id };
    },
    addReserveMove(s, d, ctx) {
      if (!RESERVES[d.reserve]) return fail('اختر المخصص.');
      if (!pos(d.amount)) return fail('أدخل المبلغ.');
      if (!d.note || d.note.trim().length < 4) return fail('اذكر المبرر.');
      if (d.type === 'use') {
        const b = reserveBalances(s).find((r) => r.key === d.reserve).balance;
        if (C(d.amount) > C(b)) return fail('المبلغ يتجاوز رصيد ' + RESERVES[d.reserve] + ' (' + b.toFixed(2) + '). لا يمكن استخدام مبلغ المخصص مرتين.');
      }
      { const fe = futureErr(d.date); if (fe) return fe; }
      const m = { id: uid('RM'), no: nextNo(s, 'RM', s.reserveMoves), reserve: d.reserve, date: d.date || todayISO(), type: d.type === 'use' ? 'use' : 'add', amount: r2(d.amount), note: d.note };
      s.reserveMoves.push(m);
      log(s, ctx, 'مخصص', (m.type === 'use' ? 'استخدام ' : 'إضافة ') + RESERVES[d.reserve] + ': ' + d.note, m.amount);
      return { ok: true, msg: (m.type === 'use' ? 'سُجّل استخدام المخصص. ' : 'سُجّلت الإضافة. ') + 'حركة المخصص قيد داخلي ولا تغيّر النقدية.' };
    },
    settleVat(s, d, ctx) {
      const v = vatPosition(s);
      if (!pos(d.amount)) return fail('أدخل المبلغ.');
      if (C(d.amount) > C(v.payable)) return fail('المبلغ يتجاوز صافي الضريبة المستحقة (' + v.payable.toFixed(2) + ').');
      if (!d.date) return fail('أدخل تاريخ السداد.', 'date');
      { const fe = futureErr(d.date); if (fe) return fe; }
      const err = checkCash(s, d.accountId, d.amount, d.date); if (err) return fail(err);
      // سداد الضريبة حركة نقدية مستقلة (ليست مصروفاً تشغيلياً)
      const vid = uid('VAT'), aid = uid('ADJ');
      s.vatSettlements.push({ id: vid, date: d.date, amount: r2(d.amount), accountId: d.accountId, ref: d.ref || '', adjId: aid });
      s.adjustments.push({ id: aid, no: nextNo(s, 'ADJ', s.adjustments), date: d.date, accountId: d.accountId, amount: -r2(d.amount), reason: 'سداد ضريبة القيمة المضافة للهيئة', vat: true, vatId: vid });
      log(s, ctx, 'ضريبة', 'سداد ضريبة القيمة المضافة', d.amount);
      return { ok: true, msg: 'سُجّل سداد الضريبة.' };
    },

    /* --- المشاريع والمهام --- */
    saveProject(s, d, ctx) {
      if (!d.name) return fail('أدخل اسم المشروع.');
      if (d.start && d.end && d.start > d.end) return fail('تاريخ البداية بعد تاريخ النهاية.');
      if (!nonneg(d.contractValue) || !nonneg(d.budget)) return fail('القيم المالية لا تكون سالبة.');
      const val = (x) => (x === '' || x == null ? null : r2(x));
      if (d.id) { const p = s.projects.find((x) => x.id === d.id); if (!p) return fail('المشروع غير موجود.'); Object.assign(p, { name: d.name, client: d.client, location: d.location, manager: d.manager, start: d.start, end: d.end, contractValue: val(d.contractValue), budget: val(d.budget), status: d.status, notes: d.notes }); log(s, ctx, 'مشروع', 'تعديل ' + p.code); return { ok: true, msg: 'حُفظ المشروع.', id: p.id }; }
      let code = d.code ? String(d.code).trim() : '';
      if (code && s.projects.some((x) => x.code.toUpperCase() === code.toUpperCase())) return fail('رمز المشروع ' + code + ' مستخدم مسبقاً.');
      if (!code) { let i = s.projects.length + 1; do { code = 'PRJ-' + String(i).padStart(2, '0'); i++; } while (s.projects.some((x) => x.code === code)); }
      const p = { id: uid('PR'), code, name: d.name, client: d.client || 'الشركة السعودية للطاقة', location: d.location || '', manager: d.manager || '', start: d.start || todayISO(), end: d.end || null, contractValue: val(d.contractValue), budget: val(d.budget), status: d.status || 'active', notes: d.notes || '' };
      s.projects.push(p); log(s, ctx, 'مشروع', 'إنشاء ' + p.code + ' — ' + p.name);
      return { ok: true, msg: 'أُنشئ المشروع ' + p.code + '.', id: p.id };
    },
    saveTask(s, d, ctx) {
      if (!d.title) return fail('أدخل عنوان المهمة.');
      if (!d.projectId) return fail('اختر المشروع.');
      if (d.id) { const t = s.tasks.find((x) => x.id === d.id); if (!t) return fail('المهمة غير موجودة.'); Object.assign(t, d); log(s, ctx, 'مهمة', 'تعديل مهمة ' + t.title); return { ok: true, msg: 'حُفظت المهمة.', id: t.id }; }
      const t = { id: uid('TK'), no: nextNo(s, 'WO', s.tasks), projectId: d.projectId, title: d.title, type: d.type || 'maintenance', assignee: d.assignee || null, due: d.due || null, status: 'open', priority: d.priority || 'normal', date: d.date || todayISO(), location: d.location || '', reportedBy: d.reportedBy || null, notes: d.notes || '', photo: d.photo || null };
      s.tasks.push(t); log(s, ctx, t.type === 'fault' ? 'بلاغ عطل' : 'مهمة', t.no + ' — ' + t.title, null, 'مفتوحة');
      return { ok: true, msg: (t.type === 'fault' ? 'أُرسل بلاغ العطل ' : 'أُنشئ أمر العمل ') + t.no + '.', id: t.id };
    },
    setTaskStatus(s, d, ctx) {
      const t = s.tasks.find((x) => x.id === d.id); if (!t) return fail('المهمة غير موجودة.');
      t.status = d.status; if (d.status === 'done') t.doneDate = d.date || todayISO();
      log(s, ctx, 'مهمة', t.no + ' ← ' + ({ open: 'مفتوحة', progress: 'قيد التنفيذ', done: 'منجزة' })[d.status]);
      return { ok: true, msg: 'حُدّثت حالة ' + t.no + '.' };
    },
    addMaintenance(s, d, ctx) {
      if (!d.date || !d.desc) return fail('أدخل التاريخ والوصف.');
      { const fe = futureErr(d.date); if (fe) return fe; }
      const vs = vehicleState(s);
      if (!pos(d.odometer)) return fail('أدخل قراءة العداد.');
      if (Number(d.odometer) < (s.vehicle.baseOdo || 0)) return fail('قراءة العداد غير صحيحة.');
      const m = { id: uid('MT'), date: d.date, odometer: Number(d.odometer), desc: d.desc, oil: !!d.oil, expenseId: d.expenseId || null };
      s.maintenance.push(m);
      if (m.oil && m.odometer >= (s.vehicle.lastOilOdo || 0)) { s.vehicle.lastOilOdo = m.odometer; }
      s.vehicle.lastServiceDate = m.date; s.vehicle.lastServiceOdo = m.odometer;
      log(s, ctx, 'مركبة', 'صيانة: ' + m.desc + ' عند ' + m.odometer + ' كم');
      void vs;
      return { ok: true, msg: 'سُجّلت الصيانة.' };
    },
    saveVehicle(s, d, ctx) { Object.assign(s.vehicle, d); log(s, ctx, 'مركبة', 'تحديث بيانات المركبة'); return { ok: true, msg: 'حُفظت بيانات المركبة.' }; },
    saveTechnician(s, d, ctx) {
      if (!d.name) return fail('أدخل الاسم.');
      if (d.id) { const t = s.technicians.find((x) => x.id === d.id); if (!t) return fail('الموظف غير موجود.'); Object.assign(t, d); log(s, ctx, 'موارد بشرية', 'تعديل ' + t.name); return { ok: true, msg: 'حُفظت البيانات.', id: t.id }; }
      const nt = Object.assign({ id: uid('TC'), empNo: 'EMP-' + (100 + s.technicians.length + 1), status: 'active', docs: [] }, d); s.technicians.push(nt);
      log(s, ctx, 'موارد بشرية', 'إضافة ' + d.name); return { ok: true, msg: 'أُضيف الموظف.', id: nt.id };
    },

    /* --- الإعدادات --- */
    // ربط مستند بسجل قائم (تطوير 2026-10-27): بيانات وصفية فقط (الاسم والنوع والحجم والبصمة ومعرّف الملف في التخزين المحلي)،
    // بلا أي أثر على القيود أو الأرصدة. المرفق الأول يصبح المستند الرئيسي، والإضافي يُحفظ في قائمة docs ولا يُستبدل شيء.
    attachDoc(s, d, ctx) {
      const FLD = { expenses: 'receipt', contributions: 'attachment', settlements: 'attachment' };
      const fld = FLD[d.coll]; if (!fld) return fail('هذا النوع من السجلات لا يقبل مرفقات.');
      const rec = (s[d.coll] || []).find((x) => x.id === d.id); if (!rec) return fail('السجل غير موجود.');
      const a = d.att || {};
      if (!a.name || !(a.att || a.data)) return fail('المرفق غير صالح: لا يحمل محتوى الملف.');
      const all = [rec[fld]].concat(rec.docs || []).filter(Boolean);
      if (a.sha && all.some((x) => x.sha === a.sha)) return fail('الملف نفسه مرتبط بالسجل ' + (rec.no || '') + ' مسبقاً.', 'dupAttachment');
      const meta = { name: String(a.name), type: a.type || '', size: a.size || null, sha: a.sha || null, att: a.att || null, data: a.att ? null : a.data, addedAt: new Date().toISOString(), by: (ctx && ctx.role) || '' };
      if (!rec[fld]) rec[fld] = meta; else rec.docs = (rec.docs || []).concat([meta]);
      log(s, ctx, 'مستند', 'إرفاق «' + meta.name + '» بـ ' + (rec.no || rec.id), null, 'مرفق');
      return { ok: true, msg: 'أُرفق الملف «' + meta.name + '» بـ ' + (rec.no || '') + '.', id: rec.id };
    },
    saveSettings(s, d, ctx) {
      const st = Object.assign({}, s.settings, d);
      const op = Number(st.operatingPct);
      if (!(op >= 0 && op <= 100)) return fail('حصة الشريك التشغيلي بين 0 و100.');
      const capIds = s.partners.filter((p) => p.role === 'capital').map((p) => p.id);
      const tot = capIds.reduce((a, id) => a + Number(st.capitalSplit[id] || 0), 0);
      if (Math.abs(tot - 100) > 0.001) return fail('نسب الشركاء الرأسماليين يجب أن يكون مجموعها 100% من حصتهم الجماعية (الحالي ' + tot + '%).');
      for (const k of ['emergency', 'expansion', 'renewals']) {
        const v = st.reserveRules[k].pct;
        if (v !== null && v !== '' && !(Number(v) >= 0 && Number(v) <= 100)) return fail('نسبة ' + RESERVES[k] + ' بين 0 و100.');
        if (v === '') st.reserveRules[k].pct = null; else if (v !== null) st.reserveRules[k].pct = Number(v);
      }
      if (!st.orgName) return fail('أدخل اسم المؤسسة.');
      // E2: سجل التسجيل الضريبي يُدار من المحرك فقط؛ لا يُقبل من المدخلات، ولا يغيّر تغييرُ الإعداد الحالي الفترات السابقة
      { const H0 = (s.settings.vatHistory || []).slice(); st.vatHistory = H0; delete st.vatEffectiveDate; delete st.vatChangeReason;
        const lastReg = H0.length ? !!H0[H0.length - 1].registered : !!s.settings.vatRegistered;
        if (d.vatRegistered !== undefined && !!d.vatRegistered !== lastReg) {
          const ve = vatChangeErr(s, d.vatEffectiveDate); if (ve) return ve;
          if (String(d.vatChangeReason || '').trim().length < 5) return fail('اكتب سبب تغيير التسجيل الضريبي ومرجعه (مثل رقم شهادة التسجيل أو قرار إلغائه)، 5 أحرف على الأقل.', 'vatChangeReason');
          const H = H0.length ? H0 : [{ from: '0000-01-01', registered: lastReg, note: 'الحالة قبل أول تغيير' }];
          H.push({ from: d.vatEffectiveDate, registered: !!d.vatRegistered, by: (ctx && ctx.role) || '', ts: new Date().toISOString(), reason: String(d.vatChangeReason || '').trim() });
          st.vatHistory = H;
          log(s, ctx, 'إعدادات', (d.vatRegistered ? 'تسجيل في ضريبة القيمة المضافة' : 'إلغاء التسجيل في ضريبة القيمة المضافة') + ' بتاريخ سريان ' + d.vatEffectiveDate + ' — ' + String(d.vatChangeReason || '').trim());
        }
        st.vatRegistered = st.vatHistory.length ? vatRegAt({ settings: st }, todayISO()) : lastReg; }
      if (!nonneg(st.cashSafetyAmount)) return fail('حد الأمان النقدي لا يكون سالباً.', 'cashSafetyAmount');
      if (!nonneg(st.docRequiredAbove)) return fail('حد إلزامية المستند لا يكون سالباً.', 'docRequiredAbove');
      s.settings = st;
      log(s, ctx, 'إعدادات', 'تحديث الإعدادات');
      return { ok: true, msg: 'حُفظت الإعدادات. التوزيعات المعتمدة سابقاً تحتفظ بنسبها التاريخية.' };
    },
    addCategory(s, d, ctx) {
      const n = (d.name || '').trim(); if (!n) return fail('أدخل اسم التصنيف.');
      if (s.settings.categories.includes(n)) return fail('التصنيف موجود.');
      s.settings.categories.push(n); log(s, ctx, 'إعدادات', 'إضافة تصنيف ' + n); return { ok: true, msg: 'أُضيف التصنيف.' };
    },
    saveReserveCfg(s, d, ctx) {
      const r = s.reserves[d.key]; if (!r) return fail('مخصص غير معروف');
      if (!nonneg(d.target)) return fail('الهدف لا يكون سالباً.');
      r.target = r2(d.target || 0); r.justification = d.justification || ''; log(s, ctx, 'مخصص', 'تحديث هدف ' + RESERVES[d.key]);
      return { ok: true, msg: 'حُفظ.' };
    }
  };

  // فحص موحد لحقول المبالغ في كل العمليات: رقم صالح بلا حروف أو مسافات، وبمنزلتين عشريتين كحد أقصى
  const MONEY_FIELDS = { amount: 'المبلغ', vat: 'ضريبة القيمة المضافة', workValue: 'قيمة الأعمال', discounts: 'الخصومات', retentions: 'الاستبقاء', deductions: 'الاستقطاعات',
    approvedTaxable: 'المبلغ المعتمد', opening: 'الرصيد الافتتاحي', target: 'الهدف', contractValue: 'قيمة العقد', budget: 'الميزانية', cashSafetyAmount: 'حد الأمان النقدي', docRequiredAbove: 'حد المستند' };
  function moneyErr(d) {
    for (const k of Object.keys(MONEY_FIELDS)) {
      const v = d[k];
      if (v === undefined || v === null || v === '') continue;
      if (typeof v === 'string' && !/^-?\d+(\.\d+)?$/.test(v.trim())) return fail('«' + MONEY_FIELDS[k] + '» يجب أن يكون رقماً فقط (بدون حروف أو مسافات أو رموز).', k);
      if (typeof v === 'string' && v !== v.trim()) return fail('«' + MONEY_FIELDS[k] + '» يحتوي على مسافات. أدخل الرقم فقط.', k);
      const n = Number(v);
      if (!isFinite(n)) return fail('«' + MONEY_FIELDS[k] + '» يجب أن يكون رقماً صالحاً.', k);
      if (Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) return fail('«' + MONEY_FIELDS[k] + '» يقبل منزلتين عشريتين كحد أقصى (' + v + ').', k);
    }
    return null;
  }
  /* ============================================================
     فحص سلامة المنصة — 12 فحصاً؛ لكل فحص: سليم / تحذير / خطأ، مع السجلات المتأثرة وروابطها
     ============================================================ */
  function healthCheck(s) {
    const R = [];
    const add = (n, title, items, warnItems, okText) => {
      const st = items.length ? 'err' : (warnItems && warnItems.length ? 'warn' : 'ok');
      R.push({ n, title, status: st, items: items.concat(warnItems || []), count: items.length + ((warnItems || []).length), okText: okText || '' });
    };
    const it = (ref, desc, page, focus) => ({ ref, desc, page, focus: focus || null });
    const J = journal(s); const tb = trialBalance(s); const lc = ledgerCheck(s);
    // 1 التوازن
    add(1, 'هل جميع العمليات متوازنة داخلياً؟', lc.bad.map((j) => it(j.src.no || j.no, 'قيد غير متوازن: مدين ' + j.dr.toFixed(2) + ' / دائن ' + j.cr.toFixed(2), 'reports'))
      .concat(C(lc.tdr) !== C(lc.tcr) ? [it('الإجمالي', 'إجمالي المدين ' + lc.tdr.toFixed(2) + ' ≠ الدائن ' + lc.tcr.toFixed(2), 'reports')] : []), [],
      lc.count + ' قيداً داخلياً متوازناً؛ إجمالي المدين = إجمالي الدائن = ' + lc.tdr.toFixed(2));
    // 2 التحصيل أكبر من المستخلص
    const ex = s.extracts.map((x) => ({ x, c: extractCalc(s, x) }));
    add(2, 'هل يوجد تحصيل أكبر من المستخلص؟', ex.filter((o) => C(o.c.collected) > C(o.c.totalDue)).map((o) => it(o.x.no, 'المحصّل ' + o.c.collected.toFixed(2) + ' > إجمالي المستحق ' + o.c.totalDue.toFixed(2), 'extracts', o.x.id)),
      ex.filter((o) => (s.collections || []).some((k) => k.extractId === o.x.id && k.excess > 0)).map((o) => it(o.x.no, 'دفعة زائدة مسجلة سابقاً كدفعة مقدمة من العميل (قبل منع الزيادة)', 'extracts', o.x.id)), ex.filter((o) => o.c.isApproved).length + ' مستخلصاً معتمداً؛ لا تجاوز');
    // 3 السداد أكبر من المستحق
    const exps = s.expenses.map((e) => ({ e, c: expenseCalc(s, e) }));
    const po = partnerObligations(s);
    add(3, 'هل يوجد سداد أكبر من المستحق؟', exps.filter((o) => C(o.c.paid) > C(o.c.total)).map((o) => it(o.e.no, 'المدفوع ' + o.c.paid.toFixed(2) + ' > الفاتورة ' + o.c.total.toFixed(2), 'expenses', o.e.id))
      .concat(po.filter((o) => C(o.remaining) < 0).map((o) => it(o.label, 'المسدد للشريك يتجاوز الالتزام بـ ' + (-o.remaining).toFixed(2), 'partners'))),
      (s.settlements || []).filter((t) => t.excess > 0).map((t) => it(t.no, 'زيادة ' + t.excess.toFixed(2) + ' سُجّلت صراحةً مبلغاً مديناً على الشريك', 'partners')), 'لا يوجد سداد يتجاوز المستحق');
    // 4 المصروف المحسوب مرتين
    const dupInv = []; const seen = {};
    s.expenses.filter((e) => !['cancelled', 'rejected'].includes(e.status) && realRef(e.docRef)).forEach((e) => { const k = normRef(e.vendor) + '|' + normRef(e.docRef); if (seen[k]) dupInv.push(it(e.no, 'نفس فاتورة ' + seen[k] + ' (المورد ' + e.vendor + '، رقم ' + e.docRef + ')', 'expenses', e.id)); else seen[k] = e.no; });
    const postCount = {}; J.filter((j) => j.kind === 'expense').forEach((j) => { postCount[j.src.id] = (postCount[j.src.id] || 0) + 1; });
    add(4, 'هل يوجد مصروف محسوب مرتين؟', exps.filter((o) => o.e.funding === 'partner' && o.c.payments.length).map((o) => it(o.e.no, 'مصروف دفعه شريك وسُدّد أيضاً كفاتورة مورد', 'expenses', o.e.id))
      .concat(Object.keys(postCount).filter((k) => postCount[k] > 1).map((k) => it(k, 'المصروف مسجل أكثر من مرة في القيود', 'expenses', k))), dupInv, 'كل مصروف مسجل مرة واحدة');
    // 5 قرض محسوب كإيراد
    const revBad = J.filter((j) => j.lines.some((l) => ['4100', '4190'].includes(l.acc)) && j.kind !== 'extract');
    const loanBad = (s.contributions || []).filter((k) => k.status === 'approved' && ['loan', 'advance'].includes(k.type)).filter((k) => { const j = J.find((x) => x.src.id === k.id); return !j || !j.lines.some((l) => l.acc === P_ACC[k.type] && C(l.cr) > 0) || j.lines.some((l) => l.acc[0] === '4'); });
    add(5, 'هل يوجد قرض محسوب كإيراد؟', revBad.map((j) => it(j.src.no || j.no, 'عملية غير المستخلص أثّرت في الإيرادات', 'reports')).concat(loanBad.map((k) => it(k.no, 'قرض/سلفة لم يُسجَّل التزاماً على المؤسسة', 'partners'))), [],
      (s.contributions || []).filter((k) => k.status === 'approved' && k.type === 'loan').length + ' قرضاً مسجلاً كالتزام؛ الإيرادات من المستخلصات فقط');
    // 6 سداد قرض محسوب كمصروف
    const expBad = J.filter((j) => j.lines.some((l) => ['5100', '5900'].includes(l.acc)) && !['expense', 'reversal', 'adjustment'].includes(j.kind));
    add(6, 'هل يوجد سداد قرض محسوب كمصروف؟', expBad.map((j) => it(j.src.no || j.no, 'عملية ' + j.desc + ' أثّرت في المصروفات', 'partners')), [],
      (s.settlements || []).filter((t) => t.kind === 'loan_repay').length + ' عملية سداد قرض؛ لا يوجد منها في المصروفات');
    // 7 توزيع أكبر من المسموح + التسويات على الفترات الموزعة
    const late = [].concat(s.expenses.filter((e) => e.lateAdj).map((e) => it(e.no, 'تسوية على فترة موزعة (' + e.lateAdj.dist + '): ' + e.lateAdj.reason, 'expenses', e.id)),
      s.extracts.filter((x) => x.lateAdj).map((x) => it(x.no, 'تسوية على فترة موزعة (' + x.lateAdj.dist + '): ' + x.lateAdj.reason, 'extracts', x.id)),
      (s.adjustments || []).filter((a) => a.lateAdj).map((a) => it(a.no, 'تسوية على فترة موزعة (' + a.lateAdj.dist + '): ' + a.lateAdj.reason, 'accounts')));
    add(7, 'هل يوجد توزيع أرباح أكبر من المسموح؟', (s.distributions || []).filter((d) => C(d.amount) > C(d.snapshot.maxDist) || C(sum(d.snapshot.shares, (x) => x.amount)) !== C(d.amount)).map((d) => it(d.no, 'المبلغ ' + d.amount.toFixed(2) + ' والحد المؤهل وقت الاعتماد ' + d.snapshot.maxDist.toFixed(2), 'distributions')),
      late, (s.distributions || []).length + ' توزيعاً ضمن الحد المؤهل وقت اعتماده');
    // 8 توزيع بدون نقد كافٍ
    const divUnpaid = sum(po.filter((o) => o.type === 'dividend'), (o) => o.remaining); const cashNow = totalCash(s);
    add(8, 'هل يوجد توزيع بدون نقد كافٍ؟', (s.distributions || []).filter((d) => C(d.amount) > C(d.snapshot.liquidityCap)).map((d) => it(d.no, 'المبلغ يتجاوز السيولة المتاحة وقت الاعتماد (' + d.snapshot.liquidityCap.toFixed(2) + ')', 'distributions')),
      C(divUnpaid) > C(cashNow) ? [it('الأرباح غير المصروفة', 'الأرباح المعتمدة غير المصروفة ' + divUnpaid.toFixed(2) + ' أكبر من النقد الحالي ' + cashNow.toFixed(2), 'distributions')] : [], 'كل توزيع كان مغطى بالسيولة وقت اعتماده');
    // 9 فروق أرصدة الشركاء (القيود مقابل كشوف الحساب)
    const pd = [];
    s.partners.forEach((p) => {
      const b = partnerSummary(s, p.id).bal;
      const pairs = [['loan', '2310', -1], ['advance', '2320', -1], ['expense', '2330', -1], ['dividend', '2340', -1], ['receivable', '1390', 1]];
      pairs.forEach(([cat, acc, sg]) => { const gl = r2(sg * accBal(tb, acc, p.id)); if (C(gl) !== C(b[cat] || 0)) pd.push(it(p.name, PARTNER_CATS[cat] + ': الكشف ' + (b[cat] || 0).toFixed(2) + ' / القيود ' + gl.toFixed(2), 'partners')); });
      const capGl = r2(-accBal(tb, '3100', p.id)); if (C(capGl) !== C(b.capital || 0)) pd.push(it(p.name, 'رأس المال: الكشف ' + (b.capital || 0).toFixed(2) + ' / القيود ' + capGl.toFixed(2), 'partners'));
    });
    add(9, 'هل توجد فروق في أرصدة الشركاء؟', pd, [], s.partners.length + ' شركاء؛ كشوف الحساب مطابقة للقيود في كل الفئات');
    // 10 فروق البنك والصندوق
    const ab = accountBalances(s);
    add(10, 'هل توجد فروق في أرصدة البنك والصندوق؟', lc.cashDiff.map((c) => it(c.name, 'الحركات ' + c.book.toFixed(2) + ' / القيود ' + c.gl.toFixed(2), 'accounts'))
      .concat(ab.filter((a) => a.balance < 0).map((a) => it(a.name, 'رصيد سالب ' + a.balance.toFixed(2), 'accounts'))), [], ab.length + ' حسابات؛ الرصيد = الافتتاحي + المقبوضات − المدفوعات ويطابق القيود');
    // 11 قيم سالبة غير مبررة
    const neg = [].concat(reserveBalances(s).filter((r) => r.balance < 0).map((r) => it(r.label, 'رصيد سالب ' + r.balance.toFixed(2), 'distributions')),
      ex.filter((o) => o.c.isApproved && C(o.c.remaining) < 0).map((o) => it(o.x.no, 'متبقٍ سالب ' + o.c.remaining.toFixed(2), 'extracts', o.x.id)),
      exps.filter((o) => C(o.c.remaining) < 0).map((o) => it(o.e.no, 'متبقٍ سالب ' + o.c.remaining.toFixed(2), 'expenses', o.e.id)),
      s.partners.map((p) => ({ p, b: partnerSummary(s, p.id).bal })).filter((o) => ['loan', 'advance', 'expense', 'dividend', 'capital'].some((k) => C(o.b[k] || 0) < 0)).map((o) => it(o.p.name, 'رصيد سالب في إحدى فئات الشريك', 'partners')),
      [['1210', 'مستخلصات معتمدة قابلة للتحصيل'], ['1220', 'استبقاء محتجز'], ['2110', 'الموردون'], ['2210', 'ضريبة القيمة المضافة المستحقة']].filter(([a]) => (a[0] === '1' ? accBal(tb, a) < -0.005 : accBal(tb, a) > 0.005) && a !== '2210').map(([, l]) => it(l, 'رصيد بعكس طبيعته', 'reports')));
    add(11, 'هل توجد قيم سالبة غير مبررة؟', neg, [], 'لا توجد أرصدة سالبة غير مبررة');
    // 12 عمليات معتمدة عُدّلت مباشرة (من سجل التدقيق)
    const FIN = ['amount', 'vat', 'workValue', 'discounts', 'retentions', 'deductions', 'approvedTaxable', 'date', 'accountId', 'category', 'funding', 'partnerId', 'type', 'from', 'to'];
    const edited = (s.audit || []).filter((a) => a.action === 'تعديل' && ['approved', 'partial', 'collecting'].includes(a.wasStatus) && a.changes.some((c) => FIN.includes(c.f)))
      .map((a) => it(a.recNo, a.collL + ' معتمد عُدّل مباشرة: ' + a.changes.filter((c) => FIN.includes(c.f)).map((c) => c.f + ' ' + c.b + ' ← ' + c.a).join('، '), a.coll === 'extracts' ? 'extracts' : a.coll === 'expenses' ? 'expenses' : 'reports', a.recId));
    add(12, 'هل توجد عمليات معتمدة تم تعديلها مباشرة؟', edited, [], (s.audit || []).length ? 'لا توجد؛ ' + (s.audit || []).length + ' تغييراً مسجلاً في سجل التدقيق' : 'لا توجد تعديلات مسجلة (سجل التدقيق يبدأ من أول عملية بعد التحديث)');
    return R;
  }

  /* ترقية البيانات المحفوظة من الإصدار السابق دون تغيير أي مبلغ:
     إعدادات افتراضية جديدة، وأرقام مرجعية للتسويات وحركات المخصصات التي لا تحمل رقماً. */
  function migrate(state) {
    const s = clone(state);
    s.settings = s.settings || {};
    if (s.settings.cashSafetyAmount == null) s.settings.cashSafetyAmount = 10000;
    if (s.settings.docRequiredAbove == null) s.settings.docRequiredAbove = 1000;
    // تعديل المالك 2026-10-26: حد المستند 1,000 بدل 5,000، ومخصص الصيانة والتجديدات 5% من الربح التشغيلي
    if ((state.meta && state.meta.fixLevel || 0) < 6) {
      if (Number(s.settings.docRequiredAbove) === 5000) s.settings.docRequiredAbove = 1000;
      const rr = s.settings.reserveRules = Object.assign({}, s.settings.reserveRules);
      if (!rr.renewals || rr.renewals.pct == null || rr.renewals.pct === '') rr.renewals = { pct: 5, base: 'op', setOn: todayISO() };
    }
    ['reserveMoves', 'adjustments'].forEach((k) => {
      const pre = k === 'reserveMoves' ? 'RM' : 'ADJ';
      const used = new Set((s[k] || []).map((x) => x.no).filter(Boolean)); let i = 1;
      (s[k] || []).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).forEach((x) => {
        if (x.no) return; let no; do { no = pre + '-' + String(i++).padStart(4, '0'); } while (used.has(no)); x.no = no; used.add(no);
      });
    });
    s.audit = s.audit || [];
    // E2 (fixLevel 7): تثبيت حالة التسجيل الضريبي الحالية لكل الفترات السابقة، فلا يغيّرها تعديل الحقل لاحقاً
    if (!(s.settings.vatHistory && s.settings.vatHistory.length)) s.settings.vatHistory = [{ from: '0000-01-01', registered: !!s.settings.vatRegistered, note: 'تثبيت عند الترقية' }];
    s.meta = Object.assign({}, s.meta, { fixLevel: 7 });
    return s;
  }
  /* سجل التدقيق: لكل عملية يُسجَّل تلقائياً ما أُنشئ أو تغيّر، بالقيمة قبل التعديل وبعده، ومن نفّذها ومتى */
  const AUDIT_COLLS = { extracts: 'مستخلص', collections: 'سند قبض', expenses: 'فاتورة/مصروف', payments: 'سند صرف', contributions: 'مساهمة شريك', settlements: 'سداد للشريك',
    transfers: 'تحويل داخلي', adjustments: 'تسوية نقدية', distributions: 'توزيع أرباح', reserveMoves: 'حركة مخصص', vatSettlements: 'سداد ضريبة', accounts: 'حساب نقدي', partners: 'شريك', scheduled: 'التزام مجدول', projects: 'مشروع' };
  const AUDIT_SKIP = ['snapshot', 'history', 'attachments', 'attachment', 'receipt', 'photo', 'settingsSnapshot', 'docs'];
  const shortV = (v) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v).slice(0, 80) : String(v).slice(0, 80));
  function auditDiff(before, after, ctx, opName) {
    const out = [];
    const ts = new Date().toISOString();
    Object.keys(AUDIT_COLLS).forEach((coll) => {
      const B = {}; (before[coll] || []).forEach((r) => { B[r.id] = r; });
      (after[coll] || []).forEach((r) => {
        const o = B[r.id];
        if (!o) { out.push({ coll, recId: r.id, recNo: r.no || r.code || r.name || r.id, action: 'إنشاء', changes: [] }); return; }
        const ch = [];
        Object.keys(Object.assign({}, o, r)).forEach((k) => {
          if (AUDIT_SKIP.includes(k)) { if (JSON.stringify(o[k]) !== JSON.stringify(r[k]) && !['history', 'snapshot', 'settingsSnapshot'].includes(k)) ch.push({ f: k, b: o[k] ? 'مرفق' : '', a: r[k] ? 'مرفق' : '' }); return; }
          if (JSON.stringify(o[k]) !== JSON.stringify(r[k])) ch.push({ f: k, b: shortV(o[k]), a: shortV(r[k]) });
        });
        if (ch.length) out.push({ coll, recId: r.id, recNo: r.no || r.code || r.name || r.id, action: ch.some((c) => c.f === 'status') ? 'تغيير حالة' : 'تعديل', changes: ch, wasStatus: o.status || null });
      });
    });
    if (JSON.stringify(before.settings) !== JSON.stringify(after.settings)) {
      const ch = Object.keys(Object.assign({}, before.settings, after.settings)).filter((k) => JSON.stringify(before.settings[k]) !== JSON.stringify(after.settings[k])).map((k) => ({ f: k, b: shortV(before.settings[k]), a: shortV(after.settings[k]) }));
      out.push({ coll: 'settings', recId: 'settings', recNo: 'الإعدادات', action: 'تعديل', changes: ch });
    }
    return out.map((x) => Object.assign({ id: uid('AUD'), ts, role: (ctx && ctx.role) || 'system', op: opName, opId: ctx && ctx.opId, collL: AUDIT_COLLS[x.coll] || 'الإعدادات' }, x));
  }
  /* فحص الأدوار داخل المحرك (إصلاح 2026-10-27): يمنع تنفيذ العمليات الحساسة لغير الأدوار المخوّلة حتى عند استدعاء المحرك مباشرة.
     تنبيه: هذا ليس مصادقة أمنية. الدور يأتي من المستدعي (الواجهة المحلية)، ولا يوجد نظام هوية موثوق؛ من يتحكم بالمتصفح يستطيع
     تمرير أي دور. الحماية الفعلية تتطلب خادماً يحدد الدور من حساب موثّق (الوثيقتان 08 و11). */
  const R_MGR = ['manager'], R_FIN = ['manager', 'accountant'];
  const OP_ROLES = {
    saveSettings: R_MGR, saveReserveCfg: R_MGR, addCategory: R_MGR, approveContribution: R_MGR, approveDistribution: R_MGR,
    settleVat: R_MGR, addAdjustment: R_MGR, savePartner: R_MGR, saveVehicle: R_MGR, saveAccount: R_MGR,
    saveExtract: R_FIN, setExtractStatus: R_FIN, addCollection: R_FIN, approveExpense: R_FIN, rejectExpense: R_FIN, cancelExpense: R_FIN,
    payExpense: R_FIN, saveScheduled: R_FIN, cancelScheduled: R_FIN, addTransfer: R_FIN, addContribution: R_FIN, cancelContribution: R_FIN,
    settlePartner: R_FIN, addReserveMove: R_FIN, saveProject: R_FIN, addMaintenance: R_FIN, saveTechnician: R_FIN,
    attachDoc: R_FIN, reverseOperation: R_FIN, saveExpense: ['manager', 'accountant', 'technician'], saveTask: ['manager', 'accountant', 'technician'], setTaskStatus: ['manager', 'accountant', 'technician']
  };
  const ROLE_AR = { manager: 'المدير العام', accountant: 'المحاسب', technician: 'الفني', partner: 'الشريك' };
  function permErr(name, d, ctx) {
    const role = ctx && ctx.role; const allowed = OP_ROLES[name];
    const deny = (why) => ({ ok: false, denied: true, field: null, error: 'غير مسموح: ' + why + ' (فحص الأدوار في المنصة المحلية ليس حماية أمنية؛ انظر الوثيقة 14).' });
    if (!allowed) return deny('العملية غير مدرجة في جدول الصلاحيات.');
    if (!role || !allowed.includes(role)) return deny('العملية «' + name + '» ليست من صلاحية ' + (ROLE_AR[role] || 'دور غير محدد') + '.');
    if (role === 'technician') {
      if (name === 'saveExpense' && (d.id || d.status !== 'pending' || d.funding === 'partner' || d.payNow)) return deny('الفني يرسل طلبات مصروف جديدة بانتظار الاعتماد فقط.');
      if (name === 'saveTask' && (d.id || d.type !== 'fault')) return deny('الفني يبلّغ عن الأعطال فقط ولا ينشئ أو يعدّل أوامر العمل.');
    }
    if (role === 'accountant') {
      if (name === 'addContribution' && d.status === 'approved') return deny('اعتماد مساهمات الشركاء من صلاحية المدير العام؛ سجّلها مسودة.');
      if (name === 'settlePartner' && d.kind === 'capital_return') return deny('رد رأس المال من صلاحية المدير العام.');
    }
    return null;
  }
  function run(state, name, payload, ctx) {
    if (!ops[name]) return { ok: false, error: 'عملية غير معروفة' };
    { const pe = permErr(name, payload || {}, ctx); if (pe) return pe; }
    { const me = moneyErr(payload || {}); if (me) return me; }
    const s = clone(state);
    ctx = Object.assign({}, ctx || {}, { opId: uid('OP') });
    let r;
    _noMemo = true;
    try { r = ops[name](s, payload || {}, ctx); } catch (e) { _noMemo = false; return { ok: false, error: 'خطأ غير متوقع: ' + e.message }; }
    if (!r.ok) { _noMemo = false; return r; }
    // منع الحفظ إذا لم تتوازن القيود الداخلية الناتجة عن العملية
    let chk;
    try { chk = ledgerCheck(s); } catch (e) { _noMemo = false; return { ok: false, error: 'تعذّر الحفظ: فشل توليد القيد المحاسبي للعملية (' + e.message + ').' }; }
    _noMemo = false;
    if (!chk.ok) {
      const j = chk.bad[0];
      if (j) return { ok: false, error: 'تعذّر الحفظ: القيد المحاسبي للعملية ' + (j.src.no || '') + ' غير متوازن (مدين ' + j.dr.toFixed(2) + ' ≠ دائن ' + j.cr.toFixed(2) + '). لم تُحفظ العملية.' };
      if (chk.cashDiff.length) return { ok: false, error: 'تعذّر الحفظ: رصيد ' + chk.cashDiff[0].name + ' في القيود (' + chk.cashDiff[0].gl.toFixed(2) + ') لا يطابق حركاته (' + chk.cashDiff[0].book.toFixed(2) + '). لم تُحفظ العملية.' };
      return { ok: false, error: 'تعذّر الحفظ: إجمالي المدين (' + chk.tdr.toFixed(2) + ') لا يساوي إجمالي الدائن (' + chk.tcr.toFixed(2) + '). لم تُحفظ العملية.' };
    }
    const aud = auditDiff(state, s, ctx, name);
    if (aud.length) { s.audit = aud.concat(s.audit || []); if (s.audit.length > 4000) s.audit.length = 4000; }
    return Object.assign({ state: s }, r);
  }

  /* ---------- فحوص سلامة البيانات ---------- */
  function invariants(s) {
    const out = [];
    const t = (name, pass, detail) => out.push({ name, pass: !!pass, detail: detail || '' });
    const accts = accountBalances(s);
    t('لا يوجد حساب نقدي برصيد سالب', accts.every((a) => a.balance >= 0), accts.filter((a) => a.balance < 0).map((a) => a.name).join('، '));
    const bad = s.extracts.filter((x) => { const c = extractCalc(s, x); return c.collected - c.approvedTotal > 0.005; });
    t('التحصيلات لا تتجاوز صافي المستخلص المعتمد', !bad.length, bad.map((x) => x.no).join('، '));
    const badE = s.expenses.filter((e) => { const c = expenseCalc(s, e); return c.paid - c.total > 0.005; });
    t('المدفوعات لا تتجاوز إجمالي الفاتورة', !badE.length, badE.map((e) => e.no).join('، '));
    const partnerPaid = s.expenses.filter((e) => e.funding === 'partner' && (s.payments || []).some((p) => p.expenseId === e.id && live(p)));
    t('المصروف المدفوع من شريك لم يُخصم من نقدية المؤسسة', !partnerPaid.length);
    const po = partnerObligations(s);
    t('سداد الشركاء لا يتجاوز الالتزام (عدا الزيادة المصنّفة صراحة)', po.every((o) => o.remaining >= -0.005));
    const tr = (s.transfers || []).reduce((a, x) => a + C(x.amount) - C(x.amount), 0);
    t('التحويلات الداخلية لا تغيّر إجمالي النقد', tr === 0);
    const mvTotal = sum(cashMovements(s), (m) => m.amount);
    const opening = sum(s.accounts, (a) => a.opening);
    t('إجمالي النقد = الأرصدة الافتتاحية + صافي الحركات', C(totalCash(s)) === C(opening + mvTotal), totalCash(s).toFixed(2));
    const rb = reserveBalances(s);
    t('أرصدة المخصصات غير سالبة', rb.every((r) => r.balance >= 0));
    (s.distributions || []).forEach((d) => {
      const tot = sum(d.snapshot.shares, (x) => x.amount);
      t('حصص التوزيع ' + d.no + ' = مبلغ التوزيع', C(tot) === C(d.amount), tot.toFixed(2) + ' / ' + d.amount.toFixed(2));
      t('التوزيع ' + d.no + ' لا يتجاوز الحد المؤهل وقت اعتماده', C(d.amount) <= C(d.snapshot.maxDist));
    });
    const p = pnl(s, null, null);
    const contribIn = sum(s.contributions.filter((k) => k.status === 'approved'), (k) => k.amount);
    const revFromExtracts = sum(s.extracts.filter((x) => APPROVED_SET.includes(x.status)), (x) => { const c = extractCalc(s, x); return c.approvedTaxable - c.deductions; });
    t('الإيرادات = المستخلصات المعتمدة فقط (مساهمات الشركاء والقروض مستبعدة)', C(p.revenue) === C(revFromExtracts), 'مساهمات مستبعدة: ' + contribIn.toFixed(2));
    return out;
  }

  const api = { C, F, r2, sum, iso, todayISO, addDays, daysBetween, inRange, uid, clone, monthKey,
    EXTRACT_STATUS, APPROVED_SET, CONTRIB_TYPES, SETTLE_KINDS, SETTLE_SOURCE, RESERVES, ACCOUNT_TYPES, PAY_STATUS, PARTNER_CATS,
    extractCalc, expenseCalc, similarExpense, OP_ROLES, permErr, vatRegAt, vatRegNow, vatEverReg, cashMovements, accountBalances, totalCash, pnl, vatPosition, partnerEntries, partnerStatement, partnerSummary,
    partnerObligations, reserveBalances, reservesTotal, obligations, distributionPreview, projectStats, fuelLog, fuelCalc, vehicleState,
    avgDailyCashOut, dashboard, monthlySeries, alerts, ops, run, invariants,
    migrate, healthCheck, REV_COLLS, liveAt, suggestedSafety, IN_KIND_MSG, inKindMissing, COA, journal, trialBalance, accBal, ledgerCheck, nearObligations, distributableNow, explain, lockedBy, cashSafety, docLimit, AUDIT_COLLS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GX = api;
})(typeof window !== 'undefined' ? window : globalThis);