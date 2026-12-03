'use strict';
// المرحلة الثالثة في متصفح حقيقي: أرقام لوحة المالك مقابل المحرك، تصحيح إجمالي الفاتورة، انقطاع الخادم أثناء الحفظ،
// إدارة الحسابات من المالك، تغيير كلمة المرور للشريك. بيانات تجريبية فقط.
const path = require('path'), crypto = require('crypto'); const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const T = require('./helpers'); const { ok } = T; const { createServer } = require('../server');
const ROOT = path.join(__dirname, '..', '..');
const SHOTS = process.env.GX_SHOTS || null;
(async () => {
  execFileSync('python3', [path.join(ROOT, 'tools', 'build-server.py')], { stdio: 'ignore' });
  const work = T.tmpDir('p3ui'); const fx = T.demoBackupFile(work); const data = path.join(work, 'data'); const CLI = path.join(__dirname, '..', 'cli.js');
  execFileSync(process.execPath, ['--no-warnings', CLI, 'import', fx.file, data]);
  const add = (u, r, pw, extra) => execFileSync(process.execPath, ['--no-warnings', CLI, 'add-user', data, u, r].concat(extra || []), { env: Object.assign({}, process.env, { GRIDX_PASSWORD: pw }) });
  add('owner', 'owner', 'Owner-pass-1', ['--name', 'المالك']); add('acc', 'accountant', 'Acc-pass-12', ['--name', 'المحاسب']); add('part', 'partner', 'Part-pass-1', ['--partner', 'P3']); add('tech', 'technician', 'Tech-pass-1', ['--tech', 'T1', '--name', 'فني الاختبار']);
  let app = createServer({ dataDir: data }); const port = await app.listen(0); const base = 'http://127.0.0.1:' + port;
  const G = app.E.G; let L = app.ledger; const D = G.todayISO(); const from = L.state.settings.fiscalYearStart || D.slice(0, 4) + '-01-01';
  const m = (v) => G.r2(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const b = await chromium.launch(); const errs = [];
  async function open(u, p, path0, vw) { const ctx = await b.newContext({ viewport: vw || { width: 1280, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 }); const pg = await ctx.newPage(); pg.on('pageerror', (e) => { if (e.message !== 'login') errs.push(u + ': ' + e.message); });
    await pg.goto(base + path0); await pg.waitForSelector('#u'); await pg.fill('#u', u); await pg.fill('#p', p); await pg.click('button[type=submit]'); return pg; }
  const shot = async (pg, n) => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: true }); };

  /* ---------- لوحة المالك: كل رقم مطلوب = المحرك ---------- */
  const o = await open('owner', 'Owner-pass-1', '/app/'); await o.waitForSelector('.side', { timeout: 15000 });
  await o.click('.side >> text=لوحة المالك'); await o.waitForSelector('text=تحتاج قرارك'); await o.click('#main .seg >> text=هذه السنة'); await o.waitForSelector('.kpi-l:text-is("العهد لدى الفنيين") ~ .kpi-s:has-text("فني")'); await o.waitForSelector('.kpi-l:has-text("إيرادات هذه السنة")');
  const kp = await o.evaluate(() => Object.fromEntries([...document.querySelectorAll('.kpi')].map((k) => [k.querySelector('.kpi-l').textContent.trim(), k.querySelector('.kpi-v').textContent.trim()])));
  const s = L.state; const d = G.dashboard(s, from, D, D);
  const exp = {
    'إيرادات هذه السنة': d.pnl.revenue, 'مصروفات هذه السنة': d.pnl.opex, 'الربح التشغيلي': d.pnl.opProfit, 'النقد والبنوك': d.cash,
    'المستحقات من العميل': d.approvedUncollected,
    'الالتزامات المستحقة': G.sum(G.obligations(s, D).filter((x) => x.amount > 0 && x.due && G.daysBetween(D, x.due) <= 30), (x) => x.amount),
    'العهد لدى الفنيين': G.sum(d.accts.filter((a) => a.type === 'custody'), (a) => a.balance),
    'مستحقات الشركاء': G.r2(d.partnerLiab + d.divUnpaid),
    'مساهمات الشركاء': G.sum(s.partners, (p) => { const x = G.partnerSummary(s, p.id); return x.original + x.additional; }),
  };
  Object.entries(exp).forEach(([l, v]) => ok('لوحة المالك: «' + l + '» = المحرك (' + m(v) + ')', kp[l] != null && kp[l].includes(m(v)), [kp[l], m(v)]));
  ok('لوحة المالك: الأرقام المرجعية للبيانات التجريبية', kp['النقد والبنوك'].includes('299,223.54') && kp['الربح التشغيلي'].includes('122,793.96'));
  const bt = await o.textContent('#main');
  ok('لوحة المالك: قائمة الالتزامات القريبة تعرض الالتزامات فعلاً (كانت فارغة دائماً قبل الإصلاح)', !bt.includes('لا التزامات مستحقة خلال 30 يوماً') && G.obligations(s, D).some((x) => bt.includes(m(x.amount))));
  await o.click('.kpi-l:has-text("مستحقات الشركاء") + .kpi-v'); await o.waitForSelector('.modal');
  ok('لوحة المالك: مصدر «مستحقات الشركاء» يُعرض عند الضغط', (await o.textContent('.modal')).includes(m(d.partnerLiab))); await o.keyboard.press('Escape');
  await o.click('.kpi-l:has-text("العهد لدى الفنيين") + .kpi-v'); await o.waitForSelector('text=العهدة حسب الفني');
  ok('لوحة المالك: الضغط على العهد يفتح صفحة عهد الفنيين', true);
  await o.click('.side >> text=لوحة المالك'); await o.waitForSelector('text=تحتاج قرارك'); await shot(o, 'p3-owner-board');

  /* ---------- المستندات: تصحيح الإجمالي ثم الاعتماد ---------- */
  await o.click('.side >> text=المستندات الواردة'); await o.waitForSelector('text=رفع مستند');
  const pdf = T.invoicePdf({ vendor: 'Qassim Electrical Supplies (TEST)', no: 'QE-77', date: D, amount: 1000, vat: 105, desc: 'Fuses' });
  await o.setInputFiles('input[aria-label="رفع مستند"]', { name: 'qe-77.pdf', mimeType: 'application/pdf', buffer: pdf });
  await o.waitForSelector('.modal >> text=اعتماد وتسجيل');
  ok('مستند: حقل «الإجمالي في الفاتورة» ظاهر بالقيمة المستخرجة', (await o.inputValue('#dd-tot')).replace(/,/g, '') .startsWith('1105'), await o.inputValue('#dd-tot'));
  await o.fill('#dd-t', '150'); await o.fill('#dd-tot', '1150'); await o.selectOption('#dd-c', 'مستلزمات التشغيل'); await o.selectOption('#dd-p', 'PR1');
  await o.click('.modal button:has-text("حفظ التصحيح")'); await o.waitForSelector('.modal >> text=حُفظ التصحيح');
  await o.click('button:has-text("اعتماد وتسجيل")'); await o.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 8000 }).catch(() => {}); // المودال يُغلق بعد مزامنة الإصدار
  const qe = L.state.expenses.find((e) => e.docRef === 'QE-77');
  ok('مستند: بعد تصحيح الضريبة والإجمالي يُعتمد بالمحرك (1,000 + 150)', !!qe && qe.amount === 1000 && qe.vat === 150, qe || await o.textContent('.modal').catch(() => ''));

  /* ---------- انقطاع الخادم أثناء الحفظ ---------- */
  const v0 = L.version; const n0 = L.state.transfers.length;
  await app.close();
  const off = await o.evaluate(() => window.GXServer.op('addTransfer', { from: 'BANK', to: 'CASH', amount: 50, date: window.GX.todayISO(), note: 'أثناء الانقطاع' }));
  ok('انقطاع: العملية لا تُحفظ والرسالة صريحة «لم يُحفظ شيء»', !off.ok && off.offline && /لم يُحفظ شيء/.test(off.error), off);
  await o.waitForTimeout(300);
  app = createServer({ dataDir: data }); await app.listen(port); L = app.ledger;
  ok('انقطاع: بعد إعادة تشغيل الخادم البيانات كما هي (لا ضياع ولا عملية جزئية)', L.version === v0 && L.state.transfers.length === n0 && G.invariants(L.state).every((x) => x.pass));
  const again = await o.evaluate(() => window.GXServer.op('addTransfer', { from: 'BANK', to: 'CASH', amount: 50, date: window.GX.todayISO(), note: 'أثناء الانقطاع' }));
  ok('انقطاع: إعادة المحاولة بعد عودة الاتصال تُسجَّل مرة واحدة', again.ok && L.state.transfers.length === n0 + 1, again);
  await o.waitForSelector('text=متصل بالخادم', { timeout: 15000 }).catch(() => {});
  ok('انقطاع: شريط الحالة يعود إلى «متصل بالخادم»', (await o.textContent('body')).includes('متصل بالخادم'));

  /* ---------- مكتب المالك: إيقاف حساب الفني وتعيين كلمة مرور ---------- */
  const of = await open('owner', 'Owner-pass-1', '/office/'); await of.waitForSelector('[role=tab]:has-text("المستخدمون والأجهزة")');
  await of.click('[role=tab]:has-text("المستخدمون والأجهزة")'); await of.waitForSelector('tr:has-text("فني الاختبار") button');
  of.once('dialog', (dl) => dl.accept()); await of.click('tr:has-text("فني الاختبار") button:has-text("إيقاف الحساب")');
  await of.waitForSelector('text=أُوقف الحساب');
  ok('مكتب: المالك يوقف حساب الفني بزر واحد', !app.db.prepare("SELECT active FROM users WHERE username = 'tech'").get().active);
  await of.waitForSelector('tr:has-text("فني الاختبار") button:has-text("تفعيل الحساب")'); await of.click('tr:has-text("فني الاختبار") button:has-text("تفعيل الحساب")');
  await of.waitForSelector('text=فُعّل الحساب');
  await of.selectOption('#rp-u', 'tech'); await of.fill('#rp-p', 'Tech-new-pass-5'); await of.click('button:has-text("تعيين كلمة المرور")'); await of.waitForSelector('text=عُيّنت كلمة مرور جديدة');
  const tl = await fetch(base + '/api/login', { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'tech', password: 'Tech-new-pass-5' }) });
  ok('مكتب: الفني مفعّل ويدخل بكلمة المرور التي عيّنها المالك', tl.status === 200);
  await shot(of, 'p3-office-users');

  /* ---------- الشريك: يرى مستحقاته ويغيّر كلمة مروره ---------- */
  const p = await open('part', 'Part-pass-1', '/office/', { width: 390, height: 844 }); await p.waitForSelector('text=مستحقاتك المفتوحة');
  const pt = await p.textContent('#main'); const ps = G.partnerSummary(L.state, 'P3');
  ok('الشريك: مستحقاته المفتوحة (أرباح غير مدفوعة ' + m(ps.divRemaining) + ') ظاهرة', pt.includes(m(ps.divRemaining)));
  await p.click('[role=tab]:has-text("حسابي")'); await p.waitForSelector('#pw-c');
  await p.fill('#pw-c', 'Part-pass-1'); await p.fill('#pw-n', 'Part-new-pass-9'); await p.fill('#pw-n2', 'Part-new-pass-8'); await p.click('button:has-text("تغيير كلمة المرور")');
  ok('الشريك: عدم تطابق التأكيد يُكشف قبل الإرسال برسالة واضحة', (await p.textContent('#main')).includes('غير متطابقتين'));
  await p.fill('#pw-c', 'Part-pass-1'); await p.fill('#pw-n', 'Part-new-pass-9'); await p.fill('#pw-n2', 'Part-new-pass-9'); await p.click('button:has-text("تغيير كلمة المرور")');
  await p.waitForSelector('#u'); ok('الشريك: بعد التغيير يعود لشاشة الدخول برسالة توضح السبب', (await p.textContent('body')).includes('غُيّرت كلمة المرور'));
  await p.fill('#u', 'part'); await p.fill('#p', 'Part-new-pass-9'); await p.click('button[type=submit]'); await p.waitForSelector('text=مستحقاتك المفتوحة');
  ok('الشريك: الدخول بكلمة المرور الجديدة', true);
  ok('الشريك: لا تمرير أفقي على الجوال في «حسابي»', await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1);

  ok('لا أخطاء JavaScript في الصفحات', errs.length === 0, errs);
  await b.close(); await app.close();
  T.done('readiness-ui');
})().catch((e) => { console.error(e); process.exit(1); });
