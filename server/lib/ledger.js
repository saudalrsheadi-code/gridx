'use strict';
// مسار الكتابة الوحيد: طابور واحد ← المحرك ← معاملة ذرية واحدة تكتب (الحالة + طلب الكتابة بمفتاحه + سطر التدقيق + رقم الإصدار).
// الحالة في الذاكرة لا تتغير إلا بعد نجاح الحفظ. الطلب نفسه (المفتاح نفسه) لا يُنفذ مرتين.
const { getMeta, setMeta, tx } = require('./db');
const { saveState, loadState } = require('./store');
const audit = require('./audit');
const { sha256, canon, nowISO } = require('./util');
const short = (v, n) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s && s.length > n ? s.slice(0, n) + '…' : s; };
// إزالة محتوى الملفات المضمّن من الحمولة قبل تسجيلها (البصمة تكفي)
function stripData(p) { return JSON.parse(JSON.stringify(p || {}, (k, v) => (k === 'data' && typeof v === 'string' && v.length > 200 ? '[' + v.length + ' bytes]' : v))); }
class Ledger {
  constructor(o) {
    this.db = o.db; this.G = o.G; this.engineSha = o.engineSha;
    this.state = loadState(this.db);
    this.version = Number(getMeta(this.db, 'state_version') || 0);
    this.q = Promise.resolve();
    const stored = getMeta(this.db, 'engine_sha');
    if (this.state && stored && stored !== this.engineSha) throw new Error('بصمة المحرك تغيرت منذ آخر تشغيل (' + stored.slice(0, 12) + ' ← ' + this.engineSha.slice(0, 12) + '). أوقف التشغيل وراجع.');
  }
  get ready() { return !!this.state; }
  // تهيئة أولى من حالة كاملة (استيراد) — مرة واحدة فقط
  init(state, info) {
    if (this.state) throw new Error('القاعدة تحتوي بيانات بالفعل؛ لا يُستبدل محتواها.');
    tx(this.db, () => {
      saveState(this.db, state);
      setMeta(this.db, 'state_version', '1'); setMeta(this.db, 'engine_sha', this.engineSha);
      audit.append(this.db, { action: 'state.import', actor: info.actor, role: info.role, target: info.source, detail: info.detail, state_version: 1 });
    });
    this.state = state; this.version = 1;
  }
  submit(req) { const p = this.q.then(() => this._exec(req)); this.q = p.catch(() => {}); return p; }
  _exec(req) {
    const { key, op, payload, actor, baseVersion } = req;
    if (!this.state) return { ok: false, error: 'لا توجد بيانات في الخادم بعد.' };
    if (!key || typeof key !== 'string' || key.length < 8 || key.length > 200) return { ok: false, error: 'مفتاح الطلب مفقود أو غير صالح.' };
    const ph = sha256(canon({ op, payload: payload || {} }));
    const prev = this.db.prepare('SELECT * FROM op_requests WHERE key = ?').get(key);
    if (prev) {
      if (prev.payload_hash !== ph) return { ok: false, conflict: true, error: 'مفتاح الطلب مستخدم لطلب مختلف. لم يُنفذ شيء.' };
      return Object.assign(JSON.parse(prev.result), { replay: true, version: this.version });
    }
    const who = { actor: actor.username, role: actor.role, device: actor.device || null };
    const record = (ok, result, version, auditEntry) => {
      this.db.prepare('INSERT INTO op_requests(key, user_id, role, device_id, op, payload_hash, ok, result, version_after, at) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(key, actor.userId || null, actor.role, actor.device || null, op, ph, ok ? 1 : 0, JSON.stringify(result), version, nowISO());
      audit.append(this.db, Object.assign({}, who, auditEntry));
    };
    if (baseVersion != null && Number(baseVersion) !== this.version) {
      const res = { ok: false, stale: true, error: 'البيانات تغيّرت منذ آخر تحديث لديك (الإصدار ' + this.version + '). حدّث الصفحة ثم أعد المحاولة.' };
      tx(this.db, () => record(false, res, this.version, { action: 'op.' + op, target: key, result: 'rejected:stale', detail: { baseVersion, current: this.version } }));
      return Object.assign(res, { version: this.version });
    }
    let r;
    try { r = this.G.run(this.state, op, payload || {}, { role: actor.role }); } catch (e) { r = { ok: false, error: 'خطأ غير متوقع في المحرك: ' + e.message }; }
    // حارس الفترات المقفلة (المرحلة الرابعة): يُرفض أي أثر على قيود شهر مقفل، أياً كانت العملية
    if (r.ok && this.guard) { const g = this.guard(this.state, r.state, { op, payload, actor }); if (g) r = { ok: false, error: g, locked: true, field: 'date' }; }
    if (!r.ok) {
      const res = { ok: false, error: r.error, field: r.field || null, denied: !!r.denied, locked: !!r.locked };
      tx(this.db, () => record(false, res, this.version, { action: 'op.' + op, target: key, result: r.denied ? 'denied' : 'rejected', reason: r.error, detail: { payload: short(stripData(payload), 2000) } }));
      return Object.assign(res, { version: this.version });
    }
    const next = r.state; const v = this.version + 1;
    const firstOld = (this.state.audit || [])[0]; const engAudit = [];
    for (const a of next.audit || []) { if (firstOld && a.id === firstOld.id) break; engAudit.push(a); if (engAudit.length >= 200) break; }
    const res = { ok: true, msg: r.msg || '', id: r.id || null };
    // after: كتابات مرافقة في المعاملة نفسها (أبعاد التشغيل مثلاً) — إن فشلت لا يُحفظ شيء
    tx(this.db, () => {
      if (req.after) { const extra = req.after(this.db, this.state, next, res); if (extra) Object.assign(res, extra); }
      saveState(this.db, next, this.state);
      setMeta(this.db, 'state_version', String(v));
      record(true, res, v, { action: 'op.' + op, target: r.id || key, result: 'ok', state_version: v, reason: payload && (payload.reason || payload.cancelReason) || null,
        detail: { key, payload: short(stripData(payload), 2000), changes: engAudit.slice(0, 50).map((a) => ({ coll: a.coll, rec: a.recNo, action: a.action, changes: a.changes })) } });
    });
    this.state = next; this.version = v;
    return Object.assign(res, { version: v });
  }
  // كتابة محسوبة في الخادم (ليست عملية محرك واحدة): الاستيراد من Excel عبر عمليات المحرك نفسها، وسجلات غير مالية (سجل التبادل، مهمة البنك).
  // compute(state) تعمل على نسخة وتعيد { ok, state, msg, detail }؛ المسار نفسه: مفتاح لمنع التكرار، إصدار، معاملة واحدة، تدقيق.
  submitCompute(req) { const p = this.q.then(() => this._compute(req)); this.q = p.catch(() => {}); return p; }
  _compute(req) {
    const { key, kind, actor, baseVersion, compute, hashInput } = req;
    if (!this.state) return { ok: false, error: 'لا توجد بيانات في الخادم بعد.' };
    if (!key || typeof key !== 'string' || key.length < 8 || key.length > 200) return { ok: false, error: 'مفتاح الطلب مفقود أو غير صالح.' };
    const ph = sha256(canon({ op: 'compute:' + kind, payload: hashInput || null }));
    const prev = this.db.prepare('SELECT * FROM op_requests WHERE key = ?').get(key);
    if (prev) {
      if (prev.payload_hash !== ph) return { ok: false, conflict: true, error: 'مفتاح الطلب مستخدم لطلب مختلف. لم يُنفذ شيء.' };
      return Object.assign(JSON.parse(prev.result), { replay: true, version: this.version });
    }
    const who = { actor: actor.username, role: actor.role, device: actor.device || null };
    const record = (ok, result, version, e) => {
      this.db.prepare('INSERT INTO op_requests(key, user_id, role, device_id, op, payload_hash, ok, result, version_after, at) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(key, actor.userId || null, actor.role, actor.device || null, 'compute:' + kind, ph, ok ? 1 : 0, JSON.stringify(result), version, nowISO());
      audit.append(this.db, Object.assign({}, who, e));
    };
    if (baseVersion != null && Number(baseVersion) !== this.version) {
      const res = { ok: false, stale: true, error: 'البيانات تغيّرت منذ آخر تحديث لديك (الإصدار ' + this.version + '). حُدّثت البيانات؛ راجعها ثم أعد المحاولة.' };
      this.db.exec('BEGIN IMMEDIATE'); try { record(false, res, this.version, { action: kind, target: key, result: 'rejected:stale' }); this.db.exec('COMMIT'); } catch (e) { this.db.exec('ROLLBACK'); throw e; }
      return Object.assign(res, { version: this.version });
    }
    let r; try { r = compute(JSON.parse(JSON.stringify(this.state))); } catch (e) { r = { ok: false, error: 'تعذّر التنفيذ: ' + e.message }; }
    if (r && r.ok && this.guard) { const g = this.guard(this.state, r.state, { op: 'compute:' + kind, actor }); if (g) r = { ok: false, error: g }; }
    if (!r || !r.ok) {
      const res = { ok: false, error: (r && r.error) || 'رُفض الطلب.' };
      tx(this.db, () => record(false, res, this.version, { action: kind, target: key, result: 'rejected', reason: res.error }));
      return Object.assign(res, { version: this.version });
    }
    const inv = this.G.ledgerCheck(r.state);
    if (!inv.ok) { const res = { ok: false, error: 'النتيجة لا تجتاز فحص القيود؛ لم يُحفظ شيء.' }; tx(this.db, () => record(false, res, this.version, { action: kind, target: key, result: 'rejected', reason: res.error })); return Object.assign(res, { version: this.version }); }
    const v = this.version + 1; const res = { ok: true, msg: r.msg || '' };
    tx(this.db, () => { if (req.after) { const extra = req.after(this.db, this.state, r.state, res); if (extra) Object.assign(res, extra); } saveState(this.db, r.state, this.state); setMeta(this.db, 'state_version', String(v)); record(true, res, v, { action: kind, target: key, result: 'ok', state_version: v, detail: r.detail || null }); });
    this.state = r.state; this.version = v;
    return Object.assign(res, { version: v });
  }
  // إعادة تحميل من القاعدة (بعد استعادة مثلاً)
  reload() { this.state = loadState(this.db); this.version = Number(getMeta(this.db, 'state_version') || 0); }
}
module.exports = { Ledger };
