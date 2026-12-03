'use strict';
// سياسة تصنيف مستندات المصروفات وضريبة المدخلات (المرحلة الرابعة — قرار المالك 3 ديسمبر 2026):
//   فاتورة ضريبية مستوفية      ← مصروف + ضريبة مدخلات قابلة للخصم
//   فاتورة ضريبية مبسطة مستوفية ← وفق شروطها (أدناه)؛ تُخصم ضريبتها إن استوفت الشروط
//   إيصال عادي غير ضريبي       ← المبلغ كاملاً مصروفاً، دون ضريبة مدخلات
//   بدون مستند                 ← مصروف غير موثق، المبلغ كاملاً، مع تنبيه المالك والمحاسب
// لا ضريبة مدخلات قابلة للخصم دون مستند مستوفٍ: المحرك يُعطى vat=0 والمبلغ الإجمالي حين لا تُخصم (المحرك نفسه لم يُعدَّل).
// الشروط المطبقة هنا تقنية قابلة للتحقق آلياً؛ الشروط النظامية الكاملة يؤكدها المحاسب الضريبي (انظر docs/07).
const { nowISO } = require('./util');
const audit = require('./audit');

const CLASSES = { tax_invoice: 'فاتورة ضريبية', simplified: 'فاتورة ضريبية مبسطة', receipt: 'إيصال عادي (غير ضريبي)', none: 'بدون مستند' };
// تسميات للعرض فقط (لا يختارها المستخدم): طلب ميداني لم يُصنف بعد، ومصروف مستورد لم يُراجع مستنده
const LABELS = Object.assign({ pending: 'لم يُصنّف بعد', unverified: 'غير محدد (مستورد)' }, CLASSES);
const VAT_ST = { deductible: 'ضريبة مدخلات قابلة للخصم', not_deductible: 'ضريبة غير قابلة للخصم — حُمّلت على المصروف', no_vat: 'لا ضريبة في المستند',
  not_registered: 'المؤسسة غير مسجلة في الضريبة بتاريخ المصروف', pending: 'بانتظار تصنيف المستند', legacy: 'سُجّل قبل تطبيق السياسة', imported: 'مستورد — يحتاج مراجعة المستند' };
const SCHEMA = `CREATE TABLE IF NOT EXISTS expense_class(rec_id TEXT PRIMARY KEY, class TEXT NOT NULL, vat_status TEXT NOT NULL, vat_shown REAL NOT NULL DEFAULT 0,
  vat_deducted REAL NOT NULL DEFAULT 0, vendor_vat_no TEXT, missing TEXT, source TEXT NOT NULL, set_by TEXT, set_at TEXT NOT NULL);`;
const validVatNo = (v) => /^3\d{13}3$/.test(String(v || '').replace(/\s/g, ''));
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const TAG = /\s*\[المستند: [^\]]*\]$/;

