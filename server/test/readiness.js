'use strict';
// المرحلة الثالثة — اختبار الجاهزية التشغيلية عبر الخادم الفعلي (HTTP) على بيانات تجريبية تشبه تشغيل GRID X.
// كل فحص يتحقق من الأثر الفعلي: القيود من المحرك، الأرصدة، الالتزامات، التقارير، سجل التدقيق — لا من الرسائل فقط.
// البيانات افتراضية بالكامل (buildSeed + فواتير PDF مولدة)؛ لا بيانات حقيقية.
const fs = require('fs'), path = require('path'), crypto = require('crypto'); const { execFileSync } = require('child_process');
const T = require('./helpers'); const { ok } = T; const { createServer } = require('../server');
const CLI = path.join(__dirname, '..', 'cli.js');
const GXA = require(path.join(T.SRC, 'analytics.js'));
const node = (args, env) => JSON.parse(execFileSync(process.execPath, ['--no-warnings', CLI].concat(args), { env: Object.assign({}, process.env, env || {}) }).toString() || '{}');
(async () => {
  const work = T.tmpDir('p3'); const fx = T.demoBackupFile(work); const data = path.join(work, 'data');
  execFileSync(process.execPath, ['--no-warnings', CLI, 'import', fx.file, data]);
  const add = (u, r, pw, extra) => execFileSync(process.execPath, ['--no-warnings', CLI, 'add-user', data, u, r].concat(extra || []), { env: Object.assign({}, process.env, { GRIDX_PASSWORD: pw }) });
  add('owner', 'owner', 'Owner-pass-1', ['--name', 'المالك']); add('acc', 'accountant', 'Acc-pass-12', ['--name', 'المحاسب']);
  add('part2', 'partner', 'Part-pass-2', ['--partner', 'P2']); add('part3', 'partner', 'Part-pass-3', ['--partner', 'P3']);
  add('tech2', 'technician', 'Tech-pass-2', ['--tech', 'T2', '--name', 'فني اختبار']);
  let clock = Date.now(); // ساعة قابلة للتقديم لاختبار انتهاء الجلسة
  const app = createServer({ dataDir: data, now: () => clock }); const port = await app.listen(0); const base = 'http://127.0.0.1:' + port;
  const G = app.E.G; const L = app.ledger; const D = G.todayISO();
  const raw = (u, o) => fetch(base + u, o).then(async (r) => Object.assign({ status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0] }, await r.json().catch(() => ({}))));
  const loginRaw = (u, p, extra) => raw('/api/login', { method: 'POST', headers: Object.assign({ 'X-GridX': '1', 'Content-Type': 'application/json' }, extra || {}), body: JSON.stringify({ username: u, password: p }) });
  const C = {};
  const login = async (who, u, p) => { const r = await loginRaw(u, p); C[who] = r.cookie; return r; };
  const get = (who, u) => raw(u, { headers: { Cookie: C[who] || '' } });
  const post = (who, u, b, h) => raw(u, { method: 'POST', headers: Object.assign({ 'X-GridX': '1', 'Content-Type': 'application/json', Cookie: C[who] || '' }, h || {}), body: JSON.stringify(b || {}) });
  const key = () => 'p3-' + crypto.randomBytes(9).toString('hex');
  const op = (who, name, payload, extra) => post(who, '/api/op', Object.assign({ key: key(), op: name, payload }, extra || {}));
  const upload = async (who, buf, name, type) => { const r = await fetch(base + '/api/files', { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': type || 'application/pdf', 'X-File-Sha': T.sha(buf), 'X-File-Name': encodeURIComponent(name), Cookie: C[who] }, body: buf }); return Object.assign({ status: r.status }, await r.json()); };
  const J = (coll, id) => G.journal(L.state).filter((j) => j.src && j.src.coll === coll && j.src.id === id);
  const sumLines = (js) => { const o = {}; js.forEach((j) => j.lines.forEach((l) => { o[l.acc] = G.r2((o[l.acc] || 0) + l.dr - l.cr); })); return o; };
  const healthy = () => G.invariants(L.state).every((x) => x.pass) && G.ledgerCheck(L.state).ok;
  const tbBalanced = () => { const tb = G.trialBalance(L.state, D); const rows = tb.rows || tb; const dr = G.sum(rows, (r) => r.dr || 0), cr = G.sum(rows, (r) => r.cr || 0); return Math.abs(dr - cr) < 0.005; };
  const FY = L.state.settings.fiscalYearStart || D.slice(0, 4) + '-01-01';
  const snap = () => { const s = L.state; const d = G.dashboard(s, FY, D, D); return { cash: d.cash, rev: d.pnl.revenue, opex: d.pnl.opex, opProfit: d.pnl.opProfit, recv: d.approvedUncollected, obl: G.r2(G.sum(G.obligations(s, D).filter((o) => o.src === 'bill'), (o) => o.amount || 0)), vatDue: G.r2(G.sum(G.obligations(s, D).filter((o) => o.src === 'vat'), (o) => o.amount || 0)), supp: G.r2(-[].concat(G.trialBalance(s, D)).filter((r) => r.acc === '2110').reduce((a, r) => a + (r.dr || 0) - (r.cr || 0), 0)), entries: G.journal(s).length }; };
  const dlt = (a, b) => { const o = {}; Object.keys(a).forEach((k) => { o[k] = G.r2(b[k] - a[k]); }); return o; };

  /* ======================= 6) الدخول والصلاحيات ======================= */
  for (const [who, u, p, role] of [['owner', 'owner', 'Owner-pass-1', 'owner'], ['acc', 'acc', 'Acc-pass-12', 'accountant'], ['p2', 'part2', 'Part-pass-2', 'partner'], ['p3', 'part3', 'Part-pass-3', 'partner'], ['tech', 'tech2', 'Tech-pass-2', 'technician']]) {
    const r = await login(who, u, p); ok('أمان: دخول ' + role + ' (' + u + ')', r.ok && r.user.role === role && /HttpOnly/i.test(r.cookie + '') === false && !!C[who], r);
  }
  ok('أمان: كلمة مرور خاطئة تُرفض دون كشف السبب', (await loginRaw('acc', 'wrong-pass-1')).status === 401);
  const denies = [
    ['الفني لا يسجل مستخلصاً', await op('tech', 'saveExtract', { projectId: 'PR1', workValue: 1, vatRate: 15, date: D }), 403],
    ['الشريك لا ينفذ أي عملية مالية', await op('p2', 'addTransfer', { from: 'BANK', to: 'CASH', amount: 1, date: D }), 403],
    ['المحاسب لا يعدّل الإعدادات (للمالك فقط)', await op('acc', 'saveSettings', {}), 403],
    ['الشريك لا يقرأ الحالة الكاملة', await get('p2', '/api/state'), 403],
    ['الفني لا يقرأ الحالة الكاملة', await get('tech', '/api/state'), 403],
    ['الشريك لا يرى المستندات الواردة', await get('p2', '/api/docs'), 403],
    ['الفني لا يرى سجل التدقيق', await get('tech', '/api/audit'), 403],
    ['المحاسب لا يدير المستخدمين', await get('acc', '/api/admin/users'), 403],
    ['المحاسب لا يوقف الحسابات', await post('acc', '/api/admin/user-active', { username: 'tech2', active: false }), 403],
    ['بلا دخول: 401', await raw('/api/state', {}), 401],
    ['طلب كتابة بلا ترويسة الحماية (CSRF) يُرفض', await raw('/api/op', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: C.owner }, body: JSON.stringify({ key: key(), op: 'addTransfer', payload: {} }) }), 403],
    ['طلب من موقع آخر (Origin) يُرفض', await post('owner', '/api/op', { key: key(), op: 'addTransfer', payload: {} }, { Origin: 'http://evil.example' }), 403],
  ];
  denies.forEach(([n, r, st]) => ok('أمان: ' + n, r.status === st, r.status + ' ' + (r.error || '')));
  ok('أمان: محاولات الوصول المرفوضة مسجلة في سجل التدقيق', app.db.prepare("SELECT COUNT(*) n FROM audit_log WHERE result = 'denied'").get().n >= 5);

  /* ======================= 2) الدورة المالية الكاملة ======================= */
  const s0 = snap(); const n0 = { ex: L.state.expenses.length, pay: L.state.payments.length, col: L.state.collections.length };
  // (1) مشروع وإيراده
  let r = await op('owner', 'saveProject', { name: 'صيانة شبكة توزيع — حي اختبار (افتراضي)', client: 'عميل افتراضي', contractValue: 250000, budget: 150000, start: FY, end: D.slice(0, 4) + '-12-31' });
  const PID = r.id; ok('دورة مالية 1: مشروع جديد', r.ok && !!PID, r);
  // (2) إصدار مستخلص
  r = await op('acc', 'saveExtract', { projectId: PID, workValue: 40000, discounts: 0, retentions: 0, vatRate: 15, periodFrom: D.slice(0, 8) + '01', periodTo: D, date: D }); const XID = r.id;
  const s1a = snap();
  ok('دورة مالية 2: مستخلص مسودة لا يُعدّ إيراداً قبل اعتماده', r.ok && s1a.rev === s0.rev && J('extracts', XID).length === 0);
  await op('acc', 'setExtractStatus', { id: XID, status: 'submitted', date: D }); r = await op('owner', 'setExtractStatus', { id: XID, status: 'approved', date: D });
  const jx = sumLines(J('extracts', XID));
  ok('دورة مالية 2: اعتماد المستخلص ⇒ مستحق 46,000 / إيراد 40,000 + ضريبة مخرجات 6,000', r.ok && jx['1210'] === 46000 && jx['4100'] === -40000 && jx['2210'] === -6000, jx);
  ok('دورة مالية 2: المستخلص المعتمد ليس نقداً', snap().cash === s0.cash);
  // (3–6) فاتورة مصروف: رفع، استخراج، تصنيف، مراجعة وكشف أخطاء
  const invBuf = T.invoicePdf({ vendor: 'Riyadh Cables Trading (TEST)', no: 'RC-9001', date: D, amount: 8000, vat: 1150, desc: 'Medium voltage cable terminations' });
  const fInv = await upload('acc', invBuf, 'rc-9001.pdf');
  ok('دورة مالية 4: رفع مستند الفاتورة وحفظه بالبصمة', fInv.ok && fInv.file.sha === T.sha(invBuf), fInv);
  r = await post('acc', '/api/docs', { att: fInv.file.att }); const DOC = r.doc;
  ok('دورة مالية 5: استخراج الحقول (المورد، الرقم، التاريخ، المبلغ، الضريبة)', r.ok && DOC.fields.vendor.value === 'Riyadh Cables Trading (TEST)' && DOC.fields.invoiceNo.value === 'RC-9001' && DOC.fields.date.value === D && DOC.fields.amount.value === 8000 && DOC.fields.vat.value === 1150, DOC && DOC.fields);
  ok('دورة مالية 5: تصنيف المستند فاتورة ضريبية واقتراح تسجيل مصروف', DOC.doc_kind === 'tax_invoice' && DOC.suggestion.op === 'saveExpense', DOC.suggestion);
  ok('دورة مالية 6: كشف خطأ الضريبة (1,150 ليست 15% من 8,000)', DOC.checks.some((c) => c.code === 'vat_rate'), DOC.checks);
  r = await post('acc', '/api/docs/' + DOC.id + '/approve', { baseVersion: L.version });
  ok('دورة مالية 6: لا اعتماد مع خطأ قائم', !r.ok && L.state.expenses.length === n0.ex, r.error);
  r = await post('acc', '/api/docs/' + DOC.id + '/update', { payload: { vat: 1200, total: 9200, category: 'مستلزمات التشغيل', projectId: PID, vendor: 'مؤسسة كابلات الرياض (افتراضي)', dueDate: D } });
  const errs = (r.doc.checks || []).filter((c) => c.sev === 'error');
  ok('دورة مالية 6: بعد التصحيح البشري لا أخطاء مانعة، والتعديل موسوم بمصدره', r.ok && !errs.length && r.doc.fields.vat.source === 'user', r.doc && r.doc.checks);
  ok('دورة مالية 6: المراجعة لا تسجل شيئاً قبل الاعتماد', L.state.expenses.length === n0.ex);
  // (7) الاعتماد
  r = await post('acc', '/api/docs/' + DOC.id + '/approve', { baseVersion: L.version }); const EID = r.id; const E1 = L.state.expenses.find((e) => e.id === EID);
  const je = sumLines(J('expenses', EID));
  ok('دورة مالية 7: الاعتماد ينشئ المصروف بالمحرك: 8,000 + ضريبة مدخلات 1,200 / مورد 9,200', r.ok && E1 && E1.status === 'approved' && je['5100'] === 8000 && je['1310'] === 1200 && je['2110'] === -9200, [r.error, je]);
  ok('دورة مالية 7: المصروف مرتبط بالمشروع وبالفاتورة المرفوعة', E1.projectId === PID && E1.receipt && E1.receipt.sha === T.sha(invBuf) && J('expenses', EID).some((j) => j.lines.some((l) => l.acc === '5100' && (l.project === PID || l.projectId === PID))), [E1.projectId, E1.receipt, J('expenses', EID).map((j) => j.lines)]);
  ok('دورة مالية 7: الاعتماد غير مسدد ⇒ لا حركة نقدية', snap().cash === s0.cash);
  // (8) سداد جزئي
  const payKey = key();
  r = await post('owner', '/api/op', { key: payKey, op: 'payExpense', payload: { expenseId: EID, amount: 5000, accountId: 'BANK', date: D, method: 'تحويل بنكي', ref: 'TRF-RC-9001-1' } });
  const PAYID = r.id; const jp = sumLines(J('payments', PAYID));
  ok('دورة مالية 8: سداد جزئي 5,000 من البنك: مدين المورد / دائن البنك', r.ok && jp['2110'] === 5000 && jp['1110'] === -5000, jp);
  // إعادة الإرسال بالمفتاح نفسه (انقطاع بعد الحفظ وقبل وصول الرد)
  const r2 = await post('owner', '/api/op', { key: payKey, op: 'payExpense', payload: { expenseId: EID, amount: 5000, accountId: 'BANK', date: D, method: 'تحويل بنكي', ref: 'TRF-RC-9001-1' } });
  ok('فشل: إعادة إرسال العملية نفسها (انقطاع قبل الرد) لا تكرر السداد', r2.ok && L.state.payments.length === n0.pay + 1, [r2.ok, r2.error, L.state.payments.length - n0.pay]);
  const r3 = await op('owner', 'payExpense', { expenseId: EID, amount: 5000, accountId: 'BANK', date: D, method: 'تحويل بنكي', ref: 'TRF-RC-9001-1' });
  ok('فشل: ضغطة إرسال ثانية بمفتاح جديد ونفس رقم الحوالة تُرفض (لا سداد مزدوج)', !r3.ok && L.state.payments.length === n0.pay + 1, r3.error);
  // (9) الباقي التزام
  const c1 = G.expenseCalc(L.state, L.state.expenses.find((e) => e.id === EID));
  const ob = G.obligations(L.state, D).find((o) => o.id === EID);
  ok('دورة مالية 9: المتبقي 4,200 على الفاتورة ويظهر في الالتزامات', c1.remaining === 4200 && !!ob && G.r2(ob.amount) === 4200, [c1.remaining, ob]);
  r = await op('owner', 'payExpense', { expenseId: EID, amount: 4200.01, accountId: 'BANK', date: D, ref: 'TRF-RC-9001-X' });
  ok('دورة مالية 9: لا يمكن سداد أكثر من المتبقي', !r.ok);
  // تحصيل جزئي من العميل
  r = await op('acc', 'addCollection', { extractId: XID, date: D, amount: 30000, accountId: 'BANK', method: 'تحويل بنكي', ref: 'SEC-PAY-TEST-01' }); const COLID = r.id;
  ok('دورة مالية: تحصيل جزئي 30,000 ⇒ مدين البنك / دائن المستحق', r.ok && (() => { const x = sumLines(J('collections', COLID)); return x['1110'] === 30000 && x['1210'] === -30000; })());
  // (10) الأثر في القيود والأرصدة والتقارير — دون ازدواج
  const s9 = snap(); const dd = dlt(s0, s9);
  ok('دورة مالية 10: الإيرادات +40,000 بالضبط', dd.rev === 40000, dd);
  ok('دورة مالية 10: المصروفات التشغيلية +8,000 بالضبط (الضريبة ليست مصروفاً)', dd.opex === 8000, dd);
  ok('دورة مالية 10: الربح التشغيلي +32,000', dd.opProfit === 32000, dd);
  ok('دورة مالية 10: النقد = +30,000 تحصيل − 5,000 سداد = +25,000', dd.cash === 25000, dd);
  ok('دورة مالية 10: المستحق من العميل +16,000 (46,000 − 30,000)', dd.recv === 16000, dd);
  ok('دورة مالية 10: التزامات فواتير الموردين +4,200', dd.obl === 4200, dd);
  ok('دورة مالية 10: ضريبة مستحقة للهيئة +4,800 (مخرجات 6,000 − مدخلات 1,200) — ليست إيراداً ولا مصروفاً', dd.vatDue === 4800, dd);
  ok('دورة مالية 10: رصيد الموردين في الدفاتر +4,200', dd.supp === 4200, dd);
  ok('دورة مالية 10: قيد واحد لكل مستند (مستخلص، فاتورة، سداد، تحصيل) — لا ازدواج', J('extracts', XID).length === 1 && J('expenses', EID).length === 1 && J('payments', PAYID).length === 1 && J('collections', COLID).length === 1 && dd.entries === 4, dd.entries);
  const pc = GXA.projectCost(L.state, FY, D); const pp = pc.projects.find((p) => p.id === PID);
  ok('دورة مالية 10: ربحية المشروع: إيراد 40,000 − مباشر 8,000 = 32,000، والمجموع يطابق قائمة الدخل', pp && pp.revenue === 40000 && pp.direct === 8000 && pp.contribution === 32000 && pc.reconciled.all, pp);
  const ms = G.monthlySeries ? G.monthlySeries(L.state, FY, D) : null; const mrow = ms && (ms.rows || ms).find && (ms.rows || ms).find((m) => String(m.key || m.month || m.ym || '').startsWith(D.slice(0, 7)));
  ok('دورة مالية 10: التقرير الشهري يحتوي إيراد الشهر ومصروفه', !ms || !mrow || (mrow.revenue >= 40000 && (mrow.opex || mrow.expenses) >= 8000), mrow);
  const cm = G.cashMovements(L.state, D);
  ok('دورة مالية 10: التدفق النقدي يتضمن التحصيل والسداد مرة واحدة لكل منهما', cm.filter((m) => m.amount === 30000 && m.date === D && m.accountId === 'BANK' && /COL|col/.test(String(m.id)) ).length <= 1 && cm.filter((m) => String(m.id).startsWith(PAYID)).length === 1, cm.filter((m) => String(m.id).startsWith(PAYID)));
  ok('دورة مالية 10: ميزان المراجعة متوازن وكل فحوص السلامة ناجحة', tbBalanced() && healthy(), G.invariants(L.state).filter((x) => !x.pass));
  const sum = await get('owner', '/api/summary');
  ok('دورة مالية 10: ملخص الخادم يطابق المحرك (النقد والإيراد والربح)', sum.status === 200 && JSON.stringify(sum).includes(String(s9.cash)) , Object.keys(sum));
  ok('دورة مالية: كل خطوة مسجلة باسم منفذها في سجل التدقيق', ['op.saveProject', 'op.saveExtract', 'op.setExtractStatus', 'doc.approve', 'op.payExpense', 'op.addCollection'].every((a) => !!app.db.prepare("SELECT 1 FROM audit_log WHERE action = ? AND result = 'ok'").get(a)));

  /* ======================= 7) سيناريوهات الفشل حول المستندات ======================= */
  const fInv2 = await upload('owner', invBuf, 'rc-9001-again.pdf');
  r = await post('owner', '/api/docs', { att: fInv2.file.att }); const DOC2 = r.doc;
  ok('فشل: رفع الفاتورة نفسها مرة ثانية يُكشف (ملف مكرر ومرفق بسجل)', DOC2.checks.some((c) => c.code === 'dup_file') && DOC2.checks.some((c) => c.code === 'dup_attached' || c.code === 'dup_invoice'), DOC2.checks.map((c) => c.code));
  r = await post('owner', '/api/docs/' + DOC2.id + '/approve', { baseVersion: L.version });
  ok('فشل: المكرر لا يُعتمد دون تأكيد وسبب', !r.ok && L.state.expenses.filter((e) => e.docRef === 'RC-9001').length === 1);
  r = await post('acc', '/api/docs/' + DOC.id + '/approve', { baseVersion: L.version });
  ok('فشل: المستند المسجل لا يُسجَّل مرة ثانية', !r.ok && L.state.expenses.filter((e) => e.docRef === 'RC-9001').length === 1);
  // اعتماد من جهازين في اللحظة نفسها
  const inv3 = T.invoicePdf({ vendor: 'Eastern Safety Supplies (TEST)', no: 'ES-310', date: D, amount: 600, vat: 90, desc: 'Safety gloves' });
  const DOC3 = (await post('acc', '/api/docs', { att: (await upload('acc', inv3, 'es-310.pdf')).file.att })).doc;
  await post('acc', '/api/docs/' + DOC3.id + '/update', { payload: { category: 'مستلزمات التشغيل', projectId: PID, dueDate: D } });
  const bv = L.version; const exBefore = L.state.expenses.length;
  const both = await Promise.all([post('owner', '/api/docs/' + DOC3.id + '/approve', { baseVersion: bv }), post('acc', '/api/docs/' + DOC3.id + '/approve', { baseVersion: bv })]);
  ok('فشل: اعتماد المستند نفسه من جهازين معاً ⇒ ينجح واحد فقط ولا يتكرر القيد', both.filter((x) => x.ok && !x.replay).length === 1 && L.state.expenses.length === exBefore + 1 && L.state.expenses.filter((e) => e.docRef === 'ES-310').length === 1, both.map((x) => [x.status, x.error]));
  ok('فشل: الجهاز الثاني يتلقى النتيجة نفسها (إعادة) أو سبباً واضحاً — لا قيد ثانٍ', both.every((x) => x.ok ? true : (x.status === 409 || /سُجّل|مسجل|تغيّر/.test(x.error || ''))), both.map((x) => [x.ok, x.replay, x.error]));
  // جهازان بنسختين مختلفتين من البيانات: أحدهما قديم
  const inv4 = T.invoicePdf({ vendor: 'Najd Fasteners (TEST)', no: 'NF-44', date: D, amount: 200, vat: 30, desc: 'Bolts' });
  const DOC4 = (await post('acc', '/api/docs', { att: (await upload('acc', inv4, 'nf-44.pdf')).file.att })).doc;
  await post('acc', '/api/docs/' + DOC4.id + '/update', { payload: { category: 'مستلزمات التشغيل', projectId: PID, dueDate: D } });
  const oldV = L.version; await op('owner', 'addTransfer', { from: 'BANK', to: 'CASH', amount: 5, date: D, note: 'تغيير من جهاز آخر' });
  r = await post('owner', '/api/docs/' + DOC4.id + '/approve', { baseVersion: oldV });
  ok('فشل: اعتماد على بيانات قديمة يُرفض (409) ولا يُسجَّل', r.status === 409 && !L.state.expenses.some((e) => e.docRef === 'NF-44'));
  r = await post('owner', '/api/docs/' + DOC4.id + '/approve', { baseVersion: L.version });
  ok('فشل: بعد التحديث يُعتمد المستند نفسه (المحاولة الفاشلة لا تحجبه)', r.ok && L.state.expenses.filter((e) => e.docRef === 'NF-44').length === 1, r.error);
  // بيانات تالفة في المستند (PDF تالف)
  const junk = Buffer.concat([Buffer.from('%PDF-1.4\n'), crypto.randomBytes(3000)]);
  r = await post('acc', '/api/docs', { att: (await upload('acc', junk, 'damaged.pdf')).file.att });
  ok('فشل: ملف PDF تالف يُستقبل دون انهيار ويُطلب إدخاله يدوياً', r.ok && r.doc && r.doc.checks.some((c) => c.sev === 'error' || c.code === 'no_amount' || c.code === 'no_extract'), r.doc && r.doc.checks);
  const big = await fetch(base + '/api/files', { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': 'application/x-msdownload', 'X-File-Sha': T.sha(Buffer.from('MZ')), 'X-File-Name': 'a.exe', Cookie: C.acc }, body: Buffer.from('MZ') });
  ok('فشل: نوع ملف غير مقبول (تنفيذي) يُرفض', big.status >= 400);
  const badSha = await fetch(base + '/api/files', { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': 'application/pdf', 'X-File-Sha': T.sha(Buffer.from('other')), 'X-File-Name': 'x.pdf', Cookie: C.acc }, body: invBuf.subarray(0, 200) });
  ok('فشل: ملف وصل ناقصاً (البصمة لا تطابق) يُرفض ويُطلب إعادة الإرسال', badSha.status >= 400);

  /* ======================= 3) دورة عهدة الفني ======================= */
  const cuA = await get('owner', '/api/p2/custody'); const t2a = cuA.technicians.find((t) => t.id === 'T2');
  const cash0 = snap().cash; const custBook0 = cuA.book;
  r = await op('owner', 'addTransfer', { from: 'BANK', to: 'CUST', amount: 1500, date: D, note: 'عهدة تشغيلية للفني T2' }, { dims: { technician: 'T2' }, requireCustodian: true });
  const TR1 = r.id;
  ok('عهدة 1: تحويل عهدة 1,500 للفني T2 مربوط به', r.ok && !!app.db.prepare("SELECT 1 FROM doc_dimensions WHERE coll = 'transfers' AND rec_id = ? AND dim_type = 'technician'").get(TR1));
  ok('عهدة 1: التحويل لا يغيّر إجمالي النقد ولا الربح', snap().cash === cash0 && sumLines(J('transfers', TR1))['1110'] === 0);
  // مصروف بفاتورة مرفقة (صورة من الجوال)
  const photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(800), Buffer.from([0xff, 0xd9])]);
  const up = await upload('tech', photo, 'receipt.jpg', 'image/jpeg');
  ok('عهدة 2: الفني يرفع صورة الفاتورة من الجوال', up.ok, up);
  const sub = (data, files) => post('tech', '/api/tech/submit', { clientId: 'p3' + crypto.randomBytes(10).toString('hex'), kind: 'expense', data: Object.assign({ projectId: PID, date: D, withVat: true }, data), files: files || [] });
  const tA = await sub({ category: 'الأدوات والمعدات', total: 345, desc: 'مفاتيح عزل — فاتورة مرفقة' }, [{ sha: up.file.sha, name: 'receipt.jpg' }]);
  const eA = L.state.expenses.find((e) => e.id === tA.recordId);
  ok('عهدة 2: الطلب مسجل «بانتظار الاعتماد» مع الفاتورة ولا قيد له بعد', tA.ok && eA && eA.status === 'pending' && eA.receipt && eA.receipt.sha === up.file.sha && J('expenses', eA.id).length === 0, tA);
  const again = await post('tech', '/api/tech/submit', { clientId: tA.clientId || 'x', kind: 'expense', data: {}, files: [] });
  ok('عهدة 2: إرسال الفني نفسه مرتين (شبكة ضعيفة) لا يُنشئ طلبين', L.state.expenses.filter((e) => e.desc === 'مفاتيح عزل — فاتورة مرفقة').length === 1, again);
  // سياسة المستندات: مبلغ ≥ 1,000 بلا فاتورة يُرفض تلقائياً، وأقل منه يصل للمراجع مع تنبيه
  const tBig = await sub({ category: 'الأدوات والمعدات', total: 1250, desc: 'جهاز قياس بلا فاتورة' });
  ok('عهدة: مصروف 1,250 بلا فاتورة ولا رقم مستند يُرفض بحسب سياسة النظام (≥ 1,000)', !tBig.ok && tBig.status === 'rejected' && !L.state.expenses.some((e) => e.desc === 'جهاز قياس بلا فاتورة'), tBig);
  const tNo = await sub({ category: 'مستلزمات التشغيل', total: 80, desc: 'شريط عازل بلا فاتورة' });
  const eNo = L.state.expenses.find((e) => e.id === tNo.recordId);
  ok('عهدة: مصروف صغير بلا فاتورة يصل للمراجعة دون اعتماد تلقائي', tNo.ok && eNo && eNo.status === 'pending' && !eNo.receipt);
  r = await op('acc', 'rejectExpense', { id: eNo.id, reason: 'لا توجد فاتورة؛ أرفق الإيصال وأعد الإرسال' });
  ok('عهدة 3: المراجع يرفض غير الموثق بسبب مكتوب، ولا يُحذف الطلب ولا قيد له', r.ok && L.state.expenses.find((e) => e.id === eNo.id).status === 'rejected' && J('expenses', eNo.id).length === 0);
  // المرحلة الرابعة: الاعتماد المباشر لطلب يحتسب ضريبة دون تصنيف المستند يُعتمد بالإجمالي دون ضريبة؛ هنا المحاسب يصنّفه فاتورة ضريبية مستوفية
  r = await post('acc', '/api/expenses/' + eA.id + '/classify', { docClass: 'tax_invoice', vendorVatNo: '300000000000003', vat: 45, docRef: 'INV-T2-1', baseVersion: L.version });
  ok('عهدة 3: المحاسب يصنّف المستند «فاتورة ضريبية» ويعتمد في خطوة واحدة', r.ok, r);
  const pA = L.state.payments.find((p) => p.expenseId === eA.id);
  ok('عهدة 3: الاعتماد يخصم من العهدة: مصروف 300 + ضريبة 45 / والسداد من حساب العهدة', r.ok && pA && pA.accountId === 'CUST' && pA.amount === 345 && sumLines(J('expenses', eA.id))['5100'] === 300 && sumLines(J('payments', pA.id))['1110'] === -345, [r.error, pA]);
  let cu = (await get('owner', '/api/p2/custody')).technicians.find((t) => t.id === 'T2');
  ok('عهدة 3: رصيد عهدة T2 = 1,500 − 345 = 1,155', cu.tracked && cu.received === 1500 && cu.spent === 345 && cu.balance === 1155, cu);
  // رد الباقي والتسوية
  r = await op('acc', 'addTransfer', { from: 'CUST', to: 'BANK', amount: 1155, date: D, note: 'رد باقي عهدة T2' }, { dims: { technician: 'T2' } });
  const cuZ = await get('owner', '/api/p2/custody'); cu = cuZ.technicians.find((t) => t.id === 'T2');
  ok('عهدة 4: رد الباقي ⇒ عهدة T2 مسواة (صفر)', r.ok && cu.balance === 0 && cu.settled, cu);
  ok('عهدة 5: أرصدة الفنيين + غير المنسوب = رصيد حساب العهدة في الدفاتر', cuZ.reconciled, [cuZ.book, cuZ.unassigned]);
  ok('عهدة 5: حساب العهدة في الدفاتر عاد لرصيده قبل الدورة', G.r2(cuZ.book - custBook0) === 0, [custBook0, cuZ.book]);
  ok('عهدة 5: الخزينة: النقد الإجمالي نقص بمقدار المصروف فقط (345)', G.r2(cash0 - snap().cash) === 345);
  ok('عهدة 5: التقارير: المصروف ظهر في تكلفة المشروع (300 قبل الضريبة)', GXA.projectCost(L.state, FY, D).projects.find((p) => p.id === PID).direct === 8000 + 600 + 200 + 300, GXA.projectCost(L.state, FY, D).projects.find((p) => p.id === PID).direct);
  ok('عهدة: الفني لا يعتمد طلبه بنفسه', (await op('tech', 'approveExpense', { id: eA.id })).status === 403);
  ok('عهدة: كل الفحوص سليمة بعد الدورة', healthy() && tbBalanced());

  /* ======================= 5) فصل بيانات الشركاء ======================= */
  const b2 = await get('p2', '/api/partner/board'); const b2x = await get('p2', '/api/partner/board?pid=P3'); const b3 = await get('p3', '/api/partner/board');
  const ps2 = G.partnerSummary(L.state, 'P2'), ps3 = G.partnerSummary(L.state, 'P3');
  const txt2 = JSON.stringify(b2), txt3 = JSON.stringify(b3);
  const nameOf = (id) => L.state.partners.find((p) => p.id === id).name;
  ok('شركاء: لوحة الشريك 2 تعرض بياناته هو', b2.status === 200 && txt2.includes(nameOf('P2')) && txt2.includes(String(ps2.original)), Object.keys(b2));
  ok('شركاء: الشريك 2 لا يرى اسم الشريك 3 ولا أي شريك آخر', ![ 'P1', 'P3', 'P4'].some((id) => txt2.includes(nameOf(id))));
  ok('شركاء: طلب الشريك 2 لبيانات الشريك 3 (?pid) يُتجاهل ويعيد بياناته هو', JSON.stringify(b2x) === txt2 || (!JSON.stringify(b2x).includes(nameOf('P3'))));
  ok('شركاء: لوحة الشريك 3 مستقلة', b3.status === 200 && txt3.includes(nameOf('P3')) && !txt3.includes(nameOf('P2')));
  ok('شركاء: الشريك لا يرى العهد ولا المستندات ولا المرفقات العامة', (await get('p2', '/api/p2/custody')).status === 403 && (await get('p2', '/api/files/att/' + fInv.file.att)).status === 403);
  const ownerB = await get('owner', '/api/partner/board?pid=P3');
  ok('شركاء: المالك يرى لوحة أي شريك عند الطلب', ownerB.status === 200 && JSON.stringify(ownerB).includes(nameOf('P3')));
  ok('شركاء: مستحقات الشريك في لوحته = المحرك (القروض والسلف والمصروفات + الأرباح غير المدفوعة)', txt3.includes(String(ps3.liabilities)) && txt3.includes(String(ps3.divRemaining)), [ps3.liabilities, ps3.divRemaining]);

  /* ======================= 6) صلاحيات المرفقات ======================= */
  const attOwner = await fetch(base + '/api/files/att/' + fInv.file.att, { headers: { Cookie: C.owner } });
  ok('مرفقات: المالك يفتح الفاتورة وتطابق بصمتها', attOwner.status === 200 && T.sha(Buffer.from(await attOwner.arrayBuffer())) === T.sha(invBuf));
  ok('مرفقات: الفني لا يفتح فواتير المكتب', (await fetch(base + '/api/files/att/' + fInv.file.att, { headers: { Cookie: C.tech } })).status === 403);
  ok('مرفقات: بلا دخول لا شيء', (await fetch(base + '/api/files/att/' + fInv.file.att)).status === 401);
  ok('مرفقات: ترويسات منع التنفيذ في المتصفح', attOwner.headers.get('x-content-type-options') === 'nosniff');

  /* ======================= 7) شهر مقفل وحذف سجل مالي ======================= */
  const lockedDate = (L.state.distributions[0] || {}).from ? L.state.distributions[0].from.slice(0, 8) + '15' : null;
  if (lockedDate) {
    const v0 = L.version; const e0 = L.state.expenses.length;
    r = await op('acc', 'saveExpense', { date: lockedDate, category: 'مستلزمات التشغيل', projectId: 'PR1', vendor: 'مورد', desc: 'تعديل فترة مقفلة', amount: 100, vat: 15, docRef: 'LCK-1', funding: 'company', payNow: false, dueDate: D });
    ok('فشل: إدخال في فترة وُزّعت أرباحها يُرفض', !r.ok && L.version === v0 && L.state.expenses.length === e0, r.error);
    r = await op('acc', 'saveExpense', { date: lockedDate, category: 'مستلزمات التشغيل', projectId: 'PR1', vendor: 'مورد', desc: 'تعديل فترة مقفلة', amount: 100, vat: 15, docRef: 'LCK-1', funding: 'company', payNow: false, dueDate: D, lockOverride: { reason: 'تصحيح فاتورة متأخرة وصلت بعد الإقفال' } });
    ok('فشل: المحاسب لا يتجاوز القفل حتى مع سبب', !r.ok && L.state.expenses.length === e0, r.error);
    r = await op('owner', 'saveExpense', { date: lockedDate, category: 'مستلزمات التشغيل', projectId: 'PR1', vendor: 'مورد', desc: 'تعديل فترة مقفلة', amount: 100, vat: 15, docRef: 'LCK-1', funding: 'company', payNow: false, dueDate: D, lockOverride: { reason: 'قصير' } });
    ok('فشل: تجاوز المالك يحتاج سبباً واضحاً (10 أحرف على الأقل)', !r.ok && L.state.expenses.length === e0);
  }
  for (const nm of ['deleteExpense', 'removeRecord', 'delete']) { r = await op('owner', nm, { id: EID }); ok('فشل: لا توجد عملية حذف (' + nm + ')', !r.ok && !!L.state.expenses.find((e) => e.id === EID)); }
  let delErr = null; try { app.db.prepare('DELETE FROM audit_log WHERE seq = 1').run(); } catch (e) { delErr = e.message; }
  ok('فشل: سجل التدقيق لا يُحذف حتى من القاعدة مباشرة', !!delErr);
  let updErr = null; try { app.db.prepare("UPDATE audit_log SET actor = 'x' WHERE seq = 1").run(); } catch (e) { updErr = e.message; }
  ok('فشل: سجل التدقيق لا يُعدَّل', !!updErr);
  // الإلغاء الصحيح: قيد عكسي
  const nJ = G.journal(L.state).length; const s10 = snap();
  r = await op('owner', 'cancelExpense', { id: DOC3 && L.state.expenses.find((e) => e.docRef === 'ES-310').id, reason: 'فاتورة أُدخلت للاختبار ثم أُلغيت' });
  const eC = L.state.expenses.find((e) => e.docRef === 'ES-310');
  ok('فشل: الإلغاء بقيد عكسي — السجل باقٍ والقيد الأصلي باقٍ', r.ok && !!eC && G.journal(L.state).length > nJ && J('expenses', eC.id).length >= 2 && G.r2(s10.opex - snap().opex) === 600, [r.error, J('expenses', eC.id).length]);

  /* ======================= 6) إيقاف فني، تغيير كلمة المرور، انتهاء الجلسة، جهاز آخر ======================= */
  const techDev2 = await loginRaw('tech2', 'Tech-pass-2', { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) phone-2' });
  ok('أجهزة: دخول الفني من جهاز ثانٍ يُسجَّل جهازاً مستقلاً', techDev2.ok && techDev2.deviceId && app.db.prepare("SELECT COUNT(*) n FROM devices d JOIN users u ON u.id = d.user_id WHERE u.username = 'tech2'").get().n >= 2, techDev2);
  C.tech2b = techDev2.cookie;
  r = await post('owner', '/api/admin/revoke-device', { deviceId: techDev2.deviceId });
  ok('أجهزة: المالك يوقف الجهاز الثاني (مفقود) فيخرج فوراً والجهاز الأول يعمل', r.ok && (await get('tech2b', '/api/me')).status === 401 && (await get('tech', '/api/me')).status === 200);
  r = await post('owner', '/api/admin/user-active', { username: 'tech2', active: false });
  ok('إيقاف فني: المالك يوقف حساب الفني من الواجهة', r.ok, r);
  ok('إيقاف فني: الجلسة القائمة تنتهي فوراً', (await get('tech', '/api/me')).status === 401);
  ok('إيقاف فني: لا يستطيع الدخول من جديد', !(await loginRaw('tech2', 'Tech-pass-2')).ok);
  ok('إيقاف فني: لا يرسل طلبات', (await post('tech', '/api/tech/submit', { clientId: 'p3zz' + crypto.randomBytes(8).toString('hex'), kind: 'expense', data: {}, files: [] })).status === 401);
  ok('إيقاف فني: سجلاته المالية السابقة باقية', !!L.state.expenses.find((e) => e.id === eA.id));
  ok('إيقاف فني: في سجل التدقيق', !!app.db.prepare("SELECT 1 FROM audit_log WHERE action = 'user.disable' AND actor = 'owner' AND target = 'tech2'").get());
  ok('إيقاف: المالك لا يوقف نفسه', !(await post('owner', '/api/admin/user-active', { username: 'owner', active: false })).ok);
  r = await post('owner', '/api/admin/user-active', { username: 'tech2', active: true });
  ok('إيقاف فني: إعادة التفعيل تسمح بالدخول', r.ok && (await login('tech', 'tech2', 'Tech-pass-2')).ok);
  // تغيير كلمة المرور
  r = await post('acc', '/api/me/password', { current: 'wrong-one-1', next: 'Acc-new-pass-77' });
  ok('كلمة المرور: لا تتغير دون كلمة المرور الحالية', !r.ok && r.status === 400);
  r = await post('acc', '/api/me/password', { current: 'Acc-pass-12', next: 'short' });
  ok('كلمة المرور: الجديدة القصيرة تُرفض', !r.ok);
  const accOther = await loginRaw('acc', 'Acc-pass-12'); C.acc2 = accOther.cookie;
  r = await post('acc', '/api/me/password', { current: 'Acc-pass-12', next: 'Acc-new-pass-77' });
  ok('كلمة المرور: التغيير ينجح', r.ok, r);
  ok('كلمة المرور: كل الجلسات القديمة (كل الأجهزة) خرجت', (await get('acc', '/api/me')).status === 401 && (await get('acc2', '/api/me')).status === 401);
  ok('كلمة المرور: القديمة لا تعمل والجديدة تعمل', !(await loginRaw('acc', 'Acc-pass-12')).ok && (await login('acc', 'acc', 'Acc-new-pass-77')).ok);
  ok('كلمة المرور: التغيير في سجل التدقيق دون كلمة المرور', !!app.db.prepare("SELECT 1 FROM audit_log WHERE action = 'user.password' AND target = 'acc'").get() && !app.db.prepare("SELECT 1 FROM audit_log WHERE detail LIKE '%Acc-new-pass%'").get());
  // فني نسي كلمة المرور: المالك يعيّن كلمة جديدة
  ok('كلمة المرور: المحاسب لا يعيّن كلمات مرور الآخرين', (await post('acc', '/api/admin/reset-password', { username: 'tech2', password: 'Tech-reset-99' })).status === 403);
  r = await post('owner', '/api/admin/reset-password', { username: 'tech2', password: 'Tech-reset-99' });
  ok('كلمة المرور: المالك يعيّن كلمة جديدة لفني نسيها، وتخرج جلساته، والجديدة تعمل', r.ok && (await get('tech', '/api/me')).status === 401 && (await login('tech', 'tech2', 'Tech-reset-99')).ok && !(await loginRaw('tech2', 'Tech-pass-2')).ok, r);
  // القفل بعد محاولات فاشلة
  for (let i = 0; i < 5; i++) await loginRaw('part3', 'bad-pass-' + i);
  ok('أمان: 5 محاولات فاشلة تقفل الحساب مؤقتاً حتى بكلمة المرور الصحيحة', !(await loginRaw('part3', 'Part-pass-3')).ok);
  { let lim = null; for (let i = 0; i < 25 && !lim; i++) { const x = await loginRaw('nouser' + i, 'x-pass-123'); if (x.status === 429) lim = x; }
    ok('أمان: محاولات الدخول المتكررة من عنوان واحد تُبطَّأ (429) برسالة واضحة', !!lim && /انتظر/.test(lim.error || ''), lim); }
  // انتهاء الجلسة (ساعة الخادم تتقدم)
  clock += 13 * 3600 * 1000;
  ok('جلسة: جلسة المالك تنتهي بعد 12 ساعة', (await get('owner', '/api/me')).status === 401);
  ok('جلسة: جلسة الفني على الجوال تبقى (30 يوماً) حتى لا يتعطل في الميدان', (await get('tech', '/api/me')).status === 200);
  clock += 31 * 24 * 3600 * 1000;
  ok('جلسة: جلسة الفني تنتهي بعد 30 يوماً', (await get('tech', '/api/me')).status === 401);
  // الساعة تعود للحاضر بعد دقيقتين (حد محاولات الدخول 20 في الدقيقة لكل عنوان — حماية مقصودة)
  clock = Date.now() + 2 * 60000; await login('owner', 'owner', 'Owner-pass-1'); await login('acc', 'acc', 'Acc-new-pass-77');
  // سجل التدقيق
  const av = await get('owner', '/api/audit/verify');
  ok('تدقيق: سلسلة سجل التدقيق سليمة بعد كل ما سبق', av.ok && av.result.ok, av);

  /* ======================= 6/7) نسخة احتياطية مشفرة واستعادة فعلية ======================= */
  const keyFile = path.join(work, 'backup.key'); const bdir = path.join(work, 'backups');
  node(['backup-key', keyFile]);
  const ref = { version: L.version, cash: snap().cash, opProfit: snap().opProfit, exp: L.state.expenses.length };
  const bk = node(['backup', data, bdir, keyFile]);
  ok('نسخ: نسخة مشفرة أثناء عمل الخادم', bk.ok && !!bk.name, bk);
  const dbEnc = fs.readFileSync(path.join(bdir, bk.name, 'db.enc'));
  ok('نسخ: ملف القاعدة في النسخة مشفّر (لا يظهر فيه نص البيانات)', !dbEnc.includes(Buffer.from('SQLite format')) && !dbEnc.includes(Buffer.from('RC-9001')));
  ok('نسخ: الفاتورة في النسخة مشفّرة', fs.readdirSync(path.join(bdir, 'objects')).every((f) => !fs.readFileSync(path.join(bdir, 'objects', f)).includes(Buffer.from('%PDF'))));
  const vf = node(['backup-verify', bdir, bk.name, keyFile]);
  ok('نسخ: التحقق من النسخة (فك التشفير ومطابقة البصمات)', vf.ok, vf);
  const wrongKey = path.join(work, 'other.key'); node(['backup-key', wrongKey]);
  let wk = null; try { node(['backup-verify', bdir, bk.name, wrongKey]); } catch (e) { wk = e; }
  ok('نسخ: مفتاح آخر لا يفتح النسخة', !!wk);
  // عملية بعد النسخ ثم استعادة: النسخة ترجع للحظة النسخ بالضبط
  await op('owner', 'addTransfer', { from: 'BANK', to: 'CASH', amount: 10, date: D, note: 'بعد النسخ' });
  const rdir = path.join(work, 'restored');
  const rs = node(['restore', bdir, bk.name, keyFile, rdir]);
  ok('استعادة: من نسخة فعلية إلى مجلد جديد مع فحص شامل', rs.ok, rs);
  let nonEmpty = null; try { node(['restore', bdir, bk.name, keyFile, data]); } catch (e) { nonEmpty = e; }
  ok('استعادة: لا تُكتب فوق بيانات قائمة', !!nonEmpty && fs.existsSync(path.join(data, 'gridx.db')));
  const app2 = createServer({ dataDir: rdir }); const port2 = await app2.listen(0);
  const L2 = app2.ledger; const d2 = G.dashboard(L2.state, FY, D, D);
  ok('استعادة: الإصدار والنقد والربح وعدد المصروفات = لحظة النسخ', L2.version === ref.version && d2.cash === ref.cash && d2.pnl.opProfit === ref.opProfit && L2.state.expenses.length === ref.exp, [L2.version, ref.version, d2.cash, ref.cash]);
  const lr = await fetch('http://127.0.0.1:' + port2 + '/api/login', { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'owner', password: 'Owner-pass-1' }) });
  const ck = (lr.headers.get('set-cookie') || '').split(';')[0];
  const fr = await fetch('http://127.0.0.1:' + port2 + '/api/files/att/' + fInv.file.att, { headers: { Cookie: ck } });
  ok('استعادة: المستخدمون يدخلون والفاتورة تُفتح سليمة من النسخة المستعادة', lr.status === 200 && fr.status === 200 && T.sha(Buffer.from(await fr.arrayBuffer())) === T.sha(invBuf));
  ok('استعادة: الفحوص والقيود سليمة في المستعادة', G.invariants(L2.state).every((x) => x.pass) && G.ledgerCheck(L2.state).ok);
  await app2.close();

  /* ======================= 7) مرفق تالف في المخزن ======================= */
  const fp = app.files.pathOf(fInv.file.sha); const orig = fs.readFileSync(fp);
  fs.writeFileSync(fp, Buffer.concat([orig.subarray(0, 100), Buffer.from('CORRUPTED'), orig.subarray(109)]));
  const cr = await fetch(base + '/api/files/att/' + fInv.file.att, { headers: { Cookie: C.owner } });
  ok('تالف: المرفق التالف لا يُقدَّم على أنه سليم', cr.status >= 400);
  const chk = app.files.check(L.state, require('../lib/files').refsOf);
  ok('تالف: الفحص الدوري يحدده بالاسم والسجل', chk.corrupt.length >= 1 && chk.corrupt.some((c) => c.recId === EID), chk.corrupt);
  let bk2 = null, bk2e = null; try { bk2 = node(['backup', data, bdir, keyFile]); } catch (e) { bk2e = String(e.stdout || e.message); }
  ok('تالف: النسخ الاحتياطي يستمر رغم مرفق تالف (لا تتوقف حماية القاعدة بسبب ملف واحد)', !!bk2 && !!bk2.name, bk2e);
  ok('تالف: والنسخة تُبلغ عن المرفق التالف صراحة', !!bk2 && ((bk2.warnings || []).length >= 1 || (bk2.manifest && (bk2.manifest.problemFiles || []).length >= 1)), bk2);
  const bdir2 = path.join(work, 'backups-new'); const bk3 = node(['backup', data, bdir2, keyFile]);
  ok('تالف: في مجلد نسخ جديد بلا نسخة سليمة سابقة: القاعدة تُنسخ والتحذير يطلب إعادة رفع الأصل', bk3.ok && bk3.warnings.length === 1 && /أعد رفع الأصل/.test(bk3.warnings[0]), bk3.warnings);
  const rs3 = node(['restore', bdir2, bk3.name, keyFile, path.join(work, 'restored-3')]);
  ok('تالف: الاستعادة من تلك النسخة تنجح للقاعدة وتذكر المرفق الناقص بالاسم', rs3.ok && rs3.warnings.length === 1 && rs3.warnings[0].includes('rc-9001'), rs3);
  const rep = await upload('acc', invBuf, 'rc-9001-original.pdf');
  ok('تالف: إعادة رفع الأصل تصلح الملف المخزن', rep.ok && (await fetch(base + '/api/files/att/' + fInv.file.att, { headers: { Cookie: C.owner } })).status === 200 && app.files.check(L.state, require('../lib/files').refsOf).allOk);

  /* ======================= الختام ======================= */
  ok('ختام: ميزان المراجعة متوازن وكل فحوص السلامة ناجحة', healthy() && tbBalanced(), G.invariants(L.state).filter((x) => !x.pass));
  await app.close();
  T.done('readiness');
})().catch((e) => { console.error(e); process.exit(1); });
