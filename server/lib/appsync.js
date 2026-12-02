'use strict';
// كتابات المنصة التي ليست عملية محرك واحدة (وضع الخادم):
//  1) تحديثات غير مالية: سجل التبادل، سجل التصدير، ودفتر العمليات (إضافة فقط)، ومهمة تسوية فرق البنك.
//     تُقبل فقط إذا لم تغيّر أي قيد محاسبي (القيود قبل = بعد) — ضمان أنها لا تمس المال.
//  2) الاستيراد من Excel: يُعاد تشغيله في الخادم على بيانات الخادم بالمحرك نفسه (GXImport.dryRun)، لا تُقبل نتيجة محسوبة في المتصفح.
const path = require('path');
const { sha256, canon } = require('./util');
const META_KEYS = ['exchangeLog', 'dataExports', 'log', 'meta'];
const MAX_ENTRY = 20000;

function journalSig(G, s) { return sha256(canon(G.journal(s))); }

// patch = { exchangeLog?, dataExports?, log?, meta? } — القيم الجديدة الكاملة لهذه المفاتيح كما في المتصفح
function metaPatch(G, state, patch, role) {
  const keys = Object.keys(patch || {});
  if (!keys.length) return { ok: false, error: 'لا تغييرات.' };
  const bad = keys.filter((k) => !META_KEYS.includes(k));
  if (bad.length) return { ok: false, error: 'تغيير غير مسموح من هذا المسار: ' + bad.join('، ') + '. العمليات المالية تمر عبر المحرك فقط.' };
  const next = Object.assign({}, state);
  for (const k of keys) {
    const v = patch[k];
    if (k === 'log') {
      // إضافة فقط: السجلات الحالية تبقى كما هي، والجديد في أوله
      if (!Array.isArray(v)) return { ok: false, error: 'دفتر العمليات غير صالح.' };
      const cur = state.log || []; const ids = new Set(cur.map((x) => x.id));
      const added = v.filter((x) => x && !ids.has(x.id));
      if (added.length > 5 || added.some((x) => JSON.stringify(x).length > MAX_ENTRY || x.amount && typeof x.amount !== 'number')) return { ok: false, error: 'إضافة غير صالحة إلى دفتر العمليات.' };
      added.forEach((x) => { x.role = role; });
      next.log = added.concat(cur);
    } else if (k === 'exchangeLog' || k === 'dataExports') {
      if (!Array.isArray(v) || v.some((x) => !x || typeof x !== 'object' || JSON.stringify(x).length > MAX_ENTRY * 5)) return { ok: false, error: 'سجل غير صالح.' };
      if (k === 'exchangeLog') { const curIds = new Set((state.exchangeLog || []).map((x) => x.id)); const added = v.filter((x) => !curIds.has(x.id)); if (added.some((x) => x.type === 'import')) return { ok: false, error: 'تسجيل الاستيراد يتم من مسار الاستيراد في الخادم.' }; }
      next[k] = v;
    } else if (k === 'meta') {
      // المسموح في meta: مهمة تسوية فرق البنك فقط (إغلاقها مع التوثيق)
      const a = Object.assign({}, state.meta || {}), b = Object.assign({}, v || {});
      const ta = a.goLive && a.goLive.bankTask, tb = b.goLive && b.goLive.bankTask;
      const strip = (m) => { const c = JSON.parse(JSON.stringify(m)); if (c.goLive) delete c.goLive.bankTask; return canon(c); };
      if (strip(a) !== strip(b)) return { ok: false, error: 'تغيير إعدادات النظام لا يتم من هذا المسار.' };
      if (canon(ta || null) !== canon(tb || null)) {
        if (!ta || ta.status === 'closed' || !tb || tb.status !== 'closed') return { ok: false, error: 'يُسمح فقط بإغلاق مهمة تسوية البنك المفتوحة.' };
        if (tb.closeMethod === 'keep' && role !== 'manager') return { ok: false, error: 'توثيق سبب استمرار الفرق من صلاحية المدير العام.' };
        tb.closedBy = role;
      }
      next.meta = b;
    }
  }
  if (journalSig(G, state) !== journalSig(G, next)) return { ok: false, error: 'التغيير يمس القيود المحاسبية؛ رُفض. العمليات المالية تمر عبر المحرك فقط.' };
  return { ok: true, state: next, msg: 'حُفظ.', detail: { keys } };
}

// الاستيراد من Excel في الخادم — نفس منطق اعتماد الاستيراد في المنصة (pages3: commitNow) مع إعادة التجربة على بيانات الخادم
function importCommit(srcDir, G, state, b, role, nowIso) {
  const IM = require(path.join(srcDir, 'importer.js')); const XC = require(path.join(srcDir, 'exchange.js'));
  const ctx0 = { role, file: b.file || '', decisions: b.decisions || {}, files: b.files || null };
  const batchId = G.uid('IMP'), bts = nowIso;
  const r = IM.dryRun(state, b.wbRows || {}, Object.assign({ batchId, ts: bts }, ctx0));
  if (r.fatal) return { ok: false, error: r.fatal };
  if (!r.okCount) return { ok: false, error: 'لا توجد سطور جديدة أو معدّلة صالحة للدمج.' };
  if (r.errCount && !b.ack) return { ok: false, error: 'أكّد أن السطور التي بها أخطاء لن تُستورد.' };
  let next = G.clone(r.state);
  const batch = { id: batchId, date: bts.slice(0, 10), ts: bts, file: b.file || '', ok: r.okCount, err: r.errCount, dup: r.dupCount, conflict: r.conflictCount, sha: String(b.fileSha || '').slice(0, 16), kind: r.kind, role,
    sheets: r.summary.filter((x) => x.ok).map((x) => x.name), decisions: b.decisions || {} };
  next.imports = (next.imports || []).concat([batch]);
  next.log = [{ id: G.uid('LOG'), ts: bts, date: bts.slice(0, 10), role, type: 'استيراد', desc: 'استيراد ' + r.okCount + ' سطر' + (r.errCount ? '، وتُخطي ' + r.errCount : '') + (r.dupCount ? '، ومكرر ' + r.dupCount : '') + (batch.file ? ' — الملف: ' + batch.file : ''), amount: null, status: 'مكتمل', file: batch.file }].concat(next.log || []);
  next = XC.addEntry(next, { type: 'import', role, file: batch.file, sha: b.fileSha, batch: batchId, ts: bts, note: 'قالب ' + (r.kindLabel || 'المحاسب') + (r.techName ? ' — ' + r.techName : ''),
    counts: r.counts ? Object.assign({ ok: r.okCount, dup: r.dupCount, conflict: r.conflictCount, err: r.onlyErr }, r.counts) : { ok: r.okCount, dup: r.dupCount, conflict: r.conflictCount, err: r.onlyErr },
    errors: r.results.filter((x) => !x.ok && x.kind !== 'unchanged').slice(0, 300).map((x) => ({ sheet: x.sheetName, n: x.n, ref: x.ref, kind: x.kind, error: x.error, decision: x.decision || '' })) });
  return { ok: true, state: next, msg: 'اكتمل الاستيراد: ' + r.okCount + ' سطر' + (r.errCount ? '، وتُخطي ' + r.errCount + ' سطر بها أخطاء.' : '.'), detail: { batchId, ok: r.okCount, err: r.errCount, dup: r.dupCount, file: batch.file, fileSha: b.fileSha },
    result: { batchId, okCount: r.okCount, errCount: r.errCount, counts: r.counts || null, kind: r.kind } };
}
module.exports = { metaPatch, importCommit, META_KEYS, journalSig };
