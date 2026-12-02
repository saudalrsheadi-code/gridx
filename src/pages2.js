/* ============================================================
   GRID X — الشركاء، التوزيعات، الالتزامات، المركبات، الفنيون، التقارير، التنبيهات، الإعدادات
   ============================================================ */

/* ======================= الشركاء والمساهمات ======================= */
const P_OT = { loan: 'قرض', advance: 'سلفة', expense_paid: 'مصروف دفعه الشريك', dividend: 'أرباح معتمدة' };
// «tab:loans» (رابط قديم) يفتح صفحة القروض والسلف المستقلة
function Partners(props) {
  return props.focus === 'tab:loans' ? html`<${PartnerLoans} />` : html`<${PartnersMain} focus=${props.focus} />`;
}
function PartnersMain({ focus }) {
  const { state: s, openModal, can, act, openDoc, confirm } = useApp();
  const [tab, setTab] = useState('register');
  const [stmt, setStmt] = useState(focus || null);
  const [fp, setFp] = useState(''); const [ft, setFt] = useState(''); const [fs, setFs] = useState(''); const [fd, setFd] = useState('');
  const [cf, setCf] = useState(''); const [sk, setSk] = useState(''); const [kf, setKf] = useState('');
  useEffect(() => { if (focus) setStmt(focus); }, [focus]);
  const sums = s.partners.map((p) => Object.assign({ p, id: p.id }, G.partnerSummary(s, p.id)));
  const obl = G.partnerObligations(s);
  const t = today();
  const fyFrom = s.settings.fiscalYearStart;
  const paidPeriod = G.r2(G.sum(s.settlements.filter((x) => x.date >= fyFrom), (x) => x.amount) - G.sum(s.settlements.filter((x) => x.cancelledDate && x.cancelledDate >= fyFrom), (x) => x.amount));
  const typeOk = (o) => !ft || (ft === 'loanadv' ? ['loan', 'advance'].includes(o.type) : ft === 'liab' ? ['loan', 'advance', 'expense_paid'].includes(o.type) : o.type === ft);
  const stOk = (o) => !fs || (fs === 'outstanding' ? o.remaining > 0 : o.status === fs);
  const oblF = obl.filter((o) => (!fp || o.partnerId === fp) && typeOk(o) && stOk(o) && (!fd || (o.due && G.daysBetween(t, o.due) <= Number(fd))));
  const contribs = s.contributions.slice().reverse().filter((k) => (!cf || (cf === 'equity' ? ['capital', 'in_kind'].includes(k.type) && k.status === 'approved' : k.type === cf)) && (!fp || k.partnerId === fp));
  const setts = s.settlements.slice().reverse().filter((x) => (!sk || x.kind === sk) && (!fp || x.partnerId === fp));
  const share = (p) => p.role === 'operating' ? s.settings.operatingPct + '% من الإجمالي' : (s.settings.capitalSplit[p.id] || 0) + '% من حصة الرأسماليين';
  const eff = (p) => p.role === 'operating' ? s.settings.operatingPct : G.r2((100 - s.settings.operatingPct) * (s.settings.capitalSplit[p.id] || 0) / 100);
  const clearAll = () => { setFp(''); setFt(''); setFs(''); setFd(''); setCf(''); setSk(''); };
  const go = (k, tb, o) => { clearAll(); if (kf === k) { setKf(''); return; } setKf(k); setTab(tb); if (o.ft) setFt(o.ft); if (o.fs) setFs(o.fs); if (o.cf) setCf(o.cf); if (o.sk) setSk(o.sk); };
  const tot = (k) => G.sum(sums, (x) => x[k]);
  const ops = s.partners.filter((p) => p.role === 'operating').length;
  return html`<${Fragment}>
    <${PageIntro} text="ملف كل شريك ومساهماته وما له على المؤسسة. رأس المال والقروض والسلف والمستحقات والأرباح تُعرض منفصلة ولا تُجمع في رصيد واحد.">${can('edit') ? html`
      ${can('settings') ? html`<button className="btn sm" onClick=${() => openModal('partner', {})}><${Icon} n="plus" s=${15} />إضافة شريك</button>` : null}
      <button className="btn primary sm" onClick=${() => openModal('contribution', { type: 'capital' })}><${Icon} n="plus" s=${15} />تسجيل مساهمة</button>
      <button className="btn sm" onClick=${() => openModal('contribution', { type: 'loan' })}>تسجيل قرض شريك</button>
      <button className="btn sm" onClick=${() => openModal('contribution', { type: 'advance' })}>تسجيل سلفة شريك</button>
      <button className="btn sm" onClick=${() => openModal('settle', {})}><${Icon} n="wallet" s=${15} />تسجيل سداد أو استرداد</button>` : null}<//>
    <div className="kpis">
      <${Kpi} label="عدد الشركاء" raw=${s.partners.length} unit=${false} sub=${'تشغيلي ' + ops + ' | رأسمالي ' + (s.partners.length - ops)} active=${kf === 'n'} onGo=${() => go('n', 'register', {})} />
      <${Kpi} label="رأس المال المسجل" value=${G.sum(sums, (x) => x.bal.capital || 0)} tone="teal" sub=${'أصلي ' + money0(tot('original')) + ' | زيادات ' + money0(tot('additional'))} active=${kf === 'cap'} onGo=${() => go('cap', 'contribs', { cf: 'equity' })} />
      <${Kpi} label="القروض القائمة من الشركاء" value=${G.sum(sums, (x) => x.bal.loan || 0)} tone="warn" active=${kf === 'loan'} onGo=${() => go('loan', 'obl', { ft: 'loan', fs: 'outstanding' })} />
      <${Kpi} label="السلف غير المسواة" value=${G.sum(sums, (x) => x.bal.advance || 0)} active=${kf === 'adv'} onGo=${() => go('adv', 'obl', { ft: 'advance', fs: 'outstanding' })} />
      <${Kpi} label="إجمالي المستحقات للشركاء" value=${tot('liabilities')} sub="قروض + سلف + مصروفات دفعوها — بلا أرباح ولا رأس مال" active=${kf === 'liab'} onGo=${() => go('liab', 'obl', { ft: 'liab', fs: 'outstanding' })} />
      <${Kpi} label="أرباح معتمدة غير مدفوعة" value=${tot('divRemaining')} tone=${tot('divRemaining') > 0 ? 'warn' : ''} active=${kf === 'divu'} onGo=${() => go('divu', 'obl', { ft: 'dividend', fs: 'outstanding' })} />
      <${Kpi} label="الأرباح المدفوعة" value=${tot('divPaid')} tone="ok" sub=${'كل ما سُدّد للشركاء هذه السنة: ' + money0(paidPeriod)} active=${kf === 'divp'} onGo=${() => go('divp', 'settle', { sk: 'dividend_pay' })} />
    </div>
    <div className="panel">
      <div className="panel-h" style=${{ paddingBlock: 0 }}><${Tabs} value=${tab} onChange=${(v) => { setTab(v); setKf(''); }} tabs=${[['register', 'بطاقات الشركاء', s.partners.length], ['contribs', 'المساهمات', s.contributions.length], ['obl', 'الالتزامات تجاه الشركاء', obl.filter((o) => o.remaining > 0).length], ['settle', 'حركات السداد', s.settlements.length]]} /></div>
      ${tab === 'register' ? html`<div className="panel-b"><div className="pcards">${sums.map((r) => html`<section key=${r.id} className="pcard">
          <div className="row" style=${{ justifyContent: 'space-between' }}><div><div className="strong">${r.p.name}</div><div className="sub">${share(r.p)} — فعلياً <span className="num">${eff(r.p)}%</span> من الموزّع</div></div><${Badge} c=${r.p.role === 'operating' ? 'blue' : 'teal'}>${r.p.role === 'operating' ? 'شريك تشغيلي' : 'شريك رأسمالي'}<//></div>
          <div className="kv small"><span>رأس المال (حقوق ملكية)</span><${M} v=${r.bal.capital || 0} /></div>
          <div className="kv small muted"><span>منه: المساهمة الأصلية / الزيادات</span><span className="num">${money0(r.original)} / ${money0(r.additional)}</span></div>
          <div className="kv small"><span>القرض القائم</span><${M} v=${r.bal.loan || 0} /></div>
          <div className="kv small"><span>السلفة القائمة</span><${M} v=${r.bal.advance || 0} /></div>
          <div className="kv small"><span>مستحق له عن مصروفات دفعها</span><${M} v=${r.bal.expense || 0} /></div>
          <div className="hr"></div>
          <div className="kv small"><span>الأرباح المستحقة (المعتمدة)</span><${M} v=${r.divAccrued} /></div>
          <div className="kv small"><span>الأرباح المدفوعة</span><${M} v=${r.divPaid} /></div>
          <div className="kv small strong"><span>الأرباح المتبقية</span><${M} v=${r.divRemaining} cls=${r.divRemaining > 0 ? 'neg' : ''} /></div>
          ${r.bal.receivable ? html`<div className="kv small"><span>مبالغ مدينة على الشريك</span><${M} v=${r.bal.receivable} /></div>` : null}
          <details className="adv"><summary>تفاصيل إضافية</summary>
            <div className="kv small"><span>قروض قدّمها (الأصل)</span><${M} v=${r.loans} /></div>
            <div className="kv small"><span>سلف قدّمها (الأصل)</span><${M} v=${r.advances} /></div>
            <div className="kv small"><span>مصروفات دفعها (الأصل)</span><${M} v=${r.expensesPaid} /></div>
            <div className="kv small"><span>المسدد له عدا الأرباح</span><${M} v=${r.repaid} /></div>
            ${r.pendingCount ? html`<div className="small" style=${{ color: 'var(--warn)' }}>${r.pendingCount} مساهمة بانتظار الاعتماد</div>` : null}
          </details>
          <div className="row"><button className="btn sm" onClick=${() => setStmt(r.id)}><${Icon} n="doc" s=${15} />كشف الحساب</button>${can('edit') ? html`<button className="btn ghost sm" onClick=${() => openModal('contribution', { partnerId: r.id })}>مساهمة لهذا الشريك</button>` : null}</div>
        </section>`)}</div>
        <div className="note" style=${{ marginTop: 12 }}>نسب الشركاء الرأسماليين محسوبة من حصتهم الجماعية (${100 - s.settings.operatingPct}%)، وحصة الشريك التشغيلي ${s.settings.operatingPct}% من الإجمالي. النسب تُدار من الإعدادات فقط.</div></div>` : null}
      ${tab === 'contribs' ? html`
        ${kf === 'cap' ? html`<div className="panel-b tight"><div className="row small"><${Badge} c="blue" plain>القائمة: مساهمات رأس المال المعتمدة<//><button className="btn ghost sm" onClick=${() => { setKf(''); setCf(''); }}>عرض الكل</button></div></div>` : null}
        <${FilterBar} count=${s.contributions.length} active=${!!(fp || cf)} onClear=${() => { setFp(''); setCf(''); setKf(''); }}>
          <${Sel} value=${fp} onChange=${setFp} placeholder="كل الشركاء" options=${s.partners.map((p) => [p.id, p.name])} />
          <${Sel} value=${cf} onChange=${setCf} placeholder="كل الأنواع" options=${[['equity', 'رأس المال المعتمد (نقدي وعيني)']].concat(Object.entries(G.CONTRIB_TYPES))} />
        <//>
        <${Table} rows=${contribs} empty=${html`<${FilteredEmpty} onClear=${() => { setFp(''); setCf(''); setKf(''); }} />`} cols=${[
        { key: 'no', label: 'الرقم', render: (r) => html`<span className="num strong">${r.no}</span>` },
        { key: 'date', label: 'التاريخ', render: (r) => html`<span className="num">${sd(r.date)}</span>` },
        { key: 'p', label: 'الشريك', render: (r) => pName(s, r.partnerId) },
        { key: 'type', label: 'النوع', render: (r) => html`<div>${r.original ? 'رأس المال التأسيسي' : G.CONTRIB_TYPES[r.type]}</div><div className="sub">${r.purpose || ''}</div>` },
        { key: 'cls', label: 'التصنيف', render: (r) => html`<${Badge} c=${['capital', 'in_kind'].includes(r.type) ? 'teal' : 'warn'} plain>${['capital', 'in_kind'].includes(r.type) ? 'حقوق ملكية' : 'التزام'}<//>` },
        { key: 'acc', label: 'الحساب', render: (r) => html`<span className="small">${r.accountId ? accName(s, r.accountId) : r.type === 'expense_paid' ? 'دُفع مباشرة للمورد' : 'غير نقدية'}</span>` },
        { key: 'amount', label: 'المبلغ', n: true, render: (r) => html`<${M} v=${r.amount} />` },
        { key: 'status', label: 'الحالة', render: (r) => r.cancelledDate && r.type !== 'expense_paid' ? html`<${RevCell} coll="contributions" r=${r} />` : html`<${ContribBadge} s=${r.status} />${r.status === 'approved' && r.type !== 'expense_paid' ? html` <${RevCell} coll="contributions" r=${r} />` : null}` },
        { key: 'a', label: '', nosort: true, render: (r) => html`<div className="row" style=${{ flexWrap: 'nowrap', gap: 4 }}>${r.status === 'draft' && can('approveContrib') ? html`<button className="btn sm primary" onClick=${() => r.type === 'in_kind' ? confirm({ title: 'اعتماد مساهمة عينية ' + r.no, body: G.IN_KIND_MSG + (G.inKindMissing(r).length ? ' الناقص حالياً: ' + G.inKindMissing(r).join('، ') + '.' : ' البيانات مكتملة؛ الاعتماد يرفع رأس المال بالقيمة المقدّرة دون أي أثر على النقد أو الإيرادات.'), label: 'اعتماد', run: () => act('approveContribution', { id: r.id }) }) : act('approveContribution', { id: r.id })}>اعتماد</button><button className="btn sm danger" onClick=${() => confirm({ title: 'إلغاء ' + r.no, body: 'ستُلغى العملية ' + r.no + ' (' + G.CONTRIB_TYPES[r.type] + ' — ' + money(r.amount) + ' ر.س) للشريك ' + pName(s, r.partnerId) + '، ولن تدخل في أرصدته. لا يمكن التراجع عن الإلغاء.', label: 'إلغاء العملية ' + r.no, danger: true, run: () => act('cancelContribution', { id: r.id }) })}>إلغاء</button>` : null}<button className="btn ghost sm" onClick=${() => openDoc(Docs.contribution(s, r))}>عرض السند</button></div>` }]} />` : null}
      ${tab === 'obl' ? html`
        <${FilterBar} count=${obl.length} active=${!!(fp || ft || fs || fd)} onClear=${() => { setFp(''); setFt(''); setFs(''); setFd(''); setKf(''); }}>
          <${Sel} value=${fp} onChange=${setFp} placeholder="كل الشركاء" options=${s.partners.map((p) => [p.id, p.name])} />
          <${Sel} value=${ft} onChange=${setFt} placeholder="كل الأنواع" options=${[['liab', 'المستحقات (قروض وسلف ومصروفات)'], ['loanadv', 'القروض والسلف']].concat(Object.entries(P_OT))} />
          <${Sel} value=${fs} onChange=${setFs} placeholder="كل الحالات" options=${[['outstanding', 'قائم (عليه رصيد)']].concat(Object.entries(OBL_BADGE).map(([k, v]) => [k, v[1]]))} />
          <${Sel} value=${fd} onChange=${setFd} placeholder="أي تاريخ استحقاق" options=${[['30', 'خلال 30 يوماً'], ['90', 'خلال 90 يوماً'], ['0', 'متأخر']]} />
        <//>
        <${Table} rows=${oblF} empty=${fp || ft || fs || fd ? html`<${FilteredEmpty} onClear=${() => { setFp(''); setFt(''); setFs(''); setFd(''); setKf(''); }} />` : html`<${Empty} title="لا توجد التزامات تجاه الشركاء" />`} foot=${html`<td colSpan="2">الإجمالي</td><td className="n"><${M} v=${G.sum(oblF, (o) => o.principal)} /></td><td className="n"><${M} v=${G.sum(oblF, (o) => o.paid)} /></td><td className="n"><${M} v=${G.sum(oblF, (o) => o.remaining)} /></td><td colSpan="3"></td>`} cols=${[
          { key: 'p', label: 'الشريك', sort: (r) => pName(s, r.partnerId), render: (r) => pName(s, r.partnerId) },
          { key: 'type', label: 'نوع المبلغ', render: (r) => html`<div>${P_OT[r.type]}</div><div className="sub">${r.type === 'dividend' ? r.label : r.purpose || ''}</div>` },
          { key: 'principal', label: 'أصل المبلغ', n: true, render: (r) => html`<${M} v=${r.principal} />` },
          { key: 'paid', label: 'المسدد', n: true, render: (r) => html`<${M} v=${r.paid} />` },
          { key: 'remaining', label: 'المتبقي', n: true, render: (r) => html`<span className="strong"><${M} v=${r.remaining} /></span>` },
          { key: 'due', label: 'الاستحقاق', sort: (r) => r.due || '9999', render: (r) => r.due ? html`<div className="num">${sd(r.due)}</div><div className="sub">${r.remaining > 0 ? daysLabel(G.daysBetween(t, r.due)) : ''}</div>` : html`<span className="sub">غير محدد</span>` },
          { key: 'status', label: 'الحالة', render: (r) => html`<${Badge} c=${OBL_BADGE[r.status][0]}>${OBL_BADGE[r.status][1]}<//>` },
          { key: 'a', label: '', nosort: true, render: (r) => can('edit') && r.remaining > 0 ? html`<button className="btn sm" onClick=${() => openModal('settle', { preset: { partnerId: r.partnerId, kind: r.kind, sourceId: r.type === 'dividend' ? r.distId : r.id } })}>${G.SETTLE_KINDS[r.kind]}</button>` : null }]} />` : null}
      ${tab === 'settle' ? html`
        <${FilterBar} count=${s.settlements.length} active=${!!(fp || sk)} onClear=${() => { setFp(''); setSk(''); setKf(''); }}>
          <${Sel} value=${fp} onChange=${setFp} placeholder="كل الشركاء" options=${s.partners.map((p) => [p.id, p.name])} />
          <${Sel} value=${sk} onChange=${setSk} placeholder="كل الأنواع" options=${Object.entries(G.SETTLE_KINDS)} />
        <//>
        <${Table} rows=${setts} empty=${html`<${FilteredEmpty} onClear=${() => { setFp(''); setSk(''); setKf(''); }} />`} cols=${[
        { key: 'no', label: 'السند', render: (r) => html`<span className="num strong">${r.no}</span>` },
        { key: 'date', label: 'التاريخ', render: (r) => html`<span className="num">${sd(r.date)}</span>` },
        { key: 'p', label: 'الشريك', render: (r) => pName(s, r.partnerId) },
        { key: 'kind', label: 'نوع العملية', render: (r) => G.SETTLE_KINDS[r.kind] },
        { key: 'acc', label: 'من حساب', render: (r) => html`<span className="small">${accName(s, r.accountId)}</span>` },
        { key: 'amount', label: 'المبلغ', n: true, render: (r) => html`<${M} v=${r.amount} />` },
        { key: 'rv', label: 'الحالة', nosort: true, render: (r) => html`<${RevCell} coll="settlements" r=${r} />` },
        { key: 'd', label: '', nosort: true, render: (r) => html`<button className="btn ghost sm" onClick=${() => openDoc(Docs.settlement(s, r))}>عرض السند</button>` }]} />` : null}
    </div>
    ${stmt ? html`<${StatementModal} pid=${stmt} onClose=${() => setStmt(null)} />` : null}
  <//>`;
}
// تفصيل كشف حساب الشريك حسب نوع الحركة — من حركات المحرك نفسها (partnerStatement)
function stmtBreakdown(st) {
  const E = st.entries;
  const S = (f) => G.sum(E.filter(f), (e) => e.amount);
  const cat = (c) => st.cats.find((x) => x.cat === c) || { closing: 0 };
  const isSet = (e) => e.src === 'settlement';
  return [
    ['capital', 'المساهمات الأصلية في رأس المال', S((e) => e.cat === 'capital' && e.original && e.amount > 0)],
    ['capital', 'زيادات رأس المال', S((e) => e.cat === 'capital' && !e.original && e.amount > 0)],
    ['capital', 'إعادة رأس المال', -S((e) => e.cat === 'capital' && e.amount < 0)],
    ['loan', 'القروض المقدمة', S((e) => e.cat === 'loan' && e.amount > 0)],
    ['loan', 'دفعات سداد القروض', -S((e) => e.cat === 'loan' && e.amount < 0)],
    ['advance', 'السلف المقدمة', S((e) => e.cat === 'advance' && e.amount > 0)],
    ['advance', 'المبالغ المستردة من السلف', -S((e) => e.cat === 'advance' && e.amount < 0)],
    ['expense', 'المصروفات التي دفعها الشريك', S((e) => e.cat === 'expense' && e.amount > 0)],
    ['expense', 'المبالغ المسددة له عن المصروفات', -S((e) => e.cat === 'expense' && e.amount < 0 && isSet(e))],
    ['expense', 'عكس مصروفات أُلغيت', -S((e) => e.cat === 'expense' && e.amount < 0 && !isSet(e))],
    ['dividend', 'الأرباح المستحقة (المعتمدة)', S((e) => e.cat === 'dividend' && e.amount > 0)],
    ['dividend', 'الأرباح المدفوعة', -S((e) => e.cat === 'dividend' && e.amount < 0)],
    ['dividend', 'التوزيعات المعتمدة وغير المدفوعة (الرصيد الختامي)', cat('dividend').closing],
    ['receivable', 'مبالغ مدينة على الشريك (زيادات مسجلة عليه — ليست سداداً)', S((e) => e.cat === 'receivable')],
    ['all', 'إجمالي المبالغ المسددة للشريك في الفترة', -S((e) => isSet(e) && e.amount < 0)]
  ];
}
function StatementModal({ pid, onClose }) {
  const { state: s, openDoc } = useApp();
  const [p, setP] = useState(pid);
  const [from, setFrom] = useState(s.settings.fiscalYearStart); const [to, setTo] = useState(today());
  const [cf, setCf] = useState('');
  const st = G.partnerStatement(s, p, from, to);
  const sum = G.partnerSummary(s, p);
  // رصيد الفئة بعد كل حركة
  const run = {}; st.cats.forEach((c) => { run[c.cat] = c.opening; });
  const ent = st.entries.map((e) => { run[e.cat] = G.r2((run[e.cat] || 0) + e.amount); return Object.assign({}, e, { after: run[e.cat] }); }).filter((e) => !cf || e.cat === cf);
  const bd = stmtBreakdown(st);
  // المطابقة: الرصيد الختامي لكل فئة = الافتتاحي + الحركات = رصيد الشريك في المحرك (إذا كانت نهاية الفترة اليوم)
  const recon = st.cats.every((c) => Math.abs(c.opening + G.sum(c.moves, (m) => m.amount) - c.closing) < 0.01) && (to < today() || st.cats.every((c) => Math.abs((sum.bal[c.cat] || 0) - c.closing) < 0.01));
  return html`<${Modal} title="كشف حساب شريك" size="xl" onClose=${onClose} footer=${html`<button className="btn primary" onClick=${() => openDoc(Docs.statement(s, p, from, to))}><${Icon} n="doc" s=${15} />معاينة للطباعة</button><button className="btn" onClick=${onClose}>إغلاق</button>`}>
    <div className="row"><${Sel} value=${p} onChange=${setP} placeholder=${false} options=${s.partners.map((x) => [x.id, x.name])} /><label className="small">من <input type="date" value=${from} onInput=${(e) => setFrom(e.target.value)} /></label><label className="small">إلى <input type="date" value=${to} onInput=${(e) => setTo(e.target.value)} /></label>
      <${Badge} c=${recon ? 'ok' : 'err'} plain>${recon ? 'الكشف مطابق للحركات والأرصدة' : 'يوجد فرق — راجع فحص سلامة المنصة'}<//></div>
    <h3 className="sec-t">الأرصدة حسب الفئة</h3>
    <div className="panel"><${Table} rowKey="cat" rows=${st.cats} onRow=${(r) => setCf(cf === r.cat ? '' : r.cat)} cols=${[
      { key: 'label', label: 'الفئة', render: (r) => html`<span className=${cf === r.cat ? 'strong' : ''}>${r.label}</span>` },
      { key: 'opening', label: 'رصيد افتتاحي', n: true, render: (r) => html`<${M} v=${r.opening} />` },
      { key: 'inc', label: 'زيادة', n: true, render: (r) => html`<${M} v=${r.inc} />` },
      { key: 'dec', label: 'نقص', n: true, render: (r) => html`<${M} v=${r.dec} />` },
      { key: 'closing', label: 'رصيد ختامي', n: true, render: (r) => html`<span className="strong"><${M} v=${r.closing} /></span>` }]} /></div>
    <h3 className="sec-t">تفصيل الحركات في الفترة</h3>
    <div className="calc-box stmt-bd">${bd.map(([c, l, v], i) => html`<div key=${i} className=${'kv small' + (c === 'all' ? ' tot' : '')}><span>${l}</span><${M} v=${v} /></div>`)}</div>
    <h3 className="sec-t">الحركات${cf ? ' — ' + G.PARTNER_CATS[cf] : ''}${cf ? html` <button className="btn ghost sm" onClick=${() => setCf('')}>كل الفئات</button>` : null}</h3>
    <div className="panel"><${Table} rows=${ent} empty=${html`<${Empty} title="لا حركات في الفترة" />`} cols=${[
      { key: 'date', label: 'التاريخ', render: (r) => html`<span className="num">${sd(r.date)}</span>` },
      { key: 'desc', label: 'البيان' },
      { key: 'cat', label: 'الفئة', render: (r) => html`<span className="small">${G.PARTNER_CATS[r.cat]}</span>` },
      { key: 'ref', label: 'المرجع', render: (r) => html`<span className="num small">${r.ref || '—'}</span>` },
      { key: 'amount', label: 'المبلغ', n: true, render: (r) => html`<${M} v=${r.amount} cls=${r.amount < 0 ? 'neg' : ''} />` },
      { key: 'after', label: 'رصيد الفئة بعد الحركة', n: true, render: (r) => html`<${M} v=${r.after} />` }]} /></div>
    <div className="note">المبلغ الموجب يزيد رصيد الفئة (مستحق للشريك أو حقوق ملكية)، والسالب يخفضه (سداد أو صرف). كل فئة رصيد مستقل. اضغط على فئة لعرض حركاتها فقط.</div>
  <//>`;
}

