'use strict';
// المدير المالي — إضافات المرحلة الرابعة (قراءة فقط؛ لا تنشئ قيوداً):
//   preview    : الحساب المحاسبي المقترح لكل مستند = القيد الذي سيولّده المحرك نفسه عند الاعتماد (تشغيل تجريبي على نسخة)
//   followup   : الفواتير غير المسددة، الالتزامات القادمة والمتأخرة، المستحقات المتأخرة من العميل، المصروفات غير المرتبطة بمشروع،
//                العمليات غير المعتادة، غير الموثقة، الضريبة غير القابلة للخصم، العهد غير المسواة، طلبات الإقفال
//   daily      : الملخص المالي اليومي للمالك
const vatpolicy = require('./vatpolicy');

// القيد المتوقع لعملية مقترحة (بعد سياسة الضريبة) دون حفظ
function preview(G, s, op, payload) {
  const before = new Set(G.journal(s).map((j) => j.id));
  let r; try { r = G.run(s, op, payload, { role: 'manager' }); } catch (e) { return { ok: false, error: e.message }; }
  if (!r.ok) return { ok: false, error: r.error, field: r.field || null };
  const js = G.journal(r.state).filter((j) => !before.has(j.id));
  const lines = []; js.forEach((j) => j.lines.forEach((l) => { if ((l.dr || 0) || (l.cr || 0)) lines.push({ acc: l.acc, name: (G.COA[l.acc] || [l.acc])[0], dr: G.r2(l.dr || 0), cr: G.r2(l.cr || 0), sub: l.sub || null, project: l.projectId || l.project || null }); }));
  return { ok: true, entries: js.length, lines, note: js.length ? null : 'لا قيد عند الاعتماد (طلب معلق أو عملية غير مالية).' };
}

const median = (xs) => { const a = xs.slice().sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : 0; };
function followup(G, db, s, asOf, from) {
  asOf = asOf || G.todayISO(); from = from || asOf.slice(0, 4) + '-01-01';
  const cls = vatpolicy.all(db);
  const days = (d) => (d ? G.daysBetween(asOf, d) : null);
  // 1) الفواتير غير المسددة مع العمر
  const unpaid = (s.expenses || []).filter((e) => e.status === 'approved' && e.funding !== 'partner').map((e) => ({ e, c: G.expenseCalc(s, e) })).filter((o) => o.c.remaining > 0.005)
    .map(({ e, c }) => ({ id: e.id, no: e.no, vendor: e.vendor, desc: e.desc, date: e.date, due: e.dueDate || null, remaining: c.remaining, total: G.r2(e.amount + e.vat), daysToDue: days(e.dueDate || e.date), age: G.daysBetween(e.date, asOf) }))
    .sort((a, b) => (a.due || a.date) < (b.due || b.date) ? -1 : 1);
  // 2) الالتزامات: متأخرة، خلال 7 أيام، خلال 30 يوماً، لاحقاً
  const obl = G.obligations(s, asOf).filter((o) => o.amount > 0).map((o) => Object.assign({}, o, { d: days(o.due) }));
  const oblB = { overdue: obl.filter((o) => o.d != null && o.d < 0), week: obl.filter((o) => o.d != null && o.d >= 0 && o.d <= 7), month: obl.filter((o) => o.d != null && o.d > 7 && o.d <= 30), later: obl.filter((o) => o.d == null || o.d > 30) };
  // 3) المستحقات من العميل المتأخرة (مستخلص معتمد لم يُحصّل خلال 60 يوماً من اعتماده)
  const recv = (s.extracts || []).map((x) => ({ x, c: G.extractCalc(s, x, asOf) })).filter((o) => o.c.isApproved && o.c.collectLimit > 0.005)
    .map(({ x, c }) => ({ id: x.id, no: x.no, date: x.approvedDate || x.date, due: c.collectLimit, age: G.daysBetween(x.approvedDate || x.date, asOf) })).sort((a, b) => b.age - a.age);
  const recvLate = recv.filter((r) => r.age > 60);
  // 4) مصروفات الفترة غير المرتبطة بمشروع
  const inP = (d) => d >= from && d <= asOf;
  const approved = (s.expenses || []).filter((e) => e.status === 'approved' && inP(e.date));
  const unlinked = approved.filter((e) => !e.projectId && !e.capex).map((e) => ({ id: e.id, no: e.no, date: e.date, category: e.category, vendor: e.vendor, total: G.r2(e.amount + e.vat) }));
  // 5) غير المعتاد: أكبر من 3 أضعاف وسيط تصنيفه (3 سجلات على الأقل)، أو مشابه لمصروف آخر (احتمال تكرار)، أو مبلغ كبير دائري بلا مستند
  const byCat = {}; (s.expenses || []).filter((e) => e.status === 'approved').forEach((e) => { (byCat[e.category] = byCat[e.category] || []).push(e.amount); });
  const unusual = [];
  approved.forEach((e) => {
    const xs = byCat[e.category] || []; const m = xs.length >= 3 ? median(xs) : null;
    if (m && e.amount > m * 3) unusual.push({ id: e.id, no: e.no, date: e.date, amount: G.r2(e.amount + e.vat), why: 'أكبر من 3 أضعاف المعتاد لتصنيف «' + e.category + '» (' + m.toFixed(2) + ')' });
    if (e.dupOf) unusual.push({ id: e.id, no: e.no, date: e.date, amount: G.r2(e.amount + e.vat), why: 'مشابه لـ ' + e.dupOf + (e.dupReason ? ' — أُكِّد: ' + e.dupReason : ' — لم يُؤكَّد') });
    const c = cls[e.id]; if (c && c.class === 'none' && e.amount >= 500) unusual.push({ id: e.id, no: e.no, date: e.date, amount: G.r2(e.amount + e.vat), why: 'مبلغ كبير دون مستند' });
  });
  // 6) التوثيق والضريبة
  const undocumented = approved.filter((e) => cls[e.id] && cls[e.id].class === 'none').map((e) => ({ id: e.id, no: e.no, date: e.date, vendor: e.vendor, total: G.r2(e.amount + e.vat) }));
  const vatLost = G.r2(G.sum(approved.filter((e) => cls[e.id] && cls[e.id].vat_status === 'not_deductible'), (e) => cls[e.id].vat_shown || 0));
  const pendingClass = (s.expenses || []).filter((e) => e.status === 'pending').map((e) => ({ id: e.id, no: e.no, date: e.date, total: G.r2(e.amount + e.vat), claim: cls[e.id] ? cls[e.id].vat_shown : 0, receipt: !!e.receipt }));
  // 7) الإقفال
  let closeReq = []; try { closeReq = db.prepare("SELECT ym, requested_by FROM month_close WHERE status = 'requested'").all(); } catch (e) { /* */ }
  // 8) العهد (حساب العهدة في الدفاتر)
  const custody = G.sum(G.accountBalances(s, asOf).filter((a) => a.type === 'custody'), (a) => a.balance);
  const alerts = [];
  const A = (sev, text, go, n) => alerts.push({ sev, text, go, n: n || null });
  if (oblB.overdue.length) A('err', oblB.overdue.length + ' التزام متأخر بإجمالي ' + G.r2(G.sum(oblB.overdue, (o) => o.amount)).toFixed(2) + ' ر.س', 'liabilities', oblB.overdue.length);
  if (oblB.week.length) A('warn', oblB.week.length + ' التزام يستحق خلال 7 أيام بإجمالي ' + G.r2(G.sum(oblB.week, (o) => o.amount)).toFixed(2) + ' ر.س', 'liabilities', oblB.week.length);
  if (recvLate.length) A('warn', recvLate.length + ' مستخلص معتمد لم يُحصّل منذ أكثر من 60 يوماً (' + G.r2(G.sum(recvLate, (r) => r.due)).toFixed(2) + ' ر.س)', 'extracts', recvLate.length);
  if (pendingClass.length) A('warn', pendingClass.length + ' طلب مصروف من الفنيين بانتظار التصنيف والاعتماد', 'vatdocs', pendingClass.length);
  if (undocumented.length) A('warn', undocumented.length + ' مصروف غير موثق في الفترة (' + G.r2(G.sum(undocumented, (e) => e.total)).toFixed(2) + ' ر.س)', 'vatdocs', undocumented.length);
  if (unusual.length) A('warn', unusual.length + ' عملية غير معتادة تحتاج نظرة', 'followup', unusual.length);
  if (unlinked.length) A('info', unlinked.length + ' مصروف في الفترة غير مرتبط بمشروع (' + G.r2(G.sum(unlinked, (e) => e.total)).toFixed(2) + ' ر.س)', 'followup', unlinked.length);
  if (vatLost > 0) A('info', 'ضريبة مدخلات غير قابلة للخصم في الفترة ' + vatLost.toFixed(2) + ' ر.س (إيصالات ومصروفات دون فاتورة ضريبية)', 'vatdocs');
  if (closeReq.length) A('warn', 'طلب إقفال بانتظار اعتمادك: ' + closeReq.map((r) => r.ym).join('، '), 'close', closeReq.length);
  return { asOf, from, unpaid, unpaidTotal: G.r2(G.sum(unpaid, (u) => u.remaining)), obligations: oblB, receivables: recv, receivablesLate: recvLate, unlinked, unusual, undocumented, vatLost, pendingClass, closeRequests: closeReq, custody: G.r2(custody), alerts };
}

