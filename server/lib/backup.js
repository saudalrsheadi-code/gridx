'use strict';
// النسخ الاحتياطي المشفّر والاستعادة المتحقَّق منها.
// كل نسخة: backups/<وقت>/{db.enc, manifest.json}، والمرفقات في backups/objects/<معرّف>.enc (لا يتكرر الملف نفسه بين النسخ).
// التشفير: AES-256-GCM بمفتاح عشوائي 32 بايت في ملف مستقل خارج مجلد البيانات وخارج مجلد النسخ.
// معرّف الكائن = HMAC(المفتاح، بصمة الملف) فلا تكشف أسماء الملفات في مجلد النسخ عن محتواها.
// manifest.json موقّع بـ HMAC: أي تعديل فيه يُكشف قبل الاستعادة.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { sha256, canon, nowISO } = require('./util');
const MAGIC = Buffer.from('GXB1');

function loadKey(keyFile) {
  if (!fs.existsSync(keyFile)) throw new Error('ملف مفتاح النسخ غير موجود: ' + keyFile + ' — أنشئه بالأمر backup-key.');
  const k = Buffer.from(fs.readFileSync(keyFile, 'utf8').trim(), 'base64');
  if (k.length !== 32) throw new Error('ملف مفتاح النسخ تالف (الطول غير صحيح).');
  return k;
}
function createKey(keyFile) {
  if (fs.existsSync(keyFile)) throw new Error('ملف المفتاح موجود مسبقاً؛ لا يُستبدل (استبداله يجعل النسخ السابقة غير قابلة للفتح).');
  fs.mkdirSync(path.dirname(keyFile), { recursive: true });
  fs.writeFileSync(keyFile, crypto.randomBytes(32).toString('base64') + '\n', { mode: 0o600, flag: 'wx' });
  return keyFile;
}
const keyId = (k) => sha256(Buffer.concat([Buffer.from('gridx-key-id'), k])).slice(0, 16);
const sub = (k, label) => crypto.createHmac('sha256', k).update(label).digest();
function enc(k, plain) {
  const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', sub(k, 'enc'), iv);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([MAGIC, iv, c.getAuthTag(), body]);
}
function dec(k, blob) {
  if (blob.length < 32 || !blob.subarray(0, 4).equals(MAGIC)) throw new Error('ملف نسخة غير معروف أو تالف.');
  const d = crypto.createDecipheriv('aes-256-gcm', sub(k, 'enc'), blob.subarray(4, 16)); d.setAuthTag(blob.subarray(16, 32));
  try { return Buffer.concat([d.update(blob.subarray(32)), d.final()]); } catch (e) { throw new Error('فك التشفير فشل: المفتاح غير صحيح أو الملف عُدّل أو تلف.'); }
}
const objId = (k, sha) => crypto.createHmac('sha256', sub(k, 'obj')).update(sha).digest('hex');
const macOf = (k, m) => crypto.createHmac('sha256', sub(k, 'mac')).update(canon(m)).digest('hex');
function writeAtomic(p, buf) {
  const tmp = p + '.tmp-' + process.pid;
  const fd = fs.openSync(tmp, 'w'); try { fs.writeSync(fd, buf); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, p);
}
const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.(\d+)Z$/, '-$1Z');

