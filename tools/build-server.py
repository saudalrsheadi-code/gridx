# python3 tools/build-server.py [out.html]
# يبني «نسخة الخادم» من المنصة: نفس ملفات src/ دون أي تعديل عليها، مع:
#   1) src-server/server-link.js (الربط بالخادم) بعد ملف المرفقات
#   2) src-server/pages5.js (صفحات المرحلة الثانية) قبل app
#   3) نقاط ربط صغيرة تُطبَّق على نسخة في الذاكرة من app.js وpages3.js — كل نقطة يجب أن تطابق مرة واحدة بالضبط وإلا يتوقف البناء
# المكتبات والخط مضمّنة (لا CDN)، فالصفحة تعمل داخل شبكة المالك دون إنترنت.
import sys, os, re, base64, hashlib
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'server', 'public', 'app', 'index.html')
SRC, SS, NM = os.path.join(ROOT, 'src'), os.path.join(ROOT, 'src-server'), os.path.join(ROOT, 'node_modules')
R = lambda p: open(p, encoding='utf-8').read()

def patch(text, pairs, fname):
    for old, new in pairs:
        n = text.count(old)
        if n != 1: sys.exit('build-server: نقطة الربط في %s وُجدت %d مرة (المتوقع 1):\n%s' % (fname, n, old[:160]))
        text = text.replace(old, new)
    return text

S = 'window.GXServer'
APP = [
  # الحالة الأولى من الخادم
  ("function loadInitial() {\n  let raw = null;", "function loadInitial() {\n  if (%s) return %s.initial();\n  let raw = null;" % (S, S)),
  # الدور من الجلسة
  ("const [role, setRoleRaw] = useState(() => { try {", "const [role, setRoleRaw] = useState(() => { if (%s) return %s.role; try {" % (S, S)),
  ("const setRole = (r) => {", "const setRole = (r) => { if (%s) return;" % S),
  # الحفظ: إلى الخادم بدل localStorage
  ("  const persist = (s) => {\n    if (blockedRef.current)", "  const persist = (s) => {\n    if (%s) return %s.persist(stateRef.current, s);\n    if (blockedRef.current)" % (S, S)),
  ("    if (!r.ok) { setSaved({ ok: false, at: null }); setSaveErr({ msg: r.err, conflict: !!r.conflict }); return false; }\n    stateRef.current = s;",
   "    if (!r.ok) { setSaved({ ok: false, at: null }); setSaveErr({ msg: r.err, conflict: !!r.conflict }); return false; }\n    if (r.state) s = r.state;\n    stateRef.current = s;"),
  # العملية المالية: تُنفذ في الخادم بالمحرك نفسه
  ("const r = G.run(stateRef.current, name, payload, { role });", "const r = %s ? %s.op(name, payload) : G.run(stateRef.current, name, payload, { role });" % (S, S)),
  # المسارات التي تستبدل البيانات أو تحذف سجلات موقوفة في وضع الخادم
  ("const guard = (kind) => { const e = replaceAllowed(kind, role, stateRef.current);", "const guard = (kind) => { const e = (%s && %s.blocked(kind)) || replaceAllowed(kind, role, stateRef.current);" % (S, S)),
  # التحديث من الأجهزة الأخرى
  ("  const confirm = (c) => setConf(c);", "  const [, setTick] = useState(0);\n  useEffect(() => %s ? %s.subscribe((ns) => { if (ns) { stateRef.current = ns; setStateRaw(ns); } setTick((t) => t + 1); }) : undefined, []);\n  const confirm = (c) => setConf(c);" % (S, S)),
  # النصوص التي تصف مكان الحفظ
  ("<div>البيانات محفوظة في متصفحك على هذا الجهاز فقط ولا تُرسل إلى أي خادم. لنقلها إلى جهاز آخر صدّر نسخة احتياطية واستعدها هناك.</div>",
   "<div>${%s ? 'البيانات محفوظة في خادم المؤسسة ومصدرها واحد لكل الأجهزة. كل عملية تُسجَّل باسم المستخدم في سجل تدقيق لا يُعدَّل.' : 'البيانات محفوظة في متصفحك على هذا الجهاز فقط ولا تُرسل إلى أي خادم. لنقلها إلى جهاز آخر صدّر نسخة احتياطية واستعدها هناك.'}</div>" % S),
  ('<div className="side-foot-txt">بيانات افتراضية · حفظ محلي في هذا المتصفح</div>',
   '<div className="side-foot-txt">${%s ? (%s.dataKind === \'real\' ? \'بيانات فعلية\' : \'بيانات تجريبية\') + \' · محفوظة في الخادم\' : \'بيانات افتراضية · حفظ محلي في هذا المتصفح\'}</div>' % (S, S)),
  ("<span>${saved.ok ? 'محفوظ محلياً' + (saved.at ? ' ' + saved.at : '') : 'لم يُحفظ'}</span>",
   "<span>${%s ? (%s.status.online ? 'متصل بالخادم' : 'غير متصل — لا يُحفظ شيء') : saved.ok ? 'محفوظ محلياً' + (saved.at ? ' ' + saved.at : '') : 'لم يُحفظ'}</span>" % (S, S)),
  ("<span className=${'save-state' + (saved.ok ? '' : ' off')}>", "<span className=${'save-state' + ((%s ? %s.status.online : saved.ok) ? '' : ' off')}>" % (S, S)),
  # بدل قائمة تبديل الدور: اسم المستخدم وزر الخروج
  ('<label className="role-sel">', '${%s ? html`<span className="row" style=${{ gap: 6 }}><span className="small">${%s.user.name} — ${ROLES[role]}</span><button className="btn sm" onClick=${() => %s.logout()}>خروج</button></span>` : null}<label className="role-sel" hidden=${!!%s} style=${%s ? { display: \'none\' } : undefined}>' % (S, S, S, S, S)),
  ("<div className=\"demo-bar\" role=\"note\"><${Icon} n=\"info\" s=${15} /><span>${state.meta && state.meta.demo === false ?",
   "<div className=\"demo-bar\" role=\"note\"><${Icon} n=\"info\" s=${15} /><span>${%s ? html`<b>${%s.dataKind === 'real' ? 'بيانات فعلية' : 'بيانات تجريبية'} على الخادم:</b> كل الأجهزة ترى البيانات نفسها، والصلاحيات من حساب الدخول. ${%s.dataKind === 'real' ? '' : 'الأسماء والمبالغ افتراضية.'}` : state.meta && state.meta.demo === false ?" % (S, S, S)),
  # صفحات المرحلة الثانية (إن وُجدت)
  ("const SHORT = {", "if (%s && window.GXPhase2) window.GXPhase2.extendNav(NAV, SIDE);\nconst SHORT = {" % S),
  ("const SIDE_IC = {", "if (%s && window.GXPhase2) window.GXPhase2.extendShort(SHORT);\nconst SIDE_IC = {" % S),
  ("const SIDE_OF = {", "if (%s && window.GXPhase2) window.GXPhase2.extendIcons(SIDE_IC);\nconst SIDE_OF = {" % S),
]
PAGES3 = [
  ("  const commitNow = async () => { if (!guard('importCommit')) return;\n",
   "  const commitNow = async () => { if (!guard('importCommit')) return;\n"
   "    if (%s) { const x = await %s.importCommit({ wbRows, decisions, file: file ? file.name : '', fileSha, pkgFiles, ack }); if (!x.ok) { setErr(x.error); return; } toast('ok', x.msg); reset(); return; }\n" % (S, S)),
]

