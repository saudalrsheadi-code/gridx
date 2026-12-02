/* ============================================================
   GRID X — استيراد البيانات من Excel والنسخ الاحتياطي
   ============================================================ */
const UNDO_KEY = 'gridx.undo.import';
function readUndo() { try { const raw = localStorage.getItem(UNDO_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; } }

// يُبنى ملف Excel حقيقي من مواصفة القالب: أوراق الدور + «القوائم» + ورقة مخفية _GRIDX تحدد نوع القالب وصاحبه
function addMetaSheet(X, wb, meta) {
  const ms = X.utils.aoa_to_sheet(meta); X.utils.book_append_sheet(wb, ms, window.GXImport.META);
  wb.Workbook.Sheets = wb.SheetNames.map((n) => ({ name: n, Hidden: n === window.GXImport.META ? 1 : 0 }));
}
function buildTemplate(s, tid, kind, opts) {
  const spec = window.GXImport.templateSpec(s, tid, kind || 'accountant', opts);
  const X = window.XLSX;
  const wb = X.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  const ins = X.utils.aoa_to_sheet(spec.instructions);
  ins['!cols'] = [{ wch: 8 }, { wch: 110 }];
  X.utils.book_append_sheet(wb, ins, 'تعليمات');
  spec.sheets.forEach((sh) => {
    const ws = X.utils.aoa_to_sheet([sh.headers].concat(sh.rows || []));
    ws['!cols'] = sh.widths.map((w) => ({ wch: w }));
    (sh.rows || []).forEach((r, i) => { const a = X.utils.encode_cell({ r: i + 1, c: 0 }); if (ws[a]) { ws[a].t = 's'; ws[a].z = '@'; } }); // المعرّف نص دائماً
    sh.hints.forEach((h, i) => { if (!h) return; const a = X.utils.encode_cell({ r: 0, c: i }); if (ws[a]) { ws[a].c = [{ a: 'GRIDX', t: h }]; ws[a].c.hidden = true; } });
    X.utils.book_append_sheet(wb, ws, sh.name);
  });
  const maxLen = Math.max(...spec.lists.map((l) => l[1].length));
  const rows = [spec.lists.map((l) => l[0])];
  for (let i = 0; i < maxLen; i++) rows.push(spec.lists.map((l) => (l[1][i] == null ? '' : l[1][i])));
  const lw = X.utils.aoa_to_sheet(rows);
  lw['!cols'] = spec.lists.map(() => ({ wch: 24 }));
  X.utils.book_append_sheet(wb, lw, 'القوائم');
  addMetaSheet(X, wb, spec.meta);
  return X.write(wb, { bookType: 'xlsx', type: 'array' });
}
function buildPartnerExport(s, pid, from, to) {
  const spec = window.GXImport.partnerExport(s, pid, from, to);
  const X = window.XLSX;
  const wb = X.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
  spec.sheets.forEach((sh) => { const ws = X.utils.aoa_to_sheet(sh.aoa); ws['!cols'] = sh.widths.map((w) => ({ wch: w })); ws['!protect'] = { selectLockedCells: true, selectUnlockedCells: true }; X.utils.book_append_sheet(wb, ws, sh.name); });
  addMetaSheet(X, wb, spec.meta);
  return { buf: X.write(wb, { bookType: 'xlsx', type: 'array' }), spec };
}

// سجل عمليات البيانات (استيراد، استعادة، إعادة ضبط): من نفّذ، التاريخ والوقت، نوع العملية، والملف
function dataLog(role, type, desc, file) {
  const ts = new Date().toISOString();
  return { id: G.uid('LOG'), ts, date: G.todayISO(), role: role || 'system', type, desc: desc + (file ? ' — الملف: ' + file : ''), amount: null, status: 'مكتمل', file: file || '' };
}
// معاينة ملف البيانات: ثماني فئات بعددها وسببها، والتعارض بقيمه الثلاث وقرار المخوّل (تطوير 2026-10-27)
const DX_TONE = { new: 'ok', modified: 'blue', approval: 'warn', unchanged: 'gray', dup: 'gray', conflict: 'err', invalid: 'err', denied: 'err' };
function DataPreview({ dry, file, onReset, onCommit, ack, setAck, decide }) {
  const [cat, setCat] = useState(() => (dry.counts.conflict ? 'conflict' : dry.counts.invalid || dry.counts.denied ? 'problems' : 'changes'));
  const [open, setOpen] = useState(null);
  const C = dry.CATS;
  const rows = dry.results.filter((r) => cat === 'all' || (cat === 'changes' ? ['new', 'modified', 'approval'].includes(r.cat) : cat === 'problems' ? ['invalid', 'denied'].includes(r.cat) : r.cat === cat)).map((r, i) => Object.assign({ id: i }, r));
  const segs = [['changes', 'ستُطبَّق (' + dry.okCount + ')'], ['conflict', 'متعارضة (' + dry.counts.conflict + ')'], ['problems', 'مرفوضة (' + (dry.counts.invalid + dry.counts.denied) + ')'], ['dup', 'مكررة (' + dry.counts.dup + ')'], ['unchanged', 'دون تغيير (' + dry.counts.unchanged + ')'], ['all', 'الكل']];
  const unresolved = dry.counts.invalid + dry.counts.denied + dry.counts.conflict;
  return html`<section className="panel fade-in" aria-label="معاينة ملف البيانات">
    <div className="panel-h"><h2>3 · المعاينة قبل الدمج</h2><span className="sub">${file ? file.name : ''}</span><${Badge} c="gray">${dry.kindLabel}<//><span className="sp"></span><button className="btn sm" onClick=${onReset}>إلغاء الملف</button></div>
    <div className="kpis" style=${{ border: 0, borderRadius: 0, borderBottom: '1px solid var(--line)' }}>
      ${['new', 'modified', 'approval', 'conflict', 'dup', 'invalid', 'denied', 'unchanged'].map((k) => html`<${Kpi} key=${k} label=${C[k]} raw=${dry.counts[k]} unit=${false} tone=${dry.counts[k] && ['conflict', 'invalid', 'denied'].includes(k) ? 'err' : dry.counts[k] && k === 'approval' ? 'warn' : ''} />`)}
    </div>
    <div className="panel-b stack" style=${{ paddingBottom: 0 }}>
      ${dry.warnings.map((w, i) => html`<${Callout} key=${i} kind="warn">${w}<//>`)}
      <${Callout} kind="info">لم يتغير شيء بعد. «تحتاج إلى اعتماد» تُضاف بانتظار الاعتماد أو مسودة ولا تؤثر في الأرصدة حتى يعتمدها المخوّل من صفحتها. السجلات غير الموجودة في الملف لا تُحذف.<//>
    </div>
    <div className="filters"><${Seg} value=${cat} onChange=${setCat} label="عرض الأسطر" options=${segs} /></div>
    <${Table} rows=${rows} maxH=${520} empty=${html`<${Empty} title="لا توجد أسطر في هذه الفئة" />`} cols=${[
      { key: 'cat', label: 'التصنيف', render: (r) => html`<${Badge} c=${DX_TONE[r.cat]}>${C[r.cat]}<//>` },
      { key: 'sheetName', label: 'الورقة' },
      { key: 'n', label: 'الصف', n: true, render: (r) => html`<span className="num">${r.n}</span>` },
      { key: 'label', label: 'السجل', render: (r) => html`<div className="small">${r.label}</div><div className="xs muted num" dir="ltr" style=${{ textAlign: 'right' }}>${r.ref}</div>` },
      { key: 'error', label: 'التفاصيل', render: (r) => html`<div className="small" style=${{ color: ['invalid', 'denied', 'conflict'].includes(r.cat) ? 'var(--err)' : '' }}>${r.error || '—'}</div>
        ${r.diff && r.diff.length ? html`<button className="link small" onClick=${() => setOpen(open === r.id ? null : r.id)}>${open === r.id ? 'إخفاء المقارنة' : 'عرض المقارنة (' + r.diff.length + ' حقل)'}</button>` : null}
        ${open === r.id && r.diff ? html`<table className="mini-diff" style=${{ width: '100%', fontSize: 12, marginTop: 6, borderCollapse: 'collapse' }}><thead><tr><th style=${{ textAlign: 'right' }}>الحقل</th><th style=${{ textAlign: 'right' }}>عند التصدير</th><th style=${{ textAlign: 'right' }}>في المنصة الآن</th><th style=${{ textAlign: 'right' }}>في الملف</th></tr></thead>
          <tbody>${r.diff.map((d) => html`<tr key=${d.key} style=${{ borderTop: '1px solid var(--line)' }}><td>${d.label}</td><td>${d.base == null ? html`<span className="muted">غير محفوظة</span>` : String(d.base)}</td><td style=${{ fontWeight: d.local ? 600 : 400 }}>${String(d.cur)}${d.local ? ' ✎' : ''}</td><td style=${{ fontWeight: d.file ? 600 : 400 }}>${String(d.inc)}${d.file ? ' ✎' : ''}</td></tr>`)}</tbody></table>
          <div className="xs muted">✎ = تغيّر بعد التصدير في هذا الطرف.</div>` : null}
        ${r.decKey ? html`<div className="row small" style=${{ gap: 8, marginTop: 6 }}><label htmlFor=${'dec-' + r.id}>القرار:</label><select id=${'dec-' + r.id} value=${r.decision === 'file' && r.resolved ? 'file' : 'platform'} onChange=${(e) => decide(r.decKey, e.target.value)}><option value="platform">الإبقاء على نسخة المنصة (لا يُطبَّق شيء)</option><option value="file">تطبيق تعديلات الملف</option></select></div>` : null}` }]} />
    <div className="panel-b stack" style=${{ borderTop: '1px solid var(--line)' }}>
      ${unresolved && dry.okCount ? html`<label className="check"><input type="checkbox" checked=${ack} onChange=${(e) => setAck(e.target.checked)} /><span>أفهم أن ${unresolved} سطراً (متعارضة أو غير صحيحة أو مرفوضة) لن تُطبَّق، وأن أسبابها تُحفظ في سجل التبادل.</span></label>` : null}
      <div className="row"><button className="btn primary" disabled=${!dry.okCount || (unresolved && !ack)} onClick=${onCommit}>${dry.okCount ? 'اعتماد الدمج (' + dry.okCount + ' سطراً)' : 'لا توجد تغييرات للدمج'}</button>
        <span className="small muted">الدمج دفعة واحدة: إما أن يُطبَّق كله أو لا شيء. يمكن التراجع عنه ما لم تُسجَّل عمليات بعده.</span></div>
    </div>
  </section>`;
}
function DataImport() {
  const { state: s, setState, guard, role, toast, confirm, can, go, openModal } = useApp();
  const dl = useDownloads();
  const [file, setFile] = useState(null);
  const [wbRows, setWbRows] = useState(null);
  const [dry, setDry] = useState(null);
  const [err, setErr] = useState(null);
  const [show, setShow] = useState('err');
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState(readUndo);
  const [fileSha, setFileSha] = useState('');
  const [bkMsg, setBkMsg] = useState(null);
  // ملف البيانات للتبادل: المستلم والأقسام وقرارات التعارض ونتيجة آخر دمج
  const DX = window.GXDataEx;
  const [dxR, setDxR] = useState('accountant');
  const [dxTech, setDxTech] = useState(() => (s.technicians[0] || {}).id || '');
  const [dxSec, setDxSec] = useState(() => DX.RECIPIENTS.accountant.sections.slice());
  const [decisions, setDecisions] = useState({});
  const [pkgFiles, setPkgFiles] = useState(null);
  const [lastRes, setLastRes] = useState(null);
  const canDx = role === 'manager' || role === 'accountant';
  const [tk, setTk] = useState('accountant');
  const [tTech, setTTech] = useState(() => (s.technicians[0] || {}).id || '');
  const [tPartner, setTPartner] = useState(() => (s.partners[0] || {}).id || '');
  const XC = window.GXExchange;
  const fileRef = useRef(null);
  const xOk = !!window.XLSX;
  const canUndo = undo && s.log && s.log[0] && s.log[0].id === undo.logHead;
  const counts = { 'حسابات': s.accounts.length, 'شركاء': s.partners.length, 'مشاريع': s.projects.length, 'مستخلصات': s.extracts.length, 'مصروفات': s.expenses.length, 'مساهمات': s.contributions.length };

  const download = async () => {
    if (!xOk) return toast('err', 'مكتبة Excel لم تُحمَّل. تحقق من الاتصال ثم أعد تحميل الصفحة.');
    try {
      if (tk === 'partner') {
        const { buf, spec } = buildPartnerExport(s, tPartner, s.settings.fiscalYearStart, G.todayISO());
        const ok = await saveFile(spec.fileName, buf, toast);
        if (ok) setState(XC.addEntry(s, { type: 'export_partner', role, file: spec.fileName, note: 'للقراءة فقط — لا يُستورد. الرمز ' + spec.tid }));
        return;
      }
      const tid = XC.templateId(); const spec = window.GXImport.templateSpec(s, tid, tk, { techId: tTech });
      const buf = buildTemplate(s, tid, tk, { techId: tTech });
      const ok = await saveFile(spec.fileName, buf, toast);
      if (ok) setState(XC.addEntry(s, { type: 'template', role, file: spec.fileName, note: 'قالب ' + spec.label + ' — الرمز ' + tid + ' — ' + window.GXImport.REF_ROWS + ' معرّفاً لكل ورقة عمليات' }));
    } catch (e) { toast('err', 'تعذّر إنشاء الملف: ' + e.message); }
  };
  const exportData = async (pkg) => {
    if (!xOk) return toast('err', 'مكتبة Excel لم تُحمَّل. تحقق من الاتصال ثم أعد تحميل الصفحة.');
    try {
      const spec = DX.exportSpec(s, { role, recipient: dxR, techId: dxTech, sections: dxSec });
      const buf = DX.buildWorkbook(window.XLSX, spec);
      let ok, fname = spec.fileName, note = 'ملف بيانات — ' + DX.RECIPIENTS[dxR].label + ' — الرمز ' + spec.tid + ' — ' + spec.counts.map((c) => c.name + ' ' + c.existing).join('، ');
      if (pkg) {
        const p = await window.GXAtt.buildPackage(s, spec, buf);
        fname = p.fileName; note += ' — حزمة بـ ' + p.files + ' مرفقاً' + (p.missing ? ' (تعذّر العثور على ' + p.missing + ')' : '');
        ok = await saveFile(fname, p.bytes, toast);
        if (ok && p.missing) toast('warn', p.missing + ' مرفقاً مسجلاً لم يُعثر على محتواه في هذا المتصفح، فلم يُضمَّن في الحزمة. التفاصيل في ملف manifest.json داخل الحزمة.');
      } else ok = await saveFile(fname, buf, toast);
      if (!ok) return;
      let n = DX.recordExport(G.clone(s), spec.exportRec);
      n = XC.addEntry(n, { type: pkg ? 'export_package' : 'export_data', role, file: fname, note });
      setState(n);
    } catch (e) { toast('err', 'تعذّر إنشاء الملف: ' + e.message); }
  };
  const onFile = (e) => {
    const f = e.target.files && e.target.files[0];
    setErr(null); setDry(null); setAck(false);
    if (!f) return;
    if (!/\.(xlsx|xls|zip)$/i.test(f.name)) { setErr('الملف يجب أن يكون Excel بامتداد ‎.xlsx‎ أو حزمة تبادل ‎.zip‎ من GRIDX.'); return; }
    if (!xOk) { setErr('مكتبة Excel لم تُحمَّل. تحقق من الاتصال ثم أعد تحميل الصفحة.'); return; }
    setBusy(true);
    const rd = new FileReader();
    rd.onload = () => {
      try {
        let bytes = new Uint8Array(rd.result); const fsha = XC.sha256Bytes(bytes); setFileSha(fsha);
        let files = null, pkgWarn = [];
        if (/\.zip$/i.test(f.name)) { const pk = window.GXAtt.readPackage(bytes); if (pk.fatal) throw new Error(pk.fatal); bytes = pk.xlsx; files = pk.files; pkgWarn = pk.warnings; }
        setPkgFiles(files); setDecisions({});
        const wb = window.XLSX.read(bytes, { type: 'array' });
        const obj = {};
        wb.SheetNames.forEach((n) => { obj[n] = window.XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }); });
        setFile({ name: f.name, size: f.size });
        setWbRows(obj);
        const r = window.GXImport.dryRun(s, obj, { role, file: f.name, files: files ? window.GXAtt.filesMeta(files) : null });
        if (pkgWarn.length && r.warnings) r.warnings = pkgWarn.concat(r.warnings);
        if (r.fatal) { setErr(r.fatal + ' لم يتغير أي شيء في البيانات.'); setState(XC.addEntry(s, { type: 'import_fail', role, file: f.name, sha: fsha, note: r.fatal.slice(0, 120), errors: [{ error: r.fatal }] })); setBusy(false); return; }
        const pr = XC.priorImportOf(s, fsha);
        if (pr) r.warnings.unshift('هذا الملف نفسه (البصمة ' + pr.sha.slice(0, 8) + ') سبق استيراده بتاريخ ' + glLocalTs(pr.ts) + '. السطور المستوردة سابقاً تظهر «مكررة» ولن تتكرر.');
        setDry(r); setShow(r.errCount ? 'err' : 'all');
      } catch (ex) { setErr('تعذّرت قراءة الملف: قد يكون تالفاً أو غير مكتمل أو محمياً بكلمة مرور. لم يتغير أي شيء في البيانات. (' + ex.message + ')'); setState(XC.addEntry(s, { type: 'import_fail', role, file: f.name, note: 'تعذّرت قراءة الملف', errors: [{ error: String(ex.message).slice(0, 200) }] })); }
      setBusy(false);
    };
    rd.onerror = () => { setErr('تعذّرت قراءة الملف من الجهاز.'); setBusy(false); };
    rd.readAsArrayBuffer(f);
  };
  const decide = (key, val) => {
    const nd = Object.assign({}, decisions, { [key]: val }); setDecisions(nd);
    const r = window.GXImport.dryRun(s, wbRows, { role, file: file ? file.name : '', decisions: nd, files: pkgFiles ? window.GXAtt.filesMeta(pkgFiles) : null });
    if (!r.fatal) setDry(r);
  };
  const reset = () => { setPkgFiles(null); setDecisions({});
    setFile(null); setWbRows(null); setDry(null); setErr(null); setAck(false); setFileSha(''); if (fileRef.current) fileRef.current.value = ''; };
  const commit = () => confirm({ title: 'تأكيد الاستيراد', body: dry && dry.kind === 'data' ? 'سيُطبَّق ' + dry.okCount + ' سطراً (جديدة ومعدّلة وبانتظار الاعتماد) من الملف ' + (file ? file.name : '') + ' دفعة واحدة، ويُسجَّل الدمج وقرارات التعارض في سجل العمليات وسجل التبادل باسم دورك ووقت التنفيذ. لا يُحذف أي سجل. يمكن التراجع ما لم تُسجَّل عمليات بعده.' : 'سيُضاف ' + (dry ? dry.okCount : 0) + ' سطراً من الملف ' + (file ? file.name : '') + ' إلى البيانات الحالية، ويُسجَّل الاستيراد في سجل العمليات باسم دورك ووقت التنفيذ. يمكن التراجع عنه ما لم تُسجَّل عمليات بعده.', label: 'تأكيد الاستيراد', run: () => { commitNow(); return { ok: true }; } });
  const commitNow = async () => { if (!guard('importCommit')) return;
    // إعادة التجربة على البيانات الحالية لحظة الاعتماد لضمان التطابق
    const batchId = G.uid('IMP'), bts = new Date().toISOString();
    const r = window.GXImport.dryRun(s, wbRows, { role, batchId, file: file ? file.name : '', ts: bts, decisions, files: pkgFiles ? window.GXAtt.filesMeta(pkgFiles) : null });
    if (r.fatal) { setErr(r.fatal); return; }
    if (!r.okCount) { setErr('لا توجد سطور جديدة أو معدّلة صالحة للدمج.'); return; }
    if (r.errCount && !ack) { setErr('أكّد أن السطور التي بها أخطاء لن تُستورد.'); return; }
    let next = G.clone(r.state);
    // محتوى المرفقات يُحفظ في التخزين المحلي قبل اعتماد الحالة؛ إن فشل لا تُعتمد الحالة
    if (pkgFiles && r.kind === 'data') { try { await window.GXAtt.putFiles(pkgFiles); } catch (e) { setErr('تعذّر حفظ محتوى المرفقات في هذا المتصفح (' + e.message + '). لم يتغير أي شيء في البيانات.'); return; } }
    const batch = { id: batchId, date: G.todayISO(), ts: bts, file: file ? file.name : '', ok: r.okCount, err: r.errCount, dup: r.dupCount, conflict: r.conflictCount, sha: fileSha.slice(0, 16), kind: r.kind, role, sheets: r.summary.filter((x) => x.ok).map((x) => x.name + ' (' + x.ok + ')'), counts: r.counts || null, decisions: r.kind === 'data' ? r.results.filter((x) => x.decKey).map((x) => ({ ref: x.ref, sheet: x.sheetName, decision: x.decision, applied: !!x.resolved })) : null };
    next.imports = (next.imports || []).concat([batch]);
    next.log = [Object.assign(dataLog(role, 'استيراد', 'استيراد ' + r.okCount + ' سطر' + (r.errCount ? '، وتُخطي ' + r.errCount : '') + (r.dupCount ? '، ومكرر ' + r.dupCount : ''), batch.file), { ts: batch.ts })].concat(next.log || []);
    next = XC.addEntry(next, { type: 'import', role, file: batch.file, sha: fileSha, batch: batchId, ts: bts, note: 'قالب ' + (r.kindLabel || 'المحاسب') + (r.techName ? ' — ' + r.techName : ''), counts: r.counts ? Object.assign({ ok: r.okCount, dup: r.dupCount, conflict: r.conflictCount, err: r.onlyErr }, r.counts) : { ok: r.okCount, dup: r.dupCount, conflict: r.conflictCount, err: r.onlyErr }, errors: r.results.filter((x) => !x.ok && x.kind !== 'unchanged').slice(0, 300).map((x) => ({ sheet: x.sheetName, n: x.n, ref: x.ref, kind: x.kind, error: x.error, decision: x.decision || '' })) });
    // الحفظ أولاً (التدقيق النهائي): إن تعذّر حفظ البيانات في المتصفح لا يُعتمد الاستيراد ولا تتغير البيانات
    if (!setState(next)) { setErr('تعذّر حفظ نتيجة الاستيراد في تخزين المتصفح؛ لم يُعتمد الاستيراد ولم يتغير شيء في البيانات. راجع التنبيه أعلى الصفحة.'); return; }
    try { localStorage.setItem(UNDO_KEY, JSON.stringify({ batchId: batch.id, logHead: next.log[0].id, file: batch.file, ts: batch.ts, prev: s })); setUndo({ batchId: batch.id, logHead: next.log[0].id, file: batch.file, ts: batch.ts }); }
    catch (e) { setUndo(null); toast('warn', 'لم يُحفظ خيار التراجع لامتلاء مساحة المتصفح. صدّر نسخة احتياطية الآن.'); }
    toast('ok', 'اكتمل الاستيراد: ' + r.okCount + ' سطر' + (r.errCount ? '، وتُخطي ' + r.errCount + ' سطر بها أخطاء.' : '.'));
    if (r.kind === 'data') setLastRes({ file: batch.file, ts: bts, counts: r.counts, CATS: r.CATS, decisions: batch.decisions });
    reset();
  };
  const doUndo = () => confirm({ title: 'التراجع عن استيراد ' + (undo.file || ''), body: 'ستعود البيانات إلى ما كانت عليه قبل هذا الاستيراد، وتُحذف كل السطور التي أضافها. لا توجد عمليات مسجلة بعده، فلن يتأثر شيء آخر.', label: 'التراجع عن الاستيراد', danger: true, run: () => { if (!guard('undoImport')) return { ok: false };
    const u = (() => { try { return JSON.parse(localStorage.getItem(UNDO_KEY)); } catch (e) { return null; } })();
    if (!u || !u.prev) { toast('err', 'نسخة التراجع غير متاحة.'); return { ok: false }; }
    let pv = G.clone(u.prev); pv.log = [dataLog(role, 'تراجع عن استيراد', 'تراجع عن استيراد', u.file)].concat(pv.log || []); pv = XC.addEntry(XC.carryLog(s, pv), { type: 'undo', role, file: u.file, batch: u.batchId, note: 'إرجاع البيانات إلى ما قبل الاستيراد' }); if (!setState(pv)) { toast('err', 'تعذّر حفظ التراجع في تخزين المتصفح؛ لم يتغير شيء.'); return { ok: false }; } try { localStorage.removeItem(UNDO_KEY); } catch (e) {} setUndo(null); toast('ok', 'تم التراجع عن الاستيراد.'); return { ok: true };
  } });
  const startReal = () => confirm({ title: 'بدء بيانات فعلية', body: 'سيُفرَّغ النظام من كل البيانات الحالية (التجريبية أو المدخلة) ويبدأ بمساحة فارغة تحتفظ بالإعدادات العامة. صدّر نسخة احتياطية أولاً إن كانت لديك بيانات تريد الاحتفاظ بها. بعد ذلك نزّل القالب وعبّئه ثم ارفعه.', label: 'تفريغ البيانات والبدء', danger: true, run: () => { if (!guard('startReal')) return { ok: false };
    { const es = window.GXImport.emptyState(s); es.log = [dataLog(role, 'بدء بيانات فعلية', 'تفريغ البيانات التجريبية وبدء مساحة فعلية')].concat(es.log || []); if (!setState(XC.carryLog(s, es))) return { ok: false }; } try { localStorage.removeItem(UNDO_KEY); } catch (e) {} setUndo(null); reset(); toast('ok', 'بدأت مساحة بيانات فعلية فارغة. الخطوة التالية: تنزيل القالب.'); return { ok: true };
  } });
  // النسخة الاحتياطية بصيغة v2: بصمة SHA-256 وأعداد السجلات تُفحص قبل أي استعادة
  const exportBackup = async () => {
    const ts = new Date().toISOString();
    const n1 = XC.addEntry(s, { type: 'export_backup', role, ts, note: 'نسخة كاملة ببصمة تحقق' });
    let att = { files: [], missing: [] };
    try { att = await window.GXAtt.collect(n1); } catch (e) { toast('err', 'تعذّرت قراءة المرفقات من هذا المتصفح (' + e.message + '). لم تُصدَّر النسخة.'); return; }
    const b = XC.buildBackup(n1, { role, ts, attachments: att.files, attachmentsMissing: att.missing });
    if (att.missing.length) toast('warn', att.missing.length + ' مرفقاً مسجلاً لا يوجد محتواه في هذا المتصفح؛ لم يُضمَّن في النسخة.');
    const fname = 'gridx-backup-' + G.todayISO() + '-' + b.sha.slice(0, 8) + '.json';
    const ok = await saveFile(fname, b.text, toast);
    if (!ok) return;
    n1.exchangeLog = n1.exchangeLog.slice(); n1.exchangeLog[0] = Object.assign({}, n1.exchangeLog[0], { file: fname, sha: b.sha.slice(0, 16), counts: { records: Object.values(b.counts).reduce((a, x) => a + x, 0), files: b.files, filesMissing: b.filesMissing } });
    setState(n1);
  };
  // النسخة الداخلية المأخوذة تلقائياً قبل تطبيق الإصلاحات على بيانات هذا المتصفح
  const preFix = useMemo(() => { try { const r = localStorage.getItem('gridx.backup.pre-fixes'); return r ? JSON.parse(r) : null; } catch (e) { return null; } }, []);
  const restorePreFix = () => confirm({ typed: 'استعادة', title: 'استعادة نسخة ما قبل الإصلاحات', body: 'ستُستبدل البيانات الحالية بالنسخة المحفوظة تلقائياً بتاريخ ' + (preFix ? preFix.ts.slice(0, 16).replace('T', ' ') : '') + ' (قبل تطبيق الإصلاحات). تُرقّى النسخة لتعمل مع الضوابط الجديدة دون تغيير مبالغها.', label: 'استعادة النسخة', danger: true,
    run: () => { if (!guard('restorePreFix')) return { ok: false }; const ns = G.migrate(preFix.state); ns.log = [dataLog(role, 'استعادة نسخة احتياطية', 'استعادة النسخة الداخلية قبل الإصلاحات (' + preFix.ts.slice(0, 16).replace('T', ' ') + ')', 'gridx.backup.pre-fixes')].concat(ns.log || []); if (!setState(ns)) return { ok: false }; toast('ok', 'استُعيدت نسخة ما قبل الإصلاحات.'); return { ok: true }; } });
  const onRestore = (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      // تحقق كامل قبل أي استعادة: القراءة، البصمة، أعداد السجلات، البنية، توازن القيود، فحوص السلامة
      const v = XC.verifyBackup(String(rd.result || ''), G, s);
      if (!v.ok) {
        setBkMsg({ kind: 'err', file: f.name, lines: v.fatal });
        setState(XC.addEntry(s, { type: 'restore_fail', role, file: f.name, sha: v.info.sha || '', note: 'رُفضت قبل الاستعادة', errors: v.fatal.map((x) => ({ error: x })) }));
        toast('err', 'رُفضت النسخة ' + f.name + ': ' + v.fatal[0]);
        return;
      }
      setBkMsg(v.warnings.length ? { kind: 'warn', file: f.name, lines: v.warnings } : null);
      const c = v.info.counts || {};
      const meta = 'الصيغة: ' + v.info.format + (v.info.createdAt ? ' — صُدّرت ' + String(v.info.createdAt).slice(0, 16).replace('T', ' ') : '') + (v.info.sha ? ' — البصمة ' + v.info.sha.slice(0, 8) + ' مطابقة' : '') + ' — ' + (v.info.demo ? 'بيانات تجريبية' : 'بيانات فعلية') + '.';
      confirm({ typed: 'استعادة', title: 'استعادة نسخة احتياطية', body: 'تحذير: ستُستبدل جميع البيانات الحالية في هذا المتصفح بمحتوى ' + f.name + ' (' + (c.accounts || 0) + ' حساب، ' + (c.extracts || 0) + ' مستخلص، ' + (c.expenses || 0) + ' مصروف). ' + meta + (v.warnings.length ? ' تنبيهات: ' + v.warnings.join(' ') : ' النسخة تجتاز فحوص السلامة.') + ' لا يمكن التراجع عن الاستعادة؛ صدّر نسخة احتياطية من البيانات الحالية أولاً. تُسجَّل العملية في سجل العمليات وسجل التبادل باسم دورك ووقتها واسم الملف.', label: 'استعادة النسخة', danger: true, run: () => { if (!guard('restore')) return { ok: false }; let ns = G.clone(v.state); ns.log = [dataLog(role, 'استعادة نسخة احتياطية', 'استبدال البيانات الحالية بالنسخة الاحتياطية', f.name)].concat(ns.log || []); ns = XC.addEntry(XC.carryLog(s, ns), { type: 'restore', role, file: f.name, sha: v.info.sha || '', note: v.info.format + ' — ' + (v.info.files || 0) + ' مرفقاً' + (v.warnings.length ? ' — مع ' + v.warnings.length + ' تنبيه' : '') });
        // محتوى المرفقات يُحفظ أولاً؛ إن فشل لا تُستعاد البيانات
        window.GXAtt.putFiles(v.attachments || []).then(() => { if (!setState(ns)) { toast('err', 'تعذّر حفظ البيانات المستعادة في تخزين المتصفح؛ لم تُستعد النسخة. راجع التنبيه أعلى الصفحة.'); return; } setBkMsg(null); toast('ok', 'استُعيدت النسخة الاحتياطية' + (v.info.files ? ' مع ' + v.info.files + ' مرفقاً.' : '.')); })
          .catch((e) => toast('err', 'تعذّر حفظ مرفقات النسخة في هذا المتصفح (' + e.message + '). لم تُستعد النسخة ولم يتغير شيء.'));
        return { ok: true }; } });
    };
    rd.readAsText(f);
  };

  const rows = dry ? dry.results.filter((r) => show === 'all' || (show === 'err' ? (r.kind === 'err' || r.kind === 'conflict') : show === 'dup' ? r.kind === 'dup' : r.ok)).map((r, i) => Object.assign({ id: i }, r)) : [];
  const errCsv = dry ? toCSV(['الورقة', 'الصف', 'المعرّف', 'النوع', 'السطر', 'السبب'], dry.results.filter((r) => !r.ok).map((r) => [r.sheetName, r.n, r.ref, ({ err: 'خطأ', conflict: 'تعارض', dup: 'مكرر' })[r.kind], r.label, r.error])).replace(/^﻿/, '') : '';

  return html`<div className="stack" style=${{ gap: 16 }}>
    <section className="panel">
      <div className="panel-h"><h2>البيانات الحالية</h2><${Badge} c=${s.meta && s.meta.demo === false ? 'teal' : 'warn'}>${s.meta && s.meta.demo === false ? 'بيانات فعلية' : 'بيانات تجريبية'}<//><span className="sp"></span>
        ${can('settings') ? html`<button className="btn sm danger" onClick=${() => openModal('golive', {})} title="يفتح معالج «بدء التشغيل الفعلي»؛ لا يبدأ قبل إكمال الخطوات الحرجة">بدء بيانات فعلية</button>` : null}</div>
      <div className="panel-b stack">
        <div className="row" style=${{ gap: 18 }}>${Object.entries(counts).map(([k, v]) => html`<span key=${k} className="small"><b className="num">${v}</b> ${k}</span>`)}</div>
        ${s.meta && s.meta.demo === false ? null : html`<${Callout} kind="warn">البيانات الحالية تجريبية. للانتقال إلى بياناتكم الفعلية استخدم «الانتقال إلى التشغيل الفعلي» أعلاه${can('settings') ? '' : ' (صلاحية المدير العام)'}: يطلب نسخة احتياطية ويُدخل الأرصدة ورأس المال ومصروفات التأسيس ويتحقق منها قبل البدء. بعد البدء يمكن رفع بقية البيانات (المشاريع والمستخلصات وغيرها) بقالب Excel.<//>`}
        <${Callout} kind="info">البيانات تُحفظ في هذا المتصفح على هذا الجهاز فقط، ولا تُرسل إلى أي خادم، ولا يراها غيرك ممن يفتح الرابط (كل مستخدم له بياناته في متصفحه). لنقلها إلى جهاز أو متصفح آخر: صدّر نسخة احتياطية هنا ثم «استعادة من نسخة» هناك. صدّر نسخة احتياطية بعد كل استيراد أو جلسة إدخال، واحتفظ بها خارج الجهاز.<//>
      </div>
    </section>


    ${canDx ? html`<${Panel} title="ملف بيانات للتبادل مع الموظفين" sub="تصدير السجلات الحالية بمعرّفاتها، ثم استيراد الملف المعدَّل ومراجعته قبل الدمج">
      <div className="stack">
        <div className="form">
          <${Field} label="المستلم" id="dx-r" hint="يحدد الأقسام والحقول التي يجوز للمستلم تعديلها"><${Sel} id="dx-r" value=${dxR} onChange=${(v) => { setDxR(v); setDxSec(DX.RECIPIENTS[v].sections.slice()); }} placeholder=${false} options=${Object.entries(DX.RECIPIENTS).map(([k, r]) => [k, r.label])} /><//>
          ${dxR === 'technician' ? html`<${Field} label="الفني" id="dx-t"><${Sel} id="dx-t" value=${dxTech} onChange=${setDxTech} placeholder=${false} options=${s.technicians.map((x) => [x.id, x.name])} /><//>` : null}
        </div>
        <div className="field"><span className="flabel">الأقسام</span><div className="row" style=${{ gap: 14, flexWrap: 'wrap' }}>${DX.RECIPIENTS[dxR].sections.map((k) => html`<button key=${k} type="button" className=${'btn sm' + (dxSec.includes(k) ? '' : ' ghost')} aria-pressed=${dxSec.includes(k) ? 'true' : 'false'} onClick=${() => setDxSec((o) => o.includes(k) ? o.filter((x) => x !== k) : o.concat([k]))}>${dxSec.includes(k) ? html`<${Icon} n="check" s=${14} />` : null}${DX.BY[k].name}</button>`)}</div></div>
        <div className="row"><button className="btn primary" onClick=${() => exportData(false)} disabled=${!xOk || !dxSec.length || (dxR === 'technician' && !dxTech)}><${Icon} n="download" s=${16} />تصدير Excel بالبيانات الحالية</button>
          <button className="btn" onClick=${() => exportData(true)} disabled=${!xOk || !dxSec.length || (dxR === 'technician' && !dxTech)}><${Icon} n="download" s=${16} />تصدير حزمة تبادل (Excel + المرفقات)</button></div>
        <div className="formula">كل سجل يُصدَّر بمعرّفه الثابت وبصمة نسخته، وتحفظ المنصة نسخة التصدير لكشف التعارض. الأعمدة «(للاطلاع)» محمية. الأسطر الجديدة تدخل «بانتظار الاعتماد» أو «مسودة»، ولا يُعتمد شيء مالياً بالاستيراد، ولا يُحذف سجل لغيابه عن الملف. أعد الملف من «رفع الملف» أدناه.</div>
      </div>
    <//>` : null}

    <div className="grid g2">
      <${Panel} title="1 · تنزيل القالب" sub="قالب مستقل لكل دور">
        <div className="stack">
          <${Field} label="نوع الملف" id="tpl-kind"><${Sel} id="tpl-kind" value=${tk} onChange=${setTk} placeholder=${false} options=${[['accountant', 'قالب المحاسب — كل البيانات المالية'], ['technician', 'قالب الفني — وقود ومصروفات بانتظار الاعتماد'], ['management', 'قالب الإدارة — مشاريع وأوامر عمل'], ['partner', 'كشف حساب شريك — للقراءة فقط']]} /><//>
          ${tk === 'technician' ? html`<${Field} label="الفني صاحب القالب" id="tpl-tech"><${Sel} id="tpl-tech" value=${tTech} onChange=${setTTech} placeholder=${false} options=${s.technicians.map((x) => [x.id, x.name])} /><//>` : null}
          ${tk === 'partner' ? html`<${Field} label="الشريك" id="tpl-partner" hint=${'الفترة: من بداية السنة المالية ' + sd(s.settings.fiscalYearStart) + ' حتى اليوم'}><${Sel} id="tpl-partner" value=${tPartner} onChange=${setTPartner} placeholder=${false} options=${s.partners.map((x) => [x.id, x.name])} /><//>` : null}
          <p className="small" style=${{ margin: 0, lineHeight: 1.7 }}>${({ accountant: 'كل أوراق البيانات: الحسابات، الشركاء، المركبة، الفنيون، المشاريع، مساهمات الشركاء، المستخلصات، التحصيلات، المصروفات، الالتزامات القادمة.', technician: 'ورقتان: الوقود، مصروفات ميدانية. لا يُرحَّل أي سطر إلى الحسابات أو العهدة: كل الطلبات تدخل «بانتظار الاعتماد» في صفحة المصروفات حتى يعتمدها المخوّل.', management: 'ورقتان: المشاريع الجديدة وأوامر العمل. بيانات تشغيلية بلا أي أثر مالي.', partner: 'ملف Excel للقراءة فقط: ملخص أرصدة الشريك وحركاته من المحرك نفسه. لا يُقبل استيراده، وأي تعديل فيه لا يغيّر شيئاً.' })[tk]}</p>
          <div className="row"><button className="btn primary" onClick=${download} disabled=${!xOk || (tk === 'technician' && !tTech) || (tk === 'partner' && !tPartner)}><${Icon} n="download" s=${16} />${tk === 'partner' ? 'تصدير كشف الشريك' : 'تنزيل قالب Excel'}</button></div>
          <div className="formula">كل قالب يحمل رمزاً فريداً ومعرّفات عمليات معبأة مسبقاً وورقة مخفية تحدد نوعه وصاحبه. لا تغيّر أسماء الأوراق ولا صف العناوين.</div>
        </div>
      <//>
      <${Panel} title="2 · رفع الملف المعبّأ" sub="تُعرض معاينة قبل أي حفظ">
        <div className="stack">
          <label className="upload" htmlFor="imp-file" style=${{ cursor: 'pointer' }}><${Icon} n="extracts" s=${22} /><div className="stack" style=${{ gap: 4, minWidth: 0 }}><span className="small strong">${file ? file.name : 'اختر ملف Excel (‎.xlsx‎) أو حزمة تبادل (‎.zip‎)'}</span><input id="imp-file" ref=${fileRef} type="file" accept=".xlsx,.xls,.zip,application/zip,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange=${onFile} /></div></label>
          ${busy ? html`<div className="small muted">جارٍ قراءة الملف والتحقق من السطور…</div>` : null}
          ${err ? html`<${Callout} kind="err">${err}<//>` : null}
          <div className="formula">الرفع لا يغيّر أي بيانات. يُنفَّذ كل سطر تجريبياً على نسخة، بقواعد التحقق نفسها المستخدمة في الإدخال اليدوي، وتظهر النتيجة أدناه.</div>
        </div>
      <//>
    </div>

    ${lastRes ? html`<${Panel} title="نتيجة آخر دمج" sub=${lastRes.file + ' — ' + glLocalTs(lastRes.ts)} actions=${html`<button className="btn ghost sm" onClick=${() => setLastRes(null)}>إخفاء</button>`}>
      <div className="row" style=${{ gap: 16, flexWrap: 'wrap' }}>${Object.keys(lastRes.CATS).map((k) => html`<span key=${k} className="small">${lastRes.CATS[k]}: <b className="num">${lastRes.counts[k]}</b></span>`)}</div>
      ${lastRes.decisions && lastRes.decisions.length ? html`<div className="small muted" style=${{ marginTop: 6 }}>قرارات التعارض: ${lastRes.decisions.map((d) => d.sheet + ' ' + d.ref + ' ← ' + (d.applied ? 'طُبّقت نسخة الملف' : 'بقيت نسخة المنصة')).join('؛ ')}</div>` : null}
      <div className="small muted" style=${{ marginTop: 6 }}>التفاصيل والأسباب محفوظة في سجل التبادل أدناه.</div>
    <//>` : null}
    ${dry && dry.kind === 'data' ? html`<${DataPreview} key=${(file && file.name) + dry.okCount + dry.counts.conflict} dry=${dry} file=${file} onReset=${reset} onCommit=${commit} ack=${ack} setAck=${setAck} decide=${decide} />` : null}
    ${dry && dry.kind !== 'data' ? html`<section className="panel fade-in">
      <div className="panel-h"><h2>3 · المعاينة</h2><span className="sub">${file ? file.name : ''}</span>${dry.kindLabel ? html`<${Badge} c="gray">قالب ${dry.kindLabel}${dry.techName ? ' — ' + dry.techName : ''}<//>` : null}<span className="sp"></span><button className="btn sm" onClick=${reset}>إلغاء الملف</button></div>
      <div className="kpis" style=${{ border: 0, borderRadius: 0, borderBottom: '1px solid var(--line)' }}>
        <${Kpi} label="سطور جاهزة للاستيراد" raw=${dry.okCount} unit=${false} tone="ok" />
        <${Kpi} label="سطور بها أخطاء (لن تُستورد)" raw=${dry.onlyErr} unit=${false} tone=${dry.onlyErr ? 'err' : ''} />
        <${Kpi} label="تعارضات (معرّف استُخدم ببيانات مختلفة)" raw=${dry.conflictCount} unit=${false} tone=${dry.conflictCount ? 'err' : ''} />
        <${Kpi} label="مكررة — سبق استيرادها (تُتخطى)" raw=${dry.dupCount} unit=${false} />
        ${dry.summary.filter((x) => x.ok || x.err || x.dup).map((x) => html`<${Kpi} key=${x.key} label=${x.name} raw=${x.ok + ' / ' + (x.ok + x.err + x.dup)} unit=${false} sub=${x.err ? x.err + ' بها أخطاء أو تعارض' : x.dup ? x.dup + ' مكرر' : 'كلها صالحة'} tone=${x.err ? 'warn' : ''} />`)}
      </div>
      ${dry.warnings.length ? html`<div className="panel-b stack" style=${{ paddingBottom: 0 }}>${dry.warnings.map((w, i) => html`<${Callout} key=${i} kind="warn">${w}<//>`)}</div>` : null}
      <div className="filters"><${Seg} value=${show} onChange=${setShow} label="عرض السطور" options=${[['err', 'المرفوضة (' + dry.errCount + ')'], ['dup', 'المكررة (' + dry.dupCount + ')'], ['ok', 'الصالحة (' + dry.okCount + ')'], ['all', 'الكل']]} /><span className="sp"></span>${dry.errCount ? html`<button className="btn sm" onClick=${() => copyText(errCsv, toast)}><${Icon} n="copy" s=${15} />نسخ قائمة الأخطاء</button>` : null}</div>
      <${Table} rows=${rows} maxH=${460} empty=${html`<${Empty} title=${show === 'err' ? 'لا توجد أخطاء' : 'لا توجد سطور'} />`} cols=${[
        { key: 'ok', label: 'النتيجة', render: (r) => html`<${Badge} c=${({ ok: 'ok', err: 'err', conflict: 'err', dup: 'gray' })[r.kind] || 'err'}>${({ ok: 'جاهز', err: 'خطأ', conflict: 'تعارض', dup: 'مكرر' })[r.kind] || 'خطأ'}<//>` },
        { key: 'ref', label: 'المعرّف', render: (r) => r.ref ? html`<span className="num small" dir="ltr" style=${{ whiteSpace: 'nowrap' }}>${r.ref}</span>` : html`<span className="sub">—</span>` },
        { key: 'sheetName', label: 'الورقة' },
        { key: 'n', label: 'الصف', n: true, render: (r) => html`<span className="num">${r.n}</span>` },
        { key: 'label', label: 'السطر', render: (r) => html`<span className="small">${r.label}</span>` },
        { key: 'error', label: 'السبب', render: (r) => r.ok ? html`<span className="sub">—</span>` : html`<span className="small" style=${{ color: r.kind === 'dup' ? 'var(--muted)' : 'var(--err)' }}>${r.error}</span>` }]} />
      <div className="panel-b stack" style=${{ borderTop: '1px solid var(--line)' }}>
        ${dry.errCount && dry.okCount ? html`<label className="check"><input type="checkbox" checked=${ack} onChange=${(e) => setAck(e.target.checked)} /><span>أفهم أن ${dry.errCount} سطراً بها أخطاء أو تعارضات لن تُستورد، ويمكنني تصحيحها في الملف ورفعها لاحقاً. السطور المستوردة لن تتكرر عند إعادة الرفع، وستُحفظ الأخطاء في سجل التبادل.</span></label>` : null}
        <div className="row"><button className="btn primary" disabled=${!dry.okCount || (dry.errCount && !ack)} onClick=${commit}>${dry.okCount ? 'استيراد ' + dry.okCount + ' سطراً' : 'لا توجد سطور صالحة'}</button>
          <span className="small muted">بعد الاستيراد تتحدث لوحة التحكم والتقارير فوراً، ويمكن التراجع عنه ما لم تُسجَّل عمليات بعده.</span></div>
      </div>
    </section>` : null}


    <div className="grid g2">
      <${Panel} title="التراجع وسجل الاستيراد" tight>
        ${canUndo ? html`<div className="panel-b" style=${{ borderBottom: '1px solid var(--line)' }}><div className="row"><span className="small" style=${{ flex: 1 }}>آخر استيراد: <b>${undo.file}</b> — لم تُسجَّل عمليات بعده.</span><button className="btn sm danger" onClick=${doUndo}>التراجع عن آخر استيراد</button></div></div>` : null}
        <${Table} rows=${(s.imports || []).slice().reverse()} empty=${html`<${Empty} title="لم يُستورد أي ملف بعد" />`} cols=${[
          { key: 'date', label: 'التاريخ', render: (r) => html`<span className="num">${sd(r.date)}</span>` },
          { key: 'file', label: 'الملف' },
          { key: 'ok', label: 'المستورد', n: true, render: (r) => html`<span className="num">${r.ok}</span>` },
          { key: 'err', label: 'المتخطى', n: true, render: (r) => html`<span className="num">${r.err}</span>` },
          { key: 'role', label: 'بواسطة', render: (r) => ROLE_L[r.role] || r.role }]} />
      <//>
      <${Panel} title="النسخ الاحتياطي" sub="ملف واحد بكل البيانات">
        <div className="stack">
          <div className="row"><button className="btn" onClick=${exportBackup}><${Icon} n="download" s=${16} />تصدير نسخة احتياطية</button>
            ${can('settings') ? html`<label className="btn" htmlFor="bk-file" style=${{ cursor: 'pointer' }}><${Icon} n="reset" s=${16} />استعادة من نسخة</label><input id="bk-file" type="file" accept=".json,application/json" onChange=${onRestore} style=${{ position: 'absolute', width: 1, height: 1, opacity: 0 }} />` : null}</div>
          ${bkMsg ? html`<${Callout} kind=${bkMsg.kind}><b>${bkMsg.kind === 'err' ? 'رُفضت النسخة ' : 'تنبيهات النسخة '}${bkMsg.file}:</b> ${bkMsg.lines.join(' ')}<//>` : null}
          <div className="formula">النسخة الاحتياطية ملف JSON ببصمة تحقق (SHA-256) وأعداد السجلات. قبل أي استعادة تُفحص البصمة والبنية وتوازن القيود، وتُرفض النسخة المعدَّلة أو التالفة. الاستعادة تستبدل البيانات الحالية بالكامل، وتتطلب صلاحية المدير العام.</div>
          ${preFix ? html`<div className="calc-box"><div className="kv"><span>نسخة داخلية قبل الإصلاحات</span><span className="num small">${preFix.ts.slice(0, 16).replace('T', ' ')}</span></div>
            <div className="row" style=${{ marginTop: 6 }}>${dl ? html`<button className="btn sm" onClick=${() => saveFile('gridx-backup-pre-fixes.json', JSON.stringify(preFix.state, null, 1), toast)}><${Icon} n="download" s=${15} />تنزيلها</button>` : null}${can('settings') ? html`<button className="btn sm" onClick=${restorePreFix}><${Icon} n="reset" s=${15} />استعادتها</button>` : null}</div></div>` : null}
        </div>
      <//>
    </div>

    <${Panel} title="سجل الاستيراد والتصدير والأخطاء" sub=${(s.exchangeLog || []).length + ' عملية — يبقى عند الاستعادة والتراجع'} tight>
      <${Table} rows=${s.exchangeLog || []} maxH=${360} empty=${html`<${Empty} title="لا توجد عمليات تبادل مسجلة بعد">يُسجَّل هنا: تنزيل القوالب، الاستيراد، الملفات المرفوضة، تصدير النسخ واستعادتها، والتراجع.<//>`} cols=${[
        { key: 'ts', label: 'الوقت', render: (e) => html`<span className="num small">${glLocalTs(e.ts)}</span>` },
        { key: 'label', label: 'العملية', render: (e) => html`<${Badge} c=${/fail/.test(e.type) ? 'err' : e.type === 'undo' ? 'warn' : e.type === 'template' ? 'gray' : 'ok'}>${e.label}<//>` },
        { key: 'file', label: 'الملف', render: (e) => e.file ? html`<bdi className="small" dir="ltr">${e.file}</bdi>` : html`<span className="sub">—</span>` },
        { key: 'sha', label: 'البصمة', render: (e) => e.sha ? html`<span className="num small" dir="ltr" title=${e.sha}>${e.sha.slice(0, 8)}</span>` : html`<span className="sub">—</span>` },
        { key: 'counts', label: 'النتيجة', render: (e) => html`<span className="small">${e.counts ? (e.counts.ok != null ? 'جديد ' + e.counts.ok + ' · مكرر ' + (e.counts.dup || 0) + ' · تعارض ' + (e.counts.conflict || 0) + ' · خطأ ' + (e.counts.err || 0) : e.counts.records != null ? e.counts.records + ' سجل' : '') : (e.note || '—')}</span>` },
        { key: 'role', label: 'بواسطة', render: (e) => ROLE_L[e.role] || e.role || '—' },
        { key: 'errTotal', label: 'الأخطاء', render: (e) => e.errTotal ? html`<button className="btn sm" onClick=${() => copyText(toCSV(['الورقة', 'الصف', 'المعرّف', 'النوع', 'السبب'], e.errors.map((x) => [x.sheet || '', x.n || '', x.ref || '', ({ err: 'خطأ', conflict: 'تعارض', dup: 'مكرر' })[x.kind] || '', x.error || ''])).replace(/^\uFEFF/, ''), toast)} title=${'نسخ قائمة الأخطاء (' + e.errTotal + ')'}><${Icon} n="copy" s=${14} />${e.errTotal}</button>` : html`<span className="sub">—</span>` }]} />
    <//>
  </div>`;
}


/* ======================= الانتقال إلى التشغيل الفعلي ======================= */
// المعالج يجمع البيانات الفعلية في مسودة (في هذا المتصفح)، ثم يبني مساحة فعلية جديدة بعمليات المحرك نفسها
// (إنشاء حساب، شريك، مساهمة، مصروف، سداد) دون أي تعديل على المحرك أو القيود.
const GL_KEY = 'gridx.golive.draft';
const GL_DEMO_KEY = 'gridx.backup.demo';
const GL_PHRASE = 'أؤكد أن البيانات المدخلة صحيحة وأنني أبدأ التشغيل الفعلي.';
const GL_REPEAT_PHRASE = 'أفهم أن البدء من جديد سيستبدل البيانات الفعلية الحالية';
const GL_STEPS = [
  ['ratios', 'اعتماد نسب الشركاء الفعلية', 1], ['policy', 'تحديد أولوية رد مستحقات الشركاء مقابل التوزيع', 2], ['fy', 'مراجعة السنة المالية', 3],
  ['vat', 'مراجعة حالة التسجيل الضريبي وضريبة القيمة المضافة', 3], ['safety', 'تحديد حد الأمان النقدي', 3], ['doc', 'تحديد حد إلزامية المستند', 3],
  ['backup', 'تصدير نسخة احتياطية من البيانات التجريبية', 4, 1], ['balances', 'إدخال أرصدة البنك والصندوق والعهدة الافتتاحية', 5, 1],
  ['capital', 'إدخال مساهمات رأس المال الأصلية', 6, 1], ['setup', 'إدخال مصروفات التأسيس', 7], ['health', 'تشغيل فحص سلامة المنصة', 8, 1],
  ['accept', 'تشغيل اختبار القبول السريع', 8], ['bank', 'مطابقة رصيد البنك في المنصة مع كشف البنك', 8]
];
const GL_ST_L = { todo: ['gray', 'لم تبدأ'], doing: ['warn', 'قيد التنفيذ'], done: ['ok', 'مكتملة'] };
const GL_POLICY = { repay_first: 'سداد القروض والمستحقات قبل توزيع الأرباح', dist_first: 'توزيع الأرباح أولاً ثم سداد القروض والمستحقات', custom: 'سياسة مخصصة بنسب محددة' };
// قائمة إلزامية قبل إدخال الأرصدة الافتتاحية: كل بند يجب تأكيده قبل الانتقال
const GL_PRE = [
  ['bankStmt', 'هل لديك كشف بنك بتاريخ بدء التشغيل؟', 'نعم، لدي كشف البنك بتاريخ بدء التشغيل.'],
  ['cashCount', 'هل قمت بجرد النقدية الفعلية؟', 'نعم، جردت النقدية الفعلية.'],
  ['custodyCount', 'هل قمت بجرد العهدة الميدانية إن وجدت؟', 'نعم، جردت العهدة الميدانية، أو لا توجد عهدة.'],
  ['capDocs', 'هل لديك مستندات مساهمات رأس المال الأصلية؟', 'نعم، المستندات متوفرة.'],
  ['ratiosWritten', 'هل تم الاتفاق مع الشركاء على النسب كتابياً؟', 'نعم، النسب متفق عليها كتابياً.'],
  ['policySet', 'هل حددت أولوية رد مستحقات الشركاء مقابل التوزيع؟', 'نعم، حددت أولوية الرد.']
];
const glPreN = (d) => GL_PRE.filter(([k]) => d.pre && d.pre[k]).length;
const glPreDone = (d) => glPreN(d) === GL_PRE.length;
const GL_DIFF_MIN = 10;
// توثيق فرق مطابقة البنك: أسباب محددة مسبقاً، وحد للفروق الكبيرة يتطلب موافقة صريحة من المدير العام
const GL_DIFF_REASONS = [['outstanding_check', 'شيك صادر لم يُصرف بعد'], ['deposit_transit', 'إيداع في الطريق لم يظهر في الكشف'], ['bank_fees', 'رسوم أو عمولات بنكية غير مسجلة'], ['cash_count', 'فرق جرد نقدي غير مفسر'], ['other', 'سبب آخر']];
const GL_DIFF_LBL = Object.fromEntries(GL_DIFF_REASONS);
const GL_BIG_ABS = 5000, GL_BIG_PCT = 5, GL_APPROVAL_MIN = 30;
const GL_DIFF_WARN = 'ستبدأ المنصة بالرصيد المحسوب داخلها، وليس برصيد كشف البنك. سيظهر الفرق في تقرير بدء التشغيل ويجب تسويته لاحقاً في أول فترة.';
// الحد: 5,000 ريال أو 5% من رصيد الكشف، أيهما أكبر
const glBigLimit = (stmt) => Math.max(GL_BIG_ABS, G.r2(Math.abs(Number(stmt) || 0) * GL_BIG_PCT / 100));
function glDiffProblems(bd, big) {
  const P = [];
  if (!bd || !GL_DIFF_LBL[bd.reasonKey]) P.push('اختر سبب الفرق من القائمة.');
  else if (bd.reasonKey === 'other' && String(bd.detail || '').trim().length < GL_DIFF_MIN) P.push('اكتب تفصيل «سبب آخر» (' + GL_DIFF_MIN + ' أحرف على الأقل).');
  if (!bd || !bd.ack) P.push('أكّد أنك قرأت التحذير وأن الفرق سيُسوّى في أول فترة.');
  if (big) {
    const a = bd && bd.approval;
    if (!a || !a.ok || a.role !== 'manager') P.push('الفرق يتجاوز الحد المسموح: تلزم موافقة صريحة إضافية من المدير العام.');
    if (!a || String(a.reason || '').trim().length < GL_APPROVAL_MIN) P.push('اكتب سبباً مفصلاً للموافقة (' + GL_APPROVAL_MIN + ' حرفاً على الأقل).');
  }
  return P;
}
// التاريخ والوقت بتوقيت الجهاز (المحلي) لا بالتوقيت العالمي
const glLocalTs = (iso) => { const t = new Date(iso); if (isNaN(t)) return String(iso || ''); const p = (n) => String(n).padStart(2, '0'); return t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate()) + ' ' + p(t.getHours()) + ':' + p(t.getMinutes()); };
const GL_TASK_TITLE = 'تسوية فرق مطابقة البنك';
const GL_KEEP_MIN = 30;
// المهمة المفتوحة (إن وجدت) وتنبيهها: تُضاف إلى تنبيهات المحرك في الواجهة فقط دون تعديل المحرك
const glOpenTask = (s) => { const t = s && s.meta && s.meta.goLive && s.meta.goLive.bankTask; return t && t.status === 'open' ? t : null; };
const glAlerts = (s) => { const t = glOpenTask(s); return t ? [{ id: 'gl-bank-task', sev: 'warning', type: 'golive', title: 'مهمة مفتوحة: ' + GL_TASK_TITLE, detail: 'فرق موثق عند بدء التشغيل بمبلغ ' + money(t.diff) + ' ر.س (' + t.reason + '). يجب تسويته أو توثيق سبب استمراره لإغلاق المهمة.', page: 'data', days: null }] : []; };
const uiAlerts = (s) => G.alerts(s).concat(glAlerts(s));
const glDiffText = (bd) => (bd ? (GL_DIFF_LBL[bd.reasonKey] || '') + (String(bd.detail || '').trim() ? ' — ' + String(bd.detail).trim() : '') : '');
const glRead = () => { try { return JSON.parse(localStorage.getItem(GL_KEY)) || null; } catch (e) { return null; } };
const glWrite = (d) => { try { localStorage.setItem(GL_KEY, JSON.stringify(d)); } catch (e) {} };
let glSeq = 0;
const glk = () => 'k' + Date.now().toString(36) + (glSeq++);
function glInit(s) {
  const st = s.settings;
  return {
    v: 1, step: 0,
    partners: s.partners.map((p) => ({ key: glk(), name: p.name, role: p.role, split: p.role === 'capital' ? (st.capitalSplit[p.id] == null ? '' : st.capitalSplit[p.id]) : '' })),
    opPct: st.operatingPct, ratiosOk: false,
    policy: { mode: '', pct: '', note: '' }, policyOk: false,
    org: { orgName: st.orgName, fiscalYearStart: st.fiscalYearStart, fiscalYearEnd: st.fiscalYearEnd, vatRegistered: !!st.vatRegistered, vatRate: st.vatRate == null ? 15 : st.vatRate, cashSafetyAmount: st.cashSafetyAmount == null ? 10000 : st.cashSafetyAmount, docRequiredAbove: st.docRequiredAbove == null ? 1000 : st.docRequiredAbove }, orgOk: false,
    backup: { at: null, file: '', savedOutside: false },
    pre: {}, bankDiff: null,
    start: G.todayISO(),
    accounts: [{ key: glk(), type: 'bank', name: 'الحساب الجاري — البنك', opening: '', stmt: '', ref: '' }, { key: glk(), type: 'cash', name: 'الصندوق النقدي — المكتب', opening: '', stmt: '', ref: '' }, { key: glk(), type: 'custody', name: 'عهدة الفنيين الميدانية', opening: '', stmt: '', ref: '', optional: true }],
    balancesOk: false,
    capital: [], capitalOk: false,
    expenses: [], noExpenses: false, expensesOk: false,
    checks: null
  };
}
const glNum = (v) => (v === '' || v == null ? NaN : Number(v));
// تحقق كل خطوة: قائمة أخطاء تمنع الانتقال
function glErrors(s, d, step) {
  const E = [];
  if (step === 0) {
    const ops = d.partners.filter((p) => p.role === 'operating'); const caps = d.partners.filter((p) => p.role === 'capital');
    if (!d.partners.length) E.push('أضف الشركاء.');
    if (d.partners.some((p) => !String(p.name || '').trim())) E.push('أدخل اسم كل شريك.');
    if (new Set(d.partners.map((p) => String(p.name).trim())).size !== d.partners.length) E.push('يوجد اسم شريك مكرر.');
    if (ops.length > 1) E.push('النظام يدعم شريكاً تشغيلياً واحداً.');
    const op = glNum(d.opPct);
    if (!(op >= 0 && op <= 100)) E.push('حصة الشريك التشغيلي يجب أن تكون بين 0 و100.');
    if (!ops.length && op > 0) E.push('لا يوجد شريك تشغيلي؛ اجعل حصته 0% أو أضف الشريك التشغيلي.');
    if (caps.some((p) => !(glNum(p.split) >= 0 && glNum(p.split) <= 100))) E.push('أدخل نسبة كل شريك رأسمالي (بين 0 و100).');
    const tot = G.r2(caps.reduce((a, p) => a + (glNum(p.split) || 0), 0));
    if (caps.length && Math.abs(tot - 100) > 0.001) E.push('مجموع نسب الشركاء الرأسماليين ' + tot + '% ويجب أن يساوي 100% من حصتهم الجماعية.');
    if (Math.abs((op || 0) + (100 - (op || 0)) - 100) > 0.001) E.push('حصة التشغيلي + حصة الرأسماليين يجب أن تساوي 100%.');
    if (!d.ratiosOk) E.push('أكّد أن هذه هي النسب الفعلية المعتمدة.');
  }
  if (step === 1) {
    if (!d.policy.mode) E.push('اختر سياسة أولوية السداد.');
    if (d.policy.mode === 'custom' && !(glNum(d.policy.pct) >= 0 && glNum(d.policy.pct) <= 100)) E.push('حدد نسبة ما يُخصص لسداد القروض والمستحقات (بين 0 و100).');
    if (!d.policyOk) E.push('أكّد أن السياسة موثقة بين الشركاء.');
  }
  if (step === 2) {
    const o = d.org;
    if (!String(o.orgName || '').trim()) E.push('أدخل اسم المؤسسة.');
    if (!o.fiscalYearStart || !o.fiscalYearEnd || o.fiscalYearStart >= o.fiscalYearEnd) E.push('حدد بداية ونهاية السنة المالية (البداية قبل النهاية).');
    if (!(glNum(o.vatRate) >= 0 && glNum(o.vatRate) <= 100)) E.push('نسبة الضريبة الافتراضية بين 0 و100.');
    if (!(glNum(o.cashSafetyAmount) >= 0)) E.push('حد الأمان النقدي لا يكون سالباً أو فارغاً.');
    if (!(glNum(o.docRequiredAbove) >= 0)) E.push('حد إلزامية المستند لا يكون سالباً أو فارغاً.');
    if (!d.orgOk) E.push('أكّد مراجعة إعدادات المؤسسة.');
  }
  const preMsg = () => 'أكّد كل بنود قائمة «قبل إدخال الأرصدة الافتتاحية» (المؤكد ' + glPreN(d) + ' من ' + GL_PRE.length + ').';
  if (step === 3) {
    if (!d.backup.at && !d.backup.savedOutside) E.push('صدّر النسخة الاحتياطية أو أكّد حفظها خارج الجهاز قبل المتابعة.');
    if (!glPreDone(d)) E.push(preMsg());
  }
  if (step === 4) {
    if (!glPreDone(d)) E.push(preMsg());
    if (!d.start) E.push('حدد تاريخ بدء التشغيل.'); else if (d.start > G.todayISO()) E.push('تاريخ بدء التشغيل لا يكون في المستقبل.');
    const used = d.accounts.filter((a) => !a.optional || a.opening !== '' || a.stmt !== '');
    used.forEach((a) => {
      const n = G.ACCOUNT_TYPES[a.type] + (a.name ? ' «' + a.name + '»' : '');
      if (!String(a.name || '').trim()) E.push('أدخل اسم ' + G.ACCOUNT_TYPES[a.type] + '.');
      if (!(glNum(a.opening) >= 0)) E.push('أدخل الرصيد الافتتاحي لـ' + n + ' (صفر إن لم يوجد).');
      if (!(glNum(a.stmt) >= 0)) E.push('أدخل رصيد ' + n + (a.type === 'bank' ? ' حسب كشف البنك' : ' حسب العدّ الفعلي') + ' في تاريخ البدء.');
    });
    if (!used.some((a) => a.type === 'bank')) E.push('أدخل الحساب البنكي.');
    used.filter((a) => a.type === 'bank').forEach((a) => { if (!String(a.ref || '').trim()) E.push('أدخل رقم كشف البنك أو المرجع.'); });
  }
  if (step === 5) {
    if (!d.capital.length) E.push('أدخل مساهمة رأس مال أصلية واحدة على الأقل.');
    const lim = glNum(d.org.docRequiredAbove);
    d.capital.forEach((c, i) => {
      const n = 'المساهمة ' + (i + 1);
      if (!d.partners.some((p) => p.key === c.pkey)) E.push(n + ': اختر الشريك.');
      if (!(glNum(c.amount) > 0)) E.push(n + ': أدخل القيمة (أكبر من صفر).');
      if (!c.date) E.push(n + ': أدخل التاريخ.'); else if (c.date > G.todayISO()) E.push(n + ': التاريخ لا يكون في المستقبل.');
      if (c.kind === 'cash') {
        if (!c.accountKey || !glLiveAccounts(d).some((a) => a.key === c.accountKey)) E.push(n + ': اختر الحساب الذي استلم المبلغ.');
        if (glNum(c.amount) >= lim && !String(c.ref || '').trim()) E.push(n + ': المبالغ التي تبلغ ' + money(lim) + ' ريال أو أكثر تتطلب رقم الحوالة أو المستند.');
      } else {
        const miss = [];
        if (!String(c.assetDesc || '').trim()) miss.push('وصف الأصل'); if (!String(c.valuation || '').trim()) miss.push('طريقة التقييم');
        if (!String(c.ref || '').trim()) miss.push('رقم المستند المؤيد'); if (!(glNum(c.amount) > 0)) miss.push('القيمة');
        if (miss.length) E.push(n + ': ' + G.IN_KIND_MSG + ' الناقص: ' + miss.join('، ') + '.');
      }
    });
  }
  if (step === 6) {
    if (!d.expenses.length && !d.noExpenses) E.push('أدخل مصروفات التأسيس، أو أكّد أنه لا توجد مصروفات تأسيس.');
    const lim = glNum(d.org.docRequiredAbove);
    d.expenses.forEach((x, i) => {
      const n = 'المصروف ' + (i + 1);
      if (!x.date) E.push(n + ': أدخل التاريخ.'); else if (x.date > G.todayISO()) E.push(n + ': التاريخ لا يكون في المستقبل.');
      if (!x.category) E.push(n + ': اختر التصنيف.');
      if (!String(x.desc || '').trim()) E.push(n + ': أدخل وصفاً مختصراً.');
      if (!(glNum(x.amount) > 0)) E.push(n + ': أدخل المبلغ قبل الضريبة.');
      if (!(glNum(x.vat || 0) >= 0)) E.push(n + ': الضريبة لا تكون سالبة.');
      if (!x.payer) E.push(n + ': حدد من دفع المصروف.');
      if (x.payer === 'company' && !glLiveAccounts(d).some((a) => a.key === x.accountKey)) E.push(n + ': اختر الحساب الذي دُفع منه.');
      if (x.payer && x.payer !== 'company' && !d.partners.some((p) => p.key === x.payer)) E.push(n + ': الشريك الذي دفع غير موجود في الخطوة الأولى.');
      if ((glNum(x.amount) || 0) + (glNum(x.vat) || 0) >= lim && !String(x.ref || '').trim()) E.push(n + ': المبالغ التي تبلغ ' + money(lim) + ' ريال أو أكثر تتطلب رقم فاتورة أو حوالة أو صورة مستند.');
    });
  }
  return E;
}
const glLiveAccounts = (d) => d.accounts.filter((a) => !a.optional || a.opening !== '' || a.stmt !== '');
// بناء المساحة الفعلية المرشحة من المسودة بعمليات المحرك نفسها
function glBuild(s, d) {
  const errs = []; const ctx = { role: 'manager' };
  let st = window.GXImport.emptyState(s);
  st.meta.opsStart = d.start;
  Object.assign(st.settings, {
    orgName: d.org.orgName.trim(), fiscalYearStart: d.org.fiscalYearStart, fiscalYearEnd: d.org.fiscalYearEnd, vatRegistered: !!d.org.vatRegistered, vatHistory: [{ from: '0000-01-01', registered: !!d.org.vatRegistered, note: 'بدء التشغيل الفعلي' }],
    vatRate: Number(d.org.vatRate), cashSafetyAmount: Number(d.org.cashSafetyAmount), docRequiredAbove: Number(d.org.docRequiredAbove),
    operatingPct: Number(d.opPct), payoutPolicy: { mode: d.policy.mode, label: GL_POLICY[d.policy.mode] || '', pct: d.policy.mode === 'custom' ? Number(d.policy.pct) : null, note: d.policy.note || '' },
    // المخصصات المعتمدة من المالك تنتقل كما هي (مخصص الصيانة 5% وغيره)
    reserveRules: G.clone(s.settings.reserveRules), categories: s.settings.categories.slice(), capitalSplit: {}
  });
  const step = (label, name, payload) => { const r = G.run(st, name, payload, ctx); if (r.ok) st = r.state; else errs.push(label + ': ' + r.error); return r; };
  const accId = {};
  glLiveAccounts(d).forEach((a) => { const r = step('الحساب «' + a.name + '»', 'saveAccount', { name: a.name.trim(), type: a.type, opening: Number(a.opening) || 0 }); if (r.ok) accId[a.key] = (st.accounts.find((x) => x.name === a.name.trim()) || {}).id; });
  const pid = {};
  d.partners.forEach((p) => { const r = step('الشريك «' + p.name + '»', 'savePartner', { name: p.name.trim(), role: p.role, split: p.role === 'capital' ? Number(p.split) : '' }); if (r.ok) pid[p.key] = r.id; });
  step('الإعدادات', 'saveSettings', st.settings);
  const contribIds = [];
  d.capital.forEach((c, i) => {
    const inKind = c.kind === 'in_kind';
    const r = step('مساهمة رأس المال ' + (i + 1), 'addContribution', { partnerId: pid[c.pkey], date: c.date, amount: Number(c.amount), type: inKind ? 'in_kind' : 'capital', original: !inKind, purpose: inKind ? 'مساهمة عينية تأسيسية' : 'رأس المال التأسيسي', accountId: inKind ? null : accId[c.accountKey], method: inKind ? 'عيني' : c.method, ref: c.ref || '', valuation: c.valuation || '', assetDesc: c.assetDesc || '', status: 'approved' });
    if (r.ok) contribIds.push(r.id);
  });
  const expenseIds = [];
  d.expenses.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).forEach((x, i) => {
    const byP = x.payer !== 'company';
    const r = step('مصروف التأسيس «' + x.desc + '»', 'saveExpense', { date: x.date, category: x.category, desc: x.desc.trim(), vendor: x.vendor || '', projectId: null, amount: Number(x.amount), vat: Number(x.vat) || 0, docRef: x.ref || '', dueDate: '', capex: false, funding: byP ? 'partner' : 'company', partnerId: byP ? pid[x.payer] : null, notes: 'طريقة الدفع: ' + (x.method || '—') });
    if (!r.ok) return;
    expenseIds.push(r.id);
    if (!byP) { const tot = G.r2(Number(x.amount) + (Number(x.vat) || 0)); step('سداد مصروف التأسيس «' + x.desc + '»', 'payExpense', { expenseId: r.id, amount: tot, date: x.date, accountId: accId[x.accountKey], method: x.method || 'تحويل بنكي', ref: x.ref || '' }); }
  });
  return { state: st, errors: errs, accId, pid, contribIds, expenseIds };
}
// رصيد كل حساب كما تحسبه المنصة في تاريخ البدء مقابل الكشف أو العدّ الفعلي
function glMatch(st, d, accId) {
  const atStart = G.accountBalances(st, d.start);
  return glLiveAccounts(d).map((a) => { const x = atStart.find((y) => y.id === accId[a.key]); return { a, sys: x ? x.balance : NaN, stmt: Number(a.stmt) }; });
}
// مقارنة البنك: الفرق، وهل وُثّق سببه لهذه الفروق نفسها (أي تغيير في الأرصدة يُلغي التوثيق)
function glBankState(d, mm) {
  const rows = mm.filter((m) => m.a.type === 'bank').map((m) => { const df = G.r2(m.sys - m.stmt); const diff = Math.abs(df) > 0.01 || isNaN(df) ? df : 0; const limit = glBigLimit(m.stmt); return { key: m.a.key, name: m.a.name, ref: m.a.ref || '', sys: m.sys, stmt: m.stmt, diff, limit, big: isNaN(diff) || Math.abs(diff) > limit }; });
  const sig = rows.map((r) => r.key + ':' + r.diff).join('|');
  const diff = rows.some((r) => r.diff !== 0);
  const bd = d.bankDiff;
  const big = rows.some((r) => r.diff !== 0 && r.big);
  const documented = diff && !!bd && bd.sig === sig && !glDiffProblems(bd, big).length;
  return { rows, sig, diff, big, documented, total: G.r2(G.sum(rows, (r) => r.diff || 0)) };
}
const glBankCmp = (s, d) => { const b = glBuild(s, d); return glBankState(d, glMatch(b.state, d, b.accId)); };
// التحقق النهائي على المساحة المرشحة: سليم / تحذير / خطأ
function glChecks(s, d) {
  const b = glBuild(s, d); const st = b.state; const out = [];
  const add = (title, status, detail) => out.push({ title, status, detail });
  add('تنفيذ الإدخالات بعمليات المنصة', b.errors.length ? 'err' : 'ok', b.errors.length ? b.errors.join(' | ') : 'نُفذت كل الإدخالات دون رفض (الحسابات، الشركاء، المساهمات، المصروفات).');
  const hc = G.healthCheck(st);
  const hErr = hc.filter((x) => x.status === 'err'), hWarn = hc.filter((x) => x.status === 'warn');
  add('فحص سلامة المنصة (' + hc.length + ' فحصاً)', hErr.length ? 'err' : hWarn.length ? 'warn' : 'ok', hErr.length ? 'غير سليم: ' + hErr.map((x) => x.title).join('، ') : hWarn.length ? 'تنبيهات: ' + hWarn.map((x) => x.title).join('، ') : 'سليم ' + hc.length + ' من ' + hc.length + '.');
  let acc = [];
  try { acc = window.GXTests.runMandatory(G, window.GXSeed.buildSeed); } catch (e) { acc = [{ pass: false, name: 'تعذّر التشغيل: ' + e.message }]; }
  const accF = acc.filter((x) => !x.pass);
  add('اختبار القبول السريع (آلياً على نسخة مستقلة لا تمس بياناتك)', accF.length ? 'err' : 'ok', accF.length ? 'فشل: ' + accF.map((x) => x.name).join('، ') : 'نجح ' + acc.length + ' من ' + acc.length + '.');
  const lc = G.ledgerCheck(st);
  add('توازن القيود', lc.ok ? 'ok' : 'err', lc.ok ? 'إجمالي المدين = إجمالي الدائن (' + money(lc.tdr) + ' ر.س) والنقد مطابق للقيود.' : 'القيود غير متوازنة.');
  const pBad = st.partners.filter((p) => { const sm = G.partnerSummary(st, p.id); const cats = G.partnerStatement(st, p.id, null, null).cats; return cats.some((c) => Math.abs((sm.bal[c.cat] || 0) - c.closing) > 0.01); });
  const capOk = d.partners.every((p) => { const id = b.pid[p.key]; if (!id) return false; const want = G.sum(d.capital.filter((c) => c.pkey === p.key), (c) => Number(c.amount) || 0); return Math.abs((G.partnerSummary(st, id).bal.capital || 0) - want) < 0.01; });
  add('أرصدة الشركاء تطابق كشوف حساباتهم', pBad.length || !capOk ? 'err' : 'ok', pBad.length ? 'غير مطابق: ' + pBad.map((p) => p.name).join('، ') : !capOk ? 'رأس مال أحد الشركاء لا يساوي المساهمات المدخلة.' : st.partners.map((p) => { const sm = G.partnerSummary(st, p.id); return p.name + ': رأس مال ' + money(sm.bal.capital || 0) + (sm.bal.expense ? ' + مستحق عن مصروفات ' + money(sm.bal.expense) : ''); }).join(' | '));
  const bals = G.accountBalances(st); const tc = G.totalCash(st);
  add('النقد المتاح = بنك + صندوق + عهدة', Math.abs(tc - G.sum(bals, (a) => a.balance)) < 0.01 ? 'ok' : 'err', bals.map((a) => a.name + ' ' + money(a.balance)).join(' + ') + ' = ' + money(tc) + ' ر.س');
  const mm = glMatch(st, d, b.accId);
  const cashBad = mm.filter((m) => m.a.type !== 'bank' && Math.abs(m.sys - m.stmt) > 0.01);
  const bk = glBankState(d, mm);
  out.push({ k: 'bank', title: 'مطابقة رصيد البنك مع الكشف في تاريخ البدء', status: !bk.diff ? 'ok' : bk.documented ? 'warn' : 'err',
    detail: bk.rows.map((r) => r.name + ': المنصة ' + money(r.sys) + ' | الكشف ' + money(r.stmt) + (r.diff ? ' — الفرق ' + money(r.diff) : ' — مطابق')).join(' | ') +
      (!bk.diff ? '' : bk.documented ? ' | فرق موثق: ' + glDiffText(d.bankDiff) + (bk.big ? ' (يتجاوز الحد — بموافقة المدير العام)' : '') : '. صحّح الرصيد في خطوة «الأرصدة الافتتاحية» (هل يشمل الافتتاحي مساهمات أو مصروفات أدخلتها هنا أيضاً؟) أو وثّق سبب الفرق في خطوة «تأكيد البدء».') });
  add('مطابقة الصندوق والعهدة مع العدّ الفعلي', cashBad.length ? 'err' : 'ok', mm.filter((m) => m.a.type !== 'bank').map((m) => m.a.name + ': المنصة ' + money(m.sys) + ' | العدّ ' + money(m.stmt) + (Math.abs(m.sys - m.stmt) > 0.01 ? ' — غير مطابق' : ' — مطابق')).join(' | ') || 'لا يوجد صندوق أو عهدة.');
  const pe = d.expenses.filter((x) => x.payer !== 'company');
  if (pe.length) add('مصروفات دفعها الشركاء', 'ok', pe.length + ' مصروف، أُثبت كل منها مرة واحدة ونشأ مستحق للشريك دون خصم من نقدية المؤسسة.');
  if (d.capital.some((c) => c.kind === 'in_kind')) add('المساهمات العينية', 'warn', 'سُجّلت بحقوق الملكية بقيمتها المقدّرة ولا تدخل النقد. راجع التقييم مع محاسب.');
  return { at: new Date().toISOString(), items: out, err: out.filter((x) => x.status === 'err').length, warn: out.filter((x) => x.status === 'warn').length, ok: out.filter((x) => x.status === 'ok').length, build: b };
}
// حالة كل خطوة في قائمة التحقق
function glStatus(s, d) {
  const live = s.meta && s.meta.goLive;
  return GL_STEPS.map(([k, label, wstep, crit]) => {
    let st = 'todo';
    if (live && !d) st = 'done';
    else if (d) {
      const has = { ratios: d.ratiosOk && !glErrors(s, d, 0).length, policy: d.policyOk && !glErrors(s, d, 1).length, fy: d.orgOk, vat: d.orgOk, safety: d.orgOk, doc: d.orgOk,
        backup: !!(d.backup.at || d.backup.savedOutside), balances: d.balancesOk && !glErrors(s, d, 4).length, capital: d.capitalOk && !glErrors(s, d, 5).length, setup: d.expensesOk && !glErrors(s, d, 6).length };
      const chk = d.checks;
      const ci = (t) => chk && chk.items.find((x) => x.title.indexOf(t) === 0);
      if (k === 'health') st = ci('فحص سلامة') ? (ci('فحص سلامة').status === 'err' ? 'doing' : 'done') : 'todo';
      else if (k === 'accept') st = ci('اختبار القبول') ? (ci('اختبار القبول').status === 'err' ? 'doing' : 'done') : 'todo';
      else if (k === 'bank') st = ci('مطابقة رصيد البنك') ? (ci('مطابقة رصيد البنك').status === 'err' ? 'doing' : 'done') : 'todo';
      else if (has[k]) st = 'done';
      else if (d.step >= wstep - 1 || (k === 'ratios' && d.step > 0)) st = 'doing';
      if (live && d.done) st = 'done';
    }
    return { k, label, st, crit: !!crit, wstep };
  });
}
function GoLivePanel() {
  const { state: s, can, openModal } = useApp();
  const d = glRead();
  const rows = glStatus(s, d);
  const live = s.meta && s.meta.goLive;
  const crit = rows.filter((r) => r.crit && r.st !== 'done');
  const doneN = rows.filter((r) => r.st === 'done').length;
  return html`<${Panel} title="الانتقال إلى التشغيل الفعلي" sub=${live ? 'بدأ التشغيل الفعلي في ' + sd(live.date) : doneN + ' من ' + rows.length + ' خطوات مكتملة'} actions=${can('settings') ? html`<button className="btn primary sm" onClick=${() => openModal('golive', {})}>${live ? 'فتح معالج «بدء التشغيل الفعلي»' : d ? 'متابعة معالج «بدء التشغيل الفعلي»' : 'بدء معالج «بدء التشغيل الفعلي»'}</button>` : null}>
    ${live ? html`<${Callout} kind="ok">التشغيل الفعلي بدأ في <span className="num">${sd(live.date)}</span> — أكّده ${ROLE_L[live.role] || live.role} في <span className="num">${String(live.ts).slice(0, 16).replace('T', ' ')}</span>. التفاصيل في «تقرير بدء التشغيل الفعلي».<//>` : html`<div className="small muted" style=${{ marginBottom: 8 }}>البيانات الحالية تجريبية. المعالج يجمع بياناتك الفعلية خطوة بخطوة ويتحقق منها قبل البدء، ولا يحذف البيانات التجريبية قبل حفظ نسخة احتياطية منها.</div>`}
    ${live && live.bankTask ? (live.bankTask.status === 'open' ? html`<div className="callout warn gl-task" role="status"><${Icon} n="warn" s=${16} /><div style=${{ flex: 1, minWidth: 0 }}><b>مهمة مفتوحة: ${GL_TASK_TITLE}</b> — فرق <bdi dir="ltr" className="num">${money(live.bankTask.diff)}</bdi> ر.س (${live.bankTask.reason}). تبقى في «يحتاج إجراءً منك» والتنبيهات حتى تُسوّى أو يُوثَّق سبب استمرارها.</div><button className="btn sm" onClick=${() => openModal('glbank', {})}>${can('edit') ? 'تسوية أو إغلاق المهمة' : 'عرض المهمة'}</button></div>`
      : html`<div className="note gl-task">مهمة «${GL_TASK_TITLE}» مغلقة — ${live.bankTask.closeMethod === 'settle' ? 'بتسوية الفرق' : 'بتوثيق سبب استمراره'} — أغلقها ${ROLE_L[live.bankTask.closedBy] || live.bankTask.closedBy} في <span className="num">${glLocalTs(live.bankTask.closedAt)}</span>.</div>`) : null}
    <ol className="gl-list">${rows.map((r, i) => html`<li key=${r.k} className=${'gl-' + r.st}><span className="num gl-n">${i + 1}</span><span className="gl-t">${r.label}${r.crit ? html` <span className="small" style=${{ color: 'var(--err)' }}>(شرط للبدء)</span>` : null}</span><${Badge} c=${GL_ST_L[r.st][0]} plain>${GL_ST_L[r.st][1]}<//></li>`)}</ol>
    ${!live && crit.length ? html`<div className="note">زر البدء في المعالج لا يعمل قبل إكمال: ${crit.map((r) => r.label).join('، ')}.</div>` : null}
    <div className="note" style=${{ marginTop: 8 }}>تنبيه: البيانات محفوظة في هذا المتصفح على هذا الجهاز فقط ولا تتزامن بين الأجهزة أو المتصفحات. لا تعمل من جهازين في الوقت نفسه؛ اعتمد جهازاً واحداً، وانقل البيانات بينها بالنسخة الاحتياطية فقط.</div>
  <//>`;
}
const GL_WSTEPS = ['تأكيد نسب الشركاء', 'أولوية السداد', 'إعدادات المؤسسة', 'نسخة احتياطية', 'الأرصدة الافتتاحية', 'رأس المال الأصلي', 'مصروفات التأسيس', 'التحقق النهائي', 'تأكيد البدء'];
function GoLiveWizard({ onClose }) {
  const { state: s, setState, guard, role, toast, go } = useApp();
  const [d, setD] = useState(() => glRead() || glInit(s));
  const [showErr, setShowErr] = useState(false);
  const [typed, setTyped] = useState(''); const [typed2, setTyped2] = useState(''); const [confirming, setConfirming] = useState(false);
  const live = s.meta && s.meta.goLive;
  // أي تعديل في المسودة يُلغي نتيجة التحقق السابقة حتى يُعاد التحقق
  const upd = (fn) => setD((o) => { const n = G.clone(o); fn(n); n.checks = null; delete n.done; glWrite(n); return n; });
  const setStep = (k) => setD((o) => { const n = Object.assign({}, o, { step: k }); glWrite(n); return n; });
  const errs = d.step <= 6 ? glErrors(s, d, d.step) : [];
  // فرق مطابقة البنك وحده لا يمنع الوصول إلى خطوة التأكيد، لأنها مكان تصحيحه أو توثيقه؛ لكنه يمنع التأكيد
  const onlyBankErr = !!(d.checks && d.checks.err && d.checks.items.filter((x) => x.status === 'err').every((x) => x.k === 'bank'));
  const bankCmp = useMemo(() => (d.step === 8 ? glBankCmp(s, d) : null), [s, d]);
  const [df, setDf] = useState({ reasonKey: '', detail: '', ack: false, approve: false, apprReason: '' });
  const sdf = (k) => (e) => { const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value; setDf((o) => Object.assign({}, o, { [k]: v })); };
  const dfRecord = () => {
    const at = new Date().toISOString(); const big = !!(bankCmp && bankCmp.big);
    return { reasonKey: df.reasonKey, reasonLabel: GL_DIFF_LBL[df.reasonKey] || '', detail: df.detail.trim(), ack: !!df.ack, sig: bankCmp ? bankCmp.sig : '', total: bankCmp ? bankCmp.total : 0, at, role, big,
      approval: big && df.approve ? { ok: true, role, at, reason: df.apprReason.trim() } : null };
  };
  const dfProblems = bankCmp && bankCmp.diff ? glDiffProblems(dfRecord(), bankCmp.big) : [];
  const docDiff = () => {
    if (!bankCmp || !bankCmp.diff || dfProblems.length) return;
    const n = G.clone(d); n.bankDiff = dfRecord();
    runChecks(n); setDf({ reasonKey: '', detail: '', ack: false, approve: false, apprReason: '' }); toast('ok', 'وُثّق سبب الفرق وأُعيد التحقق.');
  };
  const undoDiff = () => { const n = G.clone(d); n.bankDiff = null; runChecks(n); };
  const next = () => {
    if (errs.length) { setShowErr(true); return; }
    if (d.step === 7 && (!d.checks || (d.checks.err && !onlyBankErr))) { setShowErr(true); return; }
    setShowErr(false); if (d.step === 6) { const c = glChecks(s, d); const n = Object.assign({}, d, { step: 7, checks: { at: c.at, items: c.items, err: c.err, warn: c.warn, ok: c.ok } }); glWrite(n); setD(n); return; } setStep(d.step + 1);
  };
  const back = () => { setShowErr(false); setStep(Math.max(0, d.step - 1)); };
  const runChecks = (dd) => { const c = glChecks(s, dd || d); const n = Object.assign({}, dd || d, { checks: { at: c.at, items: c.items, err: c.err, warn: c.warn, ok: c.ok } }); glWrite(n); setD(n); return c; };
  const backupNow = async () => {
    const file = 'gridx-backup-تجريبي-' + G.todayISO() + '.json';
    // مرحلة التحقق قبل النشر (2026-10-27): نسخة المعالج تضم محتوى المرفقات مثل النسخة الاحتياطية العادية
    let att = { files: [], missing: [] };
    try { att = await window.GXAtt.collect(s); } catch (e) { toast('err', 'تعذّرت قراءة المرفقات من هذا المتصفح (' + e.message + '). لم تُصدَّر النسخة.'); return; }
    if (att.missing.length) toast('warn', att.missing.length + ' مرفقاً مسجلاً لا يوجد محتواه في هذا المتصفح؛ لم يُضمَّن في النسخة.');
    const ok = await saveFile(file, window.GXExchange.buildBackup(s, { role, attachments: att.files, attachmentsMissing: att.missing }).text, toast);
    if (ok) upd((n) => { n.backup.at = new Date().toISOString(); n.backup.file = file; });
  };
  const P = (k) => d.partners.find((p) => p.key === k) || {};
  const accs = glLiveAccounts(d);
  const capTot = G.sum(d.capital, (c) => Number(c.amount) || 0);
  const crit = glStatus(s, d).filter((r) => r.crit && r.st !== 'done');
  const canCommit = d.checks && !d.checks.err && !crit.length;
  const commit = () => { if (!guard('goLive')) return;
    if (typed.trim() !== GL_PHRASE) return;
    if (live && typed2.trim() !== GL_REPEAT_PHRASE) return;
    const c = glChecks(s, d);
    if (c.err) { toast('err', 'ظهر خطأ في التحقق النهائي؛ لم يبدأ التشغيل.'); runChecks(d); return; }
    try { localStorage.setItem(GL_DEMO_KEY, JSON.stringify({ ts: new Date().toISOString(), state: s })); } catch (e) {}
    const st = G.clone(c.build.state);
    const bk = glBankState(d, glMatch(c.build.state, d, c.build.accId));
    if (bk.diff && !bk.documented) { toast('err', 'يوجد فرق في مطابقة البنك غير موثق؛ لم يبدأ التشغيل.'); runChecks(d); return; }
    const bankRec = { rows: bk.rows.map((r) => ({ name: r.name, sys: r.sys, stmt: r.stmt, diff: r.diff, ref: r.ref })), diff: bk.total, reason: bk.diff ? glDiffText(d.bankDiff) : '',
      doc: bk.diff ? { reasonKey: d.bankDiff.reasonKey, reasonLabel: GL_DIFF_LBL[d.bankDiff.reasonKey], detail: d.bankDiff.detail || '', role: d.bankDiff.role, at: d.bankDiff.at, big: bk.big, limits: bk.rows.filter((r) => r.diff).map((r) => r.limit), approval: d.bankDiff.approval || null } : null };
    const summary = { bankRec, date: d.start, cash: G.totalCash(st), capital: G.sum(st.partners, (p) => G.partnerSummary(st, p.id).bal.capital || 0), partners: st.partners.length,
      ratios: [['الشريك التشغيلي', Number(d.opPct)]].concat(d.partners.filter((p) => p.role === 'capital').map((p) => [p.name, Number(p.split)])), opPct: Number(d.opPct),
      policy: GL_POLICY[d.policy.mode] + (d.policy.mode === 'custom' ? ' (' + d.policy.pct + '% لسداد القروض والمستحقات)' : ''), setupCount: d.expenses.length, health: { err: c.err, warn: c.warn, ok: c.ok, items: c.items.map((x) => ({ title: x.title, status: x.status, detail: x.detail })) },
      backup: d.backup.file || (d.backup.savedOutside ? 'أكّد المستخدم حفظها خارج الجهاز' : ''), statements: accs.map((a) => ({ name: a.name, type: a.type, opening: Number(a.opening) || 0, stmt: Number(a.stmt), ref: a.ref || '' })) };
    st.meta.goLive = { date: d.start, ts: new Date().toISOString(), role, summary, contribIds: c.build.contribIds, expenseIds: c.build.expenseIds, repeat: live ? (live.count || 1) + 1 : 1, count: live ? (live.count || 1) + 1 : 1 };
    const desc = 'بدء التشغيل الفعلي بتاريخ ' + d.start + ' | النقد الافتتاحي ' + money(summary.cash) + ' | رأس المال ' + money(summary.capital) + ' | الشركاء ' + summary.partners + ' | السياسة: ' + summary.policy + ' | مصروفات التأسيس ' + summary.setupCount + ' | الفحص: سليم ' + c.ok + '، تحذير ' + c.warn + '، خطأ ' + c.err + ' | مطابقة البنك: ' + (bk.diff ? 'فرق ' + money(bk.total) + ' موثق — ' + bankRec.reason : 'مطابق للكشف') + (live ? ' | بدء متكرر بعد تحذير صريح' : '');
    // قيد مستقل في السجل لتوثيق فرق البنك: المقدار، السبب، التفصيل، من وثّق، ومتى
    const docLog = [];
    if (bk.diff) {
      const bd = d.bankDiff;
      const dl = dataLog(bd.role, 'توثيق فرق مطابقة البنك', 'الفرق ' + money(bk.total) + ' ر.س (' + bk.rows.filter((r) => r.diff).map((r) => r.name + ': المنصة ' + money(r.sys) + ' | الكشف ' + money(r.stmt)).join('، ') + ') | السبب: ' + GL_DIFF_LBL[bd.reasonKey] + ' | التفصيل: ' + (String(bd.detail || '').trim() || '—') + ' | وثّقه: ' + (ROLE_L[bd.role] || bd.role) + ' | التاريخ والوقت: ' + glLocalTs(bd.at) +
        (bk.big ? ' | الفرق يتجاوز الحد (' + money(Math.max.apply(null, bk.rows.filter((r) => r.diff).map((r) => r.limit))) + ' ر.س) — موافقة صريحة من ' + (ROLE_L[bd.approval.role] || bd.approval.role) + ' في ' + glLocalTs(bd.approval.at) + ': ' + bd.approval.reason : ''));
      docLog.push(Object.assign(dl, { ts: bd.at, date: String(bd.at).slice(0, 10), amount: bk.total }));
    }
    // مهمة مفتوحة لتسوية الفرق الموثق: تظهر في «يحتاج إجراءً منك» والتنبيهات حتى تُغلق
    if (bk.diff) {
      const tk = { id: G.uid('GLT'), title: GL_TASK_TITLE, status: 'open', createdAt: new Date().toISOString(), createdBy: role, start: d.start, diff: bk.total, reason: glDiffText(d.bankDiff),
        rows: bk.rows.filter((r) => r.diff).map((r) => ({ accountId: c.build.accId[r.key], name: r.name, sys: r.sys, stmt: r.stmt, diff: r.diff })) };
      st.meta.goLive.bankTask = tk;
      docLog.unshift(Object.assign(dataLog(role, 'إنشاء مهمة', 'أُنشئت مهمة مفتوحة «' + GL_TASK_TITLE + '» بمبلغ ' + money(bk.total) + ' ر.س — تبقى في «يحتاج إجراءً منك» والتنبيهات حتى تُغلق'), { amount: bk.total }));
    }
    st.log = [dataLog(role, live ? 'إعادة بدء التشغيل الفعلي' : 'بدء التشغيل الفعلي', desc, d.backup.file)].concat(docLog, st.log || []);
    if (!setState(window.GXExchange.carryLog(s, st))) return;
    const n = Object.assign({}, d, { done: st.meta.goLive.ts }); glWrite(n);
    toast('ok', 'بدأ التشغيل الفعلي. البيانات التجريبية محفوظة في النسخة الاحتياطية.');
    onClose(); go('reports', 'golive');
  };
  const preList = () => html`<section className="gl-pre" aria-label="قبل إدخال الأرصدة الافتتاحية">
    <div className="strong" style=${{ marginBottom: 4 }}>قبل إدخال الأرصدة الافتتاحية</div>
    <div className="small muted" style=${{ marginBottom: 8 }}>أكّد كل بند للانتقال إلى خطوة الأرصدة الافتتاحية — المؤكد <span className="num">${glPreN(d)}</span> من <span className="num">${GL_PRE.length}</span>.</div>
    <ol className="gl-list">${GL_PRE.map(([k, q, yes], i) => html`<li key=${k} className=${d.pre && d.pre[k] ? 'gl-done' : 'gl-todo'}><span className="num gl-n">${i + 1}</span><span className="gl-t"><span>${q}</span><label className="check" style=${{ marginTop: 4 }}><input type="checkbox" id=${'gl-pre-' + k} checked=${!!(d.pre && d.pre[k])} onChange=${(e) => { const v = e.target.checked; upd((n) => { n.pre = Object.assign({}, n.pre, { [k]: v }); }); }} /><span>${yes}</span></label></span></li>`)}</ol>
  </section>`;
  const stepBody = () => {
    switch (d.step) {
      case 0: {
        const caps = d.partners.filter((p) => p.role === 'capital'); const tot = G.r2(caps.reduce((a, p) => a + (glNum(p.split) || 0), 0));
        return html`<div className="stack" style=${{ gap: 10 }}>
          <${Callout} kind="warn">يجب أن تكون هذه النسب معتمدة باتفاق مكتوب بين الشركاء.<//>
          <div className="tbl-wrap"><table className="tbl gl-tbl"><thead><tr><th>اسم الشريك</th><th>النوع</th><th>النسبة من حصة الرأسماليين %</th><th></th></tr></thead><tbody>
            ${d.partners.map((p, i) => html`<tr key=${p.key}><td data-label="اسم الشريك"><input aria-label=${'اسم الشريك ' + (i + 1)} value=${p.name} onInput=${(e) => { const v = e.target.value; upd((n) => { n.partners[i].name = v; n.ratiosOk = false; }); }} /></td>
              <td data-label="النوع"><select aria-label=${'نوع الشريك ' + (i + 1)} value=${p.role} onChange=${(e) => { const v = e.target.value; upd((n) => { n.partners[i].role = v; n.ratiosOk = false; }); }}><option value="operating">تشغيلي</option><option value="capital">رأسمالي</option></select></td>
              <td data-label="النسبة">${p.role === 'capital' ? html`<input type="number" min="0" max="100" step="0.5" aria-label=${'نسبة ' + p.name} value=${p.split} onInput=${(e) => { const v = e.target.value; upd((n) => { n.partners[i].split = v; n.ratiosOk = false; }); }} />` : html`<span className="small muted">—</span>`}</td>
              <td><button type="button" className="btn ghost sm" onClick=${() => upd((n) => { n.partners.splice(i, 1); n.ratiosOk = false; })}>حذف</button></td></tr>`)}
          </tbody></table></div>
          <div className="row"><button type="button" className="btn sm" onClick=${() => upd((n) => { n.partners.push({ key: glk(), name: '', role: 'capital', split: '' }); n.ratiosOk = false; })}>إضافة شريك</button></div>
          <div className="form">
            <${Field} label="حصة الشريك التشغيلي من الأرباح %" id="gl-op"><input id="gl-op" type="number" min="0" max="100" value=${d.opPct} onInput=${(e) => { const v = e.target.value; upd((n) => { n.opPct = v; n.ratiosOk = false; }); }} /><//>
            <div className="field"><span className="flabel">حصة الشركاء الرأسماليين مجتمعين</span><div className="calc-box num strong">${G.r2(100 - (glNum(d.opPct) || 0))}%</div></div>
          </div>
          <div className="calc-box"><div className="kv"><span>التشغيلي + الرأسماليون</span><span><span className="num">${glNum(d.opPct) || 0}%</span> + <span className="num">${G.r2(100 - (glNum(d.opPct) || 0))}%</span> = <span className="num">100%</span></span></div>
            <div className=${'kv' + (Math.abs(tot - 100) > 0.001 ? ' tot' : '')}><span>مجموع نسب الرأسماليين داخل حصتهم</span><span style=${{ color: Math.abs(tot - 100) > 0.001 ? 'var(--err)' : '' }} data-gl-split="1"><span className="num">${tot}%</span> ${Math.abs(tot - 100) > 0.001 ? html`— يجب أن يساوي <span className="num">100%</span>` : '— صحيح'}</span></div></div>
          <label className="check"><input type="checkbox" id="gl-rok" checked=${!!d.ratiosOk} onChange=${(e) => { const v = e.target.checked; upd((n) => { n.ratiosOk = v; }); }} /><span>أؤكد أن هذه هي النسب الفعلية المعتمدة بين الشركاء.</span></label>
        </div>`;
      }
      case 1: return html`<div className="stack" style=${{ gap: 10 }}>
        <${Callout} kind="warn">هذا القرار يؤثر على التوزيعات الجديدة فقط، ويجب توثيقه بين الشركاء.<//>
        <div className="radio-cards" style=${{ gridTemplateColumns: '1fr' }}>${Object.entries(GL_POLICY).map(([k, l]) => html`<label key=${k} className=${d.policy.mode === k ? 'on' : ''}><input type="radio" name="gl-pol" checked=${d.policy.mode === k} onChange=${() => upd((n) => { n.policy.mode = k; n.policyOk = false; })} /><span>${l}</span></label>`)}</div>
        ${d.policy.mode === 'custom' ? html`<div className="form"><${Field} label="نسبة ما يُخصص من المبلغ المتاح لسداد القروض والمستحقات قبل التوزيع %" id="gl-pp"><input id="gl-pp" type="number" min="0" max="100" value=${d.policy.pct} onInput=${(e) => { const v = e.target.value; upd((n) => { n.policy.pct = v; }); }} /><//></div>` : null}
        <${Field} label="ملاحظة أو رقم محضر الاتفاق (اختياري)" id="gl-pn"><input id="gl-pn" value=${d.policy.note} onInput=${(e) => { const v = e.target.value; upd((n) => { n.policy.note = v; }); }} /><//>
        <div className="note">للعلم: المنصة تخصم تلقائياً قبل حساب الحد الآمن للتوزيع مستحقات الشركاء القائمة (السلف والمصروفات التي دفعوها والأرباح غير المصروفة) والقروض المستحقة خلال أفق الالتزامات. السياسة المختارة هنا تُوثَّق وتُعرض عند التوزيع لتلتزم بها عند الاعتماد.</div>
        <label className="check"><input type="checkbox" id="gl-pok" checked=${!!d.policyOk} onChange=${(e) => { const v = e.target.checked; upd((n) => { n.policyOk = v; }); }} /><span>أؤكد أن هذه السياسة متفق عليها وموثقة بين الشركاء.</span></label>
      </div>`;
      case 2: { const o = d.org; const so = (k) => (e) => { const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value; upd((n) => { n.org[k] = v; n.orgOk = false; }); };
        return html`<div className="stack" style=${{ gap: 10 }}><div className="form">
          <${Field} label="اسم المؤسسة" id="gl-on" full><input id="gl-on" value=${o.orgName} onInput=${so('orgName')} /><//>
          <${Field} label="بداية السنة المالية" id="gl-fs"><input id="gl-fs" type="date" value=${o.fiscalYearStart} onInput=${so('fiscalYearStart')} /><//>
          <${Field} label="نهاية السنة المالية" id="gl-fe"><input id="gl-fe" type="date" value=${o.fiscalYearEnd} onInput=${so('fiscalYearEnd')} /><//>
          <${Field} label="العملة" id="gl-cur"><input id="gl-cur" value="ريال سعودي (SAR)" readOnly /><//>
          <${Field} label="نسبة ضريبة القيمة المضافة الافتراضية %" id="gl-vr"><input id="gl-vr" type="number" min="0" max="100" value=${o.vatRate} onInput=${so('vatRate')} /><//>
          <label className="check full"><input type="checkbox" id="gl-vreg" checked=${!!o.vatRegistered} onChange=${so('vatRegistered')} /><span>المؤسسة مسجلة في ضريبة القيمة المضافة (ضريبة المدخلات قابلة للاسترداد)</span></label>
          <${Field} label="حد الأمان النقدي (ر.س)" id="gl-cs" hint="مبلغ يبقى في الحسابات دائماً ولا يُوزّع."><input id="gl-cs" type="number" min="0" value=${o.cashSafetyAmount} onInput=${so('cashSafetyAmount')} /><//>
          <${Field} label="حد إلزامية المستند (ر.س)" id="gl-dl" hint="المبالغ التي تبلغه أو أكثر تتطلب رقم مستند."><input id="gl-dl" type="number" min="0" value=${o.docRequiredAbove} onInput=${so('docRequiredAbove')} /><//>
        </div>
        <div className="note">تحقّق من حالة التسجيل الضريبي ومتطلبات الفوترة الإلكترونية مع محاسب أو مع هيئة الزكاة والضريبة والجمارك؛ المنصة لا تتحقق من ذلك.</div>
        <label className="check"><input type="checkbox" id="gl-ook" checked=${!!d.orgOk} onChange=${(e) => { const v = e.target.checked; upd((n) => { n.orgOk = v; }); }} /><span>راجعت إعدادات المؤسسة وهي صحيحة.</span></label></div>`; }
      case 3: return html`<div className="stack" style=${{ gap: 10 }}>
        <${Callout} kind="warn">البيانات الحالية محفوظة في هذا المتصفح فقط. احتفظ بالنسخة الاحتياطية في مكان آمن خارج الجهاز.<//>
        <div className="row"><button type="button" className="btn primary" onClick=${backupNow}><${Icon} n="download" s=${16} />تصدير نسخة احتياطية الآن</button>
          ${d.backup.at ? html`<${Badge} c="ok" plain>صُدّرت ${d.backup.file} — ${String(d.backup.at).slice(0, 16).replace('T', ' ')}<//>` : null}</div>
        <label className="check"><input type="checkbox" id="gl-bko" checked=${!!d.backup.savedOutside} onChange=${(e) => { const v = e.target.checked; upd((n) => { n.backup.savedOutside = v; }); }} /><span>حفظتُ النسخة الاحتياطية خارج هذا الجهاز (بريد، تخزين سحابي، أو ذاكرة خارجية).</span></label>
        <div className="note">هذه النسخة هي الطريقة الوحيدة لاسترجاع البيانات التجريبية بعد البدء، من الإعدادات ← البيانات ← «استعادة من نسخة».</div>
        ${preList()}</div>`;
      case 4: if (!glPreDone(d)) return html`<div className="stack" style=${{ gap: 10 }}>${preList()}</div>`;
        return html`<div className="stack" style=${{ gap: 10 }}>
        <${Callout} kind="warn">يجب أن تطابق الأرصدة الافتتاحية كشف البنك والنقدية الفعلية في تاريخ بدء التشغيل.<//>
        <div className="form"><${Field} label="تاريخ بدء التشغيل" id="gl-sd"><input id="gl-sd" type="date" value=${d.start} onInput=${(e) => { const v = e.target.value; upd((n) => { n.start = v; n.balancesOk = false; }); }} /><//></div>
        ${d.accounts.map((a, i) => html`<div key=${a.key} className="calc-box"><div className="strong small" style=${{ marginBottom: 6 }}>${G.ACCOUNT_TYPES[a.type]}${a.optional ? ' (إن وجدت — اتركها فارغة إن لم توجد)' : ''}</div><div className="form">
          <${Field} label="اسم الحساب" id=${'gl-an' + i}><input id=${'gl-an' + i} value=${a.name} onInput=${(e) => { const v = e.target.value; upd((n) => { n.accounts[i].name = v; n.balancesOk = false; }); }} /><//>
          <${Field} label="الرصيد الافتتاحي" id=${'gl-ao' + i} hint="الرصيد قبل المساهمات والمصروفات التي ستدخلها في الخطوتين التاليتين (غالباً صفر لحساب جديد)."><input id=${'gl-ao' + i} type="number" min="0" step="0.01" value=${a.opening} onInput=${(e) => { const v = e.target.value; upd((n) => { n.accounts[i].opening = v; n.balancesOk = false; }); }} /><//>
          <${Field} label=${a.type === 'bank' ? 'الرصيد حسب كشف البنك في تاريخ البدء' : 'الرصيد حسب العدّ الفعلي في تاريخ البدء'} id=${'gl-as' + i}><input id=${'gl-as' + i} type="number" min="0" step="0.01" value=${a.stmt} onInput=${(e) => { const v = e.target.value; upd((n) => { n.accounts[i].stmt = v; n.balancesOk = false; }); }} /><//>
          ${a.type === 'bank' ? html`<${Field} label="رقم كشف البنك أو المرجع" id=${'gl-ar' + i}><input id=${'gl-ar' + i} value=${a.ref} onInput=${(e) => { const v = e.target.value; upd((n) => { n.accounts[i].ref = v; n.balancesOk = false; }); }} /><//>` : null}
        </div></div>`)}
        <div className="note">الرصيد حسب الكشف يُقارن في التحقق النهائي بما تحسبه المنصة في تاريخ البدء: الافتتاحي + المساهمات المودعة − مصروفات التأسيس المدفوعة حتى ذلك التاريخ. أي فرق يمنع البدء حتى يُصحَّح الرصيد أو يُوثَّق سبب فرق البنك.</div>
        <label className="check"><input type="checkbox" id="gl-bok" checked=${!!d.balancesOk} onChange=${(e) => { const v = e.target.checked; upd((n) => { n.balancesOk = v; }); }} /><span>راجعت الأرصدة مقابل كشف البنك والعدّ الفعلي.</span></label></div>`;
      case 5: return html`<div className="stack" style=${{ gap: 10 }}>
        <div className="note">المساهمة النقدية تدخل الحساب الذي تختاره. المساهمة العينية (معدات أو أدوات) لا تدخل البنك أو الصندوق، ولا تُعتمد قبل وصف الأصل وطريقة التقييم والمستند والقيمة.</div>
        ${d.capital.map((c, i) => { const sc = (k) => (e) => { const v = e.target.value; upd((n) => { n.capital[i][k] = v; n.capitalOk = false; }); }; const pp = P(c.pkey);
          return html`<div key=${c.key} className="calc-box"><div className="row" style=${{ justifyContent: 'space-between' }}><b className="small">المساهمة ${i + 1}${pp.name ? ' — ' + pp.name + ' (' + (pp.role === 'operating' ? 'تشغيلي' : 'رأسمالي') + ')' : ''}</b><button type="button" className="btn ghost sm" onClick=${() => upd((n) => { n.capital.splice(i, 1); n.capitalOk = false; })}>حذف</button></div><div className="form">
            <${Field} label="الشريك" id=${'gl-cp' + i}><select id=${'gl-cp' + i} value=${c.pkey} onChange=${sc('pkey')}><option value="">اختر</option>${d.partners.map((p) => html`<option key=${p.key} value=${p.key}>${p.name} (${p.role === 'operating' ? 'تشغيلي' : 'رأسمالي'})</option>`)}</select><//>
            <${Field} label="نوع المساهمة" id=${'gl-ck' + i}><select id=${'gl-ck' + i} value=${c.kind} onChange=${sc('kind')}><option value="cash">نقدية</option><option value="in_kind">عينية</option></select><//>
            <${Field} label=${c.kind === 'in_kind' ? 'القيمة المقدّرة' : 'قيمة المساهمة الأصلية'} id=${'gl-ca' + i}><input id=${'gl-ca' + i} type="number" min="0" step="0.01" value=${c.amount} onInput=${sc('amount')} /><//>
            <${Field} label="تاريخ المساهمة" id=${'gl-cd' + i}><input id=${'gl-cd' + i} type="date" value=${c.date} onInput=${sc('date')} /><//>
            ${c.kind === 'cash' ? html`<${Field} label="طريقة الدفع" id=${'gl-cm' + i}><select id=${'gl-cm' + i} value=${c.method} onChange=${sc('method')}>${METHODS.slice(0, 4).map((m) => html`<option key=${m} value=${m}>${m}</option>`)}</select><//>
              <${Field} label="الحساب المستلِم" id=${'gl-cc' + i}><select id=${'gl-cc' + i} value=${c.accountKey} onChange=${sc('accountKey')}><option value="">اختر</option>${accs.map((a) => html`<option key=${a.key} value=${a.key}>${a.name}</option>`)}</select><//>` : html`
              <${Field} label="وصف الأصل" id=${'gl-cx' + i} full><input id=${'gl-cx' + i} value=${c.assetDesc} onInput=${sc('assetDesc')} /><//>
              <${Field} label="طريقة التقييم" id=${'gl-cv' + i}><input id=${'gl-cv' + i} value=${c.valuation} onInput=${sc('valuation')} placeholder="مثال: فاتورة الشراء الأصلية" /><//>`}
            <${Field} label=${c.kind === 'in_kind' ? 'رقم المستند المؤيد' : 'رقم المرجع أو المستند'} id=${'gl-cr' + i}><input id=${'gl-cr' + i} value=${c.ref} onInput=${sc('ref')} /><//>
          </div></div>`; })}
        <div className="row"><button type="button" className="btn sm" onClick=${() => upd((n) => { n.capital.push({ key: glk(), pkey: '', kind: 'cash', amount: '', date: n.start, method: 'تحويل بنكي', accountKey: (glLiveAccounts(n).find((a) => a.type === 'bank') || {}).key || '', ref: '', assetDesc: '', valuation: '' }); n.capitalOk = false; })}><${Icon} n="plus" s=${14} />إضافة مساهمة</button><span className="small muted">الإجمالي <span className="num">${money(capTot)}</span> ر.س</span></div>
        <label className="check"><input type="checkbox" id="gl-cok" checked=${!!d.capitalOk} onChange=${(e) => { const v = e.target.checked; upd((n) => { n.capitalOk = v; }); }} /><span>راجعت مساهمات رأس المال الأصلية ومستنداتها.</span></label></div>`;
      case 6: return html`<div className="stack" style=${{ gap: 10 }}>
        <div className="note">مصروف دفعه شريك من ماله: يُسجَّل مصروفاً مرة واحدة، ويُضاف المبلغ مستحقاً للشريك، ولا يُخصم من نقدية المؤسسة. مصروف دفعته المؤسسة: يُسجَّل ويُسدَّد من الحساب الذي تختاره. المشاريع لم تُنشأ بعد في البيانات الفعلية، لذلك تُسجَّل مصروفات التأسيس مصروفات عامة.</div>
        ${d.expenses.map((x, i) => { const sx = (k) => (e) => { const v = e.target.value; upd((n) => { n.expenses[i][k] = v; n.expensesOk = false; }); };
          return html`<div key=${x.key} className="calc-box"><div className="row" style=${{ justifyContent: 'space-between' }}><b className="small">مصروف ${i + 1}</b><button type="button" className="btn ghost sm" onClick=${() => upd((n) => { n.expenses.splice(i, 1); n.expensesOk = false; })}>حذف</button></div><div className="form">
            <${Field} label="التاريخ" id=${'gl-xd' + i}><input id=${'gl-xd' + i} type="date" value=${x.date} onInput=${sx('date')} /><//>
            <${Field} label="التصنيف" id=${'gl-xc' + i}><select id=${'gl-xc' + i} value=${x.category} onChange=${sx('category')}>${s.settings.categories.map((c) => html`<option key=${c} value=${c}>${c}</option>`)}</select><//>
            <${Field} label="الوصف" id=${'gl-xs' + i} full><input id=${'gl-xs' + i} value=${x.desc} onInput=${sx('desc')} /><//>
            <${Field} label="المبلغ قبل الضريبة" id=${'gl-xa' + i}><input id=${'gl-xa' + i} type="number" min="0" step="0.01" value=${x.amount} onInput=${sx('amount')} /><//>
            <${Field} label="ضريبة القيمة المضافة" id=${'gl-xv' + i}><input id=${'gl-xv' + i} type="number" min="0" step="0.01" value=${x.vat} onInput=${sx('vat')} /><//>
            <${Field} label="المورد أو المستفيد" id=${'gl-xn' + i}><input id=${'gl-xn' + i} value=${x.vendor} onInput=${sx('vendor')} /><//>
            <${Field} label="من دفع" id=${'gl-xp' + i}><select id=${'gl-xp' + i} value=${x.payer} onChange=${sx('payer')}><option value="company">المؤسسة</option>${d.partners.map((p) => html`<option key=${p.key} value=${p.key}>الشريك ${p.name}</option>`)}</select><//>
            <${Field} label="طريقة الدفع" id=${'gl-xm' + i}><select id=${'gl-xm' + i} value=${x.method} onChange=${sx('method')}>${METHODS.slice(0, 4).concat(['دفع شخصي']).map((m) => html`<option key=${m} value=${m}>${m}</option>`)}</select><//>
            ${x.payer === 'company' ? html`<${Field} label="دُفع من حساب" id=${'gl-xk' + i}><select id=${'gl-xk' + i} value=${x.accountKey} onChange=${sx('accountKey')}><option value="">اختر</option>${accs.map((a) => html`<option key=${a.key} value=${a.key}>${a.name}</option>`)}</select><//>` : null}
            <${Field} label="رقم الفاتورة أو المرجع" id=${'gl-xr' + i}><input id=${'gl-xr' + i} value=${x.ref} onInput=${sx('ref')} /><//>
          </div></div>`; })}
        <div className="row"><button type="button" className="btn sm" onClick=${() => upd((n) => { n.expenses.push({ key: glk(), date: n.start, category: s.settings.categories.includes('مصروفات تأسيس') ? 'مصروفات تأسيس' : s.settings.categories[0], desc: '', amount: '', vat: 0, vendor: '', payer: 'company', method: 'تحويل بنكي', accountKey: (glLiveAccounts(n).find((a) => a.type === 'bank') || {}).key || '', ref: '' }); n.noExpenses = false; n.expensesOk = false; })}><${Icon} n="plus" s=${14} />إضافة مصروف تأسيس</button>
          <span className="small muted">${d.expenses.length} مصروف — الإجمالي <span className="num">${money(G.sum(d.expenses, (x) => (Number(x.amount) || 0) + (Number(x.vat) || 0)))}</span> ر.س</span></div>
        ${!d.expenses.length ? html`<label className="check"><input type="checkbox" id="gl-xno" checked=${!!d.noExpenses} onChange=${(e) => { const v = e.target.checked; upd((n) => { n.noExpenses = v; }); }} /><span>لا توجد مصروفات تأسيس.</span></label>` : null}
        <label className="check"><input type="checkbox" id="gl-xok" checked=${!!d.expensesOk} onChange=${(e) => { const v = e.target.checked; upd((n) => { n.expensesOk = v; }); }} /><span>راجعت مصروفات التأسيس ومن دفع كل مصروف.</span></label></div>`;
      case 7: { const c = d.checks; return html`<div className="stack" style=${{ gap: 10 }}>
        <div className="row"><button type="button" className="btn" onClick=${() => runChecks()}>إعادة التحقق</button>${c ? html`<span className="small muted">آخر تحقق ${String(c.at).slice(11, 16)} — سليم ${c.ok} | تحذير ${c.warn} | خطأ ${c.err}</span>` : null}</div>
        ${c ? html`<div className="gl-checks">${c.items.map((x, i) => html`<div key=${i} className=${'gl-chk gl-' + x.status}><${Badge} c=${x.status === 'ok' ? 'ok' : x.status === 'warn' ? 'warn' : 'err'}>${x.status === 'ok' ? 'سليم' : x.status === 'warn' ? 'تحذير' : 'خطأ يجب إصلاحه'}<//><div><b className="small">${x.title}</b><div className="small muted">${x.detail}</div></div></div>`)}</div>
          ${c.err && onlyBankErr ? html`<${Callout} kind="err">يوجد فرق بين رصيد البنك في المنصة وكشف البنك. انتقل إلى «تأكيد البدء» لتصحيح الرصيد أو توثيق سبب الفرق؛ التأكيد ممنوع حتى ذلك.<//>` : c.err ? html`<${Callout} kind="err">يوجد ${c.err} خطأ يجب إصلاحه قبل البدء. ارجع إلى الخطوة المعنية وصحّحها ثم أعد التحقق.<//>` : html`<${Callout} kind="ok">لا توجد أخطاء حرجة. يمكنك الانتقال إلى تأكيد البدء.<//>`}` : html`<div className="note">اضغط «إعادة التحقق».</div>`}
      </div>`; }
      case 8: { const c = d.checks || { ok: 0, warn: 0, err: 1 }; const op = glNum(d.opPct) || 0;
        return html`<div className="stack" style=${{ gap: 10 }}>
        ${live ? html`<${Callout} kind="err">تنبيه: التشغيل الفعلي بدأ سابقاً في ${sd(live.date)}. البدء من جديد سيستبدل كل البيانات الفعلية الحالية في هذا المتصفح. صدّر نسخة احتياطية من البيانات الحالية أولاً.<//>` : null}
        <div className="calc-box">
          <div className="kv"><span>تاريخ بدء التشغيل</span><span className="num">${sd(d.start)}</span></div>
          <div className="kv"><span>النقد الافتتاحي في تاريخ البدء</span><${M} v=${G.sum(accs, (a) => Number(a.stmt) || 0)} /></div>
          <div className="kv"><span>رأس المال المسجل</span><${M} v=${capTot} /></div>
          <div className="kv"><span>عدد الشركاء</span><span className="num">${d.partners.length}</span></div>
          <div className="kv"><span>النسب المعتمدة</span><span className="small">التشغيلي ${op}% | الرأسماليون ${G.r2(100 - op)}%: ${d.partners.filter((p) => p.role === 'capital').map((p) => p.name + ' ' + p.split + '%').join('، ')}</span></div>
          <div className="kv"><span>سياسة أولوية السداد</span><span className="small">${GL_POLICY[d.policy.mode] || '—'}${d.policy.mode === 'custom' ? ' (' + d.policy.pct + '%)' : ''}</span></div>
          <div className="kv"><span>عدد مصروفات التأسيس</span><span className="num">${d.expenses.length}</span></div>
          <div className="kv"><span>نتيجة فحص السلامة</span><span className="small">سليم ${c.ok} | تحذير ${c.warn} | خطأ ${c.err}</span></div>
        </div>
        ${bankCmp ? html`<section className="gl-rec" aria-label="مطابقة البنك">
          <div className="strong small" style=${{ marginBottom: 6 }}>مطابقة رصيد البنك في تاريخ البدء (${sd(d.start)})</div>
          ${bankCmp.rows.map((r) => html`<div key=${r.key} className="calc-box" data-gl-rec=${r.diff ? 'diff' : 'ok'}>
            ${bankCmp.rows.length > 1 ? html`<div className="small strong" style=${{ marginBottom: 4 }}>${r.name}</div>` : null}
            <div className="kv"><span>رصيد البنك المدخل في المنصة</span><${M} v=${r.sys} /></div>
            <div className="kv"><span>رصيد البنك في كشف البنك${r.ref ? html` (<bdi dir="ltr">${r.ref}</bdi>)` : ''}</span><${M} v=${r.stmt} /></div>
            <div className="kv tot"><span>فرق المطابقة</span>${r.diff ? html`<span style=${{ color: 'var(--err)' }}><${M} v=${r.diff} /></span>` : html`<span className="small" style=${{ color: 'var(--ok)' }}>لا يوجد فرق</span>`}</div>
            ${r.diff ? html`<div className="kv"><span className="small muted">حد الفرق دون موافقة إضافية (5,000 أو 5% من الكشف، أيهما أكبر)</span><span className="small"><bdi dir="ltr" className="num">${money(r.limit)}</bdi>${r.big ? html` — <b style=${{ color: 'var(--err)' }}>متجاوز</b>` : ''}</span></div>` : null}
          </div>`)}
          <div className="note">رصيد المنصة = الرصيد الافتتاحي + المساهمات المودعة − مصروفات التأسيس المدفوعة من الحساب حتى تاريخ البدء.</div>
          ${bankCmp.diff && !bankCmp.documented ? html`<${Callout} kind="err">لا يمكن التأكيد: يوجد فرق مطابقة <bdi dir="ltr" className="num">${money(bankCmp.total)}</bdi> ر.س بين المنصة وكشف البنك. صحّح الرصيد، أو وثّق سبب الفرق.<//>
            <div className="row"><button type="button" className="btn" onClick=${() => { setShowErr(false); setStep(4); }}>تصحيح الرصيد في «الأرصدة الافتتاحية»</button></div>
            <div className="stack gl-doc" style=${{ gap: 8 }}>
              <div className="strong small">توثيق سبب الفرق</div>
              <${Callout} kind="warn">${GL_DIFF_WARN}<//>
              <div className="radio-cards" role="radiogroup" aria-label="سبب الفرق" style=${{ gridTemplateColumns: '1fr' }}>${GL_DIFF_REASONS.map(([k, l]) => html`<label key=${k} className=${df.reasonKey === k ? 'on' : ''}><input type="radio" name="gl-dreason" id=${'gl-dk-' + k} checked=${df.reasonKey === k} onChange=${() => setDf((o) => Object.assign({}, o, { reasonKey: k }))} /><span>${l}</span></label>`)}</div>
              <${Field} label=${df.reasonKey === 'other' ? 'تفصيل السبب (إلزامي، ' + GL_DIFF_MIN + ' أحرف على الأقل)' : 'التفصيل (اختياري)'} id="gl-dr" full hint="مثال: شيك رقم 1043 بتاريخ 20/10/2026 لم يُصرف حتى تاريخ البدء."><textarea id="gl-dr" rows="2" value=${df.detail} onInput=${sdf('detail')}></textarea><//>
              ${bankCmp.big ? html`<${Callout} kind="err">الفرق يتجاوز الحد المسموح (<bdi dir="ltr" className="num">${money(Math.max.apply(null, bankCmp.rows.filter((r) => r.diff).map((r) => r.limit)))}</bdi> ر.س = 5,000 ريال أو 5% من رصيد الكشف، أيهما أكبر). لا يُسمح بالبدء إلا بموافقة صريحة إضافية من المدير العام مع سبب مفصل.<//>
                ${role === 'manager' ? html`<label className="check"><input type="checkbox" id="gl-dappr" checked=${df.approve} onChange=${sdf('approve')} /><span>بصفتي المدير العام، أوافق صراحةً على بدء التشغيل مع هذا الفرق.</span></label>
                  <${Field} label=${'سبب الموافقة المفصل (' + GL_APPROVAL_MIN + ' حرفاً على الأقل)'} id="gl-dar" full><textarea id="gl-dar" rows="3" value=${df.apprReason} onInput=${sdf('apprReason')}></textarea><//>` : html`<div className="note">الموافقة الإضافية من صلاحية المدير العام فقط.</div>`}` : null}
              <label className="check"><input type="checkbox" id="gl-dack" checked=${df.ack} onChange=${sdf('ack')} /><span>قرأت التحذير، وأؤكد أن سبب الفرق موثق بمستند وأنه سيُسوّى في أول فترة.</span></label>
              ${dfProblems.length && (df.reasonKey || df.ack) ? html`<ul className="small" style=${{ margin: 0, color: 'var(--err)' }}>${dfProblems.map((x, i) => html`<li key=${i}>${x}</li>`)}</ul>` : null}
              <div className="row"><button type="button" className="btn" disabled=${dfProblems.length > 0} onClick=${docDiff}>توثيق سبب الفرق</button></div>
            </div>`
          : bankCmp.diff ? html`<${Callout} kind="warn"><b>فرق موثق:</b> ${glDiffText(d.bankDiff)} — وثّقه ${ROLE_L[d.bankDiff.role] || d.bankDiff.role} في <span className="num">${glLocalTs(d.bankDiff.at)}</span>${d.bankDiff.approval ? html`<br />موافقة المدير العام (فرق يتجاوز الحد): ${d.bankDiff.approval.reason}` : null}<br />${GL_DIFF_WARN}<//><div className="row"><button type="button" className="btn ghost sm" onClick=${undoDiff}>إلغاء التوثيق</button></div>`
          : html`<${Callout} kind="ok">رصيد البنك في المنصة يطابق كشف البنك.<//>`}
        </section>` : null}
        ${crit.length ? html`<${Callout} kind="err">لا يمكن البدء قبل إكمال: ${crit.map((r) => r.label).join('، ')}.<//>` : null}
        ${!confirming ? html`<div className="row"><button type="button" className="btn primary" disabled=${!canCommit} onClick=${() => setConfirming(true)}>تأكيد البدء بالتشغيل الفعلي</button></div>` : html`
          <${Field} label=${'اكتب عبارة التأكيد كما هي: «' + GL_PHRASE + '»'} id="gl-ph" full><input id="gl-ph" value=${typed} onInput=${(e) => setTyped(e.target.value)} /><//>
          ${live ? html`<${Field} label=${'وللبدء من جديد اكتب أيضاً: «' + GL_REPEAT_PHRASE + '»'} id="gl-ph2" full><input id="gl-ph2" value=${typed2} onInput=${(e) => setTyped2(e.target.value)} /><//>` : null}
          <div className="row"><button type="button" className="btn danger" disabled=${typed.trim() !== GL_PHRASE || (live && typed2.trim() !== GL_REPEAT_PHRASE)} onClick=${commit}>بدء التشغيل الفعلي الآن</button><button type="button" className="btn" onClick=${() => { setConfirming(false); setTyped(''); setTyped2(''); }}>تراجع</button></div>
          <div className="small muted">سيُحفظ في سجل العمليات: من أكّد، التاريخ والوقت، والملخص أعلاه. البيانات التجريبية تبقى في النسخة الاحتياطية التي صدّرتها.</div>`}
      </div>`; }
      default: return null;
    }
  };
  return html`<${Modal} title="بدء التشغيل الفعلي" sub=${'الخطوة ' + (d.step + 1) + ' من 9: ' + GL_WSTEPS[d.step]} size="xl" onClose=${onClose} footer=${html`
    ${d.step > 0 ? html`<button className="btn" onClick=${back}>السابق</button>` : null}
    ${d.step < 8 ? html`<button className="btn primary" onClick=${next}>${d.step === 6 ? 'التالي: التحقق النهائي' : 'التالي'}</button>` : null}
    <button className="btn ghost" onClick=${onClose}>حفظ والخروج</button>`}>
    <div className="gl-steps" aria-label="خطوات المعالج">${GL_WSTEPS.map((t, i) => html`<span key=${i} className=${'gl-dot' + (i === d.step ? ' on' : i < d.step ? ' past' : '')} title=${t}><span className="num">${i + 1}</span><span className="gl-dt">${t}</span></span>`)}</div>
    ${live && d.step === 0 ? html`<${Callout} kind="warn">التشغيل الفعلي بدأ سابقاً في ${sd(live.date)}. المعالج متاح للمراجعة؛ البدء من جديد يتطلب تحذيراً وتأكيداً كتابياً إضافياً في الخطوة الأخيرة.<//>` : null}
    ${stepBody()}
    ${showErr && errs.length ? html`<div className="gl-errs" role="alert"><${Callout} kind="err"><b>لا يمكن المتابعة:</b><ul>${errs.map((e, i) => html`<li key=${i}>${e}</li>`)}</ul><//></div>` : null}
    ${showErr && d.step === 7 && (!d.checks || d.checks.err) ? html`<div className="gl-errs" role="alert"><${Callout} kind="err">لا يمكن المتابعة إلى تأكيد البدء: يوجد خطأ في التحقق النهائي.<//></div>` : null}
  <//>`;
}
/* ======================= مهمة «تسوية فرق مطابقة البنك» ======================= */
// تُغلق بطريقتين فقط: تسوية الفرق (رصيد المنصة يطابق كشف البنك في تاريخ لاحق) أو توثيق سبب استمراره
function glSettleCheck(s, t, f) {
  const P = [];
  if (!f.date) P.push('حدد تاريخ كشف البنك.');
  else if (f.date < t.start) P.push('تاريخ الكشف لا يكون قبل تاريخ بدء التشغيل.');
  else if (f.date > G.todayISO()) P.push('تاريخ الكشف لا يكون في المستقبل.');
  if (!String(f.ref || '').trim()) P.push('أدخل رقم كشف البنك أو المرجع.');
  const bals = f.date ? G.accountBalances(s, f.date) : [];
  const rows = t.rows.map((r) => { const a = bals.find((x) => x.id === r.accountId); const sys = a ? a.balance : NaN; const raw = (f.stmt || {})[r.accountId]; const stmt = raw === '' || raw == null ? NaN : Number(raw); const diff = G.r2(sys - stmt); return { r, sys, stmt, diff, ok: !isNaN(diff) && Math.abs(diff) <= 0.01 }; });
  rows.forEach((x) => { if (isNaN(x.stmt)) P.push('أدخل رصيد ' + x.r.name + ' حسب الكشف.'); else if (!x.ok) P.push(x.r.name + ': ما زال الفرق ' + money(x.diff) + ' ر.س؛ لا يمكن الإغلاق كتسوية.'); });
  return { rows, problems: P };
}
function GlBankTaskModal({ onClose }) {
  const { state: s, setState, guard, role, toast, can } = useApp();
  const t = glOpenTask(s);
  const [mode, setMode] = useState('settle');
  const [f, setF] = useState(() => ({ date: G.todayISO(), ref: '', stmt: {}, note: '' }));
  const [k, setK] = useState({ reason: '', ack: false });
  if (!t) return html`<${Modal} title=${GL_TASK_TITLE} onClose=${onClose}><${Callout} kind="ok">لا توجد مهمة مفتوحة.<//><//>`;
  const sc = glSettleCheck(s, t, f);
  const keepP = [];
  if (role !== 'manager') keepP.push('توثيق سبب استمرار الفرق من صلاحية المدير العام.');
  if (k.reason.trim().length < GL_KEEP_MIN) keepP.push('اكتب سبب استمرار الفرق (' + GL_KEEP_MIN + ' حرفاً على الأقل).');
  if (!k.ack) keepP.push('أكّد أن الفرق سيبقى ظاهراً في تقرير بدء التشغيل وأنك تتحمل متابعته.');
  const problems = mode === 'settle' ? sc.problems : keepP;
  const close = () => {
    if (!guard('bankTask')) return;
    if (!can('edit') || problems.length) return;
    const ns = G.clone(s); const tk = ns.meta.goLive.bankTask; const at = new Date().toISOString();
    tk.status = 'closed'; tk.closedAt = at; tk.closedBy = role; tk.closeMethod = mode;
    let desc;
    if (mode === 'settle') {
      tk.settle = { date: f.date, ref: f.ref.trim(), note: f.note.trim(), rows: sc.rows.map((x) => ({ name: x.r.name, sys: x.sys, stmt: x.stmt })) };
      desc = 'أُغلقت مهمة «' + GL_TASK_TITLE + '» بتسوية الفرق: رصيد المنصة يطابق كشف البنك ' + f.ref.trim() + ' بتاريخ ' + f.date + ' (' + sc.rows.map((x) => x.r.name + ' ' + money(x.sys)).join('، ') + ')' + (f.note.trim() ? ' | ملاحظة: ' + f.note.trim() : '');
    } else {
      tk.keep = { reason: k.reason.trim() };
      desc = 'أُغلقت مهمة «' + GL_TASK_TITLE + '» بتوثيق سبب استمرار الفرق ' + money(t.diff) + ' ر.س: ' + k.reason.trim();
    }
    desc += ' | أغلقها: ' + (ROLE_L[role] || role) + ' | التاريخ والوقت: ' + glLocalTs(at);
    ns.log = [Object.assign(dataLog(role, 'إغلاق مهمة', desc), { ts: at, amount: t.diff })].concat(ns.log || []);
    if (!setState(ns)) return; toast('ok', 'أُغلقت مهمة «' + GL_TASK_TITLE + '».'); onClose();
  };
  return html`<${Modal} title=${GL_TASK_TITLE} sub=${'مهمة مفتوحة منذ ' + glLocalTs(t.createdAt)} size="lg" onClose=${onClose} footer=${html`
    ${can('edit') ? html`<button className="btn primary" disabled=${problems.length > 0} onClick=${close}>${mode === 'settle' ? 'إغلاق المهمة: تمت التسوية' : 'إغلاق المهمة: توثيق سبب الاستمرار'}</button>` : null}
    <button className="btn ghost" onClick=${onClose}>إغلاق النافذة</button>`}>
    <div className="stack" style=${{ gap: 10 }}>
      <div className="calc-box">
        <div className="kv"><span>الفرق الموثق عند البدء (${sd(t.start)})</span><span style=${{ color: 'var(--err)' }}><${M} v=${t.diff} /></span></div>
        <div className="kv"><span>السبب</span><span className="small">${t.reason}</span></div>
        ${t.rows.map((r) => html`<div key=${r.accountId} className="kv"><span className="small muted">${r.name}</span><span className="small">المنصة <bdi dir="ltr" className="num">${money(r.sys)}</bdi> | الكشف <bdi dir="ltr" className="num">${money(r.stmt)}</bdi></span></div>`)}
      </div>
      <div className="note">لا تُغلق المهمة إلا بتسوية الفرق أو بتوثيق سبب استمراره. يُسجَّل الإغلاق في سجل العمليات مع من أغلقها ومتى.</div>
      <div className="radio-cards" role="radiogroup" aria-label="طريقة الإغلاق" style=${{ gridTemplateColumns: '1fr' }}>
        <label className=${mode === 'settle' ? 'on' : ''}><input type="radio" name="glt-mode" id="glt-settle" checked=${mode === 'settle'} onChange=${() => setMode('settle')} /><span>تمت تسوية الفرق: رصيد المنصة يطابق كشف بنك لاحق</span></label>
        <label className=${mode === 'keep' ? 'on' : ''}><input type="radio" name="glt-mode" id="glt-keep" checked=${mode === 'keep'} onChange=${() => setMode('keep')} /><span>توثيق سبب استمرار الفرق</span></label>
      </div>
      ${mode === 'settle' ? html`<div className="stack" style=${{ gap: 8 }}>
        <div className="note">سجّل أولاً في المنصة ما يسوّي الفرق إن لزم (مثل رسوم بنكية غير مسجلة)، ثم أدخل رصيد الكشف في تاريخ لاحق. تُغلق المهمة فقط إذا طابق رصيد المنصة في ذلك التاريخ رصيد الكشف.</div>
        <div className="form">
          <${Field} label="تاريخ كشف البنك" id="glt-date"><input id="glt-date" type="date" value=${f.date} onInput=${(e) => { const v = e.target.value; setF((o) => Object.assign({}, o, { date: v })); }} /><//>
          <${Field} label="رقم كشف البنك أو المرجع" id="glt-ref"><input id="glt-ref" value=${f.ref} onInput=${(e) => { const v = e.target.value; setF((o) => Object.assign({}, o, { ref: v })); }} /><//>
          ${t.rows.map((r, i) => html`<${Field} key=${r.accountId} label=${'رصيد ' + r.name + ' حسب الكشف'} id=${'glt-st' + i}><input id=${'glt-st' + i} type="number" step="0.01" value=${(f.stmt || {})[r.accountId] == null ? '' : f.stmt[r.accountId]} onInput=${(e) => { const v = e.target.value; setF((o) => Object.assign({}, o, { stmt: Object.assign({}, o.stmt, { [r.accountId]: v }) })); }} /><//>`)}
          <${Field} label="ملاحظة (اختياري)" id="glt-note" full><input id="glt-note" value=${f.note} onInput=${(e) => { const v = e.target.value; setF((o) => Object.assign({}, o, { note: v })); }} /><//>
        </div>
        ${sc.rows.map((x) => html`<div key=${x.r.accountId} className="calc-box" data-glt=${x.ok ? 'ok' : 'diff'}>
          <div className="kv"><span>رصيد ${x.r.name} في المنصة بتاريخ ${f.date ? sd(f.date) : '—'}</span><${M} v=${isNaN(x.sys) ? 0 : x.sys} /></div>
          <div className="kv"><span>حسب الكشف</span>${isNaN(x.stmt) ? html`<span className="small muted">—</span>` : html`<${M} v=${x.stmt} />`}</div>
          <div className="kv tot"><span>الفرق</span>${isNaN(x.stmt) ? html`<span className="small muted">—</span>` : x.ok ? html`<span className="small" style=${{ color: 'var(--ok)' }}>لا يوجد فرق</span>` : html`<span style=${{ color: 'var(--err)' }}><${M} v=${x.diff} /></span>`}</div>
        </div>`)}
      </div>` : html`<div className="stack" style=${{ gap: 8 }}>
        ${role !== 'manager' ? html`<${Callout} kind="warn">توثيق سبب استمرار الفرق من صلاحية المدير العام.<//>` : null}
        <${Field} label=${'سبب استمرار الفرق (' + GL_KEEP_MIN + ' حرفاً على الأقل)'} id="glt-reason" full><textarea id="glt-reason" rows="3" value=${k.reason} onInput=${(e) => { const v = e.target.value; setK((o) => Object.assign({}, o, { reason: v })); }}></textarea><//>
        <label className="check"><input type="checkbox" id="glt-ack" checked=${k.ack} onChange=${(e) => { const v = e.target.checked; setK((o) => Object.assign({}, o, { ack: v })); }} /><span>أفهم أن الفرق سيبقى ظاهراً في تقرير بدء التشغيل، وأتحمل متابعته.</span></label>
      </div>`}
      ${problems.length ? html`<ul className="small gl-tprob" style=${{ margin: 0, color: 'var(--err)' }}>${problems.map((x, i) => html`<li key=${i}>${x}</li>`)}</ul>` : null}
      ${!can('edit') ? html`<div className="note">العرض فقط: الإغلاق من صلاحية المدير العام أو المحاسب.</div>` : null}
    </div>
  <//>`;
}