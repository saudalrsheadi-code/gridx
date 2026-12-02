'use strict';
// أدوات مشتركة: بصمات، تسلسل JSON ثابت الترتيب، وقت
const crypto = require('crypto');
const sha256 = (x) => crypto.createHash('sha256').update(x).digest('hex');
// تسلسل ثابت (مفاتيح مرتبة) للبصمات فقط — لا يُستخدم لتخزين البيانات
function canon(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  return '{' + Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
}
const nowISO = () => new Date().toISOString();
const randId = (n = 16) => crypto.randomBytes(n).toString('base64url');
module.exports = { sha256, canon, nowISO, randId };
