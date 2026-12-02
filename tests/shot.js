// node shot.js <url-base> <outdir> <prefix> page1,page2 [w] [h] [role]
const { chromium } = require('playwright');
(async () => { const [base, out, pre, pages, w = '1440', hh = '900', role = 'manager'] = process.argv.slice(2);
 const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: +w, height: +hh } }); const p = await ctx.newPage();
 const errs = []; p.on('pageerror', (e) => errs.push(e.message));
 await p.goto(base); await p.waitForTimeout(1500);
 for (const pg of pages.split(',')) {
   await p.evaluate(([pg, role]) => { localStorage.setItem('gridx.page', pg); localStorage.setItem('gridx.role', role); }, [pg, role]); await p.reload(); await p.waitForTimeout(1300);
   await p.screenshot({ path: `${out}/${pre}-${pg}.png`, fullPage: true });
 }
 console.log('errors', errs.length ? errs : 'none'); await b.close(); })();
