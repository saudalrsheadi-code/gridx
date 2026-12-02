'use strict';
// المرحلة الثانية — الطبقة التشغيلية فوق المحرك (لا تغيّر المحرك ولا القيود):
//  - أبعاد التشغيل (الفني، المركبة، الفريق) تُربط بالمستندات في جدول doc_dimensions داخل معاملة العملية نفسها.
//  - عهدة كل فني: المستلم (تحويلات إلى حساب العهدة منسوبة للفني) − المرتجع − المصروف المعتمد من العهدة.
//  - لوحة الشريك: بياناته فقط + ملخص الشركة.
//  - قائمة ما ينتظر الاعتماد.
// كل الأرقام من دوال المحرك (cashMovements, accountBalances, partnerSummary, dashboard...) — لا معادلات مالية جديدة.
const { nowISO } = require('./util');
const DIM_TYPES = ['technician', 'vehicle', 'team'];
const DEFAULT_TEAM = { code: 'TEAM1', name: 'الفريق الأول' };

// قيم الأبعاد تُزامن من بيانات المنصة: الفنيون من سجلهم، والمركبة من بياناتها، وفريق واحد افتراضي (قابل للتوسع)
function syncDims(db, state) {
  const up = db.prepare("INSERT INTO dimension_values(type, code, name) VALUES (?,?,?) ON CONFLICT(type, code) DO UPDATE SET name = excluded.name");
  (state.technicians || []).forEach((t) => up.run('technician', t.id, t.name));
  if (state.vehicle) up.run('vehicle', state.vehicle.id || 'V1', state.vehicle.plate ? 'المركبة ' + state.vehicle.plate : 'المركبة');
  up.run('team', DEFAULT_TEAM.code, DEFAULT_TEAM.name);
}
function dimValues(db) {
  const out = {}; DIM_TYPES.forEach((t) => { out[t] = db.prepare("SELECT id, code, name FROM dimension_values WHERE type = ? AND status = 'active' ORDER BY code").all(t); });
  return out;
}
// يتحقق من الأبعاد المطلوبة ويعيد [ [type, valueId] ]
function resolveDims(db, dims) {
  const out = []; const errs = [];
  Object.keys(dims || {}).forEach((t) => {
    const code = dims[t]; if (code == null || code === '') return;
    if (!DIM_TYPES.includes(t)) { errs.push('بُعد غير معروف: ' + t); return; }
    const v = db.prepare('SELECT id FROM dimension_values WHERE type = ? AND code = ?').get(t, String(code));
    if (!v) errs.push('قيمة غير معروفة للبُعد ' + t + ': ' + code); else out.push([t, v.id]);
  });
  return { list: out, error: errs.length ? errs.join('، ') : null };
}
function setDims(db, coll, recId, list, by, source) {
  const st = db.prepare("INSERT INTO doc_dimensions(coll, rec_id, line_ref, dim_type, value_id, source, set_by, set_at) VALUES (?,?,'',?,?,?,?,?) ON CONFLICT(coll, rec_id, line_ref, dim_type) DO UPDATE SET value_id = excluded.value_id, source = excluded.source, set_by = excluded.set_by, set_at = excluded.set_at");
  list.forEach(([t, id]) => st.run(coll, recId, t, id, source || 'user', by || null, nowISO()));
}
function dimsOf(db, coll) {
  const m = {}; db.prepare('SELECT d.rec_id, d.dim_type, v.code FROM doc_dimensions d JOIN dimension_values v ON v.id = d.value_id WHERE d.coll = ?').all(coll)
    .forEach((r) => { (m[r.rec_id] = m[r.rec_id] || {})[r.dim_type] = r.code; });
  return m;
}
// السجل الجديد الذي أنشأته العملية (addTransfer لا يعيد معرّفاً)
function newRecord(prev, next, coll, id) {
  if (id) return (next[coll] || []).find((x) => x.id === id) ? id : null;
  const old = new Set((prev[coll] || []).map((x) => x.id)); const n = (next[coll] || []).filter((x) => !old.has(x.id));
  return n.length === 1 ? n[0].id : null;
}
const COLL_OF = { addTransfer: 'transfers', saveExpense: 'expenses', addMaintenance: 'maintenance', saveTask: 'tasks', payExpense: 'payments' };

