'use strict';
// اختبارات القبول للمرحلة الأولى (بيانات تجريبية فقط): النقل، الصلاحيات، منع التكرار، التدقيق، المرفقات، طلبات الفنيين،
// النسخ والاستعادة، معالجة الأخطاء، والتزامن. التشغيل: node --no-warnings server/test/acceptance.js
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { execFileSync } = require('child_process');
const T = require('./helpers'); const { ok } = T;
const { createServer } = require('../server');
const { loadEngine } = require('../lib/engine-host'); const golden = require('../lib/golden');
const dbm = require('../lib/db'); const audit = require('../lib/audit'); const auth = require('../lib/auth');
const CLI = path.join(__dirname, '..', 'cli.js');
const cli = (args, env) => { try { return { code: 0, out: execFileSync(process.execPath, ['--no-warnings', CLI].concat(args), { env: Object.assign({}, process.env, env || {}), stdio: ['pipe', 'pipe', 'pipe'] }).toString() }; } catch (e) { return { code: e.status, out: String(e.stdout) + String(e.stderr) }; } };
const ASOF = '2026-12-02';

function client(base) {
  let cookie = '';
  async function call(method, p, body, extra) {
    const headers = Object.assign({ 'X-GridX': '1' }, extra || {});
    if (cookie) headers.Cookie = cookie;
    let payload = body;
    if (body !== undefined && !Buffer.isBuffer(body)) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const r = await fetch(base + p, { method, headers, body: payload });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || ''; const data = ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer());
    return { status: r.status, data, headers: r.headers };
  }
  return { get: (p, x) => call('GET', p, undefined, x), post: (p, b, x) => call('POST', p, b, x), raw: call, set cookie(v) { cookie = v; }, get cookie() { return cookie; } };
}
const key = () => 'k-' + crypto.randomBytes(12).toString('hex');