FORMS = [
  # المرحلة الرابعة: نوع مستند المصروف (سياسة ضريبة المدخلات) — الخادم يتحقق ويطبق السياسة
  ('      <${Field} label="رقم الفاتورة" id="e-ref" f="docRef">',
   '      ${%s ? html`<${Field} label="نوع المستند" req id="e-dc" f="docClass" hint=${[\'receipt\', \'none\'].includes(f.docClass) ? \'لا تُخصم ضريبة: يُسجَّل المبلغ كاملاً مصروفاً\' : f.docClass ? \'تُخصم ضريبة المدخلات بفاتورة مستوفية: رقم ضريبي ومرفق\' : \'يحدد خصم ضريبة المدخلات\'}><${Sel} id="e-dc" value=${f.docClass || \'\'} onChange=${set(\'docClass\')} options=${[[\'tax_invoice\', \'فاتورة ضريبية\'], [\'simplified\', \'فاتورة ضريبية مبسطة\'], [\'receipt\', \'إيصال عادي (غير ضريبي)\'], [\'none\', \'بدون مستند\']]} /><//>${[\'tax_invoice\', \'simplified\'].includes(f.docClass) ? html`<${Field} label="الرقم الضريبي للمورد" req id="e-vn" f="vendorVatNo" hint="15 رقماً يبدأ وينتهي بـ 3"><input id="e-vn" dir="ltr" inputMode="numeric" value=${f.vendorVatNo || \'\'} onInput=${set(\'vendorVatNo\')} /><//>` : null}` : null}\n      <${Field} label="رقم الفاتورة" id="e-ref" f="docRef">' % S),
]
PAGES2 = [
  # المرحلة الرابعة: فترات جاهزة للتقارير (يومي، شهري، ربعي، سنوي) — تضبط «من/إلى» فقط
  ('إلى <input type="date" value=${to} onInput=${(e) => setTo(e.target.value)} /></label>`}',
   'إلى <input type="date" value=${to} onInput=${(e) => setTo(e.target.value)} /></label><${Sel} value="" onChange=${(k) => { if (!k) return; const r = p5Preset(k); setFrom(r[0]); setTo(r[1]); }} placeholder="فترة جاهزة" options=${[[\'today\', \'اليوم\'], [\'month\', \'هذا الشهر\'], [\'prev\', \'الشهر الماضي\'], [\'quarter\', \'هذا الربع\'], [\'year\', \'هذه السنة\']]} />`}'),
]
names = ['_pre','engine','seed','analytics','tests','exchange','importer','dataex','attachments','@server-link','ui-core','forms','pages1','pages2','pages3','pages4','@pages5','app']
parts = [R(os.path.join(SRC, '_head.html'))]
for n in names:
    if n.startswith('@'):
        p = os.path.join(SS, n[1:] + '.js')
        if os.path.exists(p): parts.append(R(p))
        continue
    t = R(os.path.join(SRC, n + '.js'))
    if n == 'app': t = patch(t, APP, 'app.js')
    if n == 'pages3': t = patch(t, PAGES3, 'pages3.js')
    if n == 'forms': t = patch(t, FORMS, 'forms.js')
    if n == 'pages2': t = patch(t, PAGES2, 'pages2.js')
    parts.append(t)
