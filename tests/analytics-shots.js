// node tests/analytics-shots.js <url> <outdir> [width] [scale] — لقطات تبويبات صفحة التحليل المالي (للمراجعة فقط)
const { chromium } = require('playwright');
(async () => { const [base, out, w = '1440', sc = '1'] = process.argv.slice(2);
 const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: +w, height: 900 }, deviceScaleFactor: +sc })).newPage();
 await p.goto(base); await p.waitForTimeout(1200);
 await p.evaluate(() => { localStorage.setItem('gridx.page', 'analytics'); localStorage.setItem('gridx.role', 'manager'); }); await p.reload(); await p.waitForTimeout(1200);
 const tabs = [['overview', 'لوحة التحليل'], ['projects', 'تكلفة المشاريع'], ['budget', 'الميزانية مقابل الفعلي'], ['custody', 'العهد والاستهلاك']];
 for (const [k, t] of tabs) { await p.click('.tabs button:has-text("' + t + '")'); await p.waitForTimeout(400); await p.screenshot({ path: `${out}/ana-${k}-${w}.png`, fullPage: true }); }
 await p.click('.tabs button:has-text("الميزانية مقابل الفعلي")'); await p.click('.seg button:has-text("حسب الشهر")'); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/ana-budget-month-${w}.png`, fullPage: true });
 await p.click('.tabs button:has-text("تكلفة المشاريع")'); await p.click('.ana-bar button:has-text("طباعة")'); await p.waitForTimeout(400); await p.screenshot({ path: `${out}/ana-print-${w}.png`, fullPage: false });
 await b.close(); })();
