'use strict';
// مخزن المرفقات حسب البصمة: data/files/aa/bb/<sha>
// الكتابة: ملف مؤقت ← fsync ← إعادة تسمية ذرية، بعد التحقق من أن البصمة تطابق المحتوى.
// القراءة: يُعاد حساب البصمة ويُرفض الملف إن لم يطابق (كشف التلف).
// المعرّف att = 'ATT-' + أول 24 حرفاً من البصمة — الصيغة نفسها التي تستخدمها المنصة في المتصفح.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { nowISO } = require('./util');
const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = /^(image\/(jpeg|png|webp|heic|heif|gif)|application\/pdf)$/;
const isSha = (s) => /^[0-9a-f]{64}$/.test(String(s || ''));
const attOf = (sha) => 'ATT-' + sha.slice(0, 24);
class FileStore {
  constructor(dir, db) { this.dir = dir; this.db = db; fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true }); }
  pathOf(sha) { return path.join(this.dir, sha.slice(0, 2), sha.slice(2, 4), sha); }
  has(sha) { return isSha(sha) && fs.existsSync(this.pathOf(sha)); }
  // يحفظ المحتوى إن طابق البصمة المعلنة (إن أُعطيت). يعيد بيانات المرفق بصيغة المنصة.
  put(buf, o) {
    o = o || {};
    if (!Buffer.isBuffer(buf) || !buf.length) throw new Error('الملف فارغ.');
    if (buf.length > MAX_BYTES) throw new Error('حجم الملف أكبر من 10 ميجابايت.');
    const type = String(o.type || '').toLowerCase();
    if (o.checkType !== false && !TYPES.test(type)) throw new Error('نوع الملف غير مقبول (صور أو PDF فقط).');
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    if (o.sha && o.sha !== sha) throw new Error('بصمة الملف لا تطابق محتواه (وصل ناقصاً أو تالفاً). أعد الإرسال.');
    const p = this.pathOf(sha);
    // ملف موجود لكنه تالف (لا يطابق بصمته): يُستبدل بالأصل الواصل الآن بعد التحقق من بصمته (إصلاح، المرحلة الثالثة)
    let bad = false; if (fs.existsSync(p)) { try { bad = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') !== sha; } catch (e) { bad = true; } }
    if (!fs.existsSync(p) || bad) {
      fs.mkdirSync(path.dirname(p), { recursive: true });
      const tmp = path.join(this.dir, 'tmp', sha + '.' + process.pid + '.' + Date.now());
      const fd = fs.openSync(tmp, 'w'); try { fs.writeSync(fd, buf); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.renameSync(tmp, p);
      try { const dfd = fs.openSync(path.dirname(p), 'r'); fs.fsyncSync(dfd); fs.closeSync(dfd); } catch (e) { /* بعض الأنظمة لا تدعم fsync للمجلد */ }
    }
    const name = String(o.name || 'file').slice(0, 200);
    this.db.prepare('INSERT OR IGNORE INTO files(sha, att_id, size, type, name, stored_at, uploaded_by, device) VALUES (?,?,?,?,?,?,?,?)')
      .run(sha, attOf(sha), buf.length, type, name, nowISO(), o.userId || null, o.device || null);
    return { name, type, size: buf.length, sha, att: attOf(sha) };
  }
  // يقرأ ويتحقق. يرمي خطأ إن كان الملف مفقوداً أو تالفاً.
  get(sha) {
    if (!isSha(sha)) throw new Error('بصمة غير صالحة.');
    const p = this.pathOf(sha);
    if (!fs.existsSync(p)) { const e = new Error('الملف غير موجود في المخزن.'); e.code = 'MISSING'; throw e; }
    const buf = fs.readFileSync(p);
    if (crypto.createHash('sha256').update(buf).digest('hex') !== sha) { const e = new Error('الملف المخزن تالف (لا يطابق بصمته).'); e.code = 'CORRUPT'; throw e; }
    const meta = this.db.prepare('SELECT * FROM files WHERE sha = ?').get(sha) || {};
    return { buf, type: meta.type || 'application/octet-stream', name: meta.name || sha };
  }
  byAtt(att) { return this.db.prepare('SELECT * FROM files WHERE att_id = ?').get(String(att || '')); }
  link(coll, recId, sha, name, by) {
    this.db.prepare('INSERT OR IGNORE INTO doc_files(coll, rec_id, sha, name, linked_at, linked_by) VALUES (?,?,?,?,?,?)').run(coll, recId, sha, name || null, nowISO(), by || null);
  }
  // فحص شامل: كل مرجع في السجلات له ملف موجود وسليم، وكل ملف له سجل في القاعدة
  check(state, refsOf) {
    const out = { refs: 0, ok: 0, missing: [], corrupt: [], unlinked: [], inline: 0 };
    const seen = new Set();
    for (const r of refsOf(state)) {
      out.refs++;
      if (!r.meta.att) { out.inline++; continue; }
      const f = this.byAtt(r.meta.att);
      if (!f) { out.missing.push({ coll: r.coll, recId: r.recId, att: r.meta.att, name: r.meta.name }); continue; }
      if (seen.has(f.sha)) { out.ok++; continue; } seen.add(f.sha);
      try { this.get(f.sha); out.ok++; } catch (e) { (e.code === 'CORRUPT' ? out.corrupt : out.missing).push({ coll: r.coll, recId: r.recId, att: r.meta.att, name: r.meta.name }); }
      const link = this.db.prepare('SELECT 1 FROM doc_files WHERE coll = ? AND rec_id = ? AND sha = ?').get(r.coll, r.recId, f.sha);
      if (!link) out.unlinked.push({ coll: r.coll, recId: r.recId, att: r.meta.att });
    }
    out.allOk = !out.missing.length && !out.corrupt.length && !out.unlinked.length;
    return out;
  }
}
// المراجع إلى المرفقات في حالة المنصة (attachments.js: refsOf + صورة بلاغ العطل)
function refsOf(state) {
  const out = [];
  const add = (coll, rec, m) => { if (m) out.push({ coll, recId: rec.id, no: rec.no || '', meta: m }); };
  (state.expenses || []).forEach((e) => { add('expenses', e, e.receipt); (e.docs || []).forEach((m) => add('expenses', e, m)); });
  (state.contributions || []).forEach((k) => { add('contributions', k, k.attachment); (k.docs || []).forEach((m) => add('contributions', k, m)); });
  (state.settlements || []).forEach((t) => { add('settlements', t, t.attachment); (t.docs || []).forEach((m) => add('settlements', t, m)); });
  // صورة بلاغ العطل: لا تشملها نسخة المتصفح الاحتياطية (attachments.js)، ويشملها الخادم
  (state.tasks || []).forEach((k) => add('tasks', k, k.photo));
  return out;
}
module.exports = { FileStore, refsOf, attOf, isSha, MAX_BYTES };
