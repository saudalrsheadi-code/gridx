'use strict';
// خادم GRID X المحلي — node:http بلا مكتبات خارجية.
// يستمع على 127.0.0.1 فقط. الوصول عن بعد يكون عبر نفق مشفّر (Tailscale Serve) يوصل إلى هذا العنوان المحلي؛ لا منفذ مفتوح للإنترنت.
// الحماية: جلسة بملف تعريف HttpOnly + SameSite=Strict (+Secure خلف https)، رأس X-GridX إلزامي لكل كتابة مع فحص Origin،
// قائمة أسماء مضيف مسموحة، تحديد معدل الطلبات، والدور من الجلسة دائماً.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const dbm = require('./lib/db'); const auth = require('./lib/auth'); const audit = require('./lib/audit');
const { Ledger } = require('./lib/ledger'); const { FileStore, refsOf } = require('./lib/files');
const tech = require('./lib/tech'); const { loadEngine } = require('./lib/engine-host');
const { nowISO } = require('./lib/util');

const SRC = path.join(__dirname, '..', 'src'); const PUB = path.join(__dirname, 'public');
const FINANCE = ['owner', 'accountant'];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

function createServer(cfg) {
  const dataDir = path.resolve(cfg.dataDir);
  if (!fs.existsSync(path.join(dataDir, 'gridx.db'))) throw new Error('لا توجد قاعدة بيانات في ' + dataDir + ' — استورد البيانات أولاً (cli import).');
  const host = cfg.host || '127.0.0.1';
  if (!['127.0.0.1', '::1', 'localhost'].includes(host)) throw new Error('الخادم يرفض الاستماع على ' + host + ': الاستماع على العنوان المحلي فقط، والوصول عن بعد عبر النفق المشفّر.');
  const E = cfg.engine || loadEngine({ srcDir: SRC });
  const db = dbm.open(path.join(dataDir, 'gridx.db'));
  const ledger = new Ledger({ db, G: E.G, engineSha: E.sha });
  const files = new FileStore(path.join(dataDir, 'files'), db);
  const anchorFile = cfg.anchorFile || null;
  const allowedHosts = new Set(['127.0.0.1', 'localhost', '[::1]'].concat(cfg.allowedHosts || []).map((h) => h.toLowerCase()));
  const origins = new Set((cfg.publicOrigins || []).map((o) => o.toLowerCase()));
  const secure = !!cfg.secureCookies;
  const now = cfg.now || (() => Date.now());

  /* ---------- أدوات ---------- */
  const buckets = new Map();
  function limited(key, perMin) {
    const t = now(); let b = buckets.get(key);
    if (!b || t - b.t > 60000) { b = { t, n: 0 }; buckets.set(key, b); }
    b.n++; if (buckets.size > 5000) buckets.clear();
    return b.n > perMin;
  }
  const send = (res, code, obj, hdr) => { const body = JSON.stringify(obj); res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, hdr || {})); res.end(body); };
  const cookieOf = (req) => { const m = /(?:^|;\s*)gx_s=([A-Za-z0-9_-]+)/.exec(req.headers.cookie || ''); return m ? m[1] : null; };
  const setCookie = (token, maxAge) => 'gx_s=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + (secure ? '; Secure' : '');
  function readBody(req, max) {
    return new Promise((resolve, reject) => {
      const chunks = []; let n = 0;
      // عند تجاوز الحد: يُرفض الطلب ويُهمَل باقي الجسم دون قطع الاتصال قبل إرسال الرد
      let over = false;
      req.on('data', (c) => { if (over) return; n += c.length; if (n > max) { over = true; chunks.length = 0; reject(Object.assign(new Error('حجم الطلب أكبر من المسموح.'), { code: 413 })); } else chunks.push(c); });
      req.on('end', () => { if (!over) resolve(Buffer.concat(chunks)); }); req.on('error', reject);
    });
  }
  const json = async (req) => { const b = await readBody(req, 1024 * 1024); try { return JSON.parse(b.toString('utf8') || '{}'); } catch (e) { throw Object.assign(new Error('صيغة الطلب غير صالحة.'), { code: 400 }); } };
  const ip = (req) => req.socket.remoteAddress || '';
  function denied(res, who, what, reason) {
    dbm.tx(db, () => audit.append(db, { action: 'access.denied', actor: who ? who.username : null, role: who ? who.role : null, target: what, result: 'denied', reason }));
    return send(res, 403, { ok: false, denied: true, error: 'غير مسموح لهذا الحساب.' });
  }
  // كل المرفقات المشار إليها في السجلات تُربط بسجلها في جدول الربط (بعد كل كتابة ناجحة)
  function linkAll(by) {
    const ins = db.prepare('INSERT OR IGNORE INTO doc_files(coll, rec_id, sha, name, linked_at, linked_by) VALUES (?,?,?,?,?,?)');
    refsOf(ledger.state).forEach((r) => { if (!r.meta.att) return; const f = files.byAtt(r.meta.att); if (f) ins.run(r.coll, r.recId, f.sha, r.meta.name || null, nowISO(), by); });
  }
  // المرفقات في الحمولة يجب أن تكون مرفوعة فعلاً ومطابقة لبصمتها
  function payloadFilesOk(p) {
    const bad = []; const walk = (v) => { if (!v || typeof v !== 'object') return; if (typeof v.att === 'string' && typeof v.sha === 'string') { const f = files.byAtt(v.att); if (!f || f.sha !== v.sha || !files.has(v.sha)) bad.push(v.name || v.att); return; } Object.values(v).forEach(walk); };
    walk(p); return bad;
  }
  const userView = (u) => ({ username: u.username, name: u.name, role: u.role, roleLabel: u.roleLabel, techId: u.techId, partnerId: u.partnerId });

  /* ---------- المسارات ---------- */
  async function api(req, res, url, who, sess) {
    const p = url.pathname; const M = req.method;
    if (p === '/api/health' && M === 'GET') return send(res, 200, { ok: true, version: ledger.version, ready: ledger.ready, dataKind: dbm.getMeta(db, 'data_kind') || null, engine: E.sha.slice(0, 12) });
    if (p === '/api/login' && M === 'POST') {
      const b = await json(req);
      if (limited('login:' + ip(req), 20) || limited('login-u:' + String(b.username || ''), 10)) return send(res, 429, { ok: false, error: 'محاولات كثيرة. انتظر دقيقة ثم أعد المحاولة.' });
      const r = auth.login(db, { username: b.username, password: b.password, totp: b.totp, deviceName: b.deviceName, ip: ip(req) }, now());
      if (!r.ok) return send(res, r.locked ? 423 : 401, { ok: false, error: r.error, needTotp: !!r.needTotp, locked: !!r.locked });
      return send(res, 200, { ok: true, user: userView(r.user), deviceId: r.deviceId, expires: r.expires }, { 'Set-Cookie': setCookie(r.token, Math.floor((Date.parse(r.expires) - now()) / 1000)) });
    }
    if (!who) return send(res, 401, { ok: false, auth: true, error: 'سجّل الدخول.' });
    if (p === '/api/logout' && M === 'POST') { auth.logout(db, cookieOf(req), who); return send(res, 200, { ok: true }, { 'Set-Cookie': setCookie('x', 0) }); }
    if (p === '/api/me' && M === 'GET') return send(res, 200, { ok: true, user: userView(who), deviceId: sess.deviceId, version: ledger.version, dataKind: dbm.getMeta(db, 'data_kind') || null });

    // الحالة الكاملة: المالك والمحاسب فقط
    if (p === '/api/state' && M === 'GET') {
      if (!FINANCE.includes(who.role)) return denied(res, who, p, 'state-read');
      return send(res, 200, { ok: true, version: ledger.version, dataKind: dbm.getMeta(db, 'data_kind') || null, state: ledger.state });
    }
    // ملخص: للشريك (اطلاع فقط) ولغيره من الإدارة
    if (p === '/api/summary' && M === 'GET') {
      if (!FINANCE.includes(who.role) && who.role !== 'partner') return denied(res, who, p, 'summary');
      const G = E.G; const s = ledger.state; const to = nowISO().slice(0, 10); const from = (s.settings && s.settings.fyStart) || to.slice(0, 4) + '-01-01';
      const d = G.dashboard(s, from, to, to);
      const out = { ok: true, asOf: to, from, cash: d.cash, revenue: d.pnl.revenue, opex: d.pnl.opex, opProfit: d.pnl.opProfit, version: ledger.version, dataKind: dbm.getMeta(db, 'data_kind') || null };
      if (who.role === 'partner') { const ps = G.partnerSummary(s, who.partnerId); const pr = (s.partners || []).find((x) => x.id === who.partnerId); out.partner = { name: pr && pr.name, summary: ps }; }
      return send(res, 200, out);
    }
    // تنفيذ عملية مالية (المالك والمحاسب). الفني يستخدم /api/tech، والشريك اطلاع فقط.
    if (p === '/api/op' && M === 'POST') {
      const b = await json(req);
      if (!FINANCE.includes(who.role)) return denied(res, who, 'op.' + String(b.op || '').slice(0, 40), 'role');
      if (limited('op:' + who.username, cfg.opRatePerMin || 120)) return send(res, 429, { ok: false, error: 'طلبات كثيرة في دقيقة واحدة.' });
      const bad = payloadFilesOk(b.payload);
      if (bad.length) return send(res, 400, { ok: false, error: 'مرفقات غير مرفوعة إلى الخادم أو لا تطابق بصمتها: ' + bad.slice(0, 3).join('، ') });
      const r = await ledger.submit({ key: String(b.key || ''), op: String(b.op || ''), payload: b.payload || {}, baseVersion: b.baseVersion, actor: { userId: who.id, username: who.username, role: who.engineRole, device: sess.deviceId } });
      if (r.ok && !r.replay) linkAll(who.username);
      return send(res, r.ok ? 200 : r.denied ? 403 : r.stale || r.conflict ? 409 : 422, r);
    }
    // رفع ملف: المحتوى خام في جسم الطلب، والبصمة المعلنة في الرأس (يُرفض إن لم تطابق)
    if (p === '/api/files' && M === 'POST') {
      if (!FINANCE.includes(who.role) && who.role !== 'technician') return denied(res, who, p, 'upload');
      if (limited('up:' + who.username, 60)) return send(res, 429, { ok: false, error: 'رفع كثير في دقيقة واحدة.' });
      const buf = await readBody(req, 10 * 1024 * 1024 + 1);
      let name = 'file'; try { name = decodeURIComponent(String(req.headers['x-file-name'] || 'file')); } catch (e) { /* اسم غير صالح */ }
      try {
        const meta = files.put(buf, { sha: String(req.headers['x-file-sha'] || ''), type: String(req.headers['content-type'] || ''), name, userId: who.id, device: sess.deviceId });
        dbm.tx(db, () => audit.append(db, { action: 'file.upload', actor: who.username, role: who.role, device: sess.deviceId, target: meta.att, detail: { sha: meta.sha, size: meta.size, type: meta.type } }));
        return send(res, 200, { ok: true, file: meta });
      } catch (e) { return send(res, 400, { ok: false, error: e.message }); }
    }
    const fm = /^\/api\/files\/([0-9a-f]{64})$/.exec(p);
    if (fm && M === 'GET') {
      const f = db.prepare('SELECT * FROM files WHERE sha = ?').get(fm[1]);
      if (!f) return send(res, 404, { ok: false, error: 'غير موجود.' });
      if (!FINANCE.includes(who.role) && !(who.role === 'technician' && f.uploaded_by === who.id)) return denied(res, who, 'file:' + f.att_id, 'file-read');
      try { const r = files.get(fm[1]); res.writeHead(200, { 'Content-Type': r.type, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline; filename*=UTF-8\'\'' + encodeURIComponent(r.name) }); return res.end(r.buf); } catch (e) { return send(res, 500, { ok: false, error: e.message }); }
    }
    // الفني
    if (p.startsWith('/api/tech/')) {
      if (who.role !== 'technician') return denied(res, who, p, 'tech-only');
      if (p === '/api/tech/bootstrap' && M === 'GET') return send(res, 200, Object.assign({ ok: true, user: userView(who), deviceId: sess.deviceId }, tech.bootstrap(E.G, ledger.state, who)));
      if (p === '/api/tech/submit' && M === 'POST') { if (limited('tech:' + who.username, 120)) return send(res, 429, { ok: false, error: 'طلبات كثيرة.' }); const b = await json(req); const r = await tech.submit({ db, ledger, files }, who, sess.deviceId, b); return send(res, 200, Object.assign({ ok: r.status !== 'rejected' }, r)); }
      if (p === '/api/tech/submissions' && M === 'GET') return send(res, 200, { ok: true, items: tech.mine(db, ledger, who) });
    }
    // الإدارة: سجل التدقيق والمستخدمون والأجهزة وطلبات الفنيين
    if (p === '/api/audit/verify' && M === 'GET') { if (!FINANCE.includes(who.role)) return denied(res, who, p, 'audit'); return send(res, 200, Object.assign({ ok: true }, { result: audit.verify(db, { anchorFile }) })); }
    if (p === '/api/audit/anchor' && M === 'POST') { if (who.role !== 'owner') return denied(res, who, p, 'anchor'); if (!anchorFile) return send(res, 400, { ok: false, error: 'لم يُحدَّد ملف المراسي الخارجي في الإعداد.' }); return send(res, 200, { ok: true, anchor: audit.anchor(db, anchorFile, who.username) }); }
    if (p === '/api/audit' && M === 'GET') { if (!FINANCE.includes(who.role)) return denied(res, who, p, 'audit'); const n = Math.min(500, Number(url.searchParams.get('limit')) || 100); return send(res, 200, { ok: true, rows: db.prepare('SELECT seq, ts, actor, role, device, action, target, reason, result, state_version FROM audit_log ORDER BY seq DESC LIMIT ?').all(n) }); }
    if (p === '/api/admin/users' && M === 'GET') { if (who.role !== 'owner') return denied(res, who, p, 'users'); return send(res, 200, { ok: true, users: auth.listUsers(db), devices: auth.listDevices(db) }); }
    if (p === '/api/admin/revoke-device' && M === 'POST') { if (who.role !== 'owner') return denied(res, who, p, 'revoke'); const b = await json(req); try { auth.revokeDevice(db, String(b.deviceId || ''), who.username); return send(res, 200, { ok: true }); } catch (e) { return send(res, 400, { ok: false, error: e.message }); } }
    if (p === '/api/admin/tech-submissions' && M === 'GET') { if (!FINANCE.includes(who.role)) return denied(res, who, p, 'tech-list'); return send(res, 200, { ok: true, rows: db.prepare('SELECT t.client_id, u.username, t.device_id, t.kind, t.status, t.result, t.received_at, t.updated_at, t.attempts FROM tech_submissions t JOIN users u ON u.id = t.user_id ORDER BY t.received_at DESC LIMIT 200').all() }); }
    if (p === '/api/export/browser-backup' && M === 'GET') {
      if (who.role !== 'owner') return denied(res, who, p, 'export');
      const X = require(path.join(SRC, 'exchange.js'));
      const seen = new Set(); const att = []; const miss = [];
      refsOf(ledger.state).forEach((r) => { const a = r.meta.att; if (!a || seen.has(a)) return; seen.add(a); const f = files.byAtt(a); if (!f) { miss.push({ att: a, name: r.meta.name, recId: r.recId, no: r.no }); return; } const g = files.get(f.sha); att.push({ id: a, name: f.name, type: f.type, size: f.size, sha: f.sha, data: g.buf.toString('base64') }); });
      const b = X.buildBackup(ledger.state, { role: 'المالك (من الخادم)', app: 'GRIDX server', attachments: att, attachmentsMissing: miss });
      dbm.tx(db, () => audit.append(db, { action: 'export.browser-backup', actor: who.username, role: who.role, detail: { sha: b.sha, files: att.length, missing: miss.length, version: ledger.version } }));
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="gridx-server-' + nowISO().slice(0, 10) + '.json"', 'Cache-Control': 'no-store' });
      return res.end(b.text);
    }
    return send(res, 404, { ok: false, error: 'مسار غير معروف.' });
  }

  function serveStatic(req, res, url) {
    let p = decodeURIComponent(url.pathname);
    if (p === '/') { res.writeHead(302, { Location: '/office/' }); return res.end(); }
    if (p.endsWith('/')) p += 'index.html';
    const full = path.normalize(path.join(PUB, p));
    if (!full.startsWith(PUB + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('غير موجود'); }
    const hdr = { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'" };
    if (p.endsWith('/sw.js')) hdr['Service-Worker-Allowed'] = '/tech/';
    res.writeHead(200, hdr); fs.createReadStream(full).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const hostHdr = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
      if (!allowedHosts.has(hostHdr)) { res.writeHead(421, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('اسم المضيف غير مسموح.'); }
      const url = new URL(req.url, 'http://' + (req.headers.host || 'x'));
      if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, url);
      // الكتابة: رأس مخصص + Origin من المصادر المسموحة (يمنع الطلبات المزوّرة من مواقع أخرى)
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        if (req.headers['x-gridx'] !== '1') return send(res, 403, { ok: false, error: 'طلب غير مقبول (رأس الحماية مفقود).' });
        const o = String(req.headers.origin || '').toLowerCase();
        const selfOrigin = 'http://' + String(req.headers.host || '').toLowerCase();
        if (o && o !== selfOrigin && !origins.has(o)) return send(res, 403, { ok: false, error: 'طلب غير مقبول (مصدر غير مسموح).' });
      }
      const tok = cookieOf(req); const s = tok ? auth.sessionOf(db, tok, now()) : null;
      return await api(req, res, url, s && Object.assign({}, s.user), s && s.session);
    } catch (e) {
      if (!res.headersSent) send(res, e.code >= 400 && e.code < 500 ? e.code : 500, { ok: false, error: e.code >= 400 && e.code < 500 ? e.message : 'خطأ داخلي في الخادم؛ لم يُحفظ شيء من هذا الطلب.' });
      if (!(e.code >= 400 && e.code < 500)) console.error(e);
    }
  });
  server.headersTimeout = 20000; server.requestTimeout = 120000;
  return { server, db, ledger, files, E, listen: (port) => new Promise((r) => server.listen(port, host, () => r(server.address().port))), close: () => new Promise((r) => server.close(() => { db.close(); r(); })) };
}
module.exports = { createServer };

if (require.main === module) {
  const cfgFile = process.argv[2] || path.join(__dirname, 'config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
  const app = createServer(cfg);
  app.listen(cfg.port || 8787).then((p) => console.log('GRID X server on http://' + (cfg.host || '127.0.0.1') + ':' + p + ' — data version ' + app.ledger.version));
  const stop = () => app.close().then(() => process.exit(0)); process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
