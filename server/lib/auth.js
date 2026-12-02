'use strict';
// المستخدمون والجلسات والأجهزة.
// كلمات المرور: scrypt بملح عشوائي (لا تُخزن نصاً). الجلسة: رمز عشوائي يُخزن ببصمته فقط.
// القفل: 5 محاولات خاطئة ← قفل 15 دقيقة. التحقق الثنائي (TOTP، RFC 6238) اختياري لكل مستخدم.
// الدور يُقرأ من الجلسة في الخادم دائماً؛ لا يُقبل دور يرسله المتصفح.
const crypto = require('crypto');
const { sha256, nowISO, randId } = require('./util');
const audit = require('./audit');
const { tx } = require('./db');

const ROLES = { owner: 'manager', accountant: 'accountant', partner: 'partner', technician: 'technician' };
const ROLE_AR = { owner: 'المالك (مدير عام)', accountant: 'محاسب', partner: 'شريك (اطلاع)', technician: 'فني ميداني' };
const MAX_FAILED = 5, LOCK_MIN = 15;
const TTL_H = { owner: 12, accountant: 12, partner: 12, technician: 24 * 30 };
const MIN_PASS = 8;

function hashPass(pw) {
  const salt = crypto.randomBytes(16); const N = 16384, r = 8, p = 1;
  const h = crypto.scryptSync(String(pw), salt, 64, { N, r, p });
  return ['scrypt', N, r, p, salt.toString('base64'), h.toString('base64')].join('$');
}
function checkPass(pw, stored) {
  const [k, N, r, p, salt, h] = String(stored || '').split('$');
  if (k !== 'scrypt') return false;
  const want = Buffer.from(h, 'base64');
  const got = crypto.scryptSync(String(pw), Buffer.from(salt, 'base64'), want.length, { N: +N, r: +r, p: +p });
  return crypto.timingSafeEqual(want, got);
}
// كلمة مرور وهمية لتوحيد زمن الاستجابة عند اسم مستخدم غير موجود
const DUMMY = hashPass(crypto.randomBytes(12).toString('hex'));

