'use strict';
// سجل التدقيق المتسلسل.
// يمنع: التعديل والحذف من التطبيق (لا مسار لذلك + مشغلات القاعدة ترفض UPDATE/DELETE).
// يكشف: أي تعديل أو حذف أو إدراج أو فجوة (التسلسل + البصمات المترابطة)، وإعادة كتابة السلسلة بالمقارنة بالمراسي الخارجية.
// لا يمنع: مالك الجهاز بصلاحية المدير من العبث بالملف؛ يصبح العبث مكشوفاً فقط.
const fs = require('fs'), path = require('path');
const { sha256, canon, nowISO } = require('./util');
const GENESIS = '0'.repeat(64);
const FIELDS = ['seq', 'ts', 'actor', 'role', 'device', 'action', 'target', 'detail', 'reason', 'result', 'state_version'];
const bodyOf = (r) => { const o = {}; FIELDS.forEach((f) => { o[f] = r[f] == null ? null : r[f]; }); return o; };
const hashOf = (prev, r) => sha256(prev + '|' + canon(bodyOf(r)));
function head(db) { return db.prepare('SELECT seq, hash FROM audit_log ORDER BY seq DESC LIMIT 1').get() || { seq: 0, hash: GENESIS }; }
// يُستدعى داخل معاملة الكتابة نفسها
function append(db, e) {
  const h = head(db);
  const r = { seq: h.seq + 1, ts: e.ts || nowISO(), actor: e.actor || null, role: e.role || null, device: e.device || null, action: e.action, target: e.target || null,
    detail: e.detail == null ? null : (typeof e.detail === 'string' ? e.detail : JSON.stringify(e.detail)), reason: e.reason || null, result: e.result || 'ok',
    state_version: e.state_version == null ? null : e.state_version };
  r.prev_hash = h.hash; r.hash = hashOf(h.hash, r);
  db.prepare('INSERT INTO audit_log(seq, ts, actor, role, device, action, target, detail, reason, result, state_version, prev_hash, hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(r.seq, r.ts, r.actor, r.role, r.device, r.action, r.target, r.detail, r.reason, r.result, r.state_version, r.prev_hash, r.hash);
  return r;
}
// التحقق الكامل: التسلسل بلا فجوات، والبصمات، ثم المراسي (من القاعدة ومن الوجهة الخارجية إن أُعطيت)
function verify(db, opts) {
  const o = opts || {}; const problems = [];
  let prev = GENESIS, expect = 1, n = 0, last = null;
  for (const r of db.prepare('SELECT * FROM audit_log ORDER BY seq').iterate()) {
    if (r.seq !== expect) problems.push({ kind: 'gap', at: expect, found: r.seq, msg: 'فجوة في تسلسل السجل: المتوقع ' + expect + ' والموجود ' + r.seq });
    if (r.prev_hash !== prev) problems.push({ kind: 'link', at: r.seq, msg: 'انقطاع ربط البصمة عند السطر ' + r.seq });
    if (hashOf(r.prev_hash, r) !== r.hash) problems.push({ kind: 'hash', at: r.seq, msg: 'محتوى السطر ' + r.seq + ' تغيّر بعد تسجيله' });
    prev = r.hash; expect = r.seq + 1; n++; last = r;
    if (problems.length > 50) break;
  }
  const anchors = [];
  db.prepare('SELECT seq, hash, at, dest FROM audit_anchors').all().forEach((a) => anchors.push(Object.assign({ src: 'db' }, a)));
  if (o.anchorFile && fs.existsSync(o.anchorFile)) fs.readFileSync(o.anchorFile, 'utf8').split('\n').filter(Boolean).forEach((l) => { try { anchors.push(Object.assign({ src: 'external' }, JSON.parse(l))); } catch (e) { problems.push({ kind: 'anchor-file', msg: 'سطر تالف في ملف المراسي' }); } });
  const get = db.prepare('SELECT hash FROM audit_log WHERE seq = ?');
  anchors.forEach((a) => {
    const r = get.get(a.seq);
    if (!r) problems.push({ kind: 'anchor-missing', at: a.seq, msg: 'المرساة (' + a.src + ') تشير إلى سطر ' + a.seq + ' غير موجود: حُذفت أسطر من السجل' });
    else if (r.hash !== a.hash) problems.push({ kind: 'anchor-mismatch', at: a.seq, msg: 'المرساة (' + a.src + ') عند السطر ' + a.seq + ' لا تطابق السجل: أُعيدت كتابة السلسلة' });
  });
  if (o.anchorFile && !fs.existsSync(o.anchorFile)) problems.push({ kind: 'anchor-file-missing', msg: 'ملف المراسي الخارجي غير موجود' });
  return { ok: problems.length === 0, count: n, head: last ? { seq: last.seq, hash: last.hash } : { seq: 0, hash: GENESIS }, anchors: anchors.length, problems };
}
// المرساة: تُكتب في وجهة خارج قاعدة البيانات (قرص خارجي، أو مجلد متزامن، أو بريد عبر مجلد صادر) وفي القاعدة
function anchor(db, anchorFile, by) {
  const h = head(db); const a = { seq: h.seq, hash: h.hash, at: nowISO(), dest: anchorFile };
  fs.mkdirSync(path.dirname(anchorFile), { recursive: true });
  const fd = fs.openSync(anchorFile, 'a'); fs.writeSync(fd, JSON.stringify({ seq: a.seq, hash: a.hash, at: a.at }) + '\n'); fs.fsyncSync(fd); fs.closeSync(fd);
  db.prepare('INSERT INTO audit_anchors(seq, hash, at, dest) VALUES (?,?,?,?)').run(a.seq, a.hash, a.at, a.dest);
  append(db, { action: 'audit.anchor', actor: by || 'system', target: String(a.seq), detail: { hash: a.hash, dest: anchorFile } });
  return a;
}
function exportCsv(db) {
  const esc = (v) => (v == null ? '' : '"' + String(v).replace(/"/g, '""') + '"');
  const cols = FIELDS.concat(['prev_hash', 'hash']);
  return [cols.join(',')].concat(db.prepare('SELECT * FROM audit_log ORDER BY seq').all().map((r) => cols.map((c) => esc(r[c])).join(','))).join('\n');
}
module.exports = { append, verify, anchor, head, exportCsv, hashOf, GENESIS, FIELDS };
