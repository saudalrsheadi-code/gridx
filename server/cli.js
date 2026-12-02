'use strict';
// أدوات التشغيل من سطر الأوامر. كل أمر يعمل على مجلد بيانات محدد ولا يلمس غيره.
//   node server/cli.js import   <ملف-نسخة-المتصفح.json> <مجلد-البيانات> [--accept-warnings]
//   node server/cli.js add-user <مجلد-البيانات> <username> <owner|accountant|partner|technician> [--tech TC-..] [--partner P-..] [--name "..."]   (كلمة المرور من GRIDX_PASSWORD أو تُسأل)
//   node server/cli.js passwd   <مجلد-البيانات> <username>
//   node server/cli.js disable|enable <مجلد-البيانات> <username>
//   node server/cli.js totp     <مجلد-البيانات> <username>
//   node server/cli.js users    <مجلد-البيانات>
//   node server/cli.js revoke-device <مجلد-البيانات> <DEV-..>
//   node server/cli.js verify   <مجلد-البيانات> [ملف-المراسي]          — سجل التدقيق + المرفقات + القيود + فحوص السلامة
//   node server/cli.js anchor   <مجلد-البيانات> <ملف-المراسي>
//   node server/cli.js backup-key <ملف-المفتاح>
//   node server/cli.js backup   <مجلد-البيانات> <مجلد-النسخ> <ملف-المفتاح>
//   node server/cli.js backups  <مجلد-النسخ>
//   node server/cli.js backup-verify <مجلد-النسخ> <اسم-النسخة> <ملف-المفتاح>
//   node server/cli.js restore  <مجلد-النسخ> <اسم-النسخة> <ملف-المفتاح> <مجلد-جديد>
//   node server/cli.js prune    <مجلد-النسخ> <ملف-المفتاح> [--dry-run]
//   node server/cli.js golden   <مجلد-البيانات> [asOf]                  — بصمة مخرجات المحرك
const fs = require('fs'), path = require('path');
const dbm = require('./lib/db'); const auth = require('./lib/auth'); const audit = require('./lib/audit');
const { loadEngine } = require('./lib/engine-host'); const golden = require('./lib/golden');
const SRC = path.join(__dirname, '..', 'src');
const args = process.argv.slice(2); const cmd = args[0];
const flag = (n) => { const i = args.indexOf(n); return i < 0 ? null : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && ['--tech', '--partner', '--name', '--as-of'].includes(args[i - 1])));
const out = (o) => console.log(typeof o === 'string' ? o : JSON.stringify(o, null, 1));
const openData = (dir) => { const f = path.join(dir, 'gridx.db'); if (!fs.existsSync(f)) throw new Error('لا توجد قاعدة في ' + dir); return dbm.open(f); };
function askPass() {
  if (process.env.GRIDX_PASSWORD) return process.env.GRIDX_PASSWORD;
  process.stdout.write('كلمة المرور: ');
  const buf = Buffer.alloc(256); const n = fs.readSync(0, buf, 0, 256, null); return buf.toString('utf8', 0, n).replace(/\r?\n$/, '');
}
const today = () => new Date().toISOString().slice(0, 10);
const fixedEngine = (asOf) => loadEngine({ srcDir: SRC, fixedNow: asOf + 'T12:00:00Z' });

