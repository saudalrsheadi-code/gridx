/* ============================================================
   GRID X — المرفقات (تطوير 2026-10-27)
   محتوى الملفات (صور وPDF) يُحفظ في IndexedDB على هذا المتصفح، والسجل يحمل بيانات وصفية فقط:
   { name, type, size, sha, att } — المعرّف att مشتق من بصمة المحتوى، فالملف نفسه لا يُخزَّن مرتين.
   المرفقات القديمة التي تحمل محتواها داخل السجل (data) تبقى تعمل كما هي.
   حزمة التبادل: ملف zip يضم data.xlsx وmanifest.json ومجلد attachments بأسماء لاتينية ثابتة،
   والأسماء الأصلية في البيان (manifest) وفي ملف Excel.
   ============================================================ */
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const X = NODE ? require('./exchange.js') : root.GXExchange;
  // في المتصفح: مكتبة SheetJS المحمّلة (تتضمن CFB لقراءة zip وكتابته). في اختبارات Node: الحزمة المثبتة
  const XL = () => { if (!NODE) return root.XLSX; try { return require('xlsx'); } catch (e) { return require('/tmp/claude-0/smoke/node_modules/xlsx'); } };
  const DB = 'gridx-files', STORE = 'files';
  const MAX_BYTES = 10 * 1024 * 1024;
  const PKG_FORMAT = 'gridx-exchange-package';

  /* ---------- base64 ---------- */
  function toB64(bytes) {
    if (NODE && typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
    let s = ''; const CH = 0x8000; for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(s);
  }
  function fromB64(b64) {
    if (NODE && typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
    const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u;
  }
  const dataUrl = (rec) => 'data:' + (rec.type || 'application/octet-stream') + ';base64,' + rec.data;

  /* ---------- التخزين: IndexedDB، أو ذاكرة مؤقتة إن لم يتوفر (اختبارات Node) ---------- */
  const mem = new Map();
  const hasIDB = () => typeof indexedDB !== 'undefined' && indexedDB && !root.__GX_NO_IDB;
  // التدقيق النهائي 2026-10-27: الذاكرة المؤقتة لاختبارات Node فقط. في المتصفح، غياب IndexedDB خطأ صريح
  // (كان المرفق يُحفظ في الذاكرة فيبدو محفوظاً ثم يضيع عند تحديث الصفحة)
  const useMem = () => !hasIDB() && (NODE || root.__GX_NO_IDB);
  const NO_STORE = 'مخزن المرفقات (IndexedDB) غير متاح في هذا المتصفح أو محظور (قد يكون وضع التصفح الخاص). لم يُحفظ الملف. استخدم متصفحاً يسمح بالتخزين المحلي.';
  const noStore = () => { throw new Error(NO_STORE); };
  let dbP = null;
  function db() {
    if (!dbP) dbP = new Promise((res, rej) => { const rq = indexedDB.open(DB, 1); rq.onupgradeneeded = () => { rq.result.createObjectStore(STORE, { keyPath: 'id' }); }; rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); });
    return dbP;
  }
  async function put(rec) {
    if (useMem()) { mem.set(rec.id, rec); return rec; }
    if (!hasIDB()) noStore();
    const d = await db();
    await new Promise((res, rej) => { const tx = d.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(rec); tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('أُلغيت عملية الحفظ')); });
    return rec;
  }
  async function get(id) {
    if (!id) return null;
    if (useMem()) return mem.get(id) || null;
    if (!hasIDB()) return null;
    const d = await db();
    return new Promise((res, rej) => { const rq = d.transaction(STORE, 'readonly').objectStore(STORE).get(id); rq.onsuccess = () => res(rq.result || null); rq.onerror = () => rej(rq.error); });
  }
  // كل الملفات أو لا شيء: معاملة واحدة
  async function putFiles(list) {
    const arr = Array.isArray(list) ? list : Object.values(list || {});
    if (!arr.length) return 0;
    if (useMem()) { arr.forEach((r) => mem.set(r.id, r)); return arr.length; }
    if (!hasIDB()) noStore();
    const d = await db();
    await new Promise((res, rej) => { const tx = d.transaction(STORE, 'readwrite'); const st = tx.objectStore(STORE); arr.forEach((r) => st.put({ id: r.id, name: r.name, type: r.type, size: r.size, sha: r.sha, data: r.data })); tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('أُلغيت عملية الحفظ')); });
    return arr.length;
  }

  /* ---------- من ملف إلى مرفق ---------- */
  function makeRec(name, type, bytes) {
    const sha = X.sha256Bytes(bytes);
    return { id: 'ATT-' + sha.slice(0, 24), name, type: type || '', size: bytes.length, sha, data: toB64(bytes) };
  }
  const metaOf = (rec) => ({ name: rec.name, type: rec.type, size: rec.size, sha: rec.sha, att: rec.id });
  // الصور تُصغَّر (حتى 1600 بكسل) لتوفير المساحة؛ PDF وغيره يُحفظ كما هو
  function readFileBytes(file) { return new Promise((res, rej) => { const rd = new FileReader(); rd.onload = () => res(new Uint8Array(rd.result)); rd.onerror = () => rej(rd.error); rd.readAsArrayBuffer(file); }); }
  function shrink(file) {
    return new Promise((res) => {
      const url = URL.createObjectURL(file); const img = new Image();
      img.onload = () => { try { const k = Math.min(1, 1600 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); c.toBlob((b) => { URL.revokeObjectURL(url); res(b); }, 'image/jpeg', 0.8); } catch (e) { URL.revokeObjectURL(url); res(null); } };
      img.onerror = () => { URL.revokeObjectURL(url); res(null); }; img.src = url;
    });
  }
  async function fromFile(file) {
    if (!file) return null;
    if (file.size > MAX_BYTES) throw new Error('حجم الملف ' + (file.size / 1048576).toFixed(1) + ' ميجابايت يتجاوز الحد (10 ميجابايت).');
    let bytes, type = file.type || '', name = file.name;
    if (/^image\//.test(type) && typeof document !== 'undefined' && !/svg/.test(type)) {
      const b = await shrink(file);
      if (b) { bytes = new Uint8Array(await b.arrayBuffer()); type = 'image/jpeg'; }
    }
    if (!bytes) bytes = await readFileBytes(file);
    if (!bytes.length) throw new Error('الملف فارغ.');
    const rec = makeRec(name, type, bytes);
    await put(rec);
    return metaOf(rec);
  }
  // رابط عرض المرفق: القديم (data) مباشرة، والجديد من التخزين المحلي
  async function urlOf(meta) {
    if (!meta) return null;
    if (meta.data) return meta.data;
    const r = await get(meta.att);
    return r ? dataUrl(r) : null;
  }
  // كل المرفقات المشار إليها في الحالة
  function refsOf(state) {
    const out = [];
    const add = (coll, rec, m) => { if (m) out.push({ coll, recId: rec.id, no: rec.no || '', meta: m }); };
    (state.expenses || []).forEach((e) => { add('expenses', e, e.receipt); (e.docs || []).forEach((m) => add('expenses', e, m)); });
    (state.contributions || []).forEach((k) => { add('contributions', k, k.attachment); (k.docs || []).forEach((m) => add('contributions', k, m)); });
    (state.settlements || []).forEach((t) => { add('settlements', t, t.attachment); (t.docs || []).forEach((m) => add('settlements', t, m)); });
    return out;
  }
  // للنسخة الاحتياطية: محتوى كل المرفقات المخزنة محلياً + قائمة ما لم يُعثر عليه
  async function collect(state, filter) {
    const refs = refsOf(state).filter((r) => !filter || filter(r));
    const files = [], missing = [], seen = new Set();
    for (const r of refs) {
      if (r.meta.data && !r.meta.att) continue; // مضمَّن داخل السجل نفسه
      if (seen.has(r.meta.att)) continue; seen.add(r.meta.att);
      const f = await get(r.meta.att);
      if (f) files.push({ id: f.id, name: f.name, type: f.type, size: f.size, sha: f.sha, data: f.data }); else missing.push({ att: r.meta.att, name: r.meta.name, recId: r.recId, no: r.no });
    }
    return { files, missing, refs };
  }

  /* ---------- حزمة التبادل (zip) ---------- */
  const extOf = (name, type) => { const m = /\.([A-Za-z0-9]{1,6})$/.exec(name || ''); return m ? m[1].toLowerCase() : /pdf/.test(type) ? 'pdf' : /jpe?g/.test(type) ? 'jpg' : /png/.test(type) ? 'png' : 'bin'; };
  async function buildPackage(state, spec, xlsxBytes) {
    const rows = spec.exportRec.rows; const ids = new Set(); Object.keys(rows).forEach((k) => Object.keys(rows[k]).forEach((id) => ids.add(id)));
    const c = await collect(state, (r) => ids.has(r.recId));
    const C = XL().CFB; const z = C.utils.cfb_new();
    const byId = {}; c.files.forEach((f) => { byId[f.id] = f; });
    const entries = [];
    c.refs.forEach((r, i) => {
      const f = r.meta.att ? byId[r.meta.att] : null; const data = f ? f.data : r.meta.data && /^data:[^;]*;base64,/.test(r.meta.data) ? r.meta.data.split(',')[1] : null;
      if (!data) return;
      const path = 'attachments/' + r.recId + '/' + String(i + 1).padStart(3, '0') + '-' + (r.meta.sha || X.sha256('x' + i)).slice(0, 8) + '.' + extOf(r.meta.name, r.meta.type);
      C.utils.cfb_add(z, '/' + path, fromB64(data));
      entries.push({ path, name: r.meta.name, type: r.meta.type || (f && f.type) || '', size: f ? f.size : null, sha: r.meta.sha || (f && f.sha) || X.sha256Bytes(fromB64(data)), recordId: r.recId, recordNo: r.no, section: r.coll });
    });
    const manifest = { format: PKG_FORMAT, version: 1, fileId: spec.tid, created: new Date().toISOString(), xlsx: 'data.xlsx', note: 'أضف المرفقات الجديدة داخل مجلد attachments واكتب اسم الملف في عمود «مرفق جديد» في السطر المقصود.', files: entries, missing: c.missing };
    C.utils.cfb_add(z, '/data.xlsx', new Uint8Array(xlsxBytes));
    C.utils.cfb_add(z, '/manifest.json', new Uint8Array(utf8Bytes(JSON.stringify(manifest, null, 1))));
    const out = C.write(z, { type: 'array', fileType: 'zip' });
    return { bytes: out, fileName: spec.fileName.replace(/\.xlsx$/, '') + '-حزمة.zip', files: entries.length, missing: c.missing.length, manifest };
  }
  const utf8Bytes = (s) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s) : X.utf8(s));
  // أسماء ملفات zip تُقرأ بترميز UTF-8 حتى لو لم يُعلَّم الترميز في الحزمة
  function fixName(n) { try { const b = new Uint8Array(Array.from(n, (ch) => ch.charCodeAt(0) & 255)); if (Array.from(n).some((ch) => ch.charCodeAt(0) > 255)) return n; const d = new TextDecoder('utf-8', { fatal: true }).decode(b); return d; } catch (e) { return n; } }
  function readPackage(bytes) {
    const C = XL().CFB; let z;
    try { z = C.read(bytes, { type: NODE ? 'buffer' : 'array' }); } catch (e) { return { fatal: 'الحزمة تالفة أو ليست ملف zip صالحاً (' + String(e.message).slice(0, 80) + ').' }; }
    const list = [];
    z.FullPaths.forEach((p, i) => { const fi = z.FileIndex[i]; if (!fi || fi.type !== 2 || !fi.content) return; const rel = fixName(p.replace(/^[^/]*\//, '')); if (/Sh33tJ5/.test(rel)) return; list.push({ path: rel, bytes: new Uint8Array(fi.content) }); });
    const warnings = [];
    const mf = list.find((x) => /(^|\/)manifest\.json$/i.test(x.path));
    let manifest = null; if (mf) { try { manifest = JSON.parse(new TextDecoder('utf-8').decode(mf.bytes)); } catch (e) { warnings.push('ملف manifest.json تالف؛ تُقرأ المرفقات من مجلد attachments دون التحقق من بصماتها.'); } }
    if (manifest && manifest.format !== PKG_FORMAT) warnings.push('ملف manifest.json ليس من حزمة GRIDX؛ تجاهله النظام.');
    const xs = list.filter((x) => /\.xlsx$/i.test(x.path));
    const xl = xs.find((x) => /(^|\/)data\.xlsx$/i.test(x.path)) || xs[0];
    if (!xl) return { fatal: 'الحزمة لا تحتوي ملف Excel (data.xlsx).' };
    if (xs.length > 1) warnings.push('الحزمة تحتوي أكثر من ملف Excel؛ استُخدم «' + xl.path + '».');
    const files = {}; const dupNames = new Set();
    const known = {}; ((manifest && manifest.files) || []).forEach((e) => { known[e.path] = e; });
    list.filter((x) => /(^|\/)attachments\//i.test(x.path)).forEach((x) => {
      const base = x.path.split('/').pop(); if (!base) return;
      const m = known[x.path];
      const rec = makeRec(m ? m.name : base, m ? m.type : (/\.pdf$/i.test(base) ? 'application/pdf' : /\.jpe?g$/i.test(base) ? 'image/jpeg' : /\.png$/i.test(base) ? 'image/png' : ''), x.bytes);
      if (m && m.sha && m.sha !== rec.sha) { warnings.push('المرفق «' + (m.name || base) + '» لا يطابق بصمته في البيان (عُدّل أو تلف)؛ لم يُقبل.'); return; }
      if (x.bytes.length > MAX_BYTES) { warnings.push('المرفق «' + base + '» يتجاوز 10 ميجابايت؛ لم يُقبل.'); return; }
      [base, rec.name].forEach((key) => { if (files[key] && files[key].sha !== rec.sha) dupNames.add(key); else files[key] = rec; });
    });
    dupNames.forEach((n) => { delete files[n]; warnings.push('أكثر من ملف بالاسم «' + n + '» في الحزمة بمحتوى مختلف؛ لم يُقبل أي منها بهذا الاسم. أعد التسمية.'); });
    const missing = ((manifest && manifest.files) || []).filter((e) => !list.some((x) => x.path === e.path));
    if (missing.length) warnings.push(missing.length + ' مرفقاً مذكوراً في البيان غير موجود في الحزمة (' + missing.slice(0, 3).map((e) => e.name).join('، ') + (missing.length > 3 ? '…' : '') + '). السجلات لا تتأثر؛ المرفقات الموجودة في المنصة تبقى كما هي.');
    if (manifest && manifest.missing && manifest.missing.length) warnings.push(manifest.missing.length + ' مرفقاً لم يكن محتواه متاحاً عند تصدير الحزمة (لم يُرسَل مع الحزمة).');
    return { xlsx: xl.bytes, files, warnings, manifest };
  }
  function filesMeta(files) { const o = {}; Object.keys(files || {}).forEach((k) => { o[k] = metaOf(files[k]); }); return o; }

  /* ---------- النسخة الاحتياطية ---------- */
  // يتحقق من محتوى كل مرفق في النسخة مقابل بصمته
  function verifyFiles(list) {
    const ok = [], bad = [];
    (list || []).forEach((f) => { try { const b = fromB64(f.data || ''); if (b.length && X.sha256Bytes(b) === f.sha) ok.push(f); else bad.push(f.name || f.id); } catch (e) { bad.push(f.name || f.id); } });
    return { ok, bad };
  }

  const api = { put, get, putFiles, fromFile, urlOf, refsOf, collect, buildPackage, readPackage, filesMeta, verifyFiles, makeRec, metaOf, toB64, fromB64, MAX_BYTES, PKG_FORMAT, _mem: mem };
  if (NODE) module.exports = api; else root.GXAtt = api;
})(typeof window !== 'undefined' ? window : globalThis);