parts.append(R(os.path.join(SRC, '_tail.html')))
# أسماء المستوى الأعلى في ملفات المرحلة الثانية يجب ألا تتكرر مع ملفات المنصة (الملف كله نص برمجي واحد)
decl = re.compile(r'^(?:function|const|let|class)\s+([A-Za-z_$][\w$]*)', re.M)
base_names = set(decl.findall('\n'.join(R(os.path.join(SRC, n + '.js')) for n in names if not n.startswith('@'))))
for n in [x for x in names if x.startswith('@')]:
    p2 = os.path.join(SS, n[1:] + '.js')
    if os.path.exists(p2):
        dup = sorted(set(decl.findall(R(p2))) & base_names)
        if dup: sys.exit('build-server: أسماء مكررة في %s: %s' % (n[1:], ', '.join(dup)))
h = '\n'.join(parts)
# نسخة الخادم ليست «نسخة نظيفة» للنشر العام: البيانات من الخادم
h = h.replace('<script>window.GX_CLEAN_START = true;</script>', '<script>window.GX_CLEAN_START = false; window.GX_SERVER = true;</script>', 1)
assert 'window.GX_SERVER = true' in h
# المكتبات والخط مضمّنة
libs = {'react.production.min.js': 'react/umd/react.production.min.js', 'react-dom.production.min.js': 'react-dom/umd/react-dom.production.min.js', 'htm.umd.js': 'htm/dist/htm.umd.js', 'xlsx.full.min.js': 'xlsx/dist/xlsx.full.min.js'}
for k, p in libs.items():
    pat = re.compile(r'<script src="[^"]*' + re.escape(k) + r'"></script>'); assert pat.search(h), k
    js = R(os.path.join(NM, p)).replace('</script>', '<\\/script>'); h = pat.sub(lambda m: '<script>' + js + '</script>', h, count=1)
# روابط خارجية (الخطوط من CDN) تُزال: سياسة الصفحة لا تسمح إلا بالخادم نفسه
h = re.sub(r'<link[^>]+(fonts\.googleapis|fonts\.gstatic|cdn\.jsdelivr|unpkg)[^>]*>', '', h)
fonts = ''
for w in (400, 500, 600, 700):
    b = base64.b64encode(open(os.path.join(NM, '@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-%d-normal.woff2' % w), 'rb').read()).decode()
    fonts += "@font-face{font-family:'IBM Plex Sans Arabic';font-weight:%d;font-display:block;src:url(data:font/woff2;base64,%s) format('woff2')}" % (w, b)
h = h.replace('</head>', '<style>' + fonts + '</style></head>', 1)
assert not re.search(r'<script src="https?:', h), 'مكتبة خارجية متبقية'
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
open(OUT, 'w', encoding='utf-8').write(h)
print('built', OUT, len(h), 'bytes', hashlib.sha256(h.encode()).hexdigest()[:12])