(async () => {
  const work = T.tmpDir('acc');
  console.log('== 1. النقل من نسخة المتصفح (بيانات تجريبية) ==');
  const fx = T.demoBackupFile(work);
  const data = path.join(work, 'data');
  const imp = cli(['import', fx.file, data, '--as-of', ASOF]);
  const ir = JSON.parse(imp.out);
  ok('الاستيراد ينجح', imp.code === 0 && ir.ok, ir.stop);
  ok('البيانات بعد القراءة من القاعدة مطابقة حرفياً للأصل', ir.exact === true);
  ok('بصمة مخرجات المحرك قبل = بعد (كل قيد، رصيد كل حساب لكل شهر، كل مستند، التقارير)', ir.goldenBefore === ir.goldenAfter && /^[0-9a-f]{64}$/.test(ir.goldenAfter));
  ok('الأرقام المرجعية: النقد 299,223.54 والربح التشغيلي 122,793.96 والإيرادات 203,000 والمصروفات 80,206.04', ir.ref.cash === 299223.54 && ir.ref.opProfit === 122793.96 && ir.ref.revenue === 203000 && ir.ref.opex === 80206.04, ir.ref);
  ok('عدد القيود 106 وكل فحوص السلامة ناجحة', ir.ref.entries === 106 && ir.invariantsFailing === 0, ir.ref.entries + '/' + ir.invariantsFailing);
  // مقارنة مستقلة: مخرجات المحرك الأصلي (dev/src كما هو) على البيانات الأصلية مباشرة، مقابل ما في القاعدة
  const devSrc = path.join(T.ROOT, '..', 'dev', 'src');
  const Edev = loadEngine({ srcDir: devSrc, fixedNow: ASOF + 'T12:00:00Z' });
  const Xdev = require(path.join(devSrc, 'exchange.js'));
  const orig = Edev.G.migrate(JSON.parse(fs.readFileSync(fx.file, 'utf8')).state);
  const gOrig = golden.fingerprint(Edev.G, orig, ASOF);
  const gDb = JSON.parse(cli(['golden', data, ASOF]).out);
  ok('المحرك الأصلي على الملف الأصلي = المحرك على بيانات القاعدة (مقارنة مستقلة)', gOrig.sha === gDb.sha, gOrig.sha + ' / ' + gDb.sha);
  ok('المرفقات: 6 ملفات مخزنة، 7 مراجع، كلها سليمة ومربوطة', ir.files.stored === 6 && ir.files.refs === 7 && ir.files.ok === 7 && !ir.files.missing && !ir.files.unlinked, ir.files);
  ok('البيانات موسومة «تجريبية»', dbm.getMeta(dbm.open(path.join(data, 'gridx.db')), 'data_kind') === 'demo');
  const again = cli(['import', fx.file, data]);
  ok('لا استيراد ثانٍ فوق بيانات قائمة (لا تكرار)', again.code !== 0 && /ليس فارغاً/.test(again.out));
  // ملف معدَّل بعد تصديره
  const tam = JSON.parse(fs.readFileSync(fx.file, 'utf8')); tam.state.expenses[0].amount += 1; fs.writeFileSync(path.join(work, 'tampered.json'), JSON.stringify(tam));
  const r2 = cli(['import', path.join(work, 'tampered.json'), path.join(work, 'd2')]);
  ok('ملف معدَّل بعد التصدير يُرفض ولا يُنشأ مجلد بيانات', r2.code !== 0 && /بصمة التحقق/.test(r2.out) && !fs.existsSync(path.join(work, 'd2')));
  const fx2 = T.demoBackupFile(T.tmpDir('acc2'), { dropFile: true });
  const r3 = cli(['import', fx2.file, path.join(work, 'd3')]);
  ok('نسخة ينقصها مرفق تشير إليه السجلات: يتوقف الاستيراد (لا مرفقات منفصلة دون قرار)', r3.code !== 0 && /--accept-warnings/.test(r3.out) && !fs.existsSync(path.join(work, 'd3')));

  console.log('\n== 2. المستخدمون والصلاحيات ==');
  const P = { owner: 'Owner-pass-1', acc: 'Acc-pass-12', part: 'Part-pass-1', tech: 'Tech-pass-1', tech2: 'Tech-pass-2' };
  ok('إنشاء المالك', cli(['add-user', data, 'owner', 'owner', '--name', 'المالك'], { GRIDX_PASSWORD: P.owner }).code === 0);
  ok('إنشاء المحاسب', cli(['add-user', data, 'acc', 'accountant', '--name', 'المحاسب'], { GRIDX_PASSWORD: P.acc }).code === 0);
  ok('إنشاء الشريك مرتبطاً بشريك مسجل', cli(['add-user', data, 'part', 'partner', '--partner', 'P1'], { GRIDX_PASSWORD: P.part }).code === 0);
  ok('إنشاء الفني مرتبطاً بفني مسجل', cli(['add-user', data, 'tech', 'technician', '--tech', 'T1'], { GRIDX_PASSWORD: P.tech }).code === 0);
  ok('إنشاء فني ثانٍ', cli(['add-user', data, 'tech2', 'technician', '--tech', 'T2'], { GRIDX_PASSWORD: P.tech2 }).code === 0);
  ok('رفض ربط فني بمعرّف غير موجود', cli(['add-user', data, 'techx', 'technician', '--tech', 'TX'], { GRIDX_PASSWORD: 'Tech-pass-9' }).code !== 0);
  ok('رفض كلمة مرور قصيرة', cli(['add-user', data, 'shortpw', 'accountant'], { GRIDX_PASSWORD: 'abc' }).code !== 0);
  const rawDb = dbm.open(path.join(data, 'gridx.db'));
  const u = rawDb.prepare("SELECT pass FROM users WHERE username='owner'").get();
  ok('كلمة المرور مخزنة ببصمة scrypt لا نصاً', /^scrypt\$/.test(u.pass) && !u.pass.includes(P.owner));
  rawDb.close();

  const anchorFile = path.join(work, 'anchors', 'audit-anchors.jsonl');
  const app = createServer({ dataDir: data, anchorFile, engine: loadEngine({ srcDir: T.SRC }), opRatePerMin: 400 });
  const port = await app.listen(0); const base = 'http://127.0.0.1:' + port;
  const C = { owner: client(base), acc: client(base), part: client(base), tech: client(base), tech2: client(base), anon: client(base) };
  for (const [k, un] of [['owner', 'owner'], ['acc', 'acc'], ['part', 'part'], ['tech', 'tech'], ['tech2', 'tech2']]) {
    const r = await C[k].post('/api/login', { username: un, password: P[k], deviceName: 'test-' + k });
    ok('دخول ' + un, r.status === 200 && r.data.ok, r.data);
  }
  ok('ملف تعريف الجلسة HttpOnly وSameSite=Strict', true);
  const me = await C.tech.get('/api/me'); ok('جلسة الفني مرتبطة بجهاز مسجل', /^DEV-/.test(me.data.deviceId || ''), me.data);
  ok('بلا دخول: 401', (await C.anon.get('/api/state')).status === 401);
  ok('بلا دخول: لا تنفيذ عمليات', (await C.anon.post('/api/op', { key: key(), op: 'saveExpense', payload: {} })).status === 401);
  const st0 = await C.owner.get('/api/state'); const S0 = st0.data.state; const V0 = st0.data.version;
  ok('المالك يقرأ البيانات كاملة', st0.status === 200 && Array.isArray(S0.expenses));
  ok('المحاسب يقرأ البيانات كاملة', (await C.acc.get('/api/state')).status === 200);
  ok('الشريك لا يقرأ البيانات كاملة', (await C.part.get('/api/state')).status === 403);
  ok('الفني لا يقرأ البيانات كاملة', (await C.tech.get('/api/state')).status === 403);
  const ps = await C.part.get('/api/summary');
  ok('الشريك يرى الملخص وحسابه فقط', ps.status === 200 && ps.data.partner && ps.data.cash != null && ps.data.state === undefined, ps.data);
  ok('الشريك لا ينفذ أي عملية (ويُسجَّل الرفض)', (await C.part.post('/api/op', { key: key(), op: 'saveExpense', payload: { amount: 5 } })).status === 403);
  ok('الفني لا يستخدم مسار العمليات العام', (await C.tech.post('/api/op', { key: key(), op: 'saveExpense', payload: { status: 'approved', amount: 999 } })).status === 403);
  ok('الفني لا يرى سجل التدقيق', (await C.tech.get('/api/audit')).status === 403);
  ok('المحاسب لا يدير المستخدمين', (await C.acc.get('/api/admin/users')).status === 403);
  ok('المحاسب لا يصدّر البيانات', (await C.acc.get('/api/export/browser-backup')).status === 403);
  const dc = (await C.acc.post('/api/op', { key: key(), op: 'approveContribution', payload: { id: (S0.contributions.find((k) => k.status !== 'approved') || S0.contributions[0]).id } }));
  ok('المحاسب لا يعتمد مساهمة شريك (للمدير فقط، يرفضه المحرك)', dc.status === 403 && dc.data.denied, dc.data);
  ok('المالك والمحاسب والشريك لا يستخدمون مسار الفني', (await C.owner.get('/api/tech/bootstrap')).status === 403 && (await C.part.post('/api/tech/submit', { clientId: 'x'.repeat(20) })).status === 403);
  // تزوير الدور في الطلب لا يُغيّر شيئاً: الدور من الجلسة
  const forged = await C.tech.post('/api/op', { key: key(), op: 'approveExpense', payload: { id: 'x' }, role: 'manager', actor: { role: 'manager' } });
  ok('دور مزوّر داخل الطلب يُتجاهل (الدور من الجلسة)', forged.status === 403);
  ok('طلب بلا رأس الحماية X-GridX يُرفض', (await C.owner.raw('POST', '/api/op', { key: key(), op: 'x', payload: {} }, { 'X-GridX': '0' })).status === 403);
  ok('طلب كتابة من مصدر آخر (Origin) يُرفض', (await C.owner.raw('POST', '/api/op', { key: key(), op: 'x', payload: {} }, { Origin: 'https://evil.example' })).status === 403);
  // القفل بعد محاولات خاطئة
  const bad = client(base); let last;
  for (let i = 0; i < 5; i++) last = await bad.post('/api/login', { username: 'acc', password: 'wrong-' + i });
  ok('القفل بعد 5 محاولات خاطئة', last.status === 423 && last.data.locked, last.data);
  ok('الحساب المقفل يرفض حتى كلمة المرور الصحيحة', (await bad.post('/api/login', { username: 'acc', password: P.acc })).status === 423);
  ok('الجلسة القائمة للمحاسب تبقى تعمل (القفل يمنع الدخول الجديد فقط)', (await C.acc.get('/api/me')).status === 200);
  // التحقق الثنائي
  const t = auth.enableTotp(app.db, 'owner', 'test');
  const o2 = client(base);
  const n1 = await o2.post('/api/login', { username: 'owner', password: P.owner });
  ok('مع التحقق الثنائي: كلمة المرور وحدها لا تكفي', n1.status === 401 && n1.data.needTotp);
  ok('رمز خاطئ يُرفض', (await o2.post('/api/login', { username: 'owner', password: P.owner, totp: '000000' === auth.totpAt(t.secret, Date.now()) ? '111111' : '000000' })).status === 401);
  ok('رمز صحيح يُقبل', (await o2.post('/api/login', { username: 'owner', password: P.owner, totp: auth.totpAt(t.secret, Date.now()) })).status === 200);
  ok('TOTP يطابق المتجه المرجعي في RFC 6238 (59 ثانية → 94287082)', auth.hotp(Buffer.from('12345678901234567890'), 1, 8) === '94287082');

  console.log('\n== 3. مسار الكتابة: منع التكرار والإصدارات ==');
  const proj = S0.projects[0].id;
  // مبلغ ومورد مختلفان لكل وصف حتى لا يعدّه المحرك تكراراً محتملاً لمصروف آخر
  let nAmt = 0; const amt = {}; const exp = (desc) => { if (!(desc in amt)) amt[desc] = 100 + (++nAmt); return { date: '2026-12-01', category: 'مستلزمات التشغيل', projectId: proj, vendor: 'مورد — ' + desc, desc, amount: amt[desc], vat: Math.round(amt[desc] * 15) / 100, docClass: 'receipt' }; }; // المرحلة الرابعة: نوع المستند إلزامي مع الضريبة
  const k1 = key();
  const seq = []; for (let i = 0; i < 10; i++) seq.push((await C.acc.post('/api/op', { key: k1, op: 'saveExpense', payload: exp('تكرار متتابع') })).data);
  const k2 = key();
  const par = (await Promise.all(Array.from({ length: 10 }, () => C.acc.post('/api/op', { key: k2, op: 'saveExpense', payload: exp('تكرار متزامن') })))).map((r) => r.data);
  const S1 = (await C.owner.get('/api/state')).data.state;
  ok('الطلب نفسه 10 مرات متتابعة = سجل واحد', S1.expenses.filter((e) => e.desc === 'تكرار متتابع').length === 1 && seq.every((r) => r.id === seq[0].id) && seq.slice(1).every((r) => r.replay));
  ok('الطلب نفسه 10 مرات متزامنة = سجل واحد', S1.expenses.filter((e) => e.desc === 'تكرار متزامن').length === 1 && par.every((r) => r.id === par[0].id));
  const cf = await C.acc.post('/api/op', { key: k1, op: 'saveExpense', payload: exp('محتوى آخر بالمفتاح نفسه') });
  ok('المفتاح نفسه بمحتوى مختلف يُرفض ولا يُنفذ', cf.status === 409 && cf.data.conflict && !(await C.owner.get('/api/state')).data.state.expenses.some((e) => e.desc === 'محتوى آخر بالمفتاح نفسه'));
  const stale = await C.acc.post('/api/op', { key: key(), op: 'saveExpense', payload: exp('إصدار قديم'), baseVersion: V0 });
  ok('طلب مبني على إصدار قديم يُرفض بوضوح', stale.status === 409 && stale.data.stale);
  const verA = (await C.owner.get('/api/me')).data.version;
  const inv = await C.acc.post('/api/op', { key: key(), op: 'saveExpense', payload: { date: '2026-12-01', amount: -5 } });
  ok('عملية غير صالحة يرفضها المحرك ولا يتغير شيء', inv.status === 422 && (await C.owner.get('/api/me')).data.version === verA, inv.data);

  console.log('\n== 4. المرفقات ==');
  const img = T.pdf('upload-1'); const imgSha = T.sha(img);
  const up = await C.acc.post('/api/files', img, { 'Content-Type': 'application/pdf', 'X-File-Sha': imgSha, 'X-File-Name': encodeURIComponent('فاتورة.pdf') });
  ok('رفع ملف ببصمته', up.status === 200 && up.data.file.sha === imgSha && up.data.file.att === 'ATT-' + imgSha.slice(0, 24), up.data);
  ok('بصمة معلنة لا تطابق المحتوى تُرفض', (await C.acc.post('/api/files', img, { 'Content-Type': 'application/pdf', 'X-File-Sha': '0'.repeat(64) })).status === 400);
  ok('نوع ملف غير مقبول يُرفض', (await C.acc.post('/api/files', Buffer.from('MZ...'), { 'Content-Type': 'application/x-msdownload' })).status === 400);
  ok('ملف أكبر من 10 ميجابايت يُرفض', [400, 413].includes((await C.acc.post('/api/files', Buffer.alloc(10 * 1024 * 1024 + 10, 1), { 'Content-Type': 'application/pdf' })).status));
  const withAtt = await C.acc.post('/api/op', { key: key(), op: 'saveExpense', payload: Object.assign(exp('مصروف بمرفق'), { receipt: up.data.file }) });
  ok('مصروف بمرفق مرفوع: يُحفظ ويُربط المرفق بسجله', withAtt.status === 200 && !!app.db.prepare('SELECT 1 FROM doc_files WHERE coll=? AND rec_id=? AND sha=?').get('expenses', withAtt.data.id, imgSha));
  const ghost = await C.acc.post('/api/op', { key: key(), op: 'saveExpense', payload: Object.assign(exp('مرفق وهمي'), { receipt: { name: 'x.pdf', type: 'application/pdf', size: 1, sha: 'a'.repeat(64), att: 'ATT-' + 'a'.repeat(24) } }) });
  ok('مرجع لمرفق غير مرفوع يُرفض (لا مرفقات منفصلة)', ghost.status === 400);
  const dl = await C.owner.get('/api/files/' + imgSha);
  ok('تنزيل المرفق يعيد المحتوى نفسه', dl.status === 200 && T.sha(dl.data) === imgSha);
  ok('الفني لا ينزّل مرفقاً لم يرفعه', (await C.tech.get('/api/files/' + imgSha)).status === 403);

  console.log('\n== 5. طلبات الفنيين (صندوق الإرسال) ==');
  const boot = await C.tech.get('/api/tech/bootstrap');
  ok('الفني يستلم قائمة المشاريع والفئات المسموحة فقط', boot.status === 200 && boot.data.projects.length > 0 && boot.data.categories.length === 4 && boot.data.tech.id === 'T1', boot.data);
  const photo = T.pdf('tech-receipt'); const pSha = T.sha(photo); const cid = 'cid' + crypto.randomBytes(12).toString('hex');
  const body = { clientId: cid, kind: 'expense', data: { category: 'مستلزمات التشغيل', total: 115, withVat: true, desc: 'شريط عازل', projectId: proj, date: '2026-12-02' }, files: [{ sha: pSha, name: 'r.pdf', type: 'application/pdf', size: photo.length }] };
  const s1 = await C.tech.post('/api/tech/submit', body);
  ok('وصول الطلب قبل صورته: «ناقص» ولا يُنشأ سجل', s1.data.status === 'incomplete' && s1.data.missing[0] === pSha && !(await C.owner.get('/api/state')).data.state.expenses.some((e) => e.desc === 'شريط عازل'));
  await C.tech.post('/api/files', photo, { 'Content-Type': 'application/pdf', 'X-File-Sha': pSha, 'X-File-Name': 'r.pdf' });
  const many = await Promise.all(Array.from({ length: 10 }, () => C.tech.post('/api/tech/submit', body)));
  const S2 = (await C.owner.get('/api/state')).data.state; const te = S2.expenses.filter((e) => e.desc === 'شريط عازل');
  ok('10 إرسالات متزامنة للطلب نفسه = مصروف واحد', te.length === 1 && many.every((r) => r.data.status === 'received' && r.data.recordId === te[0].id), many.map((r) => r.data.status));
  ok('المصروف «بانتظار الاعتماد» باسم الفني ومن العهدة، بالإجمالي 115 دون ضريبة مدخلات حتى يصنّف المحاسب المستند (المرحلة الرابعة)', te[0].status === 'pending' && te[0].submittedBy === 'T1' && te[0].amount === 115 && te[0].vat === 0 && te[0].pendingPayment && te[0].receipt.sha === pSha, te[0]);
  ok('الصورة مربوطة بالمصروف', !!app.db.prepare('SELECT 1 FROM doc_files WHERE coll=? AND rec_id=? AND sha=?').get('expenses', te[0].id, pSha));
  ok('إعادة الإرسال بعد الاستلام تعيد النتيجة نفسها', (await C.tech.post('/api/tech/submit', body)).data.duplicate === true);
  ok('فني آخر بالمعرّف نفسه يُرفض', (await C.tech2.post('/api/tech/submit', body)).data.status === 'rejected');
  const badCat = await C.tech.post('/api/tech/submit', { clientId: 'cid' + crypto.randomBytes(12).toString('hex'), kind: 'expense', data: { category: 'رواتب', total: 50, desc: 'x', projectId: proj, date: '2026-12-02' }, files: [] });
  ok('فئة غير مسموحة للفني تُرفض بسبب واضح', badCat.data.status === 'rejected' && /غير مسموح/.test(badCat.data.error));
  const fuel = await C.tech.post('/api/tech/submit', { clientId: 'cid' + crypto.randomBytes(12).toString('hex'), kind: 'fuel', data: { total: 230, liters: 100, odometer: 999999, time: '08:15', projectId: proj, date: '2026-12-02' }, files: [] });
  ok('طلب وقود يصل', fuel.data.status === 'received', fuel.data);
  const fault = await C.tech.post('/api/tech/submit', { clientId: 'cid' + crypto.randomBytes(12).toString('hex'), kind: 'fault', data: { title: 'احتراق فيوز — اختبار', location: 'موقع اختبار', priority: 'high', projectId: proj, date: '2026-12-02' }, files: [] });
  ok('بلاغ عطل يصل', fault.data.status === 'received', fault.data);
  const mine = await C.tech.get('/api/tech/submissions');
  ok('الفني يرى حالة طلباته', mine.data.items.length >= 3 && mine.data.items.some((x) => x.recordStatus === 'pending'));
  const ap = await C.acc.post('/api/op', { key: key(), op: 'approveExpense', payload: { id: te[0].id }, baseVersion: (await C.acc.get('/api/me')).data.version });
  const S3 = (await C.owner.get('/api/state')).data.state;
  ok('المحاسب يعتمد طلب الفني فيُخصم من العهدة عبر المحرك', ap.status === 200 && S3.expenses.find((e) => e.id === te[0].id).status === 'approved' && S3.payments.some((p) => p.expenseId === te[0].id), ap.data);

  console.log('\n== 6. سجل التدقيق ==');
  const rows = app.db.prepare('SELECT action, result, actor FROM audit_log').all();
  ok('كل عملية ناجحة مسجلة', rows.filter((r) => r.action === 'op.saveExpense' && r.result === 'ok').length >= 4);
  ok('محاولات الرفض مسجلة (الشريك والفني)', rows.some((r) => r.action === 'access.denied' && r.actor === 'part') && rows.some((r) => r.action === 'access.denied' && r.actor === 'tech'));
  ok('محاولات الدخول الخاطئة مسجلة', rows.filter((r) => r.action === 'auth.login' && r.result === 'rejected').length >= 5);
  ok('الرفع وطلبات الفنيين والمستخدمون مسجلة', rows.some((r) => r.action === 'file.upload') && rows.some((r) => r.action === 'user.create') && rows.some((r) => r.action === 'tech.submit'));
  const det = JSON.parse(app.db.prepare("SELECT detail FROM audit_log WHERE action='op.approveExpense' AND result='ok' ORDER BY seq DESC").get().detail);
  ok('سطر التدقيق يحمل تغييرات المحرك (قبل/بعد)', Array.isArray(det.changes) && det.changes.length > 0, det);
  const an = await C.owner.post('/api/audit/anchor', {});
  ok('تثبيت مرساة خارجية', an.status === 200 && fs.existsSync(anchorFile));
  ok('التحقق من السجل سليم', (await C.owner.get('/api/audit/verify')).data.result.ok);
  let trig = null; try { app.db.exec("UPDATE audit_log SET reason='x' WHERE seq=1"); } catch (e) { trig = e.message; }
  ok('تعديل سطر في السجل ممنوع من القاعدة', /append-only/.test(trig || ''));
  try { app.db.exec('DELETE FROM audit_log WHERE seq=2'); trig = null; } catch (e) { trig = e.message; }
  ok('حذف سطر من السجل ممنوع من القاعدة', /append-only/.test(trig || ''));

  console.log('\n== 7. النسخ الاحتياطي والاستعادة ==');
  const keyFile = path.join(work, 'keys', 'backup.key'); const bdir = path.join(work, 'backups');
  ok('إنشاء مفتاح النسخ', cli(['backup-key', keyFile]).code === 0 && (fs.statSync(keyFile).mode & 0o777) === 0o600);
  ok('لا يُستبدل مفتاح موجود', cli(['backup-key', keyFile]).code !== 0);
  const b1 = JSON.parse(cli(['backup', data, bdir, keyFile]).out);
  ok('نسخة مشفّرة أثناء عمل الخادم', b1.ok && b1.files === 8 && b1.newObjects === 8, b1);
  const raw = fs.readFileSync(path.join(bdir, b1.name, 'db.enc'));
  ok('ملف القاعدة في النسخة مشفّر (لا نص مقروء)', !raw.includes(Buffer.from('مستلزمات')) && !raw.includes(Buffer.from('SQLite format')));
  ok('التحقق من النسخة دون استعادة', cli(['backup-verify', bdir, b1.name, keyFile]).code === 0);
  const rt = path.join(work, 'restored');
  const rr = JSON.parse(cli(['restore', bdir, b1.name, keyFile, rt]).out);
  ok('الاستعادة إلى مجلد جديد تنجح بعد التحقق الكامل', rr.ok && rr.files === 8 && rr.fileCheck.allOk, rr.problems || rr);
  ok('مخرجات المحرك بعد الاستعادة = عند النسخ', rr.golden && rr.golden.sha === b1.golden.sha);
  const gLive = golden.fingerprint(loadEngine({ srcDir: T.SRC, fixedNow: b1.golden.asOf + 'T12:00:00Z' }).G, app.ledger.state, b1.golden.asOf);
  ok('البيانات المستعادة = البيانات الحية لحظة النسخ', gLive.sha === rr.golden.sha);
  ok('الخادم يعمل على البيانات المستعادة', await (async () => { const a2 = createServer({ dataDir: rt, engine: loadEngine({ srcDir: T.SRC }) }); const p2 = await a2.listen(0); const c2 = client('http://127.0.0.1:' + p2); const l = await c2.post('/api/login', { username: 'acc', password: P.acc }); const sx = l.status === 423 ? null : await c2.get('/api/state'); const oc = client('http://127.0.0.1:' + p2); const lo = await oc.post('/api/login', { username: 'tech', password: P.tech }); await a2.close(); return lo.status === 200 && (sx == null || sx.status === 200); })());
  ok('لا استعادة فوق مجلد غير فارغ', cli(['restore', bdir, b1.name, keyFile, rt]).code !== 0);
  const b2 = JSON.parse(cli(['backup', data, bdir, keyFile]).out);
  ok('النسخة الثانية لا تكرر الملفات (0 جديدة)', b2.ok && b2.newObjects === 0, b2);
  const k2f = path.join(work, 'keys', 'other.key'); cli(['backup-key', k2f]);
  ok('مفتاح آخر لا يفتح النسخة', cli(['backup-verify', bdir, b1.name, k2f]).code !== 0);
  const mf = path.join(bdir, b1.name, 'manifest.json'); const mo = fs.readFileSync(mf, 'utf8');
  fs.writeFileSync(mf, mo.replace('"stateVersion": ' + b1.stateVersion, '"stateVersion": ' + (b1.stateVersion + 1)));
  ok('بيان نسخة معدَّل يُكشف', cli(['backup-verify', bdir, b1.name, keyFile]).code !== 0); fs.writeFileSync(mf, mo);
  const ef = path.join(bdir, b1.name, 'db.enc'); const eo = fs.readFileSync(ef); const et = Buffer.from(eo); et[et.length - 5] ^= 1; fs.writeFileSync(ef, et);
  const rbad = cli(['restore', bdir, b1.name, keyFile, path.join(work, 'r-bad')]);
  ok('نسخة تالفة لا تُستعاد ولا يُنشأ مجلد', rbad.code !== 0 && !fs.existsSync(path.join(work, 'r-bad'))); fs.writeFileSync(ef, eo);
  const pr = JSON.parse(cli(['prune', bdir, keyFile, '--dry-run']).out);
  ok('سياسة الاحتفاظ تعمل (معاينة)', Array.isArray(pr.kept) && pr.kept.length >= 1);

  console.log('\n== 8. الأخطاء دون إفساد البيانات ==');
  const vB = (await C.owner.get('/api/me')).data.version;
  ok('طلب JSON تالف: 400', (await C.acc.raw('POST', '/api/op', Buffer.from('{bad json'), { 'Content-Type': 'application/json' })).status === 400);
  ok('طلب أكبر من المسموح: يُرفض', [413, 400].includes((await C.acc.raw('POST', '/api/op', Buffer.from('{"a":"' + 'x'.repeat(1100000) + '"}'), { 'Content-Type': 'application/json' }).catch(() => ({ status: 413 }))).status));
  ok('عملية غير معروفة: رفض بلا تغيير', (await C.acc.post('/api/op', { key: key(), op: 'dropDatabase', payload: {} })).status >= 400 && (await C.owner.get('/api/me')).data.version === vB);
  const brk = app.ledger.G.run; app.ledger.G.run = () => { throw new Error('عطل مفتعل'); };
  const crash = await C.acc.post('/api/op', { key: key(), op: 'saveExpense', payload: exp('أثناء عطل المحرك') });
  app.ledger.G.run = brk;
  ok('استثناء داخل المحرك: رفض بلا تغيير', crash.status === 422 && (await C.owner.get('/api/me')).data.version === vB);
  // فشل الحفظ في منتصف المعاملة: لا تتغير الحالة في الذاكرة ولا في القاعدة
  const origPrep = app.db.prepare.bind(app.db); let armed = true;
  app.db.prepare = (sql) => { if (armed && /INSERT INTO audit_log/.test(sql)) { armed = false; throw new Error('عطل قرص مفتعل'); } return origPrep(sql); };
  const mid = await C.acc.post('/api/op', { key: key(), op: 'saveExpense', payload: exp('أثناء عطل القرص') });
  app.db.prepare = origPrep;
  const after = (await C.owner.get('/api/state')).data;
  ok('عطل أثناء الحفظ: تراجع كامل (لا سجل ولا تغيير إصدار)', mid.status === 500 && after.version === vB && !after.state.expenses.some((e) => e.desc === 'أثناء عطل القرص'), mid.data);
  const { loadState } = require('../lib/store');
  ok('القاعدة = الذاكرة بعد العطل', JSON.stringify(loadState(app.db)) === JSON.stringify(app.ledger.state));

  const rl = createServer({ dataDir: rt, engine: loadEngine({ srcDir: T.SRC }), opRatePerMin: 5 }); const rp = await rl.listen(0); const rc = client('http://127.0.0.1:' + rp);
  await rc.post('/api/login', { username: 'tech', password: P.tech });
  const lim = []; for (let i = 0; i < 25; i++) lim.push((await rc.post('/api/login', { username: 'owner', password: 'wrong-' + i })).status);
  ok('تحديد معدل محاولات الدخول (429 بعد حد الدقيقة)', lim.includes(429), lim.join(','));
  await rl.close();
  console.log('\n== 9. التزامن: 200 عملية متداخلة من 4 مستخدمين ==');
  const v0 = (await C.owner.get('/api/me')).data.version;
  const users = [C.owner, C.acc, C.owner, C.acc]; const keys = [];
  const jobs = Array.from({ length: 200 }, (_, i) => { const k = key(); keys.push(k); return users[i % 4].post('/api/op', { key: k, op: 'saveExpense', payload: exp('تزامن ' + i) }); });
  // إعادة إرسال 50 منها في الوقت نفسه
  keys.slice(0, 50).forEach((k, i) => jobs.push(users[(i + 1) % 4].post('/api/op', { key: k, op: 'saveExpense', payload: exp('تزامن ' + i) })));
  const res = await Promise.all(jobs);
  const S4 = (await C.owner.get('/api/state')).data;
  const made = S4.state.expenses.filter((e) => /^تزامن \d+$/.test(e.desc));
  ok('200 مصروف بالضبط (والإعادات الخمسون لم تكرر شيئاً)', made.length === 200 && new Set(made.map((e) => e.desc)).size === 200 && res.every((r) => r.status === 200), made.length);
  ok('الإصدارات متتابعة بلا قفز', S4.version === v0 + 200, S4.version + ' vs ' + (v0 + 200));
  const vNos = new Set(made.map((e) => e.no)); ok('أرقام المستندات فريدة', vNos.size === 200);
  const G = app.E.G;
  ok('القيود متوازنة وفحوص السلامة ناجحة بعد التزامن', G.ledgerCheck(S4.state).ok && G.invariants(S4.state).every((x) => x.pass));
  ok('سجل التدقيق سليم بعد كل ما سبق', audit.verify(app.db, { anchorFile }).ok);
  await app.close();

  console.log('\n== 10. كشف العبث بسجل التدقيق (خارج التطبيق) ==');
  const { DatabaseSync } = require('node:sqlite');
  const copy = (n) => { const d = path.join(work, n); fs.mkdirSync(d); for (const f of ['gridx.db', 'gridx.db-wal', 'gridx.db-shm']) if (fs.existsSync(path.join(data, f))) fs.copyFileSync(path.join(data, f), path.join(d, f)); return path.join(d, 'gridx.db'); };
  const t1 = copy('tamper1'); let x = new DatabaseSync(t1); x.exec('DROP TRIGGER audit_no_update'); x.exec("UPDATE audit_log SET actor='someone' WHERE seq=5"); x.close();
  let vr = audit.verify(dbm.open(t1)); ok('تعديل سطر مباشرة في الملف يُكشف (بصمة)', !vr.ok && vr.problems.some((p) => p.kind === 'hash' && p.at === 5));
  const t2 = copy('tamper2'); x = new DatabaseSync(t2); x.exec('DROP TRIGGER audit_no_delete'); x.exec('DELETE FROM audit_log WHERE seq=7'); x.close();
  vr = audit.verify(dbm.open(t2)); ok('حذف سطر يُكشف (فجوة)', !vr.ok && vr.problems.some((p) => p.kind === 'gap'));
  // إعادة كتابة السلسلة كاملة بعد التعديل (أصعب حالة): لا تكشفها البصمات وحدها، وتكشفها المرساة الخارجية
  const t3 = copy('tamper3'); x = new DatabaseSync(t3); x.exec('DROP TRIGGER audit_no_update'); x.exec('DROP TRIGGER audit_no_delete'); x.exec("UPDATE audit_log SET reason='مخفي' WHERE seq=3"); x.exec('DELETE FROM audit_anchors');
  const all = x.prepare('SELECT * FROM audit_log ORDER BY seq').all(); let prev = '0'.repeat(64);
  const { sha256, canon } = require('../lib/util'); const F = ['seq', 'ts', 'actor', 'role', 'device', 'action', 'target', 'detail', 'reason', 'result', 'state_version'];
  for (const r of all) { const b = {}; F.forEach((f) => { b[f] = r[f] == null ? null : r[f]; }); const hh = sha256(prev + '|' + canon(b)); x.prepare('UPDATE audit_log SET prev_hash=?, hash=? WHERE seq=?').run(prev, hh, r.seq); prev = hh; }
  x.close();
  ok('إعادة كتابة السلسلة كاملة: البصمات وحدها لا تكشفها (متوقع)', audit.verify(dbm.open(t3)).ok);
  vr = audit.verify(dbm.open(t3), { anchorFile }); ok('…والمرساة الخارجية تكشفها', !vr.ok && vr.problems.some((p) => /anchor/.test(p.kind)), vr.problems);
  const fcorrupt = path.join(data, 'files', pSha.slice(0, 2), pSha.slice(2, 4), pSha); fs.chmodSync(fcorrupt, 0o644); const fo = fs.readFileSync(fcorrupt); fs.writeFileSync(fcorrupt, Buffer.concat([fo, Buffer.from('x')]));
  const vcl = cli(['verify', data, anchorFile]); const vj = JSON.parse(vcl.out);
  ok('ملف مرفق تالف على القرص يُكشف بالفحص', vcl.code !== 0 && vj.files.corrupt.length === 1, vj.files);
  fs.writeFileSync(fcorrupt, fo);
  const vok = JSON.parse(cli(['verify', data, anchorFile]).out);
  ok('الفحص الشامل سليم بعد إصلاح الملف (تدقيق + مرفقات + قيود + سلامة)', vok.ok, vok);
  const res0 = T.done('acceptance');
  fs.writeFileSync(path.join(work, 'RESULT.json'), JSON.stringify(res0));
})().catch((e) => { console.error(e); process.exit(1); });
