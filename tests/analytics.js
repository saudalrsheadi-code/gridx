// node tests/analytics.js [src-dir] — اختبارات التحليلات الإدارية (المرحلة صفر): قراءة فقط، مطابقة، عدم إنشاء قيود
'use strict';
const path = require('path'); const fs = require('fs'); const crypto = require('crypto');
const dir = path.resolve(process.argv[2] || path.join(__dirname, '..', 'src'));
const G = require(dir + '/engine.js'); const { buildSeed } = require(dir + '/seed.js'); const A = require(dir + '/analytics.js');
const T = '2026-12-02';
let pass = 0, fail = 0; const out = [];
const ok = (name, cond, detail) => { if (cond) pass++; else fail++; out.push((cond ? 'PASS ' : 'FAIL ') + name + (cond || !detail ? '' : ' — ' + detail)); };
const eq = (a, b) => G.C(a) === G.C(b);
const sha = (x) => crypto.createHash('sha256').update(typeof x === 'string' || Buffer.isBuffer(x) ? x : JSON.stringify(x)).digest('hex');
const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
const today = G.todayISO();
const PERIODS = [['السنة المالية', '2026-01-01', T], ['كل الفترات', '1900-01-01', T], ['يوليو', '2026-07-01', '2026-07-31'], ['أكتوبر', '2026-10-01', '2026-10-31'], ['منتصف شهر', '2026-08-15', '2026-09-20'], ['فترة فارغة', '2025-01-01', '2025-03-31']];

// ---------- 1) بصمة المحرك والأرقام المرجعية ----------
const expected = fs.readFileSync(path.join(dir, '..', 'engine.sha256'), 'utf8').split(/\s+/)[0];
ok('بصمة المحرك المالي لم تتغير', sha(fs.readFileSync(dir + '/engine.js')) === expected);
{ const s = buildSeed(); const d = G.dashboard(s, '2026-01-01', T, T);
  ok('النقد المرجعي 299,223.54', eq(d.cash, 299223.54), d.cash); ok('الربح التشغيلي المرجعي 122,793.96', eq(d.pnl.opProfit, 122793.96), d.pnl.opProfit);
  ok('الإيرادات المرجعية 203,000', eq(d.pnl.revenue, 203000), d.pnl.revenue); ok('المصروفات المرجعية 80,206.04', eq(d.pnl.opex, 80206.04), d.pnl.opex);
  ok('فحوص السلامة 11/11', G.invariants(s).every((x) => x.pass)); }

// ---------- 2) قراءة فقط: بيانات مجمّدة، ولا تغيّر في الحالة ولا في القيود ----------
{ const s = buildSeed(); const before = sha(s); const jBefore = G.journal(s); const jHash = sha(jBefore.map((j) => [j.id, j.date, j.lines]));
  deepFreeze(s);
  let err = null;
  try { PERIODS.forEach(([, f, t]) => { A.projectCost(s, f, t); A.explainUnallocated(s, f, t); A.budgetVsActual(s, f, t); A.custody(s, f, t); A.management(s, f, t); }); } catch (e) { err = e.message; }
  ok('التقارير تعمل على بيانات مجمّدة (أي محاولة تعديل ترمي خطأ)', !err, err);
  ok('الحالة بعد التقارير مطابقة حرفياً لما قبلها', sha(s) === before);
  const jAfter = G.journal(s);
  ok('لم يُنشأ أي قيد محاسبي (العدد ' + jBefore.length + ')', jAfter.length === jBefore.length, jBefore.length + ' → ' + jAfter.length);
  ok('القيود بعد التقارير مطابقة لما قبلها (البصمة)', sha(jAfter.map((j) => [j.id, j.date, j.lines])) === jHash);
  ok('سجل العمليات وسجل التدقيق لم يتغيرا', (s.log || []).length === 1 && (s.audit || []).length === 0); }

