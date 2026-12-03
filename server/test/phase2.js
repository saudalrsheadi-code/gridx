'use strict';
// المرحلة الثانية — اختبارات القبول الـ15 على بيانات تجريبية، عبر الخادم الفعلي (HTTP) وبالتحقق من:
// البيانات المخزنة، ومصدرها (من سجّلها وبأي دور)، والقيود المحاسبية الناتجة من المحرك — لا من الأرقام المعروضة فقط.
const fs = require('fs'), path = require('path'), crypto = require('crypto'); const { execFileSync } = require('child_process');
const T = require('./helpers'); const { ok } = T; const { createServer } = require('../server');
const CLI = path.join(__dirname, '..', 'cli.js');
const GXA = require(path.join(T.SRC, 'analytics.js'));
(async () => {
  const work = T.tmpDir('p2'); const fx = T.demoBackupFile(work); const data = path.join(work, 'data');
  execFileSync(process.execPath, ['--no-warnings', CLI, 'import', fx.file, data]);
  const add = (u, r, pw, extra) => execFileSync(process.execPath, ['--no-warnings', CLI, 'add-user', data, u, r].concat(extra || []), { env: Object.assign({}, process.env, { GRIDX_PASSWORD: pw }) });
  add('owner', 'owner', 'Owner-pass-1', ['--name', 'المالك']); add('acc', 'accountant', 'Acc-pass-12', ['--name', 'المحاسب']);
  add('part2', 'partner', 'Part-pass-1', ['--partner', 'P2']); add('part3', 'partner', 'Part-pass-3', ['--partner', 'P3']); add('tech', 'technician', 'Tech-pass-1', ['--tech', 'T1']);
  const app = createServer({ dataDir: data }); const port = await app.listen(0); const base = 'http://127.0.0.1:' + port;
  const G = app.E.G; const L = app.ledger; const S0 = G.clone(L.state); const D = G.todayISO();
  const login = async (u, p) => { const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) }); return r.headers.get('set-cookie').split(';')[0]; };
  const C = { owner: await login('owner', 'Owner-pass-1'), acc: await login('acc', 'Acc-pass-12'), p2: await login('part2', 'Part-pass-1'), p3: await login('part3', 'Part-pass-3'), tech: await login('tech', 'Tech-pass-1') };
  const get = (who, u) => fetch(base + u, { headers: { Cookie: C[who] } }).then(async (r) => Object.assign({ status: r.status }, await r.json().catch(() => ({}))));
  const post = (who, u, b) => fetch(base + u, { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': 'application/json', Cookie: C[who] }, body: JSON.stringify(b || {}) }).then(async (r) => Object.assign({ status: r.status }, await r.json().catch(() => ({}))));
  const key = () => 'p2-' + crypto.randomBytes(9).toString('hex');
  const replay = []; // كل عملية ناجحة: لإعادة تشغيلها على المحرك مباشرة في الاختبار 15
  const VP = require('../lib/vatpolicy'); // المرحلة الرابعة: إعادة التشغيل على المحرك تستخدم الحمولة بعد سياسة الضريبة كما سجّلها الخادم
  const op = async (who, name, payload, extra) => { const r = await post(who, '/api/op', Object.assign({ key: key(), op: name, payload }, extra || {})); if (r.ok) replay.push([name, name === 'saveExpense' && (payload.docClass || payload.vat > 0) ? VP.apply(payload, { docClass: payload.docClass, vendorVatNo: payload.vendorVatNo, hasDoc: !!payload.receipt, vatRegistered: true }).payload : payload, who === 'acc' ? 'accountant' : 'manager']); return r; };
  const upload = async (who, buf, name, type) => { const sha = T.sha(buf); const r = await fetch(base + '/api/files', { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': type || 'application/pdf', 'X-File-Sha': sha, 'X-File-Name': encodeURIComponent(name), Cookie: C[who] }, body: buf }); return (await r.json()).file; };
  const J = (coll, id) => G.journal(L.state).filter((j) => j.src && j.src.coll === coll && j.src.id === id);
  const lines = (js) => { const o = {}; js.forEach((j) => j.lines.forEach((l) => { o[l.acc] = G.r2((o[l.acc] || 0) + l.dr - l.cr); })); return o; };
  const inv = () => G.invariants(L.state).every((x) => x.pass) && G.ledgerCheck(L.state).ok;

  /* ---------- 1) تسجيل إيراد ومصروف ---------- */
  let r = await op('owner', 'saveExtract', { projectId: 'PR1', workValue: 10000, discounts: 0, retentions: 0, vatRate: 15, periodFrom: D.slice(0, 8) + '01', periodTo: D, date: D }); const xId = r.id;
  await op('owner', 'setExtractStatus', { id: xId, status: 'submitted', date: D }); r = await op('owner', 'setExtractStatus', { id: xId, status: 'approved', date: D });
  const jx = lines(J('extracts', xId));
  ok('1) إيراد: مستخلص معتمد بقيد: مدين المستحق 11,500 / دائن الإيراد 10,000 والضريبة 1,500', r.ok && jx['1210'] === 11500 && jx['4100'] === -10000 && jx['2210'] === -1500, jx);
  r = await op('owner', 'saveExpense', { date: D, category: 'مستلزمات التشغيل', projectId: 'PR1', vendor: 'مورد المرحلة الثانية', desc: 'نهايات كابلات للمشروع', amount: 2000, vat: 300, docRef: 'P2-INV-1', funding: 'company', payNow: true, accountId: 'BANK', method: 'تحويل بنكي', docClass: 'tax_invoice', vendorVatNo: '300000000000003', receipt: await upload('owner', T.invoicePdf({ vendor: 'P2 vendor', no: 'P2-INV-1', date: D, amount: 2000, vat: 300 }), 'p2-inv-1.pdf') });
  const eId = r.id; const je = lines(J('expenses', eId)); const pay = L.state.payments.find((p) => p.expenseId === eId); const jp = lines(J('payments', pay && pay.id));
  ok('1) مصروف: قيد الفاتورة (مصروف 2,000 + ضريبة مدخلة 300 / مورد 2,300) وقيد السداد من البنك', je['5100'] === 2000 && je['1310'] === 300 && je['2110'] === -2300 && jp['2110'] === 2300 && jp['1110'] === -2300, [je, jp]);
  ok('1) المصدر: العمليتان في سجل التدقيق باسم المالك', app.db.prepare("SELECT COUNT(*) n FROM audit_log WHERE actor = 'owner' AND action IN ('op.saveExtract','op.saveExpense') AND result = 'ok'").get().n === 2);

  /* ---------- 2) رفع فاتورة وتصنيفها ---------- */
  const v0 = L.version, n0 = L.state.expenses.length;
  const pdf1 = T.invoicePdf({ vendor: 'Al Noor Fuel Station', no: 'FS-2201', date: D, amount: 400, vat: 60, desc: 'Diesel fuel for service truck' });
  const f1 = await upload('acc', pdf1, 'fuel-invoice.pdf');
  r = await post('acc', '/api/docs', { att: f1.att }); const d1 = r.doc;
  ok('2) المستند استُقبل واستُخرجت حقوله (المورد، الرقم، التاريخ، المبلغ، الضريبة، الإجمالي)', r.ok && d1.fields.vendor.value === 'Al Noor Fuel Station' && d1.fields.invoiceNo.value === 'FS-2201' && d1.fields.amount.value === 400 && d1.fields.vat.value === 60 && d1.fields.total.value === 460 && d1.fields.date.value === D, d1 && d1.fields);
  ok('2) نوع المستند: فاتورة ضريبية من مورد', d1.doc_kind === 'tax_invoice');
  ok('2) التصنيف المقترح: الوقود، ومربوط بالمركبة', d1.suggestion.op === 'saveExpense' && d1.suggestion.payload.category === 'الوقود' && d1.suggestion.dims.vehicle === 'V1', d1.suggestion);
  ok('2) الحقول تميّز المستخرج من المقترح', d1.fields.amount.source === 'extracted' && d1.status === 'suggested');
  ok('2) الاقتراح لا يسجّل أي قيد: لا عملية ولا تغيير إصدار', L.version === v0 && L.state.expenses.length === n0);
  const f1b = await upload('owner', pdf1, 'fuel-invoice-again.pdf'); const d1b = (await post('owner', '/api/docs', { att: f1b.att })).doc;
  ok('2) كشف التكرار: الملف نفسه مرة ثانية يُعلَّم مكرراً', d1b.checks.some((c) => c.code === 'dup_file'));

  /* ---------- 3) اعتماد عملية مالية ---------- */
  r = await post('acc', '/api/docs/' + d1.id + '/approve', { baseVersion: L.version });
  const e1 = L.state.expenses.find((e) => e.id === r.id);
  ok('3) الاعتماد البشري يسجل المصروف بالمحرك', r.ok && !!e1 && e1.amount === 400 && e1.vat === 60 && e1.category === 'الوقود' && e1.docRef === 'FS-2201', r);
  ok('3) القيد الناتج: مصروف 400 + ضريبة مدخلة 60 / مورد 460', (() => { const x = lines(J('expenses', e1.id)); return x['5100'] === 400 && x['1310'] === 60 && x['2110'] === -460; })());
  ok('3) الفاتورة مرفقة بالسجل ومحفوظة في الخادم', e1.receipt && e1.receipt.sha === T.sha(pdf1) && !!app.db.prepare('SELECT 1 FROM doc_files WHERE rec_id = ? AND sha = ?').get(e1.id, T.sha(pdf1)));
  ok('3) المستند «مسجل» ومربوط بالسجل الناتج', r.doc.status === 'posted' && r.doc.posted_rec_id === e1.id);
  ok('3) سجل التدقيق: من اعتمد وماذا اقترح النظام', !!app.db.prepare("SELECT 1 FROM audit_log WHERE action = 'doc.approve' AND actor = 'acc' AND target = ?").get(d1.id) && !!app.db.prepare("SELECT 1 FROM audit_log WHERE action = 'op.saveExpense' AND actor = 'acc' AND result = 'ok'").get());
  ok('3) المصروف مربوط بالمركبة (بُعد تشغيلي)', app.db.prepare("SELECT v.code FROM doc_dimensions d JOIN dimension_values v ON v.id = d.value_id WHERE d.coll = 'expenses' AND d.rec_id = ? AND d.dim_type = 'vehicle'").get(e1.id).code === 'V1');
  r = await post('owner', '/api/docs/' + d1b.id + '/approve', { baseVersion: L.version });
  ok('3) المكرر لا يُعتمد دون تأكيد وسبب', !r.ok && L.state.expenses.filter((e) => e.docRef === 'FS-2201').length === 1);
  r = await post('acc', '/api/docs/' + d1.id + '/approve', { baseVersion: L.version });
  ok('3) المستند المسجل لا يُسجل مرة ثانية', !r.ok && L.state.expenses.filter((e) => e.docRef === 'FS-2201').length === 1);
  replay.push(['saveExpense', Object.assign({}, (await get('acc', '/api/docs/' + d1.id)).doc.suggestion.payload), 'accountant']);

  /* ---------- 4) رفض عملية وتصحيحها ---------- */
  const sub = (desc, total) => post('tech', '/api/tech/submit', { clientId: 'p2' + crypto.randomBytes(10).toString('hex'), kind: 'expense', data: { category: 'الأدوات والمعدات', total, withVat: true, desc, projectId: 'PR1', date: D }, files: [] });
  const t1 = await sub('مفك — مبلغ خاطئ', 920);
  r = await op('acc', 'rejectExpense', { id: t1.recordId, reason: 'المبلغ لا يطابق الإيصال (92 وليس 920)' });
  const rej = L.state.expenses.find((e) => e.id === t1.recordId);
  ok('4) الرفض بسبب: الطلب «مرفوض» ولم يُحذف ولا قيد له', r.ok && rej.status === 'rejected' && !!rej.rejectReason && J('expenses', rej.id).length === 0);
  const t2 = await sub('مفك — المبلغ الصحيح', 92);
  r = await op('acc', 'approveExpense', { id: t2.recordId });
  ok('4) الطلب المصحح يُعتمد ويُخصم من العهدة', r.ok && L.state.payments.some((p) => p.expenseId === t2.recordId && p.accountId === 'CUST' && p.amount === 92));
  const pdfBad = T.invoicePdf({ vendor: 'Gulf Tools Trading', no: 'GT-77', date: D, amount: 500, vat: 50, desc: 'Insulation tester' });
  const dBad = (await post('owner', '/api/docs', { att: (await upload('owner', pdfBad, 'tools.pdf')).att })).doc;
  ok('4) مراجعة الضريبة: 50 على 500 لا تساوي 15%', dBad.checks.some((c) => c.code === 'vat_rate'), dBad.checks);
  r = await post('owner', '/api/docs/' + dBad.id + '/update', { payload: { vat: 75 } });
  ok('4) التصحيح البشري يُعلَّم بمصدره ويزول التنبيه', r.ok && r.doc.fields.vat.source === 'user' && !r.doc.checks.some((c) => c.code === 'vat_rate'));
  r = await post('owner', '/api/docs/' + dBad.id + '/reject', { reason: 'المورد سيصدر فاتورة مصححة' });
  ok('4) رفض المستند: يبقى بسجله وسببه ولا يُسجَّل', r.ok && r.doc.status === 'rejected' && !L.state.expenses.some((e) => e.docRef === 'GT-77'));
  ok('4) تاريخ المستند (استقبال، تعديل، رفض) لا يُحذف', (await get('owner', '/api/docs/' + dBad.id)).events.map((e) => e.action).join(',') === 'received,suggested,edited,rejected');
  let delErr = null; try { app.db.prepare('DELETE FROM fin_docs WHERE id = ?').run(dBad.id); } catch (e) { delErr = e.message; }
  ok('4) لا حذف للمستندات من القاعدة', /no delete/.test(delErr || ''));

  /* ---------- 5) تحصيل جزئي ---------- */
  const xc = () => G.extractCalc(L.state, L.state.extracts.find((x) => x.id === xId));
  const before = xc();
  const adv = T.invoicePdf({ lines: ['Saudi Electricity Company', 'Payment Advice', 'Date: ' + D, 'Reference: SEC-PA-5521', 'Total: 4,000.00'] });
  const dA = (await post('acc', '/api/docs', { att: (await upload('acc', adv, 'payment-advice.pdf')).att })).doc;
  ok('5) إشعار الدفع يُصنَّف إيراداً (تحصيل من العميل)', dA.doc_kind === 'payment_advice' && dA.suggestion.op === 'addCollection' && dA.suggestion.payload.amount === 4000);
  ok('5) لا يُعتمد قبل تحديد المستخلص', !(await post('acc', '/api/docs/' + dA.id + '/approve', { baseVersion: L.version })).ok);
  await post('acc', '/api/docs/' + dA.id + '/update', { payload: { extractId: xId } });
  r = await post('acc', '/api/docs/' + dA.id + '/approve', { baseVersion: L.version });
 const col = L.state.collections.find((c) => c.id === r.id) || {}; const after = xc();
  ok('5) تحصيل جزئي 4,000 من 11,500 والمتبقي 7,500', r.ok && col.amount === 4000 && G.r2(before.collectLimit - after.collectLimit) === 4000 && after.collectLimit === 7500, [before.collectLimit, after.collectLimit]);
  ok('5) قيد التحصيل: مدين البنك / دائن المستحق على العميل', (() => { const x = lines(J('collections', col.id)); return x['1110'] === 4000 && x['1210'] === -4000; })());
  replay.push(['addCollection', Object.assign({}, (await get('acc', '/api/docs/' + dA.id)).doc.suggestion.payload, { amount: 4000 }), 'accountant']);

  /* ---------- 6) تسوية عهدة فني ---------- */
  r = await op('owner', 'addTransfer', { from: 'BANK', to: 'CUST', amount: 1000, date: D, note: 'عهدة للفني' }, { requireCustodian: true });
  ok('6) عهدة بلا تحديد الفني المستلم تُرفض', !r.ok && r.field === 'technician');
  replay.pop();
  const cu0 = (await get('owner', '/api/p2/custody')).technicians.find((t) => t.id === 'T1');
  r = await op('owner', 'addTransfer', { from: 'BANK', to: 'CUST', amount: 1000, date: D, note: 'عهدة للفني' }, { dims: { technician: 'T1' }, requireCustodian: true });
  const trId = r.id;
  ok('6) صرف عهدة للفني T1 مربوط به', r.ok && !!trId && app.db.prepare("SELECT 1 FROM doc_dimensions WHERE coll = 'transfers' AND rec_id = ? AND dim_type = 'technician'").get(trId));
  const t3 = await sub('أسلاك للعهدة', 345); await op('acc', 'approveExpense', { id: t3.recordId });
  let cu = (await get('owner', '/api/p2/custody')).technicians.find((t) => t.id === 'T1');
  ok('6) قبل أول عهدة منسوبة لا يُحمَّل الفني صرفاً قديماً', !cu0.tracked && cu0.balance === 0 && cu0.spent === 0, cu0);
  ok('6) عهدة T1 منذ بدء المتابعة: المستلم 1,000، والمصروف بمستندات معتمدة 92 + 345 (اليوم نفسه)', cu.tracked && cu.received === 1000 && cu.spent === 437, cu);
  const back = cu.balance;
  r = await op('acc', 'addTransfer', { from: 'CUST', to: 'CASH', amount: back, date: D, note: 'رد باقي العهدة' }, { dims: { technician: 'T1' } });
  const cuAll = await get('owner', '/api/p2/custody'); cu = cuAll.technicians.find((t) => t.id === 'T1');
  ok('6) رد الباقي ⇒ عهدة T1 مسواة (الرصيد صفر)', r.ok && cu.balance === 0 && cu.settled, cu);
  ok('6) مطابقة: أرصدة الفنيين + غير المنسوب = رصيد حساب العهدة في الدفاتر', cuAll.reconciled, [cuAll.book, cuAll.unassigned]);
  ok('6) القيد: تحويل داخلي لا يغيّر النقد الإجمالي ولا الربح', (() => { const x = lines(J('transfers', trId)); return x['1110'] === 0; })());

  /* ---------- 7) ربط مصروف بمشروع ---------- */
  const from = L.state.settings.fiscalYearStart || D.slice(0, 4) + '-01-01';
  const pc0 = GXA.projectCost(L.state, from, D).projects.find((p) => p.id === 'PR2');
  r = await op('owner', 'saveExpense', { date: D, category: 'مستلزمات التشغيل', projectId: 'PR2', vendor: 'مورد مشروع 2', desc: 'مواد للمشروع 2', amount: 700, vat: 105, docRef: 'P2-PR2-1', funding: 'company', payNow: false, dueDate: D, docClass: 'tax_invoice', vendorVatNo: '300000000000003', receipt: await upload('owner', T.invoicePdf({ vendor: 'PR2 vendor', no: 'P2-PR2-1', date: D, amount: 700, vat: 105 }), 'p2-pr2-1.pdf') });
  const pc1 = GXA.projectCost(L.state, from, D).projects.find((p) => p.id === 'PR2');
  ok('7) المصروف مربوط بالمشروع في القيد (بند المصروف يحمل المشروع)', J('expenses', r.id).some((j) => j.lines.some((l) => l.acc === '5100' && (l.project === 'PR2' || l.projectId === 'PR2'))));
  ok('7) تكلفة المشروع زادت بالمبلغ قبل الضريبة فقط (700)', G.r2(pc1.direct - pc0.direct) === 700, [pc0.direct, pc1.direct]);

  /* ---------- 8) ربح المشروع ---------- */
  const pcAll = GXA.projectCost(L.state, from, D); const pr1 = pcAll.projects.find((p) => p.id === 'PR1');
  const pr1Before = GXA.projectCost(S0, from, D).projects.find((p) => p.id === 'PR1');
  ok('8) ربح المشروع = إيراده − مصروفاته المباشرة', G.r2(pr1.revenue - pr1.direct) === pr1.contribution, pr1);
  ok('8) أثر عمليات الاختبار على PR1: الإيراد +10,000 والمباشر +2,000 + طلبات الفني بإجماليها 92 + 345 (اعتُمدت دون تصنيف فاتورة ضريبية فلا ضريبة مخصومة — المرحلة الرابعة)', G.r2(pr1.revenue - pr1Before.revenue) === 10000 && G.r2(pr1.direct - pr1Before.direct) === G.r2(2000 + 92 + 345), [pr1.revenue - pr1Before.revenue, pr1.direct - pr1Before.direct]);
  ok('8) مجموع نتائج المشاريع يطابق الربح التشغيلي في قائمة الدخل', pcAll.reconciled.all, pcAll.reconciled);

  /* ---------- 9) مستحقات الشريك ---------- */
  const b2 = await get('p2', '/api/partner/board'); const ps2 = G.partnerSummary(L.state, 'P2');
  ok('9) لوحة الشريك P2 = حسابات المحرك (المساهمة، الإضافي، حصة الأرباح، المستلم، المستحق)', b2.ok && b2.contributed === G.r2(ps2.original + ps2.additional) && b2.profitShare === ps2.divAccrued && b2.received === ps2.divPaid && b2.dividendsDue === ps2.divRemaining && b2.owedToPartner === ps2.liabilities, b2);
  const ob = G.partnerObligations(L.state).filter((o) => o.partnerId === 'P2' && o.remaining > 0);
  ok('9) مستحقات P2 المفتوحة مطابقة لالتزامات الشركاء في المحرك', b2.obligations.length === ob.length && G.r2(b2.obligations.reduce((a, o) => a + o.remaining, 0)) === G.r2(ob.reduce((a, o) => a + o.remaining, 0)));

  /* ---------- 10) تقارير المالك والشريك ---------- */
  const sm = await get('owner', '/api/summary'); const dsh = G.dashboard(L.state, from, D, D);
  ok('10) ملخص المالك من الخادم = لوحة المحرك (النقد، الإيراد، المصروف، الربح)', sm.cash === dsh.cash && sm.revenue === dsh.pnl.revenue && sm.opProfit === dsh.pnl.opProfit);
  ok('10) ملخص الشركة في لوحة الشريك مطابق', b2.company.revenue === dsh.pnl.revenue && b2.company.opProfit === dsh.pnl.opProfit && b2.company.expenses === dsh.pnl.opex);
  const others = L.state.partners.filter((p) => p.id !== 'P2');
  const raw2 = JSON.stringify(b2);
  ok('10) لوحة الشريك لا تحوي أسماء أو معرّفات الشركاء الآخرين', others.every((p) => !raw2.includes(p.name) && !raw2.includes('"' + p.id + '"')), others.filter((p) => raw2.includes(p.name)).map((p) => p.name));
  const b2x = await get('p2', '/api/partner/board?pid=P3');
  ok('10) الشريك لا يستطيع طلب لوحة شريك آخر', b2x.partner.id === 'P2');
  const b3 = await get('p3', '/api/partner/board');
  ok('10) كل شريك يرى حسابه فقط', b3.partner.id === 'P3' && !JSON.stringify(b3).includes(L.state.partners.find((p) => p.id === 'P2').name));
  const apv = await get('owner', '/api/p2/approvals');
  ok('10) قائمة ما ينتظر الاعتماد (طلبات، مسودات، مستندات)', apv.ok && apv.documents.count >= 1 && typeof apv.expenses.count === 'number');

  /* ---------- 11) التزامن بين الأجهزة ---------- */
  const hv = (await get('acc', '/api/health')).version;
  r = await op('owner', 'addCategory', { name: 'فئة المرحلة الثانية' });
  const st = await get('acc', '/api/state');
  ok('11) جهاز آخر يرى الإصدار الجديد والتغيير نفسه', st.version === hv + 1 && st.state.settings.categories.includes('فئة المرحلة الثانية'));
  r = await post('acc', '/api/op', { key: key(), op: 'addCategory', payload: { name: 'من شاشة قديمة' }, baseVersion: hv });
  ok('11) كتابة على إصدار قديم تُرفض (لا كتابة فوق عمل جهاز آخر)', r.stale && r.status === 409 && !L.state.settings.categories.includes('من شاشة قديمة'));

  /* ---------- 12) انقطاع ثم مزامنة ---------- */
  const k12 = key(); const body12 = { key: k12, op: 'saveExpense', payload: { date: D, category: 'مصروفات أخرى', vendor: 'مورد الانقطاع', desc: 'أُرسل وانقطع الرد', amount: 150, vat: 22.5, docRef: 'OFF-12', funding: 'company', payNow: true, accountId: 'CASH', method: 'نقداً', docClass: 'receipt' } };
  const a12 = await post('owner', '/api/op', body12); const b12 = await post('owner', '/api/op', body12);
  ok('12) إعادة إرسال الطلب نفسه بعد انقطاع الرد لا تكرره', a12.ok && b12.ok && b12.replay && L.state.expenses.filter((e) => e.docRef === 'OFF-12').length === 1);
  replay.push(['saveExpense', VP.apply(body12.payload, { docClass: 'receipt', hasDoc: false, vatRegistered: true }).payload, 'manager']);
  const tcid = 'p2' + crypto.randomBytes(10).toString('hex'); const tb = { clientId: tcid, kind: 'expense', data: { category: 'الأدوات والمعدات', total: 115, withVat: true, desc: 'شريط عازل — أُرسل من الجوال بعد عودة الشبكة', projectId: 'PR1', date: D }, files: [] };
  const s1 = await post('tech', '/api/tech/submit', tb); const s2 = await post('tech', '/api/tech/submit', tb);
  ok('12) صندوق إرسال الفني: الطلب نفسه مرتين ⇒ سجل واحد', s1.recordId && s2.recordId === s1.recordId && L.state.expenses.filter((e) => e.id === s1.recordId).length === 1);

  /* ---------- 13) الصلاحيات ---------- */
  const M = [
    ['الشريك لا ينفذ عمليات', await post('p2', '/api/op', { key: key(), op: 'addCategory', payload: { name: 'x' } }), 403],
    ['الشريك لا يقرأ البيانات الكاملة', await get('p2', '/api/state'), 403],
    ['الشريك لا يرى المستندات', await get('p2', '/api/docs'), 403],
    ['الشريك لا يرى العهد', await get('p2', '/api/p2/custody'), 403],
    ['الفني لا يقرأ البيانات الكاملة', await get('tech', '/api/state'), 403],
    ['الفني لا يرى قائمة المستندات', await get('tech', '/api/docs'), 403],
    ['الفني لا يعتمد مستنداً', await post('tech', '/api/docs/' + dA.id + '/approve', {}), 403],
    ['الفني لا ينفذ عمليات مالية', await post('tech', '/api/op', { key: key(), op: 'addCategory', payload: { name: 'x' } }), 403],
    ['المحاسب لا يعتمد مساهمة شريك (صلاحية المدير في المحرك)', await post('acc', '/api/op', { key: key(), op: 'approveContribution', payload: { id: 'CTR-K1' } }), 403],
    ['المحاسب لا يدير المستخدمين', await get('acc', '/api/admin/users'), 403],
    ['بلا دخول لا شيء', await fetch(base + '/api/p2/custody').then((x) => ({ status: x.status })), 401]
  ];
  M.forEach(([n, x, s]) => ok('13) ' + n, x.status === s, x.status));
  const td = (await post('tech', '/api/docs', { att: (await upload('tech', T.invoicePdf({ vendor: 'Field Shop', no: 'FLD-9', date: D, amount: 40, vat: 6 }), 'field.pdf')).att })).doc;
  ok('13) الفني يرفع مستنداً (يصل للمراجعة) دون أن يرى تفاصيله', td && td.id && Object.keys(td).join(',') === 'id,status');
  const tdFull = (await get('owner', '/api/docs/' + td.id)).doc;
  ok('13) مستند الفني يُنسب إليه تلقائياً', tdFull.suggestion.dims.technician === 'T1');
  ok('13) كل محاولة مرفوضة مسجلة في التدقيق', app.db.prepare("SELECT COUNT(*) n FROM audit_log WHERE result LIKE 'denied%'").get().n >= 8);

  /* ---------- 14) النسخ الاحتياطي والاستعادة ---------- */
  const bdir = path.join(work, 'backups'); const kf = path.join(work, 'backup.key');
  execFileSync(process.execPath, ['--no-warnings', CLI, 'backup-key', kf]);
  const bk = JSON.parse(execFileSync(process.execPath, ['--no-warnings', CLI, 'backup', data, bdir, kf]).toString());
  const rdir = path.join(work, 'restored');
  const rs = JSON.parse(execFileSync(process.execPath, ['--no-warnings', CLI, 'restore', bdir, bk.name, kf, rdir]).toString());
  ok('14) نسخة مشفرة ثم استعادة إلى مجلد جديد تجتاز كل الفحوص', bk.ok && rs.ok, rs.problems);
  const app2 = createServer({ dataDir: rdir });
  ok('14) البيانات المستعادة = الحالية (الإصدار والقيود)', app2.ledger.version === L.version && JSON.stringify(G.trialBalance(app2.ledger.state)) === JSON.stringify(G.trialBalance(L.state)));
  const cnt = (db, t) => db.prepare('SELECT COUNT(*) n FROM ' + t).get().n;
  ok('14) المستندات الواردة وروابط العهد والمركبة مستعادة', ['fin_docs', 'fin_doc_events', 'doc_dimensions'].every((t) => cnt(app2.db, t) === cnt(app.db, t) && cnt(app.db, t) > 0));
  ok('14) عهدة الفني بعد الاستعادة مطابقة', JSON.stringify(require('../lib/p2').custody(G, app2.db, app2.ledger.state, D).technicians) === JSON.stringify(require('../lib/p2').custody(G, app.db, L.state, D).technicians));
  await app2.close();

  /* ---------- 15) المحرك يطابق البيانات الناتجة ---------- */
  ok('15) كل القيود متوازنة وفحوص السلامة الـ' + G.invariants(L.state).length + ' ناجحة', inv(), G.invariants(L.state).filter((x) => !x.pass));
  // إعادة تشغيل العمليات نفسها على المحرك مباشرة (بلا خادم) من الحالة الأولى ومقارنة الأرقام
  let SR = G.clone(S0); const fails = [];
  const idMap = {}; // معرفات السجلات تختلف بين التشغيلين: تُترجم
  for (const [name, p0, role] of replay) {
    if (name === 'approveExpense' || name === 'rejectExpense') continue; // قرارات على طلبات الفني: أثرها محسوب أدناه
    const p = JSON.parse(JSON.stringify(p0)); ['id', 'extractId'].forEach((k) => { if (p[k] && idMap[p[k]]) p[k] = idMap[p[k]]; });
    const before2 = new Set((SR.extracts || []).map((x) => x.id));
    const rr = G.run(SR, name, p, { role }); if (!rr.ok) { fails.push(name + ': ' + rr.error); continue; }
    if (name === 'saveExtract') { const nx = rr.state.extracts.find((x) => !before2.has(x.id)); idMap[xId] = nx.id; }
    SR = rr.state;
  }
  // طلبات الفني (من بوابة الفني) تُعاد كما سُجلت في الخادم
  const techRecs = L.state.expenses.filter((e) => e.submittedBy && !S0.expenses.some((x) => x.id === e.id));
  ok('15) كل العمليات أُعيد تشغيلها على المحرك دون خطأ', !fails.length, fails);
  const sumBy = (st, f) => G.r2((st.expenses || []).filter(f).reduce((a, e) => a + e.amount + e.vat, 0));
  const techDelta = G.r2(techRecs.filter((e) => e.status === 'approved').reduce((a, e) => a + e.amount, 0));
  const pS = G.pnl(L.state, from, D), pR = G.pnl(SR, from, D);
  ok('15) الإيراد من الخادم = الإيراد من إعادة التشغيل المباشر على المحرك', pS.revenue === pR.revenue, [pS.revenue, pR.revenue]);
  ok('15) المصروفات من الخادم = إعادة التشغيل + طلبات الفني المعتمدة', G.r2(pS.opex - pR.opex) === techDelta, [pS.opex, pR.opex, techDelta]);
  const dS = G.dashboard(L.state, from, D, D);
  ok('15) النقد في الخادم = النقد المرجعي + أثر العمليات المسجلة فقط', dS.cash === G.r2(G.dashboard(S0, from, D, D).cash + 4000 - 2300 - 172.5 - G.r2(techRecs.filter((e) => e.status === 'approved' && L.state.payments.some((p) => p.expenseId === e.id)).reduce((a, e) => a + e.amount + e.vat, 0)) + 0), [dS.cash]);
  ok('15) الأرقام المرجعية للبيانات التجريبية الأصلية ما زالت كما هي', G.dashboard(S0, from, D, D).cash === 299223.54 && G.pnl(S0, from, D).opProfit === 122793.96);
  ok('15) لا سجل مالي حُذف: كل سجلات البداية موجودة', ['expenses', 'extracts', 'collections', 'payments', 'contributions', 'settlements', 'transfers'].every((k) => (S0[k] || []).every((x) => L.state[k].some((y) => y.id === x.id))));
  ok('15) سجل التدقيق متسلسل وسليم', require('../lib/audit').verify(app.db).ok);
  await app.close();
  T.done('phase2');
})().catch((e) => { console.error(e); process.exit(1); });
