'use strict';
// المرحلة الرابعة في متصفح حقيقي: لوحة المالك (الأرقام = المحرك، والضغط يفتح العمليات)، المستندات والضريبة (التصنيف والاعتماد)،
// الإقفال الشهري (طلب المحاسب ثم اعتماد المالك)، المتابعة المالية والملخص اليومي، الفترات الجاهزة في التقارير، والجوال. بيانات تجريبية فقط.
const path = require('path'); const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const T = require('./helpers'); const { ok } = T; const { createServer } = require('../server');
const ROOT = path.join(__dirname, '..', '..'); const SHOTS = process.env.GX_SHOTS || null;
(async () => {
  execFileSync('python3', [path.join(ROOT, 'tools', 'build-server.py')], { stdio: 'ignore' });
  const work = T.tmpDir('p4ui'); const fx = T.demoBackupFile(work); const data = path.join(work, 'data'); const CLI = path.join(__dirname, '..', 'cli.js');
  execFileSync(process.execPath, ['--no-warnings', CLI, 'import', fx.file, data]);
  const add = (u, r, pw, extra) => execFileSync(process.execPath, ['--no-warnings', CLI, 'add-user', data, u, r].concat(extra || []), { env: Object.assign({}, process.env, { GRIDX_PASSWORD: pw }) });
  add('owner', 'owner', 'Owner-pass-1', ['--name', 'المالك']); add('acc', 'accountant', 'Acc-pass-12', ['--name', 'المحاسب']);
  const app = createServer({ dataDir: data }); const port = await app.listen(0); const base = 'http://127.0.0.1:' + port;
  const G = app.E.G; const L = app.ledger; const D = G.todayISO(); const Y0 = D.slice(0, 4) + '-01-01';
  const m = (v) => G.r2(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const b = await chromium.launch(); const errs = [];
  async function open(u, p, vw) { const ctx = await b.newContext({ viewport: vw || { width: 1280, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 }); const pg = await ctx.newPage(); pg.on('pageerror', (e) => { if (!/^(login|tech|partner)$/.test(e.message)) errs.push(e.message); });
    await pg.goto(base + '/app/'); await pg.waitForSelector('#u'); await pg.fill('#u', u); await pg.fill('#p', p); await pg.click('button[type=submit]'); await pg.waitForSelector('.side', { timeout: 15000 }); return pg; }
  const shot = async (pg, n) => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: true }); };
  const kpis = (pg) => pg.evaluate(() => Object.fromEntries([...document.querySelectorAll('#main .kpi')].map((k) => [k.querySelector('.kpi-l').textContent.trim(), k.querySelector('.kpi-v').textContent.trim()])));

  /* ---------- لوحة المالك ---------- */
  const o = await open('owner', 'Owner-pass-1');
  await o.click('.side >> text=لوحة المالك'); await o.waitForSelector('text=تحتاج قرارك'); await o.waitForSelector('text=تنبيهات مهمة');
  let kp = await kpis(o); const s = L.state; const dm = G.dashboard(s, D.slice(0, 8) + '01', D, D);
  ok('لوحة المالك: تفتح على «هذا الشهر» وأرقامه = المحرك', kp['إيرادات هذا الشهر'] && kp['إيرادات هذا الشهر'].includes(m(dm.pnl.revenue)) && kp['مصروفات هذا الشهر'].includes(m(dm.pnl.opex)) && kp['الربح التشغيلي'].includes(m(dm.pnl.opProfit)), kp);
  await o.click('#main .seg >> text=هذه السنة'); await o.waitForSelector('.kpi-l:has-text("إيرادات هذه السنة")'); await o.waitForTimeout(300);
  kp = await kpis(o); const dy = G.dashboard(s, Y0, D, D);
  const oblD = G.obligations(s, D).filter((x) => x.amount > 0 && x.due && G.daysBetween(D, x.due) <= 30);
  const exp = { 'النقد والبنوك': dy.cash, 'إيرادات هذه السنة': dy.pnl.revenue, 'مصروفات هذه السنة': dy.pnl.opex, 'الربح التشغيلي': dy.pnl.opProfit, 'المستحقات من العميل': dy.approvedUncollected,
    'الالتزامات المستحقة': G.sum(oblD, (x) => x.amount), 'العهد لدى الفنيين': G.sum(dy.accts.filter((a) => a.type === 'custody'), (a) => a.balance), 'مستحقات الشركاء': G.r2(dy.partnerLiab + dy.divUnpaid) };
  Object.entries(exp).forEach(([l, v]) => ok('لوحة المالك: «' + l + '» = المحرك (' + m(v) + ')', kp[l] != null && kp[l].includes(m(v)), [kp[l], m(v)]));
  ok('لوحة المالك: الأرقام المرجعية (النقد 299,223.54 والربح 122,793.96)', kp['النقد والبنوك'].includes('299,223.54') && kp['الربح التشغيلي'].includes('122,793.96'));
  for (const [l, want] of [['مصروفات هذه السنة', m(dy.pnl.opex)], ['الالتزامات المستحقة', 'فتح'], ['النقد والبنوك', '299,223.54']]) {
    await o.click('.kpi-l:has-text("' + l + '") + .kpi-v'); await o.waitForSelector('.modal');
    const mt = await o.textContent('.modal'); ok('لوحة المالك: الضغط على «' + l + '» يعرض العمليات التي كوّنته', mt.includes(want) && (await o.$$('.modal button:has-text("فتح")')).length > 0, mt.slice(0, 200));
    await o.keyboard.press('Escape'); await o.waitForTimeout(150);
  }
  await o.click('.kpi-l:has-text("مصروفات هذه السنة") + .kpi-v'); await o.waitForSelector('.modal'); await o.click('.modal button:has-text("فتح") >> nth=0');
  await o.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 5000 }).catch(() => {});
  ok('لوحة المالك: «فتح» من تفاصيل الرقم ينتقل إلى السجل نفسه', (await o.textContent('h1')).includes('المصروفات'), await o.textContent('h1'));
  for (let i = 0; i < 3 && (await o.$('.modal, .drawer')); i++) { await o.keyboard.press('Escape'); await o.waitForTimeout(200); }
  await o.click('.side >> text=لوحة المالك'); await o.waitForSelector('text=تنبيهات مهمة');
  await o.click('#main .callout button:has-text("بانتظار التصنيف")'); await o.waitForSelector('text=طلبات الفنيين بانتظار التصنيف');
  ok('لوحة المالك: التنبيه يفتح الصفحة المعنية (المستندات والضريبة)', true);
  await o.click('.side >> text=لوحة المالك'); await o.waitForSelector('text=ملخص اليوم'); await shot(o, 'p4-owner-board');

  /* ---------- المستندات والضريبة: تصنيف طلب الفني واعتماده ---------- */
  const a = await open('acc', 'Acc-pass-12');
  await a.click('.side >> text=المستندات والضريبة'); await a.waitForSelector('text=طلبات الفنيين بانتظار التصنيف');
  const pend = s.expenses.find((e) => e.status === 'pending'); const tot = G.r2(pend.amount + pend.vat);
  await a.click('#main button:has-text("تصنيف واعتماد") >> nth=0'); await a.waitForSelector('#cf-dc');
  await a.selectOption('#cf-dc', 'tax_invoice'); await a.waitForSelector('#cf-vn');
  ok('تصنيف: «فاتورة ضريبية» تطلب الرقم الضريبي والضريبة ورقم الفاتورة', !!(await a.$('#cf-vat')) && !!(await a.$('#cf-ref')));
  await a.selectOption('#cf-dc', 'receipt'); await a.waitForFunction(() => !document.querySelector('#cf-vn'));
  ok('تصنيف: «إيصال عادي» يشرح أن المبلغ كاملاً مصروف دون ضريبة', (await a.textContent('.modal')).includes('يُسجَّل المبلغ كاملاً ' + m(tot)));
  await shot(a, 'p4-classify');
  await a.click('.modal button:has-text("تصنيف واعتماد")'); await a.waitForFunction(() => !document.querySelector('#cf-dc'), null, { timeout: 8000 });
  const pe = L.state.expenses.find((e) => e.id === pend.id);
  ok('تصنيف: الطلب اعتُمد بالإجمالي دون ضريبة مدخلات', pe.status === 'approved' && G.r2(pe.amount) === tot && pe.vat === 0, pe);
  await a.click('text=سجل المستندات والضريبة'); await a.click('#main .seg >> text=هذه السنة'); await a.waitForSelector('text=حسب نوع المستند');
  const reg = await a.textContent('#main');
  ok('سجل المستندات: يعرض نوع المستند وحالة الضريبة لكل مصروف', reg.includes('إيصال عادي (غير ضريبي)') && reg.includes(({ no_vat: 'لا ضريبة في المستند', not_deductible: 'ضريبة غير قابلة للخصم' })[app.db.prepare('SELECT vat_status FROM expense_class WHERE rec_id = ?').get(pend.id).vat_status]) && reg.includes('قبل تطبيق السياسة'));
  await shot(a, 'p4-vat-register');

  /* ---------- الإقفال الشهري: المحاسب يطلب، المالك يعتمد ---------- */
  await a.click('.side >> text=الإقفال الشهري'); await a.waitForSelector('text=الأشهر');
  await a.click('#main tr:has-text("نوفمبر 2026") button:has-text("مراجعة")'); await a.waitForSelector('.modal >> text=أرقام الشهر الآن');
  ok('إقفال: المحاسب لا يرى زر الاعتماد', !(await a.$('.modal button:has-text("اعتماد الإقفال")')));
  await a.click('.modal button:has-text("طلب الإقفال")'); await a.waitForSelector('.modal >> text=اكتب تأكيدك');
  await a.fill('#cl-t', 'راجعت نوفمبر والأشهر السابقة تُقفل تباعاً'); await a.click('.modal button:has-text("طلب الإقفال")');
  await a.waitForSelector('.modal >> text=طلب إقفال بانتظار المالك').catch(() => {});
  ok('إقفال: طلب المحاسب مسجل', app.db.prepare("SELECT status FROM month_close WHERE ym = '2026-11'").get().status === 'requested');
  await a.keyboard.press('Escape');
  await o.click('.side >> text=الإقفال الشهري'); await o.waitForSelector('text=الأشهر');
  await o.click('#main tr:has-text("نوفمبر 2026") button:has-text("مراجعة")'); await o.waitForSelector('.modal button:has-text("اعتماد الإقفال")');
  await o.click('.modal button:has-text("اعتماد الإقفال")'); await o.waitForSelector('.modal >> text=الأرقام عند الإقفال');
  ok('إقفال: المالك يعتمد من الشاشة ويظهر السجل', app.db.prepare("SELECT status FROM month_close WHERE ym = '2026-11'").get().status === 'closed' && (await o.textContent('.modal')).includes('اعتماد الإقفال'));
  await shot(o, 'p4-close'); await o.keyboard.press('Escape');
  await o.evaluate(() => window.GXServer.poll());
  const t0 = await o.evaluate(() => window.GXServer.op('addTransfer', { from: 'BANK', to: 'CASH', amount: 5, date: '2026-11-30', note: 'شهر مقفل' }));
  ok('إقفال: عملية بتاريخ مقفل من المنصة تُرفض برسالة مفهومة', !t0.ok && /مقفل/.test(t0.error), t0);

  /* ---------- المتابعة المالية والملخص اليومي ---------- */
  await o.click('.side >> text=المتابعة المالية'); await o.waitForSelector('#main >> text=متأخرة');
  ok('متابعة: الالتزامات المتأخرة معروضة', (await o.textContent('#main')).includes('متأخر'));
  await o.click('#main [role=tab]:has-text("الملخص اليومي")'); await o.waitForSelector('text=الملخص المالي اليومي');
  ok('ملخص يومي: النقد الآن = المحرك', (await o.textContent('#main')).includes(m(G.dashboard(L.state, Y0, D, D).cash)));
  ok('ملخص يومي: زر طباعة', !!(await o.$('#main button:has-text("طباعة")')));
  await shot(o, 'p4-daily');

  /* ---------- الفترات الجاهزة في التقارير ---------- */
  await o.click('.side >> text=التقارير'); await o.waitForSelector('.rep-view');
  const sel = await o.$('.rep-view select:has(option:text("الشهر الماضي"))');
  ok('تقارير: قائمة «فترة جاهزة» ظاهرة', !!sel);
  if (sel) { await sel.selectOption('prev'); const dates = await o.$$eval('.rep-view input[type=date]', (x) => x.map((y) => y.value));
    ok('تقارير: «الشهر الماضي» يضبط من/إلى على نوفمبر 2026', dates[0] === '2026-11-01' && dates[1] === '2026-11-30', dates);
    await sel.selectOption('quarter'); const q = await o.$$eval('.rep-view input[type=date]', (x) => x.map((y) => y.value)); ok('تقارير: «هذا الربع» من بداية الربع إلى اليوم', q[0] === '2026-10-01' && q[1] === D, q); }

  /* ---------- الجوال 390px ---------- */
  const mo = await open('owner', 'Owner-pass-1', { width: 390, height: 844 });
  for (const pg of ['board', 'vatdocs', 'followup', 'close']) {
    await mo.evaluate((p) => { location.hash = p; }, pg); await mo.reload(); await mo.waitForSelector('#main .page-intro', { timeout: 10000 }); await mo.waitForTimeout(800);
    const ov = await mo.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok('الجوال 390px: صفحة ' + pg + ' بلا تمرير أفقي', ov <= 1, ov);
  }
  ok('لا أخطاء في الصفحات', errs.length === 0, errs);
  await b.close(); await app.close();
  T.done('phase4-ui');
})().catch((e) => { console.error(e); process.exit(1); });
