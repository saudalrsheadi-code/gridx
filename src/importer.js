/* ============================================================
   GRID X — استيراد البيانات من Excel (منطق مستقل عن الواجهة)
   كل سطر يُنفَّذ عبر عمليات المحرك نفسها التي يستخدمها الإدخال اليدوي،
   فتنطبق عليه قواعد التحقق ومنع الازدواج ذاتها.
   ============================================================ */
(function (root) {
  'use strict';
  const G = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.GX;
  const X = typeof module !== 'undefined' && module.exports ? require('./exchange.js') : root.GXExchange;
  const REF_ROWS = 300; // عدد المعرّفات المعبأة مسبقاً في كل ورقة عمليات

  /* ---------- تعريف الأوراق ---------- */
  const E = (o) => o; // تعداد: النص العربي → القيمة الداخلية
  const ACC_T = E({ 'حساب بنكي': 'bank', 'صندوق نقدي': 'cash', 'عهدة ميدانية': 'custody' });
  const ROLE_T = E({ 'تشغيلي': 'operating', 'رأسمالي': 'capital' });
  const PR_ST = E({ 'نشط': 'active', 'مخطط': 'planned', 'متوقف': 'onhold', 'منتهٍ': 'done', 'منتهي': 'done' });
  const CTR_T = E({ 'رأس مال تأسيسي': 'original', 'زيادة رأس المال': 'capital', 'قرض': 'loan', 'سلفة': 'advance', 'مساهمة عينية': 'in_kind' });
  const EX_ST = E({ 'مسودة': 'draft', 'مرفوع': 'submitted', 'معتمد': 'approved', 'معتمد جزئياً': 'partial', 'معتمد جزئيا': 'partial' });
  const FUND_T = E({ 'المؤسسة': 'company', 'شريك': 'partner' });
  const OB_T = E({ 'رواتب': 'salary', 'موردون': 'supplier', 'تأمين': 'insurance', 'رخص': 'license', 'أخرى': 'other' });
  const METH = ['تحويل بنكي', 'نقداً', 'شيك', 'بطاقة مدى', 'عهدة ميدانية'];

  // [key, header, type, {req, enum, def, hint}]
  const SHEETS = [
    { key: 'accounts', name: 'الحسابات', phase: 'setup', title: 'الحسابات البنكية والصناديق والعهد', cols: [
      ['name', 'اسم الحساب', 'text', { req: 1, hint: 'مثال: الحساب الجاري — بنك ...' }],
      ['type', 'نوع الحساب', 'enum', { req: 1, enum: ACC_T }],
      ['opening', 'الرصيد الافتتاحي', 'num', { def: 0, hint: 'الرصيد في تاريخ بدء استخدام النظام' }]] },
    { key: 'partners', name: 'الشركاء', phase: 'setup', title: 'الشركاء ونسبهم', cols: [
      ['name', 'اسم الشريك', 'text', { req: 1 }],
      ['role', 'الدور', 'enum', { req: 1, enum: ROLE_T, hint: 'شريك تشغيلي واحد فقط' }],
      ['split', 'نسبته من حصة الرأسماليين %', 'num', { hint: 'للرأسماليين فقط؛ مجموعها 100' }]] },
    { key: 'vehicle', name: 'المركبة', phase: 'setup', title: 'بيانات المركبة (سطر واحد)', cols: [
      ['plate', 'رقم اللوحة', 'text', { req: 1 }], ['model', 'النوع', 'text', {}], ['year', 'سنة الصنع', 'num', {}],
      ['odometer', 'قراءة العداد الحالية', 'num', {}], ['insuranceExpiry', 'انتهاء التأمين', 'date', {}],
      ['inspectionExpiry', 'انتهاء الفحص الدوري', 'date', {}], ['registrationExpiry', 'تجديد الاستمارة', 'date', {}],
      ['lastOilOdo', 'آخر تغيير زيت عند (كم)', 'num', {}], ['oilInterval', 'فترة تغيير الزيت (كم)', 'num', { def: 5000 }]] },
    { key: 'technicians', name: 'الفنيون', phase: 'setup', title: 'الفنيون ووثائقهم', cols: [
      ['name', 'الاسم', 'text', { req: 1 }], ['title', 'الوظيفة', 'text', { def: 'فني كهرباء' }], ['empNo', 'الرقم الوظيفي', 'text', {}],
      ['doc1', 'الوثيقة 1', 'text', {}], ['exp1', 'انتهاء الوثيقة 1', 'date', {}],
      ['doc2', 'الوثيقة 2', 'text', {}], ['exp2', 'انتهاء الوثيقة 2', 'date', {}],
      ['doc3', 'الوثيقة 3', 'text', {}], ['exp3', 'انتهاء الوثيقة 3', 'date', {}]] },
    { key: 'projects', name: 'المشاريع', phase: 'setup', title: 'المشاريع والعقود', cols: [
      ['code', 'رمز المشروع', 'text', { req: 1, hint: 'رمز قصير فريد، مثل PRJ-01' }], ['name', 'اسم المشروع', 'text', { req: 1 }],
      ['client', 'العميل', 'text', { def: 'الشركة السعودية للطاقة' }], ['location', 'الموقع', 'text', {}], ['manager', 'مدير المشروع', 'text', {}],
      ['start', 'تاريخ البداية', 'date', {}], ['end', 'تاريخ النهاية المتوقع', 'date', {}],
      ['contractValue', 'قيمة العقد', 'num', { hint: 'فارغ إن لم تُحدد' }], ['budget', 'ميزانية التكاليف', 'num', {}],
      ['status', 'الحالة', 'enum', { enum: PR_ST, def: 'نشط' }]] },
    { key: 'contributions', name: 'مساهمات الشركاء', phase: 'event', pri: 0, title: 'رأس المال والقروض والسلف والمساهمات العينية', cols: [
      ['partner', 'اسم الشريك', 'text', { req: 1, hint: 'كما في ورقة الشركاء' }], ['date', 'التاريخ', 'date', { req: 1 }],
      ['type', 'النوع', 'enum', { req: 1, enum: CTR_T }], ['amount', 'المبلغ', 'num', { req: 1 }],
      ['purpose', 'الغرض', 'text', {}], ['account', 'الحساب المستلِم', 'text', { hint: 'اسم الحساب؛ مطلوب لغير العينية' }],
      ['ref', 'رقم المرجع', 'text', {}], ['dueDate', 'تاريخ الاستحقاق (للقرض)', 'date', {}],
      ['valuation', 'طريقة التقييم (للعينية)', 'text', {}], ['assetDesc', 'وصف الأصل (للعينية)', 'text', { hint: 'العينية لا تُعتمد دون وصف الأصل وطريقة التقييم ورقم المستند المؤيد' }]] },
    { key: 'extracts', name: 'المستخلصات', phase: 'event', pri: 1, title: 'المستخلصات وحالاتها', cols: [
      ['ref', 'رقم المستخلص', 'text', { req: 1, hint: 'رقمكم الداخلي أو رقم العميل؛ يُستخدم للربط بالتحصيلات' }],
      ['project', 'رمز المشروع', 'text', { req: 1 }], ['periodFrom', 'فترة العمل من', 'date', {}], ['periodTo', 'فترة العمل إلى', 'date', {}],
      ['workValue', 'قيمة الأعمال', 'num', { req: 1 }], ['discounts', 'الخصومات', 'num', { def: 0 }], ['deductions', 'الاستقطاعات (غرامات وخصومات العميل)', 'num', { def: 0 }],
      ['retentions', 'الاستبقاء (ضمان محتجز)', 'num', { def: 0, alias: ['الاستقطاعات (محتجزات)'] }], ['retentionRelease', 'تاريخ الإفراج عن الاستبقاء', 'date', {}],
      ['vatRate', 'نسبة الضريبة %', 'num', { def: 15 }], ['status', 'الحالة', 'enum', { req: 1, enum: EX_ST }],
      ['submitDate', 'تاريخ الرفع', 'date', {}], ['approvalDate', 'تاريخ الاعتماد', 'date', {}],
      ['approvedTaxable', 'المبلغ المعتمد قبل الضريبة', 'num', { hint: 'مطلوب عند الاعتماد الجزئي' }], ['dueDate', 'تاريخ الاستحقاق المتوقع', 'date', {}],
      ['vatReason', 'سبب اختلاف الضريبة', 'text', { hint: 'مطلوب إذا كانت نسبة الضريبة صفراً' }]] },
    { key: 'collections', name: 'التحصيلات', phase: 'event', pri: 2, title: 'المبالغ المحصلة من المستخلصات', cols: [
      ['extract', 'رقم المستخلص', 'text', { req: 1 }], ['date', 'تاريخ التحصيل', 'date', { req: 1 }], ['amount', 'المبلغ المحصل', 'num', { req: 1 }],
      ['account', 'الحساب المستلِم', 'text', { req: 1 }], ['method', 'طريقة الدفع', 'text', { def: 'تحويل بنكي' }], ['ref', 'رقم المرجع', 'text', {}]] },
    { key: 'expenses', name: 'المصروفات', phase: 'event', pri: 3, title: 'الفواتير والمصروفات ومدفوعاتها', cols: [
      ['date', 'تاريخ الفاتورة', 'date', { req: 1 }], ['category', 'التصنيف', 'text', { req: 1, hint: 'من ورقة القوائم' }],
      ['desc', 'الوصف', 'text', { req: 1 }], ['vendor', 'المورد', 'text', {}], ['project', 'رمز المشروع', 'text', { hint: 'فارغ = مصروف عام' }],
      ['amount', 'المبلغ قبل الضريبة', 'num', { req: 1 }], ['vat', 'ضريبة القيمة المضافة', 'num', { def: 0, hint: 'فارغ = صفر' }],
      ['docRef', 'رقم الفاتورة', 'text', {}], ['funding', 'من دفعها', 'enum', { enum: FUND_T, def: 'المؤسسة' }],
      ['partner', 'اسم الشريك (إن دفعها شريك)', 'text', {}], ['paid', 'المبلغ المدفوع من المؤسسة', 'num', { def: 0 }],
      ['payDate', 'تاريخ الدفع', 'date', {}], ['payAccount', 'الحساب الذي دُفع منه', 'text', {}], ['payRef', 'مرجع الدفع (حوالة/شيك)', 'text', { hint: 'مطلوب للدفعات 1,000 ريال فأكثر' }],
      ['dueDate', 'تاريخ استحقاق السداد', 'date', {}], ['capex', 'رأسمالي (نعم/لا)', 'bool', { def: false }],
      ['vatReason', 'سبب اختلاف الضريبة', 'text', { hint: 'مطلوب إذا كانت الضريبة أقل من 15% من المبلغ (فاتورة تضم بنوداً معفاة)' }]] },
    { key: 'scheduled', name: 'الالتزامات القادمة', phase: 'event', pri: 4, title: 'رواتب ورسوم وتجديدات لم تصدر فواتيرها', cols: [
      ['name', 'الالتزام', 'text', { req: 1 }], ['kind', 'النوع', 'enum', { enum: OB_T, def: 'أخرى' }], ['party', 'الجهة', 'text', {}],
      ['amount', 'المبلغ', 'num', { req: 1 }], ['dueDate', 'تاريخ الاستحقاق', 'date', { req: 1 }], ['category', 'تصنيف المصروف', 'text', { def: 'مصروفات أخرى' }]] }
  ];
  // كل ورقة عمليات تبدأ بعمود «معرّف العملية»: يمنع استيراد السطر نفسه مرتين ويكشف تعديله بعد استيراده
  SHEETS.filter((d) => d.phase === 'event').forEach((d) => d.cols.unshift(['opRef', 'معرّف العملية', 'ref', { hint: 'معرّف فريد مُعبأ مسبقاً؛ لا تغيّره ولا تنسخه إلى سطر آخر. السطر الذي لا يحمل غير المعرّف يُعدّ فارغاً.' }]));
  const REF = () => ['opRef', 'معرّف العملية', 'ref', { hint: 'معرّف فريد مُعبأ مسبقاً؛ لا تغيّره ولا تنسخه إلى سطر آخر. السطر الذي لا يحمل غير المعرّف يُعدّ فارغاً.' }];
  /* ---------- قوالب الأدوار (المرحلة 2) ---------- */
  // الفني: الوقود والمصروفات الميدانية فقط (البلاغات الميدانية مستبعدة بقرار المالك 2026-10-27)؛ كل سطر يدخل «بانتظار الاعتماد» ولا يُرحَّل إلى الحسابات حتى يعتمده المخوّل (نفس سلوك بوابة الفني)
  const TECH_CATS = ['مستلزمات التشغيل', 'الأدوات والمعدات', 'صيانة المركبات', 'مصروفات أخرى'];
  const TECH_CAT_E = E(Object.fromEntries(TECH_CATS.map((c) => [c, c])));
  const PRIO = E({ 'عادية': 'normal', 'عالية': 'high' });
  const TASK_T = E({ 'صيانة': 'maintenance', 'عطل / طوارئ': 'fault', 'عطل': 'fault', 'تركيب': 'install', 'فحص': 'inspection' });
  const TECH_SHEETS = [
    { key: 'tfuel', name: 'الوقود', phase: 'event', pri: 0, title: 'تعبئة وقود المركبة — تُرسل بانتظار الاعتماد', cols: [REF(),
      ['date', 'التاريخ', 'date', { req: 1 }], ['total', 'المبلغ الإجمالي شامل الضريبة', 'num', { req: 1 }], ['liters', 'الكمية (لتر)', 'num', { req: 1 }],
      ['odometer', 'قراءة العداد (كم)', 'num', { req: 1 }], ['project', 'رمز المشروع', 'text', {}],
      ['docRef', 'رقم الإيصال', 'text', { hint: 'مطلوب للمبالغ 1,000 ريال فأكثر' }], ['notes', 'ملاحظات', 'text', {}]] },
    { key: 'texp', name: 'مصروفات ميدانية', phase: 'event', pri: 1, title: 'مشتريات ميدانية صغيرة — تُرسل بانتظار الاعتماد', cols: [REF(),
      ['date', 'التاريخ', 'date', { req: 1 }], ['category', 'نوع المصروف', 'enum', { req: 1, enum: TECH_CAT_E }], ['desc', 'الوصف', 'text', { req: 1 }],
      ['total', 'المبلغ الإجمالي', 'num', { req: 1 }], ['withVat', 'يشمل ضريبة 15% (نعم/لا)', 'bool', { def: true }], ['project', 'رمز المشروع', 'text', {}],
      ['docRef', 'رقم الإيصال', 'text', { hint: 'مطلوب للمبالغ 1,000 ريال فأكثر' }], ['notes', 'ملاحظات', 'text', {}]] }
  ];
  // الإدارة: بيانات تشغيلية فقط (مشاريع وأوامر عمل) — لا أثر مالي ولا قيود
  const MGMT_TASKS = { key: 'mtasks', name: 'أوامر العمل', phase: 'event', pri: 0, title: 'أوامر العمل والمهام', cols: [REF(),
    ['project', 'رمز المشروع', 'text', { req: 1 }], ['title', 'عنوان أمر العمل', 'text', { req: 1 }], ['type', 'النوع', 'enum', { enum: TASK_T, def: 'صيانة' }],
    ['assignee', 'الفني المسند إليه', 'text', { hint: 'الاسم كما في المنصة؛ فارغ = غير مسند' }], ['date', 'تاريخ الإنشاء', 'date', {}],
    ['due', 'تاريخ الإنجاز المطلوب', 'date', {}], ['priority', 'الأولوية', 'enum', { enum: PRIO, def: 'عادية' }], ['location', 'الموقع', 'text', {}]] };
  const BY_KEY = {}; SHEETS.concat(TECH_SHEETS, [MGMT_TASKS]).forEach((d) => { BY_KEY[d.key] = d; });
  const MGMT_SHEETS = [BY_KEY.projects, MGMT_TASKS];
  const KINDS = {
    accountant: { label: 'المحاسب', defs: SHEETS, file: 'المحاسب' },
    technician: { label: 'الفني', defs: TECH_SHEETS, file: 'الفني' },
    management: { label: 'الإدارة', defs: MGMT_SHEETS, file: 'الإدارة' },
    partner: { label: 'الشريك', defs: [], exportOnly: true, file: 'كشف-شريك' }
  };
  /* ---------- هوية القالب: ورقة مخفية _GRIDX ---------- */
  const META = '_GRIDX';
  const NOT_TEMPLATE = 'لإضافة عمليات جديدة: «تنزيل القالب» ثم عبّئه وارفعه. لتعديل سجلات موجودة: «ملف بيانات للتبادل» ← «تصدير Excel بالبيانات الحالية» ثم ارفع الملف نفسه بعد تعديله.';
  const metaChk = (m) => X.sha256('GRIDX|' + m.kind + '|' + m.tid + '|' + (m.techId || '') + '|' + (m.partnerId || '')).slice(0, 12);
  function metaRows(m) { const o = Object.assign({}, m); o.chk = metaChk(o); return Object.keys(o).map((k) => [k, o[k] == null ? '' : String(o[k])]); }
  function readMeta(wb) {
    const n = Object.keys(wb || {}).find((x) => normH(x) === META);
    if (!n) return { kind: 'accountant', legacy: true };
    const m = {}; (wb[n] || []).forEach((r) => { if (r && r[0] != null && String(r[0]).trim()) m[String(r[0]).trim()] = r[1] == null ? '' : String(r[1]).trim(); });
    if (!m.kind || !m.tid || m.chk !== metaChk(m)) return { kind: m.kind || '', bad: true, raw: m };
    return m;
  }
  const normH = (h) => String(h == null ? '' : h).replace(/\*/g, '').replace(/\s+/g, ' ').trim();

  /* ---------- تحويل القيم ---------- */
  const AR_DIG = '٠١٢٣٤٥٦٧٨٩', FA_DIG = '۰۱۲۳۴۵۶۷۸۹';
  function latin(s) { return String(s).replace(/[٠-٩]/g, (c) => AR_DIG.indexOf(c)).replace(/[۰-۹]/g, (c) => FA_DIG.indexOf(c)).replace(/٫/g, '.').replace(/٬/g, ','); }
  const isEmpty = (v) => v == null || (typeof v === 'string' && v.trim() === '');
  function toNum(v) {
    if (typeof v === 'number') return isFinite(v) ? v : NaN;
    const s = latin(v).replace(/ر\.?س|SAR|ريال|%/gi, '').replace(/[,\s]/g, '').replace(/[−–]/g, '-');
    if (!/^-?\d*\.?\d+$/.test(s)) return NaN;
    return Number(s);
  }
  const pad = (n) => String(n).padStart(2, '0');
  function validYMD(y, m, d) { const dt = new Date(Date.UTC(y, m - 1, d)); return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d && y >= 1990 && y <= 2100; }
  function toDate(v) {
    if (v instanceof Date && !isNaN(v)) return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
    if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 864e5)); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
    const s = latin(v).trim();
    let m = /^(\d{4})[-/.\\](\d{1,2})[-/.\\](\d{1,2})$/.exec(s); // يقبل الشرطة المائلة العكسية \ الشائعة في لوحة المفاتيح العربية
    if (m && validYMD(+m[1], +m[2], +m[3])) return m[1] + '-' + pad(m[2]) + '-' + pad(m[3]);
    m = /^(\d{1,2})[-/.\\](\d{1,2})[-/.\\](\d{4})$/.exec(s);
    if (m && validYMD(+m[3], +m[2], +m[1])) return m[3] + '-' + pad(m[2]) + '-' + pad(m[1]);
    return null;
  }
  function toBool(v) { const s = latin(v).trim().toLowerCase(); if (['نعم', 'yes', 'true', '1', 'y'].includes(s)) return true; if (['لا', 'no', 'false', '0', 'n'].includes(s)) return false; return null; }
  function toEnum(v, map) { const s = String(v).trim(); if (map[s] !== undefined) return map[s]; const vals = Object.values(map); return vals.includes(s) ? s : undefined; }

  /* ---------- قراءة الأوراق ---------- */
  // wb: { 'اسم الورقة': [[الصف الأول = العناوين], [صف], ...] }
  function parse(wb, defs) {
    defs = defs || SHEETS;
    const out = { sheets: {}, unknownSheets: [] };
    const names = Object.keys(wb || {});
    names.forEach((n) => { if (!defs.some((d) => d.name === normH(n)) && !['تعليمات', 'القوائم', META].includes(normH(n))) out.unknownSheets.push(n); });
    defs.forEach((def) => {
      const sheetName = names.find((n) => normH(n) === def.name);
      const res = { present: !!sheetName, rows: [], missing: [], unknown: [], hasRef: false };
      out.sheets[def.key] = res;
      if (!sheetName) return;
      const aoa = wb[sheetName] || [];
      let hi = aoa.findIndex((r) => (r || []).some((c) => !isEmpty(c)));
      if (hi < 0) return;
      const header = (aoa[hi] || []).map(normH);
      const idx = {};
      const colNames = (c) => [c[1]].concat((c[3] && c[3].alias) || []).map(normH);
      def.cols.forEach((c) => { const i = header.findIndex((h) => colNames(c).includes(h)); if (i >= 0) idx[c[0]] = i; });
      header.forEach((h) => { if (h && !def.cols.some((c) => colNames(c).includes(h))) res.unknown.push(h); });
      def.cols.forEach(([k, h, , o]) => { if (o.req && idx[k] == null) res.missing.push(h); });
      res.hasRef = idx.opRef != null;
      for (let r = hi + 1; r < aoa.length; r++) {
        const raw = aoa[r] || [];
        if (!raw.some((c, ci) => ci !== idx.opRef && !isEmpty(c))) continue; // سطر لا يحمل غير المعرّف = فارغ
        const rec = {}, errors = [];
        def.cols.forEach(([k, h, t, o]) => {
          const v = idx[k] == null ? '' : raw[idx[k]];
          if (isEmpty(v)) {
            if (o.req) errors.push('«' + h + '» مطلوب' + (t === 'enum' ? ' (المسموح: ' + Object.keys(o.enum).filter((x, i, a) => a.indexOf(x) === i).join('، ') + ')' : ''));
            if (o.def !== undefined) rec[k] = t === 'enum' ? toEnum(o.def, o.enum) : o.def; else rec[k] = null;
            return;
          }
          if (t === 'num') { const n = toNum(v); if (isNaN(n)) errors.push('«' + h + '» ليس رقماً: ' + v); else if (n < 0) errors.push('«' + h + '» لا يقبل قيمة سالبة'); else rec[k] = G.r2(n); }
          else if (t === 'date') { const d = toDate(v); if (!d) errors.push('«' + h + '» تاريخ غير صالح: ' + v + ' (استخدم 2026-10-25 أو 25/10/2026)'); else rec[k] = d; }
          else if (t === 'ref') { const r0 = latin(v).trim(); if (!X.OPREF_RE.test(r0)) errors.push('«' + h + '» غير صالح: ' + v + ' (6–64 حرفاً لاتينياً أو رقماً)'); else rec[k] = r0; }
          else if (t === 'bool') { const b = toBool(v); if (b === null) errors.push('«' + h + '» يجب أن تكون نعم أو لا'); else rec[k] = b; }
          else if (t === 'enum') { const e = toEnum(v, o.enum); if (e === undefined) errors.push('«' + h + '» قيمة غير معروفة: ' + v + ' — المسموح: ' + Object.keys(o.enum).filter((x, i, a) => a.indexOf(x) === i).join('، ')); else rec[k] = e; }
          else rec[k] = latin(v).trim();
        });
        res.rows.push({ n: r + 1, rec, errors });
      }
    });
    return out;
  }

  /* ---------- البحث عن المراجع ---------- */
  const findAcc = (s, name) => s.accounts.find((a) => a.name.trim() === String(name || '').trim());
  const findPartner = (s, name) => s.partners.find((p) => p.name.trim() === String(name || '').trim());
  const findProject = (s, code) => s.projects.find((p) => p.code.trim().toUpperCase() === String(code || '').trim().toUpperCase());
  const findExtract = (s, ref) => { const r = String(ref || '').trim(); return s.extracts.find((x) => (x.extRef && x.extRef === r) || x.no === r); };

  /* ---------- تنفيذ سطر ---------- */
  const custodyAcc = (s) => { const a = s.accounts.filter((x) => x.active !== false); const m = a.find((x) => x.type === 'custody') || a[0]; return m ? m.id : ''; };
  function applyRow(s, key, rec, ctx, ex) {
    ex = ex || {};
    const run = (st, op, p) => G.run(st, op, p, ctx);
    const fail = (msg) => ({ ok: false, error: msg });
    const projOpt = () => { if (!rec.project) return { id: null }; const pr = findProject(s, rec.project); return pr ? { id: pr.id } : { err: 'المشروع غير موجود: ' + rec.project }; };
    switch (key) {
      /* ----- الفني: طلبات بانتظار الاعتماد (لا قيود ولا أثر نقدي قبل الاعتماد) ----- */
      case 'tfuel':
      case 'texp': {
        const tech = ex.tech; if (!tech) return fail('الفني صاحب القالب غير معروف');
        const pj = projOpt(); if (pj.err) return fail(pj.err);
        if (!(rec.total > 0)) return fail('«المبلغ» يجب أن يكون أكبر من صفر');
        const total = G.r2(rec.total);
        const fuel = key === 'tfuel';
        if (fuel && !(rec.liters > 0)) return fail('«الكمية (لتر)» يجب أن تكون أكبر من صفر');
        if (fuel && !(rec.odometer > 0)) return fail('«قراءة العداد» يجب أن تكون أكبر من صفر');
        const amount = fuel || rec.withVat !== false ? G.r2(total / 1.15) : total;
        if (rec.docRef && s.expenses.some((e) => e.submittedBy === tech.id && (e.docRef || '') === rec.docRef && G.C(e.amount + e.vat) === G.C(total) && !['cancelled', 'rejected'].includes(e.status))) return fail('طلب مطابق (رقم الإيصال والمبلغ) مسجل مسبقاً لهذا الفني (تكرار)');
        const cu = custodyAcc(s);
        const p = { date: rec.date, category: fuel ? 'الوقود' : rec.category, projectId: pj.id, vendor: fuel ? 'محطة وقود' : 'مشتريات ميدانية',
          desc: fuel ? 'تعبئة وقود — المركبة (طلب ميداني — Excel)' : rec.desc, amount, vat: G.r2(total - amount), status: 'pending', submittedBy: tech.id,
          pendingPayment: cu ? { accountId: cu } : null, docRef: rec.docRef || '', notes: [rec.notes, 'مستورد من قالب الفني ' + (ex.tid || '')].filter(Boolean).join(' — ') };
        if (fuel) { p.odometer = rec.odometer; p.liters = rec.liters; }
        return run(s, 'saveExpense', p);
      }
      /* ----- الإدارة: أوامر عمل (تشغيلية، بلا أثر مالي) ----- */
      case 'mtasks': {
        const pr = findProject(s, rec.project); if (!pr) return fail('المشروع غير موجود: ' + rec.project);
        let assignee = null;
        if (rec.assignee) { const tk = s.technicians.find((x) => x.name.trim() === rec.assignee.trim()); if (!tk) return fail('الفني غير موجود: ' + rec.assignee); assignee = tk.id; }
        const d0 = rec.date || G.todayISO();
        if (rec.due && rec.due < d0) return fail('تاريخ الإنجاز المطلوب قبل تاريخ الإنشاء');
        if (s.tasks.some((x) => x.projectId === pr.id && x.title === rec.title && x.date === d0 && x.status !== 'done')) return fail('أمر عمل مطابق مسجل مسبقاً (تكرار)');
        const before = s.tasks.length;
        const r = run(s, 'saveTask', { projectId: pr.id, title: rec.title, type: rec.type || 'maintenance', assignee, due: rec.due || null, priority: rec.priority || 'normal', location: rec.location || '', date: d0 });
        if (r.ok) r.id = (r.state.tasks[before] || {}).id || null;
        return r;
      }
      case 'accounts': {
        if (findAcc(s, rec.name)) return fail('يوجد حساب بالاسم نفسه');
        return run(s, 'saveAccount', { name: rec.name, type: rec.type, opening: rec.opening || 0 });
      }
      case 'partners': {
        if (findPartner(s, rec.name)) return fail('يوجد شريك بالاسم نفسه');
        if (rec.role === 'capital' && (rec.split == null)) return fail('أدخل نسبة الشريك الرأسمالي من حصة الرأسماليين');
        return run(s, 'savePartner', { name: rec.name, role: rec.role, split: rec.split });
      }
      case 'vehicle': {
        const p = { plate: rec.plate };
        ['model', 'year', 'insuranceExpiry', 'inspectionExpiry', 'registrationExpiry', 'oilInterval'].forEach((k) => { if (rec[k] != null && rec[k] !== '') p[k] = rec[k]; });
        if (rec.odometer != null) { p.baseOdo = rec.odometer; }
        if (rec.lastOilOdo != null) p.lastOilOdo = rec.lastOilOdo; else if (rec.odometer != null) p.lastOilOdo = rec.odometer;
        return run(s, 'saveVehicle', p);
      }
      case 'technicians': {
        if (s.technicians.some((t) => t.name.trim() === rec.name)) return fail('يوجد فني بالاسم نفسه');
        const docs = [1, 2, 3].filter((i) => rec['doc' + i]).map((i) => ({ name: rec['doc' + i], expiry: rec['exp' + i] || null }));
        const p = { name: rec.name, title: rec.title || 'فني كهرباء', docs, status: 'active' };
        if (rec.empNo) p.empNo = rec.empNo;
        return run(s, 'saveTechnician', p);
      }
      case 'projects': {
        if (findProject(s, rec.code)) return fail('رمز المشروع مستخدم مسبقاً: ' + rec.code);
        return run(s, 'saveProject', { code: rec.code, name: rec.name, client: rec.client, location: rec.location || '', manager: rec.manager || '', start: rec.start || '', end: rec.end || '', contractValue: rec.contractValue == null ? '' : rec.contractValue, budget: rec.budget == null ? '' : rec.budget, status: rec.status || 'active' });
      }
      case 'contributions': {
        const p = findPartner(s, rec.partner); if (!p) return fail('الشريك غير موجود: ' + rec.partner);
        const original = rec.type === 'original';
        const type = original ? 'capital' : rec.type;
        let accountId = null;
        if (type !== 'in_kind') { const a = findAcc(s, rec.account); if (!a) return fail(rec.account ? 'الحساب غير موجود: ' + rec.account : 'حدد الحساب المستلِم'); accountId = a.id; }
        if (s.contributions.some((k) => k.partnerId === p.id && k.date === rec.date && k.type === type && G.C(k.amount) === G.C(rec.amount) && (k.ref || '') === (rec.ref || '') && k.status !== 'cancelled')) return fail('مساهمة مطابقة مسجلة مسبقاً (تكرار)');
        const purpose = rec.purpose || ({ capital: original ? 'رأس المال التأسيسي' : 'زيادة رأس المال', loan: 'قرض للمؤسسة', advance: 'سلفة مؤقتة', in_kind: 'مساهمة عينية' })[type];
        return run(s, 'addContribution', { partnerId: p.id, date: rec.date, amount: rec.amount, type, purpose, accountId, ref: rec.ref || '', dueDate: rec.dueDate || '', valuation: rec.valuation || '', assetDesc: rec.assetDesc || '', status: ctx.role === 'manager' ? 'approved' : 'draft', original, method: type === 'in_kind' ? 'عيني' : 'تحويل بنكي' });
      }
      case 'extracts': {
        if (findExtract(s, rec.ref)) return fail('رقم المستخلص مسجل مسبقاً: ' + rec.ref);
        const pr = findProject(s, rec.project); if (!pr) return fail('المشروع غير موجود: ' + rec.project);
        const st = rec.status;
        if (st !== 'draft' && !rec.submitDate) return fail('أدخل تاريخ الرفع للمستخلص المرفوع أو المعتمد');
        if ((st === 'approved' || st === 'partial') && !rec.approvalDate) return fail('أدخل تاريخ الاعتماد');
        if (st === 'partial' && rec.approvedTaxable == null) return fail('أدخل المبلغ المعتمد قبل الضريبة للاعتماد الجزئي');
        let r = run(s, 'saveExtract', { projectId: pr.id, periodFrom: rec.periodFrom || '', periodTo: rec.periodTo || '', workValue: rec.workValue, discounts: rec.discounts || 0, deductions: rec.deductions || 0, retentions: rec.retentions || 0, retentionRelease: rec.retentionRelease || '', vatRate: rec.vatRate == null ? 15 : rec.vatRate, vatReason: rec.vatReason || '', dueDate: rec.dueDate || '', extRef: rec.ref, date: rec.submitDate || rec.periodTo || G.todayISO(), notes: 'مستورد — مرجع ' + rec.ref });
        if (!r.ok) return r;
        const id = r.id; let t = r.state;
        if (st !== 'draft') { r = run(t, 'setExtractStatus', { id, status: 'submitted', date: rec.submitDate }); if (!r.ok) return r; t = r.state; }
        if (st === 'approved' || st === 'partial') { r = run(t, 'setExtractStatus', { id, status: st, date: rec.approvalDate, approvedTaxable: rec.approvedTaxable, dueDate: rec.dueDate || '' }); if (!r.ok) return r; t = r.state; }
        return { ok: true, state: t, id };
      }
      case 'collections': {
        const x = findExtract(s, rec.extract); if (!x) return fail('المستخلص غير موجود: ' + rec.extract);
        const a = findAcc(s, rec.account); if (!a) return fail('الحساب غير موجود: ' + rec.account);
        if (s.collections.some((c) => c.extractId === x.id && c.date === rec.date && G.C(c.amount) === G.C(rec.amount) && (c.ref || '') === (rec.ref || ''))) return fail('تحصيل مطابق مسجل مسبقاً (تكرار)');
        return run(s, 'addCollection', { extractId: x.id, date: rec.date, amount: rec.amount, accountId: a.id, method: rec.method || 'تحويل بنكي', ref: rec.ref || '' });
      }
      case 'expenses': {
        if (!s.settings.categories.includes(rec.category)) return fail('التصنيف غير معروف: ' + rec.category + ' — راجع ورقة القوائم');
        let projectId = null;
        if (rec.project) { const pr = findProject(s, rec.project); if (!pr) return fail('المشروع غير موجود: ' + rec.project); projectId = pr.id; }
        const total = G.r2((rec.amount || 0) + (rec.vat || 0));
        const funding = rec.funding || 'company';
        let partnerId = null;
        if (funding === 'partner') {
          const p = findPartner(s, rec.partner); if (!p) return fail(rec.partner ? 'الشريك غير موجود: ' + rec.partner : 'حدد اسم الشريك الذي دفع المصروف');
          partnerId = p.id;
          if (rec.paid > 0) return fail('المصروف الذي دفعه شريك لا يُسجَّل له مبلغ مدفوع من المؤسسة؛ يُرد للشريك من مركز الشركاء');
        }
        if (G.C(rec.paid || 0) > G.C(total)) return fail('المبلغ المدفوع (' + rec.paid + ') أكبر من إجمالي الفاتورة (' + total + ')');
        if (rec.docRef && s.expenses.some((e) => e.docRef === rec.docRef && (e.vendor || '') === (rec.vendor || '') && G.C(e.amount) === G.C(rec.amount) && e.status !== 'cancelled')) return fail('فاتورة مطابقة مسجلة مسبقاً (تكرار): ' + rec.docRef);
        let payAcc = null;
        if (rec.paid > 0) { payAcc = findAcc(s, rec.payAccount); if (!payAcc) return fail(rec.payAccount ? 'حساب الدفع غير موجود: ' + rec.payAccount : 'حدد الحساب الذي دُفع منه'); }
        let r = run(s, 'saveExpense', { date: rec.date, category: rec.category, desc: rec.desc, vendor: rec.vendor || '', projectId, amount: rec.amount, vat: rec.vat || 0, vatReason: rec.vatReason || '', docRef: rec.docRef || '', dueDate: rec.dueDate || '', capex: !!rec.capex, funding, partnerId });
        if (!r.ok) return r;
        if (rec.paid > 0) { const id = r.id; r = run(r.state, 'payExpense', { expenseId: id, amount: rec.paid, date: rec.payDate || rec.date, accountId: payAcc.id, method: 'تحويل بنكي', ref: rec.payRef || '' }); if (!r.ok) return r; }
        return r;
      }
      case 'scheduled': {
        if (s.scheduled.some((o) => o.status === 'open' && o.name === rec.name && o.dueDate === rec.dueDate && G.C(o.amount) === G.C(rec.amount))) return fail('التزام مطابق مسجل مسبقاً (تكرار)');
        const cat = rec.category && s.settings.categories.includes(rec.category) ? rec.category : 'مصروفات أخرى';
        return run(s, 'saveScheduled', { name: rec.name, kind: rec.kind || 'other', party: rec.party || '', amount: rec.amount, dueDate: rec.dueDate, category: cat });
      }
    }
    return fail('ورقة غير معروفة');
  }
  const label = (key, rec) => ({
    accounts: rec.name, partners: rec.name, vehicle: rec.plate, technicians: rec.name, projects: (rec.code || '') + ' — ' + (rec.name || ''),
    contributions: (rec.partner || '') + ' · ' + (rec.amount == null ? '' : rec.amount), extracts: (rec.ref || '') + ' · ' + (rec.project || ''),
    collections: (rec.extract || '') + ' · ' + (rec.amount == null ? '' : rec.amount), expenses: (rec.desc || '') + ' · ' + (rec.amount == null ? '' : rec.amount),
    scheduled: rec.name, tfuel: 'وقود · ' + (rec.total == null ? '' : rec.total) + (rec.liters ? ' · ' + rec.liters + ' لتر' : ''), texp: (rec.desc || '') + ' · ' + (rec.total == null ? '' : rec.total),
    mtasks: (rec.project || '') + ' — ' + (rec.title || '')
  })[key] || '';
  const eventDate = (key, rec) => key === 'extracts' ? (rec.approvalDate || rec.submitDate || rec.periodTo || '9999') : key === 'expenses' ? ((rec.paid > 0 && rec.payDate) || rec.date || '9999') : key === 'scheduled' ? '9999' : (rec.date || '9999');

  /* ---------- تجربة الاستيراد على نسخة (لا تمس البيانات) ----------
     ctx: { role, batchId, file, ts } — كل سطر عمليات يُصنَّف قبل تنفيذه:
     ok = جاهز؛ dup = سبق استيراده بالمحتوى نفسه (يُتخطى بأمان)؛ conflict = المعرّف نفسه ببيانات مختلفة (يُرفض)؛ err = خطأ تحقق */
  function dryRun(state, wb, ctx) {
    ctx = Object.assign({ role: 'manager', batchId: 'PREVIEW', file: '', ts: new Date().toISOString() }, ctx || {});
    const runCtx = { role: ctx.role };
    const meta = readMeta(wb);
    // ملف البيانات للتبادل (تطوير 2026-10-27): معاينة ودمج بالمقارنة مع المنصة ونسخة التصدير
    if (meta.kind === 'data') { const DX = typeof module !== 'undefined' && module.exports ? require('./dataex.js') : root.GXDataEx; return DX.dryRun(state, wb, ctx); }
    const stop = (msg) => ({ state: G.clone(state), results: [], summary: [], warnings: [], fatal: msg, okCount: 0, errCount: 0, dupCount: 0, conflictCount: 0, onlyErr: 0, kind: meta.kind, meta });
    if (meta.bad) return stop('بيانات تعريف القالب (الورقة المخفية «' + META + '») عُدّلت أو تلفت، فلا يمكن التأكد من نوع القالب أو صاحبه. نزّل قالباً جديداً من المنصة.');
    if (meta.kind === 'partner') return stop('هذا ملف كشف حساب شريك للقراءة فقط؛ لا يُستورد منه أي تعديل مالي.');
    if (meta.kind === 'report') return stop('هذا ملف تقرير صُدّر من المنصة للقراءة والطباعة («' + (meta.title || 'تقرير') + '»)، ولا يُستورد. ' + NOT_TEMPLATE);
    const K = KINDS[meta.kind];
    if (!K || K.exportOnly) return stop('نوع قالب غير معروف: ' + meta.kind);
    const ex = { batchId: ctx.batchId, file: ctx.file, ts: ctx.ts, tid: meta.tid || '' };
    if (meta.kind === 'technician') { ex.tech = state.technicians.find((x) => x.id === meta.techId); if (!ex.tech) return stop('الفني صاحب القالب (' + (meta.techName || meta.techId) + ') غير موجود في المنصة.'); }
    const DEFS = K.defs;
    const parsed = parse(wb, DEFS);
    if (meta.legacy && !DEFS.some((d) => parsed.sheets[d.key] && parsed.sheets[d.key].present)) return stop('هذا الملف ليس قالب إدخال من GRID X: لا يحتوي أي ورقة من أوراق القالب' + (parsed.unknownSheets.length ? ' (أوراقه: ' + parsed.unknownSheets.join('، ') + ')' : '') + '. إن كان تقريراً مُصدَّراً من المنصة فهو للقراءة فقط. ' + NOT_TEMPLATE);
    let s = G.clone(state);
    const results = [];
    const push = (key, row, r, kind) => results.push({ sheet: key, sheetName: BY_KEY[key].name, n: row.n, label: label(key, row.rec), ref: row.rec.opRef || '', kind: kind || (r.ok ? 'ok' : 'err'), ok: !!r.ok && (!kind || kind === 'ok'), error: r.ok && (!kind || kind === 'ok') ? '' : r.error });
    DEFS.filter((d) => d.phase === 'setup').forEach((def) => {
      const P = parsed.sheets[def.key];
      if (P.missing.length) { P.rows.forEach((row) => push(def.key, row, { ok: false, error: 'أعمدة مطلوبة غير موجودة في الورقة: ' + P.missing.join('، ') })); return; }
      if (def.key === 'vehicle' && P.rows.length > 1) P.rows.slice(1).forEach((row) => { row.errors.push('النظام يدعم مركبة واحدة حالياً؛ يُستورد السطر الأول فقط'); });
      P.rows.forEach((row) => {
        if (row.errors.length) return push(def.key, row, { ok: false, error: row.errors.join('؛ ') });
        const r = applyRow(s, def.key, row.rec, runCtx, ex); if (r.ok) s = r.state; push(def.key, row, r);
      });
    });
    const events = [];
    const noRefSheets = [];
    DEFS.filter((d) => d.phase === 'event').forEach((def) => {
      const P = parsed.sheets[def.key];
      if (P.rows.length && !P.hasRef && !P.missing.length) noRefSheets.push(def.name);
      P.rows.forEach((row) => {
        if (P.missing.length) return push(def.key, row, { ok: false, error: 'أعمدة مطلوبة غير موجودة في الورقة: ' + P.missing.join('، ') });
        if (row.errors.length) return push(def.key, row, { ok: false, error: row.errors.join('؛ ') });
        if (P.hasRef && !row.rec.opRef) return push(def.key, row, { ok: false, error: '«معرّف العملية» فارغ: أدخل السطر في صف من القالب يحمل معرّفاً، ولا تحذف المعرّف.' });
        events.push({ def, row, hasRef: P.hasRef, date: eventDate(def.key, row.rec) });
      });
    });
    // المعرّف المتكرر داخل الملف: أول ظهور (بترتيب الأوراق والصفوف) هو المعتمد
    const inFile = {};
    const refBlocked = new Set();
    DEFS.forEach((d) => events.filter((ev) => ev.def === d && ev.hasRef).sort((a, b) => a.row.n - b.row.n).forEach((ev) => {
      const ref = ev.row.rec.opRef; const h = X.rowHash(ev.def.key, ev.row.rec); ev.hash = h;
      const f = inFile[ref];
      if (f) { refBlocked.add(ev); ev.kind = f.h === h ? 'dup' : 'conflict'; ev.msg = f.h === h ? 'سطر مكرر داخل الملف: المعرّف ' + ref + ' ورد بالبيانات نفسها في «' + f.sheetName + '» صف ' + f.n + '. يُستورد مرة واحدة.' : 'تعارض داخل الملف: المعرّف ' + ref + ' مستخدم في «' + f.sheetName + '» صف ' + f.n + ' ببيانات مختلفة. صحّح الملف (لا تنسخ المعرّفات بين الصفوف).'; return; }
      inFile[ref] = { h, n: ev.row.n, sheetName: ev.def.name };
    }));
    events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.def.pri - b.def.pri || a.row.n - b.row.n));
    events.forEach((ev) => {
      if (refBlocked.has(ev)) return push(ev.def.key, ev.row, { ok: false, error: ev.msg }, ev.kind);
      if (ev.hasRef) {
        const ref = ev.row.rec.opRef; const p = (s.importRefs || {})[ref];
        if (p) {
          const same = p.h === ev.hash && p.sheet === ev.def.key;
          return push(ev.def.key, ev.row, { ok: false, error: same
            ? 'سبق استيراده في ' + (p.file ? '«' + p.file + '» ' : '') + 'بتاريخ ' + String(p.ts || '').slice(0, 10) + ' (الدفعة ' + p.batch + '). يُتخطى دون تكرار.'
            : 'تعارض: المعرّف ' + ref + ' استُورد سابقاً (' + String(p.ts || '').slice(0, 10) + ') ببيانات مختلفة. لا يُعدَّل السجل المستورد بإعادة الاستيراد؛ صحّحه من صفحته في المنصة (إلغاء بقيد عكسي ثم تسجيل صحيح).' }, same ? 'dup' : 'conflict');
        }
      }
      const r = applyRow(s, ev.def.key, ev.row.rec, runCtx, ex);
      if (r.ok) {
        s = r.state;
        if (ev.hasRef) s.importRefs = Object.assign({}, s.importRefs || {}, { [ev.row.rec.opRef]: { h: ev.hash, sheet: ev.def.key, n: ev.row.n, batch: ctx.batchId, file: ctx.file, ts: ctx.ts, id: r.id || null } });
      }
      push(ev.def.key, ev.row, r);
    });
    // ترتيب النتائج حسب الورقة ثم رقم الصف
    const order = {}; DEFS.forEach((d, i) => { order[d.key] = i; });
    results.sort((a, b) => order[a.sheet] - order[b.sheet] || a.n - b.n);
    const cnt = (key, k) => results.filter((r) => r.sheet === key && r.kind === k).length;
    const summary = DEFS.map((d) => ({ key: d.key, name: d.name, present: parsed.sheets[d.key].present, ok: cnt(d.key, 'ok'), err: cnt(d.key, 'err') + cnt(d.key, 'conflict'), dup: cnt(d.key, 'dup'), conflict: cnt(d.key, 'conflict'), unknown: parsed.sheets[d.key].unknown, missing: parsed.sheets[d.key].missing }));
    const warnings = [];
    if (parsed.unknownSheets.length) warnings.push('أوراق غير معروفة تم تجاهلها: ' + parsed.unknownSheets.join('، '));
    summary.forEach((x) => { if (x.unknown.length) warnings.push('أعمدة غير معروفة في «' + x.name + '» تم تجاهلها: ' + x.unknown.join('، ')); });
    if (noRefSheets.length) warnings.push('أوراق من قالب قديم بلا عمود «معرّف العملية» (' + noRefSheets.join('، ') + '): منع التكرار فيها يعتمد على مطابقة الحقول فقط. نزّل القالب الجديد للاستيراد القادم.');
    const caps = s.partners.filter((p) => p.role === 'capital');
    if (caps.length) { const tot = caps.reduce((a, p) => a + Number(s.settings.capitalSplit[p.id] || 0), 0); if (Math.abs(tot - 100) > 0.001) warnings.push('مجموع نسب الشركاء الرأسماليين ' + tot + '% وليس 100%؛ لن يُعتمد أي توزيع أرباح حتى يُصحح من الإعدادات.'); }
    if (!results.length) warnings.push('لم يُعثر على أي سطر بيانات في الملف. تأكد من استخدام قالب GRIDX وأن البيانات تبدأ تحت صف العناوين.');
    const k = (x) => results.filter((r) => r.kind === x).length;
    const dupCount = k('dup'), conflictCount = k('conflict');
    if (results.length && dupCount === results.length) warnings.push('كل سطور الملف سبق استيرادها؛ لا يوجد جديد.');
    if (meta.kind === 'technician') warnings.unshift('قالب الفني «' + ex.tech.name + '» (الرمز ' + meta.tid + '): كل السطور تدخل «بانتظار الاعتماد» ولا تؤثر في الحسابات أو العهدة حتى يعتمدها المخوّل.');
    if (meta.kind === 'management') warnings.unshift('قالب الإدارة (الرمز ' + meta.tid + '): مشاريع وأوامر عمل فقط، بلا أي أثر مالي.');
    return { state: s, results, summary, warnings, okCount: k('ok'), errCount: k('err') + conflictCount, dupCount, conflictCount, onlyErr: k('err'), kind: meta.kind, meta, kindLabel: K.label, techName: ex.tech ? ex.tech.name : '' };
  }

  /* ---------- قالب Excel ---------- */
  // kind: accountant | technician | management. opts: { techId } للفني. الناتج يُبنى في الواجهة ملفاً حقيقياً (SheetJS)
  function templateSpec(state, tid, kind, opts) {
    const s = state;
    tid = tid || X.templateId();
    kind = kind || 'accountant'; opts = opts || {};
    const K = KINDS[kind];
    if (!K || K.exportOnly) throw new Error('نوع قالب غير صالح للاستيراد: ' + kind);
    const tech = kind === 'technician' ? s.technicians.find((x) => x.id === opts.techId) : null;
    if (kind === 'technician' && !tech) throw new Error('اختر الفني صاحب القالب.');
    const DEFS = K.defs;
    const allRefs = X.refsFor(tid, REF_ROWS * DEFS.filter((d) => d.phase === 'event').length);
    let refAt = 0;
    const accIns = () => [
      ['قالب استيراد بيانات GRIDX'],
      [''],
      ['طريقة الاستخدام'],
      ['1', 'عبّئ الأوراق التي تحتاجها فقط، واترك الباقي فارغاً. لا تغيّر أسماء الأوراق ولا صف العناوين.'],
      ['2', 'الأعمدة المعلّمة بنجمة * مطلوبة. التواريخ بصيغة 2026-10-25 أو 25/10/2026. المبالغ بالريال السعودي بدون رموز.'],
      ['3', 'القيم المسموحة للأعمدة ذات الخيارات موجودة في ورقة «القوائم». اكتبها كما هي حرفياً.'],
      ['4', 'الربط بين الأوراق بالأسماء والرموز: اسم الحساب، اسم الشريك، رمز المشروع، رقم المستخلص. اكتبها متطابقة في كل الأوراق.'],
      ['5', 'ارفع الملف من صفحة «استيراد البيانات». سيعرض النظام معاينة لكل سطر قبل الحفظ، ويحدد الأخطاء والتكرارات.'],
      ['6', 'أوراق العمليات تبدأ بعمود «معرّف العملية» معبأ مسبقاً (رمز هذا القالب: ' + tid + '). اكتب كل عملية في صف يحمل معرّفاً، ولا تغيّر المعرّف ولا تنسخه إلى صف آخر. إعادة رفع الملف نفسه لا تكرر أي عملية، وتعديل سطر بعد استيراده يظهر «تعارضاً» ولا يُطبَّق.'],
      [''],
      ['ترتيب التنفيذ'],
      ['', 'تُنشأ أولاً: الحسابات، ثم الشركاء، ثم المركبة والفنيون، ثم المشاريع.'],
      ['', 'ثم تُنفّذ العمليات المالية حسب تاريخها: مساهمات الشركاء، المستخلصات، التحصيلات، المصروفات ومدفوعاتها، وأخيراً الالتزامات القادمة.'],
      ['', 'أي دفع يتجاوز رصيد الحساب في تاريخه يُرفض، لذلك أدخل الأرصدة الافتتاحية ومساهمات رأس المال بدقة.'],
      [''],
      ['ملاحظات محاسبية'],
      ['', 'المستخلص المعتمد يُثبت إيراداً، ولا يرتفع النقد إلا بتسجيل التحصيل في ورقة التحصيلات.'],
      ['', 'المصروف الذي دفعه شريك من حسابه: اختر «شريك» في عمود «من دفعها» واترك المبلغ المدفوع صفراً. يُثبت مستحق للشريك تلقائياً.'],
      ['', 'القرض من شريك يحتاج تاريخ استحقاق، والمساهمة العينية تحتاج طريقة تقييم.'],
      ['', 'سداد قروض الشركاء ورد مصروفاتهم وصرف الأرباح لا تُستورد من القالب؛ تُسجل من مركز الشركاء حتى ترتبط بالالتزام الصحيح.'],
      [''],
      ['البيانات تُحفظ في هذا المتصفح فقط. صدّر نسخة احتياطية بعد كل استيراد.']
    ];
    const accLists = () => [
      ['تصنيفات المصروفات', s.settings.categories],
      ['نوع الحساب', Object.keys(ACC_T)], ['دور الشريك', Object.keys(ROLE_T)], ['نوع المساهمة', Object.keys(CTR_T)],
      ['حالة المستخلص', ['مسودة', 'مرفوع', 'معتمد', 'معتمد جزئياً']], ['حالة المشروع', ['نشط', 'مخطط', 'متوقف', 'منتهٍ']],
      ['من دفع المصروف', Object.keys(FUND_T)], ['نوع الالتزام', Object.keys(OB_T)], ['طريقة الدفع', METH], ['رأسمالي', ['نعم', 'لا']],
      ['الحسابات الحالية', s.accounts.map((a) => a.name)], ['الشركاء الحاليون', s.partners.map((p) => p.name)], ['المشاريع الحالية', s.projects.map((p) => p.code)]
    ];
    const common = [
      ['', 'لا تغيّر أسماء الأوراق ولا صف العناوين، ولا تحذف الورقة المخفية «' + META + '» (تحدد نوع القالب وصاحبه).'],
      ['', 'اكتب التواريخ بصيغة 2026-10-25 (السنة أولاً) لتجنب اختلاف تفسير اليوم والشهر بين إعدادات Excel، وراجعها في المعاينة. المبالغ أرقام بالريال بلا رموز.'],
      ['', 'كل سطر في صف يحمل «معرّف العملية» المعبأ مسبقاً (رمز القالب: ' + tid + '). لا تغيّر المعرّف ولا تنسخه إلى صف آخر؛ إعادة الإرسال لا تكرر شيئاً، وتعديل سطر بعد استيراده يُرفض «تعارضاً».']
    ];
    const ins = kind === 'accountant' ? accIns() : kind === 'technician' ? [
      ['قالب الفني — ' + tech.name],
      [''], ['طريقة الاستخدام'],
      ['1', 'سجّل في ورقة «الوقود» كل تعبئة: التاريخ، المبلغ شامل الضريبة، اللترات، قراءة العداد، ورقم الإيصال.'],
      ['2', 'سجّل في «مصروفات ميدانية» المشتريات الصغيرة، ونوعها من القائمة في ورقة «القوائم».'],
      ['3', 'أرسل الملف مع صور الإيصالات إلى المحاسب (مجلدك في Drive). المبالغ 1,000 ريال فأكثر تحتاج رقم الإيصال.'],
      [''], ['مهم'],
      ['', 'لا يُرحَّل أي سطر إلى الحسابات أو العهدة عند الاستيراد: الوقود والمصروفات تدخل «بانتظار الاعتماد» ولا تُخصم من العهدة حتى يعتمدها المخوّل.']
    ] : [
      ['قالب الإدارة — المشاريع وأوامر العمل'],
      [''], ['طريقة الاستخدام'],
      ['1', 'ورقة «المشاريع» لإضافة مشاريع جديدة فقط (رمز فريد). المشاريع الموجودة لا تُعدَّل من هنا.'],
      ['2', 'ورقة «أوامر العمل» لإنشاء أوامر عمل لمشاريع موجودة، مع اسم الفني كما في المنصة.'],
      [''], ['مهم'],
      ['', 'هذا القالب تشغيلي فقط: لا مستخلصات ولا مصروفات ولا أي أثر مالي.']
    ];
    const instructions = ins.concat([[''], ['قواعد عامة']], common, [[''], ['البيانات تُحفظ على الجهاز المعتمد فقط. لا يُعد الملف سجلاً رسمياً قبل استيراده ومراجعته.']]);
    const sheets = DEFS.map((d) => ({ name: d.name, title: d.title, headers: d.cols.map(([, h, , o]) => h + (o.req ? ' *' : '')), hints: d.cols.map(([, , , o]) => o.hint || ''), widths: d.cols.map(([, h]) => Math.max(14, Math.min(34, h.length + 6))),
      types: d.cols.map(([, , ty]) => ty),
      rows: d.phase === 'event' ? allRefs.slice(refAt, (refAt += REF_ROWS)).map((r) => [r]) : [] }));
    const lists = kind === 'accountant' ? accLists() : kind === 'technician' ? [
      ['نوع المصروف', TECH_CATS], ['يشمل الضريبة', ['نعم', 'لا']], ['المشاريع الحالية', s.projects.map((p) => p.code)]
    ] : [
      ['حالة المشروع', ['نشط', 'مخطط', 'متوقف', 'منتهٍ']], ['نوع أمر العمل', ['صيانة', 'عطل / طوارئ', 'تركيب', 'فحص']], ['الأولوية', Object.keys(PRIO)],
      ['الفنيون', s.technicians.map((x) => x.name)], ['المشاريع الحالية', s.projects.map((p) => p.code)]
    ];
    const meta = metaRows({ kind, tid, techId: tech ? tech.id : '', techName: tech ? tech.name : '', partnerId: '', created: new Date().toISOString(), app: 'GRIDX v21' });
    return { instructions, sheets, lists, tid, kind, label: K.label, meta, fileName: 'قالب-' + K.file + (tech ? '-' + tech.name.replace(/\s+/g, '-') : '') + '-' + tid + '.xlsx' };
  }

  /* ---------- كشف حساب الشريك: تصدير للقراءة فقط (لا يُستورد) ---------- */
  function partnerExport(state, pid, from, to) {
    const s = state; const p = s.partners.find((x) => x.id === pid);
    if (!p) throw new Error('اختر الشريك.');
    const st = G.partnerStatement(s, pid, from || null, to || null);
    const tid = X.templateId();
    const run = {}; st.cats.forEach((c) => { run[c.cat] = c.opening; });
    const moves = st.entries.map((e) => { run[e.cat] = G.r2((run[e.cat] || 0) + e.amount); return [e.date, e.desc, G.PARTNER_CATS[e.cat] || e.cat, e.ref || e.no || '', G.r2(e.amount), run[e.cat]]; });
    const sum = [['البند', 'الرصيد الافتتاحي', 'زيادات', 'نقص', 'الرصيد الختامي']].concat(st.cats.map((c) => [c.label, c.opening, c.inc, c.dec, c.closing]));
    const info = [
      ['كشف حساب شريك — ' + p.name + ' (للقراءة فقط)'],
      ['الفترة', (from || 'البداية') + ' — ' + (to || G.todayISO())],
      ['تاريخ الإصدار', new Date().toISOString().slice(0, 16).replace('T', ' ')],
      ['رمز الكشف', tid],
      [''],
      ['هذا الكشف تقرير داخلي مُصدَّر من منصة GRID X وليس قائمة مالية معتمدة.'],
      ['لا يُستورد هذا الملف إلى المنصة: أي تعديل فيه لا يغيّر شيئاً، وأي ملاحظة على الأرصدة تُرسل كتابياً إلى المحاسب.'],
      ['الأرصدة: رأس المال حق ملكية؛ القروض والسلف والمصروفات التي دفعها الشريك ديون مستحقة له على المؤسسة؛ الأرباح المعتمدة غير المصروفة مستحقة له.']
    ];
    const meta = metaRows({ kind: 'partner', tid, techId: '', techName: '', partnerId: pid, created: new Date().toISOString(), app: 'GRIDX v21' });
    return { tid, kind: 'partner', meta, fileName: 'كشف-شريك-' + p.name.replace(/\s+/g, '-') + '-' + (to || G.todayISO()) + '-' + tid + '.xlsx',
      sheets: [{ name: 'معلومات', aoa: info, widths: [28, 90] }, { name: 'الملخص', aoa: sum, widths: [34, 18, 18, 18, 18] },
        { name: 'الحركات', aoa: [['التاريخ', 'البيان', 'الفئة', 'المرجع', 'المبلغ', 'رصيد الفئة بعد الحركة']].concat(moves), widths: [14, 50, 30, 18, 16, 20] }],
      totals: st.cats.map((c) => ({ cat: c.cat, closing: c.closing })) };
  }

  /* ---------- مساحة عمل فعلية فارغة ---------- */
  function emptyState(base) {
    const st = G.clone(base.settings);
    st.capitalSplit = {};
    st.reserveRules = { emergency: { pct: 10, base: 'afterLoss' }, expansion: { pct: 10, base: 'afterLoss' }, renewals: { pct: null, base: 'afterLoss' } };
    return {
      meta: { version: 3, demo: false, opsStart: G.todayISO(), createdAt: new Date().toISOString() },
      settings: st, partners: [], accounts: [], projects: [], technicians: [],
      vehicle: { plate: '', model: '', year: '', baseOdo: 0, oilInterval: 5000, lastOilOdo: 0, lastServiceDate: null, lastServiceOdo: null, insuranceExpiry: null, inspectionExpiry: null, registrationExpiry: null, insuranceStatus: '', assignedTo: null },
      reserves: { emergency: { opening: 0, target: 0, justification: '' }, expansion: { opening: 0, target: 0, justification: '' }, renewals: { opening: 0, target: 0, justification: '' }, other: { opening: 0, target: 0, justification: '' } },
      extracts: [], collections: [], expenses: [], payments: [], contributions: [], settlements: [], transfers: [], adjustments: [],
      distributions: [], reserveMoves: [], scheduled: [], tasks: [], maintenance: [], vatSettlements: [], clientAdvances: [],
      log: [{ id: 'LOG-0', ts: new Date().toISOString(), date: G.todayISO(), role: 'system', type: 'نظام', desc: 'بدء مساحة بيانات فعلية', amount: null, status: 'مكتمل' }]
    };
  }

  const api = { SHEETS, TECH_SHEETS, MGMT_SHEETS, KINDS, META, parse, dryRun, templateSpec, partnerExport, readMeta, metaRows, emptyState, toDate, toNum, REF_ROWS, NOT_TEMPLATE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GXImport = api;
})(typeof window !== 'undefined' ? window : globalThis);