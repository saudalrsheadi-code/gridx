'use strict';
// المرحلة الرابعة — سياسة مستندات المصروفات وضريبة المدخلات، الإقفال الشهري، المدير المالي (المطابقة والمتابعة والملخص اليومي)،
// منع التكرار، الصلاحيات، والنسخ والاستعادة للجداول الجديدة. عبر الخادم الفعلي (HTTP) على بيانات تجريبية فقط.
const fs = require('fs'), path = require('path'), crypto = require('crypto'); const { execFileSync } = require('child_process');
const T = require('./helpers'); const { ok } = T; const { createServer } = require('../server');
const CLI = path.join(__dirname, '..', 'cli.js');
const node = (args, env) => JSON.parse(execFileSync(process.execPath, ['--no-warnings', CLI].concat(args), { env: Object.assign({}, process.env, env || {}) }).toString() || '{}');
(async () => {
  const work = T.tmpDir('p4'); const fx = T.demoBackupFile(work); const data = path.join(work, 'data');
  execFileSync(process.execPath, ['--no-warnings', CLI, 'import', fx.file, data]);
  const add = (u, r, pw, extra) => execFileSync(process.execPath, ['--no-warnings', CLI, 'add-user', data, u, r].concat(extra || []), { env: Object.assign({}, process.env, { GRIDX_PASSWORD: pw }) });
  add('owner', 'owner', 'Owner-pass-1'); add('acc', 'accountant', 'Acc-pass-12'); add('part', 'partner', 'Part-pass-2', ['--partner', 'P2']); add('tech', 'technician', 'Tech-pass-2', ['--tech', 'T2']);
  const app = createServer({ dataDir: data }); const port = await app.listen(0); const base = 'http://127.0.0.1:' + port;
  const G = app.E.G; const L = app.ledger; const D = G.todayISO(); const db = app.db;
  const raw = (u, o) => fetch(base + u, o).then(async (r) => Object.assign({ status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0] }, await r.json().catch(() => ({}))));
  const C = {};
  for (const [w, u, p] of [['owner', 'owner', 'Owner-pass-1'], ['acc', 'acc', 'Acc-pass-12'], ['part', 'part', 'Part-pass-2'], ['tech', 'tech', 'Tech-pass-2']]) {
    const r = await raw('/api/login', { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) }); C[w] = r.cookie;
  }
  const get = (who, u) => raw(u, { headers: { Cookie: C[who] || '' } });
  const post = (who, u, b) => raw(u, { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': 'application/json', Cookie: C[who] || '' }, body: JSON.stringify(b || {}) });
  const key = () => 'p4-' + crypto.randomBytes(9).toString('hex');
  const op = (who, name, payload, extra) => post(who, '/api/op', Object.assign({ key: key(), op: name, payload }, extra || {}));
  const upload = async (who, buf, name, type) => { const r = await fetch(base + '/api/files', { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': type || 'application/pdf', 'X-File-Sha': T.sha(buf), 'X-File-Name': encodeURIComponent(name), Cookie: C[who] }, body: buf }); return (await r.json()).file; };
  const J = (coll, id) => G.journal(L.state).filter((j) => j.src && j.src.coll === coll && j.src.id === id);
  const sumLines = (js) => { const o = {}; js.forEach((j) => j.lines.forEach((l) => { o[l.acc] = G.r2((o[l.acc] || 0) + l.dr - l.cr); })); return o; };
  const cls = (id) => db.prepare('SELECT * FROM expense_class WHERE rec_id = ?').get(id);
  const healthy = () => G.invariants(L.state).every((x) => x.pass) && G.ledgerCheck(L.state).ok;
  const VN = '310000000000003';
  const base0 = { category: 'مستلزمات التشغيل', projectId: 'PR1', funding: 'company', payNow: false, dueDate: D };
  const exp = (o) => Object.assign({ date: D, vendor: 'مورد المرحلة الرابعة (تجريبي)', desc: 'اختبار' }, base0, o);
  const FY = L.state.settings.fiscalYearStart || D.slice(0, 4) + '-01-01';
  const ref0 = { cash: G.dashboard(L.state, FY, D, D).cash, opProfit: G.pnl(L.state, FY, D).opProfit };
  ok('البداية: الأرقام المرجعية للبيانات التجريبية', ref0.cash === 299223.54 && ref0.opProfit === 122793.96, ref0);

  /* ======================= 1) سياسة مستند المصروف وضريبة المدخلات ======================= */
  const inv = await upload('acc', T.invoicePdf({ vendor: 'P4 Tax Vendor', no: 'P4-TAX-1', date: D, amount: 1000, vat: 150, vatNo: VN }), 'p4-tax-1.pdf');
  let r = await op('acc', 'saveExpense', exp({ amount: 1000, vat: 150, docRef: 'P4-TAX-1', docClass: 'tax_invoice', vendorVatNo: VN, receipt: inv }));
  const eTax = r.id; let jl = sumLines(J('expenses', eTax));
  ok('ضريبة 1: فاتورة ضريبية مستوفية ← مصروف 1,000 + ضريبة مدخلات 150 قابلة للخصم', r.ok && jl['5100'] === 1000 && jl['1310'] === 150, [r.error, jl]);
  ok('ضريبة 1: التصنيف محفوظ «فاتورة ضريبية / قابلة للخصم» مع الرقم الضريبي', cls(eTax) && cls(eTax).class === 'tax_invoice' && cls(eTax).vat_status === 'deductible' && cls(eTax).vat_deducted === 150 && cls(eTax).vendor_vat_no === VN, cls(eTax));
  ok('ضريبة 1: نوع المستند وحالة الضريبة ظاهران في السجل نفسه (الملاحظات)', /\[المستند: فاتورة ضريبية؛ الضريبة: ضريبة مدخلات قابلة للخصم\]/.test(L.state.expenses.find((e) => e.id === eTax).notes));
  const v1 = L.version;
  r = await op('acc', 'saveExpense', exp({ amount: 500, vat: 75, docRef: 'P4-TAX-2', docClass: 'tax_invoice', receipt: inv }));
  ok('ضريبة 2: فاتورة ضريبية دون رقم ضريبي للمورد ← تُرفض ولا يُسجَّل شيء', r.status === 422 && r.field === 'vendorVatNo' && L.version === v1, r);
  r = await op('acc', 'saveExpense', exp({ amount: 500, vat: 75, docRef: 'P4-TAX-3', docClass: 'tax_invoice', vendorVatNo: VN }));
  ok('ضريبة 2: فاتورة ضريبية دون صورة الفاتورة ← تُرفض (لا خصم دون مستند)', r.status === 422 && /صورة أو ملف الفاتورة/.test(r.error) && L.version === v1, r);
  r = await op('acc', 'saveExpense', exp({ amount: 500, vat: 75, docClass: 'tax_invoice', vendorVatNo: VN, receipt: inv }));
  ok('ضريبة 2: فاتورة ضريبية دون رقم فاتورة ← تُرفض', r.status === 422 && /رقم الفاتورة/.test(r.error) && L.version === v1, r);
  r = await op('acc', 'saveExpense', exp({ amount: 500, vat: 75, docRef: 'X' }));
  ok('ضريبة 2: ضريبة دون تحديد نوع المستند ← تُرفض بطلب تحديد النوع', r.status === 422 && r.field === 'docClass' && L.version === v1, r);
  r = await op('acc', 'saveExpense', exp({ amount: 300, vat: 45, docClass: 'tax_invoice', vendorVatNo: '123', docRef: 'P4-BADVN', receipt: inv }));
  ok('ضريبة 2: رقم ضريبي غير صالح ← يُرفض', r.status === 422 && r.field === 'vendorVatNo', r);
  const simp = await upload('acc', T.invoicePdf({ vendor: 'P4 Simplified', no: 'S-9', date: D, amount: 200, vat: 30, vatNo: VN, lines: ['SIMPLIFIED TAX INVOICE', 'VAT No: ' + VN, 'Total: 230.00'] }), 'p4-simp.pdf');
  r = await op('acc', 'saveExpense', exp({ amount: 200, vat: 30, docClass: 'simplified', vendorVatNo: VN, receipt: simp }));
  ok('ضريبة 3: فاتورة مبسطة مستوفية (رقم ضريبي + صورة + تاريخ) ← ضريبتها قابلة للخصم', r.ok && sumLines(J('expenses', r.id))['1310'] === 30 && cls(r.id).class === 'simplified' && cls(r.id).vat_status === 'deductible', [r.error, cls(r.id)]);
  r = await op('acc', 'saveExpense', exp({ amount: 100, vat: 15, docRef: 'R-1', docClass: 'receipt', receipt: inv }));
  const eRc = r.id; jl = sumLines(J('expenses', eRc)); const eRcRec = L.state.expenses.find((e) => e.id === eRc);
  ok('ضريبة 4: إيصال عادي بضريبة 15 ← المبلغ كاملاً 115 مصروفاً ولا ضريبة مدخلات', r.ok && eRcRec.amount === 115 && eRcRec.vat === 0 && jl['5100'] === 115 && !jl['1310'], [r.error, jl]);
  ok('ضريبة 4: الإيصال مصنّف «غير قابلة للخصم» والضريبة الظاهرة 15 محفوظة للتقرير', cls(eRc).class === 'receipt' && cls(eRc).vat_status === 'not_deductible' && cls(eRc).vat_shown === 15 && cls(eRc).vat_deducted === 0);
  ok('ضريبة 4: الرسالة تشرح التحويل للمستخدم', /سُجّل المبلغ كاملاً \(115\.00\)/.test(r.msg || ''), r.msg);
  r = await op('acc', 'saveExpense', exp({ amount: 80, vat: 0, docClass: 'none', desc: 'مواصلات بلا إيصال' }));
  const eNone = r.id;
  ok('ضريبة 5: بدون مستند ← مصروف غير موثق بالمبلغ كاملاً، مع تنبيه في الرسالة', r.ok && cls(eNone).class === 'none' && /غير موثق/.test(r.msg || ''), [r.error, r.msg]);
  r = await op('acc', 'saveExpense', exp({ amount: 1500, vat: 0, docClass: 'none', desc: 'مبلغ كبير بلا مستند' }));
  ok('ضريبة 5: بدون مستند ومبلغ ≥ حد المستندات (1,000) ← يمنعه المحرك (قاعدة قائمة)', !r.ok && r.status === 422, r);
  r = await op('acc', 'saveExpense', exp({ amount: 60, vat: 9, docClass: 'none', desc: 'بلا مستند بضريبة مذكورة' }));
  ok('ضريبة 5: بدون مستند مع ضريبة مذكورة ← تُحمّل على المصروف (69) ولا خصم', r.ok && L.state.expenses.find((e) => e.id === r.id).amount === 69 && L.state.expenses.find((e) => e.id === r.id).vat === 0 && cls(r.id).vat_status === 'not_deductible');
  const vatTotalBefore = G.pnl(L.state, FY, D).inputVat;
  ok('ضريبة 6: لا ضريبة مدخلات إلا من الفواتير المستوفية (المسجلة في هذا الاختبار: 150 + 30)', G.r2(G.sum(L.state.expenses.filter((e) => cls(e.id) && cls(e.id).source !== 'legacy' && e.vat > 0 && cls(e.id).vat_status !== 'deductible'), (e) => e.vat)) === 0);

  /* طلبات الفني: الإجمالي فقط، ثم التصنيف بالمحاسب */
  const photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(600), Buffer.from([0xff, 0xd9])]);
  const up = await upload('tech', photo, 'r.jpg', 'image/jpeg');
  const sub = (d, files) => post('tech', '/api/tech/submit', { clientId: 'p4' + crypto.randomBytes(10).toString('hex'), kind: 'expense', data: Object.assign({ projectId: 'PR1', date: D, withVat: true, category: 'الأدوات والمعدات' }, d), files: files || [] });
  const tA = await sub({ total: 230, desc: 'أدوات — فاتورة ضريبية' }, [{ sha: up.sha, name: 'r.jpg' }]);
  const tB = await sub({ total: 46, desc: 'مسامير — إيصال' }, [{ sha: up.sha, name: 'r.jpg' }]);
  const tC = await sub({ total: 23, desc: 'بلا صورة' });
  const eA = L.state.expenses.find((e) => e.id === tA.recordId);
  ok('فني 1: الطلب بالإجمالي 230 دون ضريبة مدخلات، والتقدير 30 محفوظ «بانتظار التصنيف»', eA && eA.amount === 230 && eA.vat === 0 && cls(eA.id).class === 'pending' && cls(eA.id).vat_shown === 30, [eA, cls(eA && eA.id)]);
  const fu0 = await get('acc', '/api/fm/followup');
  ok('فني 1: الطلبات تظهر للمحاسب في «بانتظار التصنيف» وتنبيه للمالك', fu0.ok && fu0.pendingClass.some((p) => p.id === eA.id) && fu0.alerts.some((a) => a.go === 'vatdocs'));
  r = await post('acc', '/api/expenses/' + tC.recordId + '/classify', { docClass: 'tax_invoice', vendorVatNo: VN, vat: 3, docRef: 'X-1', baseVersion: L.version });
  ok('فني 2: لا تصنيف «فاتورة ضريبية» لطلب بلا صورة', r.status === 422 && /صورة أو ملف الفاتورة/.test(r.error), r);
  r = await post('acc', '/api/expenses/' + eA.id + '/classify', { docClass: 'tax_invoice', vendorVatNo: VN, vat: 30, docRef: 'TA-77', baseVersion: L.version });
  const eA2 = L.state.expenses.find((e) => e.id === eA.id); jl = sumLines(J('expenses', eA.id));
  ok('فني 2: المحاسب يصنّف «فاتورة ضريبية» ويعتمد في معاملة واحدة ← 200 + 30', r.ok && eA2.status === 'approved' && eA2.amount === 200 && eA2.vat === 30 && jl['1310'] === 30 && cls(eA.id).vat_status === 'deductible', [r.error, jl]);
  ok('فني 2: الدفع من العهدة بالإجمالي كما هو (230)', L.state.payments.some((p) => p.expenseId === eA.id && p.amount === 230 && p.accountId === 'CUST'));
  r = await post('acc', '/api/expenses/' + eA.id + '/classify', { docClass: 'tax_invoice', vendorVatNo: VN, vat: 30, docRef: 'TA-77', baseVersion: L.version });
  ok('فني 2: التصنيف مرة ثانية لطلب معتمد يُرفض (لا تكرار)', r.status === 422 && J('expenses', eA.id).length === 1);
  r = await post('acc', '/api/expenses/' + tB.recordId + '/classify', { docClass: 'receipt', baseVersion: L.version });
  ok('فني 3: إيصال عادي ← يُعتمد بالإجمالي 46 دون ضريبة', r.ok && L.state.expenses.find((e) => e.id === tB.recordId).amount === 46 && cls(tB.recordId).vat_status === 'not_deductible' && cls(tB.recordId).vat_shown === 6, [r.error, cls(tB.recordId)]);
  r = await op('acc', 'approveExpense', { id: tC.recordId });
  ok('فني 4: الاعتماد المباشر دون تصنيف ← يُصنّف «بدون مستند» تلقائياً (لا صورة) ولا ضريبة', r.ok && cls(tC.recordId).class === 'none' && L.state.expenses.find((e) => e.id === tC.recordId).vat === 0, [r.error, cls(tC.recordId)]);
  const cl = await get('acc', '/api/expenses/classes');
  ok('سجل المستندات: الواجهة تقرأ نوع المستند وحالة الضريبة لكل مصروف بتسميات عربية', cl.ok && cl.classes[eTax].class === 'tax_invoice' && cl.labels.classes.receipt === 'إيصال عادي (غير ضريبي)' && !!cl.labels.vat.not_deductible);
  ok('سجل المستندات: المصروفات القديمة (قبل السياسة) غير مصنّفة ويُذكر ذلك', !cl.classes[fx.state.expenses[0].id]);
  ok('ضريبة: القيود متوازنة وفحوص السلامة سليمة', healthy());

  /* ======================= 2) المدير المالي: الحساب المقترح، المطابقة، المتابعة ======================= */
  r = await op('acc', 'saveExpense', exp({ vendor: 'Matching Vendor Co', amount: 2000, vat: 300, docRef: 'TM-501', docClass: 'tax_invoice', vendorVatNo: VN, receipt: inv }));
  const bill = r.id; ok('مطابقة: فاتورة مورد غير مسددة 2,300', r.ok && G.expenseCalc(L.state, L.state.expenses.find((e) => e.id === bill)).remaining === 2300);
  const tpdf = T.invoicePdf({ vendor: 'x', no: 'x', date: D, amount: 0, vat: 0, lines: ['OUTGOING TRANSFER CONFIRMATION', 'Beneficiary: Matching Vendor Co', 'Reference: TRF-88001', 'Payment for invoice TM-501', 'Date: ' + D, 'Total: 2300.00'] });
  const tu = await upload('acc', tpdf, 'transfer-88001.pdf');
  r = await post('acc', '/api/docs', { att: tu.att }); const td = r.doc;
  ok('مطابقة 1: إشعار الحوالة يُصنّف «سداد فاتورة مورد» ويُطابَق تلقائياً مع TM-501', r.ok && td.suggestion.op === 'payExpense' && td.suggestion.payload.expenseId === bill && td.suggestion.matches[0].id === bill, td && td.suggestion);
  const dd = await get('acc', '/api/docs/' + td.id);
  ok('مطابقة 1: الحساب المقترح = القيد الذي سيولّده المحرك (مدين الموردين 2110 / دائن البنك 1110) دون تسجيل', dd.preview && dd.preview.ok && dd.preview.lines.some((l) => l.acc === '2110' && l.dr === 2300) && dd.preview.lines.some((l) => l.acc === '1110' && l.cr === 2300) && !L.state.payments.some((p) => p.expenseId === bill), dd.preview);
  const vB = L.version;
  r = await post('acc', '/api/docs/' + td.id + '/approve', { baseVersion: L.version });
  const pays = L.state.payments.filter((p) => p.expenseId === bill);
  ok('مطابقة 2: بعد الاعتماد البشري فقط: سداد واحد 2,300 والفاتورة مسددة', r.ok && pays.length === 1 && pays[0].amount === 2300 && G.expenseCalc(L.state, L.state.expenses.find((e) => e.id === bill)).remaining === 0 && L.version === vB + 1, [r.error, pays]);
  r = await post('acc', '/api/docs/' + td.id + '/approve', { baseVersion: L.version });
  ok('لا تكرار 1: اعتماد الإشعار نفسه مرة ثانية يُرفض', !r.ok && L.state.payments.filter((p) => p.expenseId === bill).length === 1);
  r = await post('acc', '/api/docs', { att: tu.att });
  ok('لا تكرار 2: رفع الإشعار نفسه مرة ثانية يُكشف (المستند مسجل)', !r.ok || (r.doc && (r.doc.id === td.id || (r.doc.checks || []).some((c) => /^dup_/.test(c.code)))), r.doc && r.doc.checks);
  const tpdf2 = T.invoicePdf({ vendor: 'x', no: 'x', date: D, amount: 0, vat: 0, lines: ['OUTGOING TRANSFER CONFIRMATION', 'Beneficiary: Unknown Party', 'Reference: TRF-99', 'Date: ' + D, 'Total: 777.77'] });
  r = await post('acc', '/api/docs', { att: (await upload('acc', tpdf2, 't2.pdf')).att });
  ok('مطابقة 3: حوالة لا تطابق أي فاتورة ← لا اقتراح تلقائي، وفحص مانع يطلب اختيار الفاتورة', r.ok && !r.doc.suggestion.payload.expenseId && r.doc.checks.some((c) => c.sev === 'error'), r.doc && r.doc.checks);
  const k1 = key(); const b1 = { key: k1, op: 'addTransfer', payload: { from: 'BANK', to: 'CASH', amount: 33, date: D, note: 'تكرار' } };
  const rr = await Promise.all([post('acc', '/api/op', b1), post('acc', '/api/op', b1), post('owner', '/api/op', b1)]);
  ok('لا تكرار 3: الطلب نفسه 3 مرات متزامنة = تحويل واحد', rr.filter((x) => x.ok).length >= 1 && L.state.transfers.filter((t) => t.note === 'تكرار').length === 1);
  const ids = G.journal(L.state).map((j) => j.id);
  ok('لا تكرار 4: معرّفات القيود فريدة في الدفاتر كلها', new Set(ids).size === ids.length);
  const fu = await get('owner', '/api/fm/followup?from=' + FY);
  ok('متابعة: الفواتير غير المسددة بعمرها وإجماليها', fu.ok && Array.isArray(fu.unpaid) && fu.unpaidTotal === G.r2(G.sum(fu.unpaid, (u) => u.remaining)) && fu.unpaid.every((u) => typeof u.age === 'number'));
  const oblN = G.obligations(L.state, D).filter((o) => o.amount > 0).length; const B = fu.obligations;
  ok('متابعة: الالتزامات موزعة (متأخرة/7 أيام/30 يوماً/لاحقاً) دون فقد أو تكرار', B.overdue.length + B.week.length + B.month.length + B.later.length === oblN);
  ok('متابعة: المصروفات غير المرتبطة بمشروع تُكتشف', fu.unlinked.every((e) => !L.state.expenses.find((x) => x.id === e.id).projectId));
  ok('متابعة: غير الموثق يظهر (يشمل مصروف «بدون مستند» المسجل)', fu.undocumented.some((e) => e.id === eNone));
  ok('متابعة: الضريبة غير القابلة للخصم في الفترة محسوبة (≥ 15 + 6 + 9)', fu.vatLost >= 30, fu.vatLost);
  ok('متابعة: كل تنبيه له صفحة يفتحها', fu.alerts.length > 0 && fu.alerts.every((a) => ['liabilities', 'extracts', 'vatdocs', 'followup', 'close'].includes(a.go)));
  const dy = await get('owner', '/api/fm/daily');
  const dsh = G.dashboard(L.state, FY, D, D);
  ok('ملخص يومي: النقد = المحرك، وخرج اليوم يشمل السداد 2,300', dy.ok && dy.cash === dsh.cash && dy.today.out >= 2300, [dy.cash, dsh.cash, dy.today]);
  ok('ملخص يومي: ربح الشهر حتى اليوم = المحرك', dy.month.opProfit === G.r2(G.pnl(L.state, D.slice(0, 8) + '01', D).opProfit));
  ok('ملخص يومي: عمليات اليوم من سجل التدقيق', dy.ops.length > 0 && dy.ops.some((o) => o.actor === 'acc'));
  const vAll = L.version; const fuB = await get('owner', '/api/fm/followup'); await get('owner', '/api/fm/daily');
  ok('المدير المالي قراءة فقط: لا يغيّر الدفاتر', L.version === vAll && fuB.ok);

  /* ======================= 3) الإقفال الشهري ======================= */
  const NOV = '2026-11';
  // عمليات في نوفمبر قبل الإقفال: مصروف غير مسدد، ومصروف نيابة عن شريك
  r = await op('owner', 'saveExpense', exp({ date: '2026-11-20', amount: 400, vat: 0, docRef: 'NOV-1', docClass: 'receipt', receipt: inv, dueDate: '2026-12-20' }));
  const eNov = r.id; ok('إقفال 0: مصروف بتاريخ نوفمبر قبل الإقفال', r.ok, r);
  r = await op('owner', 'saveExpense', exp({ date: '2026-11-22', amount: 300, vat: 0, docRef: 'NOV-2', docClass: 'receipt', receipt: inv, dueDate: '2026-12-22' }));
  const eNov2 = r.id;
  r = await op('owner', 'saveExpense', exp({ date: '2026-11-21', amount: 250, vat: 0, docRef: 'NOV-P', docClass: 'receipt', receipt: inv, funding: 'partner', partnerId: 'P2', payNow: false }));
  ok('إقفال 0: مصروف دفعه الشريك P2 نيابة عن المؤسسة في نوفمبر', r.ok, r);
  r = await post('acc', '/api/close/2026-12/request', { ack: 'تمت المراجعة' });
  ok('إقفال 1: لا يُطلب إقفال شهر لم ينتهِ', r.status === 422 && /قبل انتهائه/.test(r.error), r);
  const rv = await get('acc', '/api/close/' + NOV);
  ok('إقفال 1: مراجعة الشهر تعرض الملاحظات والأرقام', rv.ok && rv.review.errors.length === 0 && rv.review.warnings.length > 0 && rv.review.snapshot.opex >= 650, rv.review);
  r = await post('acc', '/api/close/' + NOV + '/request', {});
  ok('إقفال 1: مع وجود ملاحظات يلزم تأكيد مكتوب', r.status === 422 && r.needAck, r);
  r = await post('part', '/api/close/' + NOV + '/request', { ack: 'تمت المراجعة' });
  ok('صلاحيات: الشريك لا يطلب الإقفال', r.status === 403);
  r = await post('acc', '/api/close/' + NOV + '/request', { ack: 'راجعت الملاحظات: الأشهر السابقة تُقفل لاحقاً', note: 'نوفمبر جاهز' });
  ok('إقفال 2: المحاسب يطلب الإقفال', r.ok && db.prepare('SELECT status FROM month_close WHERE ym = ?').get(NOV).status === 'requested', r);
  r = await post('acc', '/api/close/' + NOV + '/approve', {});
  ok('صلاحيات: المحاسب لا يعتمد الإقفال', r.status === 403);
  const fuR = await get('owner', '/api/fm/followup');
  ok('إقفال 2: طلب الإقفال يظهر تنبيهاً للمالك', fuR.alerts.some((a) => a.go === 'close' && a.text.includes(NOV)));
  r = await post('owner', '/api/close/' + NOV + '/approve', {});
  const row = db.prepare('SELECT * FROM month_close WHERE ym = ?').get(NOV); const snap = JSON.parse(row.snapshot);
  ok('إقفال 3: المالك يعتمد ← مقفل مع لقطة الأرقام', r.ok && row.status === 'closed' && row.approved_by === 'owner' && snap.opex === G.r2(G.pnl(L.state, '2026-11-01', '2026-11-30').opex), [r, snap]);
  const pnlNov = () => G.pnl(L.state, '2026-11-01', '2026-11-30');
  const pNov0 = pnlNov(); const vC = L.version; const nExp = L.state.expenses.length;
  r = await op('acc', 'saveExpense', exp({ date: '2026-11-25', amount: 90, vat: 0, docRef: 'LATE-1', docClass: 'receipt', receipt: inv }));
  ok('إقفال 4: مصروف جديد بتاريخ في نوفمبر المقفل ← يُرفض برسالة توضّح البديل', r.status === 422 && r.locked && /مقفل/.test(r.error) && /فترة مفتوحة/.test(r.error) && L.version === vC && L.state.expenses.length === nExp, r);
  r = await op('owner', 'saveExpense', exp({ date: '2026-11-25', amount: 90, vat: 0, docRef: 'LATE-1', docClass: 'receipt', receipt: inv }));
  ok('إقفال 4: والمالك أيضاً لا يكتب في شهر مقفل دون إعادة فتحه', r.status === 422 && L.version === vC);
  const eNovRec = L.state.expenses.find((e) => e.id === eNov);
  r = await op('acc', 'saveExpense', Object.assign({}, eNovRec, { amount: 999, docClass: 'receipt' }));
  ok('إقفال 4: تعديل مصروف نوفمبر المقفل ← يُرفض', !r.ok && L.state.expenses.find((e) => e.id === eNov).amount === 400);
  const jNov0 = JSON.stringify(J('expenses', eNov).filter((j) => j.date.startsWith(NOV)));
  r = await op('owner', 'cancelExpense', { id: eNov, reason: 'اختبار الإلغاء في شهر مقفل' });
  const pNov1 = pnlNov(); const rev = G.journal(L.state).filter((j) => j.src && j.src.id === eNov && !j.date.startsWith(NOV));
  ok('إقفال 4: الإلغاء يُسجَّل بقيد عكسي بتاريخ في فترة مفتوحة، وقيد نوفمبر الأصلي كما هو', r.ok && rev.length > 0 && rev.every((j) => j.date >= '2026-12-01') && JSON.stringify(J('expenses', eNov).filter((j) => j.date.startsWith(NOV))) === jNov0, [r.error, rev.map((j) => j.date)]);
  ok('إقفال 4: أرقام نوفمبر بعد الإلغاء = قبله', pNov1.opex === pNov0.opex && pNov1.opProfit === pNov0.opProfit, [pNov0.opex, pNov1.opex]);
  r = await op('acc', 'payExpense', { expenseId: eNov2, amount: 300, date: D, accountId: 'BANK', method: 'تحويل بنكي', ref: 'PAY-NOV' });
  ok('إقفال 5: سداد فاتورة نوفمبر بتاريخ ديسمبر (فترة مفتوحة) مسموح ولا يغيّر نوفمبر', r.ok && pnlNov().opex === pNov0.opex, r);
  const partner0 = snap.partnerDues;
  r = await op('owner', 'saveExpense', exp({ date: D, amount: 120, vat: 0, docRef: 'DEC-P', docClass: 'receipt', receipt: inv, funding: 'partner', partnerId: 'P2', payNow: false }));
  const lst = (await get('owner', '/api/close')).months.find((m) => m.ym === NOV);
  ok('إقفال 6: مستحقات الشركاء: مصروف شريك في ديسمبر يغيّر الحالي ولا يغيّر لقطة نوفمبر', r.ok && lst.status === 'closed' && lst.drift.length === 0 && lst.snapshot.partnerDues === partner0, [r.error, lst && lst.drift]);
  ok('إقفال 6: التقارير: إيراد ومصروف وربح نوفمبر = لقطة الإقفال بعد كل المحاولات', pnlNov().revenue === snap.revenue && pnlNov().opex === snap.opex && pnlNov().opProfit === snap.opProfit);
  r = await op('owner', 'addTransfer', { from: 'BANK', to: 'CASH', amount: 10, date: '2026-11-30', note: 'تحويل بتاريخ مقفل' });
  ok('إقفال 7: حتى التحويل بين الحسابات (لا يغيّر الربح) بتاريخ مقفل يُرفض — لا قيد في شهر مقفل', r.status === 422 && r.locked);
  r = await post('acc', '/api/close/' + NOV + '/reopen', { reason: 'تصحيح مطلوب من المحاسب' });
  ok('صلاحيات: المحاسب لا يعيد الفتح', r.status === 403);
  r = await post('owner', '/api/close/' + NOV + '/reopen', { reason: 'قصير' });
  ok('إقفال 8: إعادة الفتح تتطلب سبباً واضحاً (10 أحرف)', r.status === 422);
  r = await post('owner', '/api/close/' + NOV + '/reopen', { reason: 'فاتورة مورد وصلت متأخرة وتخص نوفمبر' });
  ok('إقفال 8: المالك يعيد الفتح بسبب مكتوب', r.ok && db.prepare('SELECT status FROM month_close WHERE ym = ?').get(NOV).status === 'open', r);
  r = await op('acc', 'saveExpense', exp({ date: '2026-11-26', amount: 70, vat: 0, docRef: 'LATE-2', docClass: 'receipt', receipt: inv }));
  ok('إقفال 8: بعد إعادة الفتح تُسجَّل العملية في نوفمبر', r.ok && pnlNov().opex === G.r2(pNov0.opex + 70), r);
  r = await post('acc', '/api/close/' + NOV + '/request', { ack: 'أُضيفت الفاتورة المتأخرة وراجعت الشهر' }); const r2 = await post('owner', '/api/close/' + NOV + '/approve', {});
  ok('إقفال 9: إعادة الإقفال بطلب واعتماد جديدين ولقطة جديدة', r.ok && r2.ok && JSON.parse(db.prepare('SELECT snapshot FROM month_close WHERE ym = ?').get(NOV).snapshot).opex === pnlNov().opex);
  const au = db.prepare("SELECT action, COUNT(*) n FROM audit_log WHERE action LIKE 'close.%' GROUP BY action").all().reduce((o, x) => Object.assign(o, { [x.action]: x.n }), {});
  ok('إقفال 10: كل خطوة في سجل التدقيق (طلب ×2، اعتماد ×2، إعادة فتح ×1)', au['close.request'] === 2 && au['close.approve'] === 2 && au['close.reopen'] === 1, au);
  const ro = db.prepare("SELECT detail, reason FROM audit_log WHERE action = 'close.reopen'").get();
  ok('إقفال 10: سبب إعادة الفتح وأرقام الإقفال محفوظة في التدقيق', ro && /وصلت متأخرة/.test(ro.reason) && /snapshotAtClose/.test(ro.detail));
  let tampered = null; try { db.prepare('UPDATE month_close_events SET actor = ? WHERE ym = ?').run('x', NOV); } catch (e) { tampered = e; }
  let deleted = null; try { db.prepare('DELETE FROM month_close_events').run(); } catch (e) { deleted = e; }
  ok('إقفال 10: سجل أحداث الإقفال لا يُعدَّل ولا يُحذف', !!tampered && !!deleted);
  const ev = await get('owner', '/api/close/' + NOV);
  ok('إقفال 10: أحداث الشهر بالترتيب (طلب، اعتماد، إعادة فتح، طلب، اعتماد)', ev.events.map((e) => e.action).join(',') === 'requested,closed,reopened,requested,closed', ev.events.map((e) => e.action));
  // أغسطس داخل فترة موزعة: الإقفال يعمل فوق قفل التوزيع
  r = await post('acc', '/api/close/2026-08/request', { ack: 'أغسطس ضمن فترة موزعة وراجعته' }); const r3 = await post('owner', '/api/close/2026-08/approve', {});
  r = await op('owner', 'saveExpense', exp({ date: '2026-08-15', amount: 50, vat: 0, docRef: 'AUG-1', docClass: 'receipt', receipt: inv, lockOverride: { reason: 'تسوية متأخرة لاختبار الإقفال' } }));
  ok('إقفال 11: شهر مقفل داخل فترة موزعة: حتى تجاوز المالك لقفل التوزيع لا يكتب فيه', r3.ok && r.status === 422 && /أغسطس 2026 مقفل/.test(r.error), r);
  ok('إقفال: الدفاتر متوازنة وفحوص السلامة سليمة', healthy());

  /* ======================= 4) الصلاحيات ======================= */
  const deny = [
    ['الشريك: المتابعة المالية', await get('part', '/api/fm/followup')], ['الشريك: الملخص اليومي', await get('part', '/api/fm/daily')],
    ['الشريك: قائمة الإقفال', await get('part', '/api/close')], ['الشريك: سجل المستندات والضريبة', await get('part', '/api/expenses/classes')],
    ['الشريك: تصنيف مصروف', await post('part', '/api/expenses/' + eA.id + '/classify', { docClass: 'receipt' })],
    ['الفني: المتابعة المالية', await get('tech', '/api/fm/followup')], ['الفني: الإقفال', await post('tech', '/api/close/' + NOV + '/request', { ack: 'xxxxxx' })],
    ['الفني: تصنيف مصروف', await post('tech', '/api/expenses/' + tC.recordId + '/classify', { docClass: 'receipt' })],
    ['المحاسب: رفض طلب إقفال', await post('acc', '/api/close/2026-10/reject', { reason: 'xxxxxxx' })],
  ];
  deny.forEach(([n, x]) => ok('صلاحيات: ' + n + ' ← مرفوض', x.status === 403, x.status));
  ok('صلاحيات: المحاسب يقرأ المتابعة والإقفال ويصنّف', (await get('acc', '/api/fm/followup')).ok && (await get('acc', '/api/close')).ok);
  ok('صلاحيات: محاولات الرفض مسجلة في التدقيق', db.prepare("SELECT COUNT(*) n FROM audit_log WHERE result = 'denied' AND actor IN ('part','tech','acc')").get().n >= deny.length);

  /* ======================= 5) النسخ الاحتياطي والاستعادة للجداول الجديدة ======================= */
  const keyFile = path.join(work, 'backup.key'); const bdir = path.join(work, 'backups'); node(['backup-key', keyFile]);
  const bk = node(['backup', data, bdir, keyFile]); ok('نسخ: نسخة مشفرة بعد المرحلة الرابعة', bk.ok, bk);
  const rdir = path.join(work, 'restored'); const rs = node(['restore', bdir, bk.name, keyFile, rdir]); ok('استعادة: فحص شامل ناجح', rs.ok, rs);
  const app2 = createServer({ dataDir: rdir }); await app2.listen(0);
  const cnt = (d, t) => d.prepare('SELECT COUNT(*) n FROM ' + t).get().n;
  ok('استعادة: تصنيفات المستندات وسجل الإقفال وأحداثه مستعادة كاملة', ['expense_class', 'month_close', 'month_close_events'].every((t) => cnt(app2.db, t) === cnt(db, t) && cnt(db, t) > 0));
  const g2 = app2.ledger.guard(app2.ledger.state, G.run(app2.ledger.state, 'addTransfer', { from: 'BANK', to: 'CASH', amount: 5, date: '2026-11-29', note: 'x' }, { role: 'manager' }).state, {});
  ok('استعادة: الإقفال ما زال نافذاً في النسخة المستعادة', !!g2 && /مقفل/.test(g2));
  ok('استعادة: الأرقام = الأصل', G.dashboard(app2.ledger.state, FY, D, D).cash === G.dashboard(L.state, FY, D, D).cash);
  await app2.close();

  ok('النهاية: الأرقام المرجعية الأصلية على البيانات التجريبية الأصلية ما زالت كما هي', G.dashboard(fx.state, FY, D, D).cash === 299223.54 && G.pnl(fx.state, FY, D).opProfit === 122793.96);
  ok('النهاية: لا أثر جانبي غير مقصود على الضريبة المسجلة قبل الاختبار', G.pnl(fx.state, FY, D).inputVat <= vatTotalBefore);
  await app.close();
  T.done('phase4');
})().catch((e) => { console.error(e); process.exit(1); });
