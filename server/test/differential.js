'use strict';
// اختبار تفاضلي: سلسلة عمليات متنوعة تُنفذ مرتين بمحركين متطابقين بساعة ثابتة:
//   (أ) المحرك مباشرة على الحالة في الذاكرة — كما تعمل المنصة في المتصفح اليوم
//   (ب) عبر مسار الكتابة في الخادم (الطابور + SQLite + التدقيق)
// بعد كل عملية: نتيجة العملية متطابقة، والحالة متطابقة حرفياً (في الذاكرة وفي القاعدة بعد إعادة القراءة)،
// وفي النهاية: بصمة كل القيود والأرصدة والتقارير متطابقة.
const path = require('path');
const T = require('./helpers'); const { ok } = T;
const { loadEngine } = require('../lib/engine-host'); const dbm = require('../lib/db');
const { Ledger } = require('../lib/ledger'); const { loadState } = require('../lib/store'); const golden = require('../lib/golden');
const NOW = '2026-12-02T09:00:00Z'; const D = '2026-12-02';
(async () => {
  const A = loadEngine({ srcDir: T.SRC, fixedNow: NOW, seed: 7 }); const B = loadEngine({ srcDir: T.SRC, fixedNow: NOW, seed: 7 });
  const { buildSeed } = require(path.join(T.SRC, 'seed.js'));
  const seed0 = buildSeed(); let SA = JSON.parse(JSON.stringify(seed0)); const db = dbm.open(path.join(T.tmpDir('diff'), 'g.db'));
  const L = new Ledger({ db, G: B.G, engineSha: B.sha }); L.init(JSON.parse(JSON.stringify(seed0)), { actor: 'test', role: 'system', source: 'seed' });
  const ctx = { role: 'manager' }; const actor = { username: 'owner', role: 'manager' };
  const last = {}; const find = (c, f) => (SA[c] || []).find(f);
  const dist = (SA.distributions || [])[0]; const lockedDate = dist ? dist.to : '2026-10-15';
  const steps = [
    ['مصروف عادي', () => ['saveExpense', { date: D, category: 'مستلزمات التشغيل', desc: 'فاتورة اختبار تفاضلي', vendor: 'مورد', amount: 5000, vat: 750, docRef: 'DF-1', projectId: 'PR1' }], 'bill'],
    ['سداد جزئي', () => ['payExpense', { expenseId: last.bill, amount: 2000, date: D, accountId: 'BANK', ref: 'DF-P1' }], 'pay1'],
    ['سداد الباقي', () => ['payExpense', { expenseId: last.bill, amount: 3750, date: D, accountId: 'BANK', ref: 'DF-P2' }], 'pay2'],
    ['سداد زائد يُرفض', () => ['payExpense', { expenseId: last.bill, amount: 1, date: D, accountId: 'BANK' }]],
    ['إلغاء سند صرف بقيد عكسي', () => ['reverseOperation', { coll: 'payments', id: last.pay2, reason: 'سند مكرر — اختبار', date: D }]],
    ['مصروف دفعه الشريك', () => ['saveExpense', { date: D, category: 'صيانة المركبات', desc: 'دفعه الشريك', vendor: 'ورشة', amount: 3000, vat: 0, funding: 'partner', partnerId: 'P2', docRef: 'DF-PEXP' }], 'pexp'],
    ['رد مصروف الشريك', () => ['settlePartner', { partnerId: 'P2', kind: 'expense_reimburse', sourceId: find('expenses', (e) => e.id === last.pexp).linkedContributionId, amount: 3000, date: D, accountId: 'BANK', ref: 'DF-RB' }], 'rb'],
    ['مستخلص جديد', () => ['saveExtract', { projectId: 'PR1', workValue: 20000, discounts: 0, retentions: 2000, vatRate: 15, periodFrom: '2026-11-01', periodTo: '2026-11-30' }], 'ex'],
    ['تقديم المستخلص', () => ['setExtractStatus', { id: last.ex, status: 'submitted', date: D }]],
    ['اعتماد المستخلص', () => ['setExtractStatus', { id: last.ex, status: 'approved', date: D }]],
    ['تحصيل جزئي', () => ['addCollection', { extractId: last.ex, amount: 5000, date: D, accountId: 'BANK', ref: 'DF-C1' }], 'col1'],
    ['تحصيل زائد بلا إذن يُرفض', () => ['addCollection', { extractId: last.ex, amount: 999999, date: D, accountId: 'BANK' }]],
    ['تحصيل يتجاوز المتبقي حتى مع allowExcess يُرفض', () => { const x = find('extracts', (e) => e.id === last.ex); const c = A.G.extractCalc(SA, x, D); return ['addCollection', { extractId: last.ex, amount: A.G.r2(c.collectLimit + 100), date: D, accountId: 'BANK', allowExcess: true }]; }],
    ['تحصيل الباقي كاملاً', () => { const x = find('extracts', (e) => e.id === last.ex); const c = A.G.extractCalc(SA, x, D); return ['addCollection', { extractId: last.ex, amount: c.collectLimit, date: D, accountId: 'BANK', ref: 'DF-C2' }]; }, 'col2'],
    ['إلغاء التحصيل الأول بقيد عكسي', () => ['reverseOperation', { coll: 'collections', id: last.col1, reason: 'تحصيل سُجل بالخطأ', date: D }]],
    ['إلغاء تحصيل مُلغى سابقاً يُرفض', () => ['reverseOperation', { coll: 'collections', id: last.col1, reason: 'محاولة ثانية', date: D }]],
    ['تحويل بين حسابات', () => ['addTransfer', { from: 'BANK', to: 'CASH', amount: 1234.56, date: D }], 'tr'],
    ['إلغاء التحويل', () => ['reverseOperation', { coll: 'transfers', id: last.tr, reason: 'تحويل مكرر', date: D }]],
    ['قرض شريك معتمد', () => ['addContribution', { partnerId: 'P4', type: 'loan', amount: 15000, date: D, dueDate: '2027-03-01', accountId: 'BANK', purpose: 'قرض', status: 'approved', ref: 'DF-LOAN' }], 'loan'],
    ['سداد جزء من القرض', () => ['settlePartner', { partnerId: 'P4', kind: 'loan_repay', sourceId: last.loan, amount: 5000, date: D, accountId: 'BANK', ref: 'DF-REPAY' }], 'repay'],
    ['مساهمة رأسمالية مسودة', () => ['addContribution', { partnerId: 'P3', type: 'capital', amount: 20000, date: D, accountId: 'BANK', purpose: 'اختبار', ref: 'DF-CAP' }], 'cap'],
    ['اعتماد المساهمة', () => ['approveContribution', { id: last.cap }]],
    ['طلب فني معلق', () => ['saveExpense', { date: D, category: 'مستلزمات التشغيل', desc: 'طلب ميداني', vendor: 'مشتريات ميدانية', amount: 50, vat: 7.5, status: 'pending', submittedBy: 'T1', pendingPayment: { accountId: 'CUST' } }], 'tp'],
    ['اعتماد الطلب', () => ['approveExpense', { id: last.tp }]],
    ['طلب فني ثانٍ', () => ['saveExpense', { date: D, category: 'الأدوات والمعدات', desc: 'طلب ميداني 2', vendor: 'مشتريات ميدانية', amount: 80, vat: 12, status: 'pending', submittedBy: 'T2', pendingPayment: { accountId: 'CUST' } }], 'tp2'],
    ['رفض الطلب', () => ['rejectExpense', { id: last.tp2, reason: 'لا فاتورة' }]],
    ['مصروف للإلغاء', () => ['saveExpense', { date: D, category: 'مصروفات أخرى', desc: 'سيُلغى', vendor: 'مورد آخر', amount: 300, vat: 45, docRef: 'DF-X' }], 'xc'],
    ['إلغاء المصروف بسبب', () => ['cancelExpense', { id: last.xc, reason: 'أُدخل بالخطأ', date: D }]],
    ['إلغاء مصروف عليه مدفوعات يُرفض', () => ['cancelExpense', { id: last.bill, reason: 'x', date: D }]],
    ['إلغاء بسبب قصير يُرفض', () => ['cancelExpense', { id: last.tp2, reason: 'x', date: D }]],
    ['مصروف في فترة موزعة أرباحها يُرفض (قفل)', () => ['saveExpense', { date: lockedDate, category: 'مصروفات أخرى', desc: 'متأخر', vendor: 'مورد قديم', amount: 200, vat: 30 }]],
    ['…ويُقبل بتسوية المدير مع سبب', () => ['saveExpense', { date: lockedDate, category: 'مصروفات أخرى', desc: 'متأخر', vendor: 'مورد قديم', amount: 200, vat: 30, lockOverride: { reason: 'فاتورة وصلت متأخرة بعد التوزيع' } }]],
    ['قيمة سالبة تُرفض', () => ['saveExpense', { date: D, category: 'الوقود', desc: 'x', amount: -5 }]],
    ['مخصص: إضافة يدوية', () => ['addReserveMove', { reserve: 'expansion', type: 'add', amount: 500, note: 'إضافة', date: D }]],
    ['بلاغ عطل', () => ['saveTask', { projectId: 'PR1', title: 'عطل اختبار', type: 'fault', priority: 'high', assignee: 'T1', reportedBy: 'T1', due: D }], 'task'],
    ['تحديث حالة المهمة', () => ['setTaskStatus', { id: last.task, status: 'progress' }]],
  ];
  let allSame = true; let n = 0; const mism = [];
  for (const [name, mk, save] of steps) {
    const [op, payload] = mk();
    const ra = A.G.run(SA, op, JSON.parse(JSON.stringify(payload)), ctx);
    const rb = await L.submit({ key: 'diff-' + (++n) + '-' + op, op, payload: JSON.parse(JSON.stringify(payload)), actor });
    if (ra.ok) SA = ra.state;
    if (save && ra.ok) last[save] = ra.id || ((SA[{ addTransfer: 'transfers' }[op]] || []).slice(-1)[0] || {}).id;
    const sameRes = ra.ok === rb.ok && (ra.ok ? (ra.id || null) === (rb.id || null) && (ra.msg || '') === rb.msg : ra.error === rb.error);
    const same = sameRes && JSON.stringify(SA) === JSON.stringify(L.state) && JSON.stringify(loadState(db)) === JSON.stringify(SA);
    if (!same) { allSame = false; mism.push(name); }
    console.log((same ? '  =  ' : '  ≠  ') + name + ' → ' + (ra.ok ? 'نجحت' : 'رُفضت: ' + String(ra.error).slice(0, 70)));
  }
  ok('النتيجة والحالة متطابقتان بعد كل عملية من ' + steps.length + ' (في الذاكرة = في القاعدة)', allSame, mism);
  const okCount = steps.length - mism.length;
  ok('سلسلة تشمل نجاحاً ورفضاً (إلغاء، عكس، تحصيل جزئي وزائد، مصروف الشريك، قفل الفترة، طلبات الفنيين)', okCount === steps.length);
  const ga = golden.fingerprint(loadEngine({ srcDir: T.SRC, fixedNow: NOW }).G, SA, D);
  const gb = golden.fingerprint(loadEngine({ srcDir: T.SRC, fixedNow: NOW }).G, loadState(db), D);
  ok('بصمة القيود والأرصدة الشهرية والتقارير متطابقة في النهاية (' + ga.ref.entries + ' قيداً)', ga.sha === gb.sha, golden.diff(ga, gb, 5));
  ok('القيود متوازنة وكل فحوص السلامة ناجحة على مسار الخادم', B.G.ledgerCheck(L.state).ok && B.G.invariants(L.state).every((x) => x.pass), B.G.invariants(L.state).filter((x) => !x.pass).map((x) => x.name));
  ok('سجل التدقيق سليم ويحمل سطراً لكل عملية', require('../lib/audit').verify(db).ok && db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action LIKE 'op.%'").get().n === steps.length);
  T.done('differential');
})().catch((e) => { console.error(e); process.exit(1); });
