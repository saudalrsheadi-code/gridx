'use strict';
// النسخة الأصلية لم تتأثر: مجلد التطوير dev/ والنسخة المنشورة published/ مطابقان حرفياً للنسخة الاحتياطية المأخوذة قبل البدء،
// ومحرك الحسابات وملفات المنصة في app/src مطابقة لـ dev/src (لم يُعدَّل أي ملف من ملفات المنصة).
const fs = require('fs'), path = require('path'), crypto = require('crypto'); const { execFileSync } = require('child_process');
const T = require('./helpers'); const { ok } = T;
const GX = path.join(T.ROOT, '..'); const DEV = path.join(GX, 'dev'); const APP = T.ROOT;
const BK = path.join(GX, 'backup', 'phase1-start'); const TAR = fs.readdirSync(BK).find((f) => f.endsWith('.tar.gz'));
function tree(dir, skip) {
  const out = {}; (function walk(d, rel) { for (const n of fs.readdirSync(d).sort()) { if (skip.includes(n)) continue; const p = path.join(d, n); const r = rel ? rel + '/' + n : n; const st = fs.lstatSync(p);
    if (st.isSymbolicLink()) out[r] = 'link:' + fs.readlinkSync(p); else if (st.isDirectory()) walk(p, r); else out[r] = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); } })(dir, '');
  return out;
}
const cmp = (a, b) => { const d = []; new Set(Object.keys(a).concat(Object.keys(b))).forEach((k) => { if (a[k] !== b[k]) d.push(k); }); return d; };
const tarSha = execFileSync('sha256sum', [path.join(BK, TAR)]).toString().split(' ')[0];
ok('النسخة الاحتياطية قبل البدء سليمة (بصمتها مطابقة لملفها)', fs.readFileSync(path.join(BK, TAR + '.sha256'), 'utf8').startsWith(tarSha));
const x = T.tmpDir('orig'); execFileSync('tar', ['-xzf', path.join(BK, TAR), '-C', x]);
const root = fs.readdirSync(x).length === 1 && fs.statSync(path.join(x, fs.readdirSync(x)[0])).isDirectory() ? path.join(x, fs.readdirSync(x)[0]) : x;
const a = tree(root, ['node_modules', '.git']); const b = tree(DEV, ['node_modules', '.git']);
const diff = cmp(a, b);
ok('مجلد التطوير dev/ مطابق حرفياً للنسخة الاحتياطية (' + Object.keys(b).length + ' ملفاً)', diff.length === 0, diff.slice(0, 10));
ok('النسخة المنشورة published/index.html لم تتغير', a['published/index.html'] && a['published/index.html'] === b['published/index.html']);
const srcA = tree(path.join(DEV, 'src'), []), srcB = tree(path.join(APP, 'src'), []);
ok('ملفات المنصة في نسخة العمل app/src مطابقة لـ dev/src (لا تعديل على المنصة)', cmp(srcA, srcB).length === 0, cmp(srcA, srcB));
for (const d of [DEV, APP]) {
  let r = ''; try { r = execFileSync('sha256sum', ['-c', 'engine.sha256'], { cwd: d }).toString(); } catch (e) { r = String(e.stdout); }
  ok('بصمة المحرك مطابقة في ' + path.basename(d) + ' (' + fs.readFileSync(path.join(d, 'engine.sha256'), 'utf8').slice(0, 12) + '…)', /: OK/.test(r), r);
}
const ec = execFileSync(process.execPath, [path.join(APP, 'tests', 'engcheck.js'), path.join(APP, 'src')]).toString();
ok('الأرقام المرجعية من فحص المحرك الأصلي (engcheck)', /cash 299223\.54 \| opProfit 122793\.96 \| revenue 203000 \| opex 80206\.04/.test(ec) && /invariants failing 0/.test(ec), ec.split('\n')[0]);
ok('لا ملفات بيانات حقيقية أو نسخ أو مفاتيح داخل نسخة العمل', !execFileSync('git', ['ls-files'], { cwd: APP }).toString().split('\n').some((f) => /(^|\/)data\/|\.gxb$|\.key$|\.sqlite$|\.db$|backups\//.test(f)));
T.done('originals');
