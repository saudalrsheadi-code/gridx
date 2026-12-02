/* ============================================================
   GRID X — المستندات ونماذج الإدخال
   ============================================================ */
const today = () => G.todayISO();
const pName = (s, id) => (s.partners.find((p) => p.id === id) || {}).name || '—';
const prName = (s, id) => (s.projects.find((p) => p.id === id) || {}).name || 'غير مرتبط بمشروع';
const accName = (s, id) => (s.accounts.find((a) => a.id === id) || {}).name || '—';
const techName = (s, id) => (s.technicians.find((t) => t.id === id) || {}).name || '—';
const accOptions = (s, onlyActive = true) => G.accountBalances(s).filter((a) => !onlyActive || a.active !== false).map((a) => [a.id, a.name + ' — ' + money(a.balance) + ' ر.س']);
const defAcc = (s, type) => { const a = s.accounts.filter((x) => x.active !== false); const m = a.find((x) => x.type === type) || a[0]; return m ? m.id : ''; };
const METHODS = ['تحويل بنكي', 'نقداً', 'شيك', 'بطاقة مدى', 'عهدة ميدانية'];

/* ---------- منشئات المستندات ---------- */
const Docs = {
  receipt(s, c) {
    const x = s.extracts.find((e) => e.id === c.extractId) || {};
    return { title: 'سند قبض', no: c.no, date: c.date, rows: [['استلمنا من', 'الشركة السعودية للطاقة'], ['وذلك عن', 'تحصيل المستخلص ' + x.no + ' — ' + prName(s, x.projectId)], ['الحساب المستلِم', accName(s, c.accountId)], ['طريقة الدفع', c.method], ['المرجع', c.ref || '—'], ['المطبّق على المستخلص', money(c.applied) + ' ر.س' + (c.excess ? ' (زيادة ' + money(c.excess) + ' سُجّلت دفعة مقدمة)' : '')]], total: c.amount, notes: c.notes };
  },
  payment(s, p) {
    const e = s.expenses.find((x) => x.id === p.expenseId) || {};
    const c = G.expenseCalc(s, e);
    return { title: 'سند صرف', no: p.no, date: p.date, rows: [['صرفنا إلى', e.vendor || '—'], ['وذلك عن', e.no + ' — ' + e.desc], ['التصنيف', e.category], ['المشروع', prName(s, e.projectId)], ['من حساب', accName(s, p.accountId)], ['طريقة الدفع', p.method], ['المرجع', p.ref || '—'], ['إجمالي الفاتورة / المتبقي بعد السند', money(c.total) + ' / ' + money(c.remaining) + ' ر.س']], total: p.amount };
  },
  settlement(s, t) {
    const title = t.kind === 'advance_refund' ? 'سند استرداد سلفة' : t.kind === 'dividend_pay' ? 'سند صرف أرباح معتمدة' : 'سند سداد مستحقات شريك';
    let src = '—';
    if (t.kind === 'dividend_pay') { const d = s.distributions.find((x) => x.id === t.sourceId); src = d ? d.no + ' — ' + d.label : '—'; }
    else if (t.sourceId) { const k = s.contributions.find((x) => x.id === t.sourceId); src = k ? k.no + ' — ' + G.CONTRIB_TYPES[k.type] + ' (' + money(k.amount) + ' ر.س)' : '—'; }
    return { title, no: t.no, date: t.date, rows: [['الشريك', pName(s, t.partnerId)], ['نوع العملية', G.SETTLE_KINDS[t.kind]], ['الالتزام المرتبط', src], ['الرصيد قبل السداد', t.before != null ? money(t.before) + ' ر.س' : '—'], ['الرصيد بعد السداد', t.before != null ? money(G.r2(t.before - t.applied)) + ' ر.س' : '—'], ['من حساب', accName(s, t.accountId)], ['طريقة الدفع', t.method], ['المرجع', t.ref || '—']], total: t.amount, notes: (t.excess ? 'زيادة ' + money(t.excess) + ' ر.س سُجّلت مبلغاً مديناً على الشريك. ' : '') + (t.notes || '') };
  },
  contribution(s, k) {
    return { title: 'سند مساهمة إضافية', no: k.no, date: k.date, status: k.status === 'approved' ? 'معتمد' : 'بانتظار الاعتماد', rows: [['الشريك', pName(s, k.partnerId)], ['نوع المساهمة', G.CONTRIB_TYPES[k.type]], ['التصنيف المحاسبي', { capital: 'حقوق ملكية', in_kind: 'حقوق ملكية (غير نقدية)', loan: 'التزام على المؤسسة', advance: 'التزام على المؤسسة', expense_paid: 'التزام على المؤسسة (رد مصروف)' }[k.type]], ['الغرض', k.purpose || '—'], ['طريقة الدفع', k.method], ['الحساب المستلِم', k.accountId ? accName(s, k.accountId) : 'لا يوجد (غير نقدية)'], ['المرجع', k.ref || '—']].concat(k.type === 'loan' ? [['تاريخ الاستحقاق', k.dueDate], ['شروط القرض', k.interest || 'بدون فوائد'], ['جدول السداد', k.schedule || '—']] : []).concat(k.type === 'in_kind' ? [['طريقة التقييم', k.valuation]] : []), total: k.amount, notes: k.notes };
  },
  distribution(s, d) {
    const sn = d.snapshot;
    return { title: 'سند تصفية أرباح', no: d.no, date: d.approvedDate, status: 'معتمد', rows: [['الفترة', d.from + ' إلى ' + d.to], ['الإيرادات المعتمدة', money(sn.revenue) + ' ر.س'], ['المصروفات التشغيلية', money(sn.opex) + ' ر.س'], ['الربح التشغيلي', money(sn.opProfit) + ' ر.س'], ['خسائر مرحلة مطفأة', money(sn.carriedLoss) + ' ر.س'], ['المخصصات', sn.reserves.map((r) => r.label + ' ' + r.pct + '% = ' + money(r.amount)).join(' | ')], ['الحد الأعلى القابل للتوزيع', money(sn.maxDist) + ' ر.س'], ['أرباح محتجزة بعد التوزيع', money(sn.retained) + ' ر.س']],
      lineHead: ['الشريك', 'الدور', 'النسبة', 'الحصة المعتمدة'], lines: sn.shares.map((x) => [pName(s, x.partnerId), x.role === 'operating' ? 'تشغيلي' : 'رأسمالي', x.role === 'operating' ? x.pct + '% من الإجمالي' : x.pct + '% من حصة الرأسماليين', x.amount]), total: d.amount, totalLabel: 'إجمالي الأرباح المعتمدة للتوزيع', notes: 'الأرباح المعتمدة تصبح مستحقة للشركاء ولا تُعد مدفوعة إلا بسندات صرف مستقلة.' };
  },
  statement(s, pid, from, to) {
    const st = G.partnerStatement(s, pid, from, to);
    return { title: 'كشف حساب شريك', no: 'ST-' + pid + '-' + (to || today()), date: to || today(), rows: [['الشريك', pName(s, pid)], ['الفترة', (from || 'البداية') + ' إلى ' + (to || 'اليوم')]].concat(st.cats.map((c) => [c.label, 'افتتاحي ' + money(c.opening) + ' | زيادة ' + money(c.inc) + ' | نقص ' + money(c.dec) + ' | ختامي ' + money(c.closing)])),
      lineHead: ['التاريخ', 'البيان', 'الفئة', 'المبلغ'], lines: st.entries.map((e) => [e.date, e.desc, G.PARTNER_CATS[e.cat], e.amount]) };
  },
  extract(s, x) {
    const c = G.extractCalc(s, x);
    return { title: 'تقرير مستخلص', no: x.no, date: x.submitDate || x.createdDate, status: G.EXTRACT_STATUS[c.display], rows: [['المشروع', prName(s, x.projectId)], ['العميل', 'الشركة السعودية للطاقة'], ['فترة العمل', (x.periodFrom || '—') + ' إلى ' + (x.periodTo || '—')], ['قيمة الأعمال', money(x.workValue)], ['الخصومات', money(x.discounts)], ['صافي القيمة الخاضعة للضريبة', money(c.taxable)], ['ضريبة القيمة المضافة ' + c.rate + '%', money(c.vat)], ['إجمالي المستخلص', money(c.total)], ['الاستقطاعات (محتجزات)', money(x.retentions)], ['المعتمد (قبل الضريبة)', money(c.approvedTaxable)], ['المعتمد شاملاً الضريبة', money(c.approvedTotal)], ['المحصّل', money(c.collected)], ['المتبقي (منه محتجزات ' + money(c.retentionHeld) + ')', money(c.remaining)], ['تاريخ الاستحقاق المتوقع', x.dueDate || '—']],
      lineHead: ['سند القبض', 'التاريخ', 'الحساب', 'المبلغ'], lines: c.collections.map((k) => [k.no, k.date, accName(s, k.accountId), k.applied]), notes: x.notes };
  },
  expense(s, e) {
    const c = G.expenseCalc(s, e);
    return { title: 'تقرير مصروف', no: e.no, date: e.date, status: G.PAY_STATUS[c.pay], rows: [['التصنيف', e.category + (e.capex ? ' (رأسمالي)' : '')], ['المورد / المستفيد', e.vendor || '—'], ['الوصف', e.desc], ['المشروع', prName(s, e.projectId)], ['المبلغ قبل الضريبة', money(e.amount)], ['ضريبة القيمة المضافة', money(e.vat)], ['الإجمالي', money(c.total)], ['مصدر التمويل', e.funding === 'partner' ? 'دفعه الشريك ' + pName(s, e.partnerId) + ' نيابة عن المؤسسة' : 'حساب المؤسسة'], ['المدفوع / المتبقي', money(c.paid) + ' / ' + money(c.remaining)], ['رقم الفاتورة', e.docRef || 'غير مُدخل']],
      lineHead: ['سند الصرف', 'التاريخ', 'الحساب', 'المبلغ'], lines: c.payments.map((p) => [p.no, p.date, accName(s, p.accountId), p.amount]), total: c.total, notes: e.notes };
  }
};

