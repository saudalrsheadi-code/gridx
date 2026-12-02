/* ============================================================
   GRID X — اختبارات ذاتية للسيناريوهات المحاسبية
   تعمل على نسخة مستقلة من البيانات التجريبية ولا تمس بيانات المستخدم.
   ============================================================ */
(function (root) {
  'use strict';
  function runSelfTests(G, buildSeed) {
    const R = [];
    const T = (group, name, fn) => {
      try { const r = fn(); R.push({ group, name, pass: r === true || (r && r.pass), detail: r && r.detail ? r.detail : '' }); }
      catch (e) { R.push({ group, name, pass: false, detail: 'استثناء: ' + e.message }); }
    };
    const ctx = { role: 'manager' }; // كان 'test'؛ فحص الأدوار في المحرك (2026-10-27) يرفض الأدوار غير المعروفة
    const today = G.todayISO();
    const fresh = () => buildSeed();
    const must = (res) => { if (!res.ok) throw new Error(res.error); return res.state; };
    const eq = (a, b) => G.C(a) === G.C(b);
    const accBal = (s, id) => G.accountBalances(s).find((a) => a.id === id).balance;

    // 1) المستخلص الجديد
    T('السيناريو 1: مستخلص جديد', 'إنشاء ← رفع ← اعتماد ← تحصيلان، وتحدّث الأرصدة', () => {
      let s = fresh();
      let r = G.run(s, 'saveExtract', { projectId: 'PR1', workValue: 10000, discounts: 0, retentions: 1000, vatRate: 15, periodFrom: '2026-10-01', periodTo: '2026-10-20' }, ctx); s = must(r);
      const id = r.id;
      const cash0 = G.totalCash(s), rev0 = G.pnl(s, null, null).revenue;
      s = must(G.run(s, 'setExtractStatus', { id, status: 'submitted', date: today }, ctx));
      s = must(G.run(s, 'setExtractStatus', { id, status: 'approved', date: today }, ctx));
      if (!eq(G.totalCash(s), cash0)) return { pass: false, detail: 'الاعتماد غيّر النقد' };
      if (!eq(G.pnl(s, null, null).revenue, rev0 + 10000)) return { pass: false, detail: 'الإيراد لم يُعترف به عند الاعتماد' };
      s = must(G.run(s, 'addCollection', { extractId: id, amount: 5000, date: today, accountId: 'BANK', ref: 'TST-C1' }, ctx));
      s = must(G.run(s, 'addCollection', { extractId: id, amount: 4000, date: today, accountId: 'BANK', ref: 'TST-C2' }, ctx));
      const c = G.extractCalc(s, s.extracts.find((x) => x.id === id));
      return { pass: eq(G.totalCash(s), cash0 + 9000) && eq(c.remaining, 11500 - 9000) && eq(c.retentionHeld, 1000) && c.display === 'coll_partial', detail: 'المتبقي ' + c.remaining + ' / المحتجز ' + c.retentionHeld };
    });
    T('السيناريو 1: مستخلص جديد', 'رفض أي تحصيل يتجاوز المتبقي القابل للتحصيل الآن (الاستبقاء غير مُطالب به)', () => {
      const s = fresh(); const x = s.extracts.find((e) => e.id === 'X3'); const c = G.extractCalc(s, x);
      const r = G.run(s, 'addCollection', { extractId: 'X3', amount: c.dueNow + 1, date: today, accountId: 'BANK' }, ctx);
      const r2 = G.run(s, 'addCollection', { extractId: 'X3', amount: c.dueNow + 1, date: today, accountId: 'BANK', allowExcess: true }, ctx);
      const ok = G.run(s, 'addCollection', { extractId: 'X3', amount: c.dueNow, date: today, accountId: 'BANK', ref: 'TST-COL-X3' }, ctx);
      return { pass: !r.ok && !r2.ok && /المتبقي حالياً هو/.test(r.error) && ok.ok && eq(G.extractCalc(ok.state, ok.state.extracts.find((e) => e.id === 'X3')).dueNow, 0), detail: r.error };
    });
    T('السيناريو 1: مستخلص جديد', 'المستخلص المرفوع غير المعتمد لا يُحتسب إيراداً ولا نقداً', () => {
      const s = fresh(); const before = G.pnl(s, null, null).revenue; const cash = G.totalCash(s);
      const r = G.run(s, 'addCollection', { extractId: 'X4', amount: 100, date: today, accountId: 'BANK' }, ctx);
      return { pass: !r.ok && eq(G.pnl(s, null, null).revenue, before) && eq(G.totalCash(s), cash) };
    });

    // 2) مصروف تشغيلي
    T('السيناريو 2: مصروف تشغيلي', 'فاتورة وقود ثم سدادها: المصروف يُحتسب مرة واحدة والنقد ينقص مرة واحدة', () => {
      let s = fresh(); const cash0 = accBal(s, 'BANK'); const op0 = G.pnl(s, null, null).opex;
      let r = G.run(s, 'saveExpense', { date: today, category: 'الوقود', desc: 'اختبار وقود', vendor: 'محطة', amount: 100, vat: 15, projectId: 'PR1' }, ctx); s = must(r);
      if (!eq(accBal(s, 'BANK'), cash0)) return { pass: false, detail: 'تسجيل الفاتورة غيّر النقد' };
      s = must(G.run(s, 'payExpense', { expenseId: r.id, amount: 115, date: today, accountId: 'BANK' }, ctx));
      const over = G.run(s, 'payExpense', { expenseId: r.id, amount: 1, date: today, accountId: 'BANK' }, ctx);
      return { pass: eq(accBal(s, 'BANK'), cash0 - 115) && eq(G.pnl(s, null, null).opex, op0 + 100) && !over.ok, detail: 'ضريبة المدخلات مستبعدة من المصروف' };
    });

    // 3) مساهمة شريك
    T('السيناريو 3: مساهمة إضافية', 'زيادة رأس مال: تزيد النقد وحقوق الملكية ولا تُحتسب إيراداً', () => {
      let s = fresh(); const rev = G.pnl(s, null, null).revenue; const cash = G.totalCash(s); const cap = G.partnerSummary(s, 'P3').bal.capital;
      let r = G.run(s, 'addContribution', { partnerId: 'P3', type: 'capital', amount: 20000, date: today, accountId: 'BANK', purpose: 'اختبار', ref: 'TST-CAP-1' }, ctx); s = must(r);
      if (!eq(G.totalCash(s), cash)) return { pass: false, detail: 'المسودة أثّرت في النقد' };
      s = must(G.run(s, 'approveContribution', { id: r.id }, ctx));
      return { pass: eq(G.totalCash(s), cash + 20000) && eq(G.pnl(s, null, null).revenue, rev) && eq(G.partnerSummary(s, 'P3').bal.capital, cap + 20000) };
    });
    T('السيناريو 3: مساهمة إضافية', 'قرض شريك: ينشئ التزاماً مستقلاً ولا يُحتسب إيراداً ولا رأس مال', () => {
      let s = fresh(); const rev = G.pnl(s, null, null).revenue; const cap = G.partnerSummary(s, 'P4').bal.capital;
      s = must(G.run(s, 'addContribution', { partnerId: 'P4', type: 'loan', amount: 15000, date: today, dueDate: G.addDays(today, 90), accountId: 'BANK', purpose: 'اختبار', status: 'approved', ref: 'TST-LOAN-1' }, ctx));
      const ps = G.partnerSummary(s, 'P4');
      return { pass: eq(ps.bal.loan, 15000) && eq(ps.bal.capital, cap) && eq(G.pnl(s, null, null).revenue, rev) };
    });

    // 4) سداد قرض
    T('السيناريو 4: سداد قرض شريك', 'السداد يخفض الالتزام والنقد بالمبلغ نفسه ولا يُحتسب مصروفاً', () => {
      let s = fresh(); const before = G.partnerObligations(s).find((o) => o.id === 'CTR-L1').remaining; const cash = G.totalCash(s); const opex = G.pnl(s, null, null).opex;
      s = must(G.run(s, 'settlePartner', { partnerId: 'P3', kind: 'loan_repay', sourceId: 'CTR-L1', amount: 7000, date: today, accountId: 'BANK', ref: 'TST-REPAY-1' }, ctx));
      const after = G.partnerObligations(s).find((o) => o.id === 'CTR-L1').remaining;
      const over = G.run(s, 'settlePartner', { partnerId: 'P3', kind: 'loan_repay', sourceId: 'CTR-L1', amount: after + 1, date: today, accountId: 'BANK' }, ctx);
      return { pass: eq(after, before - 7000) && eq(G.totalCash(s), cash - 7000) && eq(G.pnl(s, null, null).opex, opex) && !over.ok };
    });
    T('السيناريو 4: سداد قرض شريك', 'لا يُقبل نوع سداد لا يطابق نوع الالتزام', () => {
      const s = fresh();
      const r = G.run(s, 'settlePartner', { partnerId: 'P3', kind: 'advance_refund', sourceId: 'CTR-L1', amount: 100, date: today, accountId: 'BANK' }, ctx);
      return { pass: !r.ok };
    });

    // 5) تصفية الأرباح
    T('السيناريو 5: تصفية الأرباح', 'لا يُعتمد توزيع لفترة متداخلة مع توزيع سابق', () => {
      const s = fresh(); const r = G.run(s, 'approveDistribution', { from: '2026-09-01', to: '2026-10-20', confirm: true }, ctx);
      return { pass: !r.ok, detail: r.error };
    });
    T('السيناريو 5: تصفية الأرباح', 'نسبة مخصص غير محددة تمنع الاعتماد', () => {
      const s = fresh(); s.settings.reserveRules.renewals.pct = null; const pv = G.distributionPreview(s, { from: '2026-10-01', to: today < '2026-10-01' ? '2026-10-31' : today });
      return { pass: !pv.ok && pv.errors.some((e) => e.indexOf('غير محددة') > -1) };
    });
    T('السيناريو 5: تصفية الأرباح', 'التوزيع لا يتجاوز الحد المؤهل، والأرباح المعتمدة ليست مدفوعة', () => {
      let s = fresh(); s.settings.reserveRules.renewals.pct = 5;
      const to = today > '2026-10-31' ? '2026-10-31' : today;
      s = must(G.run(s, 'setExtractStatus', { id: 'X4', status: 'approved', date: '2026-10-14' }, ctx));
      const pv = G.distributionPreview(s, { from: '2026-10-01', to });
      if (pv.afterLoss <= 0 && pv.profitAfterReserves <= 0) return { pass: true, detail: 'لا ربح في الفترة؛ الاختبار غير منطبق' };
      const big = G.run(s, 'approveDistribution', { from: '2026-10-01', to, amount: pv.maxDist + 1, confirm: true }, ctx);
      if (big.ok) return { pass: false, detail: 'قُبل مبلغ أكبر من الحد' };
      if (!pv.ok) return { pass: true, detail: 'المعاينة تمنع الاعتماد: ' + pv.errors[0] };
      const cash = G.totalCash(s);
      s = must(G.run(s, 'approveDistribution', { from: '2026-10-01', to, amount: pv.maxDist, confirm: true }, ctx));
      const d = s.distributions[s.distributions.length - 1];
      const unpaid = G.partnerObligations(s).filter((o) => o.distId === d.id);
      return { pass: eq(G.totalCash(s), cash) && unpaid.every((o) => eq(o.paid, 0)) && eq(G.sum(d.snapshot.shares, (x) => x.amount), d.amount) };
    });
    T('السيناريو 5: تصفية الأرباح', 'حصة 40% و30% تُحسب من حصة الشركاء الرأسماليين لا من الإجمالي', () => {
      const s = fresh(); const d = s.distributions[0];
      const p2 = d.snapshot.shares.find((x) => x.partnerId === 'P2').amount;
      return { pass: eq(p2, d.amount * 0.9 * 0.4), detail: 'حصة الشريك الأول ' + p2 + ' من ' + d.amount };
    });
    T('السيناريو 5: تصفية الأرباح', 'صرف الأرباح يحدّث المدفوع والمتبقي ولا يتجاوز الحصة', () => {
      let s = fresh(); const o = G.partnerObligations(s).find((x) => x.distId === 'DST1' && x.partnerId === 'P4');
      s = must(G.run(s, 'settlePartner', { partnerId: 'P4', kind: 'dividend_pay', sourceId: 'DST1', amount: o.remaining, date: today, accountId: 'BANK', ref: 'TST-DIV-1' }, ctx));
      const o2 = G.partnerObligations(s).find((x) => x.distId === 'DST1' && x.partnerId === 'P4');
      const over = G.run(s, 'settlePartner', { partnerId: 'P4', kind: 'dividend_pay', sourceId: 'DST1', amount: 1, date: today, accountId: 'BANK' }, ctx);
      return { pass: eq(o2.remaining, 0) && !over.ok };
    });
    T('السيناريو 5: تصفية الأرباح', 'تعديل النسب لا يغيّر التوزيع المعتمد سابقاً', () => {
      let s = fresh(); const before = JSON.stringify(s.distributions[0].snapshot.shares);
      s = must(G.run(s, 'saveSettings', { operatingPct: 20, capitalSplit: { P2: 50, P3: 25, P4: 25 } }, ctx));
      return { pass: JSON.stringify(s.distributions[0].snapshot.shares) === before };
    });

    // 6) مصروف دفعه شريك
    T('السيناريو 6: مصروف دفعه شريك', 'يُسجَّل المصروف مرة، ويُثبت مستحق للشريك، ولا يُخصم من النقد إلا عند الرد', () => {
      let s = fresh(); const cash = G.totalCash(s); const opex = G.pnl(s, null, null).opex;
      let r = G.run(s, 'saveExpense', { date: today, category: 'صيانة المركبات', desc: 'اختبار صيانة', vendor: 'ورشة', amount: 1000, vat: 150, funding: 'partner', partnerId: 'P2', docRef: 'TST-SRV-1' }, ctx); s = must(r);
      const e = s.expenses.find((x) => x.id === r.id);
      if (!eq(G.totalCash(s), cash)) return { pass: false, detail: 'خُصم من النقد عند التسجيل' };
      if (!eq(G.pnl(s, null, null).opex, opex + 1000)) return { pass: false, detail: 'المصروف لم يُحتسب مرة واحدة' };
      const pay = G.run(s, 'payExpense', { expenseId: e.id, amount: 1150, date: today, accountId: 'BANK' }, ctx);
      if (pay.ok) return { pass: false, detail: 'سُمح بسداده كفاتورة مورد (ازدواج)' };
      s = must(G.run(s, 'settlePartner', { partnerId: 'P2', kind: 'expense_reimburse', sourceId: e.linkedContributionId, amount: 1150, date: today, accountId: 'BANK', ref: 'TST-RB-1' }, ctx));
      return { pass: eq(G.totalCash(s), cash - 1150) && eq(G.pnl(s, null, null).opex, opex + 1000) };
    });

    // قواعد عامة
    T('قواعد عامة', 'التحويل الداخلي لا يغيّر إجمالي النقد', () => {
      let s = fresh(); const cash = G.totalCash(s);
      s = must(G.run(s, 'addTransfer', { from: 'BANK', to: 'CASH', amount: 1234.56, date: today }, ctx));
      return { pass: eq(G.totalCash(s), cash) };
    });
    T('قواعد عامة', 'لا يُسمح بصرف يتجاوز رصيد الحساب', () => {
      const s = fresh(); const b = accBal(s, 'CUST');
      const r = G.run(s, 'addTransfer', { from: 'CUST', to: 'BANK', amount: b + 1, date: today }, ctx);
      return { pass: !r.ok };
    });
    T('قواعد عامة', 'لا يُستخدم مبلغ المخصص مرتين', () => {
      let s = fresh(); const b = G.reserveBalances(s).find((x) => x.key === 'emergency').balance;
      s = must(G.run(s, 'addReserveMove', { reserve: 'emergency', type: 'use', amount: b, note: 'استخدام كامل للاختبار', date: today }, ctx));
      const r = G.run(s, 'addReserveMove', { reserve: 'emergency', type: 'use', amount: 1, note: 'محاولة ثانية', date: today }, ctx);
      return { pass: !r.ok };
    });
    T('قواعد عامة', 'حركة المخصص لا تغيّر النقد', () => {
      let s = fresh(); const cash = G.totalCash(s);
      s = must(G.run(s, 'addReserveMove', { reserve: 'expansion', type: 'add', amount: 500, note: 'إضافة يدوية', date: today }, ctx));
      return { pass: eq(G.totalCash(s), cash) };
    });
    T('قواعد عامة', 'مصروف ميداني غير معتمد لا يغيّر المصروفات المعتمدة أو النقد', () => {
      let s = fresh(); const cash = G.totalCash(s); const opex = G.pnl(s, null, null).opex;
      s = must(G.run(s, 'saveExpense', { date: today, category: 'مستلزمات التشغيل', desc: 'طلب ميداني', amount: 50, vat: 7.5, status: 'pending', pendingPayment: { accountId: 'CUST' } }, ctx));
      return { pass: eq(G.totalCash(s), cash) && eq(G.pnl(s, null, null).opex, opex) };
    });
    T('قواعد عامة', 'تسجيل مصروف بمبلغ سالب مرفوض', () => {
      const r = G.run(fresh(), 'saveExpense', { date: today, category: 'الوقود', desc: 'x', amount: -5 }, ctx);
      return { pass: !r.ok };
    });
    T('قواعد عامة', 'حاسبة الوقود ترفض عداداً أقل من السابق', () => ({ pass: !G.fuelCalc(1000, 900, 50, 100).ok && G.fuelCalc(1000, 1600, 60, 130).ok }));

    // تعديلات المالك 2026-10-26
    const OG = 'تعديلات المالك (مخصص التجديدات، حد الأمان، حد المستند، المساهمة العينية)';
    T(OG, 'مخصص الصيانة والتجديدات 5% من الربح التشغيلي ويُخصم قبل التوزيع', () => {
      let s = fresh(); s = must(G.run(s, 'setExtractStatus', { id: 'X4', status: 'approved', date: '2026-10-14' }, ctx));
      const pv = G.distributionPreview(s, { from: '2026-10-01', to: today });
      const rn = pv.reserves.find((r) => r.key === 'renewals');
      return { pass: rn.pctSet && rn.pct === 5 && rn.base === 'op' && eq(rn.amount, G.r2(Math.max(0, pv.opProfit) * 0.05)), detail: '5% × ' + pv.opProfit + ' = ' + rn.amount };
    });
    T(OG, 'مجموع المخصصات لا يتجاوز الوعاء المتاح', () => {
      let s = fresh(); s = must(G.run(s, 'setExtractStatus', { id: 'X4', status: 'approved', date: '2026-10-14' }, ctx));
      s.settings.reserveRules.emergency.pct = 60; s.settings.reserveRules.expansion.pct = 50;
      const pv = G.distributionPreview(s, { from: '2026-10-01', to: today });
      const r = G.run(s, 'approveDistribution', { from: '2026-10-01', to: today, confirm: true }, ctx);
      return { pass: !pv.ok && pv.errors.some((e) => /يتجاوز الربح المتاح/.test(e)) && !r.ok, detail: r.error };
    });
    T(OG, 'اعتماد التوزيع يعتمد المخصصات المطلوبة معه (لا توزيع دون تكوينها)', () => {
      let s = fresh(); s = must(G.run(s, 'setExtractStatus', { id: 'X4', status: 'approved', date: '2026-10-14' }, ctx));
      const pv = G.distributionPreview(s, { from: '2026-10-01', to: today });
      if (!pv.ok) return { pass: true, detail: 'لا ربح قابل للتوزيع في الفترة: ' + pv.errors[0] };
      const rb0 = G.reservesTotal(s); s = must(G.run(s, 'approveDistribution', { from: '2026-10-01', to: today, amount: pv.maxDist, confirm: true }, ctx));
      return { pass: eq(G.reservesTotal(s) - rb0, pv.reservesSum), detail: 'المخصصات زادت ' + G.r2(G.reservesTotal(s) - rb0) };
    });
    T(OG, 'الحد المقترح للأمان = متوسط المصروفات النقدية الشهرية ÷ 2', () => {
      const s = fresh(); const sg = G.suggestedSafety(s); const b = G.avgDailyCashOut(s, today, s.settings.runwayWindow || 90);
      return { pass: sg.ok && eq(sg.value, G.r2(G.r2(b.daily * 30) / 2)) && G.cashSafety(s.settings) === 10000, detail: 'الشهري ' + sg.monthly + ' ÷ 2 = ' + sg.value + ' (الحد المعتمد 10,000)' };
    });
    T(OG, 'حد المستند 1,000: 999.99 بلا رقم مقبول، و1,000 بلا رقم مرفوض برسالة واضحة، ومع الرقم مقبول', () => {
      const s = fresh(); const b = { date: today, category: 'مستلزمات التشغيل', desc: 'اختبار', vendor: 'مورد' };
      const a = G.run(s, 'saveExpense', Object.assign({ amount: 999.99 }, b), ctx), c = G.run(s, 'saveExpense', Object.assign({ amount: 1000 }, b), ctx), d = G.run(s, 'saveExpense', Object.assign({ amount: 1000, docRef: 'INV-T-1' }, b), ctx);
      return { pass: a.ok && !c.ok && c.error.indexOf('المبالغ التي تبلغ 1,000 ريال أو أكثر تتطلب رقم فاتورة أو حوالة أو صورة مستند.') === 0 && d.ok, detail: c.error };
    });
    T(OG, 'المساهمة العينية الناقصة لا تُعتمد ولا ترفع رأس المال ولا تدخل النقد أو الإيراد', () => {
      const s = fresh(); const cap = G.partnerSummary(s, 'P2').bal.capital, cash = G.totalCash(s), rev = G.pnl(s, null, null).revenue;
      const r = G.run(s, 'approveContribution', { id: 'CTR-K1' }, ctx);
      return { pass: !r.ok && r.error.indexOf(G.IN_KIND_MSG) === 0 && eq(G.partnerSummary(s, 'P2').bal.capital, cap) && eq(G.totalCash(s), cash) && eq(G.pnl(s, null, null).revenue, rev), detail: r.error };
    });
    T(OG, 'المساهمة العينية المكتملة تُعتمد: ترفع رأس المال فقط، دون نقد أو إيراد', () => {
      let s = fresh(); const cap = G.partnerSummary(s, 'P2').bal.capital, cash = G.totalCash(s), rev = G.pnl(s, null, null).revenue;
      let r = G.run(s, 'addContribution', { partnerId: 'P2', type: 'in_kind', amount: 4000, date: today, purpose: 'أداة', assetDesc: 'جهاز فحص عزل', valuation: 'فاتورة الشراء', ref: 'INV-ORIG-9' }, ctx); s = must(r);
      s = must(G.run(s, 'approveContribution', { id: r.id }, ctx));
      return { pass: eq(G.partnerSummary(s, 'P2').bal.capital, cap + 4000) && eq(G.totalCash(s), cash) && eq(G.pnl(s, null, null).revenue, rev) };
    });

    // فحوص سلامة البيانات التجريبية
    G.invariants(fresh()).forEach((x) => R.push({ group: 'سلامة البيانات التجريبية', name: x.name, pass: x.pass, detail: x.detail }));
    runMandatory(G, buildSeed).forEach((m) => R.push({ group: 'الاختبارات الإلزامية الاثنا عشر', name: m.n + '. ' + m.name, pass: m.pass,
      detail: 'قبل: ' + m.before + ' | العملية: ' + m.op + ' | بعد: ' + m.after + ' | المتوقع: ' + m.expected + ' | الفعلي: ' + m.actual }));
    return R;
  }

  /* الاختبارات الإلزامية الاثنا عشر — تُنفَّذ بالتسلسل على نسخة مستقلة من البيانات (لا تمس بيانات المستخدم).
     لكل اختبار: المبلغ قبل، العملية، المبلغ بعد، النتيجة المتوقعة، النتيجة الفعلية، الحكم. */
  function runMandatory(G, buildSeed) {
    const out = []; const ctx = { role: 'manager' }; const T = G.todayISO();
    const m2 = (x) => (x == null ? '—' : Number(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    const eq = (a, b) => G.C(a) === G.C(b);
    const bank = (st) => G.accountBalances(st).find((a) => a.id === 'BANK').balance;
    const cashA = (st) => G.accountBalances(st).find((a) => a.id === 'CASH').balance;
    const add = (n, name, before, op, after, expected, actual, pass) => out.push({ n, name, before, op, after, expected, actual, pass: !!pass });
    let s = buildSeed();
    const safe = (fn) => { try { return fn(); } catch (e) { return { err: e.message }; } };
    // 1
    let exId = null;
    safe(() => {
      const c0 = G.totalCash(s);
      let r = G.run(s, 'saveExtract', { projectId: 'PR1', workValue: 100000, discounts: 0, deductions: 0, retentions: 0, vatRate: 0, vatReason: 'اختبار بأرقام مبسطة دون ضريبة' }, ctx); if (!r.ok) throw new Error(r.error); s = r.state; exId = r.id;
      s = G.run(s, 'setExtractStatus', { id: exId, status: 'submitted', date: T }, ctx).state;
      r = G.run(s, 'setExtractStatus', { id: exId, status: 'approved', date: T }, ctx); if (!r.ok) throw new Error(r.error); s = r.state;
      const cA = G.totalCash(s);
      r = G.run(s, 'addCollection', { extractId: exId, amount: 40000, date: T, accountId: 'BANK', ref: 'MT-COL-1' }, ctx); if (!r.ok) throw new Error(r.error); s = r.state;
      const c = G.extractCalc(s, s.extracts.find((x) => x.id === exId));
      add(1, 'مستخلص 100,000 ← اعتماد ← تحصيل 40,000', 'النقد ' + m2(c0), 'إنشاء مستخلص 100,000 (بلا ضريبة ولا استبقاء لمطابقة المثال) واعتماده ثم تحصيل 40,000', 'النقد ' + m2(G.totalCash(s)) + ' | المتبقي ' + m2(c.remaining),
        'الاعتماد لا يغيّر النقد؛ النقد +40,000 فقط؛ المتبقي 60,000', 'تغير النقد عند الاعتماد ' + m2(cA - c0) + '، وعند التحصيل ' + m2(G.totalCash(s) - cA) + '؛ المتبقي ' + m2(c.remaining),
        eq(cA, c0) && eq(G.totalCash(s) - c0, 40000) && eq(c.remaining, 60000));
    });
    // 2
    safe(() => {
      const c0 = G.totalCash(s); const r = G.run(s, 'addCollection', { extractId: exId, amount: 70000, date: T, accountId: 'BANK', ref: 'MT-COL-2' }, ctx);
      add(2, 'محاولة تحصيل 70,000 من نفس المستخلص', 'المتبقي 60,000.00 | النقد ' + m2(c0), 'تحصيل 70,000', 'النقد ' + m2(G.totalCash(s)),
        'المنع: «المبلغ أكبر من المتبقي في المستخلص. المتبقي حالياً هو: 60000.00»', r.ok ? 'قُبل' : 'مُنع: ' + r.error, !r.ok && r.error.indexOf('المتبقي حالياً هو: 60000.00') > -1);
    });
    // 3 و 4
    let billId = null;
    safe(() => {
      const c0 = G.totalCash(s), op0 = G.pnl(s, null, null).opex;
      let r = G.run(s, 'saveExpense', { date: T, category: 'مستلزمات التشغيل', desc: 'فاتورة اختبار 5,000', vendor: 'مورد الاختبار', amount: 5000, vat: 0, docRef: 'MT-INV-5000' }, ctx); if (!r.ok) throw new Error(r.error); s = r.state; billId = r.id;
      const c1 = G.totalCash(s), op1 = G.pnl(s, null, null).opex;
      r = G.run(s, 'payExpense', { expenseId: billId, amount: 5000, date: T, accountId: 'BANK', ref: 'MT-PAY-5000' }, ctx); if (!r.ok) throw new Error(r.error); s = r.state;
      add(3, 'فاتورة مصروف 5,000 ثم سدادها', 'النقد ' + m2(c0) + ' | المصروفات ' + m2(op0), 'تسجيل الفاتورة ثم سدادها', 'النقد ' + m2(G.totalCash(s)) + ' | المصروفات ' + m2(G.pnl(s, null, null).opex),
        'تُخصم 5,000 من النقد مرة واحدة؛ المصروف يُحتسب مرة واحدة', 'التسجيل غيّر النقد ' + m2(c1 - c0) + '؛ السداد غيّره ' + m2(G.totalCash(s) - c1) + '؛ المصروفات زادت ' + m2(G.pnl(s, null, null).opex - op0),
        eq(c1, c0) && eq(G.totalCash(s) - c0, -5000) && eq(op1 - op0, 5000) && eq(G.pnl(s, null, null).opex - op0, 5000));
      const c2 = G.totalCash(s); const r2 = G.run(s, 'payExpense', { expenseId: billId, amount: 5000, date: T, accountId: 'BANK', ref: 'MT-PAY-5000-B' }, ctx);
      add(4, 'محاولة سداد نفس الفاتورة مرة أخرى', 'المتبقي على الفاتورة 0.00 | النقد ' + m2(c2), 'سداد 5,000 مرة ثانية', 'النقد ' + m2(G.totalCash(s)), 'المنع', r2.ok ? 'قُبل' : 'مُنع: ' + r2.error, !r2.ok);
    });
    // 5 و 6
    let loanId = null;
    safe(() => {
      const c0 = G.totalCash(s), rev0 = G.pnl(s, null, null).revenue, l0 = G.partnerSummary(s, 'P4').bal.loan || 0;
      let r = G.run(s, 'addContribution', { partnerId: 'P4', type: 'loan', amount: 50000, date: T, dueDate: G.addDays(T, 180), accountId: 'BANK', purpose: 'قرض اختبار', ref: 'MT-LOAN-50', status: 'approved' }, ctx); if (!r.ok) throw new Error(r.error); s = r.state; loanId = r.id;
      const l1 = G.partnerSummary(s, 'P4').bal.loan;
      add(5, 'قرض شريك 50,000', 'النقد ' + m2(c0) + ' | قرض الشريك ' + m2(l0) + ' | الإيرادات ' + m2(rev0), 'تسجيل قرض من الشريك (P4)', 'النقد ' + m2(G.totalCash(s)) + ' | قرض الشريك ' + m2(l1) + ' | الإيرادات ' + m2(G.pnl(s, null, null).revenue),
        'النقد +50,000؛ الالتزام للشريك +50,000؛ لا إيراد', 'النقد ' + m2(G.totalCash(s) - c0) + '؛ الالتزام ' + m2(l1 - l0) + '؛ الإيرادات ' + m2(G.pnl(s, null, null).revenue - rev0),
        eq(G.totalCash(s) - c0, 50000) && eq(l1 - l0, 50000) && eq(G.pnl(s, null, null).revenue, rev0));
      const c1 = G.totalCash(s), op1 = G.pnl(s, null, null).opex;
      r = G.run(s, 'settlePartner', { partnerId: 'P4', kind: 'loan_repay', sourceId: loanId, amount: 20000, date: T, accountId: 'BANK', ref: 'MT-REPAY-20' }, ctx); if (!r.ok) throw new Error(r.error); s = r.state;
      const rem = G.partnerObligations(s).find((o) => o.id === loanId).remaining;
      add(6, 'سداد 20,000 من قرض الشريك', 'النقد ' + m2(c1) + ' | رصيد القرض 50,000.00 | المصروفات ' + m2(op1), 'سداد جزء من القرض', 'النقد ' + m2(G.totalCash(s)) + ' | رصيد القرض ' + m2(rem) + ' | المصروفات ' + m2(G.pnl(s, null, null).opex),
        'النقد −20,000؛ رصيد القرض 30,000؛ لا مصروف تشغيلي', 'النقد ' + m2(G.totalCash(s) - c1) + '؛ الرصيد ' + m2(rem) + '؛ المصروفات ' + m2(G.pnl(s, null, null).opex - op1),
        eq(G.totalCash(s) - c1, -20000) && eq(rem, 30000) && eq(G.pnl(s, null, null).opex, op1));
    });
    // 7 و 8
    let pexp = null;
    safe(() => {
      const c0 = G.totalCash(s), op0 = G.pnl(s, null, null).opex, pb0 = G.partnerSummary(s, 'P2').bal.expense || 0;
      let r = G.run(s, 'saveExpense', { date: T, category: 'صيانة المركبات', desc: 'مصروف دفعه الشريك — اختبار', vendor: 'ورشة', amount: 3000, vat: 0, funding: 'partner', partnerId: 'P2', docRef: 'MT-PEXP-3000' }, ctx); if (!r.ok) throw new Error(r.error); s = r.state;
      pexp = s.expenses.find((x) => x.id === r.id);
      const pb1 = G.partnerSummary(s, 'P2').bal.expense;
      add(7, 'مصروف 3,000 دفعه شريك', 'النقد ' + m2(c0) + ' | المصروفات ' + m2(op0) + ' | المستحق للشريك ' + m2(pb0), 'تسجيل المصروف بتمويل «شريك» (P2)', 'النقد ' + m2(G.totalCash(s)) + ' | المصروفات ' + m2(G.pnl(s, null, null).opex) + ' | المستحق للشريك ' + m2(pb1),
        'المصروف مرة واحدة +3,000؛ المستحق للشريك +3,000؛ النقد لا يتغير', 'المصروفات ' + m2(G.pnl(s, null, null).opex - op0) + '؛ المستحق ' + m2(pb1 - pb0) + '؛ النقد ' + m2(G.totalCash(s) - c0),
        eq(G.pnl(s, null, null).opex - op0, 3000) && eq(pb1 - pb0, 3000) && eq(G.totalCash(s), c0));
      const c1 = G.totalCash(s), op1 = G.pnl(s, null, null).opex;
      r = G.run(s, 'settlePartner', { partnerId: 'P2', kind: 'expense_reimburse', sourceId: pexp.linkedContributionId, amount: 3000, date: T, accountId: 'BANK', ref: 'MT-REIMB-3000' }, ctx); if (!r.ok) throw new Error(r.error); s = r.state;
      const rem = G.partnerObligations(s).find((o) => o.id === pexp.linkedContributionId).remaining;
      add(8, 'سداد 3,000 للشريك', 'النقد ' + m2(c1) + ' | المستحق عن هذا المصروف 3,000.00', 'رد المصروف للشريك', 'النقد ' + m2(G.totalCash(s)) + ' | المستحق ' + m2(rem) + ' | المصروفات ' + m2(G.pnl(s, null, null).opex),
        'النقد −3,000؛ المستحق صفر؛ لا مصروف إضافي', 'النقد ' + m2(G.totalCash(s) - c1) + '؛ المستحق ' + m2(rem) + '؛ المصروفات ' + m2(G.pnl(s, null, null).opex - op1),
        eq(G.totalCash(s) - c1, -3000) && eq(rem, 0) && eq(G.pnl(s, null, null).opex, op1));
    });
    // 9
    safe(() => {
      const t0 = G.totalCash(s), b0 = bank(s), k0 = cashA(s);
      const r = G.run(s, 'addTransfer', { from: 'BANK', to: 'CASH', amount: 10000, date: T }, ctx); if (!r.ok) throw new Error(r.error); s = r.state;
      add(9, 'تحويل 10,000 من البنك إلى الصندوق', 'البنك ' + m2(b0) + ' | الصندوق ' + m2(k0) + ' | الإجمالي ' + m2(t0), 'تحويل داخلي', 'البنك ' + m2(bank(s)) + ' | الصندوق ' + m2(cashA(s)) + ' | الإجمالي ' + m2(G.totalCash(s)),
        'الصندوق +10,000؛ البنك −10,000؛ الإجمالي ثابت', 'الصندوق ' + m2(cashA(s) - k0) + '؛ البنك ' + m2(bank(s) - b0) + '؛ الإجمالي ' + m2(G.totalCash(s) - t0),
        eq(cashA(s) - k0, 10000) && eq(bank(s) - b0, -10000) && eq(G.totalCash(s), t0));
    });
    // 10 و 11
    safe(() => {
      // نسب المخصصات كما هي في الإعدادات (التجديدات 5% من الربح التشغيلي)
      let r;
      if (s.settings.reserveRules.renewals.pct !== 5 || s.settings.reserveRules.renewals.base !== 'op') throw new Error('نسبة مخصص التجديدات ليست 5% من الربح التشغيلي');
      const from = G.addDays(s.distributions[s.distributions.length - 1].to, 1);
      const pv = G.distributionPreview(s, { from, to: T });
      const big = G.run(s, 'approveDistribution', { from, to: T, amount: G.r2(pv.maxDist + 1000), confirm: true }, ctx);
      add(10, 'محاولة توزيع أرباح أكبر من الحد الآمن', 'الحد الآمن ' + m2(pv.maxDist) + ' (النقد ' + m2(pv.cash) + ' − الالتزامات ' + m2(pv.oblTotal) + ' − المخصصات ' + m2(pv.reservesCash) + ' − حد الأمان ' + m2(pv.safety) + ')', 'اعتماد توزيع ' + m2(pv.maxDist + 1000), 'لا توزيع جديد',
        'المنع مع ذكر السبب', big.ok ? 'قُبل' : 'مُنع: ' + big.error, !big.ok && /يتجاوز الحد الأعلى/.test(big.error));
      const amt = G.r2(Math.min(pv.maxDist, 30000));
      const c0 = G.totalCash(s);
      r = G.run(s, 'approveDistribution', { from, to: T, amount: amt, confirm: true }, ctx); if (!r.ok) throw new Error(r.error); s = r.state;
      const dist = s.distributions[s.distributions.length - 1];
      const cA = G.totalCash(s);
      const sh = dist.snapshot.shares.find((x) => x.partnerId === 'P2');
      const part = G.r2(sh.amount / 2);
      r = G.run(s, 'settlePartner', { partnerId: 'P2', kind: 'dividend_pay', sourceId: dist.id, amount: part, date: T, accountId: 'BANK', ref: 'MT-DIV-P2' }, ctx); if (!r.ok) throw new Error(r.error); s = r.state;
      const ob = G.partnerObligations(s).filter((o) => o.distId === dist.id);
      const appr = G.sum(ob, (o) => o.principal), paid = G.sum(ob, (o) => o.paid), rem = G.sum(ob, (o) => o.remaining);
      add(11, 'اعتماد توزيع ثم صرف جزء منه', 'النقد ' + m2(c0), 'اعتماد توزيع ' + m2(amt) + ' ثم صرف ' + m2(part) + ' لشريك واحد', 'المعتمد ' + m2(appr) + ' | المدفوع ' + m2(paid) + ' | المتبقي ' + m2(rem) + ' | النقد ' + m2(G.totalCash(s)),
        'الاعتماد لا يغيّر النقد؛ المدفوع منفصل عن المعتمد؛ المتبقي = المعتمد − المدفوع', 'تغير النقد عند الاعتماد ' + m2(cA - c0) + '؛ عند الصرف ' + m2(G.totalCash(s) - cA) + '؛ المتبقي ' + m2(rem),
        eq(cA, c0) && eq(appr, amt) && eq(paid, part) && eq(rem, amt - part) && eq(G.totalCash(s) - cA, -part));
    });
    // 12
    safe(() => {
      const h = G.healthCheck(s);
      const okAll = h.length === 12 && h.every((x) => x.status === 'ok');
      // التحقق من أن الفحص يكشف الأخطاء فعلاً: نسخة تالفة عمداً
      const bad = G.clone(s);
      bad.collections.push({ id: 'BAD-C', no: 'RV-BAD', extractId: exId, date: T, amount: 99999, applied: 99999, excess: 0, accountId: 'BANK', ref: '' });
      bad.payments.push({ id: 'BAD-P', no: 'PV-BAD', expenseId: billId, date: T, amount: 5000, accountId: 'BANK', ref: '' });
      bad.distributions[bad.distributions.length - 1].amount += 500;
      const hb = G.healthCheck(bad);
      const caught = [1, 2, 3, 7].filter((n) => hb.find((x) => x.n === n).status === 'err');
      add(12, 'تشغيل فحص سلامة المنصة', '—', 'تشغيل الفحوص الاثني عشر على البيانات بعد الاختبارات 1–11، ثم على نسخة أُفسدت عمداً', 'سليم ' + h.filter((x) => x.status === 'ok').length + ' / تحذير ' + h.filter((x) => x.status === 'warn').length + ' / خطأ ' + h.filter((x) => x.status === 'err').length,
        'كل فحص يعرض نتيجة (سليم/تحذير/خطأ)؛ البيانات السليمة كلها سليمة؛ النسخة التالفة تُكشف', 'البيانات السليمة: ' + (okAll ? '12 سليم' : h.filter((x) => x.status !== 'ok').map((x) => x.n + ':' + x.status).join('، ')) + ' | النسخة التالفة: كُشفت الفحوص ' + caught.join('، '),
        okAll && caught.length === 4);
    });
    for (let i = 1; i <= 12; i++) if (!out.some((x) => x.n === i)) out.push({ n: i, name: 'الاختبار ' + i, before: '—', op: '—', after: '—', expected: '—', actual: 'تعذر التنفيذ', pass: false });
    return out.sort((a, b) => a.n - b.n);
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { runSelfTests, runMandatory }; else root.GXTests = { runSelfTests, runMandatory };
})(typeof window !== 'undefined' ? window : globalThis);