const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
 const errs = []; p.on('pageerror', (e) => errs.push(e.message));
 await p.goto(process.argv[2]); await p.waitForTimeout(1500);
 const r = await p.evaluate(() => { const G = window.GX; const seed = window.GXSeed.buildSeed;
   const st = window.GXTests.runSelfTests(G, seed); const md = window.GXTests.runMandatory(G, seed);
   return { self: [st.filter((x) => x.pass).length, st.length, st.filter((x) => !x.pass).map((x) => x.name).slice(0, 5)], mand: [md.filter((x) => x.pass).length, md.length, md.filter((x) => !x.pass).map((x) => x.name).slice(0, 5)] }; });
 console.log(JSON.stringify(r)); console.log('errors', errs.length ? errs : 'none'); await b.close(); })();