// عهدة كل فني حتى تاريخ معين
function custody(G, db, s, asOf) {
  asOf = asOf || G.todayISO();
  const cust = (s.accounts || []).filter((a) => a.type === 'custody'); const isC = (id) => cust.some((a) => a.id === id);
  const tTag = dimsOf(db, 'transfers'), eTag = dimsOf(db, 'expenses');
  const mv = G.cashMovements(s, asOf).filter((x) => isC(x.accountId));
  const pay = {}; (s.payments || []).forEach((p) => { pay[p.id] = p; }); const exp = {}; (s.expenses || []).forEach((e) => { exp[e.id] = e; });
  const techOfExp = (e) => (e ? ((eTag[e.id] || {}).technician || e.submittedBy || null) : null);
  const T = {}; const row = (id) => (T[id] = T[id] || { received: 0, returned: 0, spent: 0, moves: [] });
  let untagged = 0; const untaggedMoves = [];
  // بداية متابعة عهدة كل فني = تاريخ أول تحويل عهدة منسوب إليه. ما قبله (صرف أو تمويل قديم غير منسوب) يبقى في «غير المنسوب»
  // حتى لا يُحمَّل الفني صرفاً قديماً لم يُسجَّل له تمويله. نسبة التحويلات القديمة إلى مستلمها تقدّم البداية تلقائياً.
  const start = {}; (s.transfers || []).forEach((tr) => { const tc = (tTag[tr.id] || {}).technician; if (tc && isC(tr.to) && (!start[tc] || tr.date < start[tc])) start[tc] = tr.date; });
  mv.forEach((x) => {
    const base = String(x.id).split(':')[0];
    let tech = null, k = null;
    if (x.kind === 'transfer') { tech = (tTag[base] || {}).technician || null; k = x.amount > 0 ? 'received' : 'returned'; }
    else if (x.kind === 'payment') { const p = pay[base]; tech = techOfExp(p && exp[p.expenseId]); k = 'spent'; }
    if (tech && (!start[tech] || x.date < start[tech])) tech = null;
    const amt = G.r2(x.amount);
    if (!tech || !k) { untagged = G.r2(untagged + amt); untaggedMoves.push({ date: x.date, desc: x.desc, amount: amt, ref: base }); return; }
    const r = row(tech); if (k === 'received') r.received = G.r2(r.received + amt); else if (k === 'returned') r.returned = G.r2(r.returned - amt); else r.spent = G.r2(r.spent - amt);
    r.moves.push({ date: x.date, kind: k, desc: x.desc, amount: amt, ref: base, reversal: !!x.reversal });
  });
  const pendingAll = (s.expenses || []).filter((e) => e.status === 'pending' && e.pendingPayment && isC(e.pendingPayment.accountId));
  const techs = (s.technicians || []).map((t) => {
    const r = T[t.id] || { received: 0, returned: 0, spent: 0, moves: [] };
    const pend = start[t.id] ? pendingAll.filter((e) => techOfExp(e) === t.id) : []; const pendingAmt = G.sum(pend, (e) => G.r2(Number(e.amount) + Number(e.vat || 0)));
    const balance = G.r2(r.received - r.returned - r.spent);
    return { id: t.id, name: t.name, received: r.received, returned: r.returned, spent: r.spent, balance, pendingCount: pend.length, pendingAmt, afterPending: G.r2(balance - pendingAmt),
      tracked: !!start[t.id], since: start[t.id] || null, settled: !!start[t.id] && Math.abs(balance) < 0.005, moves: r.moves.sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 50) };
  });
  const book = G.sum(G.accountBalances(s, asOf).filter((a) => isC(a.id)), (a) => a.balance);
  const opening = G.sum(cust, (a) => Number(a.opening) || 0);
  const sumT = G.sum(techs, (t) => t.balance);
  // مطابقة: رصيد حسابات العهدة في الدفاتر = أرصدة الفنيين + الرصيد الافتتاحي + الحركات غير المنسوبة
  const unassigned = G.r2(opening + untagged);
  return { asOf, accounts: cust.map((a) => ({ id: a.id, name: a.name })), technicians: techs, book, opening, untagged, unassigned, untaggedMoves: untaggedMoves.slice(-50),
    reconciled: Math.abs(G.r2(sumT + unassigned) - book) < 0.005,
    note: 'الرصيد غير المنسوب: الرصيد الافتتاحي، والتحويلات والمصروفات المسجلة قبل بدء متابعة عهدة كل فني (أول تحويل منسوب إليه). لا يُوزَّع على الفنيين تخميناً؛ يمكن نسبة كل تحويل قديم إلى مستلمه من الشاشة نفسها.' };
}