/* ======================= القروض والسلف ======================= */
const LOAN_KF = {
  loans: ['القروض القائمة', (o) => o.type === 'loan' && o.remaining > 0],
  loanBal: ['القروض القائمة', (o) => o.type === 'loan' && o.remaining > 0],
  advs: ['السلف غير المسواة', (o) => o.type === 'advance' && o.remaining > 0],
  advBal: ['السلف غير المسواة', (o) => o.type === 'advance' && o.remaining > 0]
};
function PartnerLoans() {
  const { state: s, openModal, can } = useApp();
  const t = today();
  const H = Number(s.settings.liabilityHorizon || 30);
  const all = G.partnerObligations(s).filter((o) => o.type === 'loan' || o.type === 'advance');
  const days = (o) => (o.due ? G.daysBetween(t, o.due) : null);
  const near = (o) => o.type === 'loan' && o.remaining > 0 && o.due && days(o) >= 0 && days(o) <= H;
  const lateAdv = (o) => o.type === 'advance' && o.remaining > 0 && o.due && days(o) < 0;
  const [kf, setKf] = useState(''); const [fp, setFp] = useState(''); const [fs, setFs] = useState('');
  const kfn = { loans: LOAN_KF.loans[1], loanBal: LOAN_KF.loanBal[1], advs: LOAN_KF.advs[1], advBal: LOAN_KF.advBal[1], near, late: lateAdv }[kf];
  const KFL = { loans: 'القروض القائمة', loanBal: 'القروض القائمة', advs: 'السلف غير المسواة', advBal: 'السلف غير المسواة', near: 'قروض تستحق خلال ' + H + ' يوماً', late: 'سلف متأخرة' };
  const rows = all.filter((o) => (!kfn || kfn(o)) && (!fp || o.partnerId === fp) && (!fs || (fs === 'outstanding' ? o.remaining > 0 : o.status === fs)));
  const loans = rows.filter((o) => o.type === 'loan'); const advs = rows.filter((o) => o.type === 'advance');
  const L = all.filter((o) => o.type === 'loan' && o.remaining > 0); const A = all.filter((o) => o.type === 'advance' && o.remaining > 0);
  const go = (k) => { setFp(''); setFs(''); setKf(kf === k ? '' : k); };
  const pay = (o) => openModal('settle', { preset: { partnerId: o.partnerId, kind: o.type === 'loan' ? 'loan_repay' : 'advance_refund', sourceId: o.id } });
  const st = (o) => html`<${Badge} c=${o.remaining > 0 && o.due && days(o) < 0 ? 'err' : OBL_BADGE[o.status][0]}>${o.remaining > 0 && o.due && days(o) < 0 ? 'متأخر' : OBL_BADGE[o.status][1]}<//>`;
  const showLoans = !kfn || ['loans', 'loanBal', 'near'].includes(kf); const showAdvs = !kfn || ['advs', 'advBal', 'late'].includes(kf);
  return html`<${Fragment}>
    <${PageIntro} text="قروض الشركاء وسلفهم للمؤسسة: الأصل والمسدد والرصيد المتبقي وتاريخ الاستحقاق. القرض والسلفة التزام على المؤسسة وليسا رأس مال ولا إيراداً.">${can('edit') ? html`
      <button className="btn primary sm" onClick=${() => openModal('settle', { preset: { kind: 'loan_repay' } })}><${Icon} n="wallet" s=${15} />تسجيل سداد قرض</button>
      <button className="btn sm" onClick=${() => openModal('settle', { preset: { kind: 'advance_refund' } })}><${Icon} n="wallet" s=${15} />استرداد سلفة</button>
      <button className="btn sm" onClick=${() => openModal('contribution', { type: 'loan' })}><${Icon} n="plus" s=${15} />تسجيل قرض شريك</button>
      <button className="btn sm" onClick=${() => openModal('contribution', { type: 'advance' })}><${Icon} n="plus" s=${15} />تسجيل سلفة شريك</button>` : null}<//>
    <div className="kpis">
      <${Kpi} label="عدد القروض القائمة" raw=${L.length} unit=${false} active=${kf === 'loans'} onGo=${() => go('loans')} />
      <${Kpi} label="إجمالي أرصدة القروض" value=${G.sum(L, (o) => o.remaining)} tone="warn" active=${kf === 'loanBal'} onGo=${() => go('loanBal')} />
      <${Kpi} label="عدد السلف غير المسواة" raw=${A.length} unit=${false} active=${kf === 'advs'} onGo=${() => go('advs')} />
      <${Kpi} label="إجمالي أرصدة السلف" value=${G.sum(A, (o) => o.remaining)} active=${kf === 'advBal'} onGo=${() => go('advBal')} />
      <${Kpi} label=${'قروض قريبة من الاستحقاق (' + H + ' يوماً)'} raw=${all.filter(near).length} unit=${false} tone=${all.filter(near).length ? 'warn' : ''} sub=${money0(G.sum(all.filter(near), (o) => o.remaining)) + ' ر.س'} active=${kf === 'near'} onGo=${() => go('near')} />
      <${Kpi} label="السلف المتأخرة" raw=${all.filter(lateAdv).length} unit=${false} tone=${all.filter(lateAdv).length ? 'err' : ''} sub=${all.filter(lateAdv).length ? money0(G.sum(all.filter(lateAdv), (o) => o.remaining)) + ' ر.س' : 'لا توجد'} active=${kf === 'late'} onGo=${() => go('late')} />
    </div>
    <div className="panel">
      ${kfn ? html`<div className="panel-b tight"><div className="row small"><${Badge} c="blue" plain>القائمة: ${KFL[kf]}<//><button className="btn ghost sm" onClick=${() => setKf('')}>عرض الكل</button></div></div>` : null}
      <${FilterBar} count=${all.length} active=${!!(fp || fs)} onClear=${() => { setFp(''); setFs(''); }}>
        <${Sel} value=${fp} onChange=${setFp} placeholder="كل الشركاء" options=${s.partners.map((p) => [p.id, p.name])} />
        <${Sel} value=${fs} onChange=${setFs} placeholder="كل الحالات" options=${[['outstanding', 'قائم (عليه رصيد)']].concat(Object.entries(OBL_BADGE).map(([k, v]) => [k, v[1]]))} />
      <//>
      ${showLoans ? html`<div className="panel-b"><h3 className="sec-t">القروض</h3></div>
      <${Table} rows=${loans} empty=${html`<${Empty} icon="check" title="لا توجد قروض مطابقة" />`} foot=${loans.length ? html`<td>الإجمالي</td><td className="n"><${M} v=${G.sum(loans, (o) => o.principal)} /></td><td colSpan="2"></td><td className="n"><${M} v=${G.sum(loans, (o) => o.paid)} /></td><td className="n"><${M} v=${G.sum(loans, (o) => o.remaining)} /></td><td colSpan="2"></td>` : null} cols=${[
        { key: 'p', label: 'الشريك', sort: (r) => pName(s, r.partnerId), render: (r) => pName(s, r.partnerId) },
        { key: 'principal', label: 'أصل القرض', n: true, render: (r) => html`<${M} v=${r.principal} />` },
        { key: 'date', label: 'تاريخ التقديم', render: (r) => html`<span className="num">${sd(r.date)}</span>` },
        { key: 'due', label: 'تاريخ الاستحقاق', sort: (r) => r.due || '9999', render: (r) => r.due ? html`<div className="num">${sd(r.due)}</div><div className="sub">${r.remaining > 0 ? daysLabel(days(r)) : ''}</div>` : html`<span className="sub">غير محدد</span>` },
        { key: 'paid', label: 'المسدد', n: true, render: (r) => html`<${M} v=${r.paid} />` },
        { key: 'remaining', label: 'الرصيد المتبقي', n: true, render: (r) => html`<span className="strong"><${M} v=${r.remaining} /></span>` },
        { key: 'status', label: 'الحالة', render: st },
        { key: 'a', label: '', nosort: true, render: (r) => can('edit') && r.remaining > 0 ? html`<button className="btn sm" onClick=${() => pay(r)}>سداد</button>` : null }]} />` : null}
      ${showAdvs ? html`<div className="panel-b"><h3 className="sec-t">السلف</h3></div>
      <${Table} rows=${advs} empty=${html`<${Empty} icon="check" title="لا توجد سلف مطابقة" />`} cols=${[
        { key: 'p', label: 'الشريك', sort: (r) => pName(s, r.partnerId), render: (r) => pName(s, r.partnerId) },
        { key: 'principal', label: 'قيمة السلفة', n: true, render: (r) => html`<${M} v=${r.principal} />` },
        { key: 'purpose', label: 'الغرض', render: (r) => html`<span className="small">${r.purpose || '—'}</span>` },
        { key: 'date', label: 'تاريخ التقديم', render: (r) => html`<span className="num">${sd(r.date)}</span>` },
        { key: 'paid', label: 'المسدد أو المسترد', n: true, render: (r) => html`<${M} v=${r.paid} />` },
        { key: 'remaining', label: 'الرصيد المتبقي', n: true, render: (r) => html`<span className="strong"><${M} v=${r.remaining} /></span>` },
        { key: 'status', label: 'الحالة', render: st },
        { key: 'a', label: '', nosort: true, render: (r) => can('edit') && r.remaining > 0 ? html`<button className="btn sm" onClick=${() => pay(r)}>استرداد</button>` : null }]} />` : null}
      <div className="panel-b"><div className="note">السداد لا يتجاوز الرصيد المتبقي. الزيادة تُرفض إلا إذا اختير صراحةً تسجيلها مبلغاً مديناً على الشريك، فلا تُحتسب سداداً للقرض.</div></div>
    </div>
  <//>`;
}