/* ---------- نموذج المستخلص ---------- */
function ExtractForm({ onClose, x }) {
  const { state: s, act } = useApp();
  const [f, set, , draft] = useForm(x ? { id: x.id, projectId: x.projectId, periodFrom: x.periodFrom || '', periodTo: x.periodTo || '', workValue: x.workValue, discounts: x.discounts, deductions: x.deductions || 0, retentions: x.retentions, retentionRelease: x.retentionRelease || '', vatRate: x.vatRate, vatReason: x.vatReason || '', dueDate: x.dueDate || '', notes: x.notes || '' }
    : { projectId: '', periodFrom: '', periodTo: '', workValue: '', discounts: 0, deductions: 0, retentions: 0, retentionRelease: '', vatRate: !G.vatRegNow(s) ? 0 : s.settings.vatRate == null ? 15 : s.settings.vatRate, vatReason: '', dueDate: '', notes: '' }, x ? null : 'extract');
  const locked = x && !['draft', 'review', 'submitted'].includes(x.status);
  const exR = s.settings.vatRate == null || s.settings.vatRate === '' ? 15 : Number(s.settings.vatRate);
  const exReg = G.vatRegNow(s);
  const exRates = (exReg ? [[String(exR), exR + '%']].concat(exR > 0 ? [['0', '0% — معفى أو خارج النطاق (يحتاج سبباً)']] : []) : [['0', '0% — المؤسسة غير مسجلة ضريبياً']]).concat(x && Number(x.vatRate) !== exR && Number(x.vatRate) !== 0 ? [[String(x.vatRate), x.vatRate + '% (قيمة سابقة غير مدعومة)']] : []);
  const calc = G.extractCalc(s, Object.assign({ id: '_' }, f, { status: 'draft' }));
  const submit = () => { const r = act('saveExtract', f); if (r.ok) { draft.clear(); onClose(); } };
  return html`<${Modal} title=${x ? 'تعديل المستخلص ' + x.no : 'إضافة مستخلص جديد'} onClose=${onClose} footer=${html`<button className="btn primary" onClick=${submit}>${x ? 'حفظ التعديلات' : 'حفظ كمسودة'}</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <${DraftNote} draft=${draft} />
    ${locked ? html`<${Callout} kind="info">المستخلص معتمد؛ القيم المالية مقفلة ويمكن تعديل الملاحظات وتاريخ الإفراج عن الاستبقاء فقط.<//>` : null}
    <div className="form">
      <${Field} label="المشروع" req id="ex-p" full><${Sel} id="ex-p" value=${f.projectId} onChange=${set('projectId')} options=${s.projects.map((p) => [p.id, p.code + ' — ' + p.name])} /><//>
      <${Field} label="فترة العمل من" id="ex-f"><input id="ex-f" type="date" value=${f.periodFrom} disabled=${locked} onInput=${set('periodFrom')} /><//>
      <${Field} label="إلى" id="ex-t"><input id="ex-t" type="date" value=${f.periodTo} disabled=${locked} onInput=${set('periodTo')} /><//>
      <${Field} label="قيمة الأعمال المنفذة" req id="ex-w" f="workValue"><${MoneyIn} id="ex-w" value=${f.workValue} onChange=${set('workValue')} readOnly=${locked} /><//>
      <${Field} label="الخصومات" id="ex-d" f="discounts" hint="تخفض قيمة الأعمال قبل الضريبة (مثل بنود غير مقبولة)."><${MoneyIn} id="ex-d" value=${f.discounts} onChange=${set('discounts')} readOnly=${locked} /><//>
      <${Field} label="الاستقطاعات" id="ex-q" f="deductions" hint="مبالغ يقتطعها العميل نهائياً (غرامات أو خصومات) بعد الضريبة."><${MoneyIn} id="ex-q" value=${f.deductions} onChange=${set('deductions')} readOnly=${locked} /><//>
      <${Field} label="الاستبقاء (ضمان محتجز)" id="ex-r" f="retentions" hint="جزء من المستحق لنا، لا يُطالب به قبل تاريخ الإفراج."><${MoneyIn} id="ex-r" value=${f.retentions} onChange=${set('retentions')} readOnly=${locked} /><//>
      <${Field} label="تاريخ الإفراج عن الاستبقاء" id="ex-rr" f="retentionRelease"><input id="ex-rr" type="date" value=${f.retentionRelease} onInput=${set('retentionRelease')} /><//>
      <${Field} label="نسبة ضريبة القيمة المضافة" id="ex-v" f="vatRate" hint=${'النسبة المعتمدة في الإعدادات ' + exR + '%. الصفر يحتاج سبباً ومراجعة المحاسب.'}>${locked ? html`<input id="ex-v" value=${f.vatRate + '%'} disabled />` : html`<${Sel} id="ex-v" value=${String(f.vatRate)} onChange=${set('vatRate')} placeholder=${false} options=${exRates} />`}<//>
      ${Number(f.vatRate) === 0 && exR > 0 && exReg ? html`<${Field} label="سبب اختلاف الضريبة" req id="ex-vr" f="vatReason" full hint="مثال: أعمال خارج نطاق الضريبة وفق خطاب العميل رقم …"><input id="ex-vr" value=${f.vatReason} disabled=${locked} onInput=${set('vatReason')} /><//>` : null}
      <${Field} label="تاريخ الاستحقاق المتوقع" id="ex-due"><input id="ex-due" type="date" value=${f.dueDate} disabled=${locked} onInput=${set('dueDate')} /><//>
      <${Field} label="ملاحظات" id="ex-n" full><textarea id="ex-n" value=${f.notes} onInput=${set('notes')}></textarea><//>
    </div>
    <div className="calc-box">
      <div className="kv"><span>صافي القيمة الخاضعة للضريبة</span><${M} v=${calc.taxable} /></div>
      <div className="kv"><span>ضريبة القيمة المضافة</span><${M} v=${calc.vat} /></div>
      <div className="kv"><span>إجمالي المستخلص شاملاً الضريبة</span><${M} v=${calc.total} /></div>
      <div className="kv"><span>الاستقطاعات</span><${M} v=${-(Number(f.deductions) || 0)} /></div>
      <div className="kv tot"><span>إجمالي المستحق لنا</span><${M} v=${G.r2(calc.total - (Number(f.deductions) || 0))} /></div>
      <div className="kv"><span>منه استبقاء محتجز لا يُطالب به الآن</span><${M} v=${G.r2(Number(f.retentions) || 0)} /></div>
      <div className="kv strong"><span>المستحق القابل للتحصيل الآن</span><${M} v=${G.r2(calc.total - (Number(f.deductions) || 0) - (Number(f.retentions) || 0))} /></div>
    </div>
  <//>`;
}

/* ---------- تغيير حالة المستخلص ---------- */
function ExtractStatusForm({ onClose, x }) {
  const { state: s, act } = useApp();
  const c = G.extractCalc(s, x);
  const next = { draft: ['review', 'submitted', 'cancelled'], review: ['draft', 'submitted', 'cancelled'], submitted: ['approved', 'partial', 'rejected', 'cancelled'], approved: ['collecting'], partial: ['collecting'], rejected: ['draft'] }[x.status] || [];
  const [f, set] = useForm({ id: x.id, status: next[0] || '', date: today(), approvedTaxable: c.taxable, deductions: x.deductions || 0, dueDate: x.dueDate || G.addDays(today(), 30), note: '' });
  const submit = () => { const r = act('setExtractStatus', f); if (r.ok) onClose(); };
  if (!next.length) return html`<${Modal} title="تغيير الحالة" onClose=${onClose}><${Callout} kind="info">لا توجد حالات تالية متاحة لهذا المستخلص (${G.EXTRACT_STATUS[c.display]}).<//><//>`;
  return html`<${Modal} title=${'تغيير حالة ' + x.no} sub=${'الحالة الحالية: ' + G.EXTRACT_STATUS[x.status]} onClose=${onClose} footer=${html`${f.status === 'cancelled' || f.status === 'rejected' ? html`<button className="btn danger" onClick=${submit}>${f.status === 'cancelled' ? 'إلغاء المستخلص ' + x.no : 'تسجيل رفض ' + x.no}</button>` : html`<button className="btn primary" onClick=${submit}>تأكيد تغيير الحالة</button>`}<button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <div className="form">
      <${Field} label="الحالة الجديدة" req id="st-s"><${Sel} id="st-s" value=${f.status} onChange=${set('status')} placeholder=${false} options=${next.map((k) => [k, G.EXTRACT_STATUS[k]])} /><//>
      <${Field} label="تاريخ الإجراء" req id="st-d" f="date" past><input id="st-d" type="date" value=${f.date} onInput=${set('date')} /><//>
      ${f.status === 'approved' || f.status === 'partial' ? html`<${Field} label="الاستقطاعات عند الاعتماد" id="st-q" f="deductions" hint="غرامات أو خصومات يقتطعها العميل نهائياً؛ صفر إن لم توجد."><${MoneyIn} id="st-q" value=${f.deductions} onChange=${set('deductions')} /><//>` : null}
      ${f.status === 'partial' ? html`<${Field} label="المبلغ المعتمد (قبل الضريبة)" req id="st-a" f="approvedTaxable" hint=${'من أصل ' + money(c.taxable) + ' ر.س'}><${MoneyIn} id="st-a" value=${f.approvedTaxable} onChange=${set('approvedTaxable')} /><//>` : null}
      ${f.status === 'approved' || f.status === 'partial' ? html`<${Field} label="تاريخ الاستحقاق المتوقع للتحصيل" id="st-due"><input id="st-due" type="date" value=${f.dueDate} onInput=${set('dueDate')} /><//>` : null}
      <${Field} label="ملاحظة" id="st-n" full><input id="st-n" value=${f.note} onInput=${set('note')} /><//>
    </div>
    ${f.status === 'cancelled' ? html`<${Callout} kind="err">إلغاء ${x.no} نهائي: لن يمكن تعديله أو رفعه أو تحصيله بعد ذلك.<//>` : null}
    ${f.status === 'rejected' ? html`<${Callout} kind="warn">سيُسجَّل رفض العميل للمستخلص ${x.no}. يمكن إعادته إلى مسودة لاحقاً لتصحيحه ورفعه من جديد.<//>` : null}
    ${f.status === 'approved' || f.status === 'partial' ? html`<${Callout} kind="info">الاعتماد يُثبت الإيراد محاسبياً، لكنه لا يرفع الرصيد النقدي. يتغير النقد فقط عند تسجيل التحصيل.<//>` : null}
  <//>`;
}

/* ---------- التحصيل ---------- */
function CollectionForm({ onClose, x }) {
  const { state: s, act, openDoc } = useApp();
  const approved = s.extracts.filter((e) => { const c = G.extractCalc(s, e); return c.isApproved && c.collectLimit > 0; });
  const [f, set] = useForm({ extractId: x ? x.id : (approved[0] || {}).id || '', amount: '', date: today(), accountId: defAcc(s, 'bank'), method: 'تحويل بنكي', ref: '', notes: '' });
  const ex = s.extracts.find((e) => e.id === f.extractId);
  const c = ex ? G.extractCalc(s, ex) : null;
  const over = c && f.amount !== '' && G.C(f.amount) > G.C(c.collectLimit);
  const submit = () => { const r = act('addCollection', f); if (r.ok) { onClose(); const col = r.state.collections.find((k) => k.id === r.id); openDoc(Docs.receipt(r.state, col)); } };
  return html`<${Modal} title="تسجيل تحصيل مستخلص" onClose=${onClose} footer=${html`<button className="btn primary" onClick=${submit}>تسجيل التحصيل وإصدار سند قبض</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    ${!approved.length && !x ? html`<${Callout} kind="warn">لا توجد مستخلصات معتمدة بأرصدة متبقية. اعتمد مستخلصاً أولاً.<//>` : null}
    <div className="form">
      <${Field} label="المستخلص" req id="co-x" full><${Sel} id="co-x" value=${f.extractId} onChange=${set('extractId')} options=${(x ? [x] : approved).map((e) => [e.id, e.no + ' — ' + prName(s, e.projectId)])} /><//>
      ${c ? html`<div className="full calc-box">
        <div className="kv"><span>إجمالي المستحق لنا</span><${M} v=${c.totalDue} /></div>
        <div className="kv"><span>المحصّل سابقاً</span><${M} v=${c.collected} /></div>
        <div className="kv"><span>استبقاء محتجز ${c.retentionReleased ? '(أُفرج عنه)' : 'لا يُطالب به الآن'}</span><${M} v=${c.retentionHeld} /></div>
        <div className="kv tot"><span>المتبقي للتحصيل الآن</span><${M} v=${c.collectLimit} /></div>
      </div>` : null}
      <${Field} label="مبلغ التحصيل" req id="co-a" f="amount" err=${over ? 'المبلغ أكبر من المتبقي في المستخلص. المتبقي حالياً هو: ' + money(c.collectLimit) + ' ر.س.' : null}><${MoneyIn} id="co-a" value=${f.amount} onChange=${set('amount')} /><//>
      <${Field} label="تاريخ التحصيل" req id="co-d" f="date" past><input id="co-d" type="date" value=${f.date} onInput=${set('date')} /><//>
      <${Field} label="الحساب المستلِم" req id="co-ac" f="accountId"><${Sel} id="co-ac" value=${f.accountId} onChange=${set('accountId')} options=${accOptions(s)} /><//>
      <${Field} label="طريقة الدفع" id="co-m"><${Sel} id="co-m" value=${f.method} onChange=${set('method')} placeholder=${false} options=${METHODS} /><//>
      <${Field} label="رقم المرجع / الحوالة" id="co-r" full f="ref"><input id="co-r" value=${f.ref} onInput=${set('ref')} /><//>
    </div>
  <//>`;
}

