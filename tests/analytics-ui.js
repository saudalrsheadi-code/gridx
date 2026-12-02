// node tests/analytics-ui.js <url> — اختبار واجهة «التحليل المالي للإدارة»: الأدوار، التبويبات، الطباعة، Excel، وعدم تغير البيانات المحفوظة
const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  let pass = 0, fail = 0; const ok = (n, c, d) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c || !d ? '' : ' — ' + d)); };
  const go = async (pg, role) => { await p.evaluate(([pg, role]) => { localStorage.setItem('gridx.page', pg); localStorage.setItem('gridx.role', role); }, [pg, role]); await p.reload(); await p.waitForTimeout(900); };
  await p.goto(process.argv[2]); await p.waitForTimeout(1500);
  await go('dashboard', 'manager');
  const snap = () => p.evaluate(() => { const s = localStorage.getItem('gridx.state.v3'); const st = JSON.parse(s); return { s, j: window.GX.journal(st).length, log: (st.log || []).length, audit: (st.audit || []).length }; });
  const before = await snap();
  const TABS = ['لوحة التحليل', 'تكلفة المشاريع', 'الميزانية مقابل الفعلي', 'العهد والاستهلاك'];

  for (const role of ['manager', 'accountant']) {
    await go('analytics', role);
    const h1 = await p.$eval('.top-title h1', (e) => e.innerText).catch(() => '');
    ok('[' + role + '] الصفحة تفتح', /التحليل المالي/.test(h1), h1);
    for (const t of TABS) {
      await p.click('.tabs button:has-text("' + t + '")'); await p.waitForTimeout(300);
      const len = await p.$eval('#main', (m) => m.innerText.length);
      ok('[' + role + '] تبويب «' + t + '» يعرض محتوى', len > 300, len);
    }
  }
  for (const role of ['partner']) {
    await go('analytics', role);
    const h1 = await p.$eval('.top-title h1', (e) => e.innerText).catch(() => '');
    const inSide = await p.evaluate((r) => [].concat(...window.GXNav.sideFor(r).map((x) => x[1])).includes('analytics'), role);
    ok('[' + role + '] لا يصل إلى الصفحة ولا تظهر في قائمته', !/التحليل المالي/.test(h1) && !inSide, h1);
  }

  // الفني: بوابته كما هي، بلا صفحة التحليل، وزر «الإبلاغ عن عطل» باقٍ
  await go('analytics', 'technician');
  const tv = await p.evaluate(() => ({ txt: document.body.innerText, fault: [...document.querySelectorAll('button.tbtn.err')].map((b) => b.innerText.replace(/\s+/g, ' ').trim()) }));
  ok('[technician] لا تظهر له صفحة التحليل المالي', !/التحليل المالي للإدارة/.test(tv.txt));
  ok('[technician] زر «الإبلاغ عن عطل» باقٍ كما هو', tv.fault.length === 1 && tv.fault[0].startsWith('الإبلاغ عن عطل'), tv.fault.join('|'));
  // الأرقام في لوحة التحليل = الأرقام المرجعية
  await go('analytics', 'manager');
  const txt = await p.$eval('#main', (m) => m.innerText);
  ['299,223.54', '122,793.96', '203,000.00', '80,206.04', '65,250.00'].forEach((n) => ok('اللوحة تعرض ' + n, txt.includes(n)));

  ok('تذييل المنصة الحرفي ظاهر في الصفحة', await p.$eval('.site-foot', (f) => f.innerText.includes('إعداد وتطوير م. سعود بن خضر الرشيدي')).catch(() => false));
  // مصدر الرقم
  await p.click('.ana-card .st-v >> nth=0'); await p.waitForTimeout(400);
  const modal = await p.$eval('.modal', (m) => m.innerText).catch(() => '');
  ok('النقر على بطاقة يفتح مصدر الرقم', /مصدر الرقم/.test(modal), modal.slice(0, 60));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  // المراجعة النهائية: تمييز التقديري عن الفعلي، ولا حكم بالتجاوز من التقدير
  await p.click('.tabs button:has-text("الميزانية مقابل الفعلي")'); await p.waitForTimeout(300);
  await p.click('#main .seg button:has-text("حسب الشهر")'); await p.waitForTimeout(300);
  const mv = await p.evaluate(() => { const m = document.querySelector('#main');
    return { legend: !!m.querySelector('.ana-legend .sw.est'), tags: m.querySelectorAll('thead .ana-est-tag').length, estCells: m.querySelectorAll('tbody td.ana-est').length,
      negInEst: m.querySelectorAll('td.ana-est .neg, td.ana-est.neg').length, warnCallout: !!m.querySelector('.callout.warn, .callout.err'), heads: [...m.querySelectorAll('thead th')].map((t) => t.innerText.trim()), text: m.innerText }; });
  ok('العرض الشهري: مفتاح «فعلي/تقديري» ظاهر', mv.legend);
  ok('العرض الشهري: ثلاثة أعمدة موسومة «تقديري» ومظللة', mv.tags === 3 && mv.estCells > 0, mv.tags + ' / ' + mv.estCells);
  ok('العرض الشهري: الأرقام التقديرية بلا لون تحذير أحمر', mv.negInEst === 0, mv.negInEst);
  ok('العرض الشهري: لا عمود «انحراف» ولا «تجاوز» حاسم', !mv.heads.some((h) => /^(الانحراف|التجاوز)$/.test(h)), mv.heads.join('|'));
  ok('العرض الشهري: التنبيه توضيحي لا تحذيري، ويذكر أن التوزيع تقديري ومتساوٍ', !mv.warnCallout && /تقديري/.test(mv.text) && /بالتساوي/.test(mv.text));
  await p.click('#main .seg button:has-text("حسب المشروع")'); await p.waitForTimeout(300);
  const pv = await p.evaluate(() => document.querySelector('#main').innerText);
  ok('عرض المشروع: الحالة «من الفعلي» ومؤشر السرعة موسوم تقديرياً', /الحالة \(من الفعلي\)/.test(pv) && /مؤشر السرعة/.test(pv) && !/الإنفاق أسرع من المدة/.test(pv.replace(/مؤشر.*/g, '')));
  await p.click('#main .seg button:has-text("حسب الشهر")'); await p.waitForTimeout(200);
  await p.click('.ana-bar button:has-text("طباعة")'); await p.waitForTimeout(400);
  ok('الطباعة: الأعمدة التقديرية مميزة في المستند', await p.$$eval('#doc-print td.ana-est', (x) => x.length).catch(() => 0) > 0);
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.click('.tabs button:has-text("العهد والاستهلاك")'); await p.waitForTimeout(300);
  const ct = await p.evaluate(() => document.querySelector('#main').innerText);
  ok('العهد: توضيح أن الاستكمال يتطلب ربط التحويلات بالفنيين في مرحلة لاحقة', /مرحلة لاحقة/.test(ct) && /ربط كل تحويل/.test(ct));
  ok('العهد: العهدة المستلمة لكل فني «غير قابل للإثبات» لا رقماً', /غير قابل للإثبات/.test(ct));

  // الطباعة وExcel لكل تبويب
  for (const t of TABS) {
    await p.click('.tabs button:has-text("' + t + '")'); await p.waitForTimeout(300);
    await p.click('.ana-bar button:has-text("طباعة")'); await p.waitForTimeout(400);
    const doc = await p.$eval('#doc-print', (d) => d.innerText.length).catch(() => 0);
    ok('[' + t + '] معاينة الطباعة (#doc-print) تُنشأ', doc > 200, doc);
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }), p.click('.ana-bar button:has-text("تصدير Excel")')]);
    const file = await dl.path(); const b64 = fs.readFileSync(file).toString('base64');
    const info = await p.evaluate((b64) => { const wb = window.XLSX.read(b64, { type: 'base64' }); const M = window.GXImport.META; const meta = wb.Sheets[M] ? window.XLSX.utils.sheet_to_json(wb.Sheets[M], { header: 1 }) : null;
      const hidden = (wb.Workbook && wb.Workbook.Sheets || []).filter((s) => s.Hidden).map((s) => s.name);
      return { names: wb.SheetNames, meta: meta ? JSON.stringify(meta) : null, hidden, rtl: !!(wb.Workbook && wb.Workbook.Views && wb.Workbook.Views[0] && wb.Workbook.Views[0].RTL) }; }, b64);
    ok('[' + t + '] ملف Excel صالح بأوراق بيانات (' + (info.names.length - 1) + ')', info.names.length >= 2, info.names.join(','));
    ok('[' + t + '] ورقة التعريف مخفية ونوعها «تقرير» فيُرفض عند الاستيراد', !!info.meta && /report/.test(info.meta) && info.hidden.length === 1, info.meta);
    ok('[' + t + '] الملف من اليمين لليسار', info.rtl);
  }

  // تغيير الفترة
  await p.click('.tabs button:has-text("لوحة التحليل")');
  const segs = await p.$$eval('.ana-bar .seg button', (bs) => bs.map((x) => x.innerText.trim()));
  for (let i = 0; i < segs.length; i++) { await p.click('.ana-bar .seg button >> nth=' + i); await p.waitForTimeout(250); }
  await p.click('.ana-bar .seg button >> nth=0'); await p.waitForTimeout(250);
  ok('تغيير الفترة (' + segs.length + ' خيارات) دون أخطاء', segs.length > 0 && !errs.length, errs[0]);

  // الجوال
  await p.setViewportSize({ width: 390, height: 844 });
  for (const t of TABS) { await p.click('.tabs button:has-text("' + t + '")'); await p.waitForTimeout(250);
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); ok('[390px] «' + t + '» بلا تمرير أفقي للصفحة', ov <= 1, ov); }

  // البيانات المحفوظة لم تتغير
  const after = await snap();
  ok('البيانات المحفوظة (gridx.state.v3) مطابقة حرفياً قبل وبعد', after.s === before.s);
  ok('عدد القيود لم يتغير (' + before.j + ')', after.j === before.j, before.j + ' → ' + after.j);
  ok('سجل العمليات وسجل التدقيق لم يتغيرا', after.log === before.log && after.audit === before.audit);
  ok('لا أخطاء في الصفحة أو وحدة التحكم', !errs.length, errs.slice(0, 3).join(' | '));
  console.log('\nanalytics UI: ' + pass + ' passed, ' + fail + ' failed');
  await b.close(); process.exit(fail ? 1 : 0);
})();