/* ======================= الأرباح والتوزيعات ======================= */
function Distributions() {
  const { state: s, can, go, openModal } = useApp();
  const [tab, setTab] = useState('sim');
  const [src, setSrc] = useState(null);
  const dn = G.distributableNow(s);
  const pv = dn.pv || G.distributionPreview(s, { from: today(), to: today() });
  const obl = G.partnerObligations(s);
  const divUnpaidRows = obl.filter((o) => o.type === 'dividend' && o.remaining > 0);
  const divPaidRows = s.settlements.filter((t) => t.kind === 'dividend_pay' && !t.cancelledDate);
  const divUnpaid = G.sum(divUnpaidRows, (o) => o.remaining);
  const divPaid = G.sum(divPaidRows, (t) => t.applied != null ? t.applied : t.amount);
  const divApproved = G.sum(s.distributions, (d) => d.amount);
  const resBal = G.sum(G.reserveBalances(s), (r) => r.balance);
  const sug = G.suggestedSafety(s);
  const per = sd(dn.from) + ' — ' + sd(dn.to);
  const afterLoss = G.r2(pv.opProfit - pv.carriedLoss);
  // هل يمكن التوزيع الآن؟ — من نتيجة المحرك نفسها
  const blocking = pv.errors.filter((e) => !/مبلغ التوزيع صفر/.test(e));
  const canNow = dn.ok && pv.maxDist > 0;
  const reason = !dn.ok ? dn.reason : blocking.length ? blocking[0]
    : pv.profitAfterReserves <= 0 ? 'لا توجد أرباح بعد إطفاء الخسائر وتكوين المخصصات.'
    : pv.liquidityCap <= 0 ? 'النقد المتاح لا يكفي: بعد خصم الالتزامات القريبة' + (pv.reservesCash ? ' والمخصصات المغطاة نقداً' : '') + ' وحد الأمان النقدي لا يبقى نقد للتوزيع.' : '';
  const shareRows = pv.shares.map((x) => Object.assign({ id: x.partnerId }, x));
  const D = {
    op: { t: 'الربح التشغيلي للفترة', v: pv.opProfit, def: 'الإيرادات المعتمدة − المصروفات التشغيلية للفترة المفتوحة منذ آخر توزيع (' + per + '). ليس نقداً.', f: 'إيرادات المستخلصات المعتمدة − الاستقطاعات + إيرادات أخرى − المصروفات التشغيلية', rows: pv.stages.filter((x) => ['revenue', 'opex', 'op'].includes(x.key)).map((x) => [x.label, x.value]), more: ['opProfit', dn.from, dn.to] },
    loss: { t: 'الخسائر المرحلة', v: pv.carriedLoss, def: 'نتيجة سالبة لفترة سابقة لم يغطها توزيع؛ تُطفأ قبل أي توزيع.', f: 'الأكبر بين صفر و(− نتيجة الفترة السابقة)', rows: [['نتيجة الفترة السابقة غير المغطاة', pv.priorResult], ['الخسارة المرحلة المطفأة', pv.carriedLoss]] },
    res: { t: 'المخصصات المطلوبة للفترة', v: pv.reservesSum, def: 'المخصصات التي يجب تكوينها من ربح هذه الفترة قبل التوزيع، بالنسب المعتمدة في الإعدادات.', f: 'لكل مخصص: النسبة × أساس الاحتساب', rows: pv.reserves.map((r) => [r.label + ' — ' + (r.pctSet ? r.pct + '%' : 'غير محددة') + ' من ' + r.baseLabel, r.amount]).concat([['رصيد المخصصات المكوّنة سابقاً (للعلم)', resBal]]) },
    cash: { t: 'النقد المتاح', v: pv.cash, def: 'المبالغ الموجودة فعلياً في البنك والصندوق والعهد الآن.', f: 'رصيد كل حساب = الافتتاحي + المقبوضات − المدفوعات', rows: G.accountBalances(s).map((a) => [a.name, a.balance]), more: ['cash'] },
    obl: { t: 'الالتزامات المستحقة قريباً', v: pv.oblTotal, def: 'التزامات يجب أن تُسدَّد قبل أي توزيع: الفواتير غير المسددة، الضريبة، الأرباح المعتمدة غير المصروفة، مستحقات الشركاء، وما يستحق خلال ' + (s.settings.liabilityHorizon || 30) + ' يوماً.', f: 'مجموع الالتزامات أدناه', rows: pv.obligations.map((o) => [o.label + (o.party ? ' — ' + o.party : ''), o.amount]) },
    safety: { t: 'حد الأمان النقدي', v: pv.safety, def: 'مبلغ يبقى في الحسابات دائماً ولا يُوزَّع. يُعدَّل من الإعدادات فقط.', f: 'القيمة المعتمدة في الإعدادات', rows: [['الحد المعتمد في الإعدادات', pv.safety]].concat(sug.ok ? [['الحد المقترح للاسترشاد (متوسط المصروفات النقدية الشهرية ÷ 2)', sug.value]] : []) },
    max: { t: 'الحد الأقصى الآمن للتوزيع', v: pv.maxDist, def: 'أقصى مبلغ يمكن توزيعه دون الإضرار بالسيولة: الأقل بين الأرباح القابلة للتوزيع وسقف السيولة.', f: 'الأقل بين (الأرباح بعد المخصصات) و(النقد − الالتزامات القريبة − المخصصات المغطاة نقداً − حد الأمان)', rows: [['الأرباح القابلة للتوزيع (بعد المخصصات)', pv.profitAfterReserves], ['سقف السيولة', pv.liquidityCap], ['النقد المتاح', pv.cash], ['ناقص: الالتزامات القريبة', -pv.oblTotal], ['ناقص: المخصصات المغطاة نقداً', -pv.reservesCash], ['ناقص: حد الأمان النقدي', -pv.safety]], more: ['distributable'] },
    dist: { t: 'الأرباح القابلة للتوزيع', v: pv.profitAfterReserves, def: 'الربح المحسوب محاسبياً بعد إطفاء الخسائر وتكوين المخصصات — قبل النظر في السيولة. ليس بالضرورة قابلاً للصرف نقداً.', f: 'الربح التشغيلي − الخسائر المرحلة − المخصصات', rows: [['الربح التشغيلي للفترة', pv.opProfit], ['ناقص: الخسائر المرحلة', -pv.carriedLoss], ['ناقص: المخصصات', -pv.reservesSum]] },
    divu: { t: 'الأرباح المعتمدة غير المدفوعة', v: divUnpaid, def: 'حصص معتمدة في توزيعات سابقة ولم تُصرف بعد — التزام على المؤسسة للشركاء.', f: 'حصة كل شريك المعتمدة − ما صُرف له', rows: divUnpaidRows.map((o) => [pName(s, o.partnerId) + ' — ' + o.label, o.remaining]), more: ['divUnpaid'] },
    divp: { t: 'الأرباح المدفوعة', v: divPaid, def: 'ما صُرف فعلياً للشركاء من أرباح معتمدة (سندات صرف الأرباح).', f: 'مجموع سندات «صرف أرباح معتمدة»', rows: divPaidRows.map((t) => [t.no + ' — ' + pName(s, t.partnerId) + ' — ' + sd(t.date), t.applied != null ? t.applied : t.amount]) }
  };
  const K = (k, tone, sub) => html`<${Kpi} label=${D[k].t} value=${D[k].v} tone=${tone} sub=${sub} active=${src === k} onGo=${() => setSrc(k)} />`;
  const cur = src ? D[src] : null;
  const capSplit = s.partners.map((p) => [p, p.role === 'operating' ? s.settings.operatingPct + '% من الإجمالي' : (s.settings.capitalSplit[p.id] || 0) + '% من حصة الرأسماليين (' + (100 - s.settings.operatingPct) + '%)']);
  return html`<${Fragment}>
    <${PageIntro} text="هل يمكن توزيع أرباح الآن؟ وكم بأمان؟ الأرباح المحسوبة ليست نقداً؛ التوزيع يراعي الخسائر والمخصصات والالتزامات القريبة وحد الأمان.">
      <button className="btn primary sm" onClick=${() => { const el = document.getElementById('can-dist'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }}>هل يمكننا توزيع أرباح؟</button>
      <button className="btn sm" onClick=${() => setTab('sim')}>${can('approveDist') ? 'محاكاة واعتماد توزيع' : 'محاكاة التوزيع'}</button>
      ${can('edit') ? html`<button className="btn sm" onClick=${() => openModal('reserveMove', {})}>تسجيل حركة على مخصص</button>` : null}<//>
    <div className="kpis">
      ${K('op', '', 'الفترة ' + per)}${K('loss', pv.carriedLoss > 0 ? 'err' : '', pv.carriedLoss > 0 ? 'تُطفأ قبل التوزيع' : 'لا توجد')}${K('res', '', 'بالنسب المعتمدة في الإعدادات')}${K('cash', 'teal')}${K('obl', pv.oblTotal > 0 ? 'warn' : '', pv.obligations.length + ' التزام')}
      ${K('safety', '', 'يبقى في الحسابات')}${K('max', canNow ? 'ok' : 'err', canNow ? 'يمكن التوزيع حتى هذا المبلغ' : 'لا يمكن التوزيع الآن')}${K('dist', '', 'محاسبياً — قبل قيد السيولة')}${K('divu', divUnpaid > 0 ? 'warn' : '', divUnpaidRows.length + ' حصة')}${K('divp', 'ok', divPaidRows.length + ' سند صرف')}
    </div>
    <section className="panel" id="can-dist">
      <div className="panel-h"><h2>هل يمكننا توزيع أرباح؟</h2><span className="sub">الفترة المفتوحة منذ آخر توزيع: ${per}</span><span className="sp"></span><${Badge} c=${canNow ? 'ok' : 'err'}>${canNow ? 'نعم — التوزيع ممكن الآن' : 'لا — التوزيع غير ممكن الآن'}<//></div>
      <div className="panel-b stack" style=${{ gap: 12 }}>
        ${canNow ? html`<${Callout} kind="ok">يمكن توزيع حتى <b className="num">${money(pv.maxDist)}</b> ر.س بأمان. ${pv.binding === 'liquidity' ? 'السيولة هي القيد الحاكم.' : 'الربح هو القيد الحاكم.'} الاعتماد يتم من تبويب المحاكاة بصلاحية المدير العام.<//>` : html`<${Callout} kind="err"><b>سبب المنع:</b> ${reason}<//>`}
        <div className="grid g2">
          <div className="calc-box">
            <div className="kv"><span>الربح المتاح (بعد إطفاء الخسائر)</span><${M} v=${afterLoss} /></div>
            <div className="kv"><span>المخصصات المطلوبة</span><${M} v=${-pv.reservesSum} /></div>
            <div className="kv tot"><span>الأرباح القابلة للتوزيع</span><${M} v=${pv.profitAfterReserves} /></div>
          </div>
          <div className="calc-box">
            <div className="kv"><span>النقد المتاح</span><${M} v=${pv.cash} /></div>
            <div className="kv"><span>الالتزامات القريبة</span><${M} v=${-pv.oblTotal} /></div>
            ${pv.reservesCash ? html`<div className="kv"><span>المخصصات المغطاة نقداً</span><${M} v=${-pv.reservesCash} /></div>` : null}
            <div className="kv"><span>حد الأمان النقدي</span><${M} v=${-pv.safety} /></div>
            <div className="kv tot"><span>الحد الأقصى الآمن للتوزيع</span><${M} v=${pv.maxDist} /></div>
          </div>
        </div>
        <h3 className="sec-t">حصة كل شريك من الحد الأقصى الآمن — بالنسب المحفوظة حالياً</h3>
        <${Table} rowKey="partnerId" rows=${shareRows} foot=${html`<td colSpan="2">الإجمالي</td><td className="n"><${M} v=${G.sum(shareRows, (x) => x.amount)} /></td>`} cols=${[
          { key: 'p', label: 'الشريك', render: (r) => pName(s, r.partnerId) },
          { key: 'pct', label: 'النسبة الحالية', render: (r) => html`<span className="small">${r.role === 'operating' ? r.pct + '% من الإجمالي' : r.pct + '% من حصة الرأسماليين'} — فعلياً <span className="num">${r.effective}%</span></span>` },
          { key: 'amount', label: 'الحصة', n: true, render: (r) => html`<span className="strong"><${M} v=${r.amount} /></span>` }]} />
        ${s.settings.payoutPolicy && s.settings.payoutPolicy.mode ? html`<${Callout} kind="info">سياسة أولوية السداد الموثقة: <b>${s.settings.payoutPolicy.label}</b>${s.settings.payoutPolicy.pct != null ? ' (' + s.settings.payoutPolicy.pct + '% لسداد القروض والمستحقات)' : ''}. التزم بها عند اعتماد التوزيع.<//>` : null}
        <div className="note">النسب تُعرض هنا للاطلاع فقط وتُدار من الإعدادات. أي تعديل عليها يؤثر على التوزيعات الجديدة فقط؛ التوزيعات المعتمدة سابقاً محفوظة بنسبها التاريخية ولا تتغير. ${can('settings') ? html`<button className="link" onClick=${() => go('settings')}>فتح الإعدادات</button>` : null}</div>
      </div>
    </section>
    <section className="panel">
      <div className="panel-h"><h2>مسار الأرباح</h2><span className="sub">أربع مراحل منفصلة لا تُجمع معاً</span></div>
      <div className="kpis" style=${{ border: 0, borderRadius: 0 }}>
        <${Kpi} label="أرباح محسوبة (الفترة المفتوحة)" value=${pv.opProfit} sub="ربح تشغيلي — ليس نقداً ولا معتمداً" />
        <${Kpi} label="أرباح معتمدة للتوزيع (كل التوزيعات)" value=${divApproved} tone="teal" sub=${s.distributions.length + ' توزيع معتمد'} />
        <${Kpi} label="أرباح مدفوعة فعلياً" value=${divPaid} tone="ok" />
        <${Kpi} label="أرباح متبقية للشركاء" value=${G.r2(divApproved - divPaid)} tone=${divApproved - divPaid > 0 ? 'warn' : ''} sub="معتمدة − مدفوعة" />
      </div>
    </section>
    <div className="panel">
      <div className="panel-h" style=${{ paddingBlock: 0 }}><${Tabs} value=${tab} onChange=${setTab} tabs=${[['sim', can('approveDist') ? 'محاكاة وتصفية جديدة' : 'محاكاة التوزيع', null], ['done', 'التوزيعات المعتمدة', s.distributions.length], ['res', 'المخصصات والاحتياطيات', null]]} /></div>
      <div className="panel-b">${tab === 'sim' ? html`<${DistSim} />` : tab === 'done' ? html`<${DistList} />` : html`<${Reserves} />`}</div>
    </div>
    ${cur ? html`<${Modal} title=${'مصدر الرقم: ' + cur.t} size="wide" onClose=${() => setSrc(null)} footer=${html`${cur.more ? html`<button className="btn" onClick=${() => { const m = cur.more; setSrc(null); openModal('source', { k: m[0], from: m[1], to: m[2] }); }}>العمليات التي كوّنته</button>` : null}<button className="btn" onClick=${() => setSrc(null)}>إغلاق</button>`}>
      <div className="calc-box">
        <div className="kv tot"><span>${cur.t}</span><${M} v=${cur.v} /></div>
        <div className="kv"><span>المعنى</span><span className="small" style=${{ maxWidth: '70%', textAlign: 'start' }}>${cur.def}</span></div>
        <div className="kv"><span>طريقة الحساب</span><span className="small" style=${{ maxWidth: '70%', textAlign: 'start' }}>${cur.f}</span></div>
      </div>
      <div className="panel src-rows">${cur.rows.length ? cur.rows.map((r, i) => html`<div key=${i} className="kv small" style=${{ padding: '8px 12px', borderBottom: '1px solid var(--line)' }}><span>${r[0]}</span><${M} v=${r[1]} /></div>`) : html`<div className="panel-b small muted">لا توجد عمليات.</div>`}</div>
    <//>` : null}
  <//>`;
}