/* ---------- المصروف ---------- */
function ExpenseForm({ onClose, e, preset, quick }) {
  const { state: s, act } = useApp();
  const p = preset || {};
  const [f, set, setF, draft] = useForm(e ? { id: e.id, date: e.date, category: e.category, projectId: e.projectId || '', vendor: e.vendor, desc: e.desc, amount: e.amount, vat: e.vat, vatReason: e.vatReason || '', dueDate: e.dueDate || '', capex: e.capex, docRef: e.docRef, notes: e.notes, receipt: e.receipt, funding: e.funding }
    : { date: p.date || today(), category: p.category || '', projectId: '', vendor: p.vendor || '', desc: p.desc || '', amount: p.amount || '', vat: p.vat != null ? p.vat : '', vatAuto: p.vat == null, vatReason: '', dupConfirm: false, dupReason: '', dueDate: p.dueDate || '', capex: false, docRef: '', notes: '', receipt: null, funding: 'company', partnerId: '', payNow: true, accountId: defAcc(s, 'bank'), method: 'تحويل بنكي', obligationId: p.obligationId || null, odometer: '', liters: '' }, (e || preset) ? null : 'expense');
  const vR = s.settings.vatRate == null || s.settings.vatRate === '' ? 15 : Number(s.settings.vatRate);
  const vatVal = f.vatAuto && G.vatRegAt(s, f.date || today()) ? G.r2((Number(f.amount) || 0) * vR / 100) : f.vat;
  const vExp = G.r2((Number(f.amount) || 0) * vR / 100), vTol = Math.max(0.10, G.r2(vExp * 0.002));
  const vatLow = !f.vatAuto && Number(vatVal) > 0 && Number(vatVal) < vExp - vTol;
  const total = G.r2((Number(f.amount) || 0) + (Number(vatVal) || 0));
  const sim = !e ? G.similarExpense(s, Object.assign({}, f, { vat: vatVal })) : null;
  const submit = () => { const r = act('saveExpense', Object.assign({}, f, { vat: vatVal })); if (r.ok) { draft.clear(); onClose(); } };
  const fund = (v) => setF((o) => Object.assign({}, o, { funding: v }));
  return html`<${Modal} title=${e ? 'تعديل ' + e.no : quick === 'fuel' ? 'تسجيل وقود' : 'تسجيل مصروف / فاتورة'} size="wide" onClose=${onClose} footer=${html`<button className="btn primary" onClick=${submit}>${e ? 'حفظ التعديلات' : 'حفظ المصروف'}</button><button className="btn" onClick=${onClose}>إلغاء</button><span className="sp"></span><span className="strong num" style=${{ alignSelf: 'center' }}>الإجمالي: ${money(total)} ر.س</span>`}>
    <${DraftNote} draft=${draft} />
    <div className="form">
      <${Field} label="التاريخ" req id="e-d" f="date" past><input id="e-d" type="date" value=${f.date} onInput=${set('date')} /><//>
      <${Field} label="التصنيف" req id="e-c" f="category"><${Sel} id="e-c" value=${f.category} onChange=${set('category')} options=${s.settings.categories} /><//>
      <${Field} label="الوصف" req id="e-desc" full f="desc"><input id="e-desc" value=${f.desc} onInput=${set('desc')} placeholder="مثال: نهايات كابلات 13.8 ك.ف" /><//>
      <${Field} label="المورد أو المستفيد" id="e-v" hint="اختر من الموردين السابقين أو اكتب اسماً جديداً"><input id="e-v" list="e-v-list" value=${f.vendor} onInput=${set('vendor')} /><datalist id="e-v-list">${Array.from(new Set(s.expenses.map((x) => (x.vendor || '').trim()).filter(Boolean))).sort().map((v) => html`<option key=${v} value=${v} />`)}</datalist><//>
      <${Field} label="المشروع المرتبط" id="e-p"><${Sel} id="e-p" value=${f.projectId} onChange=${set('projectId')} placeholder="غير مرتبط (مصروف عام)" options=${s.projects.map((x) => [x.id, x.code + ' — ' + x.name])} /><//>
      <${Field} label="المبلغ قبل الضريبة" req id="e-a" f="amount"><${MoneyIn} id="e-a" value=${f.amount} onChange=${set('amount')} /><//>
      <${Field} label="ضريبة القيمة المضافة" id="e-vat" hint=${f.vatAuto ? 'محسوبة ' + vR + '% تلقائياً' : 'لا تتجاوز ' + vR + '% من المبلغ قبل الضريبة؛ صفر إن لم تنطبق'} f="vat">
        <div className="row" style=${{ flexWrap: 'nowrap' }}><div style=${{ flex: 1 }}><${MoneyIn} id="e-vat" value=${vatVal} readOnly=${f.vatAuto} onChange=${set('vat')} /></div>
        <label className="check small" style=${{ whiteSpace: 'nowrap' }}><input type="checkbox" checked=${!!f.vatAuto} onChange=${(ev) => setF((o) => Object.assign({}, o, { vatAuto: ev.target.checked, vat: ev.target.checked ? o.vat : G.r2((Number(o.amount) || 0) * vR / 100) }))} />${vR}% تلقائياً</label></div><//>
      ${vatLow || f.vatReason ? html`<${Field} label="سبب اختلاف الضريبة" req=${vatLow} id="e-vr" f="vatReason" full hint=${'الضريبة أقل من ' + vR + '% (المتوقع ' + vExp.toFixed(2) + '). مثال: الفاتورة تضم بنوداً معفاة.'}><input id="e-vr" value=${f.vatReason} onInput=${set('vatReason')} /><//>` : null}
      <${Field} label="رقم الفاتورة" id="e-ref" f="docRef"><input id="e-ref" value=${f.docRef} onInput=${set('docRef')} /><//>
      <${Field} label="تاريخ استحقاق السداد" id="e-due" hint="للفواتير غير المدفوعة"><input id="e-due" type="date" value=${f.dueDate} onInput=${set('dueDate')} /><//>
      ${f.category === 'الوقود' && !e ? html`<div className="full"><${Callout} kind="info">تسجيل وقود: أدخل قراءة العداد الحالية وكمية الوقود باللتر لحساب الاستهلاك، ثم أرفق صورة الفاتورة أو اكتب رقمها في «رقم الفاتورة».<//></div>` : null}
      ${f.category === 'الوقود' && !e ? html`<${Field} label="قراءة العداد (كم)" id="e-o"><input id="e-o" type="number" value=${f.odometer} onInput=${set('odometer')} /><//><${Field} label="الكمية (لتر)" id="e-l"><input id="e-l" type="number" step="0.1" value=${f.liters} onInput=${set('liters')} /><//>` : null}
      <label className="check full"><input type="checkbox" checked=${!!f.capex} onChange=${set('capex')} /><span>مصروف رأسمالي (أصل مثل معدات أو مركبة) — يُستبعد من الربح التشغيلي ويظهر في التدفقات الاستثمارية.</span></label>
      ${!e ? html`<div className="full field"><span className="flabel">مصدر التمويل</span>
        <div className="radio-cards">
          <label className=${f.funding === 'company' ? 'on' : ''}><input type="radio" name="fund" checked=${f.funding === 'company'} onChange=${() => fund('company')} /><span>حساب المؤسسة<small>يُسدَّد الآن أو يُسجَّل كمستحق للمورد.</small></span></label>
          <label className=${f.funding === 'partner' ? 'on' : ''}><input type="radio" name="fund" checked=${f.funding === 'partner'} onChange=${() => fund('partner')} /><span>دفعه شريك نيابة عن المؤسسة<small>يُسجَّل المصروف مرة واحدة ويُثبت مستحق للشريك دون خصم من النقدية.</small></span></label>
        </div></div>` : null}
      ${!e && f.funding === 'partner' ? html`<${Field} label="الشريك" req id="e-pp" f="partnerId"><${Sel} id="e-pp" value=${f.partnerId} onChange=${set('partnerId')} options=${s.partners.map((x) => [x.id, x.name])} /><//>` : null}
      ${!e && f.funding === 'company' ? html`<label className="check full"><input type="checkbox" checked=${!!f.payNow} onChange=${set('payNow')} /><span>سُدّد بالكامل الآن</span></label>` : null}
      ${!e && f.funding === 'company' && f.payNow ? html`<${Field} label="من حساب" req id="e-acc" f="accountId"><${Sel} id="e-acc" value=${f.accountId} onChange=${set('accountId')} options=${accOptions(s)} /><//><${Field} label="طريقة الدفع" id="e-m"><${Sel} id="e-m" value=${f.method} onChange=${set('method')} placeholder=${false} options=${METHODS} /><//>` : null}
      <div className="full"><${Upload} value=${f.receipt} onChange=${set('receipt')} label="صورة الفاتورة" id="e-up" /></div>
      <${Field} label="ملاحظات" id="e-n" full><textarea id="e-n" value=${f.notes} onInput=${set('notes')}></textarea><//>
    </div>
    ${sim ? html`<div className="field full"><${Callout} kind="warn">يوجد مصروف مشابه مسجل: ${sim.no} بتاريخ ${fdate(sim.date)}${sim.vendor ? ' للمورد «' + sim.vendor + '»' : ''} بمبلغ ${money(G.r2(sim.amount + sim.vat))} ر.س. أدخل رقم الفاتورة أو الإيصال إن كانت عملية مختلفة، أو أكّد ذلك واكتب السبب.<//>
      <label className="check"><input id="e-dc" type="checkbox" checked=${!!f.dupConfirm} onChange=${set('dupConfirm')} /><span>أؤكد أنها عملية مختلفة وليست تكراراً لـ ${sim.no}</span></label></div>
      ${f.dupConfirm ? html`<div className="form"><${Field} label="سبب التأكيد" req id="e-dr" f="dupReason" full hint="مثال: تعبئتان منفصلتان في اليوم نفسه لمركبتين"><input id="e-dr" value=${f.dupReason} onInput=${set('dupReason')} /><//></div>` : null}` : null}
    ${f.obligationId ? html`<${Callout} kind="info">سيُغلق الالتزام المجدول المرتبط عند الحفظ حتى لا يُحتسب مرتين.<//>` : null}
  <//>`;
}

function PayForm({ onClose, e }) {
  const { state: s, act, openDoc } = useApp();
  const c = G.expenseCalc(s, e);
  const [f, set] = useForm({ expenseId: e.id, amount: c.remaining, date: today(), accountId: defAcc(s, 'bank'), method: 'تحويل بنكي', ref: '' });
  const submit = () => { const r = act('payExpense', f); if (r.ok) { onClose(); openDoc(Docs.payment(r.state, r.state.payments.find((p) => p.id === r.id))); } };
  return html`<${Modal} title=${'سداد ' + e.no} sub=${e.vendor + ' — ' + e.desc} onClose=${onClose} footer=${html`<button className="btn primary" onClick=${submit}>تسجيل السداد وإصدار سند صرف</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <div className="calc-box"><div className="kv"><span>إجمالي الفاتورة</span><${M} v=${c.total} /></div><div className="kv"><span>المدفوع سابقاً</span><${M} v=${c.paid} /></div><div className="kv tot"><span>المتبقي</span><${M} v=${c.remaining} /></div></div>
    <div className="form">
      <${Field} label="مبلغ السداد" req id="p-a" f="amount"><${MoneyIn} id="p-a" value=${f.amount} onChange=${set('amount')} /><//>
      <${Field} label="التاريخ" req id="p-d" f="date" past><input id="p-d" type="date" value=${f.date} onInput=${set('date')} /><//>
      <${Field} label="من حساب" req id="p-acc" f="accountId"><${Sel} id="p-acc" value=${f.accountId} onChange=${set('accountId')} options=${accOptions(s)} /><//>
      <${Field} label="طريقة الدفع" id="p-m"><${Sel} id="p-m" value=${f.method} onChange=${set('method')} placeholder=${false} options=${METHODS} /><//>
      <${Field} label="المرجع" id="p-r" full f="ref"><input id="p-r" value=${f.ref} onInput=${set('ref')} /><//>
    </div>
    <div className="note">السداد حركة نقدية فقط؛ المصروف أُثبت محاسبياً عند تسجيل الفاتورة ولا يُحتسب مرة ثانية.</div>
  <//>`;
}

function ReviewExpense({ onClose, e }) {
  const { state: s, act, can } = useApp();
  const c = G.expenseCalc(s, e);
  const [reason, setReason] = useState('');
  const [rej, setRej] = useState(false);
  const [vRs, setVRs] = useState(e.vatReason || '');
  const sim = G.similarExpense(s, e, e.id); const [dc, setDc] = useState(false); const [dr, setDr] = useState('');
  const rvR = s.settings.vatRate == null || s.settings.vatRate === '' ? 15 : Number(s.settings.vatRate);
  const rvExp = G.r2(e.amount * rvR / 100), rvLow = e.vat > 0 && e.vat < rvExp - Math.max(0.10, G.r2(rvExp * 0.002)), rvHigh = e.vat > rvExp + Math.max(0.10, G.r2(rvExp * 0.002));
  return html`<${Modal} title=${'مراجعة طلب ' + e.no} sub=${'مرسل من ' + techName(s, e.submittedBy)} onClose=${onClose} footer=${can('approveExpense') ? html`<button className="btn primary" onClick=${() => { if (act('approveExpense', { id: e.id, vatReason: vRs, dupConfirm: dc, dupReason: dr }).ok) onClose(); }}>اعتماد وخصم من العهدة</button>${rej ? html`<button className="btn danger" onClick=${() => { if (act('rejectExpense', { id: e.id, reason }).ok) onClose(); }}>تأكيد رفض ${e.no}</button><button className="btn" onClick=${() => setRej(false)}>تراجع عن الرفض</button>` : html`<button className="btn danger" onClick=${() => setRej(true)}>رفض الطلب</button>`}<button className="btn" onClick=${onClose}>إغلاق</button>` : html`<button className="btn" onClick=${onClose}>إغلاق</button>`}>
    <div className="grid g2">
      <div className="calc-box">
        <div className="kv"><span>التاريخ</span><span>${fdate(e.date)}</span></div>
        <div className="kv"><span>التصنيف</span><span>${e.category}</span></div>
        <div className="kv"><span>المشروع</span><span>${prName(s, e.projectId)}</span></div>
        ${e.odometer ? html`<div className="kv"><span>قراءة العداد</span><span className="num">${nf0.format(e.odometer)} كم</span></div>` : null}
        ${e.liters ? html`<div className="kv"><span>الكمية</span><span className="num">${e.liters} لتر</span></div>` : null}
        <div className="kv"><span>قبل الضريبة</span><${M} v=${e.amount} /></div>
        <div className="kv"><span>الضريبة</span><${M} v=${e.vat} /></div>
        <div className="kv tot"><span>الإجمالي</span><${M} v=${c.total} /></div>
        <div className="kv"><span>يُخصم من</span><span>${e.pendingPayment ? accName(s, e.pendingPayment.accountId) : '—'}</span></div>
      </div>
      <div>${e.receipt ? html`<${AttList} rec=${e} />` : html`<div className="note">لم يُرفق مستند. رقم المرجع: ${e.docRef || 'غير مُدخل'}</div>`}</div>
    </div>
    ${e.notes ? html`<div className="note">${e.notes}</div>` : null}
    ${rej ? html`<${Callout} kind="err">سيُرفض الطلب ${e.no} (${money(c.total)} ر.س) ولن يُخصم من العهدة. اكتب السبب ليظهر للفني، ثم اضغط «تأكيد رفض ${e.no}».<//>` : null}
    ${sim ? html`<${Callout} kind="warn">يوجد مصروف مشابه مسجل: ${sim.no} بتاريخ ${fdate(sim.date)} بمبلغ ${money(G.r2(sim.amount + sim.vat))} ر.س. تحقّق أنه ليس الطلب نفسه قبل الاعتماد.<//>
      ${can('approveExpense') ? html`<div><label className="check"><input id="rv-dc" type="checkbox" checked=${dc} onChange=${(ev) => setDc(ev.target.checked)} /><span>أؤكد أنه ليس تكراراً لـ ${sim.no}</span></label></div>${dc ? html`<${Field} label="سبب التأكيد" id="rv-dr" f="dupReason"><input id="rv-dr" value=${dr} onInput=${(ev) => setDr(ev.target.value)} /><//>` : null}` : null}` : null}
    ${rvHigh ? html`<${Callout} kind="err">الضريبة في هذا الطلب أكبر من ${rvR}% من المبلغ قبل الضريبة (المتوقع ${money(rvExp)}). لا يمكن اعتماده؛ ارفضه واطلب إعادة إرساله بالمبلغ الصحيح.<//>` : null}
    ${rvLow && can('approveExpense') ? html`<${Field} label="سبب اختلاف الضريبة (مطلوب للاعتماد)" id="rv-vr" f="vatReason"><input id="rv-vr" value=${vRs} onInput=${(ev) => setVRs(ev.target.value)} /><//>` : null}
    ${can('approveExpense') ? html`<${Field} label="سبب الرفض (عند الرفض)" id="rv-r"><input id="rv-r" value=${reason} onInput=${(ev) => setReason(ev.target.value)} /><//>` : null}
  <//>`;
}

/* ---------- الشركاء ---------- */
function ContributionForm({ onClose, partnerId, type: type0 }) {
  const { state: s, act, can, openDoc } = useApp();
  const [f, set, , draft] = useForm({ partnerId: partnerId || '', date: today(), amount: '', currency: 'SAR', type: type0 || 'capital', purpose: '', method: 'تحويل بنكي', accountId: defAcc(s, 'bank'), ref: '', notes: '', attachment: null, status: can('approveContrib') ? 'approved' : 'draft', dueDate: '', interest: 'بدون فوائد', schedule: '', valuation: '' }, partnerId || type0 ? null : 'contribution');
  const types = [['capital', 'زيادة رأس المال', 'حقوق ملكية — لا تُرد كقرض ولا تغيّر النسب تلقائياً'], ['loan', 'قرض للمؤسسة', 'التزام مستقل له تاريخ استحقاق'], ['advance', 'سلفة مؤقتة', 'تُسترد أو تُسوّى لاحقاً'], ['in_kind', 'مساهمة غير نقدية', 'معدات أو أدوات بقيمة مقدّرة']];
  const submit = () => { const r = act('addContribution', f); if (r.ok) { draft.clear(); onClose(); openDoc(Docs.contribution(r.state, r.state.contributions.find((k) => k.id === r.id))); } };
  return html`<${Modal} title=${type0 === 'loan' ? 'تسجيل قرض شريك' : type0 === 'advance' ? 'تسجيل سلفة شريك' : 'تسجيل مساهمة من شريك'} size="wide" onClose=${onClose} footer=${html`<button className="btn primary" onClick=${submit}>حفظ وإصدار سند مساهمة</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <${DraftNote} draft=${draft} />
    <div className="field"><span className="flabel">نوع المساهمة <span className="req">*</span></span>
      <div className="radio-cards">${types.map(([k, l, d]) => html`<label key=${k} className=${f.type === k ? 'on' : ''}><input type="radio" name="ct" checked=${f.type === k} onChange=${() => set('type')(k)} /><span>${l}<small>${d}</small></span></label>`)}</div>
      <span className="hint">المصروف الذي دفعه الشريك يُسجَّل من «المصروفات والفواتير» باختيار «دفعه شريك» حتى يرتبط بالفاتورة الأصلية ولا يتكرر.</span>
    </div>
    <div className="form">
      <${Field} label="الشريك" req id="c-p"><${Sel} id="c-p" value=${f.partnerId} onChange=${set('partnerId')} options=${s.partners.map((x) => [x.id, x.name])} /><//>
      <${Field} label="تاريخ العملية" req id="c-d" f="date" past><input id="c-d" type="date" value=${f.date} onInput=${set('date')} /><//>
      <${Field} label=${f.type === 'in_kind' ? 'القيمة المقدّرة' : 'مبلغ المساهمة'} req id="c-a" f="amount"><${MoneyIn} id="c-a" value=${f.amount} onChange=${set('amount')} /><//>
      <${Field} label="العملة" id="c-cur"><${Sel} id="c-cur" value="SAR" onChange=${() => {}} placeholder=${false} options=${[['SAR', 'ريال سعودي (SAR)']]} /><//>
      <${Field} label="الغرض من المساهمة" req id="c-pu" full><input id="c-pu" value=${f.purpose} onInput=${set('purpose')} /><//>
      ${f.type !== 'in_kind' ? html`
        <${Field} label="طريقة الدفع" id="c-m"><${Sel} id="c-m" value=${f.method} onChange=${set('method')} placeholder=${false} options=${METHODS.slice(0, 4)} /><//>
        <${Field} label="الحساب الذي استلم المبلغ" req id="c-acc" f="accountId"><${Sel} id="c-acc" value=${f.accountId} onChange=${set('accountId')} options=${accOptions(s)} /><//>` : html`
        <div className="full"><${Callout} kind="warn">${G.IN_KIND_MSG} لن تُعتمد ولن ترفع رأس المال قبل اكتمالها، ولا تُعد نقداً في البنك أو الصندوق ولا إيراداً.<//></div>
        <${Field} label="وصف الأصل" req id="c-ad" f="assetDesc" full hint="مثال: جهاز قياس مقاومة العزل 5 ك.ف — الرقم التسلسلي ..."><input id="c-ad" value=${f.assetDesc || ''} onInput=${set('assetDesc')} /><//>
        <${Field} label="طريقة التقييم" req id="c-val" f="valuation" full hint="مثال: فاتورة الشراء الأصلية، أو تقييم مختص."><input id="c-val" value=${f.valuation} onInput=${set('valuation')} /><//>`}
      ${f.type === 'loan' ? html`
        <${Field} label="تاريخ الاستحقاق" req id="c-due" f="dueDate"><input id="c-due" type="date" value=${f.dueDate} onInput=${set('dueDate')} /><//>
        <${Field} label="شروط القرض" id="c-i" hint="لا تُنشأ فوائد إلا باتفاق موثق."><${Sel} id="c-i" value=${f.interest} onChange=${set('interest')} placeholder=${false} options=${['بدون فوائد', 'شروط متفق عليها (موضحة في الملاحظات)']} /><//>
        <${Field} label="جدول السداد" id="c-sch" full><input id="c-sch" value=${f.schedule} onInput=${set('schedule')} placeholder="مثال: أربع دفعات شهرية" /><//>` : null}
      ${f.type === 'advance' ? html`<${Field} label="تاريخ الاسترداد المتوقع" id="c-due2"><input id="c-due2" type="date" value=${f.dueDate} onInput=${set('dueDate')} /><//>` : null}
      <${Field} label="رقم المرجع / التحويل البنكي" id="c-r" f="ref"><input id="c-r" value=${f.ref} onInput=${set('ref')} /><//>
      <${Field} label="حالة العملية" id="c-st" hint=${can('approveContrib') ? '' : 'الاعتماد من صلاحية المدير العام.'}><${Sel} id="c-st" value=${f.status} onChange=${set('status')} placeholder=${false} options=${can('approveContrib') ? [['approved', 'معتمد'], ['draft', 'مسودة — بانتظار الاعتماد']] : [['draft', 'مسودة — بانتظار الاعتماد']]} /><//>
      <div className="full"><${Upload} value=${f.attachment} onChange=${set('attachment')} label=${f.type === 'in_kind' ? 'المستند المؤيد (فاتورة أو تقييم) — أو أدخل رقمه في المرجع' : 'إرفاق مستند (مطلوب للمبالغ من ' + money(G.docLimit(s.settings)) + ' ر.س إن لم يُدخل رقم مرجع)'} id="c-up" /></div>
      <${Field} label="ملاحظات" id="c-n" full><textarea id="c-n" value=${f.notes} onInput=${set('notes')}></textarea><//>
    </div>
    ${f.type === 'capital' ? html`<${Callout} kind="info">تسجيل زيادة رأس المال لا يعدّل نسب الملكية أو التوزيع. تعديل النسب قرار مستقل يتم من الإعدادات بعد اتفاق موثق.<//>` : null}
  <//>`;
}

function SettleForm({ onClose, preset }) {
  const { state: s, act, can, openDoc } = useApp();
  const p = preset || {};
  const [f, set, setF] = useForm({ partnerId: p.partnerId || '', kind: p.kind || 'loan_repay', sourceId: p.sourceId || '', amount: '', date: today(), accountId: defAcc(s, 'bank'), method: 'تحويل بنكي', ref: '', notes: '', attachment: null, allowExcess: false, excessReason: '', confirmCapital: false });
  const obl = G.partnerObligations(s).filter((o) => o.partnerId === f.partnerId && o.remaining > 0 && o.kind === f.kind);
  const src = f.kind === 'dividend_pay' ? obl.find((o) => o.distId === f.sourceId) : obl.find((o) => o.id === f.sourceId);
  const capBal = f.partnerId ? (G.partnerSummary(s, f.partnerId).bal.capital || 0) : 0;
  const before = f.kind === 'capital_return' ? capBal : src ? src.remaining : null;
  const kinds = Object.entries(G.SETTLE_KINDS).filter(([k]) => k !== 'capital_return' || can('capitalReturn'));
  const over = before != null && Number(f.amount) > before;
  const submit = () => { const r = act('settlePartner', f); if (r.ok) { onClose(); openDoc(Docs.settlement(r.state, r.state.settlements.find((t) => t.id === r.id))); } };
  useEffect(() => { if (obl.length === 1 && !src) setF((o) => Object.assign({}, o, { sourceId: f.kind === 'dividend_pay' ? obl[0].distId : obl[0].id })); }, [f.partnerId, f.kind]);
  return html`<${Modal} title="سداد أو استرداد مستحقات شريك" size="wide" onClose=${onClose} footer=${html`<button className="btn primary" onClick=${submit}>تسجيل ${G.SETTLE_KINDS[f.kind]} وإصدار سند</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <div className="field"><span className="flabel">نوع العملية <span className="req">*</span></span>
      <div className="radio-cards">${kinds.map(([k, l]) => html`<label key=${k} className=${f.kind === k ? 'on' : ''}><input type="radio" name="sk" checked=${f.kind === k} onChange=${() => setF((o) => Object.assign({}, o, { kind: k, sourceId: '' }))} /><span>${l}</span></label>`)}</div>
      <span className="hint">كل نوع عملية مستقل محاسبياً: سداد القرض يخفض الالتزام، رد المصروف يسوّي مستحقاً، صرف الأرباح يخفض الأرباح المستحقة، وإعادة رأس المال تخفض حقوق الملكية.</span>
    </div>
    <div className="form">
      <${Field} label="الشريك" req id="s-p"><${Sel} id="s-p" value=${f.partnerId} onChange=${(v) => setF((o) => Object.assign({}, o, { partnerId: v, sourceId: '' }))} options=${s.partners.map((x) => [x.id, x.name])} /><//>
      ${f.kind !== 'capital_return' ? html`<${Field} label="الالتزام المستحق" req id="s-src" hint=${f.partnerId && !obl.length ? 'لا توجد التزامات قائمة من هذا النوع لهذا الشريك.' : ''}><${Sel} id="s-src" value=${f.sourceId} onChange=${set('sourceId')} options=${obl.map((o) => [f.kind === 'dividend_pay' ? o.distId : o.id, o.label + ' — متبقٍ ' + money(o.remaining)])} /><//>` : html`<div className="field"><span className="flabel">رصيد رأس المال الحالي</span><div className="calc-box num strong">${money(capBal)} ر.س</div></div>`}
      ${before != null ? html`<div className="full calc-box"><div className="kv"><span>الرصيد قبل السداد</span><${M} v=${before} /></div><div className="kv tot"><span>الرصيد بعد السداد</span><${M} v=${G.r2(before - Math.min(Number(f.amount) || 0, before))} /></div></div>` : null}
      <${Field} label="المبلغ" req id="s-a" err=${over && !f.allowExcess ? 'المبلغ يتجاوز الرصيد المستحق' : null} f="amount"><${MoneyIn} id="s-a" value=${f.amount} onChange=${set('amount')} /><//>
      <${Field} label="تاريخ السداد" req id="s-d" f="date" past><input id="s-d" type="date" value=${f.date} onInput=${set('date')} /><//>
      <${Field} label="من حساب" req id="s-acc" f="accountId"><${Sel} id="s-acc" value=${f.accountId} onChange=${set('accountId')} options=${accOptions(s)} /><//>
      <${Field} label="طريقة الدفع" id="s-m"><${Sel} id="s-m" value=${f.method} onChange=${set('method')} placeholder=${false} options=${METHODS.slice(0, 4)} /><//>
      <${Field} label="رقم التحويل أو المرجع" id="s-r" full f="ref"><input id="s-r" value=${f.ref} onInput=${set('ref')} /><//>
      <div className="full"><${Upload} value=${f.attachment} onChange=${set('attachment')} label="إثبات التحويل" id="s-up" /></div>
      ${over && ['loan_repay', 'advance_refund', 'expense_reimburse'].includes(f.kind) ? html`<label className="check full"><input id="s-ex" type="checkbox" checked=${f.allowExcess} onChange=${set('allowExcess')} /><span>تسجيل الزيادة (${money(Number(f.amount) - before)} ر.س) كمبلغ مدين على الشريك</span></label>
      ${f.allowExcess ? html`<div className="full"><${Callout} kind="warn">هذا الخيار لا يعتبر سداداً للقرض أو السلفة. سيتم تسجيل المبلغ الزائد كمبلغ مدين على الشريك، ويظهر في كشف حسابه بشكل منفصل.<//></div>
      <${Field} label="سبب تسجيل المبلغ المدين" req id="s-exr" full f="excessReason" hint="يُحفظ في سجل التدقيق مع المبلغ والقيمة قبل وبعد."><input id="s-exr" value=${f.excessReason} onInput=${set('excessReason')} /><//>` : null}` : null}
      ${f.kind === 'capital_return' ? html`<label className="check full"><input type="checkbox" checked=${f.confirmCapital} onChange=${set('confirmCapital')} /><span>أؤكد وجود قرار أو اتفاق موثق بين الشركاء لإعادة جزء من رأس المال.</span></label>` : null}
    </div>
  <//>`;
}

/* ---------- النقدية ---------- */
function TransferForm({ onClose }) {
  const { state: s, act } = useApp();
  const [f, set] = useForm({ from: defAcc(s, 'bank'), to: defAcc(s, 'custody'), amount: '', date: today(), note: '' });
  return html`<${Modal} title="تحويل بين الحسابات" onClose=${onClose} footer=${html`<button className="btn primary" onClick=${() => { if (act('addTransfer', f).ok) onClose(); }}>تسجيل التحويل</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <div className="form">
      <${Field} label="من حساب" req id="t-f"><${Sel} id="t-f" value=${f.from} onChange=${set('from')} options=${accOptions(s)} /><//>
      <${Field} label="إلى حساب" req id="t-t"><${Sel} id="t-t" value=${f.to} onChange=${set('to')} options=${accOptions(s)} /><//>
      <${Field} label="المبلغ" req id="t-a"><${MoneyIn} id="t-a" value=${f.amount} onChange=${set('amount')} /><//>
      <${Field} label="التاريخ" req id="t-d" f="date" past><input id="t-d" type="date" value=${f.date} onInput=${set('date')} /><//>
      <${Field} label="البيان" id="t-n" full><input id="t-n" value=${f.note} onInput=${set('note')} placeholder="مثال: تعزيز عهدة الفنيين" /><//>
    </div>
    <div className="note">التحويل الداخلي لا يغيّر إجمالي النقد ولا يظهر في التدفقات الداخلة أو الخارجة.</div>
  <//>`;
}
function AdjustForm({ onClose }) {
  const { state: s, act } = useApp();
  const [f, set] = useForm({ accountId: defAcc(s, 'bank'), amount: '', date: today(), reason: '' });
  return html`<${Modal} title="تسوية نقدية" onClose=${onClose} footer=${html`<button className="btn primary" onClick=${() => { if (act('addAdjustment', f).ok) onClose(); }}>تسجيل التسوية</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <${Callout} kind="warn">التسوية لفروقات الجرد والمطابقة فقط (عجز أو زيادة غير مفسَّرة). العجز يظهر مصروفاً باسم «عجز وفروقات نقدية» ويخفض الربح، والزيادة تظهر «إيرادات أخرى». المصروفات المعروفة (مثل رسوم البنك) تُسجَّل كمصروف بتصنيفها.<//>
    <div className="form">
      <${Field} label="الحساب" req id="ad-a"><${Sel} id="ad-a" value=${f.accountId} onChange=${set('accountId')} options=${accOptions(s)} /><//>
      <${Field} label="المبلغ (موجب زيادة، سالب نقص)" req id="ad-v" f="amount"><input id="ad-v" type="number" step="0.01" data-signed="1" value=${f.amount} onInput=${set('amount')} /><//>
      <${Field} label="التاريخ" req id="ad-d" f="date" past><input id="ad-d" type="date" value=${f.date} onInput=${set('date')} /><//>
      <${Field} label="مبرر التسوية" req id="ad-r" full f="reason"><input id="ad-r" value=${f.reason} onInput=${set('reason')} /><//>
    </div>
  <//>`;
}
function AccountForm({ onClose }) {
  const { act } = useApp();
  const [f, set] = useForm({ name: '', type: 'bank', opening: 0 });
  return html`<${Modal} title="إضافة حساب نقدي أو بنكي" onClose=${onClose} footer=${html`<button className="btn primary" onClick=${() => { if (act('saveAccount', f).ok) onClose(); }}>إنشاء الحساب</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <div className="form">
      <${Field} label="اسم الحساب" req id="a-n" full><input id="a-n" value=${f.name} onInput=${set('name')} /><//>
      <${Field} label="النوع" id="a-t"><${Sel} id="a-t" value=${f.type} onChange=${set('type')} placeholder=${false} options=${Object.entries(G.ACCOUNT_TYPES)} /><//>
      <${Field} label="الرصيد الافتتاحي" id="a-o" hint="يُدخل مرة واحدة؛ الرصيد الحالي يُحسب من الحركات."><${MoneyIn} id="a-o" value=${f.opening} onChange=${set('opening')} /><//>
    </div>
  <//>`;
}
function VatForm({ onClose }) {
  const { state: s, act } = useApp();
  const v = G.vatPosition(s);
  const [f, set] = useForm({ amount: v.payable, date: today(), accountId: defAcc(s, 'bank'), ref: '' });
  return html`<${Modal} title="سداد ضريبة القيمة المضافة" onClose=${onClose} footer=${html`<button className="btn primary" onClick=${() => { if (act('settleVat', f).ok) onClose(); }}>تسجيل السداد</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <div className="calc-box"><div className="kv"><span>ضريبة المخرجات (المستخلصات المعتمدة)</span><${M} v=${v.output} /></div><div className="kv"><span>ضريبة المدخلات (المصروفات المعتمدة)</span><${M} v=${-v.input} /></div><div className="kv"><span>مسدد سابقاً</span><${M} v=${-v.settled} /></div><div className="kv tot"><span>صافي المستحق</span><${M} v=${v.payable} /></div></div>
    <div className="form">
      <${Field} label="المبلغ" req id="v-a"><${MoneyIn} id="v-a" value=${f.amount} onChange=${set('amount')} /><//>
      <${Field} label="التاريخ" req id="v-d" f="date" past><input id="v-d" type="date" value=${f.date} onInput=${set('date')} /><//>
      <${Field} label="من حساب" req id="v-acc"><${Sel} id="v-acc" value=${f.accountId} onChange=${set('accountId')} options=${accOptions(s)} /><//>
      <${Field} label="رقم السداد" id="v-r"><input id="v-r" value=${f.ref} onInput=${set('ref')} /><//>
    </div>
    <div className="note">احتساب الضريبة هنا على أساس الاستحقاق (تاريخ الاعتماد). تحقّق من فترات الإقرار ومتطلبات الفوترة الإلكترونية مع محاسب قانوني قبل الاعتماد الفعلي.</div>
  <//>`;
}

/* مصدر الرقم: التعريف + طريقة الحساب + العمليات التي كوّنته (من المحرك، مع التحقق من المطابقة) */
function SourceModal({ k, from, to, onClose }) {
  const { state: s, go } = useApp();
  const e = useMemo(() => G.explain(s, k, from || s.settings.fiscalYearStart, to || today()), [s, k, from, to]);
  const periodKeys = ['opProfit', 'revenue', 'opex', 'paidExpenses', 'netFlow'];
  return html`<${Modal} title=${'مصدر الرقم: ' + e.title} size="wide" onClose=${onClose} footer=${html`<button className="btn" onClick=${onClose}>إغلاق</button>`}>
    <div className="calc-box">
      <div className="kv tot"><span>${e.title}</span>${e.total == null ? html`<span className="strong" style=${{ color: 'var(--warn)' }}>غير متاح</span>` : html`<${M} v=${e.total} />`}</div>
      ${e.unavailable ? html`<div className="small" style=${{ color: 'var(--warn)', lineHeight: 1.7 }}>السبب: ${e.unavailable}</div>` : null}
      <div className="kv"><span>المعنى</span><span className="small" style=${{ maxWidth: '70%', textAlign: 'start' }}>${e.def}</span></div>
      <div className="kv"><span>طريقة الحساب</span><span className="small" style=${{ maxWidth: '70%', textAlign: 'start' }}>${e.formula}</span></div>
      <div className="kv"><span>${periodKeys.includes(k) ? 'الفترة' : 'كما في'}</span><span className="num small">${periodKeys.includes(k) ? sd(e.from) + ' — ' + sd(e.to) : sd(e.asOf)}</span></div>
      ${e.total != null ? html`<div className="kv"><span>المطابقة</span>${e.reconciled ? html`<${Badge} c="ok">مجموع العمليات = الرقم المعروض<//>` : html`<${Badge} c="err">مجموع العمليات لا يطابق الرقم — راجع فحص سلامة المنصة<//>`}</div>` : null}
    </div>
    <${Table} rows=${e.rows.map((r, i) => Object.assign({ id: i }, r))} empty=${html`<${Empty} title="لا توجد عمليات مكوّنة لهذا الرقم" />`}
      foot=${e.rows.length ? [html`<td key="a">الإجمالي (${e.rows.length})</td>`, html`<td key="b"></td>`, html`<td key="c"></td>`, html`<td key="d" className="n"><${M} v=${G.sum(e.rows, (r) => r.amount)} /></td>`, html`<td key="e"></td>`] : null}
      cols=${[{ key: 'ref', label: 'المرجع', render: (r) => html`<span className="num small">${r.ref}</span>` },
        { key: 'date', label: 'التاريخ', render: (r) => html`<span className="num small">${/^\d{4}-/.test(r.date) ? sd(r.date) : r.date}</span>` },
        { key: 'desc', label: 'البيان', render: (r) => html`<span className="small">${r.desc}</span>` },
        { key: 'amount', label: 'المبلغ', n: true, render: (r) => html`<${M} v=${r.amount} cls=${r.amount < 0 ? 'neg' : ''} />` },
        { key: 'open', label: '', nosort: true, render: (r) => html`<button className="btn ghost sm" onClick=${() => { onClose(); go(r.page, r.focus); }}>فتح</button>` }]} />
  <//>`;
}

/* فحص سلامة المنصة: 12 فحصاً بنتيجة سليم/تحذير/خطأ، مع فتح السجل المتأثر */
const HC_ST = { ok: ['ok', 'سليم'], warn: ['warn', 'تحذير'], err: ['err', 'خطأ يحتاج إصلاحاً'] };
function HealthView({ onNav }) {
  const { state: s, go } = useApp();
  const [res, setRes] = useState(null);
  const [at, setAt] = useState(null);
  const run = () => { setRes(G.healthCheck(s)); setAt(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })); };
  const cnt = (k) => (res || []).filter((r) => r.status === k).length;
  return html`<div className="stack" style=${{ gap: 10 }}>
    <div className="row"><button className="btn primary" onClick=${run}><${Icon} n="shield" s=${16} />فحص سلامة المنصة</button>${res ? html`<span className="small muted">آخر فحص ${at} — سليم ${cnt('ok')} · تحذير ${cnt('warn')} · خطأ ${cnt('err')}</span>` : html`<span className="small muted">يفحص البيانات الحالية ولا يغيّر شيئاً.</span>`}</div>
    ${res ? html`<div className="alist">${res.map((r) => html`<div key=${r.n} className="aitem" style=${{ alignItems: 'flex-start' }}>
      <span className=${'sev ' + (r.status === 'ok' ? 'success' : r.status === 'warn' ? 'warning' : 'danger')}></span>
      <div style=${{ flex: 1, minWidth: 0 }}>
        <div className="t"><span className="num">${r.n}.</span> ${r.title}</div>
        ${r.count ? html`<div className="stack" style=${{ gap: 4, marginTop: 4 }}>${r.items.slice(0, 8).map((x, i) => html`<div key=${i} className="row small" style=${{ gap: 6 }}><span className="num">${x.ref}</span><span style=${{ flex: 1, minWidth: 0 }}>${x.desc}</span><button className="btn ghost sm" onClick=${() => { if (onNav) onNav(); go(x.page, x.focus); }}>فتح</button></div>`)}${r.items.length > 8 ? html`<div className="xs muted">و${r.items.length - 8} أخرى</div>` : null}</div>` : html`<div className="d">${r.okText}</div>`}
      </div>
      <${Badge} c=${HC_ST[r.status][0]}>${HC_ST[r.status][1]}${r.count ? ' (' + r.count + ')' : ''}<//>
    </div>`)}</div>` : null}
  </div>`;
}
function HealthPage() {
  return html`<${Panel} title="فحص سلامة المنصة" sub="12 فحصاً على بياناتك الحالية: التوازن، التحصيل والسداد، الشركاء، النقد، التوزيعات، والتعديلات المباشرة. لا يغيّر الفحص أي بيانات."><${HealthView} /><//>`;
}
function HealthModal({ onClose }) {
  return html`<${Modal} title="فحص سلامة المنصة" size="wide" onClose=${onClose} footer=${html`<button className="btn" onClick=${onClose}>إغلاق</button>`}><${HealthView} onNav=${onClose} /><//>`;
}

