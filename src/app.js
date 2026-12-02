/* ============================================================
   GRID X — بوابة الفني الميداني + هيكل التطبيق
   ============================================================ */
const ROLES = { manager: 'المدير العام', accountant: 'المحاسب', partner: 'لوحة الشركاء', technician: 'الفني الميداني' };
const ROLE_L = Object.assign({ system: 'النظام', test: 'اختبار' }, ROLES);
const PERMS = {
  manager: { edit: 1, approveContrib: 1, approveDist: 1, settings: 1, approveExpense: 1, capitalReturn: 1 },
  accountant: { edit: 1, approveExpense: 1 },
  partner: {}, technician: {}
};
/* القائمة الجانبية: 6 مجموعات، وتحت كل مجموعة صفحاتها.
   مفاتيح الصفحات (الروابط) لم تتغير، فتبقى أزرار «فتح» في التنبيهات ونوافذ المصدر تعمل كما هي.
   [المفتاح، الاسم، المكوّن، الأدوار، المجموعة، خصائص ثابتة للصفحة] */
const GROUPS = [
  ['home', 'الرئيسية', 'dashboard'], ['ops', 'التشغيل', 'projects'], ['money', 'المال اليومي', 'wallet'],
  ['partnersG', 'الشركاء والالتزامات', 'partners'], ['reportsG', 'التقارير', 'reports'], ['settingsG', 'الإعدادات', 'settings']
];
const R_M = ['manager'], R_MA = ['manager', 'accountant'], R_MAP = ['manager', 'accountant', 'partner'];
const NAV = [
  ['dashboard', 'لوحة صاحب العمل', Dashboard, R_MAP, 'home', { forceMode: 'owner' }],
  ['alerts', 'كل التنبيهات', Alerts, R_MA, 'home'],
  ['projects', 'المشاريع والمهام', Projects, R_MA, 'ops'],
  ['faults', 'الأعطال والطوارئ', Projects, R_MA, 'ops', { focus: 'tab:faults' }],
  ['technicians', 'الفنيون والموارد البشرية', Technicians, R_MA, 'ops'],
  ['vehicles', 'المركبة والصيانة', Vehicles, R_MA, 'ops'],
  ['extracts', 'المستخلصات والتحصيلات', Extracts, R_MA, 'money'],
  ['expenses', 'المصروفات والفواتير', Expenses, R_MA, 'money'],
  ['accounts', 'الحسابات النقدية والبنكية', Accounts, R_MA, 'money'],
  ['partners', 'الشركاء والمساهمات', Partners, R_MAP, 'partnersG'],
  ['loans', 'القروض والسلف', PartnerLoans, R_MAP, 'partnersG'],
  ['liabilities', 'الالتزامات والمستحقات', Liabilities, R_MAP, 'partnersG'],
  ['distributions', 'الأرباح والتوزيعات', Distributions, R_MAP, 'partnersG'],
  ['reports', 'التقارير الأساسية', Reports, R_MAP, 'reportsG'],
  // v26 (المرحلة صفر): التحليل المالي للإدارة — قراءة فقط
  ['analytics', 'التحليل المالي للإدارة', Analytics, R_MA, 'reportsG'],
  ['review', 'مراجعة وفحص', Reports, R_MA, 'reportsG', { focus: 'cat:review' }],
  ['tools', 'أدوات متقدمة', Reports, R_MA, 'reportsG', { focus: 'cat:tools' }],
  // روابط قديمة تبقى تعمل (من التنبيهات ونوافذ المصدر) لكنها لا تظهر في القائمة: تفتح المكان الجديد داخل التقارير
  ['acceptance', 'اختبار القبول السريع', Reports, R_MA, 'reportsG', { focus: 'acceptance' }, true],
  ['health', 'فحص سلامة المنصة', Reports, R_MA, 'reportsG', { focus: 'health' }, true],
  ['advanced', 'عرض متقدم', Reports, R_MA, 'reportsG', { focus: 'tool:advanced' }, true],
  ['settings', 'الإعدادات', Settings, R_M, 'settingsG'],
  ['data', 'البيانات: استيراد ونسخ احتياطي', Settings, R_MA, 'settingsG', { focus: 'tab:data' }]
];
/* v25 (2 ديسمبر 2026): قائمة جانبية مسطحة بمستوى واحد بدل المجموعات والصفحات الفرعية.
   الصفحات ومفاتيحها وصلاحياتها في NAV كما هي؛ هذا ترتيب عرض فقط. الأعطال والمراجعة والأدوات والتنبيهات
   تبقى روابط تعمل وتفتح داخل صفحتها الأم (المشاريع، التقارير، اللوحة). */
const SIDE = [
  [null, ['dashboard']],
  ['العمليات', ['projects', 'extracts', 'expenses', 'accounts']],
  ['الشركاء', ['partners', 'loans', 'liabilities', 'distributions']],
  ['الموارد', ['technicians', 'vehicles']],
  [null, ['analytics', 'reports', 'settings', 'data']]
];
const SHORT = { dashboard: 'لوحة التحكم', projects: 'المشاريع والمهام', extracts: 'المستخلصات', expenses: 'المصروفات', accounts: 'الحسابات', partners: 'الشركاء', loans: 'القروض والسلف', liabilities: 'الالتزامات', distributions: 'الأرباح والتوزيعات', technicians: 'العمالة', vehicles: 'المركبة', analytics: 'التحليل المالي', reports: 'التقارير', settings: 'الإعدادات', data: 'البيانات' };
const SIDE_IC = { dashboard: 'dashboard', projects: 'projects', extracts: 'extracts', expenses: 'expenses', accounts: 'wallet', partners: 'partners', loans: 'transfer', liabilities: 'liabilities', distributions: 'distributions', technicians: 'technicians', vehicles: 'vehicles', analytics: 'distributions', reports: 'reports', settings: 'settings', data: 'copy' };
const SIDE_OF = { alerts: 'dashboard', faults: 'projects', review: 'reports', tools: 'reports', acceptance: 'reports', health: 'reports', advanced: 'reports', data: 'settings' };
// عناصر القائمة لكل دور: «البيانات» تظهر وحدها للمحاسب لأن الإعدادات للمدير فقط وتضمّها
function sideFor(role) {
  const ok = (k) => NAV.some((n) => n[0] === k && n[3].includes(role));
  return SIDE.map(([sec, keys]) => [sec, keys.filter((k) => ok(k) && !(k === 'data' && ok('settings')))]).filter((x) => x[1].length);
}
const sideActive = (page, role) => { const items = [].concat(...sideFor(role).map((x) => x[1])); if (items.includes(page)) return page; const p = SIDE_OF[page]; return p && items.includes(p) ? p : SIDE_OF[p] || p; };
const navFor = (role) => NAV.filter((n) => n[3].includes(role) && !n[6]);
const routeFor = (role) => NAV.filter((n) => n[3].includes(role));
const groupOf = (k) => (NAV.find((n) => n[0] === k) || [])[4];
// نسخة للقراءة فقط تستخدمها اختبارات الواجهة للتحقق من الوصول إلى كل الصفحات
window.GXNav = { groups: GROUPS.map((g) => g.slice()), pagesFor: (role) => navFor(role).map((n) => [n[0], n[1], n[4]]), sideFor: (role) => sideFor(role).map((x) => [x[0], x[1].slice()]) };

