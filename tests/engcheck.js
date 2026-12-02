// node engcheck.js <dir-with-engine.js-and-seed.js> [today]
const path = require('path'); const dir = path.resolve(process.argv[2]);
const G = require(dir + '/engine.js'); const { buildSeed } = require(dir + '/seed.js');
const s = buildSeed(); const T = process.argv[3] || '2026-12-02';
const from = (s.settings.fyStart || T.slice(0, 4) + '-01-01');
const d = G.dashboard(s, from, T);
console.log('cash', d.cash, '| opProfit', d.pnl.opProfit, '| revenue', d.pnl.revenue, '| opex', d.pnl.opex);
console.log('series', JSON.stringify(G.monthlySeries(s, 6)).slice(0, 700));
console.log('byCat', JSON.stringify(d.pnl.byCat));
console.log('invariants failing', G.invariants(s).filter((x) => !x.pass).length, 'of', G.invariants(s).length);
