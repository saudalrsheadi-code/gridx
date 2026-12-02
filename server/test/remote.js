'use strict';
// محاكاة الوصول عن بعد كما يعمل خلف Tailscale Serve: وكيل https محلي (شهادة اختبار) يمرر الطلبات إلى الخادم على 127.0.0.1.
// لا يختبر شبكة Tailscale نفسها (تتطلب حساب المالك وأجهزته)؛ يختبر أن الخادم آمن في هذا الترتيب ولا يُفتح للشبكة مباشرة.
const fs = require('fs'), path = require('path'), https = require('https'), http = require('http'), net = require('net'), os = require('os');
const { execFileSync } = require('child_process');
const T = require('./helpers'); const { ok } = T; const { createServer } = require('../server');
const HOST = 'gridx.example-tailnet.ts.net';
function req(o, body) {
  return new Promise((res, rej) => {
    const r = (o.protocol === 'https:' ? https : http).request(o, (x) => { const c = []; x.on('data', (d) => c.push(d)); x.on('end', () => res({ status: x.statusCode, headers: x.headers, body: Buffer.concat(c).toString() })); });
    r.on('error', rej); if (body) r.write(body); r.end();
  });
}
(async () => {
  const work = T.tmpDir('remote'); const fx = T.demoBackupFile(work); const data = path.join(work, 'data'); const CLI = path.join(__dirname, '..', 'cli.js');
  execFileSync(process.execPath, ['--no-warnings', CLI, 'import', fx.file, data]);
  execFileSync(process.execPath, ['--no-warnings', CLI, 'add-user', data, 'owner', 'owner', '--name', 'المالك'], { env: Object.assign({}, process.env, { GRIDX_PASSWORD: 'Owner-pass-1' }) });
  let refused = null; try { createServer({ dataDir: data, host: '0.0.0.0' }); } catch (e) { refused = e.message; }
  ok('الخادم يرفض الاستماع على كل الواجهات (0.0.0.0)', /المحلي فقط/.test(refused || ''));
  // الوكيل يُنشأ أولاً لمعرفة منفذه؛ في Tailscale Serve يكون المصدر https://<الاسم> على 443 بلا منفذ
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(work, 'k.pem'), '-out', path.join(work, 'c.pem'), '-days', '1', '-subj', '/CN=' + HOST, '-addext', 'subjectAltName=DNS:' + HOST], { stdio: 'ignore' });
  let port = 0;
  const proxy = https.createServer({ key: fs.readFileSync(path.join(work, 'k.pem')), cert: fs.readFileSync(path.join(work, 'c.pem')) }, (ci, co) => {
    const up = http.request({ host: '127.0.0.1', port, method: ci.method, path: ci.url, headers: Object.assign({}, ci.headers, { host: HOST, 'x-forwarded-proto': 'https' }) }, (r) => { co.writeHead(r.statusCode, r.headers); r.pipe(co); });
    up.on('error', () => { co.writeHead(502); co.end(); }); ci.pipe(up);
  });
  await new Promise((r) => proxy.listen(0, '127.0.0.1', r)); const pport = proxy.address().port;
  const app = createServer({ dataDir: data, allowedHosts: [HOST], publicOrigins: ['https://' + HOST, 'https://127.0.0.1:' + pport], secureCookies: true });
  port = await app.listen(0);
  ok('الخادم يستمع على 127.0.0.1 فقط', app.server.address().address === '127.0.0.1');
  const ext = Object.values(os.networkInterfaces()).flat().find((i) => i.family === 'IPv4' && !i.internal);
  if (ext) {
    const conn = await new Promise((res) => { const s = net.connect(port, ext.address); s.on('connect', () => { s.destroy(); res('open'); }); s.on('error', (e) => res(e.code)); });
    ok('لا يمكن الوصول إليه من عنوان الشبكة ' + ext.address + ' (' + conn + ')', conn !== 'open');
  }
  const ca = fs.readFileSync(path.join(work, 'c.pem'));
  const R = (method, p, headers, body) => req({ protocol: 'https:', host: '127.0.0.1', port: pport, servername: HOST, ca, method, path: p, headers: Object.assign({ Host: HOST }, headers || {}) }, body);
  const lg = await R('POST', '/api/login', { 'Content-Type': 'application/json', 'X-GridX': '1', Origin: 'https://' + HOST }, JSON.stringify({ username: 'owner', password: 'Owner-pass-1' }));
  ok('الدخول عبر النفق المشفّر', lg.status === 200, lg.body);
  const ck = String(lg.headers['set-cookie'] || '');
  ok('ملف الجلسة: Secure وHttpOnly وSameSite=Strict', /Secure/.test(ck) && /HttpOnly/.test(ck) && /SameSite=Strict/.test(ck), ck);
  const cookie = ck.split(';')[0];
  ok('قراءة البيانات عبر النفق بالجلسة', (await R('GET', '/api/state', { Cookie: cookie })).status === 200);
  ok('كتابة من الموقع نفسه (Origin مسموح) تمر', (await R('POST', '/api/op', { Cookie: cookie, 'Content-Type': 'application/json', 'X-GridX': '1', Origin: 'https://' + HOST }, JSON.stringify({ key: 'remote-key-0001', op: 'addCategory', payload: { name: 'فئة اختبار عن بعد' } }))).status < 500);
  ok('كتابة من موقع آخر تُرفض (CSRF)', (await R('POST', '/api/op', { Cookie: cookie, 'Content-Type': 'application/json', 'X-GridX': '1', Origin: 'https://evil.example' }, JSON.stringify({ key: 'remote-key-0002', op: 'addCategory', payload: { name: 'x' } }))).status === 403);
  ok('كتابة بلا رأس الحماية تُرفض', (await R('POST', '/api/op', { Cookie: cookie, 'Content-Type': 'application/json', Origin: 'https://' + HOST }, JSON.stringify({ key: 'remote-key-0003', op: 'addCategory', payload: { name: 'x' } }))).status === 403);
  ok('اسم مضيف غير مسموح يُرفض (حماية من إعادة ربط DNS)', (await req({ host: '127.0.0.1', port, path: '/api/health', headers: { Host: 'attacker.example' } })).status === 421);
  const plain = await new Promise((res) => { const s = net.connect(pport, '127.0.0.1', () => s.write('GET / HTTP/1.1\r\nHost: ' + HOST + '\r\n\r\n')); let b = ''; s.on('data', (d) => { b += d; }); s.on('close', () => res(b)); s.on('error', () => res('error')); setTimeout(() => s.destroy(), 1500); });
  ok('النفق لا يقبل اتصالاً غير مشفّر', !/HTTP\/1\.1 200/.test(plain));
  // صفحة المالك في متصفح حقيقي عبر النفق
  const { chromium } = require('playwright');
  const b = await chromium.launch({ args: ['--no-proxy-server'] }); const ctx = await b.newContext({ ignoreHTTPSErrors: true }); const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  // بيئة الاختبار لا تسمح للمتصفح بأسماء مضيف وهمية، فيصل المتصفح بالعنوان والوكيل يمرر اسم المضيف (كما يفعل Tailscale Serve)
  await pg.goto('https://127.0.0.1:' + pport + '/office/'); await pg.waitForSelector('#u');
  await pg.fill('#u', 'owner'); await pg.fill('#p', 'Owner-pass-1'); await pg.click('button[type=submit]'); await pg.waitForSelector('.kpi', { timeout: 8000 });
  const txt = await pg.textContent('#main');
  ok('صفحة المالك عبر النفق تعرض الأرقام المرجعية', txt.includes('299,223.54') && txt.includes('122,793.96'), txt.slice(0, 200));
  ok('وتُظهر أن البيانات تجريبية', txt.includes('تجريبية'));
  await pg.click('text=سجل التدقيق'); await pg.waitForSelector('.callout');
  ok('سجل التدقيق سليم من صفحة المالك', (await pg.textContent('.callout')).includes('سليم'));
  ok('لا أخطاء في صفحة المالك', !errs.length, errs);
  await b.close(); proxy.close(); await app.close();
  T.done('remote');
})().catch((e) => { console.error(e); process.exit(1); });
