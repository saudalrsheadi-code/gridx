/* ============================================================
   GRID X — ملف بيانات للتبادل مع الموظفين (تطوير 2026-10-27)
   تصدير السجلات الحالية بمعرّفاتها الثابتة إلى Excel، ثم استيراد الملف المعدَّل ومقارنته بالمنصة وبنسخة التصدير،
   وتصنيف كل سطر قبل أي تغيير، ثم الدمج عبر عمليات المحرك نفسها (فتنطبق قواعد التحقق والاعتماد والصلاحيات).
   مبادئ: لا حذف بسبب غياب سطر، ولا معرّف جديد لسجل قائم، ولا اعتماد مالي من ملف، ولا استبدال صامت عند التعارض.
   ============================================================ */
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const G = NODE ? require('./engine.js') : root.GX;
  const X = NODE ? require('./exchange.js') : root.GXExchange;
  const I = NODE ? require('./importer.js') : root.GXImport;
  const FORMAT = 'gridx-data-exchange', VERSION = 1;
  const NEW_ROWS = 100;              // أسطر فارغة بمعرّفات جاهزة لإضافة سجلات جديدة في كل ورقة قابلة للإضافة
  const KEEP_EXPORTS = 8;            // عدد نسخ التصدير المحفوظة في المنصة لمقارنة التعارض
  const RO = ' (للاطلاع)';           // لاحقة عنوان العمود المحمي

  /* ---------- القوائم ---------- */
  const EXP_ST = { pending: 'بانتظار الاعتماد', approved: 'معتمد', cancelled: 'ملغى', rejected: 'مرفوض' };
  const CTR_ST = { draft: 'مسودة — بانتظار الاعتماد', approved: 'معتمد', cancelled: 'ملغى' };
  const CTR_T = { capital: 'زيادة رأس المال', loan: 'قرض', advance: 'سلفة', in_kind: 'مساهمة عينية', expense_paid: 'مصروف دفعه الشريك' };
  const PR_ST = { active: 'نشط', planned: 'مخطط', onhold: 'متوقف', done: 'منتهٍ' };
  const TASK_T = { maintenance: 'صيانة', fault: 'عطل / طوارئ', install: 'تركيب', inspection: 'فحص' };
  const TASK_ST = { open: 'مفتوحة', progress: 'قيد التنفيذ', done: 'منجزة' };
  const PRIO = { normal: 'عادية', high: 'عالية' };
  const TECH_ST = { active: 'على رأس العمل', leave: 'إجازة', inactive: 'منتهي الخدمة' };
  const OB_K = { salary: 'رواتب', supplier: 'موردون', insurance: 'تأمين', license: 'رخص', other: 'أخرى' };
  const OB_ST = { open: 'مفتوح', converted: 'حُوِّل إلى فاتورة', cancelled: 'ملغى' };
  const TECH_CATS = ['مستلزمات التشغيل', 'الأدوات والمعدات', 'صيانة المركبات', 'الوقود', 'مصروفات أخرى'];

  /* ---------- أدوات ---------- */
  const r2 = G.r2;
  const prCode = (s, id) => { const p = s.projects.find((x) => x.id === id); return p ? p.code : ''; };
  const prId = (s, code) => { const c = String(code || '').trim().toUpperCase(); const p = s.projects.find((x) => x.code.trim().toUpperCase() === c); return p ? p.id : null; };
  const nm = (list, id) => { const x = (list || []).find((y) => y.id === id); return x ? x.name : ''; };
  const byName = (list, n) => (list || []).find((y) => String(y.name).trim() === String(n || '').trim()) || null;
  const attName = (a) => (a && a.name) || '';
  const canonV = (t, v) => {
    if (t === 'num') return v === '' || v == null || !isFinite(Number(v)) ? null : r2(v);
    if (t === 'bool') return !!v;
    return v == null ? '' : String(v).trim();
  };
  const hashVals = (vals) => X.sha256('GXROW|' + X.canon(vals)).slice(0, 20);
  // بصمة السطر بقيم مُوحَّدة لحقول القسم (دون عمود المرفق الجديد)
  const hashRow = (D, v) => { const o = {}; D.fields.forEach(([fk, , t, op]) => { if (!op.file) o[fk] = canonV(t, v[fk]); }); return hashVals(o); };
  const same = (t, a, b) => canonV(t, a) === canonV(t, b);

  /* ---------- تعريف الأقسام ----------
     الحقل: [المفتاح، العنوان، النوع، {ro: محمي دائماً، req: مطلوب عند الإضافة، list: قيم القائمة (عرض→داخلي)}]
     editable(s, rec, cx): الحقول القابلة للتعديل الآن لهذا السجل لهذا المستلم، مع سبب حماية الباقي */
  const SECTIONS = [
    { key: 'expenses', coll: 'expenses', name: 'المصروفات', title: 'الفواتير والمصروفات — التعديل للطلبات بانتظار الاعتماد فقط', addCat: 'approval',
      fields: [['no', 'رقم الفاتورة في المنصة', 'text', { ro: 1 }], ['status', 'الحالة', 'enum', { ro: 1, list: EXP_ST }],
        ['date', 'تاريخ الفاتورة', 'date', { req: 1 }], ['category', 'التصنيف', 'text', { req: 1 }], ['desc', 'الوصف', 'text', { req: 1 }],
        ['vendor', 'المورد أو المستفيد', 'text', {}], ['project', 'رمز المشروع', 'text', {}],
        ['amount', 'المبلغ قبل الضريبة', 'num', { req: 1 }], ['vat', 'ضريبة القيمة المضافة', 'num', {}], ['vatReason', 'سبب اختلاف الضريبة', 'text', {}],
        ['docRef', 'رقم فاتورة المورد', 'text', {}], ['dueDate', 'تاريخ استحقاق السداد', 'date', {}], ['capex', 'رأسمالي (نعم/لا)', 'bool', {}], ['notes', 'ملاحظات', 'text', {}],
        ['funding', 'من دفعها', 'text', { ro: 1 }], ['paid', 'المدفوع', 'num', { ro: 1 }], ['remaining', 'المتبقي', 'num', { ro: 1 }],
        ['attachment', 'المرفقات الحالية', 'text', { ro: 1 }], ['newFile', 'مرفق جديد (اسم الملف في الحزمة)', 'text', { file: 1 }]],
      scope: (s, e, cx) => cx.recipient !== 'technician' || e.submittedBy === cx.techId,
      read(s, e) {
        const c = G.expenseCalc(s, e);
        return { no: e.no, status: e.status, date: e.date, category: e.category, desc: e.desc, vendor: e.vendor || '', project: prCode(s, e.projectId), amount: e.amount, vat: e.vat, vatReason: e.vatReason || '',
          docRef: e.docRef || '', dueDate: e.dueDate || '', capex: !!e.capex, notes: e.notes || '', funding: e.funding === 'partner' ? 'شريك: ' + nm(s.partners, e.partnerId) : 'المؤسسة',
          paid: c.paid, remaining: c.remaining, attachment: [e.receipt].concat(e.docs || []).filter(Boolean).map(attName).join('، '), newFile: '' };
      },
      editable(s, e, cx) {
        if (cx.recipient === 'technician') return { keys: ['newFile'], why: 'الفني يرسل طلبات جديدة ومرفقات فقط؛ تعديل الطلب يتم من المحاسب' };
        if (e.status !== 'pending') return { keys: ['newFile'], why: e.status === 'approved' ? 'الفاتورة معتمدة: لا تُعدَّل قيمها؛ التصحيح بإلغائها بقيد عكسي ثم تسجيلها صحيحة من المنصة' : 'الفاتورة ' + EXP_ST[e.status] };
        if (e.funding === 'partner') return { keys: ['newFile'], why: 'مصروف دفعه شريك: يُعدَّل من المنصة بإلغائه وإعادة تسجيله' };
        if (G.expenseCalc(s, e).paid > 0) return { keys: ['newFile'], why: 'سُجّلت عليه مدفوعات' };
        return { keys: ['date', 'category', 'desc', 'vendor', 'project', 'amount', 'vat', 'vatReason', 'docRef', 'dueDate', 'capex', 'notes', 'newFile'], why: '' };
      },
      apply(s, e, v, cx) {
        const pid = v.project ? prId(s, v.project) : null; if (v.project && !pid) return { ok: false, error: 'المشروع غير موجود: ' + v.project };
        if (!s.settings.categories.includes(v.category)) return { ok: false, error: 'التصنيف غير معروف: ' + v.category };
        return cx.run(s, 'saveExpense', { id: e.id, date: v.date, category: v.category, projectId: pid, vendor: v.vendor, desc: v.desc, amount: v.amount, vat: v.vat || 0, vatReason: v.vatReason,
          dueDate: v.dueDate || '', capex: !!v.capex, docRef: v.docRef, notes: v.notes, receipt: e.receipt });
      },
      canAdd: (cx) => true,
      create(s, v, cx) {
        if (!s.settings.categories.includes(v.category)) return { ok: false, error: 'التصنيف غير معروف: ' + v.category + ' — راجع ورقة القوائم' };
        if (cx.recipient === 'technician' && !TECH_CATS.includes(v.category)) return { ok: false, error: 'تصنيف غير متاح للفني: ' + v.category };
        const pid = v.project ? prId(s, v.project) : null; if (v.project && !pid) return { ok: false, error: 'المشروع غير موجود: ' + v.project };
        const p = { date: v.date, category: v.category, projectId: pid, vendor: v.vendor || '', desc: v.desc, amount: v.amount, vat: v.vat || 0, vatReason: v.vatReason || '', docRef: v.docRef || '',
          dueDate: v.dueDate || '', capex: !!v.capex, notes: [v.notes, 'مستورد من ملف البيانات ' + cx.fileId].filter(Boolean).join(' — '), status: 'pending', receipt: v._att || null };
        if (cx.recipient === 'technician') { p.submittedBy = cx.techId; const cu = s.accounts.find((a) => a.type === 'custody' && a.active !== false); if (cu) p.pendingPayment = { accountId: cu.id }; }
        return cx.run(s, 'saveExpense', p);
      },
      label: (v) => (v.desc || '') + ' · ' + (v.amount == null ? '' : v.amount) },

    { key: 'extracts', coll: 'extracts', name: 'المستخلصات', title: 'المستخلصات — قيمها تُعدَّل قبل الاعتماد فقط', addCat: 'approval', recipients: ['accountant'],
      fields: [['no', 'رقم المستخلص في المنصة', 'text', { ro: 1 }], ['status', 'الحالة', 'enum', { ro: 1, list: G.EXTRACT_STATUS }], ['extRef', 'المرجع لدى العميل', 'text', { req: 1, roExisting: 1 }],
        ['project', 'رمز المشروع', 'text', { req: 1 }], ['periodFrom', 'فترة العمل من', 'date', {}], ['periodTo', 'فترة العمل إلى', 'date', {}],
        ['workValue', 'قيمة الأعمال', 'num', { req: 1 }], ['discounts', 'الخصومات', 'num', {}], ['deductions', 'الاستقطاعات', 'num', {}], ['retentions', 'الاستبقاء', 'num', {}],
        ['retentionRelease', 'تاريخ الإفراج عن الاستبقاء', 'date', {}], ['vatRate', 'نسبة الضريبة %', 'num', {}], ['vatReason', 'سبب اختلاف الضريبة', 'text', {}],
        ['dueDate', 'تاريخ الاستحقاق المتوقع', 'date', {}], ['notes', 'ملاحظات', 'text', {}],
        ['approvedTaxable', 'المعتمد قبل الضريبة', 'num', { ro: 1 }], ['collected', 'المحصّل', 'num', { ro: 1 }]],
      scope: () => true,
      read(s, x) {
        const c = G.extractCalc(s, x);
        return { no: x.no, status: x.status, extRef: x.extRef || '', project: prCode(s, x.projectId), periodFrom: x.periodFrom || '', periodTo: x.periodTo || '', workValue: x.workValue, discounts: x.discounts || 0,
          deductions: x.deductions || 0, retentions: x.retentions || 0, retentionRelease: x.retentionRelease || '', vatRate: x.vatRate == null ? 15 : x.vatRate, vatReason: x.vatReason || '', dueDate: x.dueDate || '',
          notes: x.notes || '', approvedTaxable: c.approvedTaxable, collected: c.collected };
      },
      editable(s, x) {
        if (['draft', 'review', 'submitted'].includes(x.status)) return { keys: ['project', 'periodFrom', 'periodTo', 'workValue', 'discounts', 'deductions', 'retentions', 'retentionRelease', 'vatRate', 'vatReason', 'dueDate', 'notes'], why: '' };
        if (G.APPROVED_SET.includes(x.status)) return { keys: ['notes', 'retentionRelease'], why: 'المستخلص معتمد: قيمه المالية مقفلة؛ تُعدَّل الملاحظات وتاريخ الإفراج عن الاستبقاء فقط' };
        return { keys: [], why: 'المستخلص ' + (G.EXTRACT_STATUS[x.status] || x.status) };
      },
      apply(s, x, v, cx) {
        if (!['draft', 'review', 'submitted'].includes(x.status)) return cx.run(s, 'saveExtract', { id: x.id, notes: v.notes, retentionRelease: v.retentionRelease || null });
        const pid = prId(s, v.project); if (!pid) return { ok: false, error: 'المشروع غير موجود: ' + v.project };
        return cx.run(s, 'saveExtract', { id: x.id, projectId: pid, periodFrom: v.periodFrom, periodTo: v.periodTo, workValue: v.workValue, discounts: v.discounts || 0, deductions: v.deductions || 0,
          retentions: v.retentions || 0, retentionRelease: v.retentionRelease || null, vatRate: v.vatRate == null ? '' : v.vatRate, vatReason: v.vatReason, dueDate: v.dueDate || null, notes: v.notes });
      },
      canAdd: (cx) => cx.recipient === 'accountant',
      create(s, v, cx) {
        const pid = prId(s, v.project); if (!pid) return { ok: false, error: 'المشروع غير موجود: ' + v.project };
        if (s.extracts.some((x) => x.extRef === v.extRef || x.no === v.extRef)) return { ok: false, error: 'المرجع ' + v.extRef + ' مسجل مسبقاً لمستخلص آخر (تكرار)', dup: true };
        return cx.run(s, 'saveExtract', { projectId: pid, periodFrom: v.periodFrom || '', periodTo: v.periodTo || '', workValue: v.workValue, discounts: v.discounts || 0, deductions: v.deductions || 0,
          retentions: v.retentions || 0, retentionRelease: v.retentionRelease || '', vatRate: v.vatRate == null ? '' : v.vatRate, vatReason: v.vatReason || '', dueDate: v.dueDate || '', extRef: v.extRef,
          notes: [v.notes, 'مستورد من ملف البيانات ' + cx.fileId].filter(Boolean).join(' — ') });
      },
      label: (v) => (v.extRef || v.no || '') + ' · ' + (v.project || '') },

    { key: 'contributions', coll: 'contributions', name: 'مساهمات الشركاء', title: 'مساهمات الشركاء — للاطلاع؛ الأسطر الجديدة تدخل مسودة بانتظار اعتماد المدير العام', addCat: 'approval', recipients: ['accountant'],
      fields: [['no', 'الرقم في المنصة', 'text', { ro: 1 }], ['status', 'الحالة', 'enum', { ro: 1, list: CTR_ST }], ['partner', 'الشريك', 'text', { req: 1 }],
        ['date', 'التاريخ', 'date', { req: 1 }], ['type', 'النوع', 'enum', { req: 1, list: CTR_T }], ['amount', 'المبلغ', 'num', { req: 1 }], ['purpose', 'الغرض', 'text', {}],
        ['account', 'الحساب المستلِم', 'text', {}], ['ref', 'رقم المرجع', 'text', {}], ['dueDate', 'تاريخ الاستحقاق (للقرض)', 'date', {}],
        ['valuation', 'طريقة التقييم (للعينية)', 'text', {}], ['assetDesc', 'وصف الأصل (للعينية)', 'text', {}],
        ['attachment', 'المرفقات الحالية', 'text', { ro: 1 }], ['newFile', 'مرفق جديد (اسم الملف في الحزمة)', 'text', { file: 1 }]],
      scope: () => true,
      read(s, k) {
        return { no: k.no, status: k.status, partner: nm(s.partners, k.partnerId), date: k.date, type: k.type, amount: k.amount, purpose: k.purpose || '', account: nm(s.accounts, k.accountId),
          ref: k.ref || '', dueDate: k.dueDate || '', valuation: k.valuation || '', assetDesc: k.assetDesc || '', attachment: [k.attachment].concat(k.docs || []).filter(Boolean).map(attName).join('، '), newFile: '' };
      },
      editable: () => ({ keys: ['newFile'], why: 'مساهمات الشركاء لا تُعدَّل من ملف: تُعتمد أو تُلغى من مركز الشركاء بصلاحية المدير العام' }),
      apply: () => ({ ok: false, error: 'لا تعديل' }),
      canAdd: (cx) => cx.recipient === 'accountant',
      create(s, v, cx) {
        const p = byName(s.partners, v.partner); if (!p) return { ok: false, error: 'الشريك غير موجود: ' + v.partner };
        if (v.type === 'expense_paid') return { ok: false, error: 'المصروف الذي دفعه الشريك يُسجَّل في ورقة المصروفات من المنصة (مصدر الالتزام)، لا مساهمةً' };
        let accountId = null;
        if (v.type !== 'in_kind') { const a = byName(s.accounts, v.account); if (!a) return { ok: false, error: v.account ? 'الحساب غير موجود: ' + v.account : 'حدد الحساب المستلِم' }; accountId = a.id; }
        if (s.contributions.some((k) => k.partnerId === p.id && k.date === v.date && k.type === v.type && G.C(k.amount) === G.C(v.amount) && (k.ref || '') === (v.ref || '') && k.status !== 'cancelled')) return { ok: false, error: 'مساهمة مطابقة مسجلة مسبقاً (تكرار)', dup: true };
        return cx.run(s, 'addContribution', { partnerId: p.id, date: v.date, amount: v.amount, type: v.type, purpose: v.purpose || CTR_T[v.type], accountId, ref: v.ref || '', dueDate: v.dueDate || '',
          valuation: v.valuation || '', assetDesc: v.assetDesc || '', status: 'draft', method: v.type === 'in_kind' ? 'عيني' : 'تحويل بنكي', attachment: v._att || null, notes: 'مستورد من ملف البيانات ' + cx.fileId });
      },
      label: (v) => (v.partner || '') + ' · ' + (CTR_T[v.type] || v.type || '') + ' · ' + (v.amount == null ? '' : v.amount) },

    { key: 'collections', coll: 'collections', name: 'التحصيلات', title: 'سندات القبض — للاطلاع فقط؛ التحصيل يُسجَّل من المنصة', addCat: null, recipients: ['accountant'],
      fields: [['no', 'سند القبض', 'text', { ro: 1 }], ['extract', 'المستخلص', 'text', { ro: 1 }], ['date', 'التاريخ', 'date', { ro: 1 }], ['amount', 'المبلغ', 'num', { ro: 1 }],
        ['account', 'الحساب', 'text', { ro: 1 }], ['method', 'الطريقة', 'text', { ro: 1 }], ['ref', 'المرجع', 'text', { ro: 1 }], ['state', 'الحالة', 'text', { ro: 1 }]],
      scope: () => true,
      read(s, c) { const x = s.extracts.find((y) => y.id === c.extractId); return { no: c.no, extract: x ? (x.extRef || x.no) : '', date: c.date, amount: c.amount, account: nm(s.accounts, c.accountId), method: c.method || '', ref: c.ref || '', state: c.cancelledDate ? 'ملغى بقيد عكسي بتاريخ ' + c.cancelledDate : 'قائم' }; },
      editable: () => ({ keys: [], why: 'سندات القبض لا تُعدَّل من ملف' }), apply: () => ({ ok: false, error: 'لا تعديل' }), canAdd: () => false,
      label: (v) => (v.no || '') + ' · ' + (v.amount == null ? '' : v.amount) },

    { key: 'projects', coll: 'projects', name: 'المشاريع', title: 'المشاريع والعقود', addCat: 'new', recipients: ['accountant', 'management'],
      fields: [['code', 'رمز المشروع', 'text', { req: 1, roExisting: 1 }], ['name', 'اسم المشروع', 'text', { req: 1 }], ['client', 'العميل', 'text', {}], ['location', 'الموقع', 'text', {}],
        ['manager', 'مدير المشروع', 'text', {}], ['start', 'تاريخ البداية', 'date', {}], ['end', 'تاريخ النهاية المتوقع', 'date', {}], ['contractValue', 'قيمة العقد', 'num', {}],
        ['budget', 'ميزانية التكاليف', 'num', {}], ['status', 'الحالة', 'enum', { list: PR_ST }], ['notes', 'ملاحظات', 'text', {}]],
      scope: () => true,
      read: (s, p) => ({ code: p.code, name: p.name, client: p.client || '', location: p.location || '', manager: p.manager || '', start: p.start || '', end: p.end || '',
        contractValue: p.contractValue == null ? null : p.contractValue, budget: p.budget == null ? null : p.budget, status: p.status || 'active', notes: p.notes || '' }),
      editable: () => ({ keys: ['name', 'client', 'location', 'manager', 'start', 'end', 'contractValue', 'budget', 'status', 'notes'], why: '' }),
      apply: (s, p, v, cx) => cx.run(s, 'saveProject', { id: p.id, name: v.name, client: v.client, location: v.location, manager: v.manager, start: v.start, end: v.end || null,
        contractValue: v.contractValue == null ? '' : v.contractValue, budget: v.budget == null ? '' : v.budget, status: v.status || 'active', notes: v.notes }),
      canAdd: () => true,
      create: (s, v, cx) => cx.run(s, 'saveProject', { code: v.code, name: v.name, client: v.client || '', location: v.location || '', manager: v.manager || '', start: v.start || '', end: v.end || '',
        contractValue: v.contractValue == null ? '' : v.contractValue, budget: v.budget == null ? '' : v.budget, status: v.status || 'active', notes: v.notes || '' }),
      label: (v) => (v.code || '') + ' — ' + (v.name || '') },

    { key: 'tasks', coll: 'tasks', name: 'أوامر العمل', title: 'أوامر العمل والمهام', addCat: 'new',
      fields: [['no', 'رقم الأمر', 'text', { ro: 1 }], ['project', 'رمز المشروع', 'text', { req: 1 }], ['title', 'العنوان', 'text', { req: 1 }], ['type', 'النوع', 'enum', { list: TASK_T }],
        ['assignee', 'الفني المسند إليه', 'text', {}], ['due', 'الموعد المطلوب', 'date', {}], ['priority', 'الأولوية', 'enum', { list: PRIO }], ['location', 'الموقع', 'text', {}],
        ['status', 'الحالة', 'enum', { list: TASK_ST }]],
      scope: (s, t, cx) => cx.recipient !== 'technician' || t.assignee === cx.techId,
      read: (s, t) => ({ no: t.no || '', project: prCode(s, t.projectId), title: t.title, type: t.type || 'maintenance', assignee: nm(s.technicians, t.assignee), due: t.due || '',
        priority: t.priority || 'normal', location: t.location || '', status: t.status || 'open' }),
      editable: (s, t, cx) => cx.recipient === 'technician' ? { keys: ['status'], why: 'الفني يحدّث حالة مهامه فقط' } : { keys: ['project', 'title', 'type', 'assignee', 'due', 'priority', 'location', 'status'], why: '' },
      apply(s, t, v, cx, changed) {
        let st = s, r = { ok: true, state: s };
        const other = changed.filter((k) => k !== 'status');
        if (other.length) {
          const pid = prId(s, v.project); if (!pid) return { ok: false, error: 'المشروع غير موجود: ' + v.project };
          let asg = null; if (v.assignee) { const tk = byName(s.technicians, v.assignee); if (!tk) return { ok: false, error: 'الفني غير موجود: ' + v.assignee }; asg = tk.id; }
          r = cx.run(st, 'saveTask', { id: t.id, projectId: pid, title: v.title, type: v.type || 'maintenance', assignee: asg, due: v.due || null, priority: v.priority || 'normal', location: v.location || '' });
          if (!r.ok) return r; st = r.state;
        }
        if (changed.includes('status')) { r = cx.run(st, 'setTaskStatus', { id: t.id, status: v.status }); }
        return r;
      },
      canAdd: (cx) => cx.recipient !== 'technician',
      create(s, v, cx) {
        const pid = prId(s, v.project); if (!pid) return { ok: false, error: 'المشروع غير موجود: ' + v.project };
        let asg = null; if (v.assignee) { const tk = byName(s.technicians, v.assignee); if (!tk) return { ok: false, error: 'الفني غير موجود: ' + v.assignee }; asg = tk.id; }
        if (s.tasks.some((x) => x.projectId === pid && x.title === v.title && x.status !== 'done' && (x.due || '') === (v.due || ''))) return { ok: false, error: 'أمر عمل مطابق مفتوح مسجل مسبقاً (تكرار)', dup: true };
        let r = cx.run(s, 'saveTask', { projectId: pid, title: v.title, type: v.type || 'maintenance', assignee: asg, due: v.due || null, priority: v.priority || 'normal', location: v.location || '' });
        if (r.ok && v.status && v.status !== 'open') { const id = r.id; r = cx.run(r.state, 'setTaskStatus', { id, status: v.status }); if (r.ok) r.id = id; }
        return r;
      },
      label: (v) => (v.project || '') + ' — ' + (v.title || '') },

    { key: 'technicians', coll: 'technicians', name: 'الموظفون', title: 'الموظفون والفنيون — بلا رواتب (بيانات حساسة لا تُتبادل)', addCat: 'new', recipients: ['accountant', 'management'],
      fields: [['empNo', 'الرقم الوظيفي', 'text', { ro: 1 }], ['name', 'الاسم', 'text', { req: 1 }], ['title', 'المسمى', 'text', {}], ['phone', 'الجوال', 'text', {}],
        ['status', 'الحالة', 'enum', { list: TECH_ST }]],
      scope: () => true,
      read: (s, t) => ({ empNo: t.empNo || '', name: t.name, title: t.title || '', phone: t.phone || '', status: t.status || 'active' }),
      editable: () => ({ keys: ['name', 'title', 'phone', 'status'], why: '' }),
      apply: (s, t, v, cx) => cx.run(s, 'saveTechnician', { id: t.id, name: v.name, title: v.title, phone: v.phone, status: v.status || 'active' }),
      canAdd: () => true,
      create(s, v, cx) {
        if (byName(s.technicians, v.name)) return { ok: false, error: 'يوجد موظف بالاسم نفسه (تكرار)', dup: true };
        return cx.run(s, 'saveTechnician', { name: v.name, title: v.title || 'فني كهرباء', phone: v.phone || '', status: v.status || 'active', docs: [] });
      },
      label: (v) => v.name || '' },

    { key: 'scheduled', coll: 'scheduled', name: 'الالتزامات القادمة', title: 'التزامات متوقعة لم تصدر فواتيرها — تُعدَّل وهي مفتوحة فقط', addCat: 'new', recipients: ['accountant'],
      fields: [['no', 'الرقم', 'text', { ro: 1 }], ['status', 'الحالة', 'enum', { ro: 1, list: OB_ST }], ['name', 'الالتزام', 'text', { req: 1 }], ['kind', 'النوع', 'enum', { list: OB_K }],
        ['party', 'الجهة', 'text', {}], ['amount', 'المبلغ', 'num', { req: 1 }], ['dueDate', 'تاريخ الاستحقاق', 'date', { req: 1 }], ['category', 'تصنيف المصروف', 'text', {}], ['notes', 'ملاحظات', 'text', {}]],
      scope: () => true,
      read: (s, o) => ({ no: o.no, status: o.status, name: o.name, kind: o.kind || 'other', party: o.party || '', amount: o.amount, dueDate: o.dueDate, category: o.category || '', notes: o.notes || '' }),
      editable: (s, o) => o.status === 'open' ? { keys: ['name', 'kind', 'party', 'amount', 'dueDate', 'category', 'notes'], why: '' } : { keys: [], why: 'الالتزام ' + (OB_ST[o.status] || o.status) },
      apply: (s, o, v, cx) => cx.run(s, 'saveScheduled', { id: o.id, name: v.name, kind: v.kind || 'other', party: v.party, amount: v.amount, dueDate: v.dueDate, category: v.category && s.settings.categories.includes(v.category) ? v.category : o.category, notes: v.notes }),
      canAdd: () => true,
      create(s, v, cx) {
        if (s.scheduled.some((o) => o.status === 'open' && o.name === v.name && o.dueDate === v.dueDate && G.C(o.amount) === G.C(v.amount))) return { ok: false, error: 'التزام مطابق مسجل مسبقاً (تكرار)', dup: true };
        return cx.run(s, 'saveScheduled', { name: v.name, kind: v.kind || 'other', party: v.party || '', amount: v.amount, dueDate: v.dueDate, category: v.category && s.settings.categories.includes(v.category) ? v.category : 'مصروفات أخرى', notes: v.notes || '' });
      },
      label: (v) => v.name || '' }
  ];
  const BY = {}; SECTIONS.forEach((d) => { BY[d.key] = d; });
  const RECIPIENTS = {
    accountant: { label: 'المحاسب', sections: ['expenses', 'extracts', 'contributions', 'collections', 'projects', 'tasks', 'technicians', 'scheduled'] },
    management: { label: 'الإدارة', sections: ['projects', 'tasks', 'technicians'] },
    technician: { label: 'الفني', sections: ['expenses', 'tasks'] }
  };
  // من يحق له تصدير ملف البيانات واستيراده (الأدوار في الواجهة؛ ليست مصادقة)
  const CAN_EXPORT = { manager: ['accountant', 'management', 'technician'], accountant: ['accountant', 'management', 'technician'] };

  /* ---------- هوية الملف ---------- */
  const chk2 = (m) => X.sha256('GRIDXDATA|' + [m.kind, m.tid, m.recipient, m.techId || '', m.sections, m.format, m.version].join('|')).slice(0, 16);
  function metaRows(m) {
    const o = Object.assign({}, m); o.chk2 = chk2(o);
    o.chk = X.sha256('GRIDX|' + o.kind + '|' + o.tid + '|' + (o.techId || '') + '|' + (o.partnerId || '')).slice(0, 12); // توافق مع قارئ القوالب
    return Object.keys(o).map((k) => [k, o[k] == null ? '' : String(o[k])]);
  }

  /* ---------- التصدير ---------- */
  // opts: { recipient, techId, sections:[], role } → مواصفة ملف + سجل نسخة التصدير (يُحفظ في الحالة لمقارنة التعارض)
  function exportSpec(state, opts) {
    const s = state; opts = opts || {};
    const role = opts.role || 'manager';
    const recipient = opts.recipient || 'accountant';
    if (!CAN_EXPORT[role] || !CAN_EXPORT[role].includes(recipient)) throw new Error('تصدير ملف البيانات من صلاحية المدير العام والمحاسب.');
    const R = RECIPIENTS[recipient]; if (!R) throw new Error('مستلم غير معروف.');
    const tech = recipient === 'technician' ? s.technicians.find((t) => t.id === opts.techId) : null;
    if (recipient === 'technician' && !tech) throw new Error('اختر الفني المستلم.');
    const keys = (opts.sections && opts.sections.length ? opts.sections : R.sections).filter((k) => R.sections.includes(k));
    if (!keys.length) throw new Error('اختر قسماً واحداً على الأقل.');
    const tid = opts.tid || X.templateId();
    const cx = { recipient, techId: tech ? tech.id : null };
    const audit = {}; (s.audit || []).forEach((a) => { if (!a.recId) return; const o = audit[a.recId] || (audit[a.recId] = { first: a.ts, last: a.ts }); if (a.ts < o.first) o.first = a.ts; if (a.ts > o.last) o.last = a.ts; });
    const base = {}; const sheets = [];
    let refAt = 0;
    keys.forEach((k) => {
      const D = BY[k]; base[k] = {};
      const recs = (s[D.coll] || []).filter((r) => D.scope(s, r, cx));
      const headers = ['المعرّف'].concat(D.fields.map(([fk, h, , o]) => h + (o.ro ? RO : o.req ? ' *' : '')), ['أُنشئ' + RO, 'آخر تحديث' + RO, 'بصمة التصدير — لا تعدّلها']);
      const rows = recs.map((r) => {
        const v = D.read(s, r); base[k][r.id] = v;
        const au = audit[r.id] || {};
        return [r.id].concat(D.fields.map(([fk, , t, o]) => cellOut(t, v[fk], o)), [String(au.first || r.date || r.createdDate || '').slice(0, 16).replace('T', ' '), String(au.last || '').slice(0, 16).replace('T', ' '), hashRow(D, v)]);
      });
      // معرّفات الأسطر الجديدة فريدة على مستوى الملف كله
      const addRows = D.canAdd(cx) && D.addCat ? X.refsFor(tid, refAt + NEW_ROWS).slice(refAt).map((ref) => [ref]) : [];
      refAt += addRows.length;
      const roCols = D.fields.map(([, , , o], i) => (o.ro ? i + 1 : -1)).filter((i) => i >= 0);
      sheets.push({ key: k, name: D.name, title: D.title, headers, rows: rows.concat(addRows), existing: rows.length, newRows: addRows.length, roCols, hashCol: headers.length - 1,
        widths: headers.map((h, i) => (i === 0 ? 22 : i === headers.length - 1 ? 4 : Math.max(12, Math.min(34, h.length + 4)))) });
    });
    const meta = { kind: 'data', tid, recipient, techId: tech ? tech.id : '', techName: tech ? tech.name : '', sections: keys.join(','), format: FORMAT, version: VERSION, created: new Date().toISOString(), by: role, app: 'GRIDX v22' };
    const lists = [
      ['تصنيفات المصروفات', recipient === 'technician' ? TECH_CATS : s.settings.categories], ['المشاريع', s.projects.map((p) => p.code)], ['الشركاء', s.partners.map((p) => p.name)],
      ['الحسابات', s.accounts.filter((a) => a.active !== false).map((a) => a.name)], ['الفنيون', s.technicians.map((t) => t.name)], ['نوع المساهمة', ['زيادة رأس المال', 'قرض', 'سلفة', 'مساهمة عينية']],
      ['حالة المشروع', Object.values(PR_ST)], ['نوع أمر العمل', Object.values(TASK_T)], ['حالة المهمة', Object.values(TASK_ST)], ['الأولوية', Object.values(PRIO)],
      ['حالة الموظف', Object.values(TECH_ST)], ['نوع الالتزام', Object.values(OB_K)], ['نعم/لا', ['نعم', 'لا']]];
    const instructions = [
      ['ملف بيانات GRID X للتبادل — المستلم: ' + R.label + (tech ? ' (' + tech.name + ')' : '')],
      ['رمز الملف', tid], ['تاريخ التصدير', meta.created.slice(0, 16).replace('T', ' ')], ['الأقسام', keys.map((x) => BY[x].name).join('، ')],
      [''], ['ما الذي يجوز تعديله'],
      ['1', 'عدّل الحقول العادية فقط. الأعمدة التي ينتهي عنوانها بـ «(للاطلاع)» محمية: أي تغيير فيها يُرفض عند الاستيراد ولا يُطبَّق.'],
      ['2', 'لا تغيّر عمود «المعرّف» ولا تنسخه إلى سطر آخر، ولا تعدّل العمود الأخير «بصمة التصدير». بهما تعرف المنصة السجل ونسخته عند التصدير.'],
      ['3', 'لإضافة سجل جديد استخدم الأسطر الفارغة في آخر الورقة (معرّفها يبدأ برمز الملف ' + tid + ').'],
      ['4', 'حذف سطر من الملف لا يحذف السجل من المنصة. لإلغاء عملية مالية استخدم المنصة (الإلغاء بقيد عكسي).'],
      ['5', 'الفواتير والمستخلصات المعتمدة ومساهمات الشركاء وسندات القبض لا تُعدَّل قيمها من الملف. الأسطر الجديدة تدخل «بانتظار الاعتماد» أو «مسودة» ولا تُعتمد مالياً بالاستيراد.'],
      ['6', 'التواريخ بصيغة 2026-10-25. المبالغ أرقام بالريال بلا رموز. القيم المسموحة في ورقة «القوائم».'],
      ['7', 'المرفقات لا توضع في الخلايا. لإرسال مستند: ضع الملف في مجلد «attachments» داخل حزمة التبادل واكتب اسمه في عمود «مرفق جديد».'],
      [''], ['عند العودة'],
      ['', 'يرفع المحاسب أو المدير الملف في المنصة، فتظهر معاينة تصنّف كل سطر: جديد، دون تغيير، معدّل، متعارض، مكرر، غير صحيح، يحتاج اعتماداً، مرفوض للصلاحيات. لا يتغير شيء قبل الموافقة.'],
      ['', 'إذا تغيّر السجل في المنصة بعد التصدير وعُدّل الحقل نفسه في الملف، يظهر «تعارضاً» بالقيمتين ويقرر المخوّل.'],
      [''], ['الأدوار في المنصة المحلية لا تمثل نظام دخول آمن؛ الملف يحمل بيانات المؤسسة فتعامل معه بسرية.']];
    const exportRec = { fileId: tid, ts: meta.created, by: role, recipient, techId: meta.techId, sections: keys, rows: base };
    return { tid, meta: metaRows(meta), sheets, lists, instructions, exportRec, recipient, fileName: 'بيانات-' + R.label + (tech ? '-' + tech.name.replace(/\s+/g, '-') : '') + '-' + G.todayISO() + '-' + tid + '.xlsx',
      counts: sheets.map((x) => ({ name: x.name, existing: x.existing, newRows: x.newRows })) };
  }
  function cellOut(t, v, o) {
    if (v == null || v === '') return '';
    if (t === 'bool') return v ? 'نعم' : 'لا';
    if (t === 'enum' && o.list) return o.list[v] || v;
    if (t === 'num') return Number(v);
    return String(v);
  }
  // يحفظ سجل نسخة التصدير في الحالة (لا أثر مالي) ويبقي آخر KEEP_EXPORTS نسخ
  function recordExport(state, exportRec) {
    const s = state; const list = (s.dataExports || []).filter((x) => x.fileId !== exportRec.fileId).concat([exportRec]);
    s.dataExports = list.slice(-KEEP_EXPORTS);
    return s;
  }

  /* ---------- القراءة ---------- */
  const normH = (h) => String(h == null ? '' : h).replace(/\*/g, '').replace(/\(للاطلاع\)/g, '').replace(/\s+/g, ' ').trim();
  function readMetaData(wb) {
    const n = Object.keys(wb || {}).find((x) => normH(x) === I.META);
    if (!n) return null;
    const m = {}; (wb[n] || []).forEach((r) => { if (r && r[0] != null && String(r[0]).trim()) m[String(r[0]).trim()] = r[1] == null ? '' : String(r[1]).trim(); });
    if (m.kind !== 'data') return null;
    m.ok = m.chk2 === chk2(m) && m.format === FORMAT;
    return m;
  }
  function parseCell(t, raw, o) {
    const empty = raw == null || (typeof raw === 'string' && raw.trim() === '');
    if (empty) return { v: t === 'num' ? null : t === 'bool' ? false : '' };
    if (t === 'num') { const n = I.toNum(raw); if (isNaN(n)) return { err: 'ليس رقماً: ' + raw }; if (n < 0) return { err: 'لا يقبل قيمة سالبة' }; return { v: r2(n) }; }
    if (t === 'date') { const d = I.toDate(raw); return d ? { v: d } : { err: 'تاريخ غير صالح: ' + raw + ' (استخدم 2026-10-25)' }; }
    if (t === 'bool') { const s = String(raw).trim(); if (['نعم', 'yes', 'true', '1'].includes(s.toLowerCase())) return { v: true }; if (['لا', 'no', 'false', '0'].includes(s.toLowerCase())) return { v: false }; return { err: 'يجب أن تكون نعم أو لا' }; }
    if (t === 'enum') { const s = String(raw).trim(); const L = o.list || {}; const hit = Object.keys(L).find((k) => L[k] === s || k === s); return hit != null ? { v: hit } : { err: 'قيمة غير معروفة: ' + s + ' — المسموح: ' + Object.values(L).join('، ') }; }
    return { v: String(raw).trim() };
  }

  /* ---------- المعاينة والدمج ----------
     ctx: { role, batchId, file, ts, decisions: { 'sheet|ref': 'file' | 'platform' }, files: { 'اسم الملف': attMeta } (من الحزمة) }
     كل التغييرات تُطبَّق على نسخة؛ عند أي خطأ غير متوقع تُعاد الحالة الأصلية كما هي. */
  const CATS = { new: 'سجلات جديدة', unchanged: 'موجودة دون تغيير', modified: 'معدّلة', conflict: 'متعارضة', dup: 'مكررة', invalid: 'غير صحيحة', approval: 'تحتاج إلى اعتماد', denied: 'مرفوضة بسبب الصلاحيات أو الضوابط' };
  function dryRun(state, wb, ctx) {
    ctx = Object.assign({ role: 'manager', batchId: 'PREVIEW', file: '', ts: new Date().toISOString(), decisions: {}, files: null }, ctx || {});
    const meta = readMetaData(wb);
    const base0 = { state: G.clone(state), results: [], summary: [], warnings: [], counts: {}, okCount: 0, errCount: 0, dupCount: 0, conflictCount: 0, onlyErr: 0, kind: 'data', meta };
    const stop = (msg) => Object.assign(base0, { fatal: msg });
    if (!meta) return stop('ليس ملف بيانات GRID X.');
    if (!meta.ok) return stop('بيانات تعريف الملف (الورقة المخفية «' + I.META + '») عُدّلت أو تلفت؛ لا يمكن التأكد من المستلم والأقسام. صدّر ملفاً جديداً من المنصة.');
    if (!['manager', 'accountant'].includes(ctx.role)) return stop('استيراد ملفات البيانات من صلاحية المدير العام والمحاسب.');
    const recipient = meta.recipient; const R = RECIPIENTS[recipient]; if (!R) return stop('مستلم غير معروف في الملف: ' + recipient);
    const tech = recipient === 'technician' ? state.technicians.find((t) => t.id === meta.techId) : null;
    if (recipient === 'technician' && !tech) return stop('الفني المستلم (' + (meta.techName || meta.techId) + ') غير موجود في المنصة.');
    const keys = String(meta.sections || '').split(',').filter((k) => BY[k] && R.sections.includes(k));
    const exp = (state.dataExports || []).find((x) => x.fileId === meta.tid) || null;
    const warnings = [];
    if (!exp) warnings.push('نسخة التصدير لهذا الملف (' + meta.tid + ') غير محفوظة في هذه المنصة (صُدّر من جهاز آخر، أو قبل استعادة نسخة احتياطية، أو تجاوز عدد النسخ المحفوظة). تُستخدم بصمة كل سطر بدلاً منها: يُكتشف التغيير والتعارض، لكن لا تظهر قيم الحقول كما كانت عند التصدير.');
    let s = G.clone(state);
    const runCtx = { role: ctx.role };
    const cx = { recipient, techId: tech ? tech.id : null, fileId: meta.tid, run: (st, op, p) => G.run(st, op, p, runCtx) };
    const results = [];
    const seenIds = {};
    try {
      keys.forEach((k) => {
        const D = BY[k];
        const sheetName = Object.keys(wb).find((n) => normH(n) === D.name);
        if (!sheetName) return;
        const aoa = wb[sheetName] || [];
        const hi = aoa.findIndex((r) => (r || []).some((c) => c != null && String(c).trim() !== ''));
        if (hi < 0) return;
        const header = (aoa[hi] || []).map(normH);
        const col = {}; col.id = header.indexOf('المعرّف');
        D.fields.forEach(([fk, h]) => { col[fk] = header.indexOf(normH(h)); });
        const hashIdx = header.findIndex((h) => h.indexOf('بصمة التصدير') === 0);
        const missing = D.fields.filter(([fk, , , o]) => col[fk] < 0 && !o.ro && !o.file).map((f) => f[1]);
        if (col.id < 0) missing.unshift('المعرّف');
        const push = (row, n, ref, cat, reason, extra) => results.push(Object.assign({ sheet: k, sheetName: D.name, n, ref, label: row ? D.label(row) : '', kind: cat, cat, ok: ['new', 'modified', 'approval'].includes(cat), error: reason || '' }, extra || {}));
        if (missing.length) { for (let r = hi + 1; r < aoa.length; r++) { const raw = aoa[r] || []; if (raw.some((c) => c != null && String(c).trim() !== '')) push(null, r + 1, '', 'invalid', 'أعمدة ناقصة في الورقة: ' + missing.join('، ')); } return; }
        const exported = exp && exp.rows[k] ? exp.rows[k] : null;
        const presentIds = new Set();
        // التدقيق النهائي 2026-10-27: المعرّف نفسه في أكثر من صف ببيانات مختلفة ⇒ لا يُطبَّق أي منها (لا يُختار الأول اعتباطاً)
        const idRows = {};
        for (let r = hi + 1; r < aoa.length; r++) {
          const raw = aoa[r] || []; const id = raw[col.id] == null ? '' : String(raw[col.id]).trim();
          if (!id || !raw.some((c, ci) => ci !== col.id && ci !== hashIdx && c != null && String(c).trim() !== '')) continue;
          const v = {}; D.fields.forEach(([fk, h, t, o]) => { if (col[fk] < 0) { v[fk] = t === 'num' ? null : t === 'bool' ? false : ''; return; } const p = parseCell(t, raw[col[fk]], o); v[fk] = p.err ? '#ERR:' + String(raw[col[fk]]) : p.v; });
          (idRows[id] = idRows[id] || []).push({ n: r + 1, h: hashRow(D, v) });
        }
        const clash = {}; Object.keys(idRows).forEach((id) => { const L = idRows[id]; if (L.length > 1 && new Set(L.map((x) => x.h)).size > 1) clash[id] = L.map((x) => x.n); });
        for (let r = hi + 1; r < aoa.length; r++) {
          const raw = aoa[r] || []; const n = r + 1;
          const id = raw[col.id] == null ? '' : String(raw[col.id]).trim();
          const hasData = raw.some((c, ci) => ci !== col.id && ci !== hashIdx && c != null && String(c).trim() !== '');
          if (!hasData) continue;
          // قراءة القيم
          const v = {}, errs = [];
          D.fields.forEach(([fk, h, t, o]) => { if (col[fk] < 0) { v[fk] = t === 'num' ? null : t === 'bool' ? false : ''; return; } const p = parseCell(t, raw[col[fk]], o); if (p.err) errs.push('«' + h + '» ' + p.err); else v[fk] = p.v; });
          if (!id) { push(v, n, '', 'invalid', 'المعرّف فارغ: أضف السجلات الجديدة في الأسطر التي تحمل معرّفاً جاهزاً، ولا تمسح المعرّف.'); continue; }
          if (clash[id]) { push(v, n, id, 'invalid', 'المعرّف نفسه مستخدم في الصفوف ' + clash[id].join('، ') + ' ببيانات مختلفة؛ لم يُطبَّق أي منها. صحّح الملف (لا تنسخ المعرّفات).'); continue; }
          if (seenIds[k + '|' + id]) { const f = seenIds[k + '|' + id]; push(v, n, id, f.h === hashRow(D, v) ? 'dup' : 'invalid', f.h === hashRow(D, v) ? 'السطر مكرر داخل الملف (صف ' + f.n + ')؛ يُعتمد مرة واحدة.' : 'المعرّف نفسه مستخدم في الصف ' + f.n + ' ببيانات مختلفة؛ صحّح الملف (لا تنسخ المعرّفات).'); continue; }
          seenIds[k + '|' + id] = { n, h: hashRow(D, v) };
          const rec = (s[D.coll] || []).find((x) => x.id === id);
          const decKey = k + '|' + id;
          if (rec) {
            presentIds.add(id);
            if (errs.length) { push(v, n, id, 'invalid', errs.join('؛ ')); continue; }
            if (!D.scope(s, rec, cx)) { push(v, n, id, 'denied', 'السجل خارج نطاق مستلم هذا الملف.'); continue; }
            const cur = D.read(s, rec);
            const base = exported && exported[id] ? exported[id] : null;
            const rowHash = hashIdx >= 0 && raw[hashIdx] != null ? String(raw[hashIdx]).trim() : '';
            if (base && rowHash && rowHash !== hashRow(D, base)) warnings.push('بصمة التصدير عُدّلت في «' + D.name + '» صف ' + n + '؛ اعتُمدت نسخة التصدير المحفوظة في المنصة.');
            const cmpKeys = D.fields.filter((f) => !f[3].file).map((f) => f);
            const diff = (a, b) => cmpKeys.filter(([fk, , t]) => !same(t, a[fk], b[fk])).map((f) => f[0]);
            let changedFile, changedLocal, knownBase = true;
            if (base) { changedFile = diff(v, base); changedLocal = diff(cur, base); }
            else if (rowHash && hashRow(D, v) === rowHash) { changedFile = []; changedLocal = diff(cur, v); }
            else if (rowHash && hashRow(D, cur) === rowHash) { changedFile = diff(v, cur); changedLocal = []; }
            else { knownBase = false; changedFile = diff(v, cur); changedLocal = changedFile.slice(); }
            const fileOnly = v.newFile ? ['newFile'] : [];
            const lbl = (fk) => (D.fields.find((f) => f[0] === fk) || [])[1];
            const ed = D.editable(s, rec, cx);
            const show = (fk, val) => { const f = D.fields.find((x) => x[0] === fk); return f ? cellOut(f[2], val, f[3]) : val; };
            const fieldsDiff = (list) => list.map((fk) => ({ key: fk, label: lbl(fk), base: base ? show(fk, base[fk]) : null, cur: show(fk, cur[fk]), inc: show(fk, v[fk]), file: changedFile.includes(fk), local: changedLocal.includes(fk) }));
            if (!changedFile.length && !fileOnly.length) { push(v, n, id, 'unchanged', changedLocal.length ? 'لم يُعدَّل في الملف. (السجل تغيّر في المنصة بعد التصدير؛ تبقى نسخة المنصة.)' : ''); continue; }
            const both = changedFile.filter((fk) => changedLocal.includes(fk) && !same((D.fields.find((f) => f[0] === fk) || [])[2], v[fk], cur[fk]));
            const realFile = changedFile.filter((fk) => !same((D.fields.find((f) => f[0] === fk) || [])[2], v[fk], cur[fk]));
            if (!realFile.length && !fileOnly.length) { push(v, n, id, 'unchanged', 'التعديل في الملف مطابق لقيمة المنصة الحالية.'); continue; }
            const blocked = realFile.filter((fk) => !ed.keys.includes(fk));
            if (blocked.length) { push(v, n, id, 'denied', 'حقول محمية عُدّلت: ' + blocked.map(lbl).join('، ') + (ed.why ? ' — ' + ed.why : '') + '. لم يُطبَّق أي تعديل على السجل.', { diff: fieldsDiff(blocked) }); continue; }
            if (both.length || !knownBase) {
              const dec = ctx.decisions[decKey];
              const extra = { diff: fieldsDiff(knownBase ? Array.from(new Set(changedFile.concat(changedLocal))) : realFile), decision: dec || 'platform', decKey, knownBase };
              if (dec !== 'file') { push(v, n, id, 'conflict', (knownBase ? 'تغيّر الحقل نفسه في المنصة وفي الملف بعد التصدير: ' + both.map(lbl).join('، ') : 'لا تتوفر نسخة التصدير للمقارنة، والسجل في الملف يختلف عن المنصة') + '. لم يُطبَّق شيء؛ القرار للمخوّل.', extra); continue; }
              // قرار المخوّل: تطبيق تعديلات الملف
              const merged = Object.assign({}, cur); realFile.forEach((fk) => { merged[fk] = v[fk]; });
              const rr = realFile.length ? D.apply(s, rec, merged, cx, realFile) : { ok: true, state: s };
              if (!rr.ok) { push(v, n, id, rr.denied ? 'denied' : 'invalid', rr.error, extra); continue; }
              s = rr.state; const ra = attachNew(s, D, rec.id, v, ctx, cx); if (ra.err) { push(v, n, id, 'invalid', ra.err, extra); continue; } s = ra.state;
              push(v, n, id, 'modified', 'طُبّقت نسخة الملف بقرار المخوّل (تعارض محلول).', Object.assign(extra, { resolved: true })); continue;
            }
            const merged = Object.assign({}, cur); realFile.forEach((fk) => { merged[fk] = v[fk]; });
            let rr = realFile.length ? D.apply(s, rec, merged, cx, realFile) : { ok: true, state: s };
            if (!rr.ok) { push(v, n, id, rr.denied ? 'denied' : 'invalid', rr.error, { diff: fieldsDiff(realFile) }); continue; }
            s = rr.state;
            const ra = attachNew(s, D, rec.id, v, ctx, cx);
            if (ra.err) { push(v, n, id, ra.dup ? 'dup' : 'invalid', ra.err); continue; }
            s = ra.state;
            const recNow = (s[D.coll] || []).find((x) => x.id === id);
            push(v, n, id, recNow && ['pending', 'draft'].includes(recNow.status) && D.addCat === 'approval' ? 'approval' : 'modified',
              (realFile.length ? 'عُدّل: ' + realFile.map(lbl).join('، ') : '') + (ra.attached ? (realFile.length ? '؛ ' : '') + 'أُرفق «' + v.newFile + '»' : '') + (recNow && recNow.status === 'pending' ? ' — يبقى بانتظار الاعتماد' : ''), { diff: fieldsDiff(realFile) });
            continue;
          }
          // سطر جديد
          if (!(id.indexOf(meta.tid + '-') === 0 && X.OPREF_RE.test(id))) { push(v, n, id, 'invalid', 'المعرّف غير معروف: لا يطابق سجلاً في المنصة ولا سطراً جديداً من هذا الملف (' + meta.tid + '). لا يُنشأ معرّف جديد لسجل موجود.'); continue; }
          if (errs.length) { push(v, n, id, 'invalid', errs.join('؛ ')); continue; }
          const reqMiss = D.fields.filter(([fk, , , o]) => o.req && !o.ro && (v[fk] === '' || v[fk] == null)).map((f) => f[1]);
          if (reqMiss.length) { push(v, n, id, 'invalid', 'حقول مطلوبة فارغة: ' + reqMiss.join('، ')); continue; }
          if (!D.canAdd(cx) || !D.addCat) { push(v, n, id, 'denied', 'إضافة سجلات «' + D.name + '» ليست من نطاق مستلم هذا الملف' + (D.addCat ? '' : ' (القسم للاطلاع فقط؛ يُسجَّل من المنصة)') + '.'); continue; }
          const prev = (s.importRefs || {})[id]; const h = hashRow(D, v);
          if (prev) { push(v, n, id, prev.h === h ? 'dup' : 'conflict', prev.h === h ? 'سبق استيراده (' + String(prev.ts || '').slice(0, 10) + '، الدفعة ' + prev.batch + '). لا يُكرَّر.' : 'هذا السطر الجديد استُورد سابقاً ببيانات مختلفة. التعديل يتم على السجل الذي أُنشئ منه (في ملف تصدير جديد أو من المنصة).', { decKey: null }); continue; }
          // مرفق السطر الجديد
          if (v.newFile) { const f = ctx.files ? ctx.files[v.newFile] : null; if (!f) { push(v, n, id, 'invalid', ctx.files ? 'الملف «' + v.newFile + '» غير موجود في الحزمة.' : 'السطر يشير إلى مرفق «' + v.newFile + '»: استورد حزمة التبادل (zip) لا ملف Excel وحده.'); continue; } v._att = f; }
          const r0 = D.create(s, v, cx);
          if (!r0.ok) { push(v, n, id, r0.denied ? 'denied' : r0.dup ? 'dup' : 'invalid', r0.error); continue; }
          s = r0.state;
          s.importRefs = Object.assign({}, s.importRefs || {}, { [id]: { h, sheet: 'data:' + k, n, batch: ctx.batchId, file: ctx.file, ts: ctx.ts, id: r0.id || null } });
          const created = r0.id ? (s[D.coll] || []).find((x) => x.id === r0.id) : null;
          const flag = created && created.dupOf ? ' (مشابه لـ ' + created.dupOf + ' — راجعه قبل الاعتماد)' : '';
          push(v, n, id, D.addCat === 'approval' ? 'approval' : 'new', (D.addCat === 'approval' ? (k === 'expenses' ? 'أُضيف بانتظار الاعتماد' : k === 'contributions' ? 'أُضيف مسودة بانتظار اعتماد المدير العام' : 'أُضيف مسودة') : 'أُضيف') + (created && created.no ? ' (' + created.no + ')' : '') + flag, { newId: r0.id || null });
        }
        if (exported) { const absent = Object.keys(exported).filter((rid) => !presentIds.has(rid)).length; if (absent) warnings.push('«' + D.name + '»: ' + absent + ' سجلاً صُدّرت ولم تعد في الملف (حُذفت من الملف أو نُقلت). لم يُحذف أي سجل من المنصة.'); }
      });
    } catch (e) {
      return stop('توقف الاستيراد بسبب خطأ غير متوقع أثناء المعالجة (' + String(e && e.message || e).slice(0, 120) + '). لم يتغير أي شيء في البيانات.');
    }
    const counts = {}; Object.keys(CATS).forEach((c) => { counts[c] = results.filter((r) => r.cat === c).length; });
    const order = {}; keys.forEach((k, i) => { order[k] = i; });
    results.sort((a, b) => order[a.sheet] - order[b.sheet] || a.n - b.n);
    const summary = keys.map((k) => { const o = { key: k, name: BY[k].name, present: true }; Object.keys(CATS).forEach((c) => { o[c] = results.filter((r) => r.sheet === k && r.cat === c).length; }); o.ok = o.new + o.modified + o.approval; o.err = o.invalid + o.denied + o.conflict; o.dup = o.dup; o.unknown = []; o.missing = []; return o; });
    if (!results.length) warnings.push('لا توجد أسطر بيانات في الملف.');
    const okCount = counts.new + counts.modified + counts.approval;
    return { state: s, results, summary, warnings, counts, CATS, okCount, errCount: counts.invalid + counts.denied + counts.conflict, dupCount: counts.dup, conflictCount: counts.conflict, unchangedCount: counts.unchanged,
      onlyErr: counts.invalid, kind: 'data', kindLabel: 'ملف بيانات — ' + R.label + (tech ? ' (' + tech.name + ')' : ''), meta, recipient, techName: tech ? tech.name : '', exportKnown: !!exp };
  }
  function attachNew(s, D, recId, v, ctx, cx) {
    if (!v.newFile) return { state: s };
    if (!['expenses', 'contributions'].includes(D.key)) return { state: s };
    const f = ctx.files ? ctx.files[v.newFile] : null;
    if (!f) return { err: ctx.files ? 'الملف «' + v.newFile + '» غير موجود في الحزمة.' : 'السطر يشير إلى مرفق «' + v.newFile + '»: استورد حزمة التبادل (zip) لا ملف Excel وحده.' };
    const r = cx.run(s, 'attachDoc', { coll: D.coll, id: recId, att: f });
    if (!r.ok) return r.field === 'dupAttachment' ? { state: s, dup: true, err: r.error } : { err: r.error };
    return { state: r.state, attached: true };
  }

  /* ---------- بناء ملف Excel حقيقي من المواصفة (يُستخدم في الواجهة والاختبارات معاً) ---------- */
  function buildWorkbook(XL, spec) {
    const wb = XL.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
    const ins = XL.utils.aoa_to_sheet(spec.instructions); ins['!cols'] = [{ wch: 14 }, { wch: 110 }]; XL.utils.book_append_sheet(wb, ins, 'تعليمات');
    spec.sheets.forEach((sh) => {
      const ws = XL.utils.aoa_to_sheet([sh.headers].concat(sh.rows));
      ws['!cols'] = sh.widths.map((w, i) => (i === sh.hashCol ? { wch: w, hidden: true } : { wch: w }));
      ws['!autofilter'] = { ref: XL.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(1, sh.rows.length), c: sh.headers.length - 1 } }) };
      for (let r = 1; r <= sh.rows.length; r++) { const a = XL.utils.encode_cell({ r, c: 0 }); if (ws[a]) { ws[a].t = 's'; ws[a].z = '@'; } } // المعرّف نص دائماً
      XL.utils.book_append_sheet(wb, ws, sh.name);
    });
    const maxLen = Math.max(...spec.lists.map((l) => l[1].length));
    const rows = [spec.lists.map((l) => l[0])]; for (let i = 0; i < maxLen; i++) rows.push(spec.lists.map((l) => (l[1][i] == null ? '' : l[1][i])));
    const lw = XL.utils.aoa_to_sheet(rows); lw['!cols'] = spec.lists.map(() => ({ wch: 22 })); XL.utils.book_append_sheet(wb, lw, 'القوائم');
    const ms = XL.utils.aoa_to_sheet(spec.meta); XL.utils.book_append_sheet(wb, ms, I.META);
    wb.Workbook.Sheets = wb.SheetNames.map((n) => ({ name: n, Hidden: n === I.META ? 1 : 0 }));
    return XL.write(wb, { bookType: 'xlsx', type: 'array' });
  }
  // قراءة ملف Excel إلى { اسم الورقة: صفوف } بالطريقة نفسها التي تستخدمها صفحة الاستيراد
  function readWorkbook(XL, bytes) {
    const wb = XL.read(bytes, { type: 'array', cellDates: false });
    const o = {}; wb.SheetNames.forEach((n) => { o[n] = XL.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }); });
    return o;
  }

  const api = { SECTIONS, buildWorkbook, readWorkbook, BY, RECIPIENTS, CAN_EXPORT, CATS, FORMAT, VERSION, NEW_ROWS, exportSpec, recordExport, readMetaData, dryRun, hashVals, hashRow, TECH_CATS };
  if (NODE) module.exports = api; else root.GXDataEx = api;
})(typeof window !== 'undefined' ? window : globalThis);