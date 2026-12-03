'use strict';
// استقبال طلبات الفنيين من صندوق الإرسال في الجوال.
// كل طلب يحمل معرّفاً يولّده الجوال (clientId) قبل الإرسال؛ إعادة الإرسال بالمعرّف نفسه لا تنشئ سجلاً ثانياً أبداً
// (مرتان: هنا في tech_submissions، وفي مسار الكتابة بمفتاح الطلب 'tech:'+clientId).
// إن وصل الطلب قبل اكتمال رفع صوره: الحالة «ناقص» ولا يُنشأ شيء؛ يرفع الجوال الصور الناقصة ثم يعيد الإرسال بالمعرّف نفسه.
// الحمولة المالية تُبنى هنا في الخادم بالصيغة نفسها التي تبنيها بوابة الفني في المنصة (app.js)، ويقرر المحرك القبول أو الرفض.
const { sha256, canon, nowISO } = require('./util');
const audit = require('./audit');
const { tx } = require('./db');
const r2 = (x) => Math.round((Number(x) + Number.EPSILON) * 100) / 100;
const EXP_CATS = ['مستلزمات التشغيل', 'الأدوات والمعدات', 'صيانة المركبات', 'مصروفات أخرى'];
const CLIENT_ID = /^[A-Za-z0-9_-]{16,64}$/;
const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 300);

function custodyAcc(s) { const a = (s.accounts || []).filter((x) => x.active !== false); const m = a.find((x) => x.type === 'custody') || a[0]; return m ? m.id : ''; }
function bootstrap(G, state, user) {
  const tech = (state.technicians || []).find((t) => t.id === user.techId) || null;
  const projects = (state.projects || []).filter((p) => p.status !== 'closed' && p.status !== 'cancelled').map((p) => ({ id: p.id, code: p.code, name: p.name }));
  let vs = null; try { const v = G.vehicleState(state); vs = { odometer: Number(v.odometer) || 0 }; } catch (e) { vs = null; }
  return { tech: tech && { id: tech.id, name: tech.name }, projects, categories: EXP_CATS, vehicle: vs, serverTime: nowISO() };
}
// يحوّل ما أدخله الفني إلى عملية المحرك. يعيد { op, payload } أو { error }
function toOp(state, user, kind, d, fileMetas) {
  d = d || {}; const f0 = fileMetas[0] || null;
  const projectId = str(d.projectId, 60);
  if (!(state.projects || []).some((p) => p.id === projectId)) return { error: 'اختر المشروع.' };
  const date = /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? d.date : null; if (!date) return { error: 'التاريخ غير صالح.' };
  const custody = custodyAcc(state);
  if (kind === 'fuel') {
    const total = r2(d.total), liters = Number(d.liters), odo = Number(d.odometer);
    if (!(total > 0)) return { error: 'أدخل مبلغ التعبئة.' };
    if (!(liters > 0)) return { error: 'أدخل كمية الوقود باللتر.' };
    if (!(odo > 0)) return { error: 'أدخل قراءة العداد.' };
    // المرحلة الرابعة: الطلب الميداني يصل بالمبلغ كاملاً دون ضريبة مدخلات حتى يصنّف المراجع المستند (vatClaim للمراجع فقط)
    const amount = total;
    return { vatClaim: r2(total - r2(total / 1.15)), op: 'saveExpense', payload: { date, category: 'الوقود', projectId, vendor: 'محطة وقود', desc: 'تعبئة وقود — المركبة (طلب ميداني)', amount, vat: 0, odometer: String(odo), liters: String(liters),
      status: 'pending', submittedBy: user.techId, pendingPayment: custody ? { accountId: custody } : null, receipt: f0, notes: 'الوقت ' + str(d.time, 5) + (d.notes ? ' — ' + str(d.notes, 300) : ''), docRef: f0 ? 'صورة مرفقة' : '' } };
  }
  if (kind === 'expense') {
    const total = r2(d.total); const category = EXP_CATS.includes(d.category) ? d.category : null;
    if (!category) return { error: 'نوع المصروف غير مسموح للفني.' };
    if (!(total > 0)) return { error: 'أدخل المبلغ.' };
    if (!str(d.desc)) return { error: 'اكتب وصفاً مختصراً للمصروف.' };
    const amount = total;
    return { vatClaim: d.withVat === false ? 0 : r2(total - r2(total / 1.15)), op: 'saveExpense', payload: { date, category, projectId, vendor: 'مشتريات ميدانية', desc: str(d.desc), amount, vat: 0, status: 'pending', submittedBy: user.techId,
      pendingPayment: custody ? { accountId: custody } : null, receipt: f0, docRef: f0 ? 'صورة مرفقة' : '' } };
  }
  if (kind === 'fault') {
    if (!str(d.title)) return { error: 'اكتب وصف العطل.' };
    return { op: 'saveTask', payload: { projectId, title: str(d.title), location: str(d.location), priority: d.priority === 'normal' ? 'normal' : 'high', type: 'fault', assignee: user.techId, reportedBy: user.techId, due: date, photo: f0 } };
  }
  return { error: 'نوع طلب غير معروف.' };
}
const collOf = (op) => (op === 'saveTask' ? 'tasks' : 'expenses');

