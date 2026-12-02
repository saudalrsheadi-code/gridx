/* ============================================================
   GRID X — ربط المنصة بالخادم (المرحلة الثانية)
   يُضمَّن في نسخة الخادم فقط (tools/build-server.py). النسخة الحالية في المتصفح لا تتأثر.
   - الخادم مصدر البيانات الوحيد: الحالة تُقرأ منه، وكل عملية مالية تُرسل إليه ويُنفذها المحرك نفسه هناك.
   - لا شيء مالي يُحفظ في localStorage. إن انقطع الاتصال لا يُسجَّل شيء ويُقال ذلك صراحة.
   - الدور من جلسة الدخول، لا من قائمة في الصفحة.
   ============================================================ */
(function (root) {
  'use strict';
  const H = { 'X-GridX': '1', 'Content-Type': 'application/json' };
  const OFF = 'لا يوجد اتصال بالخادم. لم يُحفظ شيء؛ أعد المحاولة عند عودة الاتصال.';
  const ROLE = { owner: 'manager', accountant: 'accountant', partner: 'partner', technician: 'technician' };
  const META_KEYS = ['exchangeLog', 'dataExports', 'log', 'meta'];
  // المسارات التي تستبدل البيانات كاملة أو تحذف سجلات: موقوفة في وضع الخادم (الاستعادة تتم من نسخ الخادم المشفرة بأمر المالك)
  const BLOCKED = {
    undoImport: 'التراجع عن الاستيراد يحذف سجلات؛ في وضع الخادم يُصحح الاستيراد بإلغاء السجلات أو بقيود عكسية.',
    restore: 'الاستعادة في وضع الخادم تتم من النسخ الاحتياطية المشفرة على الخادم (بأمر المالك) لا من المتصفح.',
    restorePreFix: 'غير متاح في وضع الخادم.',
    startReal: 'تفريغ البيانات غير متاح في وضع الخادم؛ لا يُحذف أي سجل.',
    goLive: 'بدء التشغيل الفعلي على الخادم يتم بنقل البيانات بأمر المالك (cli import)، لا من الصفحة.',
    resetDemo: 'إعادة ضبط البيانات غير متاحة في وضع الخادم.'
  };
  function xhr(method, url, body) {
    const x = new XMLHttpRequest();
    try { x.open(method, url, false); Object.keys(H).forEach((k) => x.setRequestHeader(k, H[k])); x.send(body == null ? null : JSON.stringify(body)); }
    catch (e) { return { status: 0, data: { ok: false, offline: true, error: OFF } }; }
    let d = null; try { d = JSON.parse(x.responseText || 'null'); } catch (e) { d = null; }
    if (!x.status) return { status: 0, data: { ok: false, offline: true, error: OFF } };
    return { status: x.status, data: d || { ok: false, error: 'رد غير متوقع من الخادم (' + x.status + ').' } };
  }
  async function afetch(method, url, body, extra) {
    try {
      const r = await fetch(url, { method, headers: Object.assign({}, body instanceof Uint8Array ? { 'X-GridX': '1' } : H, extra || {}), body: body == null ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body), credentials: 'same-origin' });
      let d = null; try { d = await r.json(); } catch (e) { d = null; }
      return { status: r.status, data: d || { ok: false, error: 'رد غير متوقع من الخادم (' + r.status + ').' } };
    } catch (e) { return { status: 0, data: { ok: false, offline: true, error: OFF } }; }
  }
  const key = () => 'app-' + Date.now().toString(36) + '-' + Array.from(crypto.getRandomValues(new Uint8Array(10))).map((b) => b.toString(16).padStart(2, '0')).join('');

  // ---------- الإقلاع: الجلسة والحالة من الخادم ----------
  const me = xhr('GET', '/api/me');
  if (me.status === 401 || !me.data.ok) { location.replace('/office/?next=' + encodeURIComponent('/app/')); throw new Error('login'); }
  const user = me.data.user;
  if (user.role === 'technician') { location.replace('/tech/'); throw new Error('tech'); }
  if (user.role === 'partner') { location.replace('/office/'); throw new Error('partner'); }
  const st = xhr('GET', '/api/state');
  if (!st.data.ok) { document.body.textContent = st.data.error || 'تعذّر تحميل البيانات من الخادم.'; throw new Error('state'); }
  let cur = st.data.state, version = st.data.version, dataKind = st.data.dataKind;
  const subs = [];
  const status = { online: true, at: new Date(), lastErr: null };
  function adopt(s, v) { cur = s; version = v; status.at = new Date(); subs.forEach((f) => { try { f(s); } catch (e) { /* واجهة */ } }); }
  function onReply(r) {
    status.online = r.status !== 0;
    if (r.data && r.data.state && r.data.version != null && r.data.version >= version) adopt(r.data.state, r.data.version);
    if (r.status === 401) { location.replace('/office/?next=' + encodeURIComponent('/app/')); }
  }

  // ---------- العمليات المالية: المحرك في الخادم ----------
  let pending = null; // مفتاح آخر عملية انقطع اتصالها: إعادة المحاولة بالمفتاح نفسه لا تكرر العملية
  // extra: ربط تشغيلي اختياري (dims: الفني/المركبة/الفريق) يُحفظ مع العملية في المعاملة نفسها
  function op(name, payload, extra) {
    const sig = name + '|' + JSON.stringify(payload || {}) + '|' + JSON.stringify(extra || {});
    const k = pending && pending.sig === sig ? pending.key : key();
    const r = xhr('POST', '/api/op', Object.assign({}, extra || {}, { key: k, op: name, payload: payload || {}, baseVersion: version, withState: true }));
    if (r.status === 0) { pending = { sig, key: k }; status.online = false; return { ok: false, offline: true, error: OFF }; }
    pending = null; onReply(r);
    const d = r.data;
    if (d.stale) return { ok: false, stale: true, error: 'البيانات تغيّرت من جهاز آخر وحُدّثت الشاشة الآن. راجعها ثم أعد الحفظ.' };
    if (!d.ok) return Object.assign({ ok: false }, d, { error: d.error || 'تعذّر تنفيذ العملية.' });
    return { ok: true, state: cur, msg: d.msg || 'تم الحفظ.', id: d.id, version, replay: !!d.replay };
  }

  // ---------- التغييرات غير المالية (سجل التبادل، سجل التصدير، دفتر العمليات، مهمة البنك) ----------
  // persist(prev, next): الحالة التي جاءت من الخادم تُقبل كما هي؛ غير ذلك يُرسل الفرق إن كان في المفاتيح المسموحة فقط
  function persist(prev, next) {
    if (next === cur) return { ok: true };
    const keys = Object.keys(Object.assign({}, prev, next)).filter((k) => JSON.stringify(prev[k]) !== JSON.stringify(next[k]));
    if (!keys.length) return { ok: true, state: cur };
    const bad = keys.filter((k) => !META_KEYS.includes(k));
    if (bad.length) return { ok: false, err: 'هذا الإجراء يستبدل البيانات مباشرة وهو غير متاح في وضع الخادم. لم يتغير شيء.' };
    const patch = {}; keys.forEach((k) => { patch[k] = next[k]; });
    const r = xhr('POST', '/api/meta', { key: key(), patch, baseVersion: version });
    if (r.status === 0) return { ok: false, err: OFF };
    onReply(r);
    if (!r.data.ok) return { ok: false, err: r.data.stale ? 'البيانات تغيّرت من جهاز آخر وحُدّثت الشاشة الآن. أعد المحاولة.' : (r.data.error || 'تعذّر الحفظ في الخادم.') };
    return { ok: true, state: cur };
  }

  // ---------- المرفقات: المحتوى في مخزن الخادم بدل IndexedDB ----------
  root.__GX_NO_IDB = true; // مكتبة المرفقات تحفظ مؤقتاً في الذاكرة، ثم يُرفع الملف هنا
  const A = root.GXAtt; const mem = A._mem;
  async function upload(rec) {
    const bytes = A.fromB64(rec.data);
    const r = await afetch('POST', '/api/files', bytes, { 'Content-Type': rec.type || 'application/octet-stream', 'X-File-Sha': rec.sha, 'X-File-Name': encodeURIComponent(rec.name || 'file') });
    if (!r.data.ok) throw new Error(r.data.error || 'تعذّر رفع الملف إلى الخادم.');
    return r.data.file;
  }
  const origFromFile = A.fromFile;
  A.fromFile = async function (file) {
    const m = await origFromFile(file); const rec = mem.get(m.att); mem.delete(m.att);
    if (!rec) throw new Error('تعذّر تجهيز الملف.');
    const f = await upload(rec);
    if (f.att !== m.att) throw new Error('بصمة الملف في الخادم لا تطابق الملف المرسل.');
    return m;
  };
  A.putFiles = async function (list) { const arr = Array.isArray(list) ? list : Object.values(list || {}); for (const r of arr) await upload(r); return arr.length; };
  A.get = async function (id) {
    if (!id) return null;
    try {
      const r = await fetch('/api/files/att/' + encodeURIComponent(id), { credentials: 'same-origin' }); if (!r.ok) return null;
      const b = new Uint8Array(await r.arrayBuffer()); const nm = r.headers.get('X-File-Name');
      return { id, name: nm ? decodeURIComponent(nm) : id, type: r.headers.get('Content-Type') || '', size: b.length, sha: r.headers.get('X-File-Sha') || '', data: A.toB64(b) };
    } catch (e) { return null; }
  };
  A.urlOf = async function (meta) { if (!meta) return null; if (meta.data) return meta.data; return meta.att ? '/api/files/att/' + encodeURIComponent(meta.att) : null; };
  A.collect = async function (state, filter) {
    const refs = A.refsOf(state).filter((r) => !filter || filter(r)); const files = [], missing = [], seen = new Set();
    for (const r of refs) { if (r.meta.data && !r.meta.att) continue; if (seen.has(r.meta.att)) continue; seen.add(r.meta.att);
      const f = await A.get(r.meta.att); if (f) files.push(f); else missing.push({ att: r.meta.att, name: r.meta.name, recId: r.recId, no: r.no }); }
    return { files, missing, refs };
  };

  // ---------- الاستيراد من Excel: يُعاد في الخادم على بياناته ----------
  async function importCommit(o) {
    if (o.pkgFiles) { try { await A.putFiles(o.pkgFiles); } catch (e) { return { ok: false, error: 'تعذّر رفع مرفقات الحزمة إلى الخادم (' + e.message + '). لم يتغير شيء.' }; } }
    const r = await afetch('POST', '/api/import', { key: key(), baseVersion: version, wbRows: o.wbRows, decisions: o.decisions || {}, file: o.file || '', fileSha: o.fileSha || '', files: o.pkgFiles ? A.filesMeta(o.pkgFiles) : null, ack: !!o.ack });
    if (r.status === 0) return { ok: false, error: OFF };
    onReply(r);
    if (!r.data.ok) return { ok: false, error: r.data.stale ? 'البيانات تغيّرت من جهاز آخر وحُدّثت الشاشة الآن. راجع المعاينة ثم أعد الاعتماد.' : r.data.error };
    return { ok: true, msg: r.data.msg, result: r.data.result || null };
  }

  // ---------- المزامنة بين الأجهزة: فحص الإصدار كل 10 ثوانٍ ----------
  async function poll() {
    const h = await afetch('GET', '/api/health');
    status.online = h.status !== 0;
    if (h.status === 200 && h.data.version > version) { const s = await afetch('GET', '/api/state'); if (s.data.ok && s.data.version > version) adopt(s.data.state, s.data.version); }
    subs.forEach((f) => { try { f(null); } catch (e) { /* واجهة */ } });
  }
  setInterval(poll, 10000);
  root.addEventListener('online', poll);

  root.GXServer = {
    user, role: ROLE[user.role], dataKind,
    initial: () => ({ s: cur, restored: true, raw: null }),
    get state() { return cur; }, get version() { return version; }, status,
    op, persist, importCommit, poll,
    blocked: (kind) => BLOCKED[kind] || null,
    subscribe: (f) => { subs.push(f); return () => { const i = subs.indexOf(f); if (i >= 0) subs.splice(i, 1); }; },
    logout: async () => { await afetch('POST', '/api/logout', {}); location.replace('/office/'); },
    get: (url) => afetch('GET', url), post: (url, body) => afetch('POST', url, body)
  };
})(window);
