'use strict';
// المرحلة الثانية — المنصة نفسها (شاشاتها كما هي) مربوطة بالخادم، في متصفح حقيقي:
// الحفظ في قاعدة الخادم لا في المتصفح، المرفق في مخزن الخادم، التزامن بين جهازين، رفض البيانات القديمة، الانقطاع، الصلاحيات.
const path = require('path'); const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const T = require('./helpers'); const { ok } = T; const { createServer } = require('../server');
const ROOT = path.join(__dirname, '..', '..');
(async () => {
  execFileSync('python3', [path.join(ROOT, 'tools', 'build-server.py')], { stdio: 'ignore' });
  const work = T.tmpDir('applink'); const fx = T.demoBackupFile(work); const data = path.join(work, 'data'); const CLI = path.join(__dirname, '..', 'cli.js');
  execFileSync(process.execPath, ['--no-warnings', CLI, 'import', fx.file, data]);
  const add = (u, r, pw, extra) => execFileSync(process.execPath, ['--no-warnings', CLI, 'add-user', data, u, r].concat(extra || []), { env: Object.assign({}, process.env, { GRIDX_PASSWORD: pw }) });
  add('owner', 'owner', 'Owner-pass-1', ['--name', 'المالك']); add('acc', 'accountant', 'Acc-pass-12', ['--name', 'المحاسب']); add('part', 'partner', 'Part-pass-1', ['--partner', 'P2']); add('tech', 'technician', 'Tech-pass-1', ['--tech', 'T1']);
  const app = createServer({ dataDir: data }); const port = await app.listen(0); const base = 'http://127.0.0.1:' + port;
  const G = app.E.G; const L = app.ledger;
  const b = await chromium.launch(); const errs = [];
  async function open(u, p) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { if (e.message !== 'login') errs.push(u + ': ' + e.message); });
    await pg.goto(base + '/app/'); await pg.waitForSelector('#u'); await pg.fill('#u', u); await pg.fill('#p', p); await pg.click('button[type=submit]');
    return { ctx, pg };
  }
  // 1) المالك يفتح المنصة بعد الدخول
  const { ctx: oc, pg: o } = await open('owner', 'Owner-pass-1'); await o.waitForSelector('.side', { timeout: 15000 });
  ok('بعد الدخول تُفتح المنصة نفسها من الخادم (/app/)', /\/app\/$/.test(o.url()));
  const dash = await o.textContent('#main');
  ok('لوحة المنصة تعرض الأرقام المرجعية من بيانات الخادم', dash.includes('299,223.54') && dash.includes('122,793.96'));
  ok('الدور من الجلسة: قائمة تبديل الأدوار مخفية', await o.$eval('label.role-sel', (x) => x.hidden));
  ok('حالة الاتصال ظاهرة: متصل بالخادم', (await o.textContent('.top-actions')).includes('متصل بالخادم'));
  // 2) تسجيل مصروف بفاتورة PDF من شاشة المنصة
  const v0 = L.version; const n0 = L.state.expenses.length;
  await o.click('.side >> text=المصروفات'); await o.click('button:has-text("إضافة مصروف")'); await o.waitForSelector('#e-desc');
  await o.selectOption('#e-c', { index: 1 }); await o.fill('#e-desc', 'أسلاك اختبار ربط الخادم'); await o.fill('#e-v', 'مورد الربط'); await o.fill('#e-a', '200'); await o.fill('#e-ref', 'INV-LINK-1');
  const pdf = T.pdf('link-invoice'); await o.setInputFiles('#e-up', { name: 'فاتورة-ربط.pdf', mimeType: 'application/pdf', buffer: pdf });
  await o.waitForSelector('text=فاتورة-ربط.pdf'); await o.click('button:has-text("حفظ المصروف")');
  // المرحلة الرابعة: لا ضريبة مدخلات دون تحديد نوع المستند — يبقى النموذج مفتوحاً برسالة واضحة
  await o.waitForFunction(() => (document.querySelector('.modal') || {}).textContent.includes('حدّد نوع المستند'), null, { timeout: 8000 });
  ok('مصروف بضريبة دون نوع مستند: يُرفض ولا يُحفظ', L.state.expenses.length === n0 && !!(await o.$('#e-desc')));
  await o.selectOption('#e-dc', 'tax_invoice'); await o.fill('#e-vn', '300000000000003'); await o.click('button:has-text("حفظ المصروف")');
  await o.waitForFunction((n) => !document.querySelector('#e-desc'), n0, { timeout: 8000 });
  const ex = L.state.expenses.find((e) => e.desc === 'أسلاك اختبار ربط الخادم');
  ok('المصروف حُفظ في قاعدة الخادم (لا في المتصفح)', !!ex && L.state.expenses.length === n0 + 1 && L.version === v0 + 1);
  ok('المحرك في الخادم احتسب الضريبة 15% والسداد', ex && ex.vat === 30 && L.state.payments.some((p) => p.expenseId === ex.id && p.amount === 230));
  ok('القيد المحاسبي الناتج متوازن وفحوص السلامة سليمة', G.ledgerCheck(L.state).ok !== false && G.invariants(L.state).every((x) => x.pass));
  const fileRow = ex && app.db.prepare('SELECT * FROM files WHERE att_id = ?').get(ex.receipt && ex.receipt.att);
  ok('الفاتورة في مخزن الخادم ببصمتها ومربوطة بالسجل', !!fileRow && fileRow.sha === T.sha(pdf) && !!app.db.prepare('SELECT 1 FROM doc_files WHERE rec_id = ? AND sha = ?').get(ex.id, fileRow.sha));
  const au = app.db.prepare("SELECT actor, role, result FROM audit_log WHERE action = 'op.saveExpense' ORDER BY seq DESC LIMIT 1").get();
  ok('العملية في سجل التدقيق باسم المالك', au && au.actor === 'owner' && au.result === 'ok', au);
  ok('لا بيانات مالية في تخزين المتصفح', await o.evaluate(() => !localStorage.getItem('gridx.state.v3') && !Object.keys(localStorage).some((k) => /gridx\.state/.test(k))));
  const img = await o.evaluate(async (a) => (await fetch('/api/files/att/' + a)).status, ex.receipt.att);
  ok('المرفق يُعرض من الخادم', img === 200);
  // 3) جهاز ثانٍ (المحاسب) يرى العملية نفسها — مصدر واحد
  const { ctx: ac, pg: a } = await open('acc', 'Acc-pass-12'); await a.waitForSelector('.side', { timeout: 15000 });
  await a.click('.side >> text=المصروفات');
  ok('جهاز المحاسب يرى المصروف الذي سجله المالك', (await a.textContent('#main')).includes('أسلاك اختبار ربط الخادم'));
  ok('المحاسب لا يرى الإعدادات (صلاحيات المنصة كما هي)', !(await a.$('.side >> text=الإعدادات')));
  // 4) تعارض الأجهزة: المالك يسجل والمحاسب ما زال على الإصدار القديم ⇒ يُرفض ولا يُكتب فوقه، ثم تُحدّث شاشته
  await o.evaluate(() => window.GXServer.op('addCategory', { name: 'فئة من جهاز المالك' }));
  const vB = L.version; const nB = L.state.expenses.length;
  await a.click('button:has-text("إضافة مصروف")'); await a.waitForSelector('#e-desc');
  await a.selectOption('#e-c', { index: 1 }); await a.fill('#e-desc', 'مصروف من جهاز المحاسب'); await a.fill('#e-v', 'مورد المحاسب'); await a.fill('#e-a', '90'); await a.fill('#e-ref', 'INV-ACC-1'); await a.selectOption('#e-dc', 'receipt');
  await a.click('button:has-text("حفظ المصروف")'); await a.waitForSelector('text=تغيّرت من جهاز آخر');
  ok('حفظ من شاشة قديمة يُرفض ولا يُكتب فوق عمل الجهاز الآخر', L.version === vB && L.state.expenses.length === nB);
  ok('وتُحدَّث شاشة المحاسب فوراً بالإصدار الأحدث', (await a.evaluate(() => window.GXServer.version)) === vB);
  await a.click('button:has-text("حفظ المصروف")'); await a.waitForFunction(() => !document.querySelector('#e-desc'), null, { timeout: 8000 });
  ok('إعادة الحفظ بعد التحديث تنجح مرة واحدة', L.state.expenses.filter((e) => e.desc === 'مصروف من جهاز المحاسب').length === 1);
  // 5) التزامن: شاشة المالك تتحدث دون إعادة تحميل
  await o.evaluate(() => window.GXServer.poll()); await o.click('.side >> text=المصروفات');
  ok('شاشة المالك تتحدث تلقائياً بعملية المحاسب', (await o.textContent('#main')).includes('مصروف من جهاز المحاسب'));
  // 6) الانقطاع: لا يُحفظ شيء ويُقال ذلك صراحة
  const vC = L.version;
  await oc.setOffline(true);
  await o.click('button:has-text("إضافة مصروف")'); await o.waitForSelector('#e-desc');
  await o.selectOption('#e-c', { index: 1 }); await o.fill('#e-desc', 'مصروف أثناء الانقطاع'); await o.fill('#e-v', 'مورد الانقطاع'); await o.fill('#e-a', '75'); await o.fill('#e-ref', 'INV-OFF-1'); await o.selectOption('#e-dc', 'receipt');
  await o.click('button:has-text("حفظ المصروف")'); await o.waitForSelector('text=لا يوجد اتصال بالخادم');
  ok('أثناء الانقطاع: رسالة صريحة ولا شيء يُحفظ', L.version === vC && !L.state.expenses.some((e) => e.desc === 'مصروف أثناء الانقطاع'));
  ok('ولا يُحفظ في المتصفح بديلاً', await o.evaluate(() => !localStorage.getItem('gridx.state.v3')));
  const offDesc = await o.$$eval('#e-desc', (x) => x.map((y) => y.value)); ok('النموذج يبقى مفتوحاً بما أُدخل', offDesc.includes('مصروف أثناء الانقطاع'), offDesc);
  await oc.setOffline(false);
  await o.click('button:has-text("حفظ المصروف")'); await o.waitForFunction(() => !document.querySelector('#e-desc'), null, { timeout: 8000 });
  ok('بعد عودة الاتصال يُحفظ مرة واحدة فقط', L.state.expenses.filter((e) => e.desc === 'مصروف أثناء الانقطاع').length === 1);
  // 7) المسارات التي تستبدل البيانات أو تحذف سجلات موقوفة
  const bl = await o.evaluate(() => ['undoImport', 'restore', 'restorePreFix', 'startReal', 'goLive', 'resetDemo'].every((k) => !!window.GXServer.blocked(k)) && !window.GXServer.blocked('importCommit'));
  ok('الاستعادة والتفريغ والتراجع الحاذف موقوفة في وضع الخادم', bl);
  const nonMeta = await o.evaluate(() => window.GXServer.persist(window.GXServer.state, Object.assign({}, window.GXServer.state, { expenses: [] })));
  ok('أي استبدال مباشر للبيانات المالية من المتصفح يُرفض قبل الإرسال', nonMeta.ok === false);
  // 8) التحديثات غير المالية (سجل التبادل): تمر، والمالية من الطريق نفسه تُرفض في الخادم
  const vD = L.version;
  const m1 = await o.evaluate(() => window.GXServer.post('/api/meta', { key: 'meta-test-0001', baseVersion: window.GXServer.version, patch: { exchangeLog: [{ id: 'XL-T1', type: 'export_template', ts: new Date().toISOString(), role: 'manager', note: 'اختبار' }].concat(window.GXServer.state.exchangeLog || []) } }));
  ok('تسجيل تصدير في سجل التبادل يمر عبر الخادم', m1.data.ok && L.version === vD + 1 && L.state.exchangeLog.some((x) => x.id === 'XL-T1'), m1.data);
  const m2 = await o.evaluate(() => window.GXServer.post('/api/meta', { key: 'meta-test-0002', baseVersion: window.GXServer.version, patch: { expenses: [] } }));
  ok('محاولة تعديل سجلات مالية من مسار السجلات تُرفض في الخادم', !m2.data.ok && L.state.expenses.length > 0);
  const m3 = await o.evaluate(() => window.GXServer.post('/api/meta', { key: 'meta-test-0003', baseVersion: window.GXServer.version, patch: { log: [] } }));
  ok('حذف دفتر العمليات غير ممكن (إضافة فقط)', L.state.log.length > 0 && (m3.data.ok ? L.state.log.length > 0 : true));
  const m4 = await o.evaluate(() => window.GXServer.post('/api/meta', { key: 'meta-test-0004', baseVersion: window.GXServer.version, patch: { meta: Object.assign({}, window.GXServer.state.meta, { demo: false }) } }));
  ok('تغيير إعدادات النظام من مسار السجلات يُرفض', !m4.data.ok);
  // 9) الشريك والفني لا يفتحان المنصة الكاملة
  const { pg: p } = await open('part', 'Part-pass-1'); await p.waitForSelector('.tabs', { timeout: 10000 });
  ok('الشريك يُحوَّل إلى صفحته (الملخص وحسابه فقط)', /\/office\//.test(p.url()));
  const pst = await p.evaluate(async () => (await fetch('/api/state')).status);
  ok('الشريك لا يقرأ البيانات الكاملة', pst === 403);
  const patt = await p.evaluate(async (x) => (await fetch('/api/files/att/' + x)).status, ex.receipt.att);
  ok('الشريك لا يفتح المرفقات', patt === 403);
  const { pg: t } = await open('tech', 'Tech-pass-1'); await t.waitForURL(/\/tech\//, { timeout: 10000 });
  ok('الفني يُحوَّل إلى بوابته الميدانية', /\/tech\//.test(t.url()));
  ok('السجل سليم بعد كل ما سبق', G.invariants(L.state).every((x) => x.pass) && app.db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action LIKE 'op.%' AND result = 'ok'").get().n >= 4);
  ok('لا أخطاء في الصفحات', !errs.length, errs);
  await b.close(); await app.close();
  T.done('app-link');
})().catch((e) => { console.error(e); process.exit(1); });