function DistSim() {
  const { state: s, act, can, go, openDoc } = useApp();
  const last = s.distributions.slice().sort((a, b) => (a.to < b.to ? -1 : 1)).pop();
  const t = today();
  const lastMonthEnd = G.iso(new Date(new Date(t + 'T00:00:00').getFullYear(), new Date(t + 'T00:00:00').getMonth(), 0));
  const [from, setFrom] = useState(last ? G.addDays(last.to, 1) : s.settings.fiscalYearStart);
  const [to, setTo] = useState(lastMonthEnd >= (last ? G.addDays(last.to, 1) : '') ? lastMonthEnd : t);
  const [amount, setAmount] = useState('');
  const [label, setLabel] = useState('');
  const [sel, setSel] = useState('op');
  const [ok, setOk] = useState(false);
  const pv = useMemo(() => G.distributionPreview(s, { from, to, amount: amount === '' ? null : amount }), [s, from, to, amount]);
  const stage = pv.stages.find((x) => x.key === sel);
  const approve = () => { const r = act('approveDistribution', { from, to, amount: amount === '' ? null : amount, label, confirm: ok }); if (r.ok) { setOk(false); openDoc(Docs.distribution(r.state, r.state.distributions.find((d) => d.id === r.id))); } };
  return html`<div className="stack" style=${{ gap: 14 }}>
    <div className="form" style=${{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
      <${Field} label="بداية الفترة" id="ds-f"><input id="ds-f" type="date" value=${from} onInput=${(e) => setFrom(e.target.value)} /><//>
      <${Field} label="نهاية الفترة" id="ds-t"><input id="ds-t" type="date" value=${to} onInput=${(e) => setTo(e.target.value)} /><//>
      <${Field} label="مبلغ التوزيع المقترح" id="ds-a" hint="فارغ = الحد الأعلى المؤهل"><${MoneyIn} id="ds-a" value=${amount} onChange=${setAmount} /><//>
      <${Field} label="اسم التصفية" id="ds-l"><input id="ds-l" value=${label} onInput=${(e) => setLabel(e.target.value)} placeholder=${'تصفية ' + from + ' — ' + to} /><//>
    </div>
    ${last ? html`<div className="small muted">آخر توزيع معتمد: ${last.no} للفترة ${last.from} إلى ${last.to}. الفترة الجديدة يجب أن تبدأ بعده.</div>` : null}
    ${pv.errors.map((e, i) => html`<${Callout} key=${'e' + i} kind="err">${e}${e.indexOf('غير محددة') > -1 && can('settings') ? html` <button className="link" onClick=${() => go('settings')}>فتح الإعدادات</button>` : null}<//>`)}
    ${pv.warnings.map((w, i) => html`<${Callout} key=${'w' + i} kind="warn">${w}<//>`)}
    <div className="grid g-main">
      <div className="panel"><div className="panel-h"><h3>الشلال المالي</h3><span className="sub">انقر أي مرحلة لعرض تفاصيل الحساب</span></div><div className="panel-b"><${Waterfall} stages=${pv.stages} selected=${sel} onSelect=${setSel} /></div></div>
      <div className="panel"><div className="panel-h"><h3>${stage ? stage.label : ''}</h3></div><div className="panel-b stack">
        <div className="big"><span className="num">${stage ? money(stage.value) : ''}</span>${SAR}</div>
        <div className="small" style=${{ lineHeight: 1.8 }}>${stage ? stage.detail : ''}</div>
        ${sel === 'liq' ? html`<div className="hr"></div><div className="small strong">الالتزامات المخصومة (${pv.obligations.length})</div>${pv.obligations.map((o) => html`<div key=${o.id} className="kv small"><span>${o.label}${o.party ? ' — ' + o.party : ''}</span><${M} v=${o.amount} /></div>`)}` : null}
        ${sel === 'res' ? pv.reserves.map((r) => html`<div key=${r.key} className="kv small"><span>${r.label} (${r.pctSet ? r.pct + '%' : 'غير محددة'})</span><${M} v=${r.amount} /></div>`) : null}
      </div></div>
    </div>
    <div className="panel"><div className="panel-h"><h3>حصص الشركاء</h3><span className="sub">حصة التشغيلي ${pv.opPct}% من المبلغ الموزّع؛ الرأسماليون ${100 - pv.opPct}% تُقسم بينهم بنسبهم من حصتهم الجماعية</span></div>
      <${Table} rowKey="partnerId" rows=${pv.shares} foot=${html`<td colSpan="3">الإجمالي</td><td className="n"><${M} v=${G.sum(pv.shares, (x) => x.amount)} /></td>`} cols=${[
        { key: 'p', label: 'الشريك', render: (r) => pName(s, r.partnerId) },
        { key: 'pct', label: 'النسبة المعتمدة', render: (r) => r.role === 'operating' ? r.pct + '% من الأرباح القابلة للتوزيع' : r.pct + '% من حصة الشركاء الرأسماليين' },
        { key: 'effective', label: 'النسبة الفعلية', n: true, render: (r) => html`<span className="num">${r.effective}%</span>` },
        { key: 'amount', label: 'الحصة', n: true, render: (r) => html`<span className="strong"><${M} v=${r.amount} /></span>` }]} />
    </div>
    ${can('approveDist') ? html`<div className="panel"><div className="panel-b stack">
      <label className="check"><input type="checkbox" checked=${ok} onChange=${(e) => setOk(e.target.checked)} /><span>راجعتُ الإيرادات والمصروفات والالتزامات والمخصصات للفترة، وأعتمد توزيع <b className="num">${money(pv.amount)}</b> ر.س. أفهم أن الاعتماد يُنشئ أرباحاً مستحقة للشركاء ولا يعني صرفها.</span></label>
      <div className="row"><button className="btn primary" disabled=${!pv.ok || !ok} onClick=${approve}>اعتماد التوزيع وتسجيله</button><span className="small muted">${pv.ok ? 'الأرباح المحتجزة بعد التوزيع: ' + money(pv.retained) + ' ر.س' : 'عالج الأخطاء أعلاه قبل الاعتماد.'}</span></div>
    </div></div>` : html`<div className="note">اعتماد التوزيع من صلاحية المدير العام. هذه محاكاة للاطلاع فقط.</div>`}
  </div>`;
}
function DistList() {
  const { state: s, openModal, can, openDoc } = useApp();
  const obl = G.partnerObligations(s);
  if (!s.distributions.length) return html`<${Empty} title="لا توجد توزيعات معتمدة" >استخدم تبويب المحاكاة لإعداد أول تصفية.<//>`;
  return html`<div className="stack" style=${{ gap: 14 }}>${s.distributions.slice().reverse().map((d) => {
    const rows = d.snapshot.shares.map((sh) => Object.assign({ id: sh.partnerId }, sh, obl.find((o) => o.distId === d.id && o.partnerId === sh.partnerId) || { paid: 0, remaining: sh.amount }));
    const paid = G.sum(rows, (r) => r.paid);
    return html`<div key=${d.id} className="panel">
      <div className="panel-h"><h3>${d.no} — ${d.label}</h3><span className="sub">اعتُمد ${fdate(d.approvedDate)} · الفترة ${d.from} إلى ${d.to}</span><span className="sp"></span><${Badge} c=${paid >= d.amount ? 'ok' : paid > 0 ? 'warn' : 'err'}>${paid >= d.amount ? 'مصروف بالكامل' : paid > 0 ? 'مصروف جزئياً' : 'غير مصروف'}<//><button className="btn ghost sm" onClick=${() => openDoc(Docs.distribution(s, d))}><${Icon} n="doc" s=${15} />سند تصفية</button></div>
      <div className="kpis" style=${{ border: 0, borderRadius: 0, borderBottom: '1px solid var(--line)' }}>
        <${Kpi} label="الربح التشغيلي للفترة" value=${d.snapshot.opProfit} />
        <${Kpi} label="المخصصات المكوّنة" value=${d.snapshot.reservesSum} sub=${d.snapshot.reserves.map((r) => r.pct + '%').join(' / ')} />
        <${Kpi} label="المعتمد للتوزيع" value=${d.amount} tone="teal" />
        <${Kpi} label="المصروف فعلياً" value=${paid} tone="ok" />
        <${Kpi} label="المتبقي غير المصروف" value=${G.r2(d.amount - paid)} tone=${d.amount - paid > 0 ? 'warn' : ''} />
      </div>
      <${Table} rows=${rows} cols=${[
        { key: 'p', label: 'الشريك', render: (r) => pName(s, r.partnerId) },
        { key: 'pct', label: 'النسبة التاريخية', render: (r) => r.role === 'operating' ? r.pct + '% من الإجمالي' : r.pct + '% من حصة الرأسماليين' },
        { key: 'amount', label: 'الحصة المعتمدة', n: true, render: (r) => html`<${M} v=${r.amount} />` },
        { key: 'paid', label: 'المصروف', n: true, render: (r) => html`<${M} v=${r.paid} />` },
        { key: 'remaining', label: 'المتبقي', n: true, render: (r) => html`<${M} v=${r.remaining} cls=${r.remaining > 0 ? 'neg' : ''} />` },
        { key: 'a', label: '', nosort: true, render: (r) => can('edit') && r.remaining > 0 ? html`<button className="btn sm" onClick=${() => openModal('settle', { preset: { partnerId: r.partnerId, kind: 'dividend_pay', sourceId: d.id } })}>صرف الأرباح</button>` : r.remaining <= 0 ? html`<${Badge} c="ok" plain>مصروف<//>` : null }]} />
    </div>`;
  })}</div>`;
}
function Reserves() {
  const { state: s, openModal, can, act } = useApp();
  const rb = G.reserveBalances(s);
  const [edit, setEdit] = useState(null);
  const moves = s.reserveMoves.slice().reverse();
  return html`<div className="stack" style=${{ gap: 14 }}>
    <${Callout} kind="info">المخصصات تخصيصات داخلية من الأرباح وليست بالضرورة حسابات بنكية مستقلة. ${s.settings.reservesBackedByCash ? 'وفق الإعداد الحالي تُعامل كمبالغ محجوزة من النقد عند حساب النقد المتاح والسيولة القابلة للتوزيع.' : 'وفق الإعداد الحالي لا تُخصم من النقد المتاح.'} حركة المخصص لا تصرف نقداً.<//>
    <div className="row end">${can('edit') ? html`<button className="btn sm" onClick=${() => openModal('reserveMove', {})}>تسجيل حركة على مخصص</button>` : null}</div>
    <div className="panel"><${Table} rowKey="key" rows=${rb} cols=${[
      { key: 'label', label: 'المخصص', render: (r) => html`<div className="strong">${r.label}</div><div className="sub">${r.justification}</div>` },
      { key: 'rule', label: 'قاعدة التكوين الحالية', render: (r) => { const ru = s.settings.reserveRules[r.key]; return ru ? (ru.pct == null ? html`<${Badge} c="warn">غير محددة<//>` : html`<span className="small">${ru.pct}% من ${ru.base === 'op' ? 'الربح التشغيلي' : 'الربح بعد الخسائر'}</span>`) : html`<span className="sub">يدوي فقط</span>`; } },
      { key: 'opening', label: 'افتتاحي', n: true, render: (r) => html`<${M} v=${r.opening} />` },
      { key: 'adds', label: 'الإضافات', n: true, render: (r) => html`<${M} v=${r.adds} />` },
      { key: 'uses', label: 'الاستخدامات', n: true, render: (r) => html`<${M} v=${r.uses} />` },
      { key: 'balance', label: 'الرصيد الحالي', n: true, render: (r) => html`<span className="strong"><${M} v=${r.balance} /></span>` },
      { key: 'target', label: 'الهدف المالي', n: true, render: (r) => r.target ? html`<div><${M} v=${r.target} /></div><div className="bar-in" style=${{ marginTop: 4 }}><i style=${{ width: Math.min(100, r.balance / r.target * 100) + '%' }}></i></div><div className="sub">${pct(r.balance / r.target)} من الهدف</div>` : html`<span className="sub">—</span>` },
      { key: 'last', label: 'آخر تحديث', render: (r) => html`<span className="num small">${sd(r.last)}</span>` },
      { key: 'e', label: '', nosort: true, render: (r) => can('settings') ? html`<button className="btn ghost sm" onClick=${() => setEdit({ key: r.key, target: r.target, justification: r.justification })}>الهدف والمبرر</button>` : null }]} /></div>
    <div className="panel"><div className="panel-h"><h3>حركات المخصصات</h3></div><${Table} rows=${moves} empty=${html`<${Empty} title="لا حركات" />`} cols=${[
      { key: 'date', label: 'التاريخ', render: (r) => html`<span className="num">${sd(r.date)}</span>` },
      { key: 'reserve', label: 'المخصص', render: (r) => G.RESERVES[r.reserve] },
      { key: 'type', label: 'النوع', render: (r) => html`<${Badge} c=${r.type === 'add' ? 'teal' : 'warn'} plain>${r.type === 'add' ? 'تكوين / إضافة' : 'استخدام'}<//>` },
      { key: 'note', label: 'المبرر' },
      { key: 'amount', label: 'المبلغ', n: true, render: (r) => html`<${M} v=${r.type === 'add' ? r.amount : -r.amount} />` }]} /></div>
    ${edit ? html`<${Modal} title=${'هدف ' + G.RESERVES[edit.key]} onClose=${() => setEdit(null)} footer=${html`<button className="btn primary" onClick=${() => { if (act('saveReserveCfg', edit).ok) setEdit(null); }}>حفظ</button><button className="btn" onClick=${() => setEdit(null)}>إلغاء</button>`}>
      <div className="form"><${Field} label="الهدف المالي" id="rs-t"><${MoneyIn} id="rs-t" value=${edit.target} onChange=${(v) => setEdit(Object.assign({}, edit, { target: v }))} /><//><${Field} label="المبرر" id="rs-j" full><textarea id="rs-j" value=${edit.justification} onInput=${(e) => setEdit(Object.assign({}, edit, { justification: e.target.value }))}></textarea><//></div>
    <//>` : null}
  </div>`;
}

/* ======================= الالتزامات والمستحقات ======================= */
const SRC_L = { bill: 'فواتير موردين', scheduled: 'التزامات مجدولة', partner: 'مستحقات شركاء', dividend: 'أرباح معتمدة', vat: 'ضريبة القيمة المضافة' };
const LIAB_ST = { late: ['err', 'متأخر'], partial: ['warn', 'مسدد جزئياً'], open: ['blue', 'قائم'] };
const LIAB_KF = {
  all: ['كل الالتزامات القائمة', () => true],
  d7: ['تستحق خلال 7 أيام', (o) => o.days != null && o.days >= 0 && o.days <= 7],
  d30: ['تستحق خلال 30 يوماً', (o) => o.days != null && o.days >= 0 && o.days <= 30],
  late: ['متأخرة', (o) => o.days != null && o.days < 0],
  sup: ['مستحقات الموردين', (o) => (o.src === 'bill' || o.src === 'scheduled') && !o.salary],
  prt: ['مستحقات الشركاء', (o) => o.src === 'partner' || o.src === 'dividend'],
  sal: ['الرواتب المستحقة', (o) => o.salary]
};
function Liabilities() {
  const { state: s, openModal, can, confirm, act } = useApp();
  const [src, setSrc] = useState(''); const [win, setWin] = useState(''); const [kf, setKf] = useState(''); const [q, setQ] = useState('');
  const all = oblRows(s);
  const rows = all.filter((o) => (!kf || LIAB_KF[kf][1](o)) && (!src || o.src === src) && (!q || (o.label + ' ' + (o.party || '') + ' ' + (o.ref || '')).includes(q)) && (!win || (win === 'late' ? o.days != null && o.days < 0 : o.days != null && o.days <= Number(win))));
  const sched = s.scheduled.filter((o) => o.status === 'open');
  const by = (k) => all.filter(LIAB_KF[k][1]);
  const go = (k) => { setSrc(''); setWin(''); setQ(''); setKf(kf === k ? '' : k); };
  const K = (k, label, tone, sub) => { const l = by(k); return html`<${Kpi} label=${label} value=${G.sum(l, (o) => o.remaining)} tone=${l.length ? tone : ''} sub=${sub || l.length + ' بند'} active=${kf === k} onGo=${() => go(k)} />`; };
  const vat = all.find((o) => o.src === 'vat');
  const pay = (o) => openOblPay(s, o, openModal);
  return html`<${Fragment}>
    <${PageIntro} text="كل ما على المؤسسة دفعه ومتى: فواتير الموردين، الرواتب، مستحقات الشركاء، الأرباح المعتمدة، والضريبة. كل بند يُحتسب مرة واحدة.">${can('edit') ? html`
      <button className="btn primary sm" onClick=${() => openModal('payObl', {})}><${Icon} n="wallet" s=${15} />تسجيل سداد التزام</button>
      <button className="btn sm" onClick=${() => openModal('scheduled', {})}><${Icon} n="plus" s=${15} />التزام مجدول</button>` : null}<//>
    <div className="kpis">
      ${K('all', 'إجمالي الالتزامات المستحقة', '', all.length + ' بند' + (vat ? ' — منها ضريبة ' + money0(vat.remaining) : ''))}
      ${K('d7', 'المستحقة خلال 7 أيام', 'warn')}
      ${K('d30', 'المستحقة خلال 30 يوماً', '')}
      ${K('late', 'الالتزامات المتأخرة', 'err')}
      ${K('sup', 'مستحقات الموردين', '')}
      ${K('prt', 'مستحقات الشركاء', '', by('prt').length + ' بند — قروض وسلف ومصروفات وأرباح')}
      ${K('sal', 'الرواتب المستحقة', 'warn')}
    </div>
    <div className="panel">
      <div className="panel-h"><h2>سجل الالتزامات والمستحقات</h2></div>
      ${kf ? html`<div className="panel-b tight"><div className="row small"><${Badge} c="blue" plain>القائمة: ${LIAB_KF[kf][0]}<//><button className="btn ghost sm" onClick=${() => setKf('')}>عرض الكل</button></div></div>` : null}
      <${FilterBar} count=${all.length} active=${!!(src || win || q)} onClear=${() => { setSrc(''); setWin(''); setQ(''); }}>
        <label className="search-wrap"><span className="search-name">بحث</span><span className="search"><${Icon} n="search" s=${15} /><input type="search" placeholder="بحث بالجهة أو الوصف" value=${q} onInput=${(e) => setQ(e.target.value)} /></span></label>
        <${Sel} value=${src} onChange=${setSrc} placeholder="كل المصادر" options=${Object.entries(SRC_L)} />
        <${Seg} value=${win} onChange=${setWin} options=${[['', 'الكل'], ['late', 'متأخرة'], ['7', '7 أيام'], ['30', '30 يوماً'], ['90', '90 يوماً']]} />
      <//>
      <div className="dense"><${Table} rows=${rows} initialSort=${{ key: 'days', dir: 1 }} empty=${src || win || kf || q ? html`<${FilteredEmpty} onClear=${() => { setSrc(''); setWin(''); setKf(''); setQ(''); }} />` : html`<${Empty} title="لا توجد التزامات قائمة" />`} foot=${html`<td colSpan="3">الإجمالي</td><td className="n"><${M} v=${G.sum(rows, (o) => o.principal)} /></td><td className="n"><${M} v=${G.sum(rows, (o) => o.paid)} /></td><td className="n"><${M} v=${G.sum(rows, (o) => o.remaining)} /></td><td colSpan="3"></td>`} cols=${[
        { key: 'party', label: 'الجهة المستحقة لها', sort: (r) => r.party || '', render: (r) => html`<span className="small">${r.party || '—'}</span>` },
        { key: 'type', label: 'نوع الالتزام', sort: (r) => r.type, render: (r) => html`<${Badge} c=${r.salary ? 'warn' : { bill: 'err', scheduled: 'blue', partner: 'warn', dividend: 'teal', vat: 'gray' }[r.src]} plain>${r.type}<//>` },
        { key: 'label', label: 'الوصف', sort: (r) => r.label, render: (r) => html`<div>${r.label}</div><div className="sub num">${r.ref || ''}</div>` },
        { key: 'principal', label: 'أصل المبلغ', n: true, render: (r) => html`<${M} v=${r.principal} />` },
        { key: 'paid', label: 'المسدد', n: true, render: (r) => html`<${M} v=${r.paid} />` },
        { key: 'remaining', label: 'المتبقي', n: true, render: (r) => html`<span className="strong"><${M} v=${r.remaining} /></span>` },
        { key: 'days', label: 'تاريخ الاستحقاق', sort: (r) => r.days == null ? 1e6 : r.days, render: (r) => r.due ? html`<div className="num">${sd(r.due)}</div><div className="sub" style=${{ color: r.days < 0 ? 'var(--err)' : '' }}>${daysLabel(r.days)}</div>` : html`<span className="sub">عند الإقرار / غير محدد</span>` },
        { key: 'status', label: 'الحالة', sort: (r) => r.status, render: (r) => html`<${Badge} c=${LIAB_ST[r.status][0]}>${LIAB_ST[r.status][1]}<//>` },
        { key: 'a', label: '', nosort: true, render: (r) => !can('edit') || (r.src === 'vat' && !can('settings')) ? null : html`<button className="btn sm" onClick=${() => pay(r)}>${r.src === 'scheduled' ? 'تحويل لفاتورة' : 'سداد'}</button>` }]} /></div>
      <div className="panel-b"><div className="note">السداد يتم عبر نموذج كل التزام الأصلي ولا يتجاوز المتبقي. الالتزام المجدول يُحوَّل إلى فاتورة أولاً حتى لا يُحتسب مرتين.</div></div>
    </div>
    <${Panel} title="الالتزامات المجدولة المفتوحة" sub="مبالغ متوقعة لم تصدر فواتيرها بعد" tight>
      <${Table} rows=${sched} empty=${html`<${Empty} title="لا التزامات مجدولة" />`} cols=${[
        { key: 'no', label: 'الرقم', render: (r) => html`<span className="num">${r.no}</span>` },
        { key: 'name', label: 'الالتزام' },
        { key: 'party', label: 'الجهة' },
        { key: 'amount', label: 'المبلغ', n: true, render: (r) => html`<${M} v=${r.amount} />` },
        { key: 'dueDate', label: 'الاستحقاق', render: (r) => html`<span className="num">${sd(r.dueDate)}</span>` },
        { key: 'a', label: '', nosort: true, render: (r) => can('edit') ? html`<button className="btn ghost sm" onClick=${() => openModal('scheduled', { o: r })}>تعديل</button><button className="btn ghost sm danger" onClick=${() => confirm({ title: 'إلغاء ' + r.no, body: 'سيُستبعد الالتزام من السيولة المتوقعة والتنبيهات.', label: 'إلغاء الالتزام', danger: true, run: () => act('cancelScheduled', { id: r.id }) })}>إلغاء</button>` : null }]} />
    <//>
  <//>`;
}