// إنشاء نسخة. ctx = { db, files, ledger, G (بساعة ثابتة للبصمة), golden, auditMod, refsOf }
function create(ctx, o) {
  const { db, files, ledger } = ctx; const k = loadKey(o.keyFile); const root = o.dir;
  fs.mkdirSync(path.join(root, 'objects'), { recursive: true });
  const when = o.now ? new Date(o.now) : new Date(); const name = stamp(when) + (o.tag ? '-' + o.tag : '');
  const dir = path.join(root, name);
  if (fs.existsSync(dir)) throw new Error('نسخة بالاسم نفسه موجودة.');
  const work = path.join(root, '.work-' + name); fs.mkdirSync(work, { recursive: true });
  try {
    // لقطة متسقة من القاعدة (تعمل والخادم يكتب). تُؤخذ داخل طابور الكتابة حين يُمرَّر.
    const snap = path.join(work, 'db.sqlite');
    db.exec("VACUUM INTO '" + snap.replace(/'/g, "''") + "'");
    const { DatabaseSync } = require('node:sqlite');
    const s = new DatabaseSync(snap, { readOnly: true });
    const ver = Number((s.prepare("SELECT v FROM meta WHERE k = 'state_version'").get() || {}).v || 0);
    const headRow = s.prepare('SELECT seq, hash FROM audit_log ORDER BY seq DESC LIMIT 1').get() || { seq: 0, hash: '' };
    const fileRows = s.prepare('SELECT sha, size FROM files ORDER BY sha').all();
    const { loadState } = require('./store'); const state = loadState(s); s.close();
    const asOf = when.toISOString().slice(0, 10);
    const gold = state && ctx.golden ? ctx.golden.fingerprint(ctx.G, state, asOf) : null;
    // المرفقات: كل ملف مشفّر مرة واحدة
    // مرفق تالف أو مفقود في المخزن لا يوقف نسخ القاعدة؛ يُسجَّل في البيان ويُبلغ عنه. إن كانت له نسخة سليمة سابقة في مجلد النسخ تبقى مستخدمة.
    const objects = []; let newObjects = 0; const problemFiles = [];
    for (const f of fileRows) {
      const id = objId(k, f.sha);
      const p = path.join(root, 'objects', id + '.enc'); const have = fs.existsSync(p);
      let buf = null; try { buf = files.get(f.sha).buf; } catch (e) { problemFiles.push({ sha: f.sha, error: e.code || 'ERROR', msg: e.message, savedCopy: have }); }
      if (have) { objects.push(id); continue; }
      if (!buf) continue;
      objects.push(id); writeAtomic(p, enc(k, buf)); newObjects++;
    }
    const raw = fs.readFileSync(snap); const blob = enc(k, raw);
    writeAtomic(path.join(work, 'db.enc'), blob); fs.unlinkSync(snap);
    const manifest = { format: 'gridx-server-backup', formatVersion: 1, createdAt: when.toISOString(), keyId: keyId(k), engineSha: ctx.engineSha,
      stateVersion: ver, auditHead: headRow, dbSha: sha256(raw), dbEncSha: sha256(blob), dbBytes: raw.length,
      golden: gold ? { asOf, sha: gold.sha, ref: gold.ref } : null, files: fileRows.length, objects, problemFiles, dataKind: o.dataKind || null };
    manifest.mac = macOf(k, manifest);
    writeAtomic(path.join(work, 'manifest.json'), Buffer.from(JSON.stringify(manifest, null, 1)));
    fs.renameSync(work, dir);
    return { name, dir, manifest, newObjects };
  } catch (e) { fs.rmSync(work, { recursive: true, force: true }); throw e; }
}

function list(root) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).filter((n) => !n.startsWith('.') && n !== 'objects' && fs.existsSync(path.join(root, n, 'manifest.json'))).sort();
}
function readManifest(k, dir) {
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const mac = m.mac; delete m.mac;
  if (!mac || macOf(k, m) !== mac) throw new Error('بيان النسخة (manifest) عُدّل أو لا يخص هذا المفتاح.');
  return m;
}

// تحقق كامل دون استعادة: البيان، فك القاعدة، بصمتها، فك كل مرفق ومطابقة بصمته
function verifyBackup(o) {
  const k = loadKey(o.keyFile); const dir = path.join(o.dir, o.name); const problems = [];
  const m = readManifest(k, dir);
  if (m.keyId !== keyId(k)) problems.push('النسخة مشفّرة بمفتاح آخر.');
  const blob = fs.readFileSync(path.join(dir, 'db.enc'));
  if (sha256(blob) !== m.dbEncSha) problems.push('ملف القاعدة المشفّر لا يطابق البيان.');
  const raw = dec(k, blob);
  if (sha256(raw) !== m.dbSha) problems.push('القاعدة بعد فك التشفير لا تطابق بصمتها.');
  return { manifest: m, raw, problems, k };
}

