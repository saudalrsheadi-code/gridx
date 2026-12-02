const { chromium } = require('playwright');
(async () => { const [base, pages, w = '390', role = 'manager'] = process.argv.slice(2); const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: +w, height: 844 } })).newPage();
 await p.goto(base); await p.waitForTimeout(1200);
 for (const pg of pages.split(',')) {
  await p.evaluate(([pg, role]) => { localStorage.setItem('gridx.page', pg); localStorage.setItem('gridx.role', role); }, [pg, role]); await p.reload(); await p.waitForTimeout(1100);
  const r = await p.evaluate(() => { const W = document.documentElement.clientWidth; const sw = document.documentElement.scrollWidth; const bad = [];
    if (sw > W) document.querySelectorAll('body *').forEach((el) => { const rc = el.getBoundingClientRect(); if ((rc.left < -1 || rc.right > W + 1) && rc.width > 0 && getComputedStyle(el).position !== 'fixed') { let par = el.parentElement, inScroll = false; while (par) { const o = getComputedStyle(par).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') { inScroll = true; break; } par = par.parentElement; } if (!inScroll) bad.push(el.tagName.toLowerCase() + '.' + String(el.className).split(' ').slice(0, 2).join('.') + ' [' + Math.round(rc.left) + ',' + Math.round(rc.right) + ']'); } });
    return { W, sw, bad: bad.slice(0, 6) }; });
  console.log(pg, w, r.sw > r.W ? 'OVERFLOW ' + r.sw : 'ok', r.bad.join(' | '));
 }
 await b.close(); })();
