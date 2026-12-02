/* ============================================================
   GRID X — بيانات تجريبية مترابطة (افتراضية بالكامل)
   كل الأرقام في الشاشات تُشتق من هذه السجلات عبر المحرك.
   ============================================================ */
(function (root) {
  'use strict';
  const G = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.GX;

  function buildSeed() {
    const r2 = G.r2, addDays = G.addDays;
    const CATS = ['الرواتب والأجور', 'الوقود', 'صيانة المركبات', 'الاتصالات والإنترنت', 'الأدوات والمعدات', 'مستلزمات التشغيل', 'إيجارات', 'التأمين', 'الرخص والتجديدات', 'المصروفات الإدارية', 'مصروفات تأسيس', 'مصروفات أخرى'];
    const s = {
      meta: { version: 3, demo: true, opsStart: '2026-06-01', seededAt: new Date().toISOString(), fixLevel: 7 },
      settings: {
        orgName: 'GRID X | جريد اكس', currency: 'SAR', fiscalYearStart: '2026-01-01', fiscalYearEnd: '2026-12-31',
        vatRegistered: true, vatHistory: [{ from: '0000-01-01', registered: true, note: 'بيانات تجريبية' }], vatRate: 15, operatingPct: 10,
        capitalSplit: { P2: 40, P3: 30, P4: 30 },
        reserveRules: { emergency: { pct: 10, base: 'afterLoss' }, expansion: { pct: 10, base: 'afterLoss' }, renewals: { pct: 5, base: 'op', setOn: '2026-10-26' } },
        reservesBackedByCash: true, liabilityHorizon: 30, runwayWindow: 90, cashSafetyAmount: 10000, docRequiredAbove: 1000,
        alerts: { dueSoonDays: 30, lowRunwayDays: 60, oilWarnKm: 1000 },
        categories: CATS,
        contribDefs: {
          capital: 'زيادة في حقوق الملكية بعد الاعتماد؛ لا تُعد قرضاً ولا تغيّر نسب الملكية تلقائياً.',
          loan: 'التزام على المؤسسة يُرد للشريك وفق تاريخ الاستحقاق؛ لا فوائد ما لم يُتفق عليها كتابةً.',
          advance: 'مبلغ مؤقت قدّمه الشريك لاحتياج تشغيلي؛ يُسترد أو يُسوّى بمستندات.',
          expense_paid: 'مصروف على المؤسسة دفعه الشريك من حسابه؛ يُسجَّل المصروف مرة واحدة ويُثبت مستحق للشريك.',
          in_kind: 'أصل أو أداة قدّمها الشريك؛ تُسجَّل بقيمة مقدّرة موثقة ولا تُعامل كنقد.'
        }
      },
      partners: [
        { id: 'P1', name: 'فهد بن ناصر العنزي', role: 'operating', title: 'الشريك التشغيلي — المدير العام' },
        { id: 'P2', name: 'عبدالله بن سالم الرويلي', role: 'capital', title: 'شريك رأسمالي' },
        { id: 'P3', name: 'ماجد بن عيد الشمري', role: 'capital', title: 'شريك رأسمالي' },
        { id: 'P4', name: 'خالد بن مطلق السبيعي', role: 'capital', title: 'شريك رأسمالي' }
      ],
      accounts: [
        { id: 'BANK', name: 'الحساب الجاري — بنك محلي (افتراضي)', type: 'bank', opening: 0, active: true },
        { id: 'CASH', name: 'الصندوق النقدي — المكتب', type: 'cash', opening: 0, active: true },
        { id: 'CUST', name: 'عهدة الفنيين الميدانية', type: 'custody', opening: 0, active: true }
      ],
      projects: [
        { id: 'PR1', code: 'PRJ-01', name: 'صيانة شبكة التوزيع 13.8 ك.ف — دومة الجندل', client: 'الشركة السعودية للطاقة', location: 'دومة الجندل — منطقة الجوف', manager: 'فهد العنزي', start: '2026-06-01', end: '2027-05-31', contractValue: 480000, budget: 300000, status: 'active', notes: 'عقد صيانة دورية وطارئة لشبكة الجهد المتوسط (افتراضي).' },
        { id: 'PR2', code: 'PRJ-02', name: 'معالجة الأعطال والطوارئ — سكاكا', client: 'الشركة السعودية للطاقة', location: 'سكاكا — منطقة الجوف', manager: 'فهد العنزي', start: '2026-07-01', end: '2027-06-30', contractValue: null, budget: 60000, status: 'active', notes: 'أوامر عمل حسب الطلب؛ لا توجد قيمة عقد ثابتة.' },
        { id: 'PR3', code: 'PRJ-03', name: 'استبدال محولات توزيع هوائية — طبرجل', client: 'الشركة السعودية للطاقة', location: 'طبرجل — منطقة الجوف', manager: 'فهد العنزي', start: '2026-10-01', end: '2027-02-28', contractValue: 220000, budget: 140000, status: 'active', notes: 'مرحلة أولى: مسح المواقع.' }
      ],
      technicians: [
        { id: 'T1', name: 'ياسر بن حمد الحربي', title: 'فني كهرباء أول', empNo: 'EMP-101', status: 'active', phone: '05X XXX 1101', salary: 6500, idExpiry: null,
          docs: [{ name: 'بطاقة دخول مواقع العميل', expiry: '2027-03-01' }, { name: 'شهادة السلامة — العمل على الجهد المتوسط', expiry: '2026-11-10' }] },
        { id: 'T2', name: 'محمد إقبال حسين', title: 'فني كهرباء', empNo: 'EMP-102', status: 'active', phone: '05X XXX 1102', salary: 6000, idExpiry: '2026-12-02',
          docs: [{ name: 'الإقامة', expiry: '2026-12-02' }, { name: 'رخصة العمل', expiry: '2026-12-02' }, { name: 'شهادة السلامة — العمل على الجهد المتوسط', expiry: '2027-02-14' }] }
      ],
      vehicle: { plate: 'ج د ر 4821 (تجريبي)', model: 'تويوتا هايلكس — غمارتين', year: 2026, baseOdo: 120, oilInterval: 5000, lastOilOdo: 120,
        lastServiceDate: null, lastServiceOdo: null, insuranceExpiry: '2027-06-03', inspectionExpiry: '2026-11-18', registrationExpiry: '2026-12-10', insuranceStatus: 'ساري — شامل', assignedTo: 'T1' },
      reserves: {
        emergency: { opening: 0, target: 50000, justification: 'تغطية تشغيل شهرين في حال تأخر التحصيل.' },
        expansion: { opening: 0, target: 120000, justification: 'تمويل مركبة ثانية وفريق إضافي.' },
        renewals: { opening: 0, target: 30000, justification: 'تجديد التأمين والرخص وصيانة المركبة الرئيسية.' },
        other: { opening: 0, target: 0, justification: 'التزامات غير متوقعة (غرامات تعاقدية محتملة).' }
      },
      extracts: [], collections: [], expenses: [], payments: [], contributions: [], settlements: [], transfers: [], adjustments: [],
      distributions: [], reserveMoves: [], scheduled: [], tasks: [], maintenance: [], vatSettlements: [], clientAdvances: [], log: [], audit: []
    };
    let n = { EX: 0, RV: 0, BL: 0, PV: 0, PC: 0, PS: 0, TR: 0, OB: 0, WO: 0 };
    const no = (p) => p + '-' + String(++n[p]).padStart(4, '0');

    /* رأس المال الأصلي */
    [['P2', 120000], ['P3', 90000], ['P4', 90000]].forEach(([pid, amt]) => s.contributions.push({ id: 'CTR-O-' + pid, no: no('PC'), partnerId: pid, date: '2026-06-01', amount: amt, currency: 'SAR', type: 'capital', original: true, purpose: 'رأس المال التأسيسي', method: 'تحويل بنكي', accountId: 'BANK', ref: 'TRX-OPEN-' + pid, notes: '', status: 'approved' }));
    s.contributions.push({ id: 'CTR-X1', no: no('PC'), partnerId: 'P2', date: '2026-08-10', amount: 30000, currency: 'SAR', type: 'capital', purpose: 'دعم رأس المال العامل', method: 'تحويل بنكي', accountId: 'BANK', ref: 'TRX-88213', notes: 'لا يغيّر نسب الملكية إلا بقرار مستقل.', status: 'approved' });
    s.contributions.push({ id: 'CTR-L1', no: no('PC'), partnerId: 'P3', date: '2026-07-15', amount: 40000, currency: 'SAR', type: 'loan', purpose: 'تمويل مؤقت لحين تحصيل المستخلصات', method: 'تحويل بنكي', accountId: 'BANK', ref: 'TRX-77120', notes: '', status: 'approved', dueDate: '2027-01-15', interest: 'بدون فوائد', schedule: 'أربع دفعات شهرية ابتداءً من سبتمبر' });
    s.contributions.push({ id: 'CTR-A1', no: no('PC'), partnerId: 'P1', date: '2026-10-05', amount: 5000, currency: 'SAR', type: 'advance', purpose: 'تغطية مصروفات ميدانية عاجلة', method: 'نقداً', accountId: 'CASH', ref: 'نقدي', notes: '', status: 'approved', dueDate: '2026-12-31' });
    s.contributions.push({ id: 'CTR-K1', no: no('PC'), partnerId: 'P2', date: '2026-10-20', amount: 6500, currency: 'SAR', type: 'in_kind', purpose: 'جهاز قياس مقاومة العزل 5 ك.ف', method: 'عيني', accountId: null, ref: '', notes: 'بانتظار مطابقة الفاتورة الأصلية.', status: 'draft', valuation: 'قيمة فاتورة الشراء الأصلية بعد خصم الاستخدام' });

    /* التحويلات الداخلية */
    [['2026-06-05', 'BANK', 'CASH', 6000], ['2026-07-01', 'BANK', 'CUST', 2500], ['2026-08-15', 'BANK', 'CUST', 2000], ['2026-09-20', 'BANK', 'CUST', 2000], ['2026-10-10', 'BANK', 'CUST', 1500]]
      .forEach(([date, from, to, amount]) => s.transfers.push({ id: 'TR-' + date, no: no('TR'), date, from, to, amount, note: 'تمويل ' + (to === 'CASH' ? 'الصندوق' : 'العهدة') }));

    /* المصروفات */
    const bill = (o) => {
      const e = Object.assign({ id: 'E-' + (s.expenses.length + 1), no: no('BL'), funding: 'company', partnerId: null, capex: false, status: 'approved', docRef: 'INV-' + (1000 + s.expenses.length), notes: '', receipt: null, odometer: null, liters: null, submittedBy: null, projectId: null, dueDate: null }, o);
      e.amount = r2(e.amount); e.vat = r2(e.vat || 0);
      s.expenses.push(e);
      const total = r2(e.amount + e.vat);
      const pay = o.pay === undefined ? total : o.pay;
      if (e.funding === 'company' && e.status === 'approved' && pay > 0) s.payments.push({ id: 'PAY-' + e.id, no: no('PV'), expenseId: e.id, date: o.payDate || e.date, amount: r2(pay), accountId: o.acc || 'BANK', method: o.method || 'تحويل بنكي', ref: '' });
      return e;
    };
    bill({ date: '2026-06-02', category: 'مصروفات تأسيس', vendor: 'جهات حكومية (رسوم)', desc: 'رسوم السجل التجاري والرخص التأسيسية', amount: 2800, vat: 0 });
    bill({ date: '2026-06-03', category: 'الأدوات والمعدات', vendor: 'معرض سيارات (افتراضي)', desc: 'شراء مركبة بيك أب للعمل الميداني', amount: 92000, vat: 13800, capex: true });
    bill({ date: '2026-06-04', category: 'التأمين', vendor: 'شركة تأمين (افتراضية)', desc: 'تأمين شامل للمركبة — سنة', amount: 3900, vat: 585 });
    ['06', '07', '08', '09', '10'].forEach((m) => bill({ date: '2026-' + m + '-05', category: 'الاتصالات والإنترنت', vendor: 'مزود اتصالات', desc: 'باقة اتصالات وبيانات — شهر ' + m, amount: 230, vat: 34.5 }));
    ['06', '07', '08', '09'].forEach((m) => bill({ date: '2026-' + m + '-27', category: 'الرواتب والأجور', vendor: 'الفنيون الميدانيون', desc: 'رواتب الفنيين — شهر ' + m, amount: 12500, vat: 0, docRef: 'PAYROLL-' + m }));
    ['07', '08', '09', '10'].forEach((m) => bill({ date: '2026-' + m + '-15', category: 'الرواتب والأجور', vendor: 'التأمينات الاجتماعية', desc: 'اشتراكات التأمينات الاجتماعية (تقديرية) — شهر ' + m, amount: 880, vat: 0, docRef: 'GOSI-' + m }));
    bill({ date: '2026-07-10', category: 'الأدوات والمعدات', vendor: 'مؤسسة معدات كهربائية', desc: 'عدد يدوية معزولة وأجهزة قياس', amount: 4200, vat: 630, projectId: 'PR1' });
    bill({ date: '2026-08-14', category: 'مستلزمات التشغيل', vendor: 'مورد معدات سلامة', desc: 'معدات الوقاية الشخصية للفنيين', amount: 1850, vat: 277.5, projectId: 'PR2', pay: 1000, payDate: '2026-08-20', dueDate: '2026-09-13' });
    bill({ date: '2026-09-20', category: 'المصروفات الإدارية', vendor: 'مكتب محاسبة (افتراضي)', desc: 'أتعاب إعداد القوائم الربعية', amount: 1500, vat: 225, pay: 0, dueDate: '2026-10-20', docRef: '' });
    bill({ date: '2026-10-10', category: 'مستلزمات التشغيل', vendor: 'مورد كابلات ومستلزمات', desc: 'نهايات كابلات وفيوزات ومواد استهلاكية', amount: 6400, vat: 960, projectId: 'PR1', pay: 0, dueDate: '2026-11-09' });

    /* الوقود (عداد وكمية لكل تعبئة) */
    const dists = [610, 580, 640, 595, 620, 570, 605, 630, 590, 615, 600, 585, 625, 610, 575, 640, 600, 590, 620, 605];
    const liters = [66, 63, 70, 65, 68, 62, 66, 69, 64, 67, 66, 64, 68, 67, 63, 70, 66, 64, 68, 66];
    let odo = 120; const odos = [];
    dists.forEach((dd, i) => {
      odo += dd; odos.push(odo);
      const date = addDays('2026-06-06', i * 7);
      const total = r2(liters[i] * 2.18);
      const amount = r2(total / 1.15);
      const fromCustody = date >= '2026-07-01';
      bill({ date, category: 'الوقود', vendor: 'محطة وقود', desc: 'تعبئة وقود — المركبة', amount, vat: r2(total - amount), projectId: i % 2 ? 'PR2' : 'PR1', odometer: odo, liters: liters[i], acc: fromCustody ? 'CUST' : 'CASH', method: fromCustody ? 'عهدة ميدانية' : 'نقداً', submittedBy: i % 2 ? 'T2' : 'T1', docRef: 'FUEL-' + (500 + i) });
    });
    // تغيير زيت أول (بعد 5000 كم)
    const oil1 = odos[8] + 35;
    bill({ date: addDays('2026-06-06', 8 * 7 + 1), category: 'صيانة المركبات', vendor: 'مركز صيانة معتمد', desc: 'تغيير زيت وفلاتر — صيانة 5000 كم', amount: 380, vat: 57, acc: 'CASH', method: 'نقداً' });
    s.maintenance.push({ id: 'MT1', date: addDays('2026-06-06', 8 * 7 + 1), odometer: oil1, desc: 'تغيير زيت وفلاتر — صيانة 5000 كم', oil: true, expenseId: 'E-' + s.expenses.length });
    // صيانة دفعها شريك نيابة عن المؤسسة
    const mDate = addDays('2026-06-06', 14 * 7);
    const pe = bill({ date: mDate, category: 'صيانة المركبات', vendor: 'مركز صيانة معتمد', desc: 'صيانة 10000 كم وتغيير فحمات الفرامل', amount: 2000, vat: 300, funding: 'partner', partnerId: 'P4', docRef: 'INV-SRV-2291' });
    const oil2 = odos[14] + 20;
    s.maintenance.push({ id: 'MT2', date: mDate, odometer: oil2, desc: 'صيانة 10000 كم وتغيير فحمات الفرامل', oil: true, expenseId: pe.id });
    s.contributions.push({ id: 'CTR-E1', no: no('PC'), partnerId: 'P4', date: mDate, amount: 2300, currency: 'SAR', type: 'expense_paid', purpose: pe.desc, method: 'دفع شخصي', accountId: null, ref: pe.docRef, notes: 'مرتبط بالمصروف ' + pe.no, status: 'approved', linkedExpenseId: pe.id });
    pe.linkedContributionId = 'CTR-E1';
    s.vehicle.lastOilOdo = oil2; s.vehicle.lastServiceDate = mDate; s.vehicle.lastServiceOdo = oil2;
    // طلب وقود معلّق من فني
    const pTotal = r2(65 * 2.18), pAmt = r2(pTotal / 1.15);
    s.expenses.push({ id: 'E-PEND', no: no('BL'), date: '2026-10-23', category: 'الوقود', projectId: 'PR3', vendor: 'محطة وقود', desc: 'تعبئة وقود — المركبة (طلب ميداني)', amount: pAmt, vat: r2(pTotal - pAmt), funding: 'company', partnerId: null, capex: false, status: 'pending', docRef: 'FUEL-777', notes: 'أُرسل من بوابة الفني', receipt: null, odometer: odo + 590, liters: 65, submittedBy: 'T1', pendingPayment: { accountId: 'CUST' } });

    /* المستخلصات */
    const ex = (o) => { const x = Object.assign({ id: 'X' + (s.extracts.length + 1), no: no('EX'), discounts: 0, vatRate: 15, approvedTaxable: 0, approvalDate: null, submitDate: null, dueDate: null, notes: '', attachments: [], history: [] }, o); s.extracts.push(x); return x; };
    ex({ projectId: 'PR1', periodFrom: '2026-06-01', periodTo: '2026-06-30', workValue: 78000, retentions: 7800, status: 'approved', createdDate: '2026-07-02', submitDate: '2026-07-05', approvalDate: '2026-07-20', approvedTaxable: 78000, dueDate: '2026-08-19', notes: 'محتجزات ضمان 10% تُصرف بعد فترة الضمان.' });
    ex({ projectId: 'PR2', periodFrom: '2026-07-01', periodTo: '2026-07-31', workValue: 46500, discounts: 1500, retentions: 4500, status: 'partial', createdDate: '2026-08-03', submitDate: '2026-08-06', approvalDate: '2026-08-25', approvedTaxable: 43000, dueDate: '2026-09-24', notes: 'خُصم بندان لعدم اكتمال توقيع محاضر الاستلام.' });
    ex({ projectId: 'PR1', periodFrom: '2026-08-01', periodTo: '2026-08-31', workValue: 82000, retentions: 8200, status: 'collecting', createdDate: '2026-09-02', submitDate: '2026-09-04', approvalDate: '2026-09-28', approvedTaxable: 82000, dueDate: '2026-10-28' });
    ex({ projectId: 'PR2', periodFrom: '2026-09-01', periodTo: '2026-09-30', workValue: 39000, retentions: 3900, status: 'submitted', createdDate: '2026-10-08', submitDate: '2026-10-12' });
    ex({ projectId: 'PR3', periodFrom: '2026-10-01', periodTo: '2026-10-20', workValue: 28000, retentions: 2800, status: 'draft', createdDate: '2026-10-22', notes: 'بانتظار محاضر المسح الميداني.' });
    s.extracts.forEach((x) => { x.history = [{ date: x.createdDate, status: 'draft' }]; if (x.submitDate) x.history.push({ date: x.submitDate, status: 'submitted' }); if (x.approvalDate) x.history.push({ date: x.approvalDate, status: x.status === 'collecting' ? 'approved' : x.status }); });
    s.collections.push({ id: 'COL1', no: no('RV'), extractId: 'X1', date: '2026-08-18', amount: 81900, applied: 81900, excess: 0, accountId: 'BANK', method: 'تحويل بنكي', ref: 'SEC-PAY-30411', notes: 'صافي بعد المحتجزات' });
    s.collections.push({ id: 'COL2', no: no('RV'), extractId: 'X2', date: '2026-09-22', amount: 25000, applied: 25000, excess: 0, accountId: 'BANK', method: 'تحويل بنكي', ref: 'SEC-PAY-31877', notes: 'دفعة أولى' });
    s.collections.push({ id: 'COL3', no: no('RV'), extractId: 'X3', date: '2026-10-15', amount: 40000, applied: 40000, excess: 0, accountId: 'BANK', method: 'تحويل بنكي', ref: 'SEC-PAY-32905', notes: 'دفعة أولى' });

    /* سداد جزء من قرض الشريك */
    s.settlements.push({ id: 'ST1', no: no('PS'), partnerId: 'P3', kind: 'loan_repay', sourceId: 'CTR-L1', date: '2026-09-30', amount: 10000, applied: 10000, excess: 0, accountId: 'BANK', method: 'تحويل بنكي', ref: 'TRX-90102', notes: 'الدفعة الأولى', before: 40000 });

    /* الالتزامات المجدولة */
    const ob = (o) => s.scheduled.push(Object.assign({ id: 'OB' + (s.scheduled.length + 1), no: no('OB'), status: 'open', notes: '' }, o));
    ob({ name: 'رواتب الفنيين — شهر 10', kind: 'salary', party: 'الفنيون الميدانيون', amount: 12500, dueDate: '2026-10-31', category: 'الرواتب والأجور' });
    ob({ name: 'اشتراكات التأمينات الاجتماعية — شهر 11', kind: 'salary', party: 'التأمينات الاجتماعية', amount: 880, dueDate: '2026-11-15', category: 'الرواتب والأجور' });
    ob({ name: 'تجديد رخصة النشاط البلدي', kind: 'license', party: 'البلدية', amount: 1200, dueDate: '2026-12-15', category: 'الرخص والتجديدات' });
    ob({ name: 'تجديد تأمين المركبة', kind: 'insurance', party: 'شركة تأمين (افتراضية)', amount: 4485, dueDate: '2027-06-03', category: 'التأمين' });

    /* المهام وأوامر العمل */
    const tk = (o) => s.tasks.push(Object.assign({ id: 'TK' + (s.tasks.length + 1), no: no('WO'), priority: 'normal', location: '', notes: '', photo: null }, o));
    tk({ projectId: 'PR1', title: 'استبدال فيوزات محول 500 ك.ف.أ — حي الصفاة', type: 'maintenance', assignee: 'T1', date: '2026-09-28', due: '2026-10-02', status: 'done', doneDate: '2026-10-01' });
    tk({ projectId: 'PR1', title: 'فحص خلايا RMU — المخطط الشمالي', type: 'inspection', assignee: 'T2', date: '2026-10-08', due: '2026-10-20', status: 'open' });
    tk({ projectId: 'PR1', title: 'صيانة وقائية لمحطات التوزيع الفرعية — حي الرحمانية', type: 'maintenance', assignee: 'T1', date: '2026-10-18', due: '2026-10-29', status: 'progress' });
    tk({ projectId: 'PR2', title: 'انقطاع خط 13.8 ك.ف — طريق الملك فهد', type: 'fault', assignee: 'T1', date: '2026-10-24', due: '2026-10-25', status: 'open', priority: 'high', location: 'سكاكا — طريق الملك فهد' });
    tk({ projectId: 'PR2', title: 'إصلاح كابل أرضي متضرر — حي الشلهوب', type: 'fault', assignee: 'T2', date: '2026-10-21', due: '2026-10-27', status: 'progress' });
    tk({ projectId: 'PR2', title: 'إعادة تغذية حي النهضة بعد عطل', type: 'fault', assignee: 'T2', date: '2026-09-14', due: '2026-09-14', status: 'done', doneDate: '2026-09-14' });
    tk({ projectId: 'PR1', title: 'شد وتثبيت موصلات خط هوائي', type: 'maintenance', assignee: 'T1', date: '2026-08-10', due: '2026-08-16', status: 'done', doneDate: '2026-08-15' });
    tk({ projectId: 'PR3', title: 'مسح ميداني لمواقع المحولات الهوائية', type: 'inspection', assignee: 'T1', date: '2026-10-05', due: '2026-11-05', status: 'progress' });
    tk({ projectId: 'PR3', title: 'تجهيز قوائم المواد للمرحلة الأولى', type: 'install', assignee: 'T2', date: '2026-10-12', due: '2026-11-12', status: 'open' });

    /* التوزيع المعتمد للفترة يونيو — سبتمبر (بنسب تاريخية) */
    const histRules = { emergency: { pct: 10, base: 'afterLoss' }, expansion: { pct: 10, base: 'afterLoss' }, renewals: { pct: 5, base: 'afterLoss' } };
    const pv = G.distributionPreview(s, { from: '2026-06-01', to: '2026-09-30', amount: 60000, asOf: '2026-10-01', settings: { reserveRules: histRules } });
    if (!pv.ok) throw new Error('seed distribution invalid: ' + pv.errors.join(' | '));
    const dist = { id: 'DST1', no: 'DS-0001', label: 'تصفية الفترة يونيو — سبتمبر 2026', from: '2026-06-01', to: '2026-09-30', approvedDate: '2026-10-01', payDue: '2026-10-31', amount: pv.amount, snapshot: pv,
      settingsSnapshot: { operatingPct: 10, capitalSplit: { P2: 40, P3: 30, P4: 30 }, reserveRules: histRules, reservesBackedByCash: true } };
    s.distributions.push(dist);
    pv.reserves.forEach((r) => { if (r.amount > 0) s.reserveMoves.push({ id: 'RM-' + r.key, no: 'RM-' + String(s.reserveMoves.length + 1).padStart(4, '0'), reserve: r.key, date: '2026-10-01', type: 'add', amount: r.amount, note: 'تكوين من DS-0001', distributionId: 'DST1' }); });
    const share = (pid) => pv.shares.find((x) => x.partnerId === pid).amount;
    s.settlements.push({ id: 'ST2', no: no('PS'), partnerId: 'P1', kind: 'dividend_pay', sourceId: 'DST1', date: '2026-10-06', amount: share('P1'), applied: share('P1'), excess: 0, accountId: 'BANK', method: 'تحويل بنكي', ref: 'TRX-91550', notes: '' });
    s.settlements.push({ id: 'ST3', no: no('PS'), partnerId: 'P2', kind: 'dividend_pay', sourceId: 'DST1', date: '2026-10-06', amount: share('P2'), applied: share('P2'), excess: 0, accountId: 'BANK', method: 'تحويل بنكي', ref: 'TRX-91551', notes: '' });
    s.settlements.push({ id: 'ST4', no: no('PS'), partnerId: 'P3', kind: 'dividend_pay', sourceId: 'DST1', date: '2026-10-12', amount: 8000, applied: 8000, excess: 0, accountId: 'BANK', method: 'تحويل بنكي', ref: 'TRX-91790', notes: 'دفعة جزئية' });

    /* سجل العمليات الابتدائي */
    s.log.push({ id: 'LOG-0', ts: new Date().toISOString(), date: G.todayISO(), role: 'system', type: 'نظام', desc: 'تحميل البيانات التجريبية الافتراضية', amount: null, status: 'مكتمل' });
    return s;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { buildSeed }; else root.GXSeed = { buildSeed };
})(typeof window !== 'undefined' ? window : globalThis);