/* إلغاء فاتورة معتمدة بقيد عكسي (لا حذف ولا تعديل مباشر) */
function CancelExpenseForm({ e, onClose }) {
  const { state: s, act } = useApp();
  const [f, set] = useForm({ reason: '', date: today() });
  const c = G.expenseCalc(s, e);
  return html`<${Modal} title=${'إلغاء ' + e.no + ' بقيد عكسي'} onClose=${onClose} footer=${html`<button className="btn danger" onClick=${() => { if (act('cancelExpense', { id: e.id, reason: f.reason, date: f.date }).ok) onClose(); }}>إلغاء الفاتورة</button><button className="btn" onClick=${onClose}>رجوع</button>`}>
    <div className="calc-box"><div className="kv"><span>الفاتورة</span><span>${e.desc}</span></div><div className="kv"><span>تاريخها</span><span className="num">${sd(e.date)}</span></div><div className="kv tot"><span>الإجمالي</span><${M} v=${c.total} /></div></div>
    <div className="form">
      <${Field} label="سبب الإلغاء" req id="ce-r" f="reason" full><input id="ce-r" value=${f.reason} onInput=${set('reason')} placeholder="مثال: فاتورة مكررة أو مبلغ خاطئ" /><//>
      <${Field} label="تاريخ الإلغاء" req id="ce-d" f="date" hint="يُسجَّل عكس الفاتورة بهذا التاريخ." past><input id="ce-d" type="date" value=${f.date} onInput=${set('date')} /><//>
    </div>
    <div className="note">لا تُحذف الفاتورة. تبقى في فترتها الأصلية، ويُسجَّل عكسها في فترة الإلغاء، فلا تتغير أرقام فترة سابقة. لتصحيح المبلغ: ألغِ الفاتورة ثم سجّل الفاتورة الصحيحة.</div>
  <//>`;
}