// الملخص اليومي: ما حدث اليوم، أين النقد الآن، ما ينتظر، والتنبيهات
function daily(G, db, s, date) {
  date = date || G.todayISO(); const m0 = date.slice(0, 8) + '01';
  const accs = G.accountBalances(s, date).filter((a) => a.active !== false).map((a) => ({ id: a.id, name: a.name, type: a.type, balance: G.r2(a.balance) }));
  const mv = G.cashMovements(s, date).filter((x) => x.date === date && x.kind !== 'transfer');
  const cin = G.r2(G.sum(mv.filter((x) => x.amount > 0), (x) => x.amount)), cout = G.r2(-G.sum(mv.filter((x) => x.amount < 0), (x) => x.amount));
  const p = G.pnl(s, m0, date);
  let ops = []; try { ops = db.prepare("SELECT actor, action, COUNT(*) n FROM audit_log WHERE result = 'ok' AND substr(ts, 1, 10) = ? AND (action LIKE 'op.%' OR action IN ('doc.approve','expense.classify','close.approve','close.request')) GROUP BY actor, action ORDER BY n DESC").all(date); } catch (e) { /* */ }
  const f = followup(G, db, s, date);
  return { date, cash: G.r2(G.sum(accs, (a) => a.balance)), accounts: accs, today: { in: cin, out: cout, net: G.r2(cin - cout), moves: mv.slice(0, 30) },
    month: { from: m0, revenue: G.r2(p.revenue), opex: G.r2(p.opex), opProfit: G.r2(p.opProfit) }, ops, alerts: f.alerts,
    due7: G.r2(G.sum(f.obligations.week, (o) => o.amount)), overdue: G.r2(G.sum(f.obligations.overdue, (o) => o.amount)), pending: f.pendingClass.length };
}
module.exports = { preview, followup, daily };