/* ---------- TOTP (RFC 6238 / RFC 4226) ---------- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32enc(buf) { let bits = 0, val = 0, out = ''; for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(val << (5 - bits)) & 31]; return out; }
function b32dec(s) { const clean = String(s).toUpperCase().replace(/[^A-Z2-7]/g, ''); let bits = 0, val = 0; const out = []; for (const c of clean) { val = (val << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); }
function hotp(key, counter, digits) {
  const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', key).update(c).digest(); const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** (digits || 6)).padStart(digits || 6, '0');
}
function totpAt(secretB32, t, digits) { return hotp(b32dec(secretB32), Math.floor(t / 30000), digits); }
function totpCheck(secretB32, code, t) {
  const now = t == null ? Date.now() : t; const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return false;
  return [-1, 0, 1].some((w) => totpAt(secretB32, now + w * 30000) === c);
}
const newTotpSecret = () => b32enc(crypto.randomBytes(20));

/* ---------- المستخدمون ---------- */
function validUsername(u) { return /^[a-z0-9._-]{3,32}$/.test(String(u || '')); }
function createUser(db, o, by) {
  if (!ROLES[o.role]) throw new Error('دور غير معروف: ' + o.role);
  if (!validUsername(o.username)) throw new Error('اسم المستخدم: 3–32 حرفاً لاتينياً صغيراً أو أرقاماً أو . _ -');
  if (String(o.password || '').length < MIN_PASS) throw new Error('كلمة المرور أقصر من ' + MIN_PASS + ' أحرف.');
  if (o.role === 'technician' && !o.techId) throw new Error('حساب الفني يجب أن يرتبط بفني مسجل في المنصة (techId).');
  if (o.role === 'partner' && !o.partnerId) throw new Error('حساب الشريك يجب أن يرتبط بشريك مسجل (partnerId).');
  let id;
  tx(db, () => {
    const r = db.prepare('INSERT INTO users(username, name, role, tech_id, partner_id, pass, created) VALUES (?,?,?,?,?,?,?)')
      .run(o.username, o.name || o.username, o.role, o.techId || null, o.partnerId || null, hashPass(o.password), nowISO());
    id = Number(r.lastInsertRowid);
    audit.append(db, { action: 'user.create', actor: by || 'cli', role: by ? null : 'system', target: o.username, detail: { role: o.role, techId: o.techId || null, partnerId: o.partnerId || null } });
  });
  return id;
}
function setPassword(db, username, pw, by) {
  if (String(pw || '').length < MIN_PASS) throw new Error('كلمة المرور أقصر من ' + MIN_PASS + ' أحرف.');
  tx(db, () => {
    const r = db.prepare('UPDATE users SET pass = ?, failed = 0, locked_until = NULL WHERE username = ?').run(hashPass(pw), username);
    if (!r.changes) throw new Error('المستخدم غير موجود.');
    const u = userByName(db, username);
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(nowISO(), u.id);
    audit.append(db, { action: 'user.password', actor: by || 'cli', target: username, detail: { sessionsRevoked: true } });
  });
}
function setActive(db, username, active, by) {
  tx(db, () => {
    const u = userByName(db, username); if (!u) throw new Error('المستخدم غير موجود.');
    db.prepare('UPDATE users SET active = ? WHERE id = ?').run(active ? 1 : 0, u.id);
    if (!active) db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(nowISO(), u.id);
    audit.append(db, { action: active ? 'user.enable' : 'user.disable', actor: by || 'cli', target: username });
  });
}
function enableTotp(db, username, by) {
  const secret = newTotpSecret();
  tx(db, () => {
    const r = db.prepare('UPDATE users SET totp = ? WHERE username = ?').run(secret, username);
    if (!r.changes) throw new Error('المستخدم غير موجود.');
    audit.append(db, { action: 'user.totp.enable', actor: by || 'cli', target: username });
  });
  return { secret, uri: 'otpauth://totp/GRIDX:' + encodeURIComponent(username) + '?secret=' + secret + '&issuer=GRIDX' };
}
const userByName = (db, u) => db.prepare('SELECT * FROM users WHERE username = ?').get(String(u || ''));
const userById = (db, id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
const publicUser = (u) => u && { id: u.id, username: u.username, name: u.name, role: u.role, engineRole: ROLES[u.role], roleLabel: ROLE_AR[u.role], techId: u.tech_id, partnerId: u.partner_id, totp: !!u.totp };

/* ---------- الدخول والجلسات ---------- */
// يعيد { ok, token, user, deviceId } أو { ok:false, error, locked, needTotp }
function login(db, o, now) {
  const t = now || Date.now(); const ts = new Date(t).toISOString();
  const u = userByName(db, o.username);
  if (!u) { checkPass(o.password, DUMMY); tx(db, () => audit.append(db, { action: 'auth.login', actor: String(o.username || '').slice(0, 40), result: 'rejected', reason: 'unknown-user', device: o.ip || null })); return { ok: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' }; }
  if (!u.active) { tx(db, () => audit.append(db, { action: 'auth.login', actor: u.username, role: u.role, result: 'rejected', reason: 'disabled' })); return { ok: false, error: 'الحساب موقوف. راجع المالك.' }; }
  if (u.locked_until && u.locked_until > ts) return { ok: false, locked: true, error: 'الحساب مقفل مؤقتاً بعد محاولات خاطئة متكررة. أعد المحاولة بعد ' + Math.ceil((Date.parse(u.locked_until) - t) / 60000) + ' دقيقة.' };
  const passOk = checkPass(o.password, u.pass);
  if (passOk && u.totp && !o.totp) return { ok: false, needTotp: true, error: 'أدخل رمز التحقق من تطبيق المصادقة.' };
  const totpOk = !u.totp || totpCheck(u.totp, o.totp, t);
  if (!passOk || !totpOk) {
    const failed = (u.locked_until && u.locked_until <= ts ? 0 : u.failed) + 1;
    const lock = failed >= MAX_FAILED ? new Date(t + LOCK_MIN * 60000).toISOString() : null;
    tx(db, () => {
      db.prepare('UPDATE users SET failed = ?, locked_until = ? WHERE id = ?').run(lock ? 0 : failed, lock, u.id);
      audit.append(db, { action: 'auth.login', actor: u.username, role: u.role, result: 'rejected', reason: !passOk ? 'bad-password' : 'bad-totp', detail: lock ? { lockedUntil: lock } : { failed } });
    });
    return lock ? { ok: false, locked: true, error: 'الحساب مقفل ' + LOCK_MIN + ' دقيقة بعد ' + MAX_FAILED + ' محاولات خاطئة.' } : { ok: false, error: !passOk ? 'اسم المستخدم أو كلمة المرور غير صحيحة.' : 'رمز التحقق غير صحيح.' };
  }
  const token = randId(32); const ttl = TTL_H[u.role] * 3600000;
  let deviceId = null;
  tx(db, () => {
    db.prepare('UPDATE users SET failed = 0, locked_until = NULL WHERE id = ?').run(u.id);
    if (u.role === 'technician') {
      deviceId = 'DEV-' + randId(9);
      db.prepare('INSERT INTO devices(id, user_id, name, created) VALUES (?,?,?,?)').run(deviceId, u.id, String(o.deviceName || 'جهاز').slice(0, 60), ts);
    }
    db.prepare('INSERT INTO sessions(token_hash, user_id, device_id, created, expires, last_seen) VALUES (?,?,?,?,?,?)').run(sha256(token), u.id, deviceId, ts, new Date(t + ttl).toISOString(), ts);
    audit.append(db, { action: 'auth.login', actor: u.username, role: u.role, device: deviceId, result: 'ok' });
  });
  return { ok: true, token, user: publicUser(u), deviceId, expires: new Date(t + ttl).toISOString() };
}
// يعيد { user, session } أو null
function sessionOf(db, token, now) {
  if (!token || typeof token !== 'string' || token.length > 100) return null;
  const ts = new Date(now || Date.now()).toISOString();
  const s = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(sha256(token));
  if (!s || s.revoked_at || s.expires <= ts) return null;
  const u = userById(db, s.user_id); if (!u || !u.active) return null;
  if (s.device_id) { const d = db.prepare('SELECT * FROM devices WHERE id = ?').get(s.device_id); if (!d || d.revoked_at) return null; }
  if (!s.last_seen || ts.slice(0, 15) !== s.last_seen.slice(0, 15)) db.prepare('UPDATE sessions SET last_seen = ? WHERE token_hash = ?').run(ts, s.token_hash);
  return { user: publicUser(u), session: { deviceId: s.device_id, expires: s.expires } };
}
function logout(db, token, who) {
  tx(db, () => {
    const r = db.prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL').run(nowISO(), sha256(String(token || '')));
    if (r.changes) audit.append(db, { action: 'auth.logout', actor: who && who.username, role: who && who.role });
  });
}
function revokeDevice(db, deviceId, by) {
  tx(db, () => {
    const r = db.prepare('UPDATE devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(nowISO(), deviceId);
    if (!r.changes) throw new Error('الجهاز غير موجود أو موقوف مسبقاً.');
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE device_id = ? AND revoked_at IS NULL').run(nowISO(), deviceId);
    audit.append(db, { action: 'device.revoke', actor: by || 'cli', target: deviceId });
  });
}
const listUsers = (db) => db.prepare('SELECT * FROM users ORDER BY id').all().map((u) => Object.assign(publicUser(u), { active: !!u.active, locked: !!(u.locked_until && u.locked_until > nowISO()) }));
const listDevices = (db) => db.prepare('SELECT d.*, u.username FROM devices d JOIN users u ON u.id = d.user_id ORDER BY d.created DESC').all();

module.exports = { ROLES, ROLE_AR, MAX_FAILED, LOCK_MIN, hashPass, checkPass, createUser, setPassword, setActive, enableTotp, totpAt, totpCheck, b32enc, b32dec, hotp,
  login, sessionOf, logout, revokeDevice, listUsers, listDevices, userByName, publicUser };