// الإلغاء بقيد عكسي لعمليات النقد والشركاء (تطوير 2026-10-27، باعتماد المالك)
const REV_EFFECT = {
  collections: 'يُعكس قيد التحصيل: ينقص رصيد الحساب المستلِم بالمبلغ، ويعود المبلغ مستحقاً على المستخلص.',
  payments: 'يُعكس قيد السداد: يعود المبلغ إلى رصيد الحساب، ويعود مستحقاً على الفاتورة للمورد.',
  settlements: 'يُعكس قيد السداد للشريك: يعود المبلغ إلى رصيد الحساب، ويعود الرصيد المستحق للشريك كما كان.',
  transfers: 'يُعكس التحويل: يعود المبلغ من الحساب المحوَّل إليه إلى الحساب المحوَّل منه. إجمالي النقد لا يتغير.',
  contributions: 'يُعكس قيد المساهمة: ينقص رأس المال أو الالتزام للشريك، وينقص النقد إن كانت نقدية.',
  adjustments: 'يُعكس قيد التسوية: يعود رصيد الحساب كما كان، ويُلغى أثرها في الربح (أو في الضريبة المسددة إن كانت سداد ضريبة).'
};
function ReverseForm({ coll, id, onClose }) {
  const { state: s, act } = useApp();
  const r = (s[coll] || []).find((x) => x.id === id);
  const [f, set] = useForm({ reason: '', date: today() });
  if (!r) return null;
  const L = G.REV_COLLS[coll];
  const amt = Math.abs(Number(r.amount) || 0);
  return html`<${Modal} title=${'إلغاء ' + L + ' ' + (r.no || '') + ' بقيد عكسي'} onClose=${onClose} footer=${html`<button className="btn danger" onClick=${() => { if (act('reverseOperation', { coll, id, reason: f.reason, date: f.date }).ok) onClose(); }}>إلغاء بقيد عكسي</button><button className="btn" onClick=${onClose}>تراجع</button>`}>
    <div className="calc-box"><div className="kv"><span>العملية</span><span>${L} ${r.no || ''}</span></div><div className="kv"><span>تاريخها</span><span className="num">${sd(r.date)}</span></div><div className="kv tot"><span>المبلغ</span><${M} v=${amt} /></div></div>
    <div className="note">${REV_EFFECT[coll]}</div>
    <div className="form">
      <${Field} label="سبب الإلغاء" req id="rv-r" f="reason" full><input id="rv-r" value=${f.reason} onInput=${set('reason')} placeholder="مثال: مبلغ خاطئ أو حساب خاطئ أو عملية مكررة" /><//>
      <${Field} label="تاريخ الإلغاء" req id="rv-d" f="date" hint="يُسجَّل القيد العكسي بهذا التاريخ." past><input id="rv-d" type="date" value=${f.date} onInput=${set('date')} /><//>
    </div>
    <div className="note">لا تُحذف العملية ولا يتغير تاريخها أو مبلغها. تبقى في فترتها الأصلية، ويُسجَّل عكسها في فترة الإلغاء. لا يمكن إلغاؤها مرة ثانية. لتصحيح المبلغ: ألغِ العملية ثم سجّل العملية الصحيحة (يمكن استخدام رقم المرجع نفسه).</div>
  <//>`;
}