// ctx = { db, ledger, files }
// طابور واحد: طلبان متزامنان بالمعرّف نفسه لا يتسابقان
let chain = Promise.resolve();
function submit(ctx, user, device, body) { const p = chain.then(() => submitOne(ctx, user, device, body)); chain = p.catch(() => {}); return p; }
async function submitOne(ctx, user, device, body) {
  const { db, ledger, files } = ctx;
  const clientId = String(body && body.clientId || '');
  if (!CLIENT_ID.test(clientId)) return { status: 'rejected', error: 'معرّف الطلب غير صالح.' };
  const kind = String(body.kind || ''); const data = body.data || {};
  const fl = Array.isArray(body.files) ? body.files.slice(0, 5) : [];
  if (fl.some((f) => !/^[0-9a-f]{64}$/.test(String(f && f.sha || '')))) return { status: 'rejected', error: 'بيانات الصور غير صالحة.' };
  const ph = sha256(canon({ kind, data, files: fl.map((f) => f.sha) }));
  const now = nowISO();
  const prev = db.prepare('SELECT * FROM tech_submissions WHERE client_id = ?').get(clientId);
  if (prev && prev.user_id !== user.id) return { status: 'rejected', error: 'المعرّف مستخدم لطلب آخر.' };
  if (prev && ['received', 'rejected'].includes(prev.status)) {
    db.prepare('UPDATE tech_submissions SET attempts = attempts + 1, updated_at = ? WHERE client_id = ?').run(now, clientId);
    const res = JSON.parse(prev.result || '{}');
    if (prev.payload_hash !== ph) return Object.assign(res, { status: prev.status, duplicate: true, note: 'هذا الطلب وصل سابقاً بمحتوى مختلف؛ بقي الأول كما هو.' });
    return Object.assign(res, { status: prev.status, duplicate: true });
  }
  const missing = fl.filter((f) => !files.has(f.sha)).map((f) => f.sha);
  const upsert = (status, result) => {
    if (prev) db.prepare('UPDATE tech_submissions SET kind=?, rev=rev+1, payload=?, payload_hash=?, files=?, status=?, result=?, updated_at=?, attempts=attempts+1, device_id=? WHERE client_id=?')
      .run(kind, JSON.stringify(data), ph, JSON.stringify(fl), status, JSON.stringify(result), now, device || null, clientId);
    else db.prepare('INSERT INTO tech_submissions(client_id, user_id, device_id, kind, payload, payload_hash, files, status, result, received_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(clientId, user.id, device || null, kind, JSON.stringify(data), ph, JSON.stringify(fl), status, JSON.stringify(result), now, now);
  };
  if (missing.length) {
    const res = { status: 'incomplete', missing, msg: 'وصل الطلب وتنقصه ' + missing.length + ' صورة؛ سيكمل الجوال رفعها تلقائياً.' };
    tx(db, () => { upsert('incomplete', res); if (!prev) audit.append(db, { action: 'tech.submit', actor: user.username, role: user.role, device, target: clientId, result: 'incomplete', detail: { kind, missing: missing.length } }); });
    return res;
  }
  const metas = fl.map((f) => { const r = db.prepare('SELECT * FROM files WHERE sha = ?').get(f.sha); return { name: str(f.name || r.name, 200), type: r.type, size: r.size, sha: r.sha, att: r.att_id }; });
  const conv = toOp(ledger.state, user, kind, data, metas);
  if (conv.error) {
    const res = { status: 'rejected', error: conv.error };
    tx(db, () => { upsert('rejected', res); audit.append(db, { action: 'tech.submit', actor: user.username, role: user.role, device, target: clientId, result: 'rejected', reason: conv.error, detail: { kind } }); });
    return res;
  }
  const r = await ledger.submit({ key: 'tech:' + clientId, op: conv.op, payload: conv.payload, actor: { userId: user.id, username: user.username, role: user.engineRole, device } });
  let res;
  if (r.ok) {
    const coll = collOf(conv.op); const rec = (ledger.state[coll] || []).find((x) => x.id === r.id) || {};
    res = { status: 'received', recordId: r.id, recordNo: rec.no || null, msg: r.msg || 'وصل الطلب.' };
    tx(db, () => { metas.forEach((m) => files.link(coll, r.id, m.sha, m.name, user.username)); upsert('received', res);
      if (conv.op === 'saveExpense') require('./vatpolicy').record(db, r.id, { cls: 'pending', status: 'pending', vatShown: conv.vatClaim || 0, vatDeducted: 0, missing: [] }, user.username, 'tech'); });
  } else {
    res = { status: 'rejected', error: r.error };
    tx(db, () => upsert('rejected', res));
  }
  return res;
}
function mine(db, ledger, user, limit) {
  const rows = db.prepare('SELECT client_id, kind, status, result, received_at, updated_at, attempts FROM tech_submissions WHERE user_id = ? ORDER BY received_at DESC LIMIT ?').all(user.id, limit || 50);
  return rows.map((x) => {
    const res = JSON.parse(x.result || '{}'); let recStatus = null;
    if (res.recordId) { const e = (ledger.state.expenses || []).find((y) => y.id === res.recordId) || (ledger.state.tasks || []).find((y) => y.id === res.recordId); recStatus = e ? e.status : null; }
    return { clientId: x.client_id, kind: x.kind, status: x.status, recordNo: res.recordNo || null, recordStatus: recStatus, error: res.error || null, at: x.received_at, attempts: x.attempts };
  });
}
module.exports = { submit, mine, bootstrap, toOp, EXP_CATS };