// لوحة الشريك: بياناته فقط — لا أسماء ولا مبالغ شركاء آخرين
function partnerBoard(G, s, pid, asOf) {
  const p = (s.partners || []).find((x) => x.id === pid); if (!p) return null;
  const from = (s.settings && s.settings.fiscalYearStart) || asOf.slice(0, 4) + '-01-01';
  const ps = G.partnerSummary(s, pid);
  const d = G.dashboard(s, from, asOf, asOf);
  const mine = (s.distributions || []).map((x) => { const sh = (x.snapshot.shares || []).find((y) => y.partnerId === pid); return sh ? { label: x.label, date: x.approvedDate, amount: G.r2(sh.amount), pct: sh.effective != null ? sh.effective : null } : null; }).filter(Boolean);
  const paid = (s.settlements || []).filter((t) => t.partnerId === pid && !t.cancelledDate).map((t) => ({ date: t.date, kind: t.kind, amount: G.r2(t.applied != null ? t.applied : t.amount), no: t.no }));
  const contribs = (s.contributions || []).filter((k) => k.partnerId === pid && k.status === 'approved' && !k.cancelledDate).map((k) => ({ no: k.no, date: k.date, type: k.type, amount: G.r2(k.amount), purpose: k.purpose || '' }));
  const obl = G.partnerObligations(s).filter((o) => o.partnerId === pid && o.remaining > 0).map((o) => ({ label: o.label, remaining: o.remaining, due: o.due }));
  return {
    partner: { id: p.id, name: p.name, role: p.role, sharePct: (() => { const ds = (s.distributions || []).slice().sort((a, b) => (a.approvedDate < b.approvedDate ? 1 : -1)); const sh = ds.length ? (ds[0].snapshot.shares || []).find((y) => y.partnerId === pid) : null; return sh ? sh.effective : null; })() },
    period: { from, to: asOf },
    contributed: G.r2(ps.original + ps.additional), original: ps.original, extra: G.r2(ps.additional + ps.expensesPaid + ps.loans + ps.advances), extraParts: { additionalCapital: ps.additional, expensesPaid: ps.expensesPaid, loans: ps.loans, advances: ps.advances },
    profitShare: ps.divAccrued, received: ps.divPaid, dividendsDue: ps.divRemaining, owedToPartner: ps.liabilities, repaid: ps.repaid,
    distributions: mine, settlements: paid, contributions: contribs, obligations: obl,
    company: { revenue: d.pnl.revenue, expenses: d.pnl.opex, opProfit: d.pnl.opProfit }
  };
}

// ما ينتظر قرار المالك أو المحاسب
function approvals(G, db, s) {
  const pendExp = (s.expenses || []).filter((e) => e.status === 'pending');
  const draftCtr = (s.contributions || []).filter((k) => k.status === 'draft');
  const submittedX = (s.extracts || []).filter((x) => x.status === 'submitted');
  let docs = 0; try { docs = db.prepare("SELECT COUNT(*) n FROM fin_docs WHERE status IN ('suggested','extracted','received')").get().n; } catch (e) { docs = 0; }
  const tech = db.prepare("SELECT COUNT(*) n FROM tech_submissions WHERE status NOT IN ('posted','received','rejected','failed')").get().n;
  return {
    expenses: { count: pendExp.length, amount: G.sum(pendExp, (e) => G.r2(Number(e.amount) + Number(e.vat || 0))), page: 'expenses' },
    contributions: { count: draftCtr.length, amount: G.sum(draftCtr, (k) => k.amount), page: 'partners' },
    extracts: { count: submittedX.length, page: 'extracts' },
    documents: { count: docs, page: 'inbox' },
    techQueue: tech
  };
}
module.exports = { DIM_TYPES, syncDims, dimValues, resolveDims, setDims, dimsOf, newRecord, COLL_OF, custody, partnerBoard, approvals, DEFAULT_TEAM };