function init(db) { db.exec(SCHEMA); }
function get(db, id) { return db.prepare('SELECT * FROM expense_class WHERE rec_id = ?').get(id) || null; }
function all(db) { const m = {}; db.prepare('SELECT * FROM expense_class').all().forEach((r) => { m[r.rec_id] = r; }); return m; }
function record(db, recId, c, who, source) {
  db.prepare(`INSERT INTO expense_class(rec_id, class, vat_status, vat_shown, vat_deducted, vendor_vat_no, missing, source, set_by, set_at) VALUES (?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(rec_id) DO UPDATE SET class = excluded.class, vat_status = excluded.vat_status, vat_shown = excluded.vat_shown, vat_deducted = excluded.vat_deducted,
    vendor_vat_no = excluded.vendor_vat_no, missing = excluded.missing, source = excluded.source, set_by = excluded.set_by, set_at = excluded.set_at`)
    .run(recId, c.cls, c.status, r2(c.vatShown), r2(c.vatDeducted), c.vatNo || null, c.missing && c.missing.length ? JSON.stringify(c.missing) : null, source, who || null, nowISO());
  audit.append(db, { action: 'expense.class', actor: who || 'system', target: recId, detail: { class: c.cls, vat: c.status, shown: r2(c.vatShown), deducted: r2(c.vatDeducted), missing: c.missing || [] } });
}
// الشروط الآلية لكل نوع
function conditions(cls, o) {
  const miss = [];
  if (cls === 'tax_invoice' || cls === 'simplified') {
    if (!validVatNo(o.vatNo)) miss.push('الرقم الضريبي للمورد (15 رقماً يبدأ وينتهي بـ 3)');
    if (!o.hasDoc) miss.push('صورة أو ملف الفاتورة مرفقاً');
    if (!o.date) miss.push('تاريخ الفاتورة');
    if (cls === 'tax_invoice' && !o.ref) miss.push('رقم الفاتورة');
  }
  return miss;
}
// يطبق السياسة على حمولة saveExpense قبل المحرك. يعيد { payload, cls, status, ... } أو { error, field }
// o = { docClass, vendorVatNo, hasDoc, vatRegistered }
function apply(payload, o) {
  const p = Object.assign({}, payload); delete p.docClass; delete p.vendorVatNo;
  const amount = r2(p.amount), vat = r2(p.vat || 0); const total = r2(amount + vat);
  let cls = o.docClass || null;
  if (cls && !CLASSES[cls]) return { error: 'نوع المستند غير معروف.', field: 'docClass' };
  if (!cls) {
    if (vat > 0) return { error: 'حدّد نوع المستند (فاتورة ضريبية، مبسطة، إيصال عادي، بدون مستند). ضريبة المدخلات لا تُخصم إلا بفاتورة ضريبية مستوفية.', field: 'docClass' };
    cls = o.hasDoc ? 'receipt' : 'none';
  }
  const vatNo = String(o.vendorVatNo || '').replace(/\s/g, '');
  const missing = conditions(cls, { vatNo, hasDoc: o.hasDoc, date: p.date, ref: p.docRef && String(p.docRef).trim() && !/^صورة مرفقة$/.test(String(p.docRef).trim()) });
  let status, vatDeducted = 0, vatShown = vat;
  if ((cls === 'tax_invoice' || cls === 'simplified') && vat > 0) {
    if (missing.length) return { error: CLASSES[cls] + ' لا تُخصم ضريبتها دون: ' + missing.join('، ') + '. أكمل الناقص، أو اختر «إيصال عادي» ليُسجَّل المبلغ كاملاً مصروفاً دون خصم الضريبة.', field: missing[0].startsWith('الرقم الضريبي') ? 'vendorVatNo' : 'docClass', missing };
    if (o.vatRegistered === false) { status = 'not_registered'; p.amount = total; p.vat = 0; }
    else { status = 'deductible'; vatDeducted = vat; }
  } else if (vat > 0) { status = 'not_deductible'; p.amount = total; p.vat = 0; delete p.vatReason; }
  else status = cls === 'none' ? 'not_deductible' : 'no_vat';
  if (cls === 'none' && vat === 0) vatShown = 0;
  const tag = ' [المستند: ' + CLASSES[cls] + '؛ الضريبة: ' + VAT_ST[status] + (status === 'not_deductible' && vatShown > 0 ? ' (' + vatShown.toFixed(2) + ' ر.س)' : '') + ']';
  p.notes = String(p.notes || '').replace(TAG, '') + tag;
  return { payload: p, cls, status, vatShown, vatDeducted, vatNo: vatNo || null, missing: cls === 'tax_invoice' || cls === 'simplified' ? missing : [], converted: p.amount !== amount };
}
const msgOf = (c) => c.converted ? ' سُجّل المبلغ كاملاً (' + r2(c.payload.amount).toFixed(2) + ') مصروفاً لأن المستند «' + CLASSES[c.cls] + '» لا يسمح بخصم الضريبة.' : c.cls === 'none' ? ' تنبيه: مصروف غير موثق.' : '';
module.exports = { CLASSES, LABELS, VAT_ST, init, get, all, record, apply, conditions, validVatNo, msgOf };
