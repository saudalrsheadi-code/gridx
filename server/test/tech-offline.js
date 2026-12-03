'use strict';
// بوابة الفني في متصفح حقيقي (Chromium): العمل بلا اتصال ثم الإرسال، بلا ضياع ولا تكرار.
// يشمل: إغلاق الصفحة وإعادة فتحها بلا اتصال، رد مفقود بعد أن عالجه الخادم، رفع صورة منقطع، رفض من الخادم، انتهاء الجلسة.
const path = require('path'), crypto = require('crypto'); const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const T = require('./helpers'); const { ok } = T;
const { createServer } = require('../server'); const auth = require('../lib/auth');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// صورة PNG صغيرة صالحة (1×1)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
(async () => {
  const work = T.tmpDir('pwa'); const fx = T.demoBackupFile(work); const data = path.join(work, 'data'); const CLI = path.join(__dirname, '..', 'cli.js');
  execFileSync(process.execPath, ['--no-warnings', CLI, 'import', fx.file, data]);
  execFileSync(process.execPath, ['--no-warnings', CLI, 'add-user', data, 'tech', 'technician', '--tech', 'T1'], { env: Object.assign({}, process.env, { GRIDX_PASSWORD: 'Tech-pass-1' }) });
  const app = createServer({ dataDir: data }); const port = await app.listen(0); const base = 'http://127.0.0.1:' + port;
  const exps = () => app.ledger.state.expenses.filter((e) => e.submittedBy === 'T1' && /اختبار بلا اتصال|وقود/.test(e.desc + e.category) && e.date === '2026-12-02');
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); let p = await ctx.newPage();
  const errs = []; const watch = (pg) => pg.on('pageerror', (e) => errs.push(e.message)); watch(p);
  await p.goto(base + '/tech/');
  await p.fill('#l-u', 'tech'); await p.fill('#l-p', 'Tech-pass-1'); await p.click('button[type=submit]');
  await p.waitForSelector('.tbtn'); await p.evaluate(() => navigator.serviceWorker.ready); await sleep(500);
  ok('الدخول وظهور الأزرار الثلاثة', (await p.$$('.tbtn')).length === 3);
  const fault = await p.$$eval('.tbtn.err', (b) => b.map((x) => { const c = x.cloneNode(true); c.querySelectorAll('[aria-hidden=true]').forEach((n) => n.remove()); return c.innerText.replace(/\s+/g, ' ').trim(); }));
  ok('زر «الإبلاغ عن عطل» موجود', fault.length === 1 && fault[0].startsWith('الإبلاغ عن عطل'), fault);
  ok('تذييل المنصة الحرفي', (await p.textContent('.site-foot')).includes('إعداد وتطوير م. سعود بن خضر الرشيدي'));

  // ===== بلا اتصال =====
  await ctx.setOffline(true);
  await p.reload(); await p.waitForSelector('.tbtn', { timeout: 10000 });
  ok('البوابة تفتح بلا اتصال (من ذاكرة الجوال)', (await p.textContent('#net')).includes('بلا اتصال'));
  // 1) مصروف بصورة
  await p.click('.tbtn >> nth=0'); await p.fill('#te-t', '115'); await p.fill('#te-d', 'اختبار بلا اتصال 1');
  await p.setInputFiles('#t-up', { name: 'receipt.png', mimeType: 'image/png', buffer: PNG }); await p.waitForSelector('.photo img');
  await p.click('.btn.primary'); await p.waitForSelector('.callout.ok');
  // 2) وقود
  await p.click('.tbtn.teal'); await p.fill('#tf-t', '230'); await p.fill('#tf-l', '100'); await p.fill('#tf-o', '150000'); await p.click('.btn.primary'); await p.waitForSelector('.callout.ok');
  // 3) عطل
  await p.click('.tbtn.err'); await p.fill('#tx-t', 'عطل اختبار بلا اتصال'); await p.click('.btn.primary'); await p.waitForSelector('.callout.ok');
  const q1 = await p.$$eval('.item', (xs) => xs.map((x) => x.dataset.status));
  ok('ثلاثة طلبات محفوظة على الجوال بحالة «في الانتظار»', q1.length === 3 && q1.every((s) => s === 'queued'), q1);
  ok('لم يصل شيء للخادم أثناء الانقطاع', exps().length === 0 && !app.ledger.state.tasks.some((t) => t.title === 'عطل اختبار بلا اتصال'));
  // إغلاق الصفحة وفتحها مجدداً بلا اتصال
  await p.close(); p = await ctx.newPage(); watch(p); await p.goto(base + '/tech/').catch(() => {}); await p.waitForSelector('.item', { timeout: 10000 });
  ok('الطلبات باقية بعد إغلاق الصفحة وإعادة فتحها بلا اتصال', (await p.$$('.item[data-status=queued]')).length === 3);

  // ===== عودة الاتصال، مع رد مفقود للطلب الأول بعد أن عالجه الخادم، وانقطاع رفع الصورة مرة =====
  let lostOnce = true, uploadFailOnce = true, uploads = 0, submits = 0;
  await p.route('**/api/files', async (route) => { uploads++; if (uploadFailOnce) { uploadFailOnce = false; return route.abort('connectionreset'); } return route.continue(); });
  await p.route('**/api/tech/submit', async (route) => {
    submits++; const resp = await route.fetch(); const j = await resp.json();
    if (lostOnce && j.status === 'received') { lostOnce = false; return route.abort('connectionreset'); } // الخادم سجّل، والرد لم يصل
    return route.fulfill({ response: resp, json: j });
  });
  await ctx.setOffline(false);
  for (let i = 0; i < 40; i++) { await sleep(400); await p.evaluate(() => window.GXTech.sync()); const st = await p.$$eval('.item', (xs) => xs.map((x) => x.dataset.status)); if (st.every((s) => s === 'received')) break; }
  const st2 = await p.$$eval('.item', (xs) => xs.map((x) => x.dataset.status));
  ok('بعد عودة الاتصال: كل الطلبات «وصلت»', st2.length === 3 && st2.every((s) => s === 'received'), st2);
  ok('رفع الصورة انقطع مرة ثم أُعيد تلقائياً', uploads >= 2, uploads);
  ok('رد الخادم ضاع مرة وأُعيد الإرسال', !lostOnce && submits >= 4, submits);
  const e1 = app.ledger.state.expenses.filter((e) => e.desc === 'اختبار بلا اتصال 1');
  ok('لا تكرار: مصروف واحد رغم إعادة الإرسال', e1.length === 1, e1.length);
  ok('صورة الفاتورة وصلت ببصمتها ومربوطة بالمصروف', e1[0] && e1[0].receipt && e1[0].receipt.sha === T.sha(PNG) && !!app.db.prepare('SELECT 1 FROM doc_files WHERE coll=? AND rec_id=? AND sha=?').get('expenses', e1[0].id, T.sha(PNG)));
  ok('الإجمالي 115 دون ضريبة مدخلات حتى يصنّف المحاسب المستند، وبانتظار الاعتماد', e1[0] && e1[0].amount === 115 && e1[0].vat === 0 && e1[0].status === 'pending');
  ok('طلب الوقود وبلاغ العطل وصلا مرة واحدة', app.ledger.state.expenses.filter((e) => e.category === 'الوقود' && Number(e.odometer) === 150000).length === 1 && app.ledger.state.tasks.filter((t) => t.title === 'عطل اختبار بلا اتصال').length === 1);
  await p.unroute('**/api/files'); await p.unroute('**/api/tech/submit');
  // إرسال متزامن متكرر لا يكرر
  await Promise.all([p.evaluate(() => window.GXTech.sync()), p.evaluate(() => window.GXTech.sync()), p.evaluate(() => window.GXTech.sync())]);
  ok('مزامنة متكررة متزامنة لا تنشئ شيئاً جديداً', app.ledger.state.expenses.filter((e) => e.desc === 'اختبار بلا اتصال 1').length === 1);
  const recs = await p.evaluate(async () => (await window.GXTech.allItems()).map((x) => x.recordNo));
  ok('رقم المستند يظهر للفني لكل طلب', recs.every((r) => !!r), recs);

  // ===== رفض من الخادم يظهر بسببه ولا يُعاد إرساله =====
  await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('gridx-tech', 1); r.onsuccess = () => { const t = r.result.transaction('outbox', 'readwrite'); t.objectStore('outbox').put({ clientId: 'manual-reject-0123456789', kind: 'expense', data: { category: 'رواتب', total: '10', desc: 'x', projectId: 'PR1', date: '2026-12-02' }, files: [], status: 'queued', createdAt: new Date().toISOString(), attempts: 0 }); t.oncomplete = res; }; }));
  await p.evaluate(() => window.GXTech.sync()); await sleep(300);
  const rj = await p.evaluate(async () => (await window.GXTech.allItems()).find((x) => x.clientId === 'manual-reject-0123456789'));
  ok('طلب مخالف يُرفض بسبب واضح ويبقى ظاهراً للفني', rj.status === 'rejected' && /غير مسموح/.test(rj.error), rj);

  // ===== انتهاء الجلسة (إيقاف الجهاز) أثناء وجود طلبات =====
  const dev = app.db.prepare("SELECT id FROM devices WHERE revoked_at IS NULL ORDER BY created DESC").get().id;
  auth.revokeDevice(app.db, dev, 'test');
  await ctx.setOffline(true); await p.reload().catch(() => {}); await p.waitForSelector('.tbtn', { timeout: 10000 });
  await p.click('.tbtn >> nth=0'); await p.fill('#te-t', '57.5'); await p.fill('#te-d', 'اختبار بلا اتصال 2'); await p.click('.btn.primary'); await p.waitForSelector('.callout.ok');
  await ctx.setOffline(false); await p.evaluate(() => window.GXTech.sync()); await sleep(500);
  const afterRevoke = await p.evaluate(async () => (await window.GXTech.allItems()).find((x) => x.data.desc === 'اختبار بلا اتصال 2'));
  ok('جهاز موقوف: لا يُقبل الإرسال، والطلب يبقى محفوظاً على الجوال', afterRevoke.status === 'queued' && !app.ledger.state.expenses.some((e) => e.desc === 'اختبار بلا اتصال 2'));
  await p.goto(base + '/tech/'); await p.waitForSelector('.callout.warn, #l-u', { timeout: 10000 });
  ok('يُطلب من الفني تسجيل الدخول مع بقاء طلباته', !!(await p.$('text=سجّل الدخول للإرسال')) || !!(await p.$('#l-u')));
  if (await p.$('text=سجّل الدخول للإرسال')) await p.click('text=سجّل الدخول للإرسال');
  await p.fill('#l-u', 'tech'); await p.fill('#l-p', 'Tech-pass-1'); await p.click('button[type=submit]'); await p.waitForSelector('.tbtn');
  for (let i = 0; i < 20; i++) { await sleep(300); if (app.ledger.state.expenses.some((e) => e.desc === 'اختبار بلا اتصال 2')) break; }
  ok('بعد الدخول من جديد يُرسل الطلب المحفوظ مرة واحدة', app.ledger.state.expenses.filter((e) => e.desc === 'اختبار بلا اتصال 2').length === 1);
  const ov = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok('لا تمرير أفقي على شاشة 390px', ov <= 1, ov);
  ok('لا أخطاء في الصفحة', !errs.length, errs.slice(0, 3));
  await browser.close(); await app.close();
  T.done('tech-offline');
})().catch((e) => { console.error(e); process.exit(1); });
