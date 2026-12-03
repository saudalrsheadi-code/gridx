'use strict';
// المرحلة الثانية في متصفح حقيقي: لوحة المالك، عهد الفنيين، المستندات الواردة، لوحة الشريك، والجوال.
const path = require('path'), crypto = require('crypto'); const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const T = require('./helpers'); const { ok } = T; const { createServer } = require('../server');
const ROOT = path.join(__dirname, '..', '..'); const GXA = require(path.join(T.SRC, 'analytics.js'));
const SHOTS = process.env.GX_SHOTS || null;
(async () => {
  execFileSync('python3', [path.join(ROOT, 'tools', 'build-server.py')], { stdio: 'ignore' });
  const work = T.tmpDir('p2ui'); const fx = T.demoBackupFile(work); const data = path.join(work, 'data'); const CLI = path.join(__dirname, '..', 'cli.js');
  execFileSync(process.execPath, ['--no-warnings', CLI, 'import', fx.file, data]);
  const add = (u, r, pw, extra) => execFileSync(process.execPath, ['--no-warnings', CLI, 'add-user', data, u, r].concat(extra || []), { env: Object.assign({}, process.env, { GRIDX_PASSWORD: pw }) });
  add('owner', 'owner', 'Owner-pass-1', ['--name', 'المالك']); add('acc', 'accountant', 'Acc-pass-12', ['--name', 'المحاسب']); add('part', 'partner', 'Part-pass-1', ['--partner', 'P2']); add('tech', 'technician', 'Tech-pass-1', ['--tech', 'T1']);
  const app = createServer({ dataDir: data }); const port = await app.listen(0); const base = 'http://127.0.0.1:' + port;
  const G = app.E.G; const L = app.ledger; const D = G.todayISO(); const from = L.state.settings.fiscalYearStart || D.slice(0, 4) + '-01-01';
  const b = await chromium.launch(); const errs = [];
  async function open(u, p, vw) { const ctx = await b.newContext({ viewport: vw || { width: 1280, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 }); const pg = await ctx.newPage(); pg.on('pageerror', (e) => { if (e.message !== 'login') errs.push(u + ': ' + e.message); });
    await pg.goto(base + (u === 'part' ? '/office/' : '/app/')); await pg.waitForSelector('#u'); await pg.fill('#u', u); await pg.fill('#p', p); await pg.click('button[type=submit]'); return pg; }
  const shot = async (pg, n) => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: false }); };
  const o = await open('owner', 'Owner-pass-1'); await o.waitForSelector('.side', { timeout: 15000 });
  // ---------- لوحة المالك ----------
  await o.click('.side >> text=لوحة المالك'); await o.waitForSelector('text=تحتاج قرارك'); await o.waitForSelector('text=طلبات مصروف من الفنيين');
  // المرحلة الرابعة: اللوحة تفتح على «هذا الشهر»؛ المقارنة بأرقام السنة المرجعية بعد اختيار «هذه السنة»
  await o.click('#main .seg >> text=هذه السنة'); await o.waitForSelector('.kpi-l:has-text("إيرادات هذه السنة")'); await o.waitForTimeout(500);
  const bt = await o.textContent('#main'); const dsh = G.dashboard(L.state, from, D, D);
  const m = (v) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  ok('لوحة المالك: الإيرادات والمصروفات والربح والنقد من المحرك', [dsh.pnl.revenue, dsh.pnl.opex, dsh.pnl.opProfit, dsh.cash].every((v) => bt.includes(m(v))), [dsh.pnl.revenue, dsh.cash]);
  ok('لوحة المالك: الأرقام المرجعية', bt.includes('299,223.54') && bt.includes('122,793.96') && bt.includes('203,000.00') && bt.includes('80,206.04'));
  const pc = GXA.projectCost(L.state, from, D);
  ok('لوحة المالك: أداء كل مشروع كما في تقرير تكلفة المشاريع', pc.projects.every((p) => bt.includes(p.code) && bt.includes(m(p.contribution))));
  ok('لوحة المالك: ما ينتظر الاعتماد (طلب الفني المعلق في البيانات)', /طلبات مصروف من الفنيين[^0-9]*1/.test(bt));
  await shot(o, 'p2-owner-board');
  await o.click('.kpi-l:has-text("النقد والبنوك") + .kpi-v'); await o.waitForSelector('.modal'); ok('لوحة المالك: الضغط على الرقم يعرض مصدره', (await o.textContent('.modal')).includes('299,223.54')); await o.keyboard.press('Escape');
  // ---------- عهد الفنيين ----------
  await o.click('.side >> text=عهد الفنيين'); await o.waitForSelector('text=العهدة حسب الفني');
  ok('العهد: مطابق لرصيد العهدة في الدفاتر', (await o.textContent('#main')).includes('مطابق: أرصدة الفنيين'));
  await o.click('button:has-text("صرف عهدة")'); await o.waitForSelector('#cu-t');
  await o.click('button:has-text("تسجيل صرف العهدة")'); await o.waitForSelector('.modal .callout.err');
  ok('العهد: لا تُصرف دون اختيار الفني', (await o.textContent('.modal')).includes('اختر الفني'));
  await o.selectOption('#cu-t', 'T1'); await o.fill('#cu-m', '800'); await o.click('button:has-text("تسجيل صرف العهدة")'); await o.waitForFunction(() => !document.querySelector('#cu-t'));
  const tr = L.state.transfers[L.state.transfers.length - 1];
  ok('العهد: التحويل سُجّل بالمحرك ومنسوب إلى T1', tr.amount === 800 && tr.to === 'CUST' && !!app.db.prepare("SELECT 1 FROM doc_dimensions d JOIN dimension_values v ON v.id = d.value_id WHERE d.coll = 'transfers' AND d.rec_id = ? AND v.code = 'T1'").get(tr.id));
  // الفني يصرف من العهدة ويعتمده المحاسب
  const tl = await fetch(base + '/api/login', { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'tech', password: 'Tech-pass-1' }) }); const tc = tl.headers.get('set-cookie').split(';')[0];
  const sb = await fetch(base + '/api/tech/submit', { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': 'application/json', Cookie: tc }, body: JSON.stringify({ clientId: 'ui' + crypto.randomBytes(10).toString('hex'), kind: 'expense', data: { category: 'مستلزمات التشغيل', total: 230, withVat: true, desc: 'أسلاك — من العهدة', projectId: 'PR1', date: D }, files: [] }) }).then((r) => r.json());
  const ap1 = await o.evaluate((id) => window.GXServer.op('approveExpense', { id }), sb.recordId);
  ok('شاشة لم تتحدث بعد طلب الفني: الاعتماد يُرفض ويُطلب إعادة المحاولة', ap1.stale === true);
  const ap2 = await o.evaluate((id) => window.GXServer.op('approveExpense', { id }), sb.recordId); ok('إعادة المحاولة بعد التحديث تعتمد الطلب', ap2.ok);
  await o.click('.side >> text=لوحة المالك'); await o.click('.side >> text=عهد الفنيين'); await o.waitForSelector('text=العهدة حسب الفني');
  let row = await o.textContent('tr:has-text("' + L.state.technicians.find((t) => t.id === 'T1').name + '")');
  ok('العهد: T1 استلم 800 وصرف 230 والرصيد لديه 570', row.includes('800.00') && row.includes('230.00') && row.includes('570.00'), row);
  await o.click('tr:has-text("' + L.state.technicians.find((t) => t.id === 'T1').name + '") button:has-text("تسوية")'); await o.waitForSelector('#cu-m');
  ok('العهد: التسوية تقترح رد الرصيد كاملاً', (await o.inputValue('#cu-m')) === '570');
  await o.click('button:has-text("تسجيل الاستلام")'); await o.waitForFunction(() => !document.querySelector('#cu-m'));
  await o.waitForSelector('text=مسواة');
  row = await o.textContent('tr:has-text("' + L.state.technicians.find((t) => t.id === 'T1').name + '")');
  ok('العهد: بعد الرد ⇒ مسواة والرصيد صفر', row.includes('مسواة') && row.includes('0.00'), row);
  await shot(o, 'p2-custody');
  // ---------- المستندات الواردة ----------
  await o.click('.side >> text=المستندات الواردة'); await o.waitForSelector('text=رفع مستند');
  const pdf = T.invoicePdf({ vendor: 'Najd Workshop', no: 'NW-310', date: D, amount: 600, vat: 90, desc: 'Oil change and tyre service' });
  await o.setInputFiles('input[aria-label="رفع مستند"]', { name: 'workshop.pdf', mimeType: 'application/pdf', buffer: pdf });
  await o.waitForSelector('.modal >> text=اعتماد وتسجيل');
  const mt = await o.textContent('.modal');
  ok('المستندات: الحقول المستخرجة مع مصدرها', mt.includes('Najd Workshop') && mt.includes('NW-310') && mt.includes('من المستند'));
  ok('المستندات: التصنيف المقترح «صيانة المركبات» ومربوط بالمركبة', (await o.$eval('#dd-c', (x) => x.value)) === 'صيانة المركبات' && (await o.$eval('#dd-vh', (x) => x.value)) !== '');
  ok('المستندات: لا شيء سُجّل قبل الاعتماد', !L.state.expenses.some((e) => e.docRef === 'NW-310'));
  await shot(o, 'p2-inbox-review');
  await o.selectOption('#dd-p', 'PR2');
  await o.click('button:has-text("اعتماد وتسجيل")'); await o.waitForFunction(() => !document.querySelector('#dd-c'), null, { timeout: 8000 });
  const ex = L.state.expenses.find((e) => e.docRef === 'NW-310');
  ok('المستندات: بعد الاعتماد سُجّل المصروف بالمحرك (600 + 90) ومشروعه PR2', !!ex && ex.amount === 600 && ex.vat === 90 && ex.projectId === 'PR2' && ex.category === 'صيانة المركبات');
  ok('المستندات: التصحيح البشري (المشروع) مسجل في تاريخ المستند', !!app.db.prepare("SELECT 1 FROM fin_doc_events WHERE action = 'edited' AND detail LIKE '%PR2%'").get());
  await o.click('[role=tab]:has-text("مسجلة")'); ok('المستندات: يظهر في «مسجلة»', (await o.textContent('#main')).includes('workshop.pdf'));
  // ---------- الشريك ----------
  const p = await open('part', 'Part-pass-1'); await p.waitForSelector('text=حسابك'); await p.waitForSelector('text=مستحقاتك المفتوحة');
  const pt = await p.textContent('#main'); const ps = G.partnerSummary(L.state, 'P2');
  ok('الشريك: يرى مساهمته وحصته والمستلم والمستحق من المحرك', [ps.original + ps.additional, ps.divAccrued, ps.divPaid].every((v) => pt.includes(m(G.r2(v)))));
  ok('الشريك: لا يرى أسماء الشركاء الآخرين', L.state.partners.filter((x) => x.id !== 'P2').every((x) => !pt.includes(x.name)));
  ok('الشريك: يرى ملخص الشركة', pt.includes(m(G.dashboard(L.state, from, D, D).pnl.revenue)));
  await shot(p, 'p2-partner');
  // ---------- الجوال ----------
  const mo = await open('acc', 'Acc-pass-12', { width: 390, height: 844 }); await mo.waitForSelector('.main', { timeout: 15000 });
  for (const pg of ['board', 'custody', 'inbox']) {
    await mo.goto(base + '/app/#' + pg); await mo.reload(); await mo.waitForSelector('.page-intro', { timeout: 10000 });
    const ov = await mo.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok('الجوال 390px: صفحة ' + pg + ' بلا تمرير أفقي', ov <= 1, ov);
  }
  await shot(mo, 'p2-mobile-inbox');
  const pm = await open('part', 'Part-pass-1', { width: 390, height: 844 }); await pm.waitForSelector('text=مستحقاتك المفتوحة');
  ok('الجوال 390px: لوحة الشريك بلا تمرير أفقي', (await pm.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 1);
  ok('القيود متوازنة وفحوص السلامة سليمة بعد كل ما سبق', G.ledgerCheck(L.state).ok && G.invariants(L.state).every((x) => x.pass));
  ok('لا أخطاء في الصفحات', !errs.length, errs);
  await b.close(); await app.close();
  T.done('phase2-ui');
})().catch((e) => { console.error(e); process.exit(1); });