// ---------- 3) فحص ثابت للكود: لا استدعاء لمسارات الكتابة ----------
{ const code = (fs.readFileSync(dir + '/analytics.js', 'utf8') + '\n' + fs.readFileSync(dir + '/pages4.js', 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''); // بلا تعليقات
  const bad = ['G.run(', '.run(', ' act(', '(act(', 'act: ', 'setState(', 'localStorage', 'G.ops', 'indexedDB', 'GXAtt.put'].filter((k) => code.includes(k));
  ok('analytics.js وpages4.js لا تستدعي أي مسار كتابة (run/act/setState/localStorage/ops)', !bad.length, bad.join(', ')); }

// ---------- 4) تقرير تكلفة المشاريع: المطابقة وعدم إخفاء غير الموزع ----------
{ const s = buildSeed();
  PERIODS.forEach(([n, f, t]) => {
    const pc = A.projectCost(s, f, t); const p = G.pnl(s, f, t);
    ok('[' + n + '] الإيرادات = قائمة الدخل', eq(pc.totals.revenue, p.revenue), pc.totals.revenue + ' / ' + p.revenue);
    ok('[' + n + '] المباشرة + غير الموزعة = المصروفات التشغيلية', eq(pc.totals.direct + pc.totals.unallocated, p.opex), (pc.totals.direct + pc.totals.unallocated) + ' / ' + p.opex);
    ok('[' + n + '] الربح التشغيلي = قائمة الدخل', eq(pc.totals.opProfit, p.opProfit) && pc.reconciled.all, pc.totals.opProfit + ' / ' + p.opProfit);
    const eu = A.explainUnallocated(s, f, t);
    ok('[' + n + '] مصدر رقم غير الموزعة مطابق لعملياته', eu.reconciled && eq(eu.total, pc.unallocated.total));
    ok('[' + n + '] لا يُعرض هامش «نهائي»: مبدئي حين توجد تكاليف غير موزعة', pc.projects.every((x) => x.marginStatus !== 'final' && (pc.unallocated.total > 0 && x.revenue > 0 ? x.marginStatus === 'preliminary' : true)));
  });
  const pc = A.projectCost(s, '2026-01-01', T);
  ok('غير الموزعة في السنة = 65,250 منها رواتب 53,520', eq(pc.unallocated.total, 65250) && eq(pc.unallocated.salaries, 53520), pc.unallocated.total + ' / ' + pc.unallocated.salaries);
  ok('كل رواتب السنة غير المربوطة بمشروع تظهر في غير الموزعة', eq(pc.unallocated.salaries, G.sum(s.expenses.filter((e) => e.status === 'approved' && !e.projectId && /رواتب|أجور/.test(e.category)), (e) => G.expenseCalc(s, e).cost)));
  ok('لكل مشروع بإيراد ملاحظة صريحة بحدود الدقة', pc.projects.filter((x) => x.revenue > 0).every((x) => x.limits.length > 0));
  ok('المصروفات المباشرة لكل مشروع = تكلفة المحرك (projectStats.cost)', s.projects.every((pr) => eq(pc.projects.find((x) => x.id === pr.id).direct, G.projectStats(s, pr).cost)));
  ok('الإيراد لكل مشروع = إيراد المحرك (projectStats.revenue)', s.projects.every((pr) => eq(pc.projects.find((x) => x.id === pr.id).revenue, G.projectStats(s, pr).revenue)));
  ok('المحصّل لكل مشروع = تحصيلات مستخلصاته', s.projects.every((pr) => eq(pc.projects.find((x) => x.id === pr.id).collected, G.sum(s.collections.filter((c) => (s.extracts.find((x) => x.id === c.extractId) || {}).projectId === pr.id && c.date <= T), (c) => c.amount))));
  // الشهور متجمعة = الفترة
  const months = A.monthsBetween('2026-01-01', T);
  ok('مجموع غير الموزعة شهرياً = غير الموزعة للسنة', eq(G.sum(months, (m) => A.projectCost(s, m.from, m.to).unallocated.total), pc.unallocated.total)); }

// ---------- 5) سيناريوهات على نسخة اختبار مستقلة (ليست بيانات المستخدم) ----------
{ let s = buildSeed(); const mgr = { role: 'manager' };
  const pc0 = A.projectCost(s, '2026-01-01', T);
  const r1 = G.run(s, 'saveExpense', { date: '2026-11-20', category: 'الرواتب والأجور', projectId: 'PR1', vendor: '', desc: 'أجور عمالة مؤقتة — مشروع دومة الجندل', amount: 3000, vat: 0, docRef: 'TST-SAL-1' }, mgr);
  ok('سيناريو: تسجيل أجور مربوطة بمشروع (عبر المحرك على نسخة اختبار)', r1.ok, r1.error); s = r1.state;
  const pc1 = A.projectCost(s, '2026-01-01', T); const p1 = pc1.projects.find((x) => x.id === 'PR1');
  ok('الأجور المربوطة تظهر رواتب مباشرة للمشروع ولا تدخل غير الموزعة', eq(p1.directSalary, 3000) && eq(pc1.unallocated.total, pc0.unallocated.total));
  ok('المطابقة باقية بعد السيناريو', pc1.reconciled.all);
  const e = s.expenses.find((x) => x.docRef === 'TST-SAL-1');
  const r2 = G.run(s, 'cancelExpense', { id: e.id, reason: 'اختبار الإلغاء بقيد عكسي', date: T }, mgr); s = r2.state;
  const pc2 = A.projectCost(s, '2026-01-01', T);
  ok('إلغاء المصروف بقيد عكسي يعيد أرقام المشروع ويبقى التقرير مطابقاً', r2.ok && eq(pc2.projects.find((x) => x.id === 'PR1').direct, pc0.projects.find((x) => x.id === 'PR1').direct) && pc2.reconciled.all, r2.error);
  const pcNov = A.projectCost(s, '2026-11-01', '2026-11-30');
  ok('في نوفمبر وحده: الأصل في نوفمبر والعكس في ديسمبر (الإلغاء لا يمحو الفترة الأصلية)', eq(pcNov.projects.find((x) => x.id === 'PR1').directSalary, 3000) && pcNov.reconciled.all); }

// ---------- 6) الميزانية مقابل الفعلي ----------
{ const s = buildSeed();
  const bv = A.budgetVsActual(s, '2026-01-01', today);
  ok('الفعلي حتى اليوم لكل مشروع = استهلاك الميزانية في المحرك (projectStats.spend)', s.projects.every((pr) => eq(bv.byProject.find((x) => x.id === pr.id).actual, G.projectStats(s, pr).spend)));
  ok('الانحراف = الميزانية − الفعلي لكل مشروع له ميزانية', bv.byProject.filter((p) => p.budget != null).every((p) => eq(p.variance, p.budget - p.actual)));
  ok('إجمالي الانحرافات = مجموع انحرافات المشاريع', eq(bv.totals.variance, G.sum(bv.byProject.filter((p) => p.budget != null), (p) => p.variance)));
  PERIODS.slice(0, 5).forEach(([n, f, t]) => {
    const b = A.budgetVsActual(s, f, t); const p = G.pnl(s, f, t);
    ok('[' + n + '] مجموع التصنيفات = المصروفات التشغيلية والرأسمالية في قائمة الدخل', eq(b.categoryTotals.opex, p.opex) && eq(b.categoryTotals.capex, p.capex), b.categoryTotals.opex + ' / ' + p.opex);
    ok('[' + n + '] كل تصنيف يطابق byCat في المحرك', b.byCategory.filter((c) => c.opex).every((c) => eq(c.opex, p.byCat[c.category] || 0)));
    ok('[' + n + '] مجموع الأشهر = مصروفات الفترة', eq(b.monthTotals.opex, p.opex) && eq(b.monthTotals.capex, p.capex), b.monthTotals.opex + ' / ' + p.opex);
    ok('[' + n + '] لا تُخترع ميزانية للتصنيفات', b.byCategory.every((c) => c.budget === null) && b.categoryBudgetsAvailable === false);
  });
  const full = A.budgetVsActual(s, '2026-06-01', '2027-06-30');
  const phasedFull = G.sum(full.byMonth, (m) => m.phasedBudget);
  ok('الميزانية المرحلية على كامل مدد المشاريع ≈ مجموع الميزانيات (فرق تقريب ≤ 0.05)', Math.abs(phasedFull - 500000) <= 0.05, phasedFull);
  // تجاوز: مشروع بميزانية صغيرة على نسخة اختبار
  const s2 = buildSeed(); s2.projects.find((x) => x.id === 'PR2').budget = 3000;
  const b2 = A.budgetVsActual(s2, '2026-01-01', today); const p2 = b2.byProject.find((x) => x.id === 'PR2');
  ok('حالة التجاوز ونسبته تُحسبان صحيحاً', p2.status === 'over' && eq(p2.overrun, p2.actual - 3000) && eq(p2.overrunPct, (p2.actual - 3000) / 3000 * 100) && b2.totals.overrunCount === 1, JSON.stringify([p2.status, p2.overrun, p2.overrunPct])); }

// ---------- 7) العهد والاستهلاك ----------
{ let s = buildSeed(); const mgr = { role: 'manager' };
  const c0 = A.custody(s, '2026-01-01', T);
  ok('رصيد كل حساب عهدة = رصيد المحرك', c0.accounts.every((a) => a.reconciled) && eq(c0.totals.closing, G.accountBalances(s, T).filter((a) => a.type === 'custody').reduce((x, a) => x + a.balance, 0)));
  ok('الصرف من العهدة = المنسوب للفنيين + غير المنسوب', c0.totals.spendReconciled);
  ok('العهدة المستلمة وغير المسوّى لكل فني لا تُعرض أرقاماً (غير قابلة للإثبات)', c0.technicians.every((t) => t.received === null && t.unsettled === null) && c0.perTechReceivedProvable === false);
  ok('الطلب المعلّق لا يُحتسب صرفاً من العهدة', c0.technicians.find((t) => t.id === 'T1').pendingAmt > 0 && eq(c0.totals.spent, G.sum(s.payments.filter((p) => p.accountId === 'CUST' && !p.cancelledDate && p.date <= T), (p) => p.amount)));
  const spent0 = c0.technicians.find((t) => t.id === 'T2').paidFromCustody;
  const r = G.run(s, 'saveExpense', { date: '2026-11-25', category: 'مستلزمات التشغيل', projectId: 'PR2', vendor: 'مشتريات ميدانية', desc: 'طلب اختبار', amount: 100, vat: 15, status: 'pending', submittedBy: 'T2', pendingPayment: { accountId: 'CUST' } }, { role: 'technician' });
  ok('سيناريو: طلب فني معلّق (على نسخة اختبار)', r.ok, r.error); s = r.state;
  const c1 = A.custody(s, '2026-01-01', T); const t1 = c1.technicians.find((t) => t.id === 'T2');
  ok('بعد الطلب المعلّق: لا تغيّر في الصرف ولا في رصيد العهدة، ويظهر في المعلّق فقط', eq(t1.paidFromCustody, spent0) && eq(c1.totals.closing, c0.totals.closing) && eq(t1.pendingAmt, 115) && eq(c1.totals.pendingAmt, c0.totals.pendingAmt + 115));
  const e = s.expenses.find((x) => x.desc === 'طلب اختبار');
  const r2 = G.run(s, 'approveExpense', { id: e.id }, mgr); s = r2.state;
  const c2 = A.custody(s, '2026-01-01', T); const t2 = c2.technicians.find((t) => t.id === 'T2');
  ok('بعد الاعتماد والصرف: يُحتسب صرفاً من العهدة وينقص الرصيد', r2.ok && eq(t2.paidFromCustody, spent0 + 115) && eq(c2.totals.closing, c0.totals.closing - 115) && eq(t2.pendingAmt, 0), r2.error);
  const p = s.payments.find((x) => x.expenseId === e.id);
  const r3 = G.run(s, 'reverseOperation', { coll: 'payments', id: p.id, reason: 'اختبار إلغاء سند الصرف', date: T }, mgr); s = r3.state;
  const c3 = A.custody(s, '2026-01-01', T); const t3 = c3.technicians.find((t) => t.id === 'T2');
  ok('إلغاء سند الصرف بقيد عكسي: يعود الرصيد ويصبح المبلغ معتمداً غير مسدد (التزام)', r3.ok && eq(t3.paidFromCustody, spent0) && eq(c3.totals.closing, c0.totals.closing) && eq(t3.approvedUnpaid, 115) && c3.totals.spendReconciled, r3.error);
  const r4 = G.run(s, 'saveExpense', { date: '2026-11-26', category: 'الوقود', projectId: 'PR2', vendor: 'محطة', desc: 'طلب مرفوض', amount: 50, vat: 7.5, status: 'pending', submittedBy: 'T2', pendingPayment: { accountId: 'CUST' } }, { role: 'technician' }); s = r4.state;
  const e4 = s.expenses.find((x) => x.desc === 'طلب مرفوض'); s = G.run(s, 'rejectExpense', { id: e4.id, reason: 'اختبار' }, mgr).state;
  const c4 = A.custody(s, '2026-01-01', T); const t4 = c4.technicians.find((t) => t.id === 'T2');
  ok('الطلب المرفوض لا يُحتسب صرفاً ولا معلّقاً', eq(t4.paidFromCustody, spent0) && eq(t4.pendingAmt, 0) && t4.rejectedCount === 1); }

// ---------- 8) لوحة الإدارة ----------
{ const s = buildSeed(); const m = A.management(s, '2026-01-01', T);
  const byK = (k) => m.cards.find((c) => c.key === k);
  ok('كل بطاقات اللوحة مطابقة لمصدرها (G.explain)', m.cards.every((c) => c.reconciled === true), m.cards.filter((c) => !c.reconciled).map((c) => c.key).join(','));
  ok('بطاقات اللوحة = الأرقام المرجعية', eq(byK('cash').value, 299223.54) && eq(byK('opProfit').value, 122793.96) && eq(byK('revenue').value, 203000) && eq(byK('opex').value, 80206.04));
  ok('قيم البطاقات = G.explain نفسه', ['revenue', 'opex', 'opProfit', 'cash', 'payables', 'near', 'receivable'].every((k) => eq(byK(k).value, G.explain(s, k, '2026-01-01', T, T).total)));
  ok('اللوحة تُظهر المصروفات غير الموزعة ولا تخفيها', eq(byK('unallocated').value, 65250));
  ok('اللوحة تنبّه إلى المشتريات الرأسمالية دون إهلاك', m.quality.some((q) => /إهلاك/.test(q.text)) && eq(m.capexBook, 92000)); }

// ---------- 8ب) المراجعة النهائية: التقدير لا يُنتج حكماً بالتجاوز، والعهد بالأرقام القابلة للإثبات فقط ----------
{ const s = buildSeed(); const bv = A.budgetVsActual(s, '2026-01-01', today);
  ok('حالة المشروع تُحسب من الفعلي مقابل الميزانية الكاملة فقط (لا حالة زمنية)', bv.byProject.every((p) => ['over', 'near', 'ok', 'none'].includes(p.status) && (p.status === 'over') === (p.budget != null && p.actual > p.budget)));
  ok('مؤشر السرعة التقديري لا يظهر إلا مع حالة «ضمن الميزانية» ولا يغيرها', bv.byProject.every((p) => !p.paceAhead || p.status === 'ok'));
  // مشروع ينفق أسرع من مدته دون تجاوز ميزانيته: يبقى «ضمن الميزانية» مع مؤشر تقديري
  const s2 = buildSeed(); const pr = s2.projects.find((x) => x.id === 'PR2'); const act = A.budgetVsActual(s2, '2026-01-01', today).byProject.find((x) => x.id === 'PR2').actual;
  pr.budget = Math.ceil(act / 0.8); pr.start = '2026-11-01'; pr.end = '2027-12-31';
  const q = A.budgetVsActual(s2, '2026-01-01', today).byProject.find((x) => x.id === 'PR2');
  ok('إنفاق أسرع من المدة دون تجاوز: الحالة «ضمن الميزانية» والمؤشر تقديري فقط', q.status === 'ok' && q.paceAhead === true && q.overrun === 0, JSON.stringify([q.status, q.paceAhead, q.used, q.elapsed]));
  ok('العرض الشهري لا يحمل حقلي «انحراف» أو «تجاوز»؛ الفرق معرّف تقديرياً', bv.byMonth.every((m) => !('variance' in m) && !('overrun' in m) && 'estDiff' in m && 'aboveEstimate' in m) && bv.monthEstimateFields.join() === 'phasedBudget,estDiff,aboveEstimate');
  ok('عدد المشاريع المتجاوزة لا يتأثر بالتقدير الشهري', bv.totals.overrunCount === bv.byProject.filter((p) => p.budget != null && p.actual > p.budget).length);
  const cu = A.custody(s, '2026-01-01', T);
  ok('لا رقم شخصي لأي فني (عهدة مستلمة/غير مسوّى/رصيد)', cu.technicians.every((t) => t.received === null && t.unsettled === null && !('balance' in t)));
  ok('توضيح أن الاستكمال يتطلب ربط التحويلات بالفنيين لاحقاً', /مرحلة لاحقة/.test(cu.perTechFutureNote) && /ربط/.test(cu.perTechFutureNote));
  ok('تحويلات العهدة في البيانات غير مربوطة بفني (سبب عدم الإثبات قائم)', (s.transfers || []).filter((x) => x.to === 'CUST').every((x) => !x.technicianId && !x.techId)); }

// ---------- 9) بيانات فارغة (النسخة العامة تبدأ فارغة) ----------
{ let empty; try { const I = require(dir + '/importer.js'); empty = I.emptyState ? I.emptyState(buildSeed()) : null; } catch (e) { empty = null; }
  if (!empty) { const s = buildSeed(); ['extracts', 'collections', 'expenses', 'payments', 'contributions', 'settlements', 'transfers', 'adjustments', 'distributions', 'reserveMoves', 'scheduled', 'tasks', 'maintenance', 'vatSettlements', 'projects', 'technicians'].forEach((k) => { s[k] = []; }); empty = s; }
  let err = null; let r;
  try { r = [A.projectCost(empty, '2026-01-01', T), A.budgetVsActual(empty, '2026-01-01', T), A.custody(empty, '2026-01-01', T), A.management(empty, '2026-01-01', T)]; } catch (e) { err = e.message; }
  ok('التقارير تعمل على بيانات فارغة دون أخطاء', !err && r[0].reconciled.all, err); }

console.log(out.join('\n'));
console.log('\nanalytics tests: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
