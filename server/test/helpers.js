'use strict';
// أدوات الاختبار المشتركة. كل البيانات هنا تجريبية (من buildSeed) وموسومة كذلك؛ لا بيانات حقيقية.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..', '..'); const SRC = path.join(ROOT, 'src');
let pass = 0, fail = 0; const fails = [];
function ok(name, cond, detail) { if (cond) pass++; else { fail++; fails.push(name); } console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || detail == null ? '' : ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 400))); }
function done(label) { console.log('\n' + label + ': ' + pass + ' passed, ' + fail + ' failed' + (fail ? '\n  ' + fails.join('\n  ') : '')); process.exitCode = fail ? 1 : 0; return { pass, fail }; }
const tmpDir = (p) => fs.mkdtempSync(path.join(process.env.GX_TMP || os.tmpdir(), 'gx-' + (p || 't') + '-'));
const pdf = (label) => Buffer.from('%PDF-1.4\n% GRIDX TEST FILE — ' + label + '\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
// ملف نسخة متصفح (gridx-backup v2) من البيانات التجريبية، مع مرفقات اختبارية مربوطة بسجلات
function demoBackupFile(dir, o) {
  o = o || {};
  const { buildSeed } = require(path.join(SRC, 'seed.js')); const X = require(path.join(SRC, 'exchange.js'));
  const s = buildSeed(); const atts = []; const add = (label) => { const b = pdf(label); const h = sha(b); const id = 'ATT-' + h.slice(0, 24); atts.push({ id, name: label + '.pdf', type: 'application/pdf', size: b.length, sha: h, data: b.toString('base64') }); return { name: label + '.pdf', type: 'application/pdf', size: b.length, sha: h, att: id }; };
  s.expenses.slice(0, 3).forEach((e, i) => { e.receipt = add('receipt-' + (i + 1)); });
  s.expenses[3].docs = [add('doc-a'), add('doc-b')];
  s.expenses[4].receipt = s.expenses[0].receipt; // الملف نفسه لسجلين (يُخزن مرة واحدة)
  if (s.contributions[0]) s.contributions[0].attachment = add('contribution-1');
  const att = o.dropFile ? atts.slice(1) : atts;
  const b = X.buildBackup(s, { role: 'test', app: 'GRIDX test', attachments: att, attachmentsMissing: [] });
  const f = path.join(dir, 'demo-backup.json'); fs.writeFileSync(f, b.text);
  return { file: f, state: s, atts };
}
module.exports = { ROOT, SRC, ok, done, tmpDir, pdf, sha, demoBackupFile };
// فاتورة PDF اختبارية بنص حقيقي داخل تدفق مضغوط (FlateDecode) — مثل ملفات الفواتير الفعلية. بيانات افتراضية.
function invoicePdf(o) {
  const zlib = require('zlib');
  const lines = o.lines || ['TAX INVOICE', 'Vendor: ' + o.vendor, 'VAT No: ' + (o.vatNo || '300000000000003'), 'Invoice No: ' + o.no, 'Invoice Date: ' + o.date, o.desc || 'Diesel fuel', 'Subtotal: ' + o.amount.toFixed(2), 'VAT 15%: ' + o.vat.toFixed(2), 'Total: ' + (o.amount + o.vat).toFixed(2)];
  const content = 'BT /F1 11 Tf 50 780 Td ' + lines.map((l) => '(' + l.replace(/([()\\])/g, '\\$1') + ') Tj T*').join(' ') + ' ET';
  const z = zlib.deflateSync(Buffer.from(content, 'latin1'));
  return Buffer.concat([Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/Contents 4 0 R>>endobj\n4 0 obj<</Length ' + z.length + '/Filter/FlateDecode>>stream\n', 'latin1'), z, Buffer.from('\nendstream endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n', 'latin1')]);
}
module.exports.invoicePdf = invoicePdf;
