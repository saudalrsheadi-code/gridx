'use strict';
// تحويل حالة المحرك إلى صفوف والعكس دون أي تغيير: النص JSON لكل عنصر يُحفظ كما أخرجه JSON.stringify،
// وترتيب المفاتيح العليا والعناصر محفوظ، فالذهاب والعودة يعيدان النص نفسه حرفياً.
const { getMeta, setMeta } = require('./db');
const isRecArr = (v) => Array.isArray(v) && v.every((x) => x && typeof x === 'object' && !Array.isArray(x));
function layoutOf(state) { return Object.keys(state).map((k) => [k, isRecArr(state[k]) ? 'a' : 'v']); }
function rowsOfKey(k, kind, v) {
  if (kind === 'a') return v.map((r, i) => ({ coll: k, ord: i, id: r.id != null ? String(r.id) : null, json: JSON.stringify(r) }));
  return [{ coll: '$' + k, ord: 0, id: null, json: JSON.stringify(v) }];
}
function writeKey(db, k, kind, v) {
  db.prepare('DELETE FROM engine_docs WHERE coll = ? OR coll = ?').run(k, '$' + k);
  if (v === undefined) return;
  const ins = db.prepare('INSERT INTO engine_docs(coll, ord, id, json) VALUES (?, ?, ?, ?)');
  rowsOfKey(k, kind, v).forEach((r) => ins.run(r.coll, r.ord, r.id, r.json));
}
// يُستدعى داخل معاملة. prev اختياري: عند وجوده تُكتب المفاتيح المتغيرة فقط
function saveState(db, state, prev) {
  const L = layoutOf(state); const oldL = prev ? layoutOf(prev) : null;
  if (!prev) db.exec('DELETE FROM engine_docs');
  L.forEach(([k, kind]) => {
    if (prev && JSON.stringify(prev[k]) === JSON.stringify(state[k]) && oldL.some(([a, b]) => a === k && b === kind)) return;
    writeKey(db, k, kind, state[k]);
  });
  if (oldL) oldL.forEach(([k]) => { if (!(k in state)) writeKey(db, k, 'v', undefined); });
  setMeta(db, 'layout', JSON.stringify(L));
}
function loadState(db) {
  const raw = getMeta(db, 'layout'); if (!raw) return null;
  const L = JSON.parse(raw); const s = {};
  const rows = db.prepare('SELECT coll, json FROM engine_docs ORDER BY coll, ord').all();
  const by = {}; rows.forEach((r) => { (by[r.coll] = by[r.coll] || []).push(r.json); });
  L.forEach(([k, kind]) => {
    if (kind === 'a') s[k] = (by[k] || []).map((j) => JSON.parse(j));
    else s[k] = by['$' + k] ? JSON.parse(by['$' + k][0]) : undefined;
  });
  return s;
}
module.exports = { saveState, loadState, layoutOf };