/* ======================= المركبات ======================= */
function Vehicles() {
  const { state: s, openModal, can, go } = useApp();
  const v = s.vehicle, vs = G.vehicleState(s);
  const t = today();
  const [tab, setTab] = useState('maint');
  const last = vs.fuel.length ? vs.fuel[vs.fuel.length - 1] : null;
  const [c, setC] = useState({ a: last ? (vs.fuel[vs.fuel.length - 2] || {}).odometer || '' : '', b: last ? last.odometer : '', l: last ? last.liters : '', t: last ? last.total : '' });
  const res = G.fuelCalc(c.a, c.b, c.l, c.t);
  const days = (d) => (d ? G.daysBetween(t, d) : null);
  const dd = (d) => { if (!d) return html`<div className="num strong">—</div><div className="small muted">غير مُدخل</div>`; const n = days(d); return html`<div className="num strong">${fdate(d)}</div><div className="small" style=${{ color: n < 0 ? 'var(--err)' : n <= 30 ? 'var(--warn)' : 'var(--ok)' }}>${daysLabel(n)}</div>`; };
  const fuelTot = G.sum(s.expenses.filter((e) => e.category === 'الوقود' && e.status === 'approved'), (e) => e.amount + e.vat);
  // حالة المركبة من وثائقها وموعد الزيت
  const issues = [], soon = [];
  [['التأمين', v.insuranceExpiry], ['الفحص الدوري', v.inspectionExpiry], ['الاستمارة', v.registrationExpiry]].forEach(([l, d]) => { const n = days(d); if (n == null) return; if (n < 0) issues.push(l + ' منتهٍ'); else if (n <= 30) soon.push(l + ' خلال ' + n + ' يوماً'); });
  if (vs.kmToOil < 0) issues.push('تغيير الزيت متجاوز'); else if (vs.kmToOil <= (s.settings.alerts.oilWarnKm || 1000)) soon.push('الزيت بعد ' + nf0.format(vs.kmToOil) + ' كم');
  const stat = issues.length ? ['err', 'تحتاج إجراءً', issues.join('، ')] : soon.length ? ['warn', 'تنبيه قريب', soon.join('، ')] : ['ok', 'جاهزة للعمل', 'الوثائق سارية والصيانة في موعدها'];
  const K = ({ label, tone, on, k, children }) => html`<div className=${'kpi' + (tone ? ' t-' + tone : '') + (tab === k ? ' kpi-on' : '')}><div className="kpi-l">${label}</div><button className="kpi-v kpi-link" style=${{ fontSize: 'inherit', fontWeight: 'inherit' }} onClick=${on} aria-label=${'عرض السجل: ' + label}>${children}</button></div>`;
  return html`<${Fragment}>
    <${PageIntro} text=${'حالة المركبة ' + v.model + ' ' + v.year + ' (لوحة ' + v.plate + ') ومواعيد الصيانة والوثائق واستهلاك الوقود. مسندة إلى ' + techName(s, v.assignedTo) + '.'}>${can('edit') ? html`
      <button className="btn primary sm" onClick=${() => openModal('maintenance', {})}><${Icon} n="wrench" s=${15} />تسجيل صيانة</button>
      <button className="btn sm" onClick=${() => go('expenses', 'new:fuel')}><${Icon} n="fuel" s=${15} />تسجيل وقود</button>
      ${can('settings') ? html`<button className="btn sm" onClick=${() => openModal('vehicle', {})}><${Icon} n="edit" s=${15} />بيانات المركبة</button>` : null}` : null}<//>
    <div className="kpis">
      <${K} label="حالة المركبة" tone=${stat[0]} k="data" on=${() => setTab('data')}><div className="veh-status">${stat[1]}</div><div className="kpi-s">${stat[2]}</div><//>
      <${K} label="قراءة العداد الحالية" k="maint" on=${() => setTab('maint')}><span className="num">${nf0.format(vs.odometer)}</span><small>كم</small><div className="kpi-s">آخر صيانة ${fdate(v.lastServiceDate)}</div><//>
      <${K} label="تغيير الزيت القادم" tone=${vs.kmToOil < 0 ? 'err' : vs.kmToOil <= 1000 ? 'warn' : ''} k="maint" on=${() => setTab('maint')}><span className="num">${nf0.format(vs.nextOil)}</span><small>كم</small><div className="kpi-s">${vs.kmToOil < 0 ? 'متجاوز بـ ' + nf0.format(-vs.kmToOil) + ' كم' : 'متبقٍ ' + nf0.format(vs.kmToOil) + ' كم'}</div><//>
      <${K} label=${'التأمين (' + (v.insuranceStatus || '—') + ')'} k="data" on=${() => setTab('data')}>${dd(v.insuranceExpiry)}<//>
      <${K} label="الفحص الدوري" k="data" on=${() => setTab('data')}>${dd(v.inspectionExpiry)}<//>
      <${K} label="متوسط استهلاك الوقود" k="fuel" on=${() => setTab('fuel')}><span className="num">${vs.avgKmPerL ? vs.avgKmPerL.toFixed(2) : 'غير متاح'}</span>${vs.avgKmPerL ? html`<small>كم/لتر</small>` : null}<div className="kpi-s">${vs.avgCostPerKm ? vs.avgCostPerKm.toFixed(3) + ' ر.س لكل كم' : 'يلزم تعبئتان على الأقل بقراءات عداد'}</div><//>
    </div>
    <div className="panel">
      <div className="panel-h" style=${{ paddingBlock: 0 }}><${Tabs} value=${tab} onChange=${setTab} tabs=${[['maint', 'سجل الصيانة', s.maintenance.length], ['fuel', 'الوقود والاستهلاك', vs.fuel.length], ['data', 'بيانات المركبة والوثائق', null]]} /></div>
      ${tab === 'maint' ? html`<${Table} rows=${s.maintenance.slice().reverse()} empty=${html`<${Empty} title="لا صيانة مسجلة" />`} cols=${[
            { key: 'date', label: 'التاريخ', render: (r) => html`<span className="num">${sd(r.date)}</span>` },
            { key: 'odometer', label: 'العداد', n: true, render: (r) => html`<span className="num">${nf0.format(r.odometer)}</span>` },
            { key: 'desc', label: 'الوصف', render: (r) => html`${r.desc}${r.oil ? html` <${Badge} c="teal" plain>زيت<//>` : null}` }]} />` : null}
      ${tab === 'fuel' ? html`<div className="panel-b stack" style=${{ gap: 16 }}>
        <div><div className="row" style=${{ marginBottom: 8 }}><h3 style=${{ margin: 0, fontSize: 14 }}>سجل الوقود</h3><span className="small muted">إجمالي الوقود المعتمد ${money(fuelTot)} ر.س شاملاً الضريبة</span></div>
        <div className="panel"><${Table} rows=${vs.fuel.slice().reverse()} maxH=${420} empty=${html`<${Empty} title="لا تعبئات مسجلة" />`} cols=${[
          { key: 'date', label: 'التاريخ', render: (r) => html`<span className="num">${sd(r.date)}</span>` },
          { key: 'odometer', label: 'العداد', n: true, render: (r) => html`<span className="num">${nf0.format(r.odometer)}</span>` },
          { key: 'liters', label: 'لتر', n: true, render: (r) => html`<span className="num">${r.liters}</span>` },
          { key: 'total', label: 'القيمة', n: true, render: (r) => html`<${M} v=${r.total} />` },
          { key: 'distance', label: 'المسافة', n: true, render: (r) => r.distance == null ? '—' : html`<span className="num">${nf0.format(r.distance)}</span>` },
          { key: 'kmPerL', label: 'كم/لتر', n: true, render: (r) => r.kmPerL ? html`<span className="num">${r.kmPerL.toFixed(2)}</span>` : html`<span className="sub">غير متاح</span>` },
          { key: 'costPerKm', label: 'ر.س/كم', n: true, render: (r) => r.costPerKm ? html`<span className="num">${r.costPerKm.toFixed(3)}</span>` : '—' },
          { key: 'status', label: 'الحالة', render: (r) => html`<${Badge} c=${r.status === 'approved' ? 'ok' : 'warn'} plain>${r.status === 'approved' ? 'معتمد' : 'قيد المراجعة'}<//>` }]} /></div></div>
        <div><h3 style=${{ margin: '0 0 8px', fontSize: 14 }}>حاسبة استهلاك الوقود</h3>
          <div className="form">
            <${Field} label="قراءة العداد السابقة" id="fc-a"><input id="fc-a" type="number" value=${c.a} onInput=${(e) => setC(Object.assign({}, c, { a: e.target.value }))} /><//>
            <${Field} label="قراءة العداد الحالية" id="fc-b" err=${c.a !== '' && c.b !== '' && Number(c.b) < Number(c.a) ? 'القراءة الحالية أقل من السابقة' : null}><input id="fc-b" type="number" value=${c.b} onInput=${(e) => setC(Object.assign({}, c, { b: e.target.value }))} /><//>
            <${Field} label="كمية الوقود (لتر)" id="fc-l" err=${c.l !== '' && Number(c.l) <= 0 ? 'الكمية يجب أن تكون أكبر من صفر' : null}><input id="fc-l" type="number" step="0.1" value=${c.l} onInput=${(e) => setC(Object.assign({}, c, { l: e.target.value }))} /><//>
            <${Field} label="إجمالي قيمة التعبئة" id="fc-t"><${MoneyIn} id="fc-t" value=${c.t} onChange=${(x) => setC(Object.assign({}, c, { t: x }))} /><//>
          </div>
          <div className="calc-box fuel-res" style=${{ marginTop: 12 }}>${res.ok ? html`
            <div className="kv"><span>المسافة المقطوعة</span><span className="num strong">${nf0.format(res.distance)} كم</span></div>
            <div className="kv"><span>متوسط الاستهلاك</span><span className="num strong">${res.kmPerL.toFixed(2)} كم/لتر</span></div>
            <div className="kv"><span>لكل 100 كم</span><span className="num">${res.lPer100.toFixed(2)} لتر</span></div>
            <div className="kv"><span>تكلفة الوقود لكل كم</span><span className="num strong">${res.costPerKm.toFixed(3)} ر.س</span></div>` : html`<div className="kv"><span>متوسط الاستهلاك</span><span className="strong" style=${{ color: 'var(--warn)' }}>غير متاح</span></div><span className="small" style=${{ color: 'var(--warn)' }}>${res.msg}</span>`}</div>
        </div>
      </div>` : null}
      ${tab === 'data' ? html`<div className="panel-b"><div className="grid g3 small">
        <div className="calc-box"><div className="kv"><span>الطراز</span><span>${v.model} ${v.year}</span></div><div className="kv"><span>اللوحة</span><span>${v.plate}</span></div><div className="kv"><span>مسندة إلى</span><span>${techName(s, v.assignedTo)}</span></div></div>
        <div className="calc-box"><div className="kv"><span>التأمين (${v.insuranceStatus || '—'})</span><span>${dd(v.insuranceExpiry)}</span></div><div className="kv"><span>الفحص الدوري</span><span>${dd(v.inspectionExpiry)}</span></div><div className="kv"><span>تجديد الاستمارة</span><span>${dd(v.registrationExpiry)}</span></div></div>
        <div className="calc-box"><div className="kv"><span>آخر صيانة</span><span className="num">${fdate(v.lastServiceDate)} — ${v.lastServiceOdo ? nf0.format(v.lastServiceOdo) + ' كم' : '—'}</span></div><div className="kv"><span>آخر تغيير زيت عند</span><span className="num">${nf0.format(v.lastOilOdo || 0)} كم</span></div><div className="kv"><span>دورة تغيير الزيت</span><span className="num">${nf0.format(v.oilInterval || 5000)} كم</span></div></div>
      </div></div>` : null}
    </div>
  <//>`;
}

/* ======================= الفنيون ======================= */
function Technicians() {
  const { state: s, openModal, can } = useApp();
  const t = today();
  const [view, setView] = useState('');
  const openT = (tc) => s.tasks.filter((k) => k.assignee === tc.id && k.status !== 'done');
  const docsSoon = (tc) => (tc.docs || []).filter((d) => d.expiry && G.daysBetween(t, d.expiry) <= 60);
  const active = s.technicians.filter((x) => x.status === 'active');
  const allDocs = [].concat(...s.technicians.map(docsSoon));
  const openAll = s.tasks.filter((k) => k.assignee && k.status !== 'done');
  const list = s.technicians.filter((tc) => !view || (view === 'active' ? tc.status === 'active' : view === 'docs' ? docsSoon(tc).length : openT(tc).length));
  return html`<${Fragment}>
    <${PageIntro} text="الفنيون الميدانيون: من على رأس العمل، والوثائق والرخص التي تقترب من الانتهاء، والمهام والمصروفات الميدانية لكل فني.">${can('settings') ? html`<button className="btn primary sm" onClick=${() => openModal('tech', {})}><${Icon} n="plus" s=${15} />إضافة فني</button>` : null}<//>
    <div className="kpis">
      <${Kpi} label="عدد الفنيين" raw=${s.technicians.length} unit=${false} active=${view === ''} onGo=${() => setView('')} />
      <${Kpi} label="المتاحون (على رأس العمل)" raw=${active.length} unit=${false} tone="ok" active=${view === 'active'} onGo=${() => setView('active')} />
      <${Kpi} label="وثائق أو رخص تنتهي خلال 60 يوماً" raw=${allDocs.length} unit=${false} tone=${allDocs.some((d) => G.daysBetween(t, d.expiry) < 0) ? 'err' : allDocs.length ? 'warn' : ''} active=${view === 'docs'} onGo=${() => setView('docs')} />
      <${Kpi} label="مهام مفتوحة مسندة للفنيين" raw=${openAll.length} unit=${false} active=${view === 'tasks'} onGo=${() => setView('tasks')} />
    </div>
    ${view ? html`<div className="row" style=${{ marginBottom: 10 }}><span className="small muted">${list.length} من ${s.technicians.length} فني حسب التصفية</span><button className="btn ghost sm" onClick=${() => setView('')}>عرض الكل</button></div>` : null}
    ${list.length ? html`<div className="grid g2">${list.map((tc) => {
      const tasks = s.tasks.filter((k) => k.assignee === tc.id);
      const open = openT(tc);
      const exp = s.expenses.filter((e) => e.submittedBy === tc.id);
      const pend = exp.filter((e) => e.status === 'pending');
      const docs = (tc.docs || []).slice().sort((a, b) => (a.expiry || '9') < (b.expiry || '9') ? -1 : 1);
      return html`<section key=${tc.id} className="panel">
        <div className="panel-h"><div className="avatar">${tc.name.slice(0, 1)}</div><div><h3>${tc.name}</h3><div className="sub">${tc.title}</div></div><span className="sp"></span><${Badge} c=${tc.status === 'active' ? 'ok' : 'gray'}>${tc.status === 'active' ? 'على رأس العمل' : tc.status === 'leave' ? 'إجازة' : 'منتهي الخدمة'}<//>${can('settings') ? html`<button className="btn ghost sm" onClick=${() => openModal('tech', { t: tc })}>تعديل</button>` : null}</div>
        <div className="panel-b stack">
          <div className="small strong">الوثائق والرخص (تاريخ الانتهاء)</div>
          ${docs.length ? docs.map((d, i) => { const n = G.daysBetween(t, d.expiry); return html`<div key=${i} className="kv small"><span>${d.name}</span><span><span className="num">${sd(d.expiry)}</span> <${Badge} c=${n < 0 ? 'err' : n <= 30 ? 'warn' : n <= 60 ? 'blue' : 'ok'} plain>${daysLabel(n)}<//></span></div>`; }) : html`<div className="small muted">لا وثائق مسجلة</div>`}
          <div className="hr"></div>
          <div className="small strong">المهام الحالية (${open.length} مفتوحة من ${tasks.length})</div>
          ${open.length ? open.map((k) => html`<div key=${k.id} className="kv small"><span>${k.title}</span><${Badge} c=${TASK_ST[k.status][0]} plain>${TASK_ST[k.status][1]}<//></div>`) : html`<div className="small muted">لا مهام مفتوحة</div>`}
          <div className="hr"></div>
          <div className="kv small"><span>مصروفات ميدانية مرسلة</span><span><span className="num">${exp.length}</span> — معلّق <span className="num">${pend.length}</span></span></div>
          <div className="kv small"><span>قيمة المصروفات الميدانية المعتمدة</span><${M} v=${G.sum(exp.filter((e) => e.status === 'approved'), (e) => e.amount + e.vat)} /></div>
          <details className="adv"><summary>تفاصيل الموظف</summary>
            <div className="kv small"><span>الرقم الوظيفي</span><span className="num">${tc.empNo || 'غير مسجل'}</span></div>
            <div className="small muted">يُستخدم للرواتب والمستندات والمراجعة. البيانات الشخصية الأخرى متاحة للمدير العام من «تعديل».</div>
          </details>
        </div>
      </section>`;
    })}</div>` : html`<div className="panel"><${Empty} icon="check" title="لا يوجد فنيون مطابقون لهذه التصفية" /></div>`}
    <div className="note">لا تُعرض أرقام هويات أو إقامات أو أرقام هواتف في هذه الصفحة. بيانات الفنيين التجريبية افتراضية.</div>
  <//>`;
}

/* ======================= التقارير ======================= */
function buildReport(s, key, from, to, pid) {
  const inR = (d) => G.inRange(d, from, to);
  const N = (x) => G.r2(x);
  switch (key) {
    case 'revenue': { const xs = s.extracts.filter((x) => G.APPROVED_SET.includes(x.status) && inR(x.approvalDate)); return { head: ['المستخلص', 'المشروع', 'تاريخ الاعتماد', 'الإيراد (قبل الضريبة)', 'ضريبة المخرجات', 'الإجمالي'], num: [3, 4, 5], rows: xs.map((x) => { const c = G.extractCalc(s, x); return [x.no, prName(s, x.projectId), x.approvalDate, c.approvedTaxable, c.approvedVat, c.approvedTotal]; }), total: [3, 4, 5] }; }
    case 'extracts': return { head: ['الرقم', 'المشروع', 'الحالة', 'تاريخ الرفع', 'صافي القيمة', 'الإجمالي', 'المعتمد', 'المحصّل', 'المتبقي'], num: [4, 5, 6, 7, 8], rows: s.extracts.filter((x) => inR(x.createdDate) || inR(x.approvalDate)).map((x) => { const c = G.extractCalc(s, x); return [x.no, prName(s, x.projectId), G.EXTRACT_STATUS[c.display], x.submitDate || '—', c.taxable, c.total, c.approvedTotal, c.collected, c.isApproved ? c.remaining : 0]; }), total: [4, 5, 6, 7, 8] };
    case 'collections': return { head: ['السند', 'التاريخ', 'المستخلص', 'الحساب', 'المرجع', 'المبلغ'], num: [5], rows: s.collections.filter((c) => inR(c.date)).map((c) => [c.no, c.date, (s.extracts.find((x) => x.id === c.extractId) || {}).no, accName(s, c.accountId), c.ref, c.amount]).concat(s.collections.filter((c) => c.cancelledDate && inR(c.cancelledDate)).map((c) => [c.no + ' (عكس)', c.cancelledDate, (s.extracts.find((x) => x.id === c.extractId) || {}).no, accName(s, c.accountId), 'إلغاء: ' + (c.cancelReason || ''), -c.amount])), total: [5] };
    case 'expenses': return { head: ['الرقم', 'التاريخ', 'التصنيف', 'الوصف', 'المورد', 'قبل الضريبة', 'الضريبة', 'الإجمالي', 'المدفوع', 'الحالة'], num: [5, 6, 7, 8], rows: s.expenses.filter((e) => e.status === 'approved' && inR(e.date)).map((e) => { const c = G.expenseCalc(s, e); return [e.no, e.date, e.category + (e.capex ? ' (رأسمالي)' : ''), e.desc, e.vendor, e.amount, e.vat, c.total, c.paid, G.PAY_STATUS[c.pay]]; }), total: [5, 6, 7, 8] };
    case 'cashflow': { const mv = G.cashMovements(s).filter((m) => inR(m.date) && m.kind !== 'transfer'); const FL = { operating: 'تشغيلي', investing: 'استثماري', financing: 'تمويلي' }; const groups = {}; mv.forEach((m) => { const k = FL[m.flow] + ' — ' + KIND_L[m.kind]; groups[k] = groups[k] || [0, 0]; if (m.amount > 0) groups[k][0] += m.amount; else groups[k][1] -= m.amount; }); return { head: ['البند', 'وارد', 'صادر', 'الصافي'], num: [1, 2, 3], rows: Object.entries(groups).map(([k, [a, b]]) => [k, N(a), N(b), N(a - b)]), total: [1, 2, 3], note: 'التحويلات الداخلية مستبعدة.' }; }
    case 'liabilities': return { head: ['المصدر', 'البند', 'الجهة', 'الاستحقاق', 'المبلغ'], num: [4], rows: G.obligations(s).map((o) => [SRC_L[o.src], o.label, o.party, o.due || '—', o.amount]), total: [4] };
    case 'loans': return { head: ['الرقم', 'الشريك', 'التاريخ', 'الاستحقاق', 'الشروط', 'الأصل', 'المسدد', 'المتبقي'], num: [5, 6, 7], rows: G.partnerObligations(s).filter((o) => o.type === 'loan').map((o) => { const k = s.contributions.find((x) => x.id === o.id); return [k.no, pName(s, o.partnerId), o.date, o.due, k.interest || 'بدون فوائد', o.principal, o.paid, o.remaining]; }), total: [5, 6, 7] };
    case 'capital': return { head: ['الرقم', 'الشريك', 'التاريخ', 'النوع', 'الحالة', 'المبلغ'], num: [5], rows: s.contributions.filter((k) => ['capital', 'in_kind'].includes(k.type) && inR(k.date)).map((k) => [k.no, pName(s, k.partnerId), k.date, k.original ? 'تأسيسي' : G.CONTRIB_TYPES[k.type], k.status === 'approved' || k.cancelledDate ? 'معتمد' : k.status === 'draft' ? 'بانتظار الاعتماد' : 'ملغى', k.amount]).concat(s.contributions.filter((k) => ['capital', 'in_kind'].includes(k.type) && k.cancelledDate && inR(k.cancelledDate)).map((k) => [k.no + ' (عكس)', pName(s, k.partnerId), k.cancelledDate, 'إلغاء بقيد عكسي', 'ملغى', -k.amount])), total: [5], note: 'المسودات معروضة للاطلاع ولا تدخل في رصيد رأس المال حتى اعتمادها.' };
    case 'profits': { const obl = G.partnerObligations(s); const rows = []; s.distributions.forEach((d) => d.snapshot.shares.forEach((sh) => { const o = obl.find((x) => x.distId === d.id && x.partnerId === sh.partnerId) || { paid: 0, remaining: 0 }; rows.push([d.no, d.from + ' — ' + d.to, pName(s, sh.partnerId), sh.amount, o.paid, o.remaining]); })); return { head: ['التوزيع', 'الفترة', 'الشريك', 'المعتمد', 'المصروف', 'المتبقي'], num: [3, 4, 5], rows, total: [3, 4, 5] }; }
    case 'statement': { const st = G.partnerStatement(s, pid, from, to); return { head: ['التاريخ', 'البيان', 'الفئة', 'المرجع', 'المبلغ'], num: [4], rows: st.entries.map((e) => [e.date, e.desc, G.PARTNER_CATS[e.cat], e.ref || '', e.amount]), extra: st.cats.map((c) => [c.label, c.opening, c.inc, c.dec, c.closing]), extraHead: ['الفئة', 'افتتاحي', 'زيادة', 'نقص', 'ختامي'] }; }
    case 'reserves': return { head: ['المخصص', 'افتتاحي', 'الإضافات', 'الاستخدامات', 'الرصيد', 'الهدف'], num: [1, 2, 3, 4, 5], rows: G.reserveBalances(s, to).map((r) => [r.label, r.opening, r.adds, r.uses, r.balance, r.target]), total: [1, 2, 3, 4] };
    case 'byProject': { const row = (name, es) => [name, es.length, G.sum(es.filter((e) => !e.capex), (e) => G.expenseCalc(s, e).cost), G.sum(es.filter((e) => e.capex), (e) => G.expenseCalc(s, e).cost)]; const rows = s.projects.map((p) => row(p.code + ' — ' + p.name, s.expenses.filter((e) => e.projectId === p.id && e.status === 'approved' && inR(e.date)))); rows.push(row('مصروفات عامة غير موزعة', s.expenses.filter((e) => !e.projectId && e.status === 'approved' && inR(e.date)))); return { head: ['المشروع', 'عدد الفواتير', G.vatRegNow(s) ? 'التكلفة التشغيلية (قبل الضريبة)' : 'التكلفة التشغيلية (شاملة الضريبة)', 'مشتريات رأسمالية'], num: [2, 3], rows, total: [2, 3] }; }
    case 'byCategory': { const p = G.pnl(s, from, to); const caps = s.expenses.filter((e) => e.status === 'approved' && e.capex && inR(e.date)); const rows = Object.entries(p.byCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, 'تشغيلي', v, p.opex ? G.r2(v / p.opex * 100) + '%' : '—']); caps.forEach((e) => rows.push([e.category + ' — ' + e.desc, 'رأسمالي', G.expenseCalc(s, e).cost, '—'])); return { head: ['التصنيف', 'النوع', 'المبلغ (قبل الضريبة)', 'النسبة من التشغيلي'], num: [2], rows, total: [2] }; }
    case 'fuel': return { head: ['التاريخ', 'العداد', 'لتر', 'القيمة', 'المسافة', 'كم/لتر', 'ر.س/كم', 'الحالة'], num: [3], rows: G.fuelLog(s).filter((f) => inR(f.date)).map((f) => [f.date, f.odometer, f.liters, f.total, f.distance == null ? '—' : f.distance, f.kmPerL ? f.kmPerL.toFixed(2) : '—', f.costPerKm ? f.costPerKm.toFixed(3) : '—', f.status === 'approved' ? 'معتمد' : 'قيد المراجعة']), total: [3] };
    case 'summary': { const p = G.pnl(s, from, to); const cash = G.totalCash(s, to); const obl = G.obligations(s, to); const sums = s.partners.map((x) => G.partnerSummary(s, x.id)); const unc = G.sum(s.extracts.filter((x) => G.APPROVED_SET.includes(x.status)), (x) => G.extractCalc(s, x, to).remaining); return { head: ['البند', 'القيمة'], num: [1], rows: [['الإيرادات المعتمدة للفترة', p.revenue], ['المصروفات التشغيلية للفترة', -p.opex], ['الربح التشغيلي للفترة', p.opProfit], ['المصروفات الرأسمالية للفترة (خارج الربح)', p.capex], ['النقد في الحسابات في نهاية الفترة', cash], ['مستخلصات معتمدة غير محصلة', unc], ['إجمالي الالتزامات القائمة', G.sum(obl, (o) => o.amount)], ['حقوق ملكية الشركاء (رأس المال)', G.sum(sums, (x) => x.bal.capital || 0)], ['التزامات للشركاء (قروض وسلف ومصروفات)', G.sum(sums, (x) => x.liabilities)], ['المخصصات (تخصيصات داخلية)', G.reservesTotal(s, to)], ['صافي ضريبة القيمة المضافة المستحقة', G.vatPosition(s, to).payable]], note: 'ملخص إداري وليس قوائم مالية مدققة. لا يتضمن الإهلاك أو الزكاة.' }; }
    case 'log': {
      // سجل العمليات مع سجل التدقيق: السجل المتأثر والقيمة قبل التعديل وبعده
      const byOp = {}; (s.audit || []).forEach((a) => { if (a.opId) (byOp[a.opId] = byOp[a.opId] || []).push(a); });
      const F_L = { amount: 'المبلغ', vat: 'الضريبة', status: 'الحالة', date: 'التاريخ', desc: 'الوصف', notes: 'الملاحظات', accountId: 'الحساب', approvedTaxable: 'المعتمد', retentionRelease: 'إفراج الاستبقاء', cancelledDate: 'تاريخ الإلغاء', cancelReason: 'سبب الإلغاء', lateAdj: 'تسوية على فترة موزعة' };
      const fmtA = (a) => a.collL + ' ' + a.recNo + ' — ' + a.action + (a.action !== 'إنشاء' ? ': ' + a.changes.filter((c) => !['approvalDate', 'submitDate'].includes(c.f) || a.changes.length < 3).slice(0, 4).map((c) => (F_L[c.f] || c.f) + ' ' + (c.b === '' ? '—' : c.b) + ' ← ' + (c.a === '' ? '—' : c.a)).join('، ') : '');
      return { head: ['الوقت', 'الدور', 'النوع', 'الوصف', 'الحالة', 'السجل المتأثر والتغييرات (قبل ← بعد)', 'المبلغ'], num: [6],
        rows: s.log.filter((l) => inR(l.date)).map((l) => [l.ts.replace('T', ' ').slice(0, 16), ROLE_L[l.role] || l.role, l.type, l.desc, l.status, l.opId && byOp[l.opId] ? byOp[l.opId].map(fmtA).join(' | ') : (l.opId ? '—' : 'قبل تفعيل سجل التدقيق'), l.amount == null ? '' : l.amount]),
        note: 'كل عملية تحفظ تلقائياً: من نفّذها، ومتى، والسجل المتأثر، والقيمة قبل التعديل وبعده. العمليات المعتمدة لا تُعدَّل مباشرة؛ التصحيح بقيد عكسي أو تسوية.' };
    }
    case 'golive': {
      const head = ['القسم', 'البند', 'المبلغ', 'التفاصيل'];
      const gl = s.meta && s.meta.goLive;
      if (!gl) {
        const st = glStatus(s, glRead());
        return { head, num: [2], rows: [['الحالة', 'لم يبدأ التشغيل الفعلي بعد', null, s.meta && s.meta.demo === false ? 'بيانات فعلية بُدئت دون المعالج' : 'البيانات الحالية تجريبية']].concat(st.map((r, i) => ['قائمة الانتقال', (i + 1) + '. ' + r.label + (r.crit ? ' (شرط للبدء)' : ''), null, GL_ST_L[r.st][1]])),
          note: 'يمتلئ هذا التقرير بعد تأكيد البدء من معالج «بدء التشغيل الفعلي» في الإعدادات ← البيانات.' };
      }
      const sm = gl.summary || {}; const rows = [];
      rows.push(['البدء', 'تاريخ بدء التشغيل', null, gl.date]);
      rows.push(['البدء', 'أكّد البدء', null, (ROLE_L[gl.role] || gl.role) + ' — ' + String(gl.ts).slice(0, 16).replace('T', ' ') + (gl.count > 1 ? ' (بدء رقم ' + gl.count + ' بعد تحذير صريح)' : '')]);
      rows.push(['البدء', 'النسخة الاحتياطية للبيانات التجريبية', null, sm.backup || '—']);
      (sm.statements || []).forEach((a) => rows.push(['الأرصدة الافتتاحية', a.name + ' (' + G.ACCOUNT_TYPES[a.type] + ')', a.opening, (a.type === 'bank' ? 'حسب كشف البنك' : 'حسب العدّ') + ' في تاريخ البدء: ' + money(a.stmt) + (a.ref ? ' | المرجع: ' + a.ref : '')]));
      if (sm.bankRec) { sm.bankRec.rows.forEach((r) => rows.push(['مطابقة البنك', r.name + ': المنصة ' + money(r.sys) + ' | الكشف ' + money(r.stmt), r.diff, r.diff ? 'فرق مطابقة' : 'مطابق للكشف'])); if (sm.bankRec.reason) rows.push(['مطابقة البنك', 'سبب الفرق الموثق', null, sm.bankRec.reason]);
        const bdoc = sm.bankRec.doc;
        if (bdoc) {
          rows.push(['مطابقة البنك', 'وثّقه', null, (ROLE_L[bdoc.role] || bdoc.role) + ' — ' + glLocalTs(bdoc.at)]);
          if (bdoc.big && bdoc.approval) rows.push(['مطابقة البنك', 'موافقة المدير العام (فرق يتجاوز الحد)', null, glLocalTs(bdoc.approval.at) + ' — ' + bdoc.approval.reason]);
          rows.push(['مطابقة البنك', 'المطلوب', sm.bankRec.diff, 'بدأت المنصة بالرصيد المحسوب داخلها وليس برصيد الكشف؛ يجب تسوية الفرق في أول فترة.']);
          const tk = gl.bankTask;
          if (tk) rows.push(['مطابقة البنك', 'مهمة «' + GL_TASK_TITLE + '»', null, tk.status === 'open' ? 'مفتوحة منذ ' + glLocalTs(tk.createdAt) : 'مغلقة ' + (tk.closeMethod === 'settle' ? 'بتسوية الفرق (كشف ' + tk.settle.ref + ' بتاريخ ' + tk.settle.date + ')' : 'بتوثيق سبب الاستمرار: ' + tk.keep.reason) + ' — ' + (ROLE_L[tk.closedBy] || tk.closedBy) + ' في ' + glLocalTs(tk.closedAt)]);
        } }
      s.contributions.filter((k) => (gl.contribIds || []).includes(k.id)).forEach((k) => rows.push(['مساهمات رأس المال', pName(s, k.partnerId) + ' — ' + (k.type === 'in_kind' ? 'عينية' : 'نقدية'), k.amount, k.date + ' | ' + (k.method || '') + ' | ' + (k.ref || 'بلا مرجع') + (k.type === 'in_kind' ? ' | ' + (k.assetDesc || '') + ' — ' + (k.valuation || '') : '') + ' | ' + (k.status === 'approved' ? 'معتمدة' : k.status === 'cancelled' ? 'ملغاة لاحقاً' : 'مسودة')]));
      const ex = s.expenses.filter((e) => (gl.expenseIds || []).includes(e.id));
      ex.forEach((e) => { const c = G.expenseCalc(s, e); rows.push(['مصروفات التأسيس', e.no + ' — ' + e.desc, c.total, e.date + ' | ' + e.category + ' | ' + (e.funding === 'partner' ? 'دفعها الشريك ' + pName(s, e.partnerId) + ' (مستحق له)' : 'دفعتها المؤسسة') + ' | ' + (e.docRef || 'بلا مرجع') + (e.status === 'cancelled' ? ' | ملغى لاحقاً' : '')]); });
      if (!ex.length) rows.push(['مصروفات التأسيس', 'لا توجد مصروفات تأسيس', null, '']);
      (sm.ratios || []).forEach((r, i) => rows.push(['النسب المعتمدة', r[0], null, r[1] + '%' + (i === 0 ? ' من الإجمالي' : ' من حصة الرأسماليين')]));
      rows.push(['سياسة أولوية السداد', sm.policy || '—', null, (s.settings.payoutPolicy && s.settings.payoutPolicy.note) || '']);
      ((sm.health && sm.health.items) || []).forEach((x) => rows.push(['التحقق عند البدء', x.title, null, (x.status === 'ok' ? 'سليم' : x.status === 'warn' ? 'تحذير' : 'خطأ') + ' — ' + x.detail]));
      const now = G.healthCheck(s).filter((x) => x.status !== 'ok');
      if (now.length) now.forEach((x) => rows.push(['تنبيهات أو أخطاء متبقية الآن', x.title, null, (x.status === 'warn' ? 'تحذير' : 'خطأ') + ' — ' + x.items.slice(0, 3).map((i) => (i.ref ? i.ref + ': ' : '') + i.desc).join(' | ')]));
      else rows.push(['تنبيهات أو أخطاء متبقية الآن', 'لا توجد', null, 'كل فحوص السلامة سليمة الآن']);
      return { head, num: [2], rows, note: 'الأرصدة الافتتاحية والملخص محفوظة كما كانت لحظة تأكيد البدء؛ قسم «التنبيهات المتبقية» يُحسب الآن من البيانات الحالية.' };
    }
    case 'acceptance': {
      // خطوات قصيرة ينفذها صاحب العمل بنفسه للتأكد من سلامة المنصة؛ يُفضَّل تنفيذها على البيانات التجريبية أو بعد تصدير نسخة احتياطية
      const L = G.docLimit(s.settings).toLocaleString('en-US');
      const steps = [
        ['المستخلصات والتحصيلات', 'أضف مستخلصاً جديداً بقيمة أعمال 10,000 ونسبة ضريبة 0، ثم من تفاصيله: «تغيير الحالة» ← مرفوع ← معتمد.', 'الرصيد النقدي في لوحة التحكم لا يتغير عند الاعتماد، و«مستحق لنا» يزيد 10,000.'],
        ['المستخلصات والتحصيلات', 'سجّل تحصيلاً من المستخلص نفسه بمبلغ 4,000 مع رقم الحوالة.', 'النقد يزيد 4,000 فقط، والمتبقي في المستخلص 6,000.'],
        ['المستخلصات والتحصيلات', 'حاول تحصيل 7,000 من المستخلص نفسه.', 'يمنع النظام: «المبلغ أكبر من المتبقي في المستخلص. المتبقي حالياً هو: 6,000.00».'],
        ['المصروفات والفواتير', 'سجّل فاتورة 500 ريال دون سداد (أزل علامة «سُدّد بالكامل الآن»)، ثم افتحها واضغط «تسجيل سداد» بالمبلغ كاملاً.', 'النقد ينقص 500 مرة واحدة، والفاتورة «مدفوع بالكامل».'],
        ['المصروفات والفواتير', 'افتح الفاتورة نفسها وحاول تسجيل سداد آخر.', 'لا يظهر زر السداد، أو يمنع النظام: «المبلغ أكبر من المستحق على الفاتورة».'],
        ['المصروفات والفواتير', 'سجّل فاتورة بمبلغ ' + L + ' ريال أو أكثر دون رقم فاتورة.', 'يمنع النظام: «المبالغ التي تبلغ ' + L + ' ريال أو أكثر تتطلب رقم فاتورة أو حوالة أو صورة مستند».'],
        ['الشركاء والمساهمات', 'سجّل مساهمة من نوع «قرض للمؤسسة» بمبلغ 20,000 مع تاريخ استحقاق ورقم حوالة.', 'النقد يزيد 20,000، ويظهر التزام للشريك 20,000، والإيرادات لا تتغير.'],
        ['الشركاء والمساهمات', 'من «الالتزامات تجاه الشركاء» سدّد 5,000 من القرض نفسه برقم حوالة.', 'النقد ينقص 5,000، ورصيد القرض 15,000، والمصروفات لا تتغير.'],
        ['الحسابات النقدية والبنكية', 'سجّل تحويلاً داخلياً 1,000 من البنك إلى الصندوق.', 'البنك −1,000 والصندوق +1,000، وإجمالي النقد كما هو.'],
        ['الإعدادات أو التنبيهات', 'اضغط «فحص سلامة المنصة».', 'تظهر 12 نتيجة؛ المتوقع كلها «سليم». أي «خطأ» يعرض زر «فتح» للعملية المتأثرة.'],
        ['استيراد ونسخ احتياطي', 'اضغط «تصدير نسخة احتياطية» واحفظ الملف.', 'يُنزَّل ملف gridx-backup-التاريخ.json يمكن استعادته من الصفحة نفسها.'],
        ['لوحة التحكم', 'اختر «وضع صاحب العمل» واضغط على أي رقم.', 'تُفتح نافذة تشرح الرقم وتعرض العمليات التي كوّنته، مع «مجموع العمليات = الرقم المعروض».']
      ];
      return { head: ['#', 'أين', 'ما تفعله', 'النتيجة المتوقعة', 'نجح؟'], num: [], rows: steps.map((x, i) => [String(i + 1), x[0], x[1], x[2], '☐']),
        note: 'نفّذ الخطوات على البيانات التجريبية، أو صدّر نسخة احتياطية قبل البدء ثم استعدها بعد الانتهاء. إذا لم تطابق أي خطوة النتيجة المتوقعة فأوقف الإدخال الفعلي وشغّل «فحص سلامة المنصة».' };
    }
    default: return { head: [], rows: [] };
  }
}
/* ======================= التقارير: تصنيفات ← تقرير ← تفاصيل ======================= */
// [المفتاح، الاسم، التصنيف، الشرح، أعمدة التصفية]
const REPORT_META = [
  ['cashflow', 'تقرير التدفقات النقدية', 'cash', 'المقبوضات والمدفوعات الفعلية في الفترة مجمّعة حسب النوع: تشغيلي واستثماري وتمويلي. التحويلات الداخلية مستبعدة.', []],
  ['summary', 'الوضع المالي المختصر', 'cash', 'صورة واحدة للنقد والربح والمستحقات والالتزامات وحقوق الشركاء في نهاية الفترة.', []],
  ['extracts', 'تقرير المستخلصات', 'recv', 'كل مستخلص: صافي قيمته وإجماليه والمعتمد منه والمحصّل والمتبقي.', [1, 2]],
  ['collections', 'تقرير التحصيلات', 'recv', 'سندات القبض المسجلة في الفترة على المستخلصات المعتمدة.', [3]],
  ['liabilities', 'تقرير الالتزامات', 'recv', 'ما على المؤسسة دفعه الآن: فواتير وموردون وشركاء وأرباح معتمدة وضريبة.', [0]],
  ['expenses', 'تقرير المصروفات', 'exp', 'الفواتير المعتمدة في الفترة: قبل الضريبة والضريبة والإجمالي والمدفوع.', [2, 9]],
  ['byCategory', 'المصروفات حسب التصنيف', 'exp', 'توزيع المصروفات التشغيلية والرأسمالية على التصنيفات ونسبة كل تصنيف.', [1]],
  ['fuel', 'تقرير المركبة والوقود', 'exp', 'تعبئات الوقود: العداد والكمية والمسافة ومتوسط الاستهلاك والتكلفة لكل كيلومتر.', [7]],
  ['capital', 'تقرير مساهمات رأس المال', 'prt', 'المساهمات الأصلية والزيادات في رأس المال (حقوق ملكية) لكل شريك.', [1, 3]],
  ['loans', 'تقرير القروض المقدمة من الشركاء', 'prt', 'قروض الشركاء للمؤسسة: الأصل والمسدد والمتبقي وتاريخ الاستحقاق.', [1]],
  ['profits', 'تقرير الأرباح والتوزيعات', 'prt', 'حصة كل شريك في كل توزيع معتمد: المعتمد والمصروف والمتبقي.', [2]],
  ['statement', 'كشف حساب شريك', 'prt', 'حركات شريك واحد في الفترة مع أرصدة كل فئة منفصلة.', [2]],
  ['reserves', 'تقرير المخصصات', 'prt', 'أرصدة المخصصات: الافتتاحي والإضافات والاستخدامات والهدف.', []],
  ['byProject', 'المصروفات حسب المشروع', 'proj', 'التكلفة التشغيلية لكل مشروع بأساس قائمة الدخل، والمشتريات الرأسمالية منفصلة، والمصروفات العامة غير الموزعة.', []],
  ['revenue', 'تقرير الإيرادات وضريبة المخرجات', 'tax', 'المستخلصات المعتمدة في الفترة: الإيراد قبل الضريبة وضريبة المخرجات والإجمالي.', [1]],
  ['acceptance', 'اختبار القبول السريع', 'review', '12 خطوة تنفذها بنفسك للتأكد من سلامة المنصة.', [1]],
  ['golive', 'تقرير بدء التشغيل الفعلي', 'review', 'تاريخ البدء، الأرصدة الافتتاحية، مساهمات رأس المال، مصروفات التأسيس، النسب، سياسة السداد، ونتيجة فحص السلامة.', [0]],
  ['log', 'سجل العمليات', 'tools', 'كل عملية: من نفّذها، ومتى، والسجل المتأثر، والقيمة قبل وبعد.', [1, 2]]
];
// للتوافق مع الأجزاء الأخرى: القائمة بشكلها السابق [المفتاح، الاسم]
const REPORTS = REPORT_META.map((r) => [r[0], r[1]]);
const REP_CATS = [
  ['cash', 'تقارير النقد', 'accounts'], ['recv', 'تقارير المستحقات', 'extracts'], ['exp', 'تقارير المصروفات', 'expenses'],
  ['prt', 'تقارير الشركاء', 'partners'], ['proj', 'تقارير المشاريع', 'projects'], ['tax', 'تقارير الضريبة', 'reports'], ['review', 'تقارير المراجعة والسلامة', 'shield']
];
const NO_PERIOD = ['liabilities', 'loans', 'profits', 'acceptance', 'golive'];
// رابط كل سطر إلى سجله الأصلي
function reportLink(s, key, row, pid) {
  const v = String(row[0] == null ? '' : row[0]);
  const by = (arr, f) => (s[arr] || []).find((x) => x.no === v) && f((s[arr] || []).find((x) => x.no === v));
  const hit = by('extracts', (x) => ['extracts', x.id]) || by('collections', (c) => ['extracts', c.extractId]) || by('expenses', (e) => ['expenses', e.id])
    || by('contributions', (k) => ['partners', k.partnerId]) || by('settlements', (t) => ['partners', t.partnerId]) || by('distributions', () => ['distributions']);
  if (hit && key !== 'log') return hit;
  return { cashflow: ['accounts'], liabilities: ['liabilities'], loans: ['loans'], profits: ['distributions'], statement: ['partners', pid], reserves: ['distributions'], byProject: ['projects'], byCategory: ['expenses'], fuel: ['vehicles'], capital: ['partners'] }[key] || null;
}
const SUMMARY_SRC = { 'الإيرادات المعتمدة للفترة': 'revenue', 'المصروفات التشغيلية للفترة': 'opex', 'الربح التشغيلي للفترة': 'opProfit', 'النقد في الحسابات في نهاية الفترة': 'cash', 'مستخلصات معتمدة غير محصلة': 'receivable', 'التزامات للشركاء (قروض وسلف ومصروفات)': 'partnerLiab' };
function reportDoc(s, title, key, from, to, pid, r, rows, totals, desc) {
  return { title, no: 'RPT-' + key.toUpperCase(), date: today(), rows: [['الوصف', desc], ['الفترة', NO_PERIOD.includes(key) ? 'الأرصدة القائمة حتى ' + to : from + ' إلى ' + to]].concat(key === 'statement' ? [['الشريك', pName(s, pid)]] : []).concat(r.extra ? r.extra.map((e) => [e[0], 'افتتاحي ' + money(e[1]) + ' | زيادة ' + money(e[2]) + ' | نقص ' + money(e[3]) + ' | ختامي ' + money(e[4])]) : []),
    lineHead: r.head, lines: (totals ? rows.concat([totals.map((t, i) => i === 0 ? 'الإجمالي' : t == null ? '' : t)]) : rows).map((row) => row.map((c) => typeof c === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c) ? sd(c) : c)), notes: r.note };
}
// تصدير التقرير إلى Excel منسّق: من اليمين لليسار، عرض أعمدة مناسب، أرقام بفاصل الآلاف وخانتين، صف إجمالي، وتصفية على العناوين.
// الورقة المخفية _GRIDX تعرّف الملف «تقريراً للقراءة» فترفضه صفحة الاستيراد برسالة واضحة بدل معاينة فارغة.
function buildReportXlsx(title, period, head, rows, totals, note) {
  const X = window.XLSX;
  const info = [[title], ['الفترة: ' + period], ['صدر في ' + today() + ' — ملف تقرير للقراءة والطباعة، لا يُستورد إلى المنصة']];
  const body = rows.concat(totals ? [totals.map((t, i) => (i === 0 ? 'الإجمالي' : t == null ? '' : t))] : []);
  const aoa = info.concat([[]], [head], body, note ? [[], [note]] : []);
  const ws = X.utils.aoa_to_sheet(aoa);
  const h0 = info.length + 1;
  const len = (v) => (v == null ? 0 : typeof v === 'number' ? v.toFixed(2).length + Math.floor(Math.abs(v)).toString().length / 3 : String(v).length);
  ws['!cols'] = head.map((h, c) => ({ wch: Math.min(48, Math.max(10, len(h) + 2, ...body.map((r) => len(r[c]) + 2))) }));
  body.forEach((r, ri) => r.forEach((v, c) => { if (typeof v === 'number') { const a = X.utils.encode_cell({ r: h0 + 1 + ri, c }); if (ws[a]) ws[a].z = '#,##0.00'; } }));
  const last = Math.max(0, head.length - 1);
  ws['!merges'] = info.map((_, r) => ({ s: { r, c: 0 }, e: { r, c: last } })).concat(note ? [{ s: { r: aoa.length - 1, c: 0 }, e: { r: aoa.length - 1, c: last } }] : []);
  if (rows.length) ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: h0, c: 0 }, e: { r: h0 + rows.length, c: last } }) };
  const wb = X.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
  X.utils.book_append_sheet(wb, ws, String(title).replace(/[\\/?*\[\]:]/g, ' ').slice(0, 31));
  const meta = window.GXImport.metaRows({ kind: 'report', tid: 'RPT' + Date.now().toString(36).toUpperCase(), title });
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(meta), window.GXImport.META);
  wb.Workbook.Sheets = wb.SheetNames.map((n) => ({ name: n, Hidden: n === window.GXImport.META ? 1 : 0 }));
  return X.write(wb, { bookType: 'xlsx', type: 'array' });
}
function ReportView({ rkey, onBack }) {
  const { state: s, toast, openDoc, openModal, go } = useApp();
  const meta = REPORT_META.find((x) => x[0] === rkey);
  const [from, setFrom] = useState(s.settings.fiscalYearStart); const [to, setTo] = useState(today());
  const [pid, setPid] = useState((s.partners[0] || {}).id || '');
  const [q, setQ] = useState(''); const [fv, setFv] = useState({});
  const [cell, setCell] = useState(null);
  useEffect(() => { setQ(''); setFv({}); }, [rkey]);
  const r = useMemo(() => buildReport(s, rkey, from, to, pid), [s, rkey, from, to, pid]);
  const fcols = meta[4].filter((i) => i < r.head.length);
  const opts = (i) => Array.from(new Set(r.rows.map((row) => String(row[i] == null ? '' : row[i])))).filter(Boolean).sort().map((v) => [v, v]);
  const rows = r.rows.filter((row) => fcols.every((i) => !fv[i] || String(row[i]) === fv[i]) && (!q || row.join(' ').includes(q)));
  const totals = r.total ? r.head.map((_, i) => r.total.includes(i) ? G.sum(rows, (row) => typeof row[i] === 'number' ? row[i] : 0) : null) : null;
  const csvRows = rows.map((row) => row.map((c) => typeof c === 'number' ? c.toFixed(2) : c));
  const csv = toCSV(r.head, totals ? csvRows.concat([totals.map((t, i) => i === 0 ? 'الإجمالي' : t == null ? '' : t.toFixed(2))]) : csvRows);
  const period = NO_PERIOD.includes(rkey) ? 'الأرصدة القائمة حتى ' + to : from + ' إلى ' + to;
  const exportXlsx = () => {
    if (!window.XLSX) return toast('err', 'مكتبة Excel لم تُحمَّل. تحقق من الاتصال ثم أعد تحميل الصفحة، أو استخدم «نسخ كـ CSV».');
    try {
      const title = meta[1] + (rkey === 'statement' ? ' — ' + pName(s, pid) : '');
      saveFile('تقرير-' + meta[1].replace(/\s+/g, '-') + '-' + to + '.xlsx', buildReportXlsx(title, period, r.head, rows, totals, r.note), toast);
    } catch (e) { toast('err', 'تعذّر إنشاء ملف Excel: ' + e.message); }
  };
  const active = !!(q || fcols.some((i) => fv[i]));
  const numCell = (x, i) => html`<button type="button" className="num-link" onClick=${(e) => { e.stopPropagation(); setCell({ row: x.row, i }); }} title="عرض التفاصيل"><${M} v=${x.row[i]} cls=${x.row[i] < 0 ? 'neg' : ''} /></button>`;
  const link = cell ? (rkey === 'summary' ? (SUMMARY_SRC[cell.row[0]] ? ['src', SUMMARY_SRC[cell.row[0]]] : null) : reportLink(s, rkey, cell.row, pid)) : null;
  return html`<section className="panel rep-view">
    <div className="panel-h"><div style=${{ minWidth: 0 }}><h2>${meta[1]}</h2><div className="sub">${meta[3]}</div></div><span className="sp"></span>${onBack ? html`<button className="btn ghost sm" onClick=${onBack}>كل تقارير التصنيف</button>` : null}</div>
    <div className="filters rep-tools">
      ${NO_PERIOD.includes(rkey) ? html`<span className="small muted">${rkey === 'acceptance' ? 'خطوات تنفذها بنفسك داخل المنصة' : 'الأرصدة القائمة حتى اليوم'}</span>` : html`<label className="small">من <input type="date" value=${from} onInput=${(e) => setFrom(e.target.value)} /></label><label className="small">إلى <input type="date" value=${to} onInput=${(e) => setTo(e.target.value)} /></label>`}
      ${rkey === 'statement' ? html`<${Sel} value=${pid} onChange=${setPid} placeholder=${false} options=${s.partners.map((p) => [p.id, p.name])} />` : null}
      ${fcols.map((i) => html`<${Sel} key=${i} value=${fv[i] || ''} onChange=${(v) => setFv(Object.assign({}, fv, { [i]: v }))} placeholder=${'كل: ' + r.head[i]} options=${opts(i)} />`)}
      <label className="search-wrap"><span className="search-name">بحث</span><span className="search"><${Icon} n="search" s=${15} /><input type="search" placeholder="بحث داخل التقرير" value=${q} onInput=${(e) => setQ(e.target.value)} /></span></label>
      ${active ? html`<button className="btn ghost sm" onClick=${() => { setQ(''); setFv({}); }}>إزالة التصفية</button>` : null}
    </div>
    <div className="filters rep-actions" style=${{ justifyContent: 'flex-start' }}>
      <button className="btn sm" onClick=${() => openDoc(reportDoc(s, meta[1], rkey, from, to, pid, r, rows, totals, meta[3]))}><${Icon} n="doc" s=${15} />طباعة</button>
      <button className="btn sm" onClick=${exportXlsx}><${Icon} n="download" s=${15} />تصدير Excel</button>
      <button className="btn ghost sm" onClick=${() => copyText(csv.replace(/^﻿/, ''), toast)}><${Icon} n="copy" s=${15} />نسخ كـ CSV</button>
      <span className="small muted"><span className="num">${rows.length}</span> سطر${rows.length !== r.rows.length ? ' من ' + r.rows.length : ''}</span>
    </div>
    ${r.extra ? html`<div className="panel-b" style=${{ paddingBottom: 0 }}><div className="panel"><${Table} rowKey="0" rows=${r.extra.map((e, i) => ({ id: i, e }))} cols=${r.extraHead.map((h, i) => ({ key: 'c' + i, label: h, n: i > 0, nosort: true, render: (x) => i > 0 ? html`<${M} v=${x.e[i]} />` : x.e[i] }))} /></div></div>` : null}
    ${totals ? html`<div className="rep-totals">${totals.map((t, i) => t == null ? null : html`<div key=${i} className="kv small"><span>إجمالي ${r.head[i]}</span><${M} v=${t} /></div>`)}</div>` : null}
    <${Table} rows=${rows.map((row, i) => ({ id: i, row }))} onRow=${(x) => setCell({ row: x.row, i: null })} empty=${active ? html`<${FilteredEmpty} onClear=${() => { setQ(''); setFv({}); }} />` : html`<${Empty} title="لا توجد بيانات في الفترة المختارة" />`} foot=${totals ? totals.map((t, i) => html`<td key=${i} className=${t != null ? 'n' : ''}>${i === 0 ? 'الإجمالي' : t == null ? '' : html`<${M} v=${t} />`}</td>`) : null} cols=${r.head.map((h, i) => ({ key: 'c' + i, label: h, n: (r.num || []).includes(i), sort: (x) => x.row[i], render: (x) => typeof x.row[i] === 'number' && (r.num || []).includes(i) ? numCell(x, i) : html`<span className=${/^\d{4}-/.test(String(x.row[i])) ? 'num' : ''}>${/^\d{4}-\d{2}-\d{2}/.test(String(x.row[i])) ? sd(String(x.row[i])) : x.row[i]}</span>` }))} />
    ${r.note ? html`<div className="panel-b"><div className="note">${r.note}</div></div>` : null}
    ${cell ? html`<${Modal} title=${'تفاصيل السطر — ' + meta[1]} onClose=${() => setCell(null)} footer=${html`${link ? html`<button className="btn primary" onClick=${() => { const l = link; setCell(null); if (l[0] === 'src') openModal('source', { k: l[1], from, to }); else go(l[0], l[1] || null); }}>${link[0] === 'src' ? 'عرض مصدر الرقم والعمليات' : 'فتح السجل الأصلي'}</button>` : null}<button className="btn" onClick=${() => setCell(null)}>إغلاق</button>`}>
      <div className="calc-box">${r.head.map((h, i) => html`<div key=${i} className=${'kv' + (cell.i === i ? ' tot' : '')}><span>${h}</span>${typeof cell.row[i] === 'number' && (r.num || []).includes(i) ? html`<${M} v=${cell.row[i]} />` : html`<span className="small" style=${{ maxWidth: '65%', textAlign: 'start' }}>${cell.row[i] == null || cell.row[i] === '' ? '—' : String(cell.row[i])}</span>`}</div>`)}</div>
      ${link ? null : html`<div className="small muted">هذا السطر تجميعي ولا يرتبط بسجل واحد.</div>`}
    <//>` : null}
  </section>`;
}
function SelfTests() {
  const { state: s } = useApp();
  const [tests, setTests] = useState(null);
  const runTests = () => { const r = window.GXTests.runSelfTests(G, window.GXSeed.buildSeed); const inv = G.invariants(s).map((x) => Object.assign({ group: 'سلامة بياناتك الحالية' }, x)); setTests(r.concat(inv)); };
  return html`<${Panel} title="الاختبارات الذاتية للحسابات" sub="تشغّل السيناريوهات وقواعد الجودة على نسخة مستقلة، ثم تفحص سلامة بياناتك الحالية" actions=${html`<button className="btn primary sm" onClick=${runTests}><${Icon} n="shield" s=${15} />تشغيل الاختبارات</button>`} tight>
    ${tests ? html`<div className="panel-b" style=${{ paddingBottom: 0 }}><${Callout} kind=${tests.every((t) => t.pass) ? 'ok' : 'err'}>نجح ${tests.filter((t) => t.pass).length} من ${tests.length} اختباراً.<//></div>
      <${Table} rows=${tests.map((t, i) => Object.assign({ id: i }, t))} cols=${[{ key: 'pass', label: 'النتيجة', render: (r) => html`<${Badge} c=${r.pass ? 'ok' : 'err'}>${r.pass ? 'ناجح' : 'فاشل'}<//>` }, { key: 'group', label: 'المجموعة', render: (r) => html`<span className="small">${r.group}</span>` }, { key: 'name', label: 'الاختبار' }, { key: 'detail', label: 'تفاصيل', render: (r) => html`<span className="small muted">${r.detail}</span>` }]} />` : html`<${Empty} icon="shield" title="لم تُشغَّل الاختبارات بعد" >اضغط «تشغيل الاختبارات» للتحقق من منطق المحرك المالي.<//>`}
  <//>`;
}
function Reports({ focus }) {
  const { state: s, role } = useApp();
  const isP = role === 'partner';
  const cats = isP ? REP_CATS.filter((c) => c[0] !== 'review') : REP_CATS;
  // focus: مفتاح تقرير، أو «cat:review» / «cat:tools»، أو «health»، أو «tool:advanced»
  const f0 = String(focus || '');
  const initCat = f0 === 'cat:review' || f0 === 'cat:tools' || f0 === 'health' || f0 === 'tool:advanced' || f0 === 'acceptance' || f0 === 'log' ? (isP ? 'cash' : 'review') : (REPORT_META.find((x) => x[0] === f0) || [])[2] || 'cash';
  const [cat, setCat] = useState(initCat);
  const [key, setKey] = useState(REPORT_META.some((x) => x[0] === f0) && !(isP && ['log', 'acceptance'].includes(f0)) ? f0 : f0 === 'health' ? 'health' : f0 === 'tool:advanced' ? 'advanced' : initCat === 'review' ? null : (REPORT_META.find((x) => x[2] === initCat) || [])[0]);
  const [tools, setTools] = useState(f0 === 'cat:tools' || f0 === 'tool:advanced' || f0 === 'log');
  const list = REPORT_META.filter((x) => x[2] === cat);
  const pick = (c) => { setCat(c); setKey(c === 'review' ? null : (REPORT_META.find((x) => x[2] === c) || [])[0] || null); };
  const card = (k, t, d) => html`<button key=${k} type="button" className=${'rep-card' + (key === k ? ' on' : '')} aria-pressed=${key === k} onClick=${() => setKey(key === k ? null : k)}><b>${t}</b><span className="small muted">${d}</span></button>`;
  const v = G.vatPosition(s);
  return html`<${Fragment}>
    <${PageIntro} text=${'اختر التصنيف ثم التقرير. كل تقرير يعرض الفترة والتصفية والإجماليات، وتُفتح تفاصيل أي رقم بالنقر عليه، مع تصدير CSV وطباعة بتنسيق عربي.' + (isP ? ' (عرض الشركاء: التقارير الأساسية فقط)' : '')} />
    <div className="rep-cats" role="tablist" aria-label="تصنيفات التقارير">${cats.map(([k, l, ic]) => html`<button key=${k} type="button" role="tab" aria-selected=${cat === k} className=${'rep-cat' + (cat === k ? ' on' : '')} onClick=${() => pick(k)}><${Icon} n=${ic} s=${18} /><span>${l}</span><span className="num muted small">${k === 'review' ? 6 : REPORT_META.filter((x) => x[2] === k).length}</span></button>`)}</div>
    ${cat !== 'review' ? html`
      <div className="rep-cards">${list.map(([k, t, , d]) => card(k, t, d))}</div>
      ${cat === 'tax' ? html`<div className="panel"><div className="panel-b"><div className="row" style=${{ gap: 18 }}><span className="small">ضريبة المخرجات <b className="num"><${M} v=${v.output} /></b></span><span className="small">ضريبة المدخلات <b className="num"><${M} v=${v.input} /></b></span><span className="small">المسدد للهيئة <b className="num"><${M} v=${v.settled} /></b></span><span className="small strong">صافي المستحق <b className="num"><${M} v=${v.payable} /></b></span></div>
        <div className="note" style=${{ marginTop: 8 }}>ضريبة المدخلات بالتفصيل في «تقرير المصروفات» (عمود الضريبة). موقف الضريبة وسدادها في «الحسابات النقدية والبنكية». لا يوجد تقرير إقرار ضريبي مستقل في هذا النموذج.</div></div></div>` : null}
      ${key ? html`<${ReportView} rkey=${key} />` : html`<div className="note">اختر تقريراً من الأعلى لعرضه.</div>`}` : html`
      <h3 className="sec-t">مراجعة وفحص</h3>
      <div className="rep-cards">${card('acceptance', 'اختبار القبول السريع', '12 خطوة تنفذها بنفسك للتأكد من سلامة المنصة.')}${card('health', 'فحص سلامة المنصة', '12 فحصاً على بياناتك الحالية: التوازن، التحصيل والسداد، الشركاء، النقد، التوزيعات.')}${card('golive', 'تقرير بدء التشغيل الفعلي', 'تاريخ البدء والأرصدة الافتتاحية ورأس المال ومصروفات التأسيس والنسب ونتيجة الفحص.')}</div>
      ${key === 'acceptance' ? html`<${ReportView} rkey="acceptance" />` : null}
      ${key === 'golive' ? html`<${ReportView} rkey="golive" />` : null}
      ${key === 'health' ? html`<${Panel} title="فحص سلامة المنصة" sub="12 فحصاً على بياناتك الحالية"><${HealthView} /><//>` : null}
      <details className="adv rep-tools-sec" open=${tools} onToggle=${(e) => setTools(e.currentTarget.open)}>
        <summary>أدوات متقدمة — العرض المتقدم، سجل العمليات، الاختبارات الذاتية</summary>
        <div className="rep-cards">${card('advanced', 'العرض المتقدم', 'لوحة التحليل الكاملة: الرسوم والفترات والمؤشرات التفصيلية.')}${card('log', 'سجل العمليات', 'من نفّذ كل عملية ومتى، والقيمة قبل وبعد.')}${card('selftests', 'الاختبارات الذاتية', 'تشغيل اختبارات المحرك المالي وسلامة البيانات.')}</div>
      </details>
      ${key === 'advanced' ? html`<div className="rep-adv"><${Dashboard} forceMode="full" /></div>` : null}
      ${key === 'log' ? html`<${ReportView} rkey="log" />` : null}
      ${key === 'selftests' ? html`<${SelfTests} />` : null}`}
  <//>`;
}

/* ======================= التنبيهات ======================= */
const AL_TYPES = { golive: 'بدء التشغيل', vehicle: 'المركبة', salary: 'الرواتب', obligation: 'التزامات', supplier: 'الموردون', pending: 'مصروفات غير معتمدة', docs: 'مستندات ناقصة', extract: 'المستخلصات', liquidity: 'السيولة', budget: 'الميزانية', partner: 'الشركاء', hr: 'الموارد البشرية', ops: 'التشغيل' };
const SEV_L = { danger: 'خطر / متأخر', warning: 'تنبيه', info: 'معلومة', success: 'مكتمل' };
function Alerts() {
  const { state: s, go, openModal } = useApp();
  const [sev, setSev] = useState(''); const [ty, setTy] = useState('');
  const all = useMemo(() => uiAlerts(s), [s]);
  const rows = all.filter((a) => (!sev || a.sev === sev) && (!ty || a.type === ty));
  const cnt = (k) => all.filter((a) => a.sev === k).length;
  const done = s.log.filter((l) => l.status === 'مكتمل' && l.role !== 'system').slice(0, 5);
  return html`<${Fragment}>
    <div className="kpis">
      <${Kpi} label="خطر أو متأخر" raw=${cnt('danger')} unit=${false} tone="err" />
      <${Kpi} label="تنبيهات" raw=${cnt('warning')} unit=${false} tone="warn" />
      <${Kpi} label="معلومات" raw=${cnt('info')} unit=${false} />
      <${Kpi} label="عمليات مكتملة مؤخراً" raw=${done.length} unit=${false} tone="ok" />
    </div>
    <div className="panel">
      <div className="filters"><button className="btn sm" onClick=${() => openModal('health')}><${Icon} n="shield" s=${15} />فحص سلامة المنصة</button><${Seg} value=${sev} onChange=${setSev} options=${[['', 'الكل'], ['danger', 'خطر'], ['warning', 'تنبيه'], ['info', 'معلومة']]} /><${Sel} value=${ty} onChange=${setTy} placeholder="كل الأنواع" options=${Object.entries(AL_TYPES)} /><span className="sp"></span><span className="small muted">تُحسب تلقائياً من البيانات بتاريخ ${fdate(today())}</span></div>
      ${rows.length ? html`<div className="alist">${rows.map((a) => html`<div key=${a.id} className="aitem"><span className=${'sev ' + a.sev}></span>
        <div style=${{ flex: 1, minWidth: 0 }}><div className="t">${a.title}</div><div className="d">${a.detail}</div><div className="xs muted" style=${{ marginTop: 2 }}>${AL_TYPES[a.type]} · ${SEV_L[a.sev]}</div></div>
        ${a.days != null ? html`<span className="days" style=${{ color: a.days < 0 ? 'var(--err)' : a.days <= 7 ? 'var(--warn)' : 'var(--fg-2)' }}>${daysLabel(a.days)}</span>` : null}
        <button className="btn ghost sm" onClick=${() => go(a.page)}>فتح</button></div>`)}</div>` : html`<${Empty} icon="check" title="لا تنبيهات مطابقة" />`}
    </div>
    ${done.length ? html`<${Panel} title="آخر العمليات المكتملة" tight><div className="alist">${done.map((l) => html`<div key=${l.id} className="aitem"><span className="sev success"></span><div style=${{ flex: 1 }}><div className="t">${l.desc}</div><div className="d">${l.type} · ${ROLE_L[l.role] || l.role} · ${l.ts.slice(0, 16).replace('T', ' ')}</div></div>${l.amount != null ? html`<${M} v=${l.amount} />` : null}</div>`)}</div><//>` : null}
  <//>`;
}

/* ======================= الإعدادات ======================= */
/* ======================= الإعدادات: ستة تبويبات ======================= */
const SET_TABS = [['org', 'المؤسسة والمظهر'], ['partners', 'الشركاء والتوزيع'], ['reserves', 'المخصصات'], ['accounts', 'الحسابات والتصنيفات'], ['limits', 'الحدود والتنبيهات'], ['data', 'البيانات']];
function Settings({ focus }) {
  const { state: s, act, setState, guard, toast, confirm, theme, setTheme, can, openModal, role } = useApp();
  const mgr = can('settings');
  const tabs = mgr ? SET_TABS : SET_TABS.filter((t) => t[0] === 'data');
  const f0 = String(focus || '').replace('tab:', '');
  const [tab, setTab] = useState(tabs.some((t) => t[0] === f0) ? f0 : tabs[0][0]);
  useEffect(() => { if (tabs.some((t) => t[0] === f0)) setTab(f0); }, [focus]);
  const [f, setF] = useState(() => G.clone(s.settings));
  useEffect(() => { setF(G.clone(s.settings)); }, [s.settings]);
  const [cat, setCat] = useState('');
  const [editSplit, setEditSplit] = useState(false);
  const [resEdit, setResEdit] = useState(null);
  const capPs = s.partners.filter((p) => p.role === 'capital');
  const splitTot = G.r2(capPs.reduce((a, p) => a + Number(f.capitalSplit[p.id] || 0), 0));
  const splitBad = Math.abs(splitTot - 100) > 0.001 || !(f.operatingPct >= 0 && f.operatingPct <= 100);
  const sugg = useMemo(() => G.suggestedSafety(s), [s]);
  const last = s.distributions.slice().sort((a, b) => (a.to < b.to ? -1 : 1)).pop();
  const pFrom = last ? G.addDays(last.to, 1) : s.settings.fiscalYearStart;
  const preview = useMemo(() => G.distributionPreview(s, { from: pFrom, to: today(), settings: f }), [s, f]);
  const dirty = JSON.stringify(f) !== JSON.stringify(s.settings);
  const up = (path, v) => setF((o) => { const n = G.clone(o); let t = n; for (let i = 0; i < path.length - 1; i++) t = t[path[i]]; t[path[path.length - 1]] = v; return n; });
  const save = () => { const r = act('saveSettings', f); if (r.ok) setEditSplit(false); return r; };
  const rb = G.reserveBalances(s);
  const inp = { width: 90, padding: '6px 8px', border: '1px solid var(--line-2)', borderRadius: 7 };
  const resetDemo = () => confirm({ typed: 'إعادة ضبط', title: 'إعادة ضبط البيانات التجريبية', body: 'تحذير: ستُحذف جميع العمليات التي أدخلتها في هذا المتصفح وتُستعاد البيانات التجريبية الأصلية. لا يمكن التراجع. صدّر نسخة احتياطية أولاً إن كانت لديك بيانات تريد الاحتفاظ بها.', label: 'إعادة الضبط', danger: true,
    run: () => { if (!guard('resetDemo')) return { ok: false }; const n = window.GXSeed.buildSeed(); n.log = [dataLog(role, 'إعادة ضبط البيانات التجريبية', 'استُعيدت البيانات التجريبية الأصلية بدل البيانات السابقة')].concat(n.log || []); if (!setState(n)) return { ok: false }; toast('ok', 'استُعيدت البيانات التجريبية الأصلية.'); return { ok: true }; } });
  return html`<${Fragment}>
    <${PageIntro} text=${mgr ? 'إعدادات المؤسسة مقسمة إلى ستة تبويبات. أي تعديل يظهر شريط «حفظ الإعدادات» حتى تحفظه أو تتراجع عنه.' : 'صلاحية المحاسب في الإعدادات: تبويب «البيانات» فقط (الاستيراد والنسخ الاحتياطي).'} />
    ${dirty && tab !== 'data' ? html`<div className="callout warn" style=${{ position: 'sticky', top: 72, zIndex: 5 }}><${Icon} n="warn" s=${16} /><div style=${{ flex: 1 }}>لديك تعديلات غير محفوظة.${splitBad ? ' مجموع نسب الشركاء غير صحيح.' : ''}</div><button className="btn sm primary" onClick=${save}>حفظ الإعدادات</button><button className="btn sm" onClick=${() => { setF(G.clone(s.settings)); setEditSplit(false); }}>تراجع</button></div>` : null}
    <div className="panel">
      <div className="panel-h" style=${{ paddingBlock: 0 }}><${Tabs} value=${tab} onChange=${setTab} tabs=${tabs.map((t) => [t[0], t[1], null])} /></div>
      <div className="panel-b">
      ${tab === 'org' ? html`<div className="grid g2">
        <${Panel} title="المؤسسة">
          <div className="form">
            <${Field} label="اسم المؤسسة" id="st-n" full><input id="st-n" value=${f.orgName} onInput=${(e) => up(['orgName'], e.target.value)} /><//>
            <${Field} label="العملة" id="st-c" hint="النموذج يدعم الريال السعودي فقط."><input id="st-c" value="ريال سعودي (SAR)" readOnly /><//>
            <${Field} label="بداية السنة المالية" id="st-fs"><input id="st-fs" type="date" value=${f.fiscalYearStart} onInput=${(e) => up(['fiscalYearStart'], e.target.value)} /><//>
            <${Field} label="نهاية السنة المالية" id="st-fe"><input id="st-fe" type="date" value=${f.fiscalYearEnd} onInput=${(e) => up(['fiscalYearEnd'], e.target.value)} /><//>
            <label className="check full"><input type="checkbox" checked=${f.vatRegistered} onChange=${(e) => up(['vatRegistered'], e.target.checked)} /><span>مسجلة في ضريبة القيمة المضافة (ضريبة المدخلات قابلة للاسترداد ولا تُحمَّل على المصروفات)</span></label>
            ${(() => { const H = s.settings.vatHistory || []; const lastReg = H.length ? !!H[H.length - 1].registered : !!s.settings.vatRegistered; const chg = !!f.vatRegistered !== lastReg;
              return html`${chg ? html`<div className="full"><${Callout} kind="warn">تغيير التسجيل الضريبي يُطبَّق من تاريخ السريان فقط، ولا يغيّر الفترات السابقة. لا يُقبل تاريخ في الماضي ولا قبل آخر عملية مرحّلة أو آخر فترة موزعة. راجع المحاسب قبل الحفظ.<//></div>
                <${Field} label="تاريخ سريان التغيير" req id="st-veff" f="vatEffectiveDate"><input id="st-veff" type="date" min=${today()} value=${f.vatEffectiveDate || ''} onInput=${(e) => up(['vatEffectiveDate'], e.target.value)} /><//>
                <${Field} label="سبب التغيير ومرجعه" req id="st-vrs" f="vatChangeReason" hint="مثال: شهادة التسجيل رقم … أو قرار إلغاء التسجيل"><input id="st-vrs" value=${f.vatChangeReason || ''} onInput=${(e) => up(['vatChangeReason'], e.target.value)} /><//>` : null}
              ${H.length > 1 ? html`<div className="full small muted">سجل التسجيل الضريبي: ${H.slice(1).map((h) => (h.registered ? 'مسجلة' : 'غير مسجلة') + ' من ' + h.from).join(' ← ')}</div>` : null}`; })()}
          </div>
        <//>
        <${Panel} title="المظهر" sub="يُحفظ لهذا المتصفح">
          <div className="row"><${Seg} value=${theme} onChange=${setTheme} label="مظهر الواجهة" options=${[['light', 'فاتح'], ['dark', 'ليلي'], ['auto', 'حسب الجهاز']]} /></div>
          <div className="formula">المستندات والسندات تُعرض دائماً بخلفية بيضاء للطباعة.</div>
        <//>
      </div>` : null}

      ${tab === 'partners' ? html`<div className="stack" style=${{ gap: 16 }}>
        <${Panel} title="نسب توزيع الأرباح" sub="تُطبَّق على التوزيعات الجديدة فقط" actions=${html`<button className="btn sm" onClick=${() => openModal('partner', {})}><${Icon} n="plus" s=${15} />إضافة شريك رأسمالي</button>${editSplit ? null : html`<button className="btn sm" onClick=${() => setEditSplit(true)}><${Icon} n="edit" s=${15} />تعديل النسب</button>`}<button className="btn primary sm" disabled=${!dirty || splitBad} onClick=${save}>حفظ</button>`}>
          <${Callout} kind="info">أي تغيير في النسب يُطبَّق على التوزيعات الجديدة فقط. التوزيعات المعتمدة سابقاً محفوظة بنسبها التاريخية ولا تتغير.<//>
          <div className="stack" style=${{ marginTop: 12 }}>
            <div className="row" style=${{ flexWrap: 'nowrap' }}><span style=${{ flex: 1 }} className="small">نسبة الشريك التشغيلي (${(s.partners.find((p) => p.role === 'operating') || { name: 'غير مسجل' }).name})</span><input type="number" aria-label="حصة الشريك التشغيلي" disabled=${!editSplit} value=${f.operatingPct} onInput=${(e) => up(['operatingPct'], Number(e.target.value))} style=${inp} /><span className="small">% من الإجمالي</span></div>
            <div className="kv small"><span>حصة الشركاء الرأسماليين مجتمعين</span><span className="num strong">${G.r2(100 - f.operatingPct)}%</span></div>
            <div className="small muted">تُقسم حصة الرأسماليين بينهم كالتالي (المجموع يجب أن يساوي 100%):</div>
            ${capPs.map((p) => html`<div key=${p.id} className="row" style=${{ flexWrap: 'nowrap' }}><span style=${{ flex: 1 }} className="small">${p.name}</span><input type="number" aria-label=${'نسبة ' + p.name} disabled=${!editSplit} value=${f.capitalSplit[p.id]} onInput=${(e) => up(['capitalSplit', p.id], Number(e.target.value))} style=${Object.assign({}, inp, { borderColor: Math.abs(splitTot - 100) > 0.001 ? 'var(--err)' : 'var(--line-2)' })} /><span className="small">% من حصتهم (فعلياً ${G.r2((100 - f.operatingPct) * (f.capitalSplit[p.id] || 0) / 100)}%)</span></div>`)}
            <div className=${'small ' + (splitBad ? '' : 'muted')} style=${{ color: splitBad ? 'var(--err)' : '' }} data-split-check="1">المجموع ${splitTot}% ${Math.abs(splitTot - 100) > 0.001 ? '— يجب أن يساوي 100% قبل الحفظ' : '— صحيح'}</div>
          </div>
        <//>
        <${Panel} title=${'معاينة الأثر على الفترة القادمة (' + pFrom + ' إلى اليوم) بالنسب المعروضة'}>
          ${preview.errors.slice(0, 3).map((e, i) => html`<div key=${i} style=${{ marginBottom: 6 }}><${Callout} kind="err">${e}<//></div>`)}
          <div className="grid g2">
            <div className="calc-box">${preview.stages.map((st) => html`<div key=${st.key} className=${'kv' + (st.kind === 'total' ? ' strong' : '')}><span>${st.label}</span><${M} v=${st.value} /></div>`)}</div>
            <div className="calc-box">${preview.shares.map((sh) => html`<div key=${sh.partnerId} className="kv"><span>${pName(s, sh.partnerId)} (${sh.effective}%)</span><${M} v=${sh.amount} /></div>`)}</div>
          </div>
        <//>
        <${Panel} title="تعريفات أنواع مساهمات الشركاء">
          <div className="grid g2">${Object.keys(G.CONTRIB_TYPES).map((k) => html`<${Field} key=${k} label=${G.CONTRIB_TYPES[k]} id=${'cd-' + k}><textarea id=${'cd-' + k} value=${f.contribDefs[k]} onInput=${(e) => up(['contribDefs', k], e.target.value)} style=${{ minHeight: 52 }}></textarea><//>`)}</div>
        <//>
      </div>` : null}

      ${tab === 'reserves' ? html`<div className="stack" style=${{ gap: 14 }}>
        <div className="tbl-wrap"><table className="tbl"><thead><tr><th>المخصص</th><th>النسبة</th><th>أساس الاحتساب</th><th className="n">الرصيد الحالي</th><th className="n">الهدف المالي</th><th></th></tr></thead><tbody>
          ${Object.keys(G.RESERVES).map((k) => { const ru = f.reserveRules[k]; const b = rb.find((x) => x.key === k) || {}; return html`<tr key=${k}>
            <td data-label="المخصص"><div className="strong">${G.RESERVES[k]}</div>${b.justification ? html`<div className="sub">${b.justification}</div>` : null}</td>
            <td data-label="النسبة">${ru ? html`<span className="row" style=${{ flexWrap: 'nowrap', gap: 4 }}><input type="number" min="0" max="100" step="0.5" aria-label=${'نسبة ' + G.RESERVES[k]} value=${ru.pct == null ? '' : ru.pct} placeholder="غير محددة" onInput=${(e) => up(['reserveRules', k, 'pct'], e.target.value === '' ? null : Number(e.target.value))} style=${Object.assign({}, inp, { borderColor: ru.pct == null ? 'var(--warn)' : 'var(--line-2)' })} /><span className="small">%</span></span>` : html`<span className="small muted">لا يُكوَّن تلقائياً — بحركة يدوية</span>`}</td>
            <td data-label="أساس الاحتساب">${ru ? html`<select aria-label=${'أساس احتساب ' + G.RESERVES[k]} value=${ru.base} onChange=${(e) => up(['reserveRules', k, 'base'], e.target.value)} style=${{ padding: '6px', border: '1px solid var(--line-2)', borderRadius: 7, fontSize: 12.5 }}><option value="afterLoss">الربح بعد الخسائر المرحلة</option><option value="op">الربح التشغيلي للفترة</option></select>` : html`<span className="small muted">—</span>`}</td>
            <td className="n" data-label="الرصيد الحالي"><${M} v=${b.balance || 0} /></td>
            <td className="n" data-label="الهدف المالي">${b.target ? html`<${M} v=${b.target} />` : html`<span className="sub">غير محدد</span>`}</td>
            <td><button className="btn ghost sm" onClick=${() => setResEdit({ key: k, target: b.target || 0, justification: b.justification || '' })}>الهدف والمبرر</button></td>
          </tr>`; })}
        </tbody></table></div>
        ${f.reserveRules.renewals.pct == null ? html`<${Callout} kind="warn">نسبة مخصص الصيانة والتجديدات غير محددة. لن يُعتمد أي توزيع حتى تحددها (يمكن إدخال صفر صراحةً إن قررت عدم تكوينه).<//>` : html`<${Callout} kind="info">نسبة مخصص الصيانة والتجديدات (${f.reserveRules.renewals.pct}% ${f.reserveRules.renewals.base === 'op' ? 'من الربح التشغيلي' : 'من الربح بعد الخسائر'}) نسبة أولية قابلة للمراجعة بعد 3 أشهر بناءً على مصروفات الصيانة الفعلية${f.reserveRules.renewals.setOn ? ' — موعد المراجعة المقترح ' + sd(G.addDays(f.reserveRules.renewals.setOn, 91)) : ''}. مصروفات صيانة المركبات المعتمدة حتى الآن: ${money(G.sum(s.expenses.filter((e) => e.status === 'approved' && e.category === 'صيانة المركبات'), (e) => G.expenseCalc(s, e).cost))} ر.س.<//>`}
        <label className="check"><input type="checkbox" checked=${f.reservesBackedByCash} onChange=${(e) => up(['reservesBackedByCash'], e.target.checked)} /><span>اعتبار المخصصات محجوزة من النقد عند حساب النقد المتاح والسيولة القابلة للتوزيع</span></label>
        <div className="note">كل مخصص يُحسب على أساسه المحدد، وتُجمع <b>المبالغ</b> الناتجة لا النسب، ولا يجوز أن يتجاوز مجموعها الربح المتاح. حركات المخصصات (التكوين والاستخدام) تُسجَّل من «الأرباح والتوزيعات ← المخصصات والاحتياطيات».</div>
      </div>` : null}

      ${tab === 'accounts' ? html`<div className="grid g2">
        <${Panel} title="الحسابات النقدية والبنكية" actions=${html`<button className="btn sm" onClick=${() => openModal('account', {})}><${Icon} n="plus" s=${15} />حساب جديد</button>`}>
          ${G.accountBalances(s).map((a) => html`<div key=${a.id} className="kv small"><span>${a.name} (${G.ACCOUNT_TYPES[a.type]})</span><${M} v=${a.balance} /></div>`)}
          <div className="formula">الرصيد محسوب من الرصيد الافتتاحي والحركات ولا يُعدَّل يدوياً. الحركات والتحويلات من «الحسابات النقدية والبنكية».</div>
        <//>
        <${Panel} title="تصنيفات المصروفات">
          <div className="row" style=${{ gap: 6 }}>${s.settings.categories.map((c) => html`<${Badge} key=${c} c="gray" plain>${c}<//>`)}</div>
          <div className="row" style=${{ marginTop: 10 }}><input value=${cat} onInput=${(e) => setCat(e.target.value)} placeholder="تصنيف جديد" aria-label="تصنيف جديد" style=${{ flex: 1, padding: '7px 10px', border: '1px solid var(--line-2)', borderRadius: 8 }} /><button className="btn sm" onClick=${() => { if (act('addCategory', { name: cat }).ok) setCat(''); }}>إضافة</button></div>
        <//>
      </div>` : null}

      ${tab === 'limits' ? html`<div className="grid g2">
        <${Panel} title="الحدود">
          <div className="form">
            <${Field} label="حد الأمان النقدي قبل التوزيع (ر.س)" id="st-a6" f="cashSafetyAmount" full hint="مبلغ يبقى في الحسابات دائماً ولا يدخل في الأرباح القابلة للتوزيع."><input id="st-a6" type="number" min="0" step="0.01" value=${f.cashSafetyAmount == null ? 10000 : f.cashSafetyAmount} onInput=${(e) => up(['cashSafetyAmount'], e.target.value === '' ? '' : Number(e.target.value))} /><//>
            <div className="full calc-box">${sugg.ok ? html`<div className="kv"><span>الحد المقترح تلقائياً</span><${M} v=${sugg.value} /></div><div className="small muted">= متوسط المصروفات النقدية الشهرية <span className="num">${money(sugg.monthly)}</span> ÷ 2 (آخر ${sugg.days} يوماً). قيمة إرشادية قابلة للتعديل منك.</div><div className="row" style=${{ marginTop: 6 }}><button type="button" className="btn sm" onClick=${() => up(['cashSafetyAmount'], sugg.value)}>استخدام المقترح</button></div>` : html`<div className="small">الحد المقترح غير متاح: ${sugg.reason}</div>`}</div>
            <${Field} label="حد إلزامية المستند (ر.س)" id="st-a7" f="docRequiredAbove" full hint=${'المبالغ التي تبلغ ' + money(f.docRequiredAbove == null ? 1000 : f.docRequiredAbove) + ' ريال أو أكثر تتطلب رقم فاتورة أو حوالة أو صورة مستند.'}><input id="st-a7" type="number" min="0" step="0.01" value=${f.docRequiredAbove == null ? 1000 : f.docRequiredAbove} onInput=${(e) => up(['docRequiredAbove'], e.target.value === '' ? '' : Number(e.target.value))} /><//>
            <${Field} label="أفق الالتزامات قبل التوزيع (يوم)" id="st-a5" full hint="الالتزامات المجدولة وقروض الشركاء المستحقة خلال هذا الأفق تُخصم من السيولة القابلة للتوزيع."><input id="st-a5" type="number" value=${f.liabilityHorizon} onInput=${(e) => up(['liabilityHorizon'], Number(e.target.value))} /><//>
          </div>
        <//>
        <${Panel} title="التنبيهات">
          <div className="form">
            <${Field} label="عدد أيام التنبيه قبل الاستحقاق" id="st-a1"><input id="st-a1" type="number" value=${f.alerts.dueSoonDays} onInput=${(e) => up(['alerts', 'dueSoonDays'], Number(e.target.value))} /><//>
            <${Field} label="حد انخفاض أيام الأمان النقدي" id="st-a2"><input id="st-a2" type="number" value=${f.alerts.lowRunwayDays} onInput=${(e) => up(['alerts', 'lowRunwayDays'], Number(e.target.value))} /><//>
            <${Field} label="تنبيه الزيت قبل (كم)" id="st-a3"><input id="st-a3" type="number" value=${f.alerts.oilWarnKm} onInput=${(e) => up(['alerts', 'oilWarnKm'], Number(e.target.value))} /><//>
            <${Field} label="فترة متوسط المصروفات (يوم)" id="st-a4"><input id="st-a4" type="number" value=${f.runwayWindow} onInput=${(e) => up(['runwayWindow'], Number(e.target.value))} /><//>
          </div>
        <//>
      </div>` : null}

      ${tab === 'data' ? html`<div className="stack" style=${{ gap: 16 }}>
        <${GoLivePanel} />
        <${DataImport} />
        ${mgr && !(s.meta && s.meta.demo === false) ? html`<${Panel} title="إعادة ضبط البيانات التجريبية">
          <${Callout} kind="err">تحذير: إعادة الضبط تحذف كل ما أدخلته في هذا المتصفح وتعيد البيانات التجريبية الأصلية، ولا يمكن التراجع. صدّر نسخة احتياطية أولاً.<//>
          <div className="row" style=${{ marginTop: 10 }}><button className="btn danger" onClick=${resetDemo}><${Icon} n="reset" s=${15} />إعادة البيانات التجريبية</button></div>
        <//>` : null}
      </div>` : null}
      </div>
    </div>
    ${resEdit ? html`<${Modal} title=${'هدف ' + G.RESERVES[resEdit.key]} onClose=${() => setResEdit(null)} footer=${html`<button className="btn primary" onClick=${() => { if (act('saveReserveCfg', resEdit).ok) setResEdit(null); }}>حفظ</button><button className="btn" onClick=${() => setResEdit(null)}>إلغاء</button>`}>
      <div className="form"><${Field} label="الهدف المالي" id="rs-t2"><${MoneyIn} id="rs-t2" value=${resEdit.target} onChange=${(v) => setResEdit(Object.assign({}, resEdit, { target: v }))} /><//><${Field} label="المبرر" id="rs-j2" full><textarea id="rs-j2" value=${resEdit.justification} onInput=${(e) => setResEdit(Object.assign({}, resEdit, { justification: e.target.value }))}></textarea><//></div>
    <//>` : null}
  <//>`;
}