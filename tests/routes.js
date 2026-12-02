const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
 const errs = []; p.on('pageerror', (e) => errs.push(e.message));
 await p.goto(process.argv[2]); await p.waitForTimeout(1500);
 const ALL = ['dashboard', 'alerts', 'projects', 'faults', 'technicians', 'vehicles', 'extracts', 'expenses', 'accounts', 'partners', 'loans', 'liabilities', 'distributions', 'reports', 'review', 'tools', 'acceptance', 'health', 'advanced', 'settings', 'data'];
 for (const role of ['manager', 'accountant', 'partner']) {
  const side = await p.evaluate((r) => window.GXNav.sideFor(r), role);
  const items = [].concat(...side.map((x) => x[1]));
  const rows = [];
  for (const pg of ALL) {
   await p.evaluate(([pg, role]) => { localStorage.setItem('gridx.page', pg); localStorage.setItem('gridx.role', role); }, [pg, role]); await p.reload(); await p.waitForTimeout(700);
   const r = await p.evaluate(() => ({ h1: (document.querySelector('.top-title h1') || {}).innerText, on: [...document.querySelectorAll('.side .nav button.on')].map((x) => x.innerText.trim()), main: (document.querySelector('#main') || {}).innerText ? document.querySelector('#main').innerText.length : 0 }));
   rows.push(pg + '→' + r.h1 + ' [' + (r.on.join('|') || 'لا شيء') + '] ' + (r.main > 50 ? '' : 'EMPTY'));
  }
  console.log('\n== ' + role + ' sidebar: ' + side.map((x) => (x[0] || '·') + ':' + x[1].join(',')).join('  '));
  console.log(rows.join('\n'));
 }
 // الأرقام المرجعية في اللوحة
 await p.evaluate(() => { localStorage.setItem('gridx.page', 'dashboard'); localStorage.setItem('gridx.role', 'manager'); }); await p.reload(); await p.waitForTimeout(1000);
 console.log('\ncards:', (await p.$$eval('.st', (els) => els.map((e) => e.querySelector('.st-l').innerText + '=' + e.querySelector('.st-v').innerText.replace(/\s+/g, ' ')))).join(' | '));
 await p.click('.st[aria-label="النقد المتاح الآن"] .st-v'); await p.waitForTimeout(500);
 console.log('source modal:', (await p.$eval('.modal', (m) => m.innerText.slice(0, 90).replace(/\n/g, ' ')).catch(() => 'NO MODAL')));
 console.log('errors', errs.length ? errs.slice(0, 5) : 'none'); await b.close(); })();
