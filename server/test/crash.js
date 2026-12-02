'use strict';
// انقطاع الكهرباء/توقف مفاجئ: الخادم يُقتل بـ SIGKILL في لحظات عشوائية أثناء الكتابة (مرات كثيرة)،
// والعميل يعيد إرسال ما لم يصله تأكيده بالمفتاح نفسه. في النهاية: لا ضياع ولا تكرار ولا فساد.
const path = require('path'), crypto = require('crypto'); const { spawn, execFileSync } = require('child_process');
const T = require('./helpers'); const { ok } = T;
const ROUNDS = Number(process.argv[2]) || 100;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function start(data) {
  return new Promise((res, rej) => {
    const c = spawn(process.execPath, ['--no-warnings', path.join(__dirname, 'crash-child.js'), data], { stdio: ['ignore', 'pipe', 'pipe'] });
    let buf = ''; c.stdout.on('data', (d) => { buf += d; const m = /READY (\d+)/.exec(buf); if (m) res({ c, port: Number(m[1]) }); });
    c.on('exit', (code) => rej(new Error('child exited ' + code + ' ' + buf)));
  });
}
async function login(port) {
  const r = await fetch('http://127.0.0.1:' + port + '/api/login', { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'acc', password: 'Acc-pass-12' }) });
  return r.headers.get('set-cookie').split(';')[0];
}
(async () => {
  const work = T.tmpDir('crash'); const fx = T.demoBackupFile(work); const data = path.join(work, 'data');
  execFileSync(process.execPath, ['--no-warnings', path.join(__dirname, '..', 'cli.js'), 'import', fx.file, data]);
  execFileSync(process.execPath, ['--no-warnings', path.join(__dirname, '..', 'cli.js'), 'add-user', data, 'acc', 'accountant'], { env: Object.assign({}, process.env, { GRIDX_PASSWORD: 'Acc-pass-12' }) });
  const pending = new Map(); const acked = new Map(); let sent = 0, kills = 0, n = 0;
  const payload = (i) => ({ date: '2026-12-01', category: 'مستلزمات التشغيل', projectId: 'PR1', vendor: 'مورد عطل ' + i, desc: 'عطل ' + i, amount: 100 + i, vat: 0 });
  for (let round = 0; round < ROUNDS; round++) {
    const { c, port } = await start(data); const cookie = await login(port);
    for (let j = 0; j < 6; j++) { const i = n++; pending.set('crash-' + i + '-' + crypto.randomBytes(4).toString('hex'), i); }
    const batch = [...pending.entries()].slice(0, 25);
    const reqs = batch.map(([k, i]) => fetch('http://127.0.0.1:' + port + '/api/op', { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ key: k, op: 'saveExpense', payload: payload(i) }) })
      .then((r) => r.json()).then((j) => { if (j.ok) { acked.set(k, j.id); pending.delete(k); } }).catch(() => {}));
    sent += batch.length;
    await sleep(Math.floor(Math.random() * 25)); c.kill('SIGKILL'); kills++;
    await Promise.all(reqs); await new Promise((r) => (c.exitCode !== null || c.signalCode ? r() : c.on('exit', r)));
  }
  // تشغيل أخير: إعادة كل ما لم يُؤكَّد حتى يُؤكَّد
  const { c, port } = await start(data); const cookie = await login(port);
  for (const [k, i] of [...pending.entries()]) {
    const j = await (await fetch('http://127.0.0.1:' + port + '/api/op', { method: 'POST', headers: { 'X-GridX': '1', 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ key: k, op: 'saveExpense', payload: payload(i) }) })).json();
    if (j.ok) { acked.set(k, j.id); pending.delete(k); }
  }
  c.kill('SIGTERM'); await sleep(300);
  const dbm = require('../lib/db'); const db = dbm.open(path.join(data, 'gridx.db'));
  const st = require('../lib/store').loadState(db); const G = require('../lib/engine-host').loadEngine({}).G;
  const made = st.expenses.filter((e) => /^عطل \d+$/.test(e.desc));
  console.log('rounds', ROUNDS, 'kills', kills, 'requests sent', sent, 'distinct requests', n);
  ok('كل طلب أُكِّد في النهاية', pending.size === 0 && acked.size === n, pending.size + ' pending');
  ok('لا ضياع ولا تكرار: ' + n + ' طلباً = ' + made.length + ' مصروفاً بأوصاف فريدة', made.length === n && new Set(made.map((e) => e.desc)).size === n);
  ok('المعرّف المؤكَّد لكل طلب هو نفسه في القاعدة', [...acked.values()].every((id) => made.some((e) => e.id === id)));
  const ver = Number(dbm.getMeta(db, 'state_version')); const okReq = db.prepare('SELECT COUNT(*) n FROM op_requests WHERE ok=1').get().n;
  ok('رقم الإصدار = 1 + عدد العمليات الناجحة المسجلة (لا عملية نصف محفوظة)', ver === 1 + okReq, ver + ' / ' + okReq);
  ok('سجل التدقيق سليم بعد ' + kills + ' توقفاً مفاجئاً', require('../lib/audit').verify(db).ok);
  ok('القاعدة سليمة (integrity_check)', db.prepare('PRAGMA integrity_check').get().integrity_check === 'ok');
  ok('القيود متوازنة وفحوص السلامة ناجحة', G.ledgerCheck(st).ok && G.invariants(st).every((x) => x.pass));
  T.done('crash');
})().catch((e) => { console.error(e); process.exit(1); });