(async () => {
  switch (cmd) {
    case 'import': {
      const [, file, target] = pos; const E = loadEngine({ srcDir: SRC }); const asOf = flag('--as-of') || today();
      const r = require('./lib/importer').importBrowserBackup({ file, target, srcDir: SRC, G: E.G, Gfixed: fixedEngine(asOf).G, golden, engineSha: E.sha, by: 'cli', acceptWarnings: !!flag('--accept-warnings'), asOf });
      out(r); process.exit(r.ok ? 0 : 2); break;
    }
    case 'add-user': {
      const [, dir, username, role] = pos; const db = openData(dir);
      if (role === 'technician' || role === 'partner') {
        const st = require('./lib/store').loadState(db); const id = role === 'technician' ? flag('--tech') : flag('--partner');
        const list = role === 'technician' ? st.technicians : st.partners;
        if (!(list || []).some((x) => x.id === id)) throw new Error('المعرّف ' + id + ' غير موجود في ' + (role === 'technician' ? 'الفنيين' : 'الشركاء') + '. المتاح: ' + (list || []).map((x) => x.id + ' ' + x.name).join('، '));
      }
      const id = auth.createUser(db, { username, role, name: flag('--name') || username, techId: flag('--tech'), partnerId: flag('--partner'), password: askPass() });
      out({ ok: true, id, username, role }); break;
    }
    case 'passwd': { const [, dir, u] = pos; auth.setPassword(openData(dir), u, askPass()); out({ ok: true }); break; }
    case 'disable': case 'enable': { const [, dir, u] = pos; auth.setActive(openData(dir), u, cmd === 'enable'); out({ ok: true }); break; }
    case 'totp': { const [, dir, u] = pos; out(auth.enableTotp(openData(dir), u)); break; }
    case 'users': { const db = openData(pos[1]); out({ users: auth.listUsers(db), devices: auth.listDevices(db) }); break; }
    case 'revoke-device': { const [, dir, d] = pos; auth.revokeDevice(openData(dir), d); out({ ok: true }); break; }
    case 'verify': {
      const [, dir, anchorFile] = pos; const db = openData(dir); const E = loadEngine({ srcDir: SRC });
      const { loadState } = require('./lib/store'); const { FileStore, refsOf } = require('./lib/files');
      const st = loadState(db); const av = audit.verify(db, { anchorFile }); const fc = new FileStore(path.join(dir, 'files'), db).check(st, refsOf);
      const lc = E.G.ledgerCheck(st); const inv = E.G.invariants(st).filter((x) => !x.pass);
      const r = { audit: { ok: av.ok, count: av.count, anchors: av.anchors, problems: av.problems.slice(0, 10) }, files: fc, ledger: { ok: lc.ok }, invariantsFailing: inv.map((x) => x.name), version: dbm.getMeta(db, 'state_version') };
      r.ok = av.ok && fc.allOk && lc.ok && !inv.length; out(r); process.exit(r.ok ? 0 : 2); break;
    }
    case 'anchor': { const [, dir, f] = pos; out(audit.anchor(openData(dir), f, 'cli')); break; }
    case 'backup-key': out({ ok: true, keyFile: require('./lib/backup').createKey(pos[1]), note: 'احفظ نسخة من هذا الملف خارج الجهاز (في مكان آمن). بدونه لا يمكن فتح النسخ الاحتياطية.' }); break;
    case 'backup': {
      const [, dir, bdir, keyFile] = pos; const db = openData(dir); const E = loadEngine({ srcDir: SRC });
      const { FileStore } = require('./lib/files'); const asOf = today();
      const r = require('./lib/backup').create({ db, files: new FileStore(path.join(dir, 'files'), db), G: fixedEngine(asOf).G, golden, engineSha: E.sha }, { dir: bdir, keyFile, dataKind: dbm.getMeta(db, 'data_kind') });
      dbm.tx(db, () => audit.append(db, { action: 'backup.create', actor: 'cli', role: 'system', target: r.name, detail: { stateVersion: r.manifest.stateVersion, files: r.manifest.files, newObjects: r.newObjects, golden: r.manifest.golden && r.manifest.golden.sha, problemFiles: r.manifest.problemFiles.length } }));
      out({ ok: true, name: r.name, stateVersion: r.manifest.stateVersion, files: r.manifest.files, newObjects: r.newObjects, golden: r.manifest.golden, warnings: r.manifest.problemFiles.map((x) => 'مرفق ' + (x.error === 'CORRUPT' ? 'تالف' : 'مفقود') + ' في المخزن: ' + x.sha.slice(0, 12) + (x.savedCopy ? ' (توجد نسخة سليمة سابقة في مجلد النسخ)' : ' (لا توجد نسخة سليمة — أعد رفع الأصل)')) }); break;
    }
    case 'backups': out(require('./lib/backup').list(pos[1])); break;
    case 'backup-verify': { const [, bdir, name, keyFile] = pos; const r = require('./lib/backup').verifyBackup({ dir: bdir, name, keyFile }); out({ ok: !r.problems.length, problems: r.problems, manifest: Object.assign({}, r.manifest, { objects: r.manifest.objects.length }) }); process.exit(r.problems.length ? 2 : 0); break; }
    case 'restore': {
      const [, bdir, name, keyFile, target] = pos; const m = JSON.parse(fs.readFileSync(path.join(bdir, name, 'manifest.json'), 'utf8'));
      const asOf = m.golden ? m.golden.asOf : today();
      const r = require('./lib/backup').restore({ dir: bdir, name, keyFile, target, by: 'cli' }, { G: fixedEngine(asOf).G, golden });
      out(r); process.exit(r.ok ? 0 : 2); break;
    }
    case 'prune': { const [, bdir, keyFile] = pos; out(require('./lib/backup').prune({ dir: bdir, keyFile, dryRun: !!flag('--dry-run') })); break; }
    case 'golden': {
      const [, dir, asOf0] = pos; const asOf = asOf0 || today(); const st = require('./lib/store').loadState(openData(dir));
      const g = golden.fingerprint(fixedEngine(asOf).G, st, asOf); out({ asOf, sha: g.sha, ref: g.ref, sections: g.sections, invariantsFailing: g.invariantsFailing }); break;
    }
    default: console.log(fs.readFileSync(__filename, 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n'));
  }
})().catch((e) => { console.error('خطأ: ' + e.message); process.exit(1); });