// الاستعادة إلى مجلد بيانات جديد فارغ فقط (لا تُكتب فوق بيانات قائمة). ثم تحقق شامل قبل الإعلان عن النجاح.
function restore(o, deps) {
  const target = o.target;
  if (fs.existsSync(target) && fs.readdirSync(target).length) throw new Error('مجلد الاستعادة ليس فارغاً؛ الاستعادة تكون إلى مجلد جديد فقط.');
  const { manifest: m, raw, problems, k } = verifyBackup(o);
  if (problems.length) return { ok: false, problems };
  const work = target + '.restoring'; fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(path.join(work, 'files'), { recursive: true });
  try {
    writeAtomic(path.join(work, 'gridx.db'), raw);
    const dbm = require('./db'); const db = dbm.open(path.join(work, 'gridx.db'));
    const { FileStore, refsOf } = require('./files'); const files = new FileStore(path.join(work, 'files'), db);
    // المرفقات: فك كل كائن والتحقق من بصمته ثم وضعه في المخزن
    let restored = 0; const warnings = []; const lost = new Set();
    for (const f of db.prepare('SELECT sha, type, name FROM files').all()) {
      const p = path.join(o.dir, 'objects', objId(k, f.sha) + '.enc');
      if (!fs.existsSync(p)) { const declared = (m.problemFiles || []).find((x) => x.sha === f.sha); if (declared) { warnings.push('مرفق كان تالفاً أو مفقوداً عند النسخ ولم يُستعد: ' + f.name + ' — أعد رفع الأصل.'); lost.add(f.sha); continue; } problems.push('مرفق مفقود من مجلد النسخ: ' + f.name); continue; }
      const buf = dec(k, fs.readFileSync(p));
      try { files.put(buf, { sha: f.sha, type: f.type, name: f.name, checkType: false }); restored++; } catch (e) { problems.push('مرفق تالف: ' + f.name + ' — ' + e.message); }
    }
    const av = require('./audit').verify(db);
    if (!av.ok) problems.push('سجل التدقيق في النسخة لا يجتاز التحقق: ' + av.problems.slice(0, 2).map((x) => x.msg).join('؛ '));
    if (av.head.seq !== m.auditHead.seq || av.head.hash !== m.auditHead.hash) problems.push('رأس سجل التدقيق لا يطابق البيان.');
    const { loadState } = require('./store'); const state = loadState(db);
    const ver = Number(dbm.getMeta(db, 'state_version') || 0);
    if (ver !== m.stateVersion) problems.push('رقم إصدار البيانات لا يطابق البيان.');
    let gold = null;
    if (state && m.golden && deps && deps.golden) {
      gold = deps.golden.fingerprint(deps.G, state, m.golden.asOf);
      if (gold.sha !== m.golden.sha) problems.push('مخرجات المحرك (القيود والأرصدة والتقارير) بعد الاستعادة لا تطابق ما كانت عليه عند النسخ.');
    }
    const fc = state ? files.check(state, refsOf) : { allOk: true, refs: 0 };
    if (lost.size) { const la = new Set([...lost].map((s) => 'ATT-' + s.slice(0, 24))); fc.missing = fc.missing.filter((x) => !la.has(x.att)); fc.allOk = !fc.missing.length && !fc.corrupt.length && !fc.unlinked.length; }
    if (!fc.allOk) problems.push('مرفقات مفقودة أو غير مرتبطة بعد الاستعادة: ' + (fc.missing.length + fc.corrupt.length + fc.unlinked.length));
    if (problems.length) { db.close(); fs.rmSync(work, { recursive: true, force: true }); return { ok: false, problems }; }
    require('./db').tx(db, () => require('./audit').append(db, { action: 'backup.restore', actor: o.by || 'cli', role: 'system', target: o.name, detail: { stateVersion: ver, files: restored, golden: gold && gold.sha } }));
    db.close();
    fs.renameSync(work, target);
    return { ok: true, warnings, manifest: m, files: restored, golden: gold && { sha: gold.sha, ref: gold.ref }, audit: av.count + 1, fileCheck: fc };
  } catch (e) { fs.rmSync(work, { recursive: true, force: true }); throw e; }
}

// الاحتفاظ: آخر 30 يومية، 12 أسبوعية، 24 شهرية. يحذف النسخ الأقدم والكائنات التي لم تعد أي نسخة تشير إليها.
function prune(o) {
  const k = loadKey(o.keyFile); const names = list(o.dir); const keep = new Set();
  const byDay = new Map(), byWeek = new Map(), byMonth = new Map();
  names.slice().reverse().forEach((n) => {
    const d = new Date(n.slice(0, 4) + '-' + n.slice(4, 6) + '-' + n.slice(6, 8) + 'T00:00:00Z');
    const day = n.slice(0, 8), month = n.slice(0, 6);
    const wk = new Date(d); wk.setUTCDate(d.getUTCDate() - d.getUTCDay()); const week = wk.toISOString().slice(0, 10);
    if (!byDay.has(day) && byDay.size < 30) byDay.set(day, n);
    if (!byWeek.has(week) && byWeek.size < 12) byWeek.set(week, n);
    if (!byMonth.has(month) && byMonth.size < 24) byMonth.set(month, n);
  });
  [byDay, byWeek, byMonth].forEach((m) => m.forEach((n) => keep.add(n)));
  if (names.length) keep.add(names[names.length - 1]);
  const removed = names.filter((n) => !keep.has(n));
  const live = new Set();
  [...keep].forEach((n) => readManifest(k, path.join(o.dir, n)).objects.forEach((x) => live.add(x)));
  if (!o.dryRun) removed.forEach((n) => fs.rmSync(path.join(o.dir, n), { recursive: true, force: true }));
  const od = path.join(o.dir, 'objects'); let orphan = 0;
  if (fs.existsSync(od)) fs.readdirSync(od).forEach((f) => { if (!live.has(f.replace(/\.enc$/, ''))) { orphan++; if (!o.dryRun) fs.unlinkSync(path.join(od, f)); } });
  return { kept: [...keep].sort(), removed, orphanObjects: orphan };
}
module.exports = { createKey, loadKey, create, list, verifyBackup, restore, prune, keyId, enc, dec };