/* ---------- الالتزامات والمخصصات ---------- */
function ScheduledForm({ onClose, o }) {
  const { state: s, act } = useApp();
  const [f, set] = useForm(o ? { id: o.id, name: o.name, kind: o.kind, party: o.party || '', amount: o.amount, dueDate: o.dueDate, category: o.category, notes: o.notes || '' } : { name: '', kind: 'other', party: '', amount: '', dueDate: '', category: 'مصروفات أخرى', notes: '' });
  return html`<${Modal} title=${o ? 'تعديل الالتزام ' + o.no : 'إضافة التزام مجدول'} onClose=${onClose} footer=${html`<button className="btn primary" onClick=${() => { if (act('saveScheduled', f).ok) onClose(); }}>${o ? 'حفظ التعديل' : 'حفظ الالتزام'}</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <div className="form">
      <${Field} label="اسم الالتزام" req id="o-n" full><input id="o-n" value=${f.name} onInput=${set('name')} /><//>
      <${Field} label="النوع" id="o-k"><${Sel} id="o-k" value=${f.kind} onChange=${set('kind')} placeholder=${false} options=${[['salary', 'رواتب واشتراكات'], ['supplier', 'مستحقات موردين'], ['insurance', 'تأمين'], ['license', 'رخص وتجديدات'], ['other', 'أخرى']]} /><//>
      <${Field} label="الجهة" id="o-p"><input id="o-p" value=${f.party} onInput=${set('party')} /><//>
      <${Field} label="المبلغ" req id="o-a"><${MoneyIn} id="o-a" value=${f.amount} onChange=${set('amount')} /><//>
      <${Field} label="تاريخ الاستحقاق" req id="o-d"><input id="o-d" type="date" value=${f.dueDate} onInput=${set('dueDate')} /><//>
      <${Field} label="تصنيف المصروف عند التحويل لفاتورة" id="o-c" full><${Sel} id="o-c" value=${f.category} onChange=${set('category')} placeholder=${false} options=${s.settings.categories} /><//>
    </div>
    <div className="note">الالتزام المجدول تذكير بمبلغ متوقع لم تصدر فاتورته بعد. عند صدورها حوّله إلى مصروف فيُغلق تلقائياً ولا يُحتسب مرتين.</div>
  <//>`;
}
function ReserveMoveForm({ onClose, reserve }) {
  const { state: s, act } = useApp();
  const [f, set] = useForm({ reserve: reserve || 'emergency', type: 'use', amount: '', date: today(), note: '' });
  const bal = G.reserveBalances(s).find((r) => r.key === f.reserve);
  return html`<${Modal} title="حركة على مخصص" onClose=${onClose} footer=${html`<button className="btn primary" onClick=${() => { if (act('addReserveMove', f).ok) onClose(); }}>تسجيل الحركة</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <div className="form">
      <${Field} label="المخصص" req id="rm-r"><${Sel} id="rm-r" value=${f.reserve} onChange=${set('reserve')} placeholder=${false} options=${Object.entries(G.RESERVES)} /><//>
      <${Field} label="نوع الحركة" id="rm-t"><${Sel} id="rm-t" value=${f.type} onChange=${set('type')} placeholder=${false} options=${[['use', 'استخدام (تخفيض)'], ['add', 'إضافة يدوية']]} /><//>
      <${Field} label="المبلغ" req id="rm-a" hint=${'الرصيد الحالي ' + money(bal.balance) + ' ر.س'}><${MoneyIn} id="rm-a" value=${f.amount} onChange=${set('amount')} /><//>
      <${Field} label="التاريخ" id="rm-d" f="date" past><input id="rm-d" type="date" value=${f.date} onInput=${set('date')} /><//>
      <${Field} label="المبرر" req id="rm-n" full><input id="rm-n" value=${f.note} onInput=${set('note')} /><//>
    </div>
    <div className="note">المخصص تخصيص داخلي من الأرباح المحتجزة وليس حساباً بنكياً مستقلاً. استخدامه لا يصرف نقداً؛ الصرف الفعلي يُسجَّل كمصروف أو سداد مستقل.</div>
  <//>`;
}

