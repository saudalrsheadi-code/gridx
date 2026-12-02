'use strict';
// يحمّل محرك الحسابات engine.js كما هو (دون أي تعديل) ويتحقق من بصمته المعتمدة.
// fixedNow: ساعة ثابتة متقدمة حتمياً + عشوائية ببذرة — للاختبارات والمقارنات فقط، لا للتشغيل.
const vm = require('vm'), fs = require('fs'), path = require('path');
const { sha256 } = require('./util');
function approvedHash(srcDir) {
  const f = path.join(srcDir, '..', 'engine.sha256');
  if (!fs.existsSync(f)) return null;
  const m = /^([0-9a-f]{64})\s/.exec(fs.readFileSync(f, 'utf8')); return m ? m[1] : null;
}
function loadEngine(opts) {
  const o = opts || {}; const srcDir = o.srcDir || path.join(__dirname, '..', '..', 'src');
  const file = path.join(srcDir, 'engine.js'); const code = fs.readFileSync(file, 'utf8');
  const sha = sha256(code); const approved = o.approvedSha || approvedHash(srcDir);
  if (!o.allowUnapproved && approved && sha !== approved) throw new Error('بصمة المحرك لا تطابق البصمة المعتمدة: ' + sha);
  const sb = { console, module: { exports: {} } };
  if (o.fixedNow != null) {
    let t = typeof o.fixedNow === 'string' ? Date.parse(o.fixedNow) : Number(o.fixedNow); const RD = Date;
    class FD extends RD { constructor(...a) { if (a.length) super(...a); else { super(t); t += 1; } } static now() { return t++; } }
    sb.Date = FD;
    let x = (o.seed || 7) >>> 0; const M = Object.create(Math);
    M.random = () => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return (x >>> 8) / 16777216; };
    sb.Math = M;
  }
  vm.createContext(sb); vm.runInContext(code, sb, { filename: file });
  const G = sb.module.exports;
  if (!G || typeof G.run !== 'function') throw new Error('تعذّر تحميل المحرك');
  return { G, sha, approved };
}
module.exports = { loadEngine };
