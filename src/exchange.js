/* ============================================================
   GRID X — تبادل البيانات: معرّفات العمليات، بصمة النسخ الاحتياطية،
   وسجل الاستيراد والتصدير والأخطاء. منطق مستقل عن الواجهة وعن المحرك المالي.
   لا يغيّر أي حساب مالي؛ كل عملية مالية تمر عبر المحرك نفسه.
   ============================================================ */
(function (root) {
  'use strict';

  /* ---------- SHA-256 متزامن (UTF-8) — يعمل في المتصفح وNode بلا مكتبات ---------- */
  const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  function utf8(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) { const d = str.charCodeAt(i + 1); if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; } }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }
  function sha256Bytes(bytes) {
    const l = bytes.length, bitLenHi = Math.floor(l / 0x20000000), bitLenLo = (l * 8) >>> 0;
    const nBlocks = ((l + 9 + 63) >> 6);
    const m = new Uint8Array(nBlocks * 64); m.set(bytes); m[l] = 0x80;
    const e = m.length;
    m[e - 8] = (bitLenHi >>> 24) & 255; m[e - 7] = (bitLenHi >>> 16) & 255; m[e - 6] = (bitLenHi >>> 8) & 255; m[e - 5] = bitLenHi & 255;
    m[e - 4] = (bitLenLo >>> 24) & 255; m[e - 3] = (bitLenLo >>> 16) & 255; m[e - 2] = (bitLenLo >>> 8) & 255; m[e - 1] = bitLenLo & 255;
    const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const W = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let b = 0; b < nBlocks; b++) {
      for (let i = 0; i < 16; i++) { const j = b * 64 + i * 4; W[i] = (m[j] << 24) | (m[j + 1] << 16) | (m[j + 2] << 8) | m[j + 3]; }
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3), s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
      }
      let [a, bb, c, d, ee, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(ee, 6) ^ rotr(ee, 11) ^ rotr(ee, 25), ch = (ee & f) ^ (~ee & g), t1 = (h + S1 + ch + K[i] + W[i]) | 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), mj = (a & bb) ^ (a & c) ^ (bb & c), t2 = (S0 + mj) | 0;
        h = g; g = f; f = ee; ee = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + bb) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + ee) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }
  const TE = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  const sha256 = (input) => sha256Bytes(typeof input === 'string' ? (TE ? TE.encode(input) : utf8(input)) : input);

  /* ---------- معرّفات العمليات ---------- */
  // صيغة المعرّف: رمز القالب (6 أحرف) - رقم تسلسلي، مثل K7Q2MX-0001. يُقبل أي معرّف من 6 إلى 64 حرفاً لاتينياً/رقمياً.
  const OPREF_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{5,63}$/;
  const B32 = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  function randomCode(n) {
    let out = '';
    const c = (typeof crypto !== 'undefined' && crypto.getRandomValues) ? crypto.getRandomValues(new Uint8Array(n)) : null;
    for (let i = 0; i < n; i++) out += B32[(c ? c[i] : Math.floor(Math.random() * 256)) % B32.length];
    return out;
  }
  // يحتوي حرفاً واحداً على الأقل حتى لا تحوّله برامج الجداول إلى رقم أو تاريخ
  const templateId = () => { let c; do { c = randomCode(6); } while (!/[A-Z]/.test(c)); return c; };
  const refsFor = (tid, n) => Array.from({ length: n }, (_, i) => tid + '-' + String(i + 1).padStart(4, '0'));
  // تمثيل ثابت للسطر بغض النظر عن ترتيب المفاتيح، لاكتشاف أي تعديل على سطر سبق استيراده
  function canon(v) {
    if (v === undefined) return 'null';
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  }
  function rowHash(sheet, rec) {
    const r = Object.assign({}, rec); delete r.opRef;
    Object.keys(r).forEach((k) => { if (r[k] === '' || r[k] === undefined) r[k] = null; });
    // عمود «سبب اختلاف الضريبة» أُضيف 2026-10-27: فراغه لا يغيّر بصمة الأسطر المستوردة بقوالب سابقة
    if (r.vatReason == null) delete r.vatReason;
    return sha256(sheet + '|' + canon(r)).slice(0, 20);
  }

  function b64bytes(b64) {
    if (typeof Buffer !== 'undefined' && typeof window === 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
    const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u;
  }
  /* ---------- النسخة الاحتياطية ببصمة تحقق ---------- */
  const FORMAT = 'gridx-backup', FORMAT_VERSION = 2;
  const COUNT_KEYS = ['accounts', 'partners', 'projects', 'technicians', 'extracts', 'collections', 'expenses', 'payments', 'contributions', 'settlements', 'transfers', 'adjustments', 'distributions', 'reserveMoves', 'scheduled', 'tasks', 'maintenance'];
  const COUNT_L = { accounts: 'حساب', partners: 'شريك', projects: 'مشروع', technicians: 'فني', extracts: 'مستخلص', collections: 'تحصيل', expenses: 'مصروف', payments: 'سداد', contributions: 'مساهمة', settlements: 'تسوية شريك', transfers: 'تحويل', adjustments: 'تسوية نقدية', distributions: 'توزيع', reserveMoves: 'حركة مخصص', scheduled: 'التزام', tasks: 'مهمة', maintenance: 'صيانة' };
  const countsOf = (s) => { const o = {}; COUNT_KEYS.forEach((k) => { o[k] = Array.isArray(s && s[k]) ? s[k].length : 0; }); return o; };
  function buildBackup(state, info) {
    info = info || {};
    const body = JSON.stringify(state);
    const env = { format: FORMAT, formatVersion: FORMAT_VERSION, createdAt: info.ts || new Date().toISOString(), app: info.app || 'GRIDX v21',
      exportedBy: info.role || '', dataKind: state && state.meta && state.meta.demo === false ? 'real' : 'demo', counts: countsOf(state), bytes: body.length, sha256: sha256(body), state };
    // محتوى المرفقات (تطوير 2026-10-27): كل ملف ببصمته؛ يُتحقق منه عند الاستعادة. النسخ السابقة بلا هذا الحقل تبقى صالحة.
    if (info.attachments) { env.attachments = info.attachments; env.attachmentsMissing = info.attachmentsMissing || []; }
    return { text: JSON.stringify(env, null, 1), sha: env.sha256, counts: env.counts, dataKind: env.dataKind, files: (info.attachments || []).length, filesMissing: (info.attachmentsMissing || []).length };
  }
  const okShape = (d) => !!(d && d.meta && d.meta.version === 3 && Array.isArray(d.accounts) && Array.isArray(d.extracts) && Array.isArray(d.expenses) && Array.isArray(d.partners) && d.settings && typeof d.settings === 'object');
  // يتحقق من الملف قبل أي استعادة. fatal = يمنع الاستعادة؛ warnings = تُعرض للتأكيد.
  function verifyBackup(text, G, current) {
    const fatal = [], warnings = [], info = {};
    if (typeof text !== 'string' || !text.trim()) return { ok: false, fatal: ['الملف فارغ.'], warnings, info };
    let d;
    try { d = JSON.parse(text); } catch (e) { return { ok: false, fatal: ['الملف تالف أو غير مكتمل: تعذّرت قراءته كنسخة JSON (' + String(e.message).slice(0, 80) + ').'], warnings, info }; }
    let st;
    if (d && d.format === FORMAT) {
      info.format = 'v' + d.formatVersion; info.createdAt = d.createdAt; info.exportedBy = d.exportedBy; info.dataKind = d.dataKind; info.sha = d.sha256;
      if (d.formatVersion > FORMAT_VERSION) fatal.push('النسخة من إصدار أحدث من المنصة (' + d.formatVersion + '). حدّث المنصة أولاً.');
      st = d.state;
      if (!st || typeof st !== 'object') fatal.push('الملف لا يحتوي بيانات المنصة.');
      else {
        const body = JSON.stringify(st);
        if (!d.sha256 || sha256(body) !== d.sha256) fatal.push('بصمة التحقق (SHA-256) لا تطابق المحتوى: الملف عُدِّل أو تلف بعد تصديره. لا تُستعاد هذه النسخة.');
        const c = countsOf(st);
        const diff = COUNT_KEYS.filter((k) => d.counts && d.counts[k] !== c[k]);
        if (diff.length) fatal.push('أعداد السجلات لا تطابق ما سُجّل عند التصدير (' + diff.map((k) => COUNT_L[k]).join('، ') + ').');
      }
    } else if (okShape(d)) {
      st = d; info.format = 'قديمة (بلا بصمة)';
      warnings.push('نسخة بصيغة قديمة بلا بصمة تحقق: لا يمكن إثبات أنها لم تُعدَّل بعد تصديرها. استعدها فقط إن كنت متأكداً من مصدرها.');
    } else {
      return { ok: false, fatal: ['الملف لا يطابق صيغة نسخة GRIDX الاحتياطية.'], warnings, info };
    }
    if (st && !fatal.length) {
      if (!okShape(st)) fatal.push('بنية البيانات داخل النسخة ناقصة (الحسابات أو المستخلصات أو المصروفات أو الشركاء أو الإعدادات).');
      else {
        let m;
        try { m = G.migrate(st); } catch (e) { fatal.push('تعذّرت تهيئة بيانات النسخة: ' + e.message); }
        if (m) {
          let lc;
          try { lc = G.ledgerCheck(m); } catch (e) { fatal.push('تعذّر توليد القيود من النسخة: ' + e.message); }
          if (lc && !lc.ok) fatal.push('القيود المحاسبية في النسخة غير متوازنة أو لا تطابق الأرصدة النقدية.');
          let inv = [];
          try { inv = G.invariants(m).filter((x) => !x.pass); } catch (e) { inv = [{ name: 'تعذّر تشغيل فحوص السلامة' }]; }
          if (inv.length) warnings.push('النسخة لا تجتاز ' + inv.length + ' من فحوص السلامة: ' + inv.slice(0, 3).map((x) => x.name).join('؛ ') + '.');
          info.counts = countsOf(m); info.demo = !(m.meta && m.meta.demo === false);
          if (current && current.meta && current.meta.demo === false && info.demo) warnings.push('تنبيه مهم: النسخة تحتوي بيانات تجريبية، والبيانات الحالية فعلية. الاستعادة ستستبدل البيانات الفعلية ببيانات تجريبية.');
          st = m;
        }
      }
    }
    // المرفقات: تحقق من بصمة كل ملف، ومن وجود الملفات التي تشير إليها السجلات
    let attachments = [];
    if (st && !fatal.length) {
      const list = (d && Array.isArray(d.attachments)) ? d.attachments : [];
      const okF = [], bad = [];
      list.forEach((f) => { try { const b = b64bytes(f.data || ''); if (b.length && sha256Bytes(b) === f.sha) okF.push(f); else bad.push(f.name || f.id); } catch (e) { bad.push(f.name || f.id); } });
      attachments = okF; info.files = okF.length;
      if (bad.length) warnings.push(bad.length + ' مرفقاً في النسخة لا يطابق بصمته (تلف أو تعديل): ' + bad.slice(0, 3).join('، ') + '. لن يُستعاد محتواه.');
      const ids = new Set(okF.map((f) => f.id)); const refs = [];
      ['expenses', 'contributions', 'settlements'].forEach((k) => (st[k] || []).forEach((r) => [r.receipt, r.attachment].concat(r.docs || []).forEach((m) => { if (m && m.att) refs.push(m.att); })));
      const miss = Array.from(new Set(refs)).filter((id) => !ids.has(id));
      info.filesMissing = miss.length;
      if (miss.length) warnings.push(miss.length + ' مرفقاً تشير إليه السجلات غير موجود في هذه النسخة' + (d && d.attachments ? '' : ' (نسخة قديمة لا تحمل محتوى المرفقات)') + '. السجلات تُستعاد، وتبقى هذه المرفقات متاحة فقط إن كانت محفوظة في هذا المتصفح.');
    }
    return { ok: !fatal.length, fatal, warnings, info, state: fatal.length ? null : st, attachments };
  }

  /* ---------- سجل الاستيراد والتصدير والأخطاء ---------- */
  const LOG_MAX = 300, ERR_MAX = 200;
  const XT = { import: 'استيراد', import_fail: 'استيراد مرفوض', export_backup: 'تصدير نسخة احتياطية', restore: 'استعادة نسخة', restore_fail: 'استعادة مرفوضة', undo: 'تراجع عن استيراد', template: 'تنزيل قالب', export_partner: 'تصدير كشف شريك', export_data: 'تصدير ملف بيانات', export_package: 'تصدير حزمة تبادل' };
  function entry(o) {
    return { id: 'XL-' + Date.now().toString(36) + randomCode(4), ts: o.ts || new Date().toISOString(), type: o.type, label: XT[o.type] || o.type, role: o.role || '', file: o.file || '',
      sha: o.sha ? String(o.sha).slice(0, 16) : '', batch: o.batch || '', counts: o.counts || null, note: o.note || '', errors: (o.errors || []).slice(0, ERR_MAX), errTotal: (o.errors || []).length };
  }
  // يعيد حالة جديدة بإضافة سطر في سجل التبادل (لا يمس أي بيانات مالية)
  function addEntry(state, o) { const e = entry(o); return Object.assign({}, state, { exchangeLog: [e].concat(state.exchangeLog || []).slice(0, LOG_MAX) }); }
  // عند الاستعادة أو التراجع يبقى سجل التبادل الحالي ولا يُفقد
  function carryLog(from, to) {
    const seen = {}; const all = [].concat(from.exchangeLog || [], to.exchangeLog || []).filter((e) => (seen[e.id] ? false : (seen[e.id] = true)));
    all.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0));
    return Object.assign({}, to, { exchangeLog: all.slice(0, LOG_MAX) });
  }
  // هل استُورد هذا الملف نفسه (بصمة البايتات) من قبل؟
  const priorImportOf = (state, sha) => (state.exchangeLog || []).find((e) => e.type === 'import' && sha && e.sha === String(sha).slice(0, 16));

  const api = { sha256, sha256Bytes, utf8, OPREF_RE, templateId, refsFor, rowHash, canon, buildBackup, verifyBackup, countsOf, okShape, addEntry, carryLog, priorImportOf, XT, FORMAT, FORMAT_VERSION };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GXExchange = api;
})(typeof window !== 'undefined' ? window : globalThis);