'use strict';
// استيراد نسخة المتصفح الاحتياطية (gridx-backup) إلى قاعدة خادم جديدة — مرة واحدة.
// الخطوات: تحقق المنصة نفسها من الملف (البصمة والأعداد والقيود) ← بصمة مخرجات المحرك قبل ← بناء القاعدة في مجلد مؤقت
// ← نقل المرفقات بالتحقق من بصمة كل ملف وربطها بسجلاتها ← إعادة القراءة من القاعدة ← بصمة بعد.
// أي اختلاف واحد = إيقاف وحذف المجلد المؤقت؛ لا يُنشأ مجلد البيانات النهائي إلا بعد نجاح كل الفحوص.
const fs = require('fs'), path = require('path');
const { sha256 } = require('./util');

function importBrowserBackup(o) {
  const { file, target, G, Gfixed, golden, engineSha, by } = o;
  const X = require(path.join(o.srcDir, 'exchange.js'));
  if (fs.existsSync(target) && fs.readdirSync(target).length) throw new Error('مجلد البيانات ليس فارغاً؛ الاستيراد يكون إلى مجلد جديد فقط.');
  const text = fs.readFileSync(file, 'utf8');
  const v = X.verifyBackup(text, G);
  const report = { file: path.basename(file), fileSha: sha256(text), fatal: v.fatal, warnings: v.warnings, info: v.info };
  if (!v.ok) return Object.assign(report, { ok: false, stop: 'الملف لم يجتز تحقق المنصة.' });
  const blocking = v.warnings.filter((w) => /لا يطابق بصمته|غير موجود في هذه النسخة|فحوص السلامة|بلا بصمة/.test(w));
  if (blocking.length && !o.acceptWarnings) return Object.assign(report, { ok: false, stop: 'تحذيرات تمنع الاستيراد التلقائي (مرفقات مفقودة أو تالفة، أو فحوص سلامة، أو نسخة بلا بصمة). راجعها ثم أعد التشغيل بالخيار --accept-warnings إن قررت المتابعة.' });
  const state = v.state; // بعد G.migrate — ما تعرضه المنصة في المتصفح تماماً
  const asOf = o.asOf || new Date().toISOString().slice(0, 10);
  const before = golden.fingerprint(Gfixed, state, asOf);
  const work = target + '.importing'; fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(path.join(work, 'files'), { recursive: true });
  try {
    const dbm = require('./db'); const db = dbm.open(path.join(work, 'gridx.db'));
    const { Ledger } = require('./ledger'); const { FileStore, refsOf } = require('./files'); const { loadState } = require('./store');
    const L = new Ledger({ db, G, engineSha });
    L.init(state, { actor: by || 'cli', role: 'system', source: path.basename(file), detail: { fileSha: report.fileSha, sha: v.info.sha, dataKind: v.info.dataKind || (v.info.demo ? 'demo' : 'real'), counts: v.info.counts, goldenBefore: before.sha } });
    dbm.setMeta(db, 'data_kind', v.info.demo ? 'demo' : 'real');
    const files = new FileStore(path.join(work, 'files'), db);
    const byAtt = new Map();
    for (const f of v.attachments) { const meta = files.put(Buffer.from(f.data, 'base64'), { sha: f.sha, type: f.type, name: f.name, checkType: false }); byAtt.set(f.id, meta); }
    const links = []; const detached = [];
    dbm.tx(db, () => {
      refsOf(state).forEach((r) => {
        if (!r.meta.att) return;
        const f = files.byAtt(r.meta.att);
        if (f) { files.link(r.coll, r.recId, f.sha, r.meta.name, by || 'import'); links.push(r.meta.att); } else detached.push({ coll: r.coll, recId: r.recId, no: r.no, name: r.meta.name });
      });
      require('./audit').append(db, { action: 'files.import', actor: by || 'cli', role: 'system', detail: { files: v.attachments.length, links: links.length, missing: detached.length } });
    });
    // إعادة القراءة من القاعدة كما سيقرؤها الخادم عند التشغيل
    const back = loadState(db);
    const exact = JSON.stringify(back) === JSON.stringify(state);
    const after = golden.fingerprint(Gfixed, back, asOf);
    const diffs = golden.diff(before, after, 20);
    const fc = files.check(back, refsOf);
    const av = require('./audit').verify(db);
    Object.assign(report, { asOf, exact, goldenBefore: before.sha, goldenAfter: after.sha, ref: after.ref, sections: after.sections, invariantsFailing: after.invariantsFailing,
      files: { stored: v.attachments.length, refs: fc.refs, ok: fc.ok, missing: fc.missing.length, corrupt: fc.corrupt.length, unlinked: fc.unlinked.length, detached }, audit: { ok: av.ok, count: av.count } });
    const stop = [];
    if (!exact) stop.push('البيانات بعد القراءة من القاعدة لا تطابق الأصل حرفياً.');
    if (before.sha !== after.sha) stop.push('مخرجات المحرك تغيّرت بعد النقل: ' + diffs.map((d) => d.section + ':' + d.key).join('، '));
    if (fc.corrupt.length || fc.unlinked.length) stop.push('مرفقات تالفة أو غير مرتبطة.');
    if (fc.missing.length && !o.acceptWarnings) stop.push(fc.missing.length + ' مرفقاً تشير إليه السجلات غير موجود في الملف.');
    if (!av.ok) stop.push('سجل التدقيق لا يجتاز التحقق.');
    db.close();
    if (stop.length) { fs.rmSync(work, { recursive: true, force: true }); return Object.assign(report, { ok: false, stop: stop.join(' ') }); }
    fs.renameSync(work, target);
    return Object.assign(report, { ok: true });
  } catch (e) { fs.rmSync(work, { recursive: true, force: true }); throw e; }
}
module.exports = { importBrowserBackup };