/* ---------- المشاريع والتشغيل ---------- */
function ProjectForm({ onClose, p }) {
  const { act } = useApp();
  const [f, set] = useForm(p ? Object.assign({}, p, { contractValue: p.contractValue == null ? '' : p.contractValue, budget: p.budget == null ? '' : p.budget }) : { name: '', client: 'الشركة السعودية للطاقة', location: '', manager: '', start: today(), end: '', contractValue: '', budget: '', status: 'active', notes: '' });
  return html`<${Modal} title=${p ? 'تعديل ' + p.code : 'مشروع جديد'} onClose=${onClose} footer=${html`<button className="btn primary" onClick=${() => { if (act('saveProject', f).ok) onClose(); }}>حفظ المشروع</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <div className="form">
      <${Field} label="اسم المشروع" req id="pr-n" full><input id="pr-n" value=${f.name} onInput=${set('name')} /><//>
      <${Field} label="العميل" id="pr-c"><input id="pr-c" value=${f.client} onInput=${set('client')} /><//>
      <${Field} label="الموقع" id="pr-l"><input id="pr-l" value=${f.location} onInput=${set('location')} /><//>
      <${Field} label="مدير المشروع" id="pr-m"><input id="pr-m" value=${f.manager} onInput=${set('manager')} /><//>
      <${Field} label="الحالة" id="pr-s"><${Sel} id="pr-s" value=${f.status} onChange=${set('status')} placeholder=${false} options=${[['active', 'نشط'], ['planned', 'مخطط'], ['onhold', 'متوقف'], ['done', 'منتهٍ']]} /><//>
      <${Field} label="تاريخ البداية" id="pr-st"><input id="pr-st" type="date" value=${f.start} onInput=${set('start')} /><//>
      <${Field} label="تاريخ النهاية المتوقع" id="pr-e"><input id="pr-e" type="date" value=${f.end || ''} onInput=${set('end')} /><//>
      <${Field} label="قيمة العقد" id="pr-cv" hint="اتركها فارغة إن لم يُوقَّع عقد بقيمة محددة."><${MoneyIn} id="pr-cv" value=${f.contractValue} onChange=${set('contractValue')} /><//>
      <${Field} label="ميزانية التكاليف" id="pr-b" hint="تُستخدم لتنبيه تجاوز الميزانية."><${MoneyIn} id="pr-b" value=${f.budget} onChange=${set('budget')} /><//>
      <${Field} label="ملاحظات" id="pr-no" full><textarea id="pr-no" value=${f.notes} onInput=${set('notes')}></textarea><//>
    </div>
  <//>`;
}
const TASK_TYPES = { maintenance: 'صيانة', fault: 'عطل / طوارئ', install: 'تركيب', inspection: 'فحص' };
const TASK_ST = { open: ['blue', 'مفتوحة'], progress: ['warn', 'قيد التنفيذ'], done: ['ok', 'منجزة'] };
function TaskForm({ onClose, projectId, type, t: tk }) {
  const { state: s, act } = useApp();
  // التعديل يرسل الحقول القابلة للتعديل فقط؛ الحالة تُغيَّر من قائمة الحالة
  const [f, set] = useForm(tk ? { id: tk.id, projectId: tk.projectId, title: tk.title, type: tk.type, assignee: tk.assignee || '', due: tk.due || '', priority: tk.priority || 'normal', location: tk.location || '' }
    : { projectId: projectId || '', title: '', type: type || 'maintenance', assignee: '', due: G.addDays(today(), 7), priority: 'normal', location: '' });
  return html`<${Modal} title=${tk ? 'تعديل ' + (tk.no || 'المهمة') : type === 'fault' ? 'تسجيل عطل' : 'أمر عمل جديد'} onClose=${onClose} footer=${html`<button className="btn primary" onClick=${() => { if (act('saveTask', Object.assign({}, f, { assignee: f.assignee || null, due: f.due || null })).ok) onClose(); }}>حفظ</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <div className="form">
      <${Field} label="العنوان" req id="tk-t" full><input id="tk-t" value=${f.title} onInput=${set('title')} /><//>
      <${Field} label="المشروع" req id="tk-p"><${Sel} id="tk-p" value=${f.projectId} onChange=${set('projectId')} options=${s.projects.map((x) => [x.id, x.code + ' — ' + x.name])} /><//>
      <${Field} label="النوع" id="tk-ty"><${Sel} id="tk-ty" value=${f.type} onChange=${set('type')} placeholder=${false} options=${Object.entries(TASK_TYPES)} /><//>
      <${Field} label="المسند إليه" id="tk-a"><${Sel} id="tk-a" value=${f.assignee} onChange=${set('assignee')} options=${s.technicians.map((t) => [t.id, t.name])} /><//>
      <${Field} label="تاريخ الإنجاز المطلوب" id="tk-d"><input id="tk-d" type="date" value=${f.due} onInput=${set('due')} /><//>
      <${Field} label="الأولوية" id="tk-pr"><${Sel} id="tk-pr" value=${f.priority} onChange=${set('priority')} placeholder=${false} options=${[['normal', 'عادية'], ['high', 'عالية']]} /><//>
      <${Field} label="الموقع" id="tk-l"><input id="tk-l" value=${f.location} onInput=${set('location')} /><//>
    </div>
  <//>`;
}
function MaintenanceForm({ onClose }) {
  const { state: s, act } = useApp();
  const vs = G.vehicleState(s);
  const [f, set] = useForm({ date: today(), odometer: vs.odometer, desc: '', oil: false });
  return html`<${Modal} title="تسجيل صيانة للمركبة" onClose=${onClose} footer=${html`<button className="btn primary" onClick=${() => { if (act('addMaintenance', f).ok) onClose(); }}>حفظ</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <div className="form">
      <${Field} label="التاريخ" req id="mt-d" f="date" past><input id="mt-d" type="date" value=${f.date} onInput=${set('date')} /><//>
      <${Field} label="قراءة العداد" req id="mt-o"><input id="mt-o" type="number" value=${f.odometer} onInput=${set('odometer')} /><//>
      <${Field} label="الوصف" req id="mt-n" full><input id="mt-n" value=${f.desc} onInput=${set('desc')} /><//>
      <label className="check full"><input type="checkbox" checked=${f.oil} onChange=${set('oil')} /><span>شملت تغيير الزيت (يُعاد احتساب موعد التغيير القادم)</span></label>
    </div>
    <div className="note">تكلفة الصيانة تُسجَّل كمصروف منفصل بتصنيف «صيانة المركبات» حتى تظهر في التقارير المالية.</div>
  <//>`;
}
function TechForm({ onClose, t }) {
  const { act } = useApp();
  const [f, set] = useForm(t ? Object.assign({}, t) : { name: '', title: 'فني كهرباء', phone: '', salary: '', idExpiry: '', status: 'active', docs: [] });
  const [doc, setDoc] = useState({ name: '', expiry: '' });
  const addDoc = () => { if (!doc.name || !doc.expiry) return; set('docs')((f.docs || []).concat([doc])); setDoc({ name: '', expiry: '' }); };
  return html`<${Modal} title=${t ? 'تعديل بيانات ' + t.name : 'إضافة فني'} onClose=${onClose} footer=${html`<button className="btn primary" onClick=${() => { if (act('saveTechnician', f).ok) onClose(); }}>حفظ</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <div className="form">
      <${Field} label="الاسم" req id="tc-n"><input id="tc-n" value=${f.name} onInput=${set('name')} /><//>
      <${Field} label="الوظيفة" id="tc-t"><input id="tc-t" value=${f.title} onInput=${set('title')} /><//>
      ${t ? html`<${Field} label="الرقم الوظيفي" id="tc-e" hint="محفوظ في سجل الموظف للرواتب والمستندات."><input id="tc-e" value=${f.empNo || ''} readOnly /><//>` : null}
      <${Field} label="حالة العمل" id="tc-s"><${Sel} id="tc-s" value=${f.status} onChange=${set('status')} placeholder=${false} options=${[['active', 'على رأس العمل'], ['leave', 'إجازة'], ['inactive', 'منتهي الخدمة']]} /><//>
      <${Field} label="الراتب الشهري (للتخطيط)" id="tc-sal"><${MoneyIn} id="tc-sal" value=${f.salary} onChange=${set('salary')} /><//>
    </div>
    <div className="field"><span className="flabel">الوثائق وتواريخ الانتهاء</span>
      ${(f.docs || []).map((d, i) => html`<div key=${i} className="row small"><span className="sp">${d.name}</span><span className="num">${sd(d.expiry)}</span><button className="link" onClick=${() => set('docs')(f.docs.filter((_, j) => j !== i))}>حذف</button></div>`)}
      <div className="row"><input placeholder="اسم الوثيقة" value=${doc.name} onInput=${(e) => setDoc(Object.assign({}, doc, { name: e.target.value }))} style=${{ flex: 2 }} aria-label="اسم الوثيقة" /><input type="date" value=${doc.expiry} onInput=${(e) => setDoc(Object.assign({}, doc, { expiry: e.target.value }))} style=${{ flex: 1 }} aria-label="تاريخ الانتهاء" /><button className="btn sm" onClick=${addDoc}>إضافة</button></div>
    </div>
  <//>`;
}
function VehicleForm({ onClose }) {
  const { state: s, act } = useApp();
  const v = s.vehicle;
  const [f, set] = useForm({ plate: v.plate, model: v.model, insuranceExpiry: v.insuranceExpiry, inspectionExpiry: v.inspectionExpiry, registrationExpiry: v.registrationExpiry, insuranceStatus: v.insuranceStatus, oilInterval: v.oilInterval });
  return html`<${Modal} title="بيانات المركبة" onClose=${onClose} footer=${html`<button className="btn primary" onClick=${() => { if (act('saveVehicle', Object.assign({}, f, { oilInterval: Number(f.oilInterval) || 5000 })).ok) onClose(); }}>حفظ</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <div className="form">
      <${Field} label="رقم اللوحة (تجريبي)" id="v-p"><input id="v-p" value=${f.plate} onInput=${set('plate')} /><//>
      <${Field} label="النوع" id="v-m"><input id="v-m" value=${f.model} onInput=${set('model')} /><//>
      <${Field} label="حالة التأمين" id="v-is"><input id="v-is" value=${f.insuranceStatus} onInput=${set('insuranceStatus')} /><//>
      <${Field} label="انتهاء التأمين" id="v-ie"><input id="v-ie" type="date" value=${f.insuranceExpiry} onInput=${set('insuranceExpiry')} /><//>
      <${Field} label="انتهاء الفحص الدوري" id="v-in"><input id="v-in" type="date" value=${f.inspectionExpiry} onInput=${set('inspectionExpiry')} /><//>
      <${Field} label="تجديد الاستمارة" id="v-re"><input id="v-re" type="date" value=${f.registrationExpiry} onInput=${set('registrationExpiry')} /><//>
      <${Field} label="فترة تغيير الزيت (كم)" id="v-oi"><input id="v-oi" type="number" value=${f.oilInterval} onInput=${set('oilInterval')} /><//>
    </div>
  <//>`;
}

