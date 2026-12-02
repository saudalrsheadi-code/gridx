'use strict';
// صفحة الخادم للمالك والمحاسب والشريك في متصفح حقيقي: اعتماد طلب فني ورفض آخر، وما يراه كل دور.
const path = require('path'), crypto = require('crypto'); const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const T = require('./helpers'); const { ok } = T; const { createServer } = require('../server');
(async () => {
  const work = T.tmpDir('office'); const fx = T.demoBackupFile(work); const data = path.join(work, 'data'); const CLI = path.join(__dirname, '..', 'cli.js');
  execFileSync(process.execPath, ['--no-warnings', CLI, 'import', fx.file, data]);
  const add = (u, r, pw, extra) => execFileSync(process.execPath, ['--no-warnings', CLI, 'add-user', data, u, r].concat(extra || []), { env: Object.assign({}, process.env, { GRIDX_PASSWORD: pw }) });
  add('owner', 'owner', 'Owner-pass-1', ['--name', 'المالك']); add('acc', 'accountant', 'Acc-pass-12', ['--name', 'المحاسب']); add('part', 'partner', 'Part-pass-1', ['--partner', 'P2']); add('tech', 'technician', 'Tech-pass-1', ['--tech', 'T1']);
  const app = createServer({ dataDir: data }); const port = await app.listen(0); const base = 'http://127.0.0.1:' + port;
  // طلبان من الفني عبر الواجهة البرمجية
  const login = async (u, p) => { const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) }); return r.headers.get('set-cookie').split(';')[0]; };
  const tc = await login('tech', 'Tech-pass-1');
  const sub = (desc, total) => fetch(base + '/api/tech/submit', { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': 'application/json', Cookie: tc }, body: JSON.stringify({ clientId: 'ui' + crypto.randomBytes(10).toString('hex'), kind: 'expense', data: { category: 'الأدوات والمعدات', total, withVat: true, desc, projectId: 'PR1', date: '2026-12-02' }, files: [] }) }).then((r) => r.json());
  const s1 = await sub('مفك عزل — للاعتماد', 69); const s2 = await sub('قفازات — للرفض', 46);
  ok('طلبان من الفني وصلا', s1.status === 'received' && s2.status === 'received');
  const b = await chromium.launch(); const errs = [];
  async function as(u, p, vw) { const ctx = await b.newContext({ viewport: vw || { width: 1280, height: 900 } }); const pg = await ctx.newPage(); pg.on('pageerror', (e) => errs.push(u + ': ' + e.message)); await pg.goto(base + '/office/'); await pg.fill('#u', u); await pg.fill('#p', p); await pg.click('button[type=submit]'); await pg.waitForSelector('.tabs'); return pg; }
  // المالك
  const o = await as('owner', 'Owner-pass-1');
  const tabs = await o.$$eval('.tabs button', (x) => x.map((y) => y.innerText));
  ok('المالك يرى: الحالة، طلبات الفنيين، سجل التدقيق، المستخدمون', tabs.join('|') === 'الحالة|طلبات الفنيين|سجل التدقيق|المستخدمون والأجهزة|حسابي', tabs);
  await o.waitForSelector('.kpi'); const ot = await o.textContent('#main');
  ok('الأرقام المرجعية في صفحة المالك', ot.includes('299,223.54') && ot.includes('122,793.96') && ot.includes('203,000.00') && ot.includes('80,206.04'));
  ok('زر تنزيل نسخة بصيغة المنصة الحالية للمالك', !!(await o.$('a[href="/api/export/browser-backup"]')));
  await o.click('text=المستخدمون والأجهزة'); await o.waitForSelector('table');
  ok('المالك يرى المستخدمين وأجهزة الفنيين', (await o.textContent('#main')).includes('tech') && (await o.$$('text=إيقاف الجهاز')).length >= 1);
  // المحاسب يعتمد ويرفض
  const a = await as('acc', 'Acc-pass-12');
  const at = await a.$$eval('.tabs button', (x) => x.map((y) => y.innerText));
  ok('المحاسب لا يرى إدارة المستخدمين', !at.includes('المستخدمون والأجهزة'), at);
  await a.click('text=طلبات الفنيين'); await a.waitForSelector('tr[data-id="' + s1.recordId + '"]');
  await a.click('tr[data-id="' + s1.recordId + '"] button:text-is("اعتماد")'); await a.waitForSelector('.callout.ok');
  ok('اعتماد طلب الفني من الصفحة يمر عبر المحرك', app.ledger.state.expenses.find((e) => e.id === s1.recordId).status === 'approved' && app.ledger.state.payments.some((p) => p.expenseId === s1.recordId));
  await a.click('tr[data-id="' + s2.recordId + '"]  button:text-is("رفض")'); await a.waitForSelector('.callout.err');
  ok('الرفض بلا سبب لا يُرسل', app.ledger.state.expenses.find((e) => e.id === s2.recordId).status === 'pending');
  await a.fill('tr[data-id="' + s2.recordId + '"] input', 'لا توجد فاتورة'); await a.click('tr[data-id="' + s2.recordId + '"]  button:text-is("رفض")'); await a.waitForSelector('.callout.ok');
  const e2 = app.ledger.state.expenses.find((e) => e.id === s2.recordId);
  ok('الرفض بسبب يُسجل في المحرك', e2.status === 'rejected' && e2.rejectReason === 'لا توجد فاتورة');
  const au = app.db.prepare("SELECT actor, action, result FROM audit_log WHERE action IN ('op.approveExpense','op.rejectExpense')").all();
  ok('الاعتماد والرفض مسجلان باسم المحاسب', au.length === 2 && au.every((x) => x.actor === 'acc' && x.result === 'ok'), au);
  await a.click('text=سجل التدقيق'); await a.waitForSelector('.callout');
  ok('المحاسب يرى سجل التدقيق سليماً', (await a.textContent('.callout')).includes('سليم'));
  // الشريك
  const p = await as('part', 'Part-pass-1');
  const pt = await p.$$eval('.tabs button', (x) => x.map((y) => y.innerText));
  await p.waitForSelector('.kpi');
  ok('الشريك يرى الملخص وحسابه فقط', pt.join('|') === 'الملخص|حسابي' && (await p.textContent('#main')).includes('حسابك'), pt);
  ok('لا زر تصدير للشريك', !(await p.$('a[href="/api/export/browser-backup"]')));
  // الجوال
  const m = await as('acc', 'Acc-pass-12', { width: 390, height: 844 });
  ok('صفحة المحاسب على 390px بلا تمرير أفقي للصفحة', (await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 1);
  ok('تذييل المنصة الحرفي', (await m.textContent('.site-foot')).includes('إعداد وتطوير م. سعود بن خضر الرشيدي'));
  ok('لا أخطاء في الصفحات', !errs.length, errs);
  await b.close(); await app.close();
  T.done('office-ui');
})().catch((e) => { console.error(e); process.exit(1); });