/* ======================= بوابة الفني الميداني ======================= */
function TechPortal() {
  const { state: s, act, setRole } = useApp();
  const [tid, setTid] = useState(() => { try { return localStorage.getItem('gridx.tech') || 'T1'; } catch (e) { return 'T1'; } });
  const [view, setView] = useState('home');
  const [done, setDone] = useState(null);
  useEffect(() => { try { localStorage.setItem('gridx.tech', tid); } catch (e) {} }, [tid]);
  const me = s.technicians.find((t) => t.id === tid) || s.technicians[0];
  if (!me) return html`<div className="tech-wrap"><div className="phone"><div className="tech-top"><div className="row" style=${{ justifyContent: 'space-between' }}><div className="row" style=${{ gap: 8, direction: 'ltr' }}><${BrandMark} s=${30} mono=${true} /><span className="wordmark">GRIDX</span></div><select aria-label="الدور" value="technician" onChange=${(e) => setRole(e.target.value)}>${Object.entries(ROLES).map(([k, l]) => html`<option key=${k} value=${k}>${l}</option>`)}</select></div></div><div className="tech-body"><div className="tcard"><${Empty} title="لا يوجد فنيون مسجلون">أضف الفنيين من صفحة «الفنيون والموارد البشرية» أو من استيراد البيانات، ثم عد إلى هذه البوابة.<//></div></div></div></div>`;
  const myTasks = s.tasks.filter((k) => k.assignee === me.id && k.status !== 'done').sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : 1);
  const cur = myTasks.find((k) => k.status === 'progress') || myTasks[0];
  const vs = G.vehicleState(s);
  const reqs = s.expenses.filter((e) => e.submittedBy === me.id).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8);
  const custody = G.accountBalances(s).find((a) => a.type === 'custody');
  const finish = (msg) => { setDone(msg); setView('home'); };
  const head = html`<div className="tech-top"><span style=${{ color: '#fff' }}><${Watermark} /></span>
    <div className="row" style=${{ justifyContent: 'space-between' }}>
      <div className="row" style=${{ gap: 8, direction: 'ltr' }}><${BrandMark} s=${30} mono=${true} /><span className="wordmark">GRIDX</span></div>
      <select aria-label="الدور" value="technician" onChange=${(e) => setRole(e.target.value)}>${Object.entries(ROLES).map(([k, l]) => html`<option key=${k} value=${k}>${l}</option>`)}</select>
    </div>
    <div style=${{ marginTop: 14, fontSize: 13, opacity: .85 }}>مرحباً</div>
    <div className="row" style=${{ justifyContent: 'space-between' }}><h1 style=${{ fontSize: 19, fontWeight: 600, margin: 0, lineHeight: 1.4 }}>${me.name}</h1>
      <select aria-label="الفني" value=${tid} onChange=${(e) => setTid(e.target.value)}>${s.technicians.map((t) => html`<option key=${t.id} value=${t.id}>${t.name.split(' ')[0]}</option>`)}</select></div>
    <div style=${{ fontSize: 12.5, opacity: .85 }}>${me.title} · نموذج تجريبي</div>
  </div>`;
  let body;
  if (view === 'fuel') body = html`<${TechFuel} me=${me} cur=${cur} vs=${vs} onDone=${finish} onBack=${() => setView('home')} />`;
  else if (view === 'expense') body = html`<${TechExpense} me=${me} cur=${cur} onDone=${finish} onBack=${() => setView('home')} />`;
  else if (view === 'fault') body = html`<${TechFault} me=${me} cur=${cur} onDone=${finish} onBack=${() => setView('home')} />`;
  else if (view === 'tasks') body = html`<${TechTasks} me=${me} onBack=${() => setView('home')} />`;
  else body = html`<${Fragment}>
    ${done ? html`<div className="callout ok" role="status"><${Icon} n="check" s=${16} /><div style=${{ flex: 1 }}>${done}</div><button className="link small" onClick=${() => setDone(null)}>إخفاء</button></div>` : null}
    <div className="tcard">
      <div className="xs muted">المهمة الحالية</div>
      ${cur ? html`<div className="strong" style=${{ fontSize: 15, marginTop: 2 }}>${cur.title}</div><div className="small muted">${prName(s, cur.projectId)}</div><div className="row" style=${{ marginTop: 8 }}><${Badge} c=${TASK_ST[cur.status][0]}>${TASK_ST[cur.status][1]}<//>${cur.due ? html`<span className="small num muted">الموعد ${cur.due}</span>` : null}</div>` : html`<div className="small muted" style=${{ marginTop: 4 }}>لا توجد مهام مسندة حالياً.</div>`}
    </div>
    <div className="tcard">
      <div className="row" style=${{ justifyContent: 'space-between' }}><span className="xs muted">حالة المركبة</span><span className="xs muted">${s.vehicle.plate}</span></div>
      <div className="tgrid" style=${{ marginTop: 6 }}>
        <div><div className="xs muted">العداد</div><div className="num strong">${nf0.format(vs.odometer)} كم</div></div>
        <div><div className="xs muted">تغيير الزيت</div><div className="num strong" style=${{ color: vs.kmToOil < 1000 ? 'var(--warn)' : '' }}>${vs.kmToOil < 0 ? 'متجاوز' : 'بعد ' + nf0.format(vs.kmToOil) + ' كم'}</div></div>
        <div><div className="xs muted">رصيد العهدة</div><div className="num strong">${money(custody ? custody.balance : 0)}</div></div>
        <div><div className="xs muted">الفحص الدوري</div><div className="num strong">${s.vehicle.inspectionExpiry ? daysLabel(G.daysBetween(today(), s.vehicle.inspectionExpiry)) : '—'}</div></div>
      </div>
    </div>
    <div className="tgrid">
      <button className="tbtn" onClick=${() => setView('fuel')}><span className="ti"><${Icon} n="fuel" s=${20} /></span>تسجيل وقود<small>المبلغ والعداد والصورة</small></button>
      <button className="tbtn teal" onClick=${() => setView('expense')}><span className="ti"><${Icon} n="expenses" s=${20} /></span>تسجيل مصروف<small>مصروف ميداني مسموح</small></button>
      <button className="tbtn err" onClick=${() => setView('fault')}><span className="ti"><${Icon} n="zap" s=${20} /></span>الإبلاغ عن عطل<small>انقطاع أو تلف في الشبكة</small></button>
      <button className="tbtn" onClick=${() => setView('tasks')}><span className="ti"><${Icon} n="list" s=${20} /></span>عرض المهام<small>${myTasks.length} مهمة مفتوحة</small></button>
    </div>
    <div className="tcard">
      <div className="strong small" style=${{ marginBottom: 4 }}>طلباتي المرسلة</div>
      ${reqs.length ? reqs.map((e) => { const c = G.expenseCalc(s, e); return html`<div key=${e.id} className="req-item"><div style=${{ flex: 1, minWidth: 0 }}><div>${e.category === 'الوقود' ? 'وقود' : e.desc}</div><div className="xs muted num">${e.no} · ${e.date}</div></div><div style=${{ textAlign: 'left' }}><div className="num strong">${money(c.total)}</div><${Badge} c=${e.status === 'approved' ? 'ok' : e.status === 'pending' ? 'warn' : 'err'}>${e.status === 'approved' ? 'معتمد' : e.status === 'pending' ? 'قيد المراجعة' : e.status === 'rejected' ? 'مرفوض' : 'ملغى'}<//></div></div>`; }) : html`<div className="small muted">لا توجد طلبات.</div>`}
    </div>`;
  return html`<div className="tech-wrap"><div className="phone">${head}<div className="tech-body">${body}</div></div></div>`;
}
const TechBack = ({ onBack, title }) => html`<div className="row" style=${{ marginTop: 6 }}><button className="icon-btn" onClick=${onBack} aria-label="رجوع"><${Icon} n="back" s=${16} /></button><h2 style=${{ margin: 0, fontSize: 17 }}>${title}</h2></div>`;
function TechFuel({ me, cur, vs, onDone, onBack }) {
  const { state: s, act } = useApp();
  const now = new Date();
  const [f, set] = useForm({ total: '', liters: '', odometer: '', date: today(), time: String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'), projectId: cur ? cur.projectId : '', notes: '', receipt: null });
  const [err, setErr] = useState(null);
  const dist = f.odometer ? Number(f.odometer) - vs.odometer : null;
  const submit = () => {
    setErr(null);
    if (!(Number(f.total) > 0)) return setErr('أدخل مبلغ التعبئة.');
    if (!(Number(f.liters) > 0)) return setErr('أدخل كمية الوقود باللتر.');
    if (!(Number(f.odometer) > 0)) return setErr('أدخل قراءة العداد.');
    const total = G.r2(f.total), amount = G.r2(total / 1.15);
    const r = act('saveExpense', { date: f.date, category: 'الوقود', projectId: f.projectId, vendor: 'محطة وقود', desc: 'تعبئة وقود — المركبة (طلب ميداني)', amount, vat: G.r2(total - amount), odometer: f.odometer, liters: f.liters, status: 'pending', submittedBy: me.id, pendingPayment: defAcc(s, 'custody') ? { accountId: defAcc(s, 'custody') } : null, receipt: f.receipt, notes: 'الوقت ' + f.time + (f.notes ? ' — ' + f.notes : ''), docRef: f.receipt ? 'صورة مرفقة' : '' }, { quiet: true });
    if (r.ok) onDone(r.msg); else setErr(r.error);
  };
  return html`<div className="stack tech-form" style=${{ gap: 12 }}>
    <${TechBack} onBack=${onBack} title="تسجيل وقود" />
    ${err ? html`<${Callout} kind="err">${err}<//>` : null}
    <div className="tcard stack">
      <${Field} label="المبلغ الإجمالي (شامل الضريبة)" req id="tf-t"><${MoneyIn} id="tf-t" value=${f.total} onChange=${set('total')} /><//>
      <${Field} label="كمية الوقود (لتر)" req id="tf-l"><input id="tf-l" type="number" inputMode="decimal" step="0.1" value=${f.liters} onInput=${set('liters')} /><//>
      <${Field} label="قراءة العداد (كم)" req id="tf-o" hint=${'آخر قراءة مسجلة ' + nf0.format(vs.odometer) + ' كم' + (dist != null && dist >= 0 ? ' · المسافة ' + nf0.format(dist) + ' كم' : '')} err=${dist != null && dist < 0 ? 'القراءة أقل من آخر قراءة مسجلة' : null}><input id="tf-o" type="number" inputMode="numeric" value=${f.odometer} onInput=${set('odometer')} /><//>
      <div className="tgrid"><${Field} label="التاريخ" id="tf-d"><input id="tf-d" type="date" value=${f.date} onInput=${set('date')} /><//><${Field} label="الوقت" id="tf-tm"><input id="tf-tm" type="time" value=${f.time} onInput=${set('time')} /><//></div>
      <${Field} label="المشروع" id="tf-p"><${Sel} id="tf-p" value=${f.projectId} onChange=${set('projectId')} options=${s.projects.map((p) => [p.id, p.code + ' — ' + p.name])} /><//>
      <${Field} label="ملاحظات" id="tf-n"><input id="tf-n" value=${f.notes} onInput=${set('notes')} /><//>
      <${Upload} value=${f.receipt} onChange=${set('receipt')} label="تصوير الفاتورة" capture id="tf-up" />
    </div>
    <button className="btn primary" onClick=${submit}>إرسال للمراجعة</button>
    <div className="xs muted">يُرسل الطلب للمحاسب بحالة «قيد المراجعة» ولا يُخصم من العهدة إلا بعد الاعتماد.</div>
  </div>`;
}
function TechExpense({ me, cur, onDone, onBack }) {
  const { state: s, act } = useApp();
  const allowed = ['مستلزمات التشغيل', 'الأدوات والمعدات', 'صيانة المركبات', 'مصروفات أخرى'];
  const [f, set] = useForm({ category: allowed[0], total: '', withVat: true, desc: '', projectId: cur ? cur.projectId : '', date: today(), receipt: null });
  const [err, setErr] = useState(null);
  const submit = () => {
    setErr(null);
    if (!(Number(f.total) > 0)) return setErr('أدخل المبلغ.');
    if (!f.desc.trim()) return setErr('اكتب وصفاً مختصراً للمصروف.');
    const total = G.r2(f.total), amount = f.withVat ? G.r2(total / 1.15) : total;
    const r = act('saveExpense', { date: f.date, category: f.category, projectId: f.projectId, vendor: 'مشتريات ميدانية', desc: f.desc, amount, vat: G.r2(total - amount), status: 'pending', submittedBy: me.id, pendingPayment: defAcc(s, 'custody') ? { accountId: defAcc(s, 'custody') } : null, receipt: f.receipt, docRef: f.receipt ? 'صورة مرفقة' : '' }, { quiet: true });
    if (r.ok) onDone(r.msg); else setErr(r.error);
  };
  return html`<div className="stack tech-form" style=${{ gap: 12 }}>
    <${TechBack} onBack=${onBack} title="تسجيل مصروف ميداني" />
    ${err ? html`<${Callout} kind="err">${err}<//>` : null}
    <div className="tcard stack">
      <${Field} label="نوع المصروف" req id="te-c"><${Sel} id="te-c" value=${f.category} onChange=${set('category')} placeholder=${false} options=${allowed} /><//>
      <${Field} label="المبلغ الإجمالي" req id="te-t"><${MoneyIn} id="te-t" value=${f.total} onChange=${set('total')} /><//>
      <label className="check"><input type="checkbox" checked=${f.withVat} onChange=${set('withVat')} /><span>الفاتورة تتضمن ضريبة القيمة المضافة 15%</span></label>
      <${Field} label="الوصف" req id="te-d"><input id="te-d" value=${f.desc} onInput=${set('desc')} placeholder="مثال: شريط عازل وأربطة كابلات" /><//>
      <${Field} label="المشروع" id="te-p"><${Sel} id="te-p" value=${f.projectId} onChange=${set('projectId')} options=${s.projects.map((p) => [p.id, p.code + ' — ' + p.name])} /><//>
      <${Field} label="التاريخ" id="te-dt"><input id="te-dt" type="date" value=${f.date} onInput=${set('date')} /><//>
      <${Upload} value=${f.receipt} onChange=${set('receipt')} label="تصوير الفاتورة" capture id="te-up" />
    </div>
    <button className="btn primary" onClick=${submit}>إرسال للمراجعة</button>
  </div>`;
}
function TechFault({ me, cur, onDone, onBack }) {
  const { state: s, act } = useApp();
  const [f, set] = useForm({ projectId: cur ? cur.projectId : (s.projects[0] || {}).id, title: '', location: '', priority: 'high', photo: null });
  const [err, setErr] = useState(null);
  const submit = () => { const r = act('saveTask', { projectId: f.projectId, title: f.title, location: f.location, priority: f.priority, type: 'fault', assignee: me.id, reportedBy: me.id, due: today(), photo: f.photo }, { quiet: true }); if (r.ok) onDone(r.msg); else setErr(r.error); };
  return html`<div className="stack tech-form" style=${{ gap: 12 }}>
    <${TechBack} onBack=${onBack} title="الإبلاغ عن عطل" />
    ${err ? html`<${Callout} kind="err">${err}<//>` : null}
    <div className="tcard stack">
      <${Field} label="وصف العطل" req id="tx-t"><input id="tx-t" value=${f.title} onInput=${set('title')} placeholder="مثال: احتراق فيوز محول — حي المحمدية" /><//>
      <${Field} label="الموقع" id="tx-l"><input id="tx-l" value=${f.location} onInput=${set('location')} /><//>
      <${Field} label="المشروع" req id="tx-p"><${Sel} id="tx-p" value=${f.projectId} onChange=${set('projectId')} options=${s.projects.map((p) => [p.id, p.code + ' — ' + p.name])} /><//>
      <${Field} label="الأولوية" id="tx-pr"><${Sel} id="tx-pr" value=${f.priority} onChange=${set('priority')} placeholder=${false} options=${[['high', 'عاجل — انقطاع أو خطر'], ['normal', 'عادي']]} /><//>
      <${Upload} value=${f.photo} onChange=${set('photo')} label="صورة الموقع" capture id="tx-up" />
    </div>
    <button className="btn primary" onClick=${submit} style=${{ background: 'var(--err)', borderColor: 'var(--err)' }}>إرسال البلاغ</button>
  </div>`;
}
function TechTasks({ me, onBack }) {
  const { state: s, act } = useApp();
  const tasks = s.tasks.filter((k) => k.assignee === me.id).sort((a, b) => (a.status === 'done') - (b.status === 'done') || ((a.due || '') < (b.due || '') ? -1 : 1));
  return html`<div className="stack" style=${{ gap: 12 }}>
    <${TechBack} onBack=${onBack} title="مهامي" />
    ${tasks.map((k) => html`<div key=${k.id} className="tcard">
      <div className="row" style=${{ justifyContent: 'space-between' }}><span className="xs muted num">${k.no}</span><${Badge} c=${TASK_ST[k.status][0]}>${TASK_ST[k.status][1]}<//></div>
      <div className="strong" style=${{ marginTop: 4 }}>${k.title}</div>
      <div className="small muted">${prName(s, k.projectId)}${k.due ? ' · الموعد ' + k.due : ''}</div>
      ${k.status !== 'done' ? html`<div className="row" style=${{ marginTop: 10 }}>${k.status === 'open' ? html`<button className="btn sm" onClick=${() => act('setTaskStatus', { id: k.id, status: 'progress' })}>بدء التنفيذ</button>` : null}<button className="btn sm primary" onClick=${() => act('setTaskStatus', { id: k.id, status: 'done' })}>تم الإنجاز</button></div>` : null}
    </div>`)}
  </div>`;
}

/* ======================= هيكل التطبيق ======================= */
const STORE_KEY = 'gridx.state.v3';
/* مسارات تستبدل البيانات كاملة دون المرور بعمليات المحرك (التحقق النهائي 2026-10-27).
   الفحص هنا يمنع التنفيذ العرضي من دور غير مخوّل أو من زر ظاهر بالخطأ فقط. ليس حماية أمنية: الدور يختاره المستخدم،
   ومن يتحكم بالمتصفح يستطيع تجاوز الفحص أو تعديل البيانات المحفوظة مباشرة. */
const REPLACE_RULES = {
  importCommit: { roles: ['manager', 'accountant'], label: 'اعتماد الاستيراد' },
  undoImport: { roles: ['manager', 'accountant'], label: 'التراجع عن الاستيراد' },
  bankTask: { roles: ['manager', 'accountant'], label: 'إغلاق مهمة تسوية فرق البنك' },
  restore: { roles: ['manager'], label: 'الاستعادة من نسخة احتياطية' },
  restorePreFix: { roles: ['manager'], label: 'استعادة نسخة ما قبل الإصلاحات' },
  startReal: { roles: ['manager'], label: 'بدء بيانات فعلية (تفريغ)' },
  goLive: { roles: ['manager'], label: 'بدء التشغيل الفعلي' },
  resetDemo: { roles: ['manager'], label: 'إعادة ضبط البيانات التجريبية', demoOnly: true }
};
function replaceAllowed(kind, role, state) {
  const r = REPLACE_RULES[kind];
  if (!r) return 'مسار غير معروف لاستبدال البيانات.';
  if (!r.roles.includes(role)) return '«' + r.label + '» ليس من صلاحية ' + ({ manager: 'المدير العام', accountant: 'المحاسب', technician: 'الفني', partner: 'الشريك' }[role] || 'هذا الدور') + '. لم يتغير شيء.';
  if (r.demoOnly && state && state.meta && state.meta.demo === false) return '«' + r.label + '» متاح للبيانات التجريبية فقط؛ البيانات الحالية فعلية ولن تُستبدل.';
  return null;
}
if (typeof window !== 'undefined') window.GXReplace = { REPLACE_RULES, replaceAllowed };
const PRE_FIX_BACKUP = 'gridx.backup.pre-fixes';
// التدقيق النهائي 2026-10-27: البيانات المحفوظة التي تتعذر قراءتها لا يُكتب فوقها بالبيانات التجريبية بصمت.
// تُنسخ كما هي إلى مفتاح مستقل، وإن تعذّر النسخ يُمنع الحفظ كلياً حتى ينزّلها المستخدم ويقرر.
const DAMAGED_PREFIX = 'gridx.state.v3.damaged-';
// النسخة العامة (2026-10-28): تبدأ ببيانات تشغيلية فارغة — دون بيانات عرض — مع الإعدادات ودليل الحسابات والقيم الافتراضية اللازمة للمحرك.
// تُفعَّل بالعلامة window.GX_CLEAN_START في ملف النشر العام فقط؛ النسخة المحلية للاختبار تبقى بالبيانات التجريبية.
function cleanStart() {
  let s = window.GXImport.emptyState(window.GXSeed.buildSeed());
  s = G.migrate(s);
  const y = G.todayISO().slice(0, 4);
  Object.assign(s.settings, { orgName: 'GRID X | جريد اكس', fiscalYearStart: y + '-01-01', fiscalYearEnd: y + '-12-31', vatRegistered: false, vatHistory: [], operatingPct: 0, cashSafetyAmount: 0, capitalSplit: {} });
  // الحسابات النقدية يضيفها المستخدم برصيدها الافتتاحي الفعلي من «الحسابات النقدية والبنكية ← حساب جديد»
  s.meta = Object.assign({}, s.meta, { demo: false, clean: true });
  s.log = [{ id: 'LOG-0', ts: new Date().toISOString(), date: G.todayISO(), role: 'system', type: 'نظام', desc: 'بدء نسخة فارغة', amount: null, status: 'مكتمل' }];
  return s;
}
const firstState = () => (window.GX_CLEAN_START ? cleanStart() : window.GXSeed.buildSeed());
function loadInitial() {
  let raw = null;
  try { raw = localStorage.getItem(STORE_KEY); } catch (e) { return { s: firstState(), restored: false, raw: null, blocked: 'تعذّر الوصول إلى تخزين هذا المتصفح (' + (e && e.message || e) + '). لن يُحفظ أي تغيير. افتح المنصة في متصفح يسمح بالتخزين المحلي.' }; }
  try {
    if (raw) {
      const s = JSON.parse(raw);
      if (s && s.meta && s.meta.version === 3) {
        if ((s.meta.fixLevel || 0) < 6) {
          // نسخة احتياطية داخلية من البيانات والإعدادات قبل تطبيق التعديلات (تُستعاد من صفحة «استيراد ونسخ احتياطي»)
          try { if (!localStorage.getItem(PRE_FIX_BACKUP)) localStorage.setItem(PRE_FIX_BACKUP, JSON.stringify({ ts: new Date().toISOString(), state: s, level: s.meta.fixLevel || 0 })); } catch (e) {}
          return { s: G.migrate(s), restored: true, migrated: true, raw };
        }
        if ((s.meta.fixLevel || 0) < 7) {
          // الترقية 7 (E2): تثبيت حالة التسجيل الضريبي للفترات السابقة. لا تغيّر أي مبلغ؛ نسخة قبلها في مفتاح مستقل
          try { if (!localStorage.getItem(PRE_FIX_BACKUP + '-7')) localStorage.setItem(PRE_FIX_BACKUP + '-7', JSON.stringify({ ts: new Date().toISOString(), state: s, level: s.meta.fixLevel || 0 })); } catch (e) {}
          return { s: G.migrate(s), restored: true, migrated: true, raw };
        }
        return { s, restored: true, raw };
      }
      throw new Error(s && s.meta ? 'إصدار بيانات غير مدعوم (' + s.meta.version + ')' : 'بنية البيانات غير معروفة');
    }
  } catch (e) {
    if (raw) {
      const why = e && e.message || String(e);
      const key = DAMAGED_PREFIX + new Date().toISOString().replace(/[:.]/g, '-');
      let copied = false;
      try { localStorage.setItem(key, raw); copied = true; } catch (x) {}
      const damaged = { key: copied ? key : null, size: raw.length, why, raw: copied ? null : raw };
      // إن لم تُنسخ لا يُسمح بأي كتابة فوق المفتاح الأصلي
      return { s: firstState(), restored: false, raw, damaged, blocked: copied ? null : 'تعذّرت قراءة البيانات المحفوظة ولم يمكن نسخها احتياطياً لامتلاء المساحة. الحفظ متوقف حتى لا يُكتب فوقها. نزّل البيانات التالفة أولاً.', overwriteOk: copied };
    }
  }
  return { s: firstState(), restored: false, raw: null };
}
function QuickSearch({ go }) {
  const { state: s } = useApp();
  const [q, setQ] = useState(''); const [open, setOpen] = useState(false);
  const res = useMemo(() => {
    if (q.trim().length < 2) return [];
    const k = q.trim(); const out = [];
    s.extracts.forEach((x) => { if ((x.no + ' ' + prName(s, x.projectId)).includes(k)) out.push(['extracts', x.id, x.no, prName(s, x.projectId), 'مستخلص']); });
    s.expenses.forEach((e) => { if ((e.no + ' ' + e.desc + ' ' + e.vendor).includes(k)) out.push(['expenses', e.id, e.no + ' — ' + e.desc, e.vendor, 'مصروف']); });
    s.partners.forEach((p) => { if (p.name.includes(k)) out.push(['partners', p.id, p.name, p.role === 'operating' ? 'شريك تشغيلي' : 'شريك رأسمالي', 'شريك']); });
    s.projects.forEach((p) => { if ((p.code + ' ' + p.name).includes(k)) out.push(['projects', p.id, p.name, p.code, 'مشروع']); });
    s.tasks.forEach((t) => { if ((t.no + ' ' + t.title).includes(k)) out.push(['projects', t.id, t.title, t.no, 'مهمة']); });
    return out.slice(0, 12);
  }, [q, s]);
  return html`<div className="qs desk-only" onBlur=${(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
    <input type="search" value=${q} placeholder="بحث سريع: مستخلص، فاتورة، شريك، مشروع" aria-label="بحث سريع" onFocus=${() => setOpen(true)} onInput=${(e) => { setQ(e.target.value); setOpen(true); }} onKeyDown=${(e) => { if (e.key === 'Escape') setOpen(false); }} />
    <span className="ico"><${Icon} n="search" s=${15} /></span>
    ${open && q.trim().length >= 2 ? html`<div className="qs-res" role="listbox">${res.length ? res.map((r, i) => html`<button key=${i} onMouseDown=${(e) => e.preventDefault()} onClick=${() => { go(r[0], r[0] === 'projects' ? null : r[1]); setOpen(false); setQ(''); }}><${Badge} c="gray" plain>${r[4]}<//><span style=${{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>${r[2]}</span><small>${r[3]}</small></button>`) : html`<div className="small muted" style=${{ padding: 10 }}>لا نتائج لـ «${q}»</div>`}</div>` : null}
  </div>`;
}
const QUICK_LOG = { extract: 'tab:list', collection: 'tab:cols', expense: 'tab:list', fuel: 'tab:list', pay: 'tab:pays' };
// «إضافة عملية أخرى»: يعيد فتح النموذج نفسه — السداد والتحصيل يبدآن من الاختيار حتى لا يُعاد فتح فاتورة/مستخلص سُدّد بالكامل
const QUICK_REOPEN = { pay: ['payPick', {}], collection: ['collection', { quick: 'collection' }] };
const QUICK_AGAIN = { extract: 'إضافة مستخلص آخر', collection: 'تسجيل تحصيل آخر', expense: 'إضافة مصروف آخر', fuel: 'تسجيل وقود آخر', pay: 'تسجيل سداد آخر' };
function QuickBanner({ q, onAgain, onLog, onClose }) {
  if (q.err) return html`<div className="callout warn quick-banner" role="alert"><${Icon} n="warn" s=${17} /><div style=${{ flex: 1 }}>${q.err}</div><button className="btn sm" onClick=${onClose}>إغلاق</button></div>`;
  return html`<div className="callout ok quick-banner" role="status"><${Icon} n="check" s=${17} /><div style=${{ flex: 1, minWidth: 0 }}><b>تم الحفظ.</b> ${q.msg}</div>
    <div className="row" style=${{ gap: 6 }}><button className="btn sm primary" onClick=${onAgain}><${Icon} n="plus" s=${14} />${QUICK_AGAIN[q.p.quick] || 'إضافة عملية أخرى'}</button><button className="btn sm" onClick=${onLog}>عرض السجل</button><button className="btn ghost sm" onClick=${onClose} aria-label="إخفاء الرسالة">إخفاء</button></div></div>`;
}
// تنبيه دائم لفشل الحفظ أو تعارض النوافذ أو البيانات التالفة (لا يختفي تلقائياً)
function SaveAlert({ e, toast, onClose }) {
  const dlDamaged = () => { let raw = e.damaged && e.damaged.raw; try { if (!raw && e.damaged && e.damaged.key) raw = localStorage.getItem(e.damaged.key); } catch (x) {} if (raw) saveFile('gridx-damaged-data.json', raw, toast); };
  return html`<div className=${'callout ' + (e.info ? 'warn' : 'err')} role="alert" style=${{ margin: '10px 16px 0', alignItems: 'center', flexWrap: 'wrap' }}><${Icon} n="warn" s=${17} /><div style=${{ flex: 1, minWidth: 220 }}><b>${e.info ? 'تنبيه البيانات المحفوظة:' : 'لم تُحفظ البيانات:'}</b> ${e.msg}</div>
    <div className="row" style=${{ gap: 6 }}>${e.conflict ? html`<button className="btn sm primary" onClick=${() => location.reload()}>إعادة تحميل الصفحة</button>` : null}${e.damaged ? html`<button className="btn sm" onClick=${dlDamaged}>تنزيل البيانات التالفة</button>` : null}${onClose ? html`<button className="btn ghost sm" onClick=${onClose}>إخفاء</button>` : null}</div></div>`;
}
function SiteFoot() {
  return html`<footer className="site-foot"><div>البيانات محفوظة في متصفحك على هذا الجهاز فقط ولا تُرسل إلى أي خادم. لنقلها إلى جهاز آخر صدّر نسخة احتياطية واستعدها هناك.</div>${window.GX_CLEAN_START ? html`<div><a className="link" href="usage.html">دليل الاستخدام وحفظ البيانات</a></div>` : null}<div className="site-credit">إعداد وتطوير م. سعود بن خضر الرشيدي</div></footer>`;
}
function App() {
  const init = useMemo(loadInitial, []);
  const [state, setStateRaw] = useState(init.s);
  const stateRef = useRef(state);
  const [role, setRoleRaw] = useState(() => { try { return localStorage.getItem('gridx.role') || 'manager'; } catch (e) { return 'manager'; } });
  const [nav, setNav] = useState(() => { let p = 'dashboard'; try { const h = (location.hash || '').replace('#', ''); if (NAV.some((n) => n[0] === h)) p = h; else p = localStorage.getItem('gridx.page') || 'dashboard'; } catch (e) {} return { page: p, focus: null, n: 0 }; });
  const [collapsed, setCollapsed] = useState(false);
  const [mobOpen, setMobOpen] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [modal, setModal] = useState(null);
  // الإجراءات السريعة: بعد الحفظ تبقى داخل القسم مع رسالة نجاح وخيارات «إضافة عملية أخرى» و«عرض السجل»
  const [quick, setQuick] = useState(null);
  const lastOkRef = useRef(null);
  const [doc, setDoc] = useState(null);
  const [conf, setConf] = useState(null);
  const [saved, setSaved] = useState({ ok: !init.blocked, at: init.restored ? 'مستعادة' : null });
  // الحفظ قبل التغيير (التدقيق النهائي 2026-10-27): الحالة لا تتغير في الواجهة إلا إذا كُتبت في التخزين فعلاً.
  // lastRaw: آخر نص كتبته هذه النافذة أو قرأته؛ إن اختلف عمّا في التخزين فنافذة أخرى غيّرت البيانات ⇒ لا كتابة فوقها.
  const lastRaw = useRef(init.raw == null ? null : init.raw);
  const blockedRef = useRef(init.blocked || null);
  const [saveErr, setSaveErr] = useState(init.blocked ? { msg: init.blocked, damaged: init.damaged || null } : init.damaged ? { msg: 'تعذّرت قراءة البيانات المحفوظة في هذا المتصفح (' + init.damaged.why + '). نُسخت كما هي إلى مفتاح مستقل ولم تُحذف، وفُتحت البيانات التجريبية. نزّل النسخة التالفة وراجعها قبل إدخال بيانات جديدة.', damaged: init.damaged, info: true } : null);
  const persist = (s) => {
    if (blockedRef.current) return { ok: false, err: blockedRef.current };
    let cur;
    try { cur = localStorage.getItem(STORE_KEY); } catch (e) { return { ok: false, err: 'تعذّر الوصول إلى تخزين المتصفح (' + (e && e.message || e) + ').' }; }
    if (cur !== lastRaw.current && !(lastRaw.current === null && cur === null)) {
      blockedRef.current = 'البيانات تغيّرت من نافذة أو تبويب آخر في هذا المتصفح. لم تُحفظ هذه العملية حتى لا تُكتب فوق التغييرات الأحدث. أعد تحميل الصفحة ثم أعد إدخالها.';
      return { ok: false, err: blockedRef.current, conflict: true };
    }
    const raw = JSON.stringify(s);
    if (raw === cur) return { ok: true };
    try { localStorage.setItem(STORE_KEY, raw); }
    catch (e) { return { ok: false, err: 'تعذّر الحفظ في تخزين المتصفح' + (e && /quota/i.test(e.name + e.message) ? ' لامتلاء المساحة' : '') + ' (' + (e && e.name || e) + '). لم تُسجَّل العملية ولم يتغير شيء. صدّر نسخة احتياطية، وأفرغ مساحة (مثل حذف خيار التراجع عن الاستيراد أو البيانات التالفة القديمة)، ثم أعد المحاولة.' }; }
    lastRaw.current = raw; return { ok: true };
  };
  // يعيد true إذا حُفظت الحالة وطُبّقت، وfalse إذا رُفضت (مع تنبيه دائم يشرح السبب)
  const setState = (s) => {
    const r = persist(s);
    if (!r.ok) { setSaved({ ok: false, at: null }); setSaveErr({ msg: r.err, conflict: !!r.conflict }); return false; }
    stateRef.current = s; setStateRaw(s);
    setSaved({ ok: true, at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) });
    setSaveErr((x) => (x && x.info ? x : null));
    return true;
  };
  const modalStack = useRef([]);
  const registerModal = useCallback((setErr) => { modalStack.current.push(setErr); return () => { modalStack.current = modalStack.current.filter((f) => f !== setErr); }; }, []);
  const [theme, setThemeRaw] = useState(() => { try { return localStorage.getItem('gridx.theme') || 'light'; } catch (e) { return 'light'; } });
  const [sysDark, setSysDark] = useState(() => !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches));
  useEffect(() => { document.documentElement.setAttribute('data-gx-theme', theme); try { localStorage.setItem('gridx.theme', theme); } catch (e) {} }, [theme]);
  useEffect(() => { if (!window.matchMedia) return; const m = window.matchMedia('(prefers-color-scheme: dark)'); const f = (e) => setSysDark(e.matches); m.addEventListener ? m.addEventListener('change', f) : m.addListener(f); return () => { m.removeEventListener ? m.removeEventListener('change', f) : m.removeListener(f); }; }, []);
  const hostTheme = document.documentElement.getAttribute('data-theme');
  const isDark = theme === 'dark' || (theme === 'auto' && (hostTheme ? hostTheme === 'dark' : sysDark));
  const setTheme = (t) => setThemeRaw(t);
  const toggleTheme = () => setThemeRaw(isDark ? 'light' : 'dark');
  const toast = useCallback((kind, msg) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => t.concat([{ id, kind, msg }]).slice(-4));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'err' ? 7000 : 4500);
  }, []);
  // عند الفتح: تُكتب البيانات التجريبية الأولى أو البيانات بعد الترقية. بعدها لا يُكتب إلا عبر setState
  useEffect(() => { if (!init.raw || init.migrated || init.overwriteOk) { const r = persist(state); if (!r.ok) { setSaved({ ok: false, at: null }); if (!init.blocked) setSaveErr({ msg: r.err }); } } }, []);
  useEffect(() => { try { localStorage.setItem('gridx.role', role); localStorage.setItem('gridx.page', nav.page); } catch (e) {} }, [role, nav.page]);
  // ui-ux-pro-max §9: في الصفوف القابلة للتمرير أفقياً (الجوال) يبقى العنصر المحدد ظاهراً دون تحريك الصفحة نفسها
  useEffect(() => { const t = setTimeout(() => { try { document.querySelectorAll('.subnav, .tabs, .seg').forEach((el) => { if (el.scrollWidth <= el.clientWidth + 1) return; const on = el.querySelector('.on, [aria-current="page"], [aria-selected="true"]'); if (!on) return; const R = el.getBoundingClientRect(), o = on.getBoundingClientRect(); const d = o.left < R.left ? o.left - R.left - 8 : (o.right > R.right ? o.right - R.right + 8 : 0); if (d) el.scrollLeft += d; }); } catch (e) {} }, 60); return () => clearTimeout(t); }, [role, nav.page, nav.focus, nav.n]);
  const allowed = navFor(role);
  const page = routeFor(role).some((n) => n[0] === nav.page) ? nav.page : 'dashboard';
  const can = (k) => !!(PERMS[role] || {})[k];
  // يُستدعى في بداية كل مسار يستبدل البيانات كاملة؛ يعيد true إذا سُمح
  const guard = (kind) => { const e = replaceAllowed(kind, role, stateRef.current); if (e) { toast('err', e); return false; } return true; };
  const act = (name, payload, opts) => {
    const inline = modalStack.current[modalStack.current.length - 1];
    if (role === 'partner') { toast('err', 'واجهة الشركاء للاطلاع فقط.'); return { ok: false }; }
    const r = G.run(stateRef.current, name, payload, { role });
    if (!r.ok) {
      if (opts && opts.quiet) return r;
      const retry = r.locked ? (o) => act(name, Object.assign({}, payload, { lockOverride: o }), opts) : null;
      if (inline) inline(r.error, r, retry); else toast('err', r.error);
      return r;
    }
    if (!setState(r.state)) {
      const msg = 'لم تُسجَّل العملية: ' + (blockedRef.current || 'تعذّر الحفظ في تخزين المتصفح.');
      if (inline) inline(msg, { ok: false }); else toast('err', msg);
      return { ok: false, error: msg, notSaved: true };
    }
    if (inline) inline(null);
    lastOkRef.current = { msg: r.msg, ts: Date.now() };
    toast('ok', r.msg); return r;
  };
  const go = (p, focus) => { setNav((o) => ({ page: p, focus: focus || null, n: o.n + 1 })); setMobOpen(false); setModal(null); setQuick(null); try { history.replaceState(null, '', '#' + p); } catch (e) {} window.scrollTo(0, 0); };
  const setRole = (r) => { setRoleRaw(r); setModal(null); setDoc(null); toast('ok', 'تم التبديل إلى واجهة: ' + ROLES[r]); };
  const openModal = (k, p) => setModal({ k, p: p || {}, ts: Date.now() });
  const closeModal = () => {
    const m = modal; setModal(null);
    if (m && m.p && m.p.quick && lastOkRef.current && lastOkRef.current.ts >= m.ts) setQuick({ k: m.k, p: m.p, page: nav.page, msg: lastOkRef.current.msg });
  };
  const notice = (n) => setQuick(Object.assign({ page: nav.page }, n));
  // البيانات في هذا المتصفح فقط: إذا تغيّرت من نافذة أخرى نحذّر قبل أن تُكتب فوقها
  useEffect(() => {
    const f = (e) => { if (e.key === STORE_KEY && e.newValue !== lastRaw.current) { blockedRef.current = 'البيانات تغيّرت من نافذة أو تبويب آخر في هذا المتصفح. الحفظ في هذه النافذة متوقف حتى لا تُكتب فوق التغييرات الأحدث. أعد تحميل الصفحة قبل المتابعة.'; setSaved({ ok: false, at: null }); setSaveErr({ msg: blockedRef.current, conflict: true }); } };
    window.addEventListener('storage', f); return () => window.removeEventListener('storage', f);
  }, [nav.page]);
  const confirm = (c) => setConf(c);
  const ctx = { state, setState, guard, act, role, setRole, can, go, toast, openModal, openDoc: setDoc, confirm, registerModal, theme, setTheme, isDark, notice };
  const alertsN = useMemo(() => uiAlerts(state).filter((a) => a.sev === 'danger' || a.sev === 'warning').length, [state]);
  const cur = NAV.find((n) => n[0] === page);
  const Page = cur[2];
  const pageProps = Object.assign({ focus: nav.focus }, cur[5] || {});
  if (cur[5] && cur[5].focus && nav.focus) pageProps.focus = nav.focus;
  const curGroup = GROUPS.find((g) => g[0] === cur[4]);
  const groupPages = allowed.filter((n) => n[4] === cur[4]);
  const ModalC = modal ? MODALS[modal.k] : null;
  const overlays = html`
    ${ModalC ? html`<${ModalC} ...${modal.p} onClose=${closeModal} />` : null}
    ${doc ? html`<${DocModal} d=${doc} onClose=${() => setDoc(null)} />` : null}
    ${conf ? html`<${Confirm} title=${conf.title} typed=${conf.typed} confirmLabel=${conf.label} danger=${conf.danger} onClose=${() => setConf(null)} onConfirm=${() => { const c = conf; const r = c.run(); if (!r || r.ok !== false) setConf(null); }}><p style=${{ margin: 0 }}>${conf.body}</p><//>` : null}
    <div className="toasts" aria-live="polite">${toasts.map((t) => html`<div key=${t.id} className=${'toast ' + (t.kind === 'err' ? 'err' : t.kind === 'warn' ? 'warn' : '')} role=${t.kind === 'err' ? 'alert' : 'status'}><${Icon} n=${t.kind === 'err' ? 'warn' : t.kind === 'warn' ? 'info' : 'check'} s=${16} /><span>${t.msg}</span><button aria-label="إغلاق" onClick=${() => setToasts((x) => x.filter((y) => y.id !== t.id))}><${Icon} n="x" s=${14} /></button></div>`)}</div>`;

  if (role === 'technician') return html`<${Ctx.Provider} value=${ctx}><${TechPortal} /><${SiteFoot} />${overlays}<//>`;

  return html`<${Ctx.Provider} value=${ctx}>
    <div className="app"><a className="skip-link" href="#main" onClick=${(e) => { e.preventDefault(); const m = document.getElementById('main'); if (m) { m.focus(); m.scrollIntoView(); } }}>تخطَّ إلى المحتوى</a>
      ${mobOpen ? html`<div className="scrim" onClick=${() => setMobOpen(false)}></div>` : null}
      <aside className=${'side' + (collapsed ? ' collapsed' : '') + (mobOpen ? ' open' : '')} aria-label="القائمة الرئيسية">
        <div className="brand"><${BrandMark} s=${36} /><div className="brand-txt"><span className="wordmark">GRIDX</span><span>جريد اكس — التشغيل والمالية</span></div></div>
        <nav className="nav">
          ${sideFor(role).map(([sec, keys], si) => html`<${Fragment} key=${'s' + si}>
            ${sec ? html`<div className="nav-sec">${sec}</div>` : si ? html`<div className="nav-sep" aria-hidden="true"></div>` : null}
            ${keys.map((k) => { const on = sideActive(page, role) === k; const lb = SHORT[k]; return html`<button key=${k} className=${on ? 'on' : ''} aria-current=${on ? 'page' : undefined} onClick=${() => { go(k); setMobOpen(false); }} title=${collapsed ? lb : undefined} aria-label=${collapsed ? lb : undefined}><${Icon} n=${SIDE_IC[k]} s=${18} /><span className="nav-l">${lb}</span></button>`; })}
          <//>`)}
        </nav>
        <div className="side-foot">
          <div className="side-foot-txt">بيانات افتراضية · حفظ محلي في هذا المتصفح</div>
          <button className="icon-btn desk-only" style=${{ alignSelf: collapsed ? 'center' : 'flex-start' }} onClick=${() => setCollapsed(!collapsed)} aria-label=${collapsed ? 'توسيع القائمة' : 'طي القائمة'} data-tip=${collapsed ? 'توسيع القائمة' : 'طي القائمة'}><${Icon} n=${collapsed ? 'expand' : 'collapse'} s=${17} /></button>
        </div>
      </aside>
      <div className="main">
        <header className="top">
          <button className="icon-btn mob-only" onClick=${() => setMobOpen(true)} aria-label="فتح القائمة" data-tip="فتح القائمة"><${Icon} n="menu" s=${18} /></button>
          <div className="top-title"><div className="crumb"><b>GRID X</b><span>/</span><span>${ROLES[role]}</span><span>/</span><span>${(sideFor(role).find((x) => x[1].includes(sideActive(page, role))) || [])[0] || SHORT[sideActive(page, role)] || curGroup[1]}</span></div><h1>${cur[1]}</h1></div>
          <div className="top-actions">
            <${QuickSearch} go=${go} />
            <span className=${'save-state' + (saved.ok ? '' : ' off')}><i className="tile"></i><span>${saved.ok ? 'محفوظ محلياً' + (saved.at ? ' ' + saved.at : '') : 'لم يُحفظ'}</span></span>
            <button className="icon-btn" onClick=${toggleTheme} aria-label=${isDark ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'} data-tip=${isDark ? 'الوضع النهاري' : 'الوضع الليلي'}><${Icon} n=${isDark ? 'sun' : 'moon'} s=${18} /></button>
            ${role !== 'partner' ? html`<button className="icon-btn" onClick=${() => go('alerts')} aria-label=${'فتح التنبيهات (' + alertsN + ')'} data-tip="فتح التنبيهات"><${Icon} n="alerts" s=${18} />${alertsN ? html`<span className="dot">${alertsN}</span>` : null}</button>` : null}
            <label className="role-sel"><span className="avatar">${ROLES[role].slice(0, 1)}</span><span className="sr-only" style=${{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>الدور</span><select value=${role} onChange=${(e) => setRole(e.target.value)} aria-label="تبديل الدور">${Object.entries(ROLES).map(([k, l]) => html`<option key=${k} value=${k}>${l}</option>`)}</select></label>
          </div>
        </header>
        ${saveErr ? html`<${SaveAlert} e=${saveErr} toast=${toast} onClose=${saveErr.info ? () => setSaveErr(null) : null} />` : null}
        <div className="demo-bar" role="note"><${Icon} n="info" s=${15} /><span>${state.meta && state.meta.demo === false ? html`<b>بيانات فعلية — نموذج أولي:</b> البيانات محفوظة في هذا المتصفح فقط؛ صدّر نسخة احتياطية بانتظام من صفحة «استيراد ونسخ احتياطي». تبديل الأدوار محاكاة للواجهات وليس حماية حقيقية.` : html`<b>نموذج أولي تجريبي:</b> جميع الأسماء والمبالغ والمشاريع افتراضية. البيانات محفوظة في هذا المتصفح فقط، وتبديل الأدوار محاكاة للواجهات وليس نظام صلاحيات آمناً.`}${role === 'partner' ? ' واجهة الشركاء للاطلاع فقط.' : ''}</span></div>
        <main className="content" id="main" tabIndex="-1">
          ${quick && quick.page === page ? html`<${QuickBanner} q=${quick} onAgain=${() => { const q = quick; setQuick(null); const ag = QUICK_REOPEN[q.p.quick]; if (ag) openModal(ag[0], ag[1]); else openModal(q.k, q.p); }} onLog=${() => { const q = quick; setQuick(null); go(q.p.quick === 'pay' ? 'expenses' : page, QUICK_LOG[q.p.quick] || null); }} onClose=${() => setQuick(null)} />` : null}
          <${Page} key=${page + nav.n} ...${pageProps} /></main>
        <${SiteFoot} />
      </div>
    </div>
    ${overlays}
  <//>`;
}
ReactDOM.createRoot(document.getElementById('root')).render(html`<${App} />`);
// design-taste (app §13 ragged-row): عدد المؤشرات في الصف يُحسب من عددها وعرض الحاوية فتتساوى الصفوف (6 ← 3+3 أو 6 في صف) بدل 5+1
(function balanceRows() {
  const MIN = { kpis: 180, queue: 150, pcards: 250 };
  const run = () => { document.querySelectorAll('.kpis:not(.rk-grid), .queue, .pcards').forEach((el) => { const kind = el.classList.contains('queue') ? 'queue' : el.classList.contains('pcards') ? 'pcards' : 'kpis'; const items = Array.from(el.children).filter((x) => x.nodeType === 1 && getComputedStyle(x).display !== 'none'); const n = items.length; const w = el.clientWidth; if (!n || !w) return; const k = Math.max(1, Math.min(n, Math.floor((w + 1) / MIN[kind]))); const per = Math.ceil(n / Math.ceil(n / k)); if (el.style.getPropertyValue('--per') !== String(per)) el.style.setProperty('--per', String(per)); el.setAttribute('data-bal', ''); }); };
  let q = 0; const sched = () => { if (q) return; q = requestAnimationFrame(() => { q = 0; run(); }); };
  try { new MutationObserver(sched).observe(document.getElementById('root'), { childList: true, subtree: true }); window.addEventListener('resize', sched); sched(); } catch (e) {}
})();