function PartnerForm({ onClose, p }) {
  const { state: s, act } = useApp();
  const [f, set] = useForm(p ? { id: p.id, name: p.name, role: p.role, split: s.settings.capitalSplit[p.id] == null ? '' : s.settings.capitalSplit[p.id] } : { name: '', role: 'capital', split: '' });
  const others = s.partners.filter((x) => x.role === 'capital' && x.id !== (p && p.id));
  const tot = others.reduce((a, x) => a + Number(s.settings.capitalSplit[x.id] || 0), 0) + (f.role === 'capital' ? Number(f.split || 0) : 0);
  return html`<${Modal} title=${p ? 'تعديل بيانات ' + p.name : 'إضافة شريك'} onClose=${onClose} footer=${html`<button className="btn primary" onClick=${() => { if (act('savePartner', f).ok) onClose(); }}>${p ? 'حفظ الشريك' : 'إضافة الشريك'}</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <div className="form">
      <${Field} label="اسم الشريك" req id="pt-n" full><input id="pt-n" value=${f.name} onInput=${set('name')} /><//>
      <${Field} label="الدور" req id="pt-r"><${Sel} id="pt-r" value=${f.role} onChange=${set('role')} placeholder=${false} options=${[['capital', 'شريك رأسمالي'], ['operating', 'شريك تشغيلي']]} /><//>
      ${f.role === 'capital' ? html`<${Field} label="نسبته من حصة الرأسماليين %" req id="pt-s" hint=${'مجموع الرأسماليين بعد الحفظ: ' + G.r2(tot) + '%'} err=${Math.abs(tot - 100) > 0.001 && f.split !== '' ? 'المجموع يجب أن يصل إلى 100% قبل اعتماد أي توزيع' : null}><input id="pt-s" type="number" min="0" max="100" step="0.5" value=${f.split} onInput=${set('split')} /><//>` : html`<div className="note">حصة الشريك التشغيلي تُحدد في الإعدادات (حالياً ${s.settings.operatingPct}% من الأرباح القابلة للتوزيع).</div>`}
    </div>
    <div className="note">إضافة الشريك لا تسجل أي مبلغ. رأس المال يُسجل من «تسجيل مساهمة إضافية» بنوع رأس المال، أو من استيراد البيانات.</div>
  <//>`;
}

/* اختيار فاتورة لتسجيل سدادها (زر «تسجيل سداد مصروف») — يفتح نموذج السداد الأصلي */
function PayPickForm({ onClose }) {
  const { state: s, openModal } = useApp();
  const list = s.expenses.filter((e) => e.status === 'approved' && G.expenseCalc(s, e).remaining > 0);
  const [id, setId] = useState((list[0] || {}).id || '');
  const e = list.find((x) => x.id === id);
  const c = e ? G.expenseCalc(s, e) : null;
  const next = () => { if (!e) return; onClose(); openModal('pay', { e, quick: 'pay' }); };
  return html`<${Modal} title="تسجيل سداد مصروف" sub="اختر الفاتورة المعتمدة غير المسددة" onClose=${onClose} footer=${html`<button className="btn primary" disabled=${!e} onClick=${next}>متابعة إلى السداد</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    ${!list.length ? html`<${Callout} kind="ok">لا توجد فواتير معتمدة غير مسددة.<//>` : html`
    <div className="form">
      <${Field} label="الفاتورة" req id="pp-e" full><${Sel} id="pp-e" value=${id} onChange=${setId} placeholder=${false} options=${list.map((x) => { const k = G.expenseCalc(s, x); return [x.id, x.no + ' — ' + x.vendor + ' — متبقٍ ' + money(k.remaining) + ' ر.س']; })} /><//>
    </div>
    ${c ? html`<div className="calc-box"><div className="kv"><span>الإجمالي</span><${M} v=${c.total} /></div><div className="kv"><span>المدفوع</span><${M} v=${c.paid} /></div><div className="kv tot"><span>المتبقي — الحد الأعلى للسداد</span><${M} v=${c.remaining} /></div></div>` : null}
    <div className="note">المصروفات التي دفعها الشركاء لا تظهر هنا؛ تُسدَّد للشريك من «الشركاء والالتزامات».</div>`}
  <//>`;
}
/* «تسجيل إيداع» / «تسجيل سحب»: كل حركة نقدية يجب أن يكون لها سبب محاسبي، فيُختار نوعها ثم يُفتح نموذجها الأصلي */
function CashMoveForm({ onClose, dir }) {
  const { openModal, can } = useApp();
  const IN = [
    ['collection', {}, 'wallet', 'تحصيل من عميل', 'دفعة على مستخلص معتمد — تخفض المستحق على العميل.', can('edit')],
    ['contribution', {}, 'partners', 'مبلغ من شريك', 'رأس مال أو قرض أو سلفة من شريك — ليست إيراداً.', can('edit')],
    ['transfer', {}, 'transfer', 'نقل من حساب آخر', 'تحويل داخلي — لا يغيّر إجمالي النقد.', can('edit')],
    ['adjust', {}, 'edit', 'زيادة جرد غير مفسَّرة', 'تسوية نقدية بمبرر — للمدير العام.', can('settings')]];
  const OUT = [
    ['payPick', {}, 'expenses', 'سداد فاتورة مصروف', 'سداد فاتورة معتمدة — لا يُثبت المصروف مرة ثانية.', can('edit')],
    ['settle', {}, 'partners', 'سداد لشريك', 'رد قرض أو مصروف دفعه الشريك أو صرف أرباح معتمدة.', can('edit')],
    ['transfer', {}, 'transfer', 'نقل إلى حساب آخر', 'تحويل داخلي — مثل تعزيز عهدة الفنيين.', can('edit')],
    ['vat', {}, 'reports', 'سداد ضريبة القيمة المضافة', 'سداد صافي الضريبة المستحقة للهيئة.', can('settings')],
    ['adjust', {}, 'edit', 'عجز جرد غير مفسَّر', 'تسوية نقدية بمبرر — للمدير العام.', can('settings')]];
  const list = (dir === 'out' ? OUT : IN).filter((o) => o[5]);
  return html`<${Modal} title=${dir === 'out' ? 'تسجيل سحب' : 'تسجيل إيداع'} sub="اختر سبب الحركة" onClose=${onClose} footer=${html`<button className="btn" onClick=${onClose}>إلغاء</button>`}>
    <div className="note">لا يوجد ${dir === 'out' ? 'سحب' : 'إيداع'} حر بلا سبب: كل حركة نقدية تُسجَّل بنوعها حتى يبقى الرصيد مطابقاً للقيود ولا تتكرر العمليات.</div>
    <div className="stack" style=${{ gap: 8 }}>${list.map((o) => html`<button key=${o[0] + o[3]} type="button" className="btn cm-opt" onClick=${() => { onClose(); openModal(o[0], o[1]); }}>
      <${Icon} n=${o[2]} s=${18} /><span className="cm-t"><b>${o[3]}</b><span className="small muted">${o[4]}</span></span></button>`)}</div>
  <//>`;
}


/* الالتزامات القائمة بأصلها والمسدد منها — للعرض فقط؛ الأرقام من المحرك (G.obligations / expenseCalc / partnerObligations / vatPosition) */
const OBL_SRC_L = { bill: 'فاتورة مورد', scheduled: 'التزام مجدول', partner: 'مستحق شريك', dividend: 'أرباح معتمدة', vat: 'ضريبة القيمة المضافة' };
const OBL_T = { loan: 'قرض شريك', advance: 'سلفة شريك', expense_paid: 'مصروف دفعه شريك', dividend: 'أرباح معتمدة' };
const isSalary = (t) => /رواتب|أجور/.test(t || '');
function oblRows(s) {
  const po = G.partnerObligations(s); const v = G.vatPosition(s);
  return G.obligations(s).map((o) => {
    let principal = o.amount, paid = 0, type = OBL_SRC_L[o.src], cat = '', skind = '';
    if (o.src === 'bill') { const e = s.expenses.find((x) => x.id === o.id); const c = G.expenseCalc(s, e); principal = c.total; paid = c.paid; cat = e.category; }
    else if (o.src === 'scheduled') { const x = s.scheduled.find((y) => y.id === o.id) || {}; cat = x.category || ''; skind = x.kind || ''; }
    else if (o.src === 'partner' || o.src === 'dividend') { const p = po.find((x) => x.id === o.id); if (p) { principal = p.principal; paid = p.paid; type = OBL_T[p.type] || type; } }
    else if (o.src === 'vat') { principal = G.r2(v.output - v.input); paid = v.settled; }
    const salary = (o.src === 'bill' || o.src === 'scheduled') && (skind === 'salary' || isSalary(cat) || isSalary(o.label));
    const status = o.days != null && o.days < 0 ? 'late' : paid > 0 ? 'partial' : 'open';
    return Object.assign({}, o, { principal: G.r2(principal), paid: G.r2(paid), remaining: o.amount, type: salary ? 'رواتب مستحقة' : type, cat, salary, status, kindKey: o.type });
  });
}
// يفتح نموذج السداد الأصلي المناسب لكل التزام — لا توجد عملية سداد جديدة في المحرك
function openOblPay(s, o, openModal) {
  if (o.src === 'bill') openModal('pay', { e: s.expenses.find((e) => e.id === o.id) });
  else if (o.src === 'partner') openModal('settle', { preset: { partnerId: o.partnerId, kind: { loan: 'loan_repay', advance: 'advance_refund', expense_paid: 'expense_reimburse' }[o.kindKey], sourceId: o.id } });
  else if (o.src === 'dividend') openModal('settle', { preset: { partnerId: o.partnerId, kind: 'dividend_pay', sourceId: o.id.split('|')[0] } });
  else if (o.src === 'vat') openModal('vat', {});
  else if (o.src === 'scheduled') { const x = s.scheduled.find((y) => y.id === o.id); openModal('expense', { preset: { date: today(), category: x.category, vendor: x.party, desc: x.name, amount: x.amount, vat: 0, dueDate: x.dueDate, obligationId: x.id } }); }
}
/* «تسجيل سداد التزام»: اختيار الالتزام ثم فتح نموذج سداده الأصلي (الذي يمنع تجاوز المتبقي) */
function PayOblForm({ onClose }) {
  const { state: s, openModal, can } = useApp();
  const list = oblRows(s).filter((o) => o.remaining > 0 && (o.src !== 'vat' || can('settings')));
  const [id, setId] = useState((list[0] || {}).id || '');
  const o = list.find((x) => x.id === id);
  const next = () => { if (!o) return; onClose(); openOblPay(s, o, openModal); };
  return html`<${Modal} title="تسجيل سداد التزام" sub="اختر الالتزام ثم أكمل السداد في نموذجه" onClose=${onClose} footer=${html`<button className="btn primary" disabled=${!o} onClick=${next}>${o && o.src === 'scheduled' ? 'تحويل إلى فاتورة' : 'متابعة إلى السداد'}</button><button className="btn" onClick=${onClose}>إلغاء</button>`}>
    ${!list.length ? html`<${Callout} kind="ok">لا توجد التزامات قائمة.<//>` : html`
    <div className="form"><${Field} label="الالتزام" req id="po-o" full><${Sel} id="po-o" value=${id} onChange=${setId} placeholder=${false} options=${list.map((x) => [x.id, x.type + ' — ' + (x.party || '') + ' — ' + x.label + ' — متبقٍ ' + money(x.remaining)])} /><//></div>
    ${o ? html`<div className="calc-box"><div className="kv"><span>أصل المبلغ</span><${M} v=${o.principal} /></div><div className="kv"><span>المسدد</span><${M} v=${o.paid} /></div><div className="kv tot"><span>المتبقي — الحد الأعلى للسداد</span><${M} v=${o.remaining} /></div></div>` : null}
    ${o && o.src === 'scheduled' ? html`<div className="note">الالتزام المجدول لم تصدر فاتورته بعد؛ يُحوَّل إلى فاتورة مصروف ثم يُسدَّد منها حتى لا يُحتسب مرتين.</div>` : null}`}
  <//>`;
}

const MODALS = { reverse: ReverseForm, golive: GoLiveWizard, glbank: GlBankTaskModal, payObl: PayOblForm, payPick: PayPickForm, cashMove: CashMoveForm, health: HealthModal, source: SourceModal, partner: PartnerForm, cancelExpense: CancelExpenseForm,extract: ExtractForm, extractStatus: ExtractStatusForm, collection: CollectionForm, expense: ExpenseForm, pay: PayForm, review: ReviewExpense,
  contribution: ContributionForm, settle: SettleForm, transfer: TransferForm, adjust: AdjustForm, account: AccountForm, vat: VatForm, scheduled: ScheduledForm,
  reserveMove: ReserveMoveForm, project: ProjectForm, task: TaskForm, maintenance: MaintenanceForm, tech: TechForm, vehicle: VehicleForm };