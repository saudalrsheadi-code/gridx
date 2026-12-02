'use strict';
// بصمة مخرجات المحرك للمقارنة التاريخية: كل قيد، وكل حساب (رصيد نهاية كل شهر)، وكل مستند (مخرجاته المحسوبة)، والتقارير وفحوص السلامة.
// تُحسب دائماً بمحرك ذي ساعة ثابتة (asOf) حتى لا يؤثر «تاريخ اليوم» على المقارنة.
const { sha256, canon } = require('./util');
function journalOf(G, s) { return G.journal(s); }
function fingerprint(G, s, asOf) {
  const items = {}; const add = (sec, key, val) => { (items[sec] = items[sec] || {})[key] = sha256(canon(val)); };
  const J = journalOf(G, s);
  J.forEach((e, i) => add('journal', String(e.id || 'idx' + i), e));
  add('journalOrder', 'ids', J.map((e) => e.id));
  // أرصدة الحسابات: الرصيد التراكمي في نهاية كل شهر لكل حساب (ولكل حساب فرعي إن وُجد)
  const months = {}; const bal = {};
  J.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).forEach((e) => (e.lines || []).forEach((l) => {
    const acc = l.acc || l.account || l.code; const key = acc + (l.sub ? '/' + l.sub : ''); const m = String(e.date || '').slice(0, 7);
    bal[key] = Math.round((bal[key] || 0) + Math.round((Number(l.dr) || 0) * 100) - Math.round((Number(l.cr) || 0) * 100));
    (months[m] = months[m] || {})[key] = bal[key];
  }));
  const running = {}; Object.keys(months).sort().forEach((m) => { Object.assign(running, months[m]); add('balances', m, Object.assign({}, running)); });
  add('trialBalance', 'all', G.trialBalance(s, asOf));
  (s.expenses || []).forEach((e) => add('docs', 'expenses/' + e.id, G.expenseCalc(s, e)));
  (s.extracts || []).forEach((x) => add('docs', 'extracts/' + x.id, G.extractCalc(s, x, asOf)));
  ['accounts', 'partners', 'projects', 'collections', 'payments', 'contributions', 'settlements', 'transfers', 'adjustments', 'distributions', 'reserveMoves', 'scheduled', 'tasks']
    .forEach((c) => (s[c] || []).forEach((r) => add('records', c + '/' + r.id, r)));
  const from = (s.settings && s.settings.fyStart) || asOf.slice(0, 4) + '-01-01';
  add('reports', 'dashboard', G.dashboard(s, from, asOf, asOf));
  add('reports', 'pnl', G.pnl(s, from, asOf));
  add('reports', 'accountBalances', G.accountBalances(s, asOf));
  add('reports', 'cashMovements', G.cashMovements(s, asOf));
  add('reports', 'obligations', G.obligations(s, asOf));
  (s.partners || []).forEach((p) => add('reports', 'partnerSummary/' + p.id, G.partnerSummary(s, p.id)));
  add('reports', 'reserveBalances', G.reserveBalances(s, asOf));
  add('reports', 'distributionPreview', G.distributionPreview(s, { from, to: asOf, asOf }));
  add('reports', 'alerts', G.alerts(s, asOf));
  add('reports', 'invariants', G.invariants(s));
  add('reports', 'ledgerCheck', G.ledgerCheck(s));
  const sections = {}; Object.keys(items).forEach((k) => { sections[k] = { count: Object.keys(items[k]).length, sha: sha256(canon(items[k])) }; });
  const d = G.dashboard(s, from, asOf);
  return { asOf, sha: sha256(canon(sections)), sections, items, ref: { cash: d.cash, opProfit: d.pnl.opProfit, revenue: d.pnl.revenue, opex: d.pnl.opex, entries: J.length },
    invariantsFailing: G.invariants(s).filter((x) => !x.pass).length };
}
function diff(a, b, max) {
  const out = []; const n = max || 20;
  const secs = new Set(Object.keys(a.items).concat(Object.keys(b.items)));
  for (const sec of secs) {
    const A = a.items[sec] || {}, B = b.items[sec] || {};
    for (const k of new Set(Object.keys(A).concat(Object.keys(B)))) {
      if (A[k] !== B[k]) { out.push({ section: sec, key: k, before: A[k] ? 'present' : 'missing', after: B[k] ? 'present' : 'missing' }); if (out.length >= n) return out; }
    }
  }
  return out;
}
module.exports = { fingerprint, diff };
