'use strict';
// المرحلة الثانية — أساس «المدير المالي الذكي»: استقبال المستندات ← استخراج ← اقتراح ← اعتماد بشري ← تسجيل بالمحرك.
// قاعدة ثابتة: لا يُسجَّل أي قيد مالي من الاقتراح وحده. التسجيل يتم فقط من مسار الاعتماد البشري (المالك أو المحاسب)،
// عبر عملية المحرك نفسها في الخادم، ويُسجَّل في التدقيق ما اقترحه النظام وما غيّره المعتمد.
// كل حقل يحمل مصدره: extracted (من المستند) / suggested (استنتاج النظام) / user (أدخله أو صححه إنسان).
// مزوّد الاستخراج قابل للاستبدال: مزوّد «القواعد» المحلي يعمل الآن (نص PDF)، ومزوّد ذكاء اصطناعي خارجي يُضاف لاحقاً بالواجهة نفسها.
const zlib = require('zlib');
const { nowISO, sha256 } = require('./util');
const audit = require('./audit');

/* ---------------- الجداول ---------------- */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS fin_docs(id TEXT PRIMARY KEY, sha TEXT NOT NULL, att_id TEXT NOT NULL, name TEXT, type TEXT, size INTEGER,
  status TEXT NOT NULL CHECK(status IN ('received','extracted','suggested','posted','rejected')),
  doc_kind TEXT, kind_conf REAL, fields TEXT NOT NULL DEFAULT '{}', suggestion TEXT, checks TEXT NOT NULL DEFAULT '[]', provider TEXT,
  source_role TEXT, received_by TEXT, received_at TEXT NOT NULL, reviewed_by TEXT, reviewed_at TEXT, review_note TEXT,
  posted_op TEXT, posted_coll TEXT, posted_rec_id TEXT, posted_key TEXT, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS fin_docs_sha ON fin_docs(sha);
CREATE TABLE IF NOT EXISTS fin_doc_events(id INTEGER PRIMARY KEY, doc_id TEXT NOT NULL, ts TEXT NOT NULL, actor TEXT, action TEXT NOT NULL, detail TEXT);
CREATE TRIGGER IF NOT EXISTS fin_doc_events_no_update BEFORE UPDATE ON fin_doc_events BEGIN SELECT RAISE(ABORT, 'fin_doc_events: append-only'); END;
CREATE TRIGGER IF NOT EXISTS fin_doc_events_no_delete BEFORE DELETE ON fin_doc_events BEGIN SELECT RAISE(ABORT, 'fin_doc_events: append-only'); END;
CREATE TRIGGER IF NOT EXISTS fin_docs_no_delete BEFORE DELETE ON fin_docs BEGIN SELECT RAISE(ABORT, 'fin_docs: no delete'); END;
`;
function init(db) { db.exec(SCHEMA); }

/* ---------------- مزوّدو الاستخراج ---------------- */
// نص PDF: تدفقات FlateDecode تُفك، ثم تُجمع النصوص من عوامل Tj/TJ، مع النص الخام للملفات غير المضغوطة
function pdfText(buf) {
  const raw = buf.toString('latin1'); const parts = [];
  const re = /<<([^]*?)>>\s*stream\r?\n([^]*?)\r?\nendstream/g; let m;
  while ((m = re.exec(raw))) {
    let body = Buffer.from(m[2], 'latin1');
    if (/\/FlateDecode/.test(m[1])) { try { body = zlib.inflateSync(body); } catch (e) { continue; } }
    const s = body.toString('latin1'); const strs = [];
    s.replace(/\((?:\\.|[^\\)])*\)\s*Tj|\[(?:[^\]]*)\]\s*TJ|T\*|Td|TD|'/g, (x) => { if (/^\(/.test(x) || /^\[/.test(x)) { const xs = x.match(/\((?:\\.|[^\\)])*\)/g) || []; strs.push(xs.map((y) => y.slice(1, -1).replace(/\\([()\\])/g, '$1')).join('')); } else strs.push('\n'); return x; });
    parts.push(strs.join(''));
  }
  const text = parts.join('\n') + '\n' + raw.replace(/[^\x09\x0a\x0d\x20-\x7e]/g, ' ');
  try { return Buffer.from(text, 'latin1').toString('utf8'); } catch (e) { return text; }
}
const NUM = '([0-9][0-9,]*\\.?[0-9]{0,2})';
const num = (x) => (x == null ? null : Number(String(x).replace(/,/g, '')));
function find(text, res) { for (const re of res) { const m = re.exec(text); if (m) return m; } return null; }
function parseFields(text) {
  const F = {}; const set = (k, v, conf, how) => { if (v != null && v !== '' && !(typeof v === 'number' && !isFinite(v))) F[k] = { value: v, conf, source: 'extracted', how }; };
  const t = text.replace(/ /g, ' ');
  let m = find(t, [/(?:invoice\s*(?:no|number|#)|رقم\s*الفاتورة)\s*[:#.]?\s*([A-Za-z0-9][A-Za-z0-9\-\/]{1,30})/i]); if (m) set('invoiceNo', m[1], 0.9, 'رقم الفاتورة');
  m = find(t, [/(?:reference|ref\.?\s*no|transfer\s*(?:no|ref)|المرجع|رقم\s*الحوالة)\s*[:#]?\s*([A-Za-z0-9][A-Za-z0-9\-\/]{2,30})/i]); if (m) set('reference', m[1], 0.85, 'المرجع');
  m = find(t, [/(?:invoice\s*date|date|التاريخ|تاريخ\s*الفاتورة)\s*[:]?\s*(\d{4}-\d{2}-\d{2})/i, /(\d{4}-\d{2}-\d{2})/]); if (m) set('date', m[1], /date|تاريخ/i.test(m[0]) ? 0.9 : 0.6, 'التاريخ');
  else { m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(t); if (m) set('date', m[3] + '-' + m[2] + '-' + m[1], 0.5, 'تاريخ بصيغة يوم/شهر/سنة'); }
  m = find(t, [/(?:vat\s*(?:no|number|reg(?:istration)?\s*no)|الرقم\s*الضريبي)\s*[:#]?\s*(3\d{13}3)/i, /\b(3\d{13}3)\b/]); if (m) set('vatNo', m[1], /vat|ضريبي/i.test(m[0]) ? 0.95 : 0.7, 'الرقم الضريبي');
  m = find(t, [/(?:vendor|seller|supplier|اسم\s*المورد|المورد|البائع)\s*[:]\s*([^\n:]{2,60})/i]); if (m) set('vendor', m[1].trim().replace(/\s+/g, ' '), 0.85, 'اسم المورد');
  m = find(t, [new RegExp('(?:sub\\s*-?total|amount\\s*before\\s*vat|المبلغ\\s*قبل\\s*الضريبة|الإجمالي\\s*قبل\\s*الضريبة)\\s*[:]?\\s*(?:SAR|ر\\.س)?\\s*' + NUM, 'i')]); if (m) set('amount', num(m[1]), 0.9, 'المبلغ قبل الضريبة');
  m = find(t, [new RegExp('(?:vat\\s*(?:15\\s*%|amount)?|ضريبة\\s*القيمة\\s*المضافة|الضريبة)\\s*(?:\\(?15\\s*%\\)?)?\\s*[:]\\s*(?:SAR|ر\\.س)?\\s*' + NUM, 'i')]); if (m) set('vat', num(m[1]), 0.85, 'الضريبة');
  const tots = []; const reT = new RegExp('(?:^|[^a-z])(?:grand\\s*total|total\\s*(?:due|amount)?|الإجمالي\\s*شامل\\s*الضريبة|الإجمالي|المجموع)\\s*[:]?\\s*(?:SAR|ر\\.س)?\\s*' + NUM, 'gi'); let mt;
  while ((mt = reT.exec(t))) { if (!/sub/i.test(t.slice(Math.max(0, mt.index - 4), mt.index + 4)) && !/قبل/.test(t.slice(mt.index, mt.index + 30))) tots.push(num(mt[1])); }
  if (tots.length) set('total', tots[tots.length - 1], 0.85, 'الإجمالي');
  // استكمال واتساق: الإجمالي = المبلغ + الضريبة
  const a = F.amount && F.amount.value, v = F.vat && F.vat.value, T = F.total && F.total.value;
  if (a == null && T != null && v != null) F.amount = { value: Math.round((T - v) * 100) / 100, conf: 0.6, source: 'suggested', how: 'الإجمالي − الضريبة' };
  if (v == null && T != null && a != null) F.vat = { value: Math.round((T - a) * 100) / 100, conf: 0.6, source: 'suggested', how: 'الإجمالي − المبلغ' };
  if (T == null && a != null && v != null) F.total = { value: Math.round((a + v) * 100) / 100, conf: 0.6, source: 'suggested', how: 'المبلغ + الضريبة' };
  return F;
}
function kindOf(text, F) {
  const t = text.toLowerCase();
  if (/saudi electricity|الشركة السعودية للكهرباء|payment advice|إشعار\s*(?:دفع|سداد)|remittance/i.test(text)) return { kind: 'payment_advice', conf: 0.8, label: 'إشعار دفع من العميل (إيراد)' };
  if (/credit note|إشعار\s*دائن/i.test(text)) return { kind: 'credit_note', conf: 0.8, label: 'إشعار دائن' };
  if (/transfer confirmation|outgoing transfer|beneficiary|debit advice|إشعار\s*حوالة|حوالة\s*صادرة|المستفيد/i.test(text)) return { kind: 'transfer_notice', conf: 0.75, label: 'إشعار حوالة صادرة (سداد لمورد)' };
  if (/tax invoice|فاتورة\s*ضريبية/i.test(text) || (F.vatNo && F.vat)) return { kind: 'tax_invoice', conf: /tax invoice|فاتورة\s*ضريبية/i.test(text) ? 0.9 : 0.7, label: 'فاتورة ضريبية من مورد (مصروف)' };
  if (/receipt|إيصال|سند\s*قبض/i.test(t)) return { kind: 'receipt', conf: 0.7, label: 'إيصال (مصروف)' };
  if (/invoice|فاتورة/i.test(t) || F.total) return { kind: 'simplified_invoice', conf: 0.6, label: 'فاتورة مبسطة (مصروف)' };
  return { kind: 'unknown', conf: 0, label: 'غير معروف' };
}
const PROVIDERS = {
  rules: {
    name: 'rules', label: 'قواعد محلية (بلا ذكاء اصطناعي)',
    extract(buf, meta) {
      if (/pdf/.test(meta.type || '')) { const text = pdfText(buf); const fields = parseFields(text); return { text: text.slice(0, 20000), fields, kind: kindOf(text, fields) }; }
      // الصور تحتاج قراءة ضوئية (OCR) أو مزوّد ذكاء اصطناعي؛ غير متاح محلياً: تُعرض للإدخال اليدوي
      return { text: '', fields: {}, kind: { kind: 'unknown', conf: 0, label: 'صورة — تحتاج إدخالاً يدوياً' }, needsManual: true };
    }
  }
};
// مزوّد خارجي: يُسجَّل لاحقاً بنفس الواجهة extract(buf, meta) → { text, fields, kind }. لا يُفعَّل إلا بإعداد صريح من المالك.
function registerProvider(name, impl) { PROVIDERS[name] = impl; }
function provider(cfg) { const n = (cfg && cfg.finmgr && cfg.finmgr.provider) || 'rules'; return PROVIDERS[n] || PROVIDERS.rules; }

/* ---------------- الاقتراح ---------------- */
const norm = (x) => String(x || '').toLowerCase().replace(/[\sً-ٟ.،,\-_]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const KEYWORDS = [[/fuel|diesel|petrol|gasoline|وقود|ديزل|بنزين|محطة/i, 'الوقود'], [/oil change|tyre|tire|maintenance|workshop|صيانة|زيت|إطار|ورشة/i, 'صيانة المركبات'],
  [/tool|equipment|meter|أدوات|معدات|جهاز/i, 'الأدوات والمعدات'], [/telecom|internet|mobile|اتصالات|إنترنت|جوال/i, 'الاتصالات والإنترنت'], [/cable|wire|terminal|gloves|كابل|أسلاك|نهايات|قفازات|مستلزمات/i, 'مستلزمات التشغيل'],
  [/rent|إيجار/i, 'إيجارات'], [/insurance|تأمين/i, 'التأمين'], [/licen[cs]e|renewal|رخصة|تجديد/i, 'الرخص والتجديدات']];
function suggest(G, s, F, kind, text, ctx) {
  const v = (k) => (F[k] ? F[k].value : null);
  const reasons = []; const dims = {}; const cats = (s.settings && s.settings.categories) || [];
  if (kind.kind === 'payment_advice') {
    // إيراد: تحصيل على مستخلص مفتوح بالمبلغ نفسه (المتبقي للتحصيل)
    const amt = v('total') || v('amount');
    const open = (s.extracts || []).map((x) => ({ x, c: G.extractCalc(s, x) })).filter((o) => o.c.collectLimit > 0.005);
    const hit = amt ? open.filter((o) => Math.abs(o.c.collectLimit - amt) < 0.01 || Math.abs((o.c.dueNow || 0) - amt) < 0.01) : [];
    if (hit.length === 1) reasons.push('المبلغ يطابق المتبقي للتحصيل في ' + hit[0].x.no + '.'); else if (hit.length > 1) reasons.push('المبلغ يطابق أكثر من مستخلص؛ اختر المستخلص.'); else reasons.push('لم يُعثر على مستخلص بالمتبقي نفسه؛ اختر المستخلص يدوياً (التحصيل الجزئي مسموح).');
    const accs = (s.accounts || []).filter((a) => a.type === 'bank' && a.active !== false);
    return { op: 'addCollection', payload: { extractId: hit.length === 1 ? hit[0].x.id : '', date: v('date') || G.todayISO(), amount: amt || '', accountId: accs[0] ? accs[0].id : '', method: 'تحويل بنكي', ref: v('reference') || v('invoiceNo') || '', notes: 'من مستند وارد' }, dims, reasons, label: 'تسجيل تحصيل من العميل' };
  }
  if (kind.kind === 'transfer_notice') {
    // سداد: مطابقة الحوالة مع الفواتير غير المسددة (المبلغ، رقم الفاتورة في نص الحوالة، اسم المستفيد)
    const amt = v('total') || v('amount'); const matches = matchBills(G, s, amt, text);
    const top = matches[0]; const sure = top && top.score >= 60 && (!matches[1] || matches[1].score < top.score);
    if (sure) reasons.push('الحوالة تطابق ' + top.no + ' (' + top.why.join('، ') + ').'); else if (matches.length) reasons.push('أكثر من فاتورة محتملة؛ اختر الفاتورة.'); else reasons.push('لا فاتورة غير مسددة تطابق المبلغ؛ راجع الحوالة.');
    const accs = (s.accounts || []).filter((a) => a.type === 'bank' && a.active !== false);
    return { op: 'payExpense', payload: { expenseId: sure ? top.id : '', amount: amt || '', date: v('date') || G.todayISO(), accountId: accs[0] ? accs[0].id : '', method: 'تحويل بنكي', ref: v('reference') || '' }, dims, reasons, matches: matches.slice(0, 5), label: 'سداد فاتورة مورد بحوالة' };
  }
  // مصروف: التصنيف من ذاكرة المورد (سجل المصروفات المعتمدة) ثم من الكلمات
  let category = null, projectId = '';
  const vn = norm(v('vendor'));
  if (vn) {
    const prev = (s.expenses || []).filter((e) => e.status === 'approved' && norm(e.vendor) === vn);
    if (prev.length) {
      const cnt = {}; prev.forEach((e) => { cnt[e.category] = (cnt[e.category] || 0) + 1; });
      category = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
      reasons.push('التصنيف من تعامل سابق مع المورد نفسه (' + prev.length + ' مصروف).');
      const lastP = prev.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).find((e) => e.projectId); if (lastP && cnt[category] === prev.length) { projectId = lastP.projectId; reasons.push('المشروع من آخر فاتورة للمورد؛ راجعه.'); }
    }
  }
  if (!category) { const hay = text + ' ' + (v('vendor') || ''); const k = KEYWORDS.find(([re, c]) => re.test(hay) && cats.includes(c)); if (k) { category = k[1]; reasons.push('التصنيف من كلمات في المستند.'); } }
  if (!category) reasons.push('لم يُحدَّد التصنيف؛ اختره قبل الاعتماد.');
  if (category === 'الوقود' || category === 'صيانة المركبات') { dims.vehicle = (s.vehicle && s.vehicle.id) || 'V1'; reasons.push('رُبط بالمركبة لأنه وقود أو صيانة.'); }
  if (ctx && ctx.techId) { dims.technician = ctx.techId; reasons.push('رفعه الفني ' + ctx.techId + '؛ يُنسب إليه.'); }
  const amount = v('amount'), vat = v('vat');
  const payload = { date: v('date') || G.todayISO(), category: category || '', projectId, vendor: v('vendor') || '', desc: (v('vendor') ? 'فاتورة ' + v('vendor') : 'مستند وارد') + (v('invoiceNo') ? ' رقم ' + v('invoiceNo') : ''),
    amount: amount != null ? amount : '', vat: vat != null ? vat : '', docRef: v('invoiceNo') || '', funding: 'company', payNow: false, dueDate: '', notes: 'من مستند وارد', receipt: null,
    // المرحلة الرابعة: نوع المستند والرقم الضريبي للمورد (يحددان خصم ضريبة المدخلات؛ يراجعهما الإنسان)
    docClass: { tax_invoice: 'tax_invoice', simplified_invoice: 'simplified', receipt: 'receipt' }[kind.kind] || '', vendorVatNo: v('vatNo') || '' };
  if (!payload.docClass) reasons.push('نوع المستند غير واضح؛ حدده (فاتورة ضريبية أو مبسطة أو إيصال) قبل الاعتماد.');
  return { op: 'saveExpense', payload, dims, reasons, label: kind.kind === 'credit_note' ? 'إشعار دائن — يحتاج معالجة يدوية' : 'تسجيل مصروف / فاتورة' };
}

// مطابقة مبلغ ونص مع الفواتير غير المسددة (للحوالات الصادرة). النقاط: المبلغ = المتبقي 60، = الإجمالي 40، رقم الفاتورة في النص 30، اسم المورد 20
function matchBills(G, s, amt, text) {
  const hay = norm(text);
  return (s.expenses || []).filter((e) => e.status === 'approved' && e.funding !== 'partner').map((e) => ({ e, c: G.expenseCalc(s, e) })).filter((o) => o.c.remaining > 0.005).map(({ e, c }) => {
    let score = 0; const why = [];
    if (amt && Math.abs(c.remaining - amt) < 0.01) { score += 60; why.push('المبلغ يساوي المتبقي'); } else if (amt && Math.abs(G.r2(e.amount + e.vat) - amt) < 0.01) { score += 40; why.push('المبلغ يساوي إجمالي الفاتورة'); } else if (amt && amt < c.remaining) { score += 5; why.push('سداد جزئي محتمل'); }
    if (e.docRef && norm(e.docRef).length >= 3 && hay.includes(norm(e.docRef))) { score += 30; why.push('رقم الفاتورة في الحوالة'); }
    if (e.vendor && norm(e.vendor).length >= 4 && hay.includes(norm(e.vendor))) { score += 20; why.push('اسم المورد'); }
    return { id: e.id, no: e.no, vendor: e.vendor, docRef: e.docRef, remaining: c.remaining, date: e.date, score, why };
  }).filter((m) => m.score >= 20).sort((a, b) => b.score - a.score);
}

/* ---------------- الفحوص ---------------- */
function checks(G, db, s, doc, sug, F) {
  const out = []; const add = (sev, code, text) => out.push({ sev, code, text });
  const p = sug ? sug.payload : {}; const v = (k) => (F[k] ? F[k].value : null);
  // تكرار: الملف نفسه
  const sameFile = db.prepare("SELECT id, status FROM fin_docs WHERE sha = ? AND id <> ? AND status <> 'rejected'").all(doc.sha, doc.id);
  if (sameFile.length) add('error', 'dup_file', 'الملف نفسه وارد سابقاً (' + sameFile.map((x) => x.id).join('، ') + ').');
  const linked = db.prepare('SELECT coll, rec_id FROM doc_files WHERE sha = ?').all(doc.sha);
  if (linked.length) add('error', 'dup_attached', 'الملف نفسه مرفق بسجل مسجل: ' + linked.map((x) => x.rec_id).join('، ') + '.');
  if (sug && sug.op === 'saveExpense') {
    const nref = norm(p.docRef); const nv = norm(p.vendor);
    if (nref && nv) { const hit = (s.expenses || []).find((e) => !['cancelled', 'rejected'].includes(e.status) && norm(e.docRef) === nref && norm(e.vendor) === nv); if (hit) add('error', 'dup_invoice', 'رقم الفاتورة نفسه للمورد نفسه مسجل في ' + hit.no + '.'); }
    if (p.amount !== '' && p.date) { const sim = G.similarExpense(s, Object.assign({}, p, { amount: Number(p.amount) || 0, vat: Number(p.vat) || 0 })); if (sim) add('warn', 'dup_similar', 'مصروف مشابه (التاريخ والمبلغ والمورد): ' + sim.no + '.'); }
    // الضريبة
    const a = Number(p.amount), t = Number(p.vat);
    if (p.amount !== '' && p.vat !== '' && isFinite(a) && isFinite(t)) {
      const reg = G.vatRegAt(s, p.date || G.todayISO()); const rate = s.settings.vatRate == null || s.settings.vatRate === '' ? 15 : Number(s.settings.vatRate);
      const exp = Math.round(a * rate) / 100;
      if (t > 0 && Math.abs(t - exp) > Math.max(0.1, exp * 0.002)) add('warn', 'vat_rate', 'الضريبة ' + t.toFixed(2) + ' لا تساوي ' + rate + '% من المبلغ (' + exp.toFixed(2) + ').');
      if (t > 0 && !v('vatNo')) add('warn', 'vat_no', 'المستند فيه ضريبة ولا يظهر رقم ضريبي للمورد؛ الضريبة قد لا تكون قابلة للاسترداد.');
      if (t > 0 && !reg) add('info', 'vat_unreg', 'المؤسسة غير مسجلة ضريبياً في هذا التاريخ؛ الضريبة تُعامل جزءاً من التكلفة حسب إعداد المحرك.');
    }
    if (F.total && F.amount && F.vat && Math.abs(F.total.value - F.amount.value - F.vat.value) > 0.01) add('error', 'sum', 'الإجمالي في المستند لا يساوي المبلغ + الضريبة.');
    // مبلغ غير معتاد: أكبر من 3 أضعاف وسيط التصنيف
    if (p.category && isFinite(a) && a > 0) { const xs = (s.expenses || []).filter((e) => e.status === 'approved' && e.category === p.category).map((e) => e.amount).sort((x, y) => x - y);
      if (xs.length >= 3) { const med = xs[Math.floor(xs.length / 2)]; if (a > med * 3) add('warn', 'unusual', 'المبلغ أكبر من 3 أضعاف المعتاد لتصنيف «' + p.category + '» (الوسيط ' + med.toFixed(2) + ').'); } }
    if (!p.category) add('error', 'no_category', 'التصنيف غير محدد.');
    if (p.amount === '' || !(Number(p.amount) > 0)) add('error', 'no_amount', 'المبلغ غير مقروء؛ أدخله من المستند.');
  }
  if (sug && sug.op === 'saveExpense') {
    if (!p.projectId) add('warn', 'no_project', 'المصروف غير مرتبط بمشروع؛ يُحسب مصروفاً عاماً. اربطه إن كان لمشروع.');
    if (!p.docClass) add('warn', 'no_class', 'حدّد نوع المستند؛ يحدد خصم ضريبة المدخلات.');
    else if (['tax_invoice', 'simplified'].includes(p.docClass) && Number(p.vat) > 0 && !/^3\d{13}3$/.test(String(p.vendorVatNo || ''))) add('error', 'vat_cond', 'ضريبة المدخلات لا تُخصم دون الرقم الضريبي الصحيح للمورد. أدخله أو اختر «إيصال عادي».');
    else if (['receipt', 'none'].includes(p.docClass) && Number(p.vat) > 0) add('info', 'vat_nd', 'الضريبة في هذا المستند لا تُخصم: يُسجَّل المبلغ كاملاً مصروفاً.');
  }
  if (sug && sug.op === 'payExpense') {
    if (!p.expenseId) add('error', 'no_bill', 'اختر الفاتورة التي تسددها الحوالة.');
    else { const e = (s.expenses || []).find((x) => x.id === p.expenseId); const c = e && G.expenseCalc(s, e); if (!c) add('error', 'no_bill', 'الفاتورة غير موجودة.'); else if (Number(p.amount) > c.remaining + 0.005) add('error', 'over_pay', 'مبلغ الحوالة أكبر من المتبقي على الفاتورة (' + c.remaining.toFixed(2) + ').'); }
    if (!(Number(p.amount) > 0)) add('error', 'no_amount', 'المبلغ غير مقروء؛ أدخله من المستند.');
  }
  try { if (p.date && require('./close').closedSet(db).has(String(p.date).slice(0, 7))) add('error', 'closed', 'تاريخ المستند في شهر مقفل؛ سجّله بتاريخ في فترة مفتوحة واذكر التاريخ الأصلي في الملاحظات.'); } catch (e) { /* */ }
  if (sug && sug.op === 'addCollection') { if (!p.extractId) add('error', 'no_extract', 'اختر المستخلص الذي يخصه التحصيل.'); if (!(Number(p.amount) > 0)) add('error', 'no_amount', 'المبلغ غير مقروء؛ أدخله من المستند.'); }
  if (p.date) {
    if (p.date > G.todayISO()) add('error', 'future', 'تاريخ المستند في المستقبل (' + p.date + ').');
    const L = G.lockedBy(s, p.date); if (L) add('warn', 'locked', 'التاريخ داخل فترة وُزّعت أرباحها (' + L.no + '): التسجيل يحتاج اعتماد المدير العام وسبباً.');
    if (G.daysBetween(p.date, G.todayISO()) > 90) add('info', 'old', 'المستند أقدم من 90 يوماً.');
  } else add('error', 'no_date', 'التاريخ غير مقروء؛ أدخله من المستند.');
  return out;
}

/* ---------------- دورة المستند ---------------- */
const row2doc = (r) => r && Object.assign({}, r, { fields: JSON.parse(r.fields || '{}'), suggestion: r.suggestion ? JSON.parse(r.suggestion) : null, checks: JSON.parse(r.checks || '[]') });
function event(db, id, actor, action, detail) { db.prepare('INSERT INTO fin_doc_events(doc_id, ts, actor, action, detail) VALUES (?,?,?,?,?)').run(id, nowISO(), actor || null, action, detail ? JSON.stringify(detail) : null); }
function get(db, id) { return row2doc(db.prepare('SELECT * FROM fin_docs WHERE id = ?').get(String(id || ''))); }
function list(db, status) {
  const rows = status ? db.prepare('SELECT * FROM fin_docs WHERE status = ? ORDER BY received_at DESC LIMIT 300').all(status) : db.prepare('SELECT * FROM fin_docs ORDER BY received_at DESC LIMIT 300').all();
  return rows.map(row2doc);
}
// استقبال + استخراج + اقتراح + فحوص (لا يغيّر أي سجل مالي)
function intake(ctx, file, who) {
  const { db, files, G, cfg } = ctx; const s = ctx.state();
  const f = files.byAtt(file.att); if (!f) throw Object.assign(new Error('الملف غير مرفوع إلى الخادم.'), { code: 400 });
  const id = 'DOC-' + Date.now().toString(36).toUpperCase() + '-' + sha256(f.sha + Math.random()).slice(0, 6).toUpperCase();
  const prov = provider(cfg); let ex;
  try { ex = prov.extract(files.get(f.sha).buf, { type: f.type, name: f.name }); } catch (e) { ex = { text: '', fields: {}, kind: { kind: 'unknown', conf: 0, label: 'تعذّر الاستخراج' }, error: e.message }; }
  const doc = { id, sha: f.sha, att_id: f.att_id, name: f.name, type: f.type, size: f.size };
  const sug = suggest(G, s, ex.fields, ex.kind, ex.text || '', { techId: who.techId || null });
  sug.payload.receipt = sug.op === 'saveExpense' ? { name: f.name, type: f.type, size: f.size, sha: f.sha, att: f.att_id } : undefined;
  const ck = checks(G, db, s, doc, sug, ex.fields);
  if (ex.needsManual) ck.unshift({ sev: 'info', code: 'manual', text: 'صورة: القراءة الآلية غير متاحة بالمزوّد المحلي. أدخل الحقول من الصورة، أو فعّل مزوّد قراءة لاحقاً.' });
  const status = Object.keys(ex.fields).length ? 'suggested' : 'extracted';
  const t = nowISO();
  db.prepare('INSERT INTO fin_docs(id, sha, att_id, name, type, size, status, doc_kind, kind_conf, fields, suggestion, checks, provider, source_role, received_by, received_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(id, f.sha, f.att_id, f.name, f.type, f.size, status, ex.kind.kind, ex.kind.conf, JSON.stringify(ex.fields), JSON.stringify(Object.assign(sug, { kindLabel: ex.kind.label })), JSON.stringify(ck), prov.name, who.role, who.username, t, t);
  event(db, id, who.username, 'received', { file: f.name, sha: f.sha, provider: prov.name, kind: ex.kind.kind });
  event(db, id, 'system', status, { fields: Object.keys(ex.fields), checks: ck.map((c) => c.code) });
  audit.append(db, { action: 'doc.intake', actor: who.username, role: who.role, target: id, detail: { sha: f.sha, kind: ex.kind.kind, status, op: sug.op } });
  return get(db, id);
}
// تصحيح الحقول أو الاقتراح من إنسان (يبقى مقترحاً — لا تسجيل)
function update(ctx, id, edits, who) {
  const { db, G } = ctx; const s = ctx.state(); const d = get(db, id);
  if (!d) return { ok: false, error: 'المستند غير موجود.' };
  if (d.status === 'posted' || d.status === 'rejected') return { ok: false, error: 'المستند مغلق (' + (d.status === 'posted' ? 'مسجل' : 'مرفوض') + ').' };
  const sug = d.suggestion || { op: 'saveExpense', payload: {}, dims: {}, reasons: [] };
  const changed = {};
  // الإجمالي حقل من المستند (لا يدخل في عملية المحرك): يصححه المراجع إن قُرئ خطأ أو صحح المورد فاتورته (المرحلة الثالثة)
  if (edits.payload && edits.payload.total != null) { const tv = Math.round(Number(edits.payload.total) * 100) / 100; if (!(tv > 0)) return { ok: false, error: 'الإجمالي غير صالح.' }; if (!d.fields.total || d.fields.total.value !== tv) changed.total = { from: d.fields.total ? d.fields.total.value : null, to: tv }; }
  Object.keys(edits.payload || {}).forEach((k) => { if (['receipt', 'total'].includes(k)) return; if (JSON.stringify(sug.payload[k]) !== JSON.stringify(edits.payload[k])) { changed[k] = { from: sug.payload[k], to: edits.payload[k] }; sug.payload[k] = edits.payload[k]; } });
  if (edits.dims) Object.keys(edits.dims).forEach((k) => { if (sug.dims[k] !== edits.dims[k]) { changed['dim.' + k] = { from: sug.dims[k], to: edits.dims[k] }; sug.dims[k] = edits.dims[k]; } });
  if (edits.op && edits.op !== sug.op && ['saveExpense', 'addCollection', 'payExpense'].includes(edits.op)) { changed.op = { from: sug.op, to: edits.op }; sug.op = edits.op; }
  // الحقول التي صححها إنسان تُعلَّم بمصدرها
  const F = d.fields; const map = { amount: 'amount', vat: 'vat', date: 'date', vendor: 'vendor', docRef: 'invoiceNo', total: 'total' };
  Object.keys(changed).forEach((k) => { if (map[k]) F[map[k]] = { value: changed[k].to, conf: 1, source: 'user', how: 'صححه ' + who.username }; });
  const ck = checks(G, db, s, d, sug, F);
  db.prepare("UPDATE fin_docs SET suggestion = ?, fields = ?, checks = ?, status = 'suggested', updated_at = ? WHERE id = ?").run(JSON.stringify(sug), JSON.stringify(F), JSON.stringify(ck), nowISO(), id);
  event(db, id, who.username, 'edited', changed);
  return { ok: true, doc: get(db, id), changed };
}
function reject(ctx, id, reason, who) {
  const { db } = ctx; const d = get(db, id);
  if (!d) return { ok: false, error: 'المستند غير موجود.' };
  if (d.status === 'posted') return { ok: false, error: 'المستند مسجل؛ يُصحح بالإلغاء أو القيد العكسي من سجله.' };
  if (String(reason || '').trim().length < 3) return { ok: false, error: 'اكتب سبب الرفض.' };
  db.prepare("UPDATE fin_docs SET status = 'rejected', reviewed_by = ?, reviewed_at = ?, review_note = ?, updated_at = ? WHERE id = ?").run(who.username, nowISO(), String(reason).trim(), nowISO(), id);
  event(db, id, who.username, 'rejected', { reason });
  audit.append(db, { action: 'doc.reject', actor: who.username, role: who.role, target: id, reason: String(reason).trim() });
  return { ok: true, doc: get(db, id) };
}
// الاعتماد البشري: يبني طلب عملية المحرك من الاقتراح بعد المراجعة. التسجيل نفسه في server.js عبر ledger.submit
function approvalRequest(ctx, id, who, ack) {
  const { db } = ctx; const d = get(db, id);
  if (!d) return { ok: false, error: 'المستند غير موجود.' };
  if (d.status === 'posted') return { ok: false, error: 'المستند مسجل مسبقاً.' };
  if (d.status === 'rejected') return { ok: false, error: 'المستند مرفوض.' };
  const errs = (d.checks || []).filter((c) => c.sev === 'error');
  const hard = errs.filter((c) => !['dup_similar'].includes(c.code));
  if (hard.length && !(ack && String(ack.reason || '').trim().length >= 5 && hard.every((c) => /^dup_/.test(c.code)))) return { ok: false, error: 'لا يُعتمد قبل معالجة: ' + hard.map((c) => c.text).join(' '), checks: hard };
  const sug = d.suggestion; const payload = Object.assign({}, sug.payload);
  if (sug.op === 'saveExpense') { payload.amount = Number(payload.amount); payload.vat = Number(payload.vat) || 0; if (hard.length) { payload.dupConfirm = true; payload.dupReason = String(ack.reason).trim(); } }
  // التحصيل يحتفظ برقم المرجع فقط: إن لم يُقرأ من المستند يُستخدم رقم المستند الوارد المحفوظ في الخادم (يربط السند بملفه)
  if (sug.op === 'addCollection') { payload.amount = Number(payload.amount); if (!String(payload.ref || '').trim()) payload.ref = d.id; payload.attachment = { name: d.name, type: d.type, size: d.size, sha: d.sha, att: d.att_id }; }
  // السداد بحوالة: المرجع من الحوالة أو رقم المستند، والحوالة مرفقة بسند الصرف
  if (sug.op === 'payExpense') { payload.amount = Number(payload.amount); if (!String(payload.ref || '').trim()) payload.ref = d.id; payload.attachment = { name: d.name, type: d.type, size: d.size, sha: d.sha, att: d.att_id }; }
  delete payload.receiptRef;
  return { ok: true, doc: d, op: sug.op, payload, dims: sug.dims || {}, key: 'doc-approve:' + d.id };
}
function markPosted(db, id, who, op, coll, recId, key) {
  // داخل معاملة القيد نفسها: إن سُجّل المستند من جهاز آخر في اللحظة نفسها يُلغى هذا القيد كله (لا ازدواج)
  const r = db.prepare("UPDATE fin_docs SET status = 'posted', reviewed_by = ?, reviewed_at = ?, posted_op = ?, posted_coll = ?, posted_rec_id = ?, posted_key = ?, updated_at = ? WHERE id = ? AND status NOT IN ('posted', 'rejected')").run(who.username, nowISO(), op, coll, recId, key, nowISO(), id);
  if (!r.changes) { const e = new Error('المستند سُجّل أو رُفض من جهاز آخر. حدّث الصفحة.'); e.code = 'DOC_CLOSED'; throw e; }
  event(db, id, who.username, 'posted', { op, coll, recId });
}
function events(db, id) { return db.prepare('SELECT ts, actor, action, detail FROM fin_doc_events WHERE doc_id = ? ORDER BY id').all(id).map((e) => Object.assign(e, { detail: e.detail ? JSON.parse(e.detail) : null })); }
module.exports = { matchBills, init, intake, update, reject, approvalRequest, markPosted, get, list, events, pdfText, parseFields, kindOf, suggest, checks, registerProvider, PROVIDERS };
