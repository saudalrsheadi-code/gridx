/* GRID X — صفحة الخادم للمالك والمحاسب (المرحلة الأولى): حالة البيانات، طلبات الفنيين واعتمادها، سجل التدقيق، المستخدمون والأجهزة، والتصدير.
   كل تعديل يمر عبر /api/op إلى المحرك نفسه؛ لا منطق مالي هنا. */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s); const main = $('#main');
  function h(tag, attrs) { const el = document.createElement(tag); Object.entries(attrs || {}).forEach(([k, v]) => { if (v == null || v === false) return; if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'text') el.textContent = v; else el.setAttribute(k, v === true ? '' : v); });
    for (let i = 2; i < arguments.length; i++) { const c = arguments[i]; (Array.isArray(c) ? c : [c]).forEach((x) => { if (x == null || x === false) return; el.append(x.nodeType ? x : document.createTextNode(String(x))); }); } return el; }
  const money = (n) => new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n) || 0);
  const key = () => { const b = new Uint8Array(16); crypto.getRandomValues(b); return 'web-' + Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join(''); };
  async function api(path, json) {
    const o = { credentials: 'same-origin', cache: 'no-store', headers: { 'X-GridX': '1' } };
    if (json !== undefined) { o.method = 'POST'; o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(json); }
    const r = await fetch(path, o); let b = {}; try { b = await r.json(); } catch (e) { b = { ok: false, error: 'رد غير مفهوم من الخادم' }; }
    if (r.status === 401 && !path.endsWith('/login')) { me = null; renderLogin(); throw new Error('auth'); }
    return b;
  }
  let me = null, version = null, tab = 'status', flash = null;
  function renderLogin(msg) {
    $('#who').replaceChildren();
    const u = h('input', { id: 'u', dir: 'ltr', autocomplete: 'username' }), p = h('input', { id: 'p', type: 'password', dir: 'ltr', autocomplete: 'current-password' }), t = h('input', { id: 't', inputmode: 'numeric', dir: 'ltr', autocomplete: 'one-time-code' });
    const tf = h('div', { class: 'field', hidden: true }, h('label', { for: 't', text: 'رمز التحقق (من تطبيق المصادقة)' }), t);
    const err = h('div', { role: 'alert' }, msg ? h('div', { class: 'callout info', text: msg }) : null);
    const f = h('form', { class: 'card stack login', onsubmit: async (e) => { e.preventDefault(); err.replaceChildren();
      const r = await api('/api/login', { username: u.value.trim(), password: p.value, totp: t.value.trim() || undefined });
      if (r.needTotp) { tf.hidden = false; t.focus(); return err.replaceChildren(h('div', { class: 'callout info', text: r.error })); }
      if (!r.ok) return err.replaceChildren(h('div', { class: 'callout err', text: r.error }));
      if (r.user.role === 'technician') { location.href = '/tech/'; return; }
      if (/^\?next=%2Fapp%2F$/.test(location.search) && r.user.role !== 'partner') { location.href = '/app/'; return; }
      start(); } },
      h('h1', { style: 'font-size:19px', text: 'تسجيل الدخول' }), err, h('div', { class: 'field' }, h('label', { for: 'u', text: 'اسم المستخدم' }), u), h('div', { class: 'field' }, h('label', { for: 'p', text: 'كلمة المرور' }), p), tf, h('button', { class: 'btn primary', type: 'submit', text: 'دخول' }));
    main.replaceChildren(f); u.focus();
  }
  async function start() {
    const r = await api('/api/me'); me = r.user; version = r.version;
    $('#who').replaceChildren(h('span', { text: me.name + ' — ' + me.roleLabel + ' ' }), h('button', { class: 'btn', onclick: async () => { await api('/api/logout', {}); renderLogin('سُجّل الخروج.'); }, text: 'خروج' }));
    render();
  }
  const TABS = () => (me.role === 'partner' ? [['status', 'الملخص']] : [['status', 'الحالة'], ['pending', 'طلبات الفنيين'], ['audit', 'سجل التدقيق']].concat(me.role === 'owner' ? [['users', 'المستخدمون والأجهزة']] : [])).concat([['account', 'حسابي']]);
  async function render() {
    const tabs = h('div', { class: 'tabs', role: 'tablist' }, TABS().map(([k, l]) => h('button', { role: 'tab', 'aria-selected': String(tab === k), onclick: () => { tab = k; render(); }, text: l })));
    const body = h('div', { class: 'stack' }, h('p', { class: 'muted', text: 'جارٍ التحميل…' }));
    main.replaceChildren(tabs, body);
    try { body.replaceChildren(...(await ({ status: viewStatus, pending: viewPending, audit: viewAudit, users: viewUsers, account: viewAccount }[tab] || viewStatus)())); } catch (e) { if (e.message !== 'auth') body.replaceChildren(h('div', { class: 'callout err', text: 'تعذّر التحميل: ' + e.message })); }
  }
  // لوحة الشريك: بياناته فقط (الخادم لا يرسل غيرها)
  const KIND_AR = { capital: 'رأس مال', loan: 'قرض', advance: 'سلفة', expense_paid: 'مصروف دفعه عن المؤسسة', in_kind: 'مساهمة عينية', dividend_pay: 'صرف أرباح', loan_repay: 'سداد قرض', advance_refund: 'رد سلفة', expense_reimburse: 'رد مصروف', capital_return: 'رد رأس مال' };
  async function viewPartner() {
    const b = await api('/api/partner/board'); version = null;
    if (!b.ok) return [h('div', { class: 'callout err', text: b.error || 'تعذّر التحميل.' })];
    const out = [];
    if (b.dataKind === 'demo') out.push(h('div', { class: 'callout warn', text: 'البيانات في هذا الخادم تجريبية (للاختبار) وليست بيانات المؤسسة الفعلية.' }));
    out.push(h('div', { class: 'strong', text: 'حسابك: ' + b.partner.name + (b.partner.sharePct != null ? ' — حصتك في آخر توزيع ' + b.partner.sharePct + '%' : '') }));
    const k = (l, v, sub) => h('div', { class: 'card kpi' }, h('div', { class: 'l', text: l }), h('div', { class: 'v num', text: money(v) }), sub ? h('div', { class: 'xs muted', text: sub }) : null);
    out.push(h('div', { class: 'kpis' }, k('إجمالي مساهمتك في رأس المال', b.contributed, 'التأسيسي ' + money(b.original)), k('مبالغ إضافية دفعتها', b.extra, 'رأس مال إضافي، قروض، سلف، مصروفات عن المؤسسة'),
      k('حصتك من الأرباح المعتمدة', b.profitShare), k('التوزيعات المستلمة', b.received), k('أرباح مستحقة لك لم تُصرف', b.dividendsDue), k('مستحق لك (قروض وسلف ومصروفات)', b.owedToPartner)));
    out.push(h('div', { class: 'card' }, h('div', { class: 'strong', text: 'ملخص الشركة من ' + b.period.from + ' إلى ' + b.period.to }), h('div', { class: 'kpis' }, k('الإيرادات', b.company.revenue), k('المصروفات', b.company.expenses), k('الربح التشغيلي', b.company.opProfit))));
    const tbl = (title, head, rows) => h('div', { class: 'card' }, h('div', { class: 'strong', text: title }), rows.length ? h('div', { class: 'scroll' }, h('table', null, h('thead', null, h('tr', null, head.map((x) => h('th', { text: x })))), h('tbody', null, rows.map((r) => h('tr', null, r.map((c, i) => h('td', { class: typeof c === 'number' ? 'num' : '', text: typeof c === 'number' ? money(c) : c || '—' }))))))) : h('p', { class: 'muted small', text: 'لا يوجد.' }));
    out.push(tbl('مساهماتك المعتمدة', ['الرقم', 'التاريخ', 'النوع', 'المبلغ'], b.contributions.map((x) => [x.no, x.date, KIND_AR[x.type] || x.type, x.amount])));
    out.push(tbl('حصتك في التوزيعات المعتمدة', ['التوزيع', 'تاريخ الاعتماد', 'النسبة', 'المبلغ'], b.distributions.map((x) => [x.label, x.date, x.pct != null ? x.pct + '%' : '', x.amount])));
    out.push(tbl('ما صُرف لك', ['الرقم', 'التاريخ', 'النوع', 'المبلغ'], b.settlements.map((x) => [x.no, x.date, KIND_AR[x.kind] || x.kind, x.amount])));
    out.push(tbl('مستحقاتك المفتوحة', ['البند', 'الاستحقاق', 'المتبقي'], b.obligations.map((x) => [x.label, x.due, x.remaining])));
    return out;
  }
  async function viewStatus() {
    if (me.role === 'partner') return viewPartner();
    const s = await api('/api/summary'); version = s.version;
    const out = [];
    if (s.dataKind === 'demo') out.push(h('div', { class: 'callout warn', text: 'البيانات في هذا الخادم تجريبية (للاختبار) وليست بيانات المؤسسة الفعلية.' }));
    out.push(h('div', { class: 'kpis' }, [['النقد المتاح', s.cash], ['الإيرادات', s.revenue], ['المصروفات التشغيلية', s.opex], ['الربح التشغيلي', s.opProfit]].map(([l, v]) => h('div', { class: 'card kpi' }, h('div', { class: 'l', text: l }), h('div', { class: 'v num', text: money(v) })))));
    out.push(h('div', { class: 'muted small', text: 'من ' + s.from + ' إلى ' + s.asOf + ' — إصدار البيانات ' + s.version }));
    if (s.partner) out.push(h('div', { class: 'card' }, h('div', { class: 'strong', text: 'حسابك: ' + (s.partner.name || '') }), h('div', { class: 'scroll' }, h('table', null, h('tbody', null, Object.entries(s.partner.summary || {}).filter(([k, v]) => typeof v === 'number').map(([k, v]) => h('tr', null, h('th', { text: k }), h('td', { class: 'num', text: money(v) }))))))));
    if (me.role !== 'partner') out.unshift(h('div', { class: 'row' }, h('a', { class: 'btn primary', href: '/app/', text: 'فتح المنصة' }), h('span', { class: 'xs muted', text: 'المنصة نفسها بشاشاتها، وبياناتها من هذا الخادم.' })));
    if (me.role === 'owner') out.push(h('div', { class: 'row' }, h('a', { class: 'btn', href: '/api/export/browser-backup', text: 'تنزيل نسخة بصيغة المنصة الحالية' }), h('span', { class: 'xs muted', text: 'ملف يمكن استعادته في المنصة الحالية في المتصفح (مع المرفقات).' })));
    return out;
  }
  async function viewPending() {
    const st = await api('/api/state'); version = st.version; const s = st.state;
    const pend = (s.expenses || []).filter((e) => e.status === 'pending');
    const techName = (id) => ((s.technicians || []).find((t) => t.id === id) || {}).name || '—';
    const sub = await api('/api/admin/tech-submissions');
    const msg = h('div', { role: 'status' });
    const act = async (op, payload, row) => {
      const r = await api('/api/op', { key: key(), op, payload, baseVersion: version });
      if (r.ok) { msg.replaceChildren(h('div', { class: 'callout ok', text: r.msg })); version = r.version; row.remove(); }
      else if (r.stale) { msg.replaceChildren(h('div', { class: 'callout warn', text: r.error })); render(); }
      else msg.replaceChildren(h('div', { class: 'callout err', text: r.error }));
      return r;
    };
    const rows = pend.map((e) => {
      const reason = h('input', { 'aria-label': 'سبب (عند الرفض أو عند طلب المحرك تأكيداً)', placeholder: 'السبب إن لزم', style: 'min-width:160px' });
      const tr = h('tr', { 'data-id': e.id },
        h('td', { class: 'num', text: e.no }), h('td', { text: e.date }), h('td', { text: techName(e.submittedBy) }), h('td', { text: e.category + ' — ' + e.desc }),
        h('td', { class: 'num', text: money(e.amount + e.vat) }),
        h('td', null, e.receipt && e.receipt.sha ? h('a', { href: '/api/files/' + e.receipt.sha, target: '_blank', rel: 'noopener', text: 'الفاتورة' }) : h('span', { class: 'muted xs', text: 'بلا مرفق' })),
        h('td', null, h('div', { class: 'row' }, reason,
          h('button', { class: 'btn primary', text: 'اعتماد', onclick: () => act('approveExpense', reason.value.trim() ? { id: e.id, dupConfirm: true, dupReason: reason.value.trim(), vatReason: reason.value.trim() } : { id: e.id }, tr) }),
          h('button', { class: 'btn', text: 'رفض', onclick: () => { if (!reason.value.trim()) { msg.replaceChildren(h('div', { class: 'callout err', text: 'اكتب سبب الرفض.' })); reason.focus(); return; } act('rejectExpense', { id: e.id, reason: reason.value.trim() }, tr); } }))));
      return tr;
    });
    const ST = { received: ['وصل', 'ok'], incomplete: ['تنقصه صور', 'warn'], rejected: ['مرفوض', 'err'] };
    return [msg,
      h('div', { class: 'card' }, h('h2', { style: 'font-size:16px', text: 'بانتظار الاعتماد (' + pend.length + ')' }),
        pend.length ? h('div', { class: 'scroll' }, h('table', null, h('thead', null, h('tr', null, ['الرقم', 'التاريخ', 'الفني', 'البيان', 'الإجمالي', 'المرفق', ''].map((x) => h('th', { text: x })))), h('tbody', null, rows))) : h('p', { class: 'muted', text: 'لا طلبات معلقة.' })),
      h('div', { class: 'card' }, h('h2', { style: 'font-size:16px', text: 'آخر ما وصل من جوالات الفنيين' }),
        h('div', { class: 'scroll' }, h('table', null, h('thead', null, h('tr', null, ['الوقت', 'الفني', 'النوع', 'الحالة', 'محاولات الإرسال', 'النتيجة'].map((x) => h('th', { text: x })))),
          h('tbody', null, (sub.rows || []).map((r) => { const res = JSON.parse(r.result || '{}'); const st = ST[r.status] || [r.status, '']; return h('tr', null, h('td', { class: 'num', text: r.received_at.replace('T', ' ').slice(0, 16) }), h('td', { text: r.username }), h('td', { text: { expense: 'مصروف', fuel: 'وقود', fault: 'عطل' }[r.kind] || r.kind }), h('td', null, h('span', { class: 'badge ' + st[1], text: st[0] })), h('td', { class: 'num', text: r.attempts }), h('td', { text: res.recordNo || res.error || '' })); })))))];
  }
  async function viewAudit() {
    const v = await api('/api/audit/verify'); const a = await api('/api/audit?limit=150'); const r = v.result;
    const out = [h('div', { class: 'callout ' + (r.ok ? 'ok' : 'err'), text: r.ok ? 'سجل التدقيق سليم: ' + r.count + ' سطراً مترابطة بالبصمات' + (r.anchors ? '، و' + r.anchors + ' مرساة مطابقة' : '') + '.' : 'تنبيه: ' + r.problems.slice(0, 3).map((p) => p.msg).join('؛ ') })];
    if (me.role === 'owner') out.push(h('div', { class: 'row' }, h('button', { class: 'btn', text: 'تثبيت مرساة الآن', onclick: async () => { const x = await api('/api/audit/anchor', {}); out[0].textContent = x.ok ? 'ثُبّتت مرساة عند السطر ' + x.anchor.seq + '.' : x.error; } }), h('span', { class: 'xs muted', text: 'المرساة تُكتب في ملف خارج قاعدة البيانات؛ تكشف أي إعادة كتابة للسجل.' })));
    out.push(h('div', { class: 'card scroll' }, h('table', null, h('thead', null, h('tr', null, ['#', 'الوقت', 'المستخدم', 'الإجراء', 'الهدف', 'النتيجة', 'السبب'].map((x) => h('th', { text: x })))),
      h('tbody', null, (a.rows || []).map((x) => h('tr', null, h('td', { class: 'num', text: x.seq }), h('td', { class: 'num', text: x.ts.replace('T', ' ').slice(0, 19) }), h('td', { text: (x.actor || '') + (x.role ? ' (' + x.role + ')' : '') }), h('td', { text: x.action }), h('td', { class: 'num', text: x.target || '' }), h('td', null, h('span', { class: 'badge ' + (x.result === 'ok' ? 'ok' : /denied/.test(x.result) ? 'err' : 'warn'), text: x.result })), h('td', { class: 'xs', text: x.reason || '' })))))));
    return out;
  }
  async function viewUsers() {
    const r = await api('/api/admin/users'); const msg = h('div', { role: 'status' }, flash ? h('div', { class: 'callout ok', text: flash }) : null); flash = null;
    return [msg, h('div', { class: 'card scroll' }, h('h2', { style: 'font-size:16px', text: 'المستخدمون' }), h('table', null, h('thead', null, h('tr', null, ['المستخدم', 'الاسم', 'الدور', 'التحقق الثنائي', 'الحالة', ''].map((x) => h('th', { text: x })))),
        h('tbody', null, r.users.map((u) => h('tr', null, h('td', { class: 'num', text: u.username }), h('td', { text: u.name }), h('td', { text: u.roleLabel }), h('td', { text: u.totp ? 'مفعّل' : '—' }), h('td', null, h('span', { class: 'badge ' + (u.active ? (u.locked ? 'warn' : 'ok') : 'err'), text: u.active ? (u.locked ? 'مقفل مؤقتاً' : 'نشط') : 'موقوف' })),
          h('td', null, u.username === me.username ? null : h('button', { class: 'btn', text: u.active ? 'إيقاف الحساب' : 'تفعيل الحساب', onclick: async () => {
            if (u.active && !confirm('إيقاف حساب ' + u.name + '؟ يُسجَّل خروجه من كل أجهزته فوراً ولا يستطيع الدخول حتى تعيد تفعيله. سجلاته تبقى كما هي.')) return;
            const x = await api('/api/admin/user-active', { username: u.username, active: !u.active }); if (x.ok) { flash = x.msg; render(); } else msg.replaceChildren(h('div', { class: 'callout err', text: x.error })); } }))))))),
      h('div', { class: 'card scroll' }, h('h2', { style: 'font-size:16px', text: 'أجهزة الفنيين' }), h('table', null, h('thead', null, h('tr', null, ['الجهاز', 'المستخدم', 'منذ', 'الحالة', ''].map((x) => h('th', { text: x })))),
        h('tbody', null, r.devices.map((d) => h('tr', null, h('td', { class: 'num', text: d.id + ' ' + (d.name || '').slice(0, 30) }), h('td', { text: d.username }), h('td', { class: 'num', text: d.created.slice(0, 10) }), h('td', { text: d.revoked_at ? 'موقوف' : 'نشط' }),
          h('td', null, d.revoked_at ? null : h('button', { class: 'btn', text: 'إيقاف الجهاز', onclick: async () => { if (!confirm('إيقاف الجهاز ' + d.id + '؟ يُسجَّل خروجه فوراً.')) return; const x = await api('/api/admin/revoke-device', { deviceId: d.id }); if (x.ok) { flash = 'أُوقف الجهاز.'; render(); } else msg.replaceChildren(h('div', { class: 'callout err', text: x.error })); } }))))))),
      resetCard(r.users.filter((u) => u.username !== me.username), msg),
      h('p', { class: 'xs muted', text: 'إضافة مستخدم جديد من أداة التشغيل على جهاز الخادم (server/cli.js add-user).' })];
  }
  // تعيين كلمة مرور جديدة لمستخدم نسي كلمته (المالك فقط)
  function resetCard(users, msg) {
    const sel = h('select', { id: 'rp-u' }, users.map((u) => h('option', { value: u.username, text: u.name + ' (' + u.username + ')' })));
    const pw = h('input', { id: 'rp-p', type: 'password', dir: 'ltr', autocomplete: 'new-password' });
    return h('div', { class: 'card stack' }, h('h2', { style: 'font-size:16px', text: 'تعيين كلمة مرور جديدة لمستخدم' }),
      h('p', { class: 'small muted', text: 'لمن نسي كلمة مروره. يخرج من كل أجهزته، وتبلغه بالكلمة الجديدة ليغيّرها من «حسابي».' }),
      h('label', { for: 'rp-u', text: 'المستخدم' }), sel, h('label', { for: 'rp-p', text: 'كلمة المرور الجديدة (8 أحرف على الأقل)' }), pw,
      h('div', null, h('button', { class: 'btn', text: 'تعيين كلمة المرور', onclick: async () => { const x = await api('/api/admin/reset-password', { username: sel.value, password: pw.value }); pw.value = ''; msg.replaceChildren(h('div', { class: 'callout ' + (x.ok ? 'ok' : 'err'), text: x.ok ? x.msg : x.error })); msg.scrollIntoView({ block: 'nearest' }); } })));
  }
  // تغيير كلمة المرور للمستخدم نفسه (كل الأدوار)
  async function viewAccount() {
    const msg = h('div', { role: 'status' });
    const cur = h('input', { id: 'pw-c', type: 'password', dir: 'ltr', autocomplete: 'current-password' }), nx = h('input', { id: 'pw-n', type: 'password', dir: 'ltr', autocomplete: 'new-password' }), nx2 = h('input', { id: 'pw-n2', type: 'password', dir: 'ltr', autocomplete: 'new-password' });
    const go = async (e) => { e.preventDefault(); if (nx.value !== nx2.value) { msg.replaceChildren(h('div', { class: 'callout err', text: 'كلمتا المرور الجديدتان غير متطابقتين.' })); return; }
      const x = await api('/api/me/password', { current: cur.value, next: nx.value }); cur.value = nx.value = nx2.value = '';
      if (x.ok) { me = null; tab = 'status'; renderLogin(x.msg); return; } msg.replaceChildren(h('div', { class: 'callout err', text: x.error })); };
    return [h('form', { class: 'card stack', onsubmit: go }, h('h2', { style: 'font-size:16px', text: 'تغيير كلمة المرور' }), h('p', { class: 'small muted', text: me.name + ' — ' + me.roleLabel + '. بعد التغيير يُسجَّل خروجك من كل الأجهزة.' }),
      h('label', { for: 'pw-c', text: 'كلمة المرور الحالية' }), cur, h('label', { for: 'pw-n', text: 'كلمة المرور الجديدة (8 أحرف على الأقل)' }), nx, h('label', { for: 'pw-n2', text: 'أعد كتابة الجديدة' }), nx2, msg,
      h('div', null, h('button', { class: 'btn primary', type: 'submit', text: 'تغيير كلمة المرور' })))];
  }
  start().catch((e) => { if (e.message !== 'auth') main.replaceChildren(h('div', { class: 'callout err', text: 'تعذّر الاتصال بالخادم.' })); });
})();
