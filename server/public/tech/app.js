/* GRID X — بوابة الفني (تعمل بلا اتصال)
   كل طلب يُحفظ أولاً في صندوق الإرسال على الجوال (IndexedDB) بمعرّف فريد، مع صوره وبصمة كل صورة.
   الإرسال يتم تلقائياً عند توفر الاتصال، ويُعاد حتى يؤكد الخادم الاستلام. الخادم لا يقبل المعرّف نفسه مرتين،
   فإعادة الإرسال بعد انقطاع لا تنشئ طلباً مكرراً. لا يُحذف طلب من الجوال قبل تأكيد الاستلام. */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const main = $('#main');
  /* ---------- عناصر الواجهة (بلا innerHTML لبيانات المستخدم) ---------- */
  function h(tag, attrs) {
    const el = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => { if (v == null || v === false) return; if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'text') el.textContent = v; else el.setAttribute(k, v === true ? '' : v); });
    for (let i = 2; i < arguments.length; i++) { const c = arguments[i]; (Array.isArray(c) ? c : [c]).forEach((x) => { if (x == null || x === false) return; el.append(x.nodeType ? x : document.createTextNode(String(x))); }); }
    return el;
  }
  const show = (...nodes) => { main.replaceChildren(...nodes); main.focus({ preventScroll: true }); window.scrollTo(0, 0); };
  const money = (n) => new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n) || 0);
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const field = (id, label, input, hint) => h('div', { class: 'field' }, h('label', { for: id, text: label }), input, hint ? h('div', { class: 'hint', text: hint }) : null);

  /* ---------- التخزين المحلي (IndexedDB) ---------- */
  let dbp = null;
  const idb = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('gridx-tech', 1); r.onupgradeneeded = () => { r.result.createObjectStore('outbox', { keyPath: 'clientId' }); r.result.createObjectStore('files', { keyPath: 'sha' }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  async function tx(stores, mode, fn) { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction(stores, mode); let out; Promise.resolve(fn(t)).then((v) => { out = v; }); t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('تعذّر الحفظ على الجوال')); }); }
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const allItems = () => tx(['outbox'], 'readonly', (t) => req(t.objectStore('outbox').getAll()));
  const putItem = (it) => tx(['outbox'], 'readwrite', (t) => { t.objectStore('outbox').put(it); });
  const getFile = (sha) => tx(['files'], 'readonly', (t) => req(t.objectStore('files').get(sha)));
  // الطلب وصوره يُحفظان معاً في معاملة واحدة: إما كلاهما أو لا شيء
  const saveNew = (it, files) => tx(['outbox', 'files'], 'readwrite', (t) => { files.forEach((f) => t.objectStore('files').put(f)); t.objectStore('outbox').put(it); });
  async function dropFilesOf(it) {
    const items = await allItems(); const keep = new Set();
    items.filter((x) => x.clientId !== it.clientId && !['received'].includes(x.status)).forEach((x) => x.files.forEach((f) => keep.add(f.sha)));
    await tx(['files'], 'readwrite', (t) => { it.files.forEach((f) => { if (!keep.has(f.sha)) t.objectStore('files').delete(f.sha); }); });
  }
  const newId = () => { const b = new Uint8Array(18); crypto.getRandomValues(b); return btoa(String.fromCharCode.apply(null, b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  async function shaOf(buf) { const d = await crypto.subtle.digest('SHA-256', buf); return Array.from(new Uint8Array(d)).map((x) => x.toString(16).padStart(2, '0')).join(''); }

  /* ---------- الخادم ---------- */
  async function api(path, opt) {
    const o = Object.assign({ credentials: 'same-origin', cache: 'no-store' }, opt || {});
    o.headers = Object.assign({ 'X-GridX': '1' }, o.headers || {});
    if (o.json !== undefined) { o.method = o.method || 'POST'; o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.json); delete o.json; }
    const r = await fetch(path, o);
    let body = {}; try { body = await r.json(); } catch (e) { body = {}; }
    if (r.status === 401) { const e = new Error(body.error || 'سجّل الدخول'); e.auth = true; throw e; }
    if (r.status >= 500 || r.status === 429) { const e = new Error(body.error || 'الخادم غير متاح مؤقتاً'); e.retry = true; throw e; }
    return Object.assign({ httpStatus: r.status }, body);
  }

  /* ---------- الحالة ---------- */
  let boot = null; try { boot = JSON.parse(localStorage.getItem('gridx.tech.boot') || 'null'); } catch (e) { boot = null; }
  let authNeeded = false; let syncing = false; let lastSyncErr = null;
  function setNet() {
    const n = $('#net'); const on = navigator.onLine;
    n.className = 'net ' + (on ? 'on' : 'off');
    n.textContent = on ? (authNeeded ? 'متصل — يلزم تسجيل الدخول' : 'متصل') : 'بلا اتصال — الطلبات محفوظة على الجوال';
  }

  /* ---------- المزامنة ---------- */
  async function upload(f) {
    const rec = await getFile(f.sha);
    if (!rec) throw Object.assign(new Error('الصورة غير موجودة على الجوال'), { lost: true });
    const r = await api('/api/files', { method: 'POST', body: rec.blob, headers: { 'Content-Type': rec.type || 'application/octet-stream', 'X-File-Sha': rec.sha, 'X-File-Name': encodeURIComponent(rec.name || 'photo') } });
    if (!r.ok) throw Object.assign(new Error(r.error || 'تعذّر رفع الصورة'), { fileRejected: true });
  }
  async function sendOne(it) {
    for (let round = 0; round < 3; round++) {
      it.status = 'sending'; it.attempts = (it.attempts || 0) + 1; it.lastTry = new Date().toISOString(); await putItem(it);
      const r = await api('/api/tech/submit', { json: { clientId: it.clientId, kind: it.kind, data: it.data, files: it.files.map((f) => ({ sha: f.sha, name: f.name, type: f.type, size: f.size })) } });
      if (r.status === 'received') { Object.assign(it, { status: 'received', recordNo: r.recordNo || null, error: null, receivedAt: new Date().toISOString() }); await putItem(it); await dropFilesOf(it); return; }
      if (r.status === 'rejected') { Object.assign(it, { status: 'rejected', error: r.error || 'رُفض الطلب' }); await putItem(it); return; }
      if (r.status === 'incomplete') {
        it.status = 'incomplete'; await putItem(it);
        for (const sha of r.missing || []) { const f = it.files.find((x) => x.sha === sha); if (f) await upload(f); }
        continue; // أعد الإرسال بالمعرّف نفسه بعد رفع الصور الناقصة
      }
      throw Object.assign(new Error(r.error || 'رد غير متوقع من الخادم'), { retry: true });
    }
  }
  async function sync() {
    if (syncing || !navigator.onLine) return; syncing = true; lastSyncErr = null;
    try {
      const run = async () => {
        const items = (await allItems()).filter((x) => ['queued', 'sending', 'incomplete'].includes(x.status)).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
        for (const it of items) {
          try { await sendOne(it); }
          catch (e) {
            if (e.auth) { authNeeded = true; it.status = 'queued'; await putItem(it); break; }
            if (e.lost || e.fileRejected) { it.status = 'rejected'; it.error = e.message; await putItem(it); continue; }
            it.status = 'queued'; it.error = e.message; await putItem(it); lastSyncErr = e.message; break; // انقطاع: يبقى في الصندوق ويُعاد لاحقاً
          }
        }
      };
      // قفل بين النوافذ إن توفر (للأمان فقط؛ الخادم يمنع التكرار في كل الأحوال)
      if (navigator.locks) await navigator.locks.request('gridx-tech-sync', run); else await run();
    } finally { syncing = false; setNet(); if (current === 'home') renderHome(); }
  }
  window.addEventListener('online', () => { setNet(); sync(); });
  window.addEventListener('offline', setNet);
  setInterval(sync, 30000);
  window.GXTech = { sync, allItems };

  /* ---------- الشاشات ---------- */
  let current = 'home';
  const STATUS = { queued: ['في الانتظار — سيُرسل عند الاتصال', 'warn'], sending: ['يُرسل الآن', 'info'], incomplete: ['يكمل رفع الصور', 'info'], received: ['وصل للمحاسب', 'ok'], rejected: ['مرفوض', 'err'] };
  const KIND = { expense: 'مصروف ميداني', fuel: 'وقود', fault: 'بلاغ عطل' };
  async function renderHome() {
    current = 'home';
    const items = (await allItems()).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 30);
    const pending = items.filter((x) => x.status !== 'received' && x.status !== 'rejected').length;
    show(
      h('div', null, h('h1', { style: 'font-size:19px', text: 'أهلاً' + (boot && boot.tech ? ' ' + boot.tech.name : '') }), h('div', { class: 'muted small', text: 'سجّل المصروف أو الوقود أو العطل. يُحفظ على الجوال ويُرسل تلقائياً.' })),
      authNeeded ? h('div', { class: 'callout warn' }, 'انتهت جلسة الدخول. الطلبات محفوظة على الجوال ولن تضيع. ', h('button', { class: 'btn', onclick: renderLogin, text: 'سجّل الدخول للإرسال' })) : null,
      lastSyncErr && navigator.onLine ? h('div', { class: 'callout info', text: 'لم يكتمل الإرسال الآن (' + lastSyncErr + '). سيُعاد تلقائياً.' }) : null,
      h('div', { class: 'tgrid' },
        h('button', { class: 'tbtn', onclick: () => renderForm('expense') }, h('span', { class: 'ti', 'aria-hidden': 'true', text: '﷼' }), 'مصروف ميداني', h('small', { text: 'مشتريات وأدوات' })),
        h('button', { class: 'tbtn teal', onclick: () => renderForm('fuel') }, h('span', { class: 'ti', 'aria-hidden': 'true', text: '⛽' }), 'تسجيل وقود', h('small', { text: 'التعبئة والعداد' })),
        h('button', { class: 'tbtn err wide', onclick: () => renderForm('fault') }, h('span', { class: 'ti', 'aria-hidden': 'true', text: '!' }), h('span', null, 'الإبلاغ عن عطل', h('br'), h('small', { text: 'انقطاع أو خطر في الموقع' })))),
      h('div', { class: 'card' },
        h('div', { class: 'row', style: 'justify-content:space-between' }, h('div', { class: 'strong', text: 'طلباتي' }), pending ? h('span', { class: 'badge warn', text: pending + ' لم يصل بعد' }) : h('span', { class: 'badge ok', text: 'كل شيء وصل' })),
        items.length ? items.map((it) => { const st = STATUS[it.status] || [it.status, '']; return h('div', { class: 'item', 'data-client-id': it.clientId, 'data-status': it.status },
          h('div', { style: 'min-width:0' }, h('div', { text: KIND[it.kind] + (it.data.desc ? ' — ' + it.data.desc : it.data.title ? ' — ' + it.data.title : '') }), h('div', { class: 'xs muted' }, h('span', { class: 'num', text: (it.recordNo || '') + ' ' + (it.data.date || '') }), it.error && it.status === 'rejected' ? h('div', { class: 'xs', style: 'color:var(--err)', text: it.error }) : null)),
          h('div', { style: 'text-align:left' }, it.data.total ? h('div', { class: 'num strong', text: money(it.data.total) }) : null, h('span', { class: 'badge ' + st[1], text: st[0] }))); }) : h('div', { class: 'muted small', text: 'لا طلبات بعد.' })),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => sync(), disabled: !navigator.onLine, text: 'أرسل الآن' }), h('button', { class: 'btn', onclick: logout, text: 'تسجيل الخروج' })));
  }
  function photoInput(id, label, state) {
    const prev = h('div', { class: 'photo' });
    const inp = h('input', { id, type: 'file', accept: 'image/*,application/pdf', capture: 'environment', onchange: async () => {
      const f = inp.files && inp.files[0]; state.file = null; prev.replaceChildren();
      if (!f) return;
      if (f.size > 10 * 1024 * 1024) { prev.append(h('span', { class: 'xs', style: 'color:var(--err)', text: 'حجم الملف أكبر من 10 ميجابايت.' })); inp.value = ''; return; }
      const buf = await f.arrayBuffer(); const sha = await shaOf(buf);
      state.file = { sha, name: f.name || 'photo.jpg', type: f.type || 'image/jpeg', size: f.size, blob: new Blob([buf], { type: f.type || 'image/jpeg' }) };
      if (/^image\//.test(state.file.type)) prev.append(h('img', { src: URL.createObjectURL(state.file.blob), alt: 'معاينة الصورة' }));
      prev.append(h('span', { class: 'xs muted', text: 'أُرفقت: ' + state.file.name }));
    } });
    return h('div', { class: 'field' }, h('label', { for: id, text: label }), inp, prev);
  }
  function projectSel(id) { const s = h('select', { id }); (boot && boot.projects || []).forEach((p) => s.append(h('option', { value: p.id, text: p.code + ' — ' + p.name }))); return s; }
  function renderForm(kind) {
    current = 'form';
    if (!boot) { show(h('div', { class: 'callout warn', text: 'يلزم الاتصال وتسجيل الدخول مرة واحدة أولاً لتحميل قائمة المشاريع.' }), h('button', { class: 'btn', onclick: renderHome, text: 'رجوع' })); return; }
    const st = { file: null }; const err = h('div', { role: 'alert' });
    const F = {}; const inputs = [];
    const add = (k, label, el, hint) => { F[k] = el; inputs.push(field(el.id, label, el, hint)); };
    if (kind === 'expense') {
      const c = h('select', { id: 'te-c' }); boot.categories.forEach((x) => c.append(h('option', { value: x, text: x }))); add('category', 'نوع المصروف', c);
      add('total', 'المبلغ الإجمالي (ريال)', h('input', { id: 'te-t', type: 'number', inputmode: 'decimal', step: '0.01', min: '0' }));
      F.withVat = h('input', { id: 'te-v', type: 'checkbox', checked: true }); inputs.push(h('label', { class: 'check', for: 'te-v' }, F.withVat, 'الفاتورة تتضمن ضريبة القيمة المضافة 15%'));
      add('desc', 'الوصف', h('input', { id: 'te-d', placeholder: 'مثال: شريط عازل وأربطة كابلات' }));
    } else if (kind === 'fuel') {
      add('total', 'المبلغ الإجمالي شامل الضريبة (ريال)', h('input', { id: 'tf-t', type: 'number', inputmode: 'decimal', step: '0.01', min: '0' }));
      add('liters', 'كمية الوقود (لتر)', h('input', { id: 'tf-l', type: 'number', inputmode: 'decimal', step: '0.1', min: '0' }));
      add('odometer', 'قراءة العداد (كم)', h('input', { id: 'tf-o', type: 'number', inputmode: 'numeric', min: '0' }), boot.vehicle ? 'آخر قراءة مسجلة ' + boot.vehicle.odometer + ' كم' : null);
      const d = new Date(); add('time', 'الوقت', h('input', { id: 'tf-tm', type: 'time', value: String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') }));
      add('notes', 'ملاحظات', h('input', { id: 'tf-n' }));
    } else {
      add('title', 'وصف العطل', h('input', { id: 'tx-t', placeholder: 'مثال: احتراق فيوز محول — حي المحمدية' }));
      add('location', 'الموقع', h('input', { id: 'tx-l' }));
      const p = h('select', { id: 'tx-pr' }); p.append(h('option', { value: 'high', text: 'عاجل — انقطاع أو خطر' }), h('option', { value: 'normal', text: 'عادي' })); add('priority', 'الأولوية', p);
    }
    add('projectId', 'المشروع', projectSel('t-p'));
    add('date', 'التاريخ', h('input', { id: 't-d', type: 'date', value: today() }));
    const title = { expense: 'تسجيل مصروف ميداني', fuel: 'تسجيل وقود', fault: 'الإبلاغ عن عطل' }[kind];
    const btn = h('button', { class: 'btn primary', text: kind === 'fault' ? 'إرسال البلاغ' : 'إرسال للمراجعة', onclick: async () => {
      err.replaceChildren();
      const v = (k) => (F[k] ? (F[k].type === 'checkbox' ? F[k].checked : F[k].value.trim()) : undefined);
      const bad = (m, k) => { err.replaceChildren(h('div', { class: 'callout err', text: m })); if (k && F[k]) F[k].focus(); };
      if (kind !== 'fault' && !(Number(v('total')) > 0)) return bad('أدخل المبلغ.', 'total');
      if (kind === 'expense' && !v('desc')) return bad('اكتب وصفاً مختصراً للمصروف.', 'desc');
      if (kind === 'fuel' && !(Number(v('liters')) > 0)) return bad('أدخل كمية الوقود باللتر.', 'liters');
      if (kind === 'fuel' && !(Number(v('odometer')) > 0)) return bad('أدخل قراءة العداد.', 'odometer');
      if (kind === 'fault' && !v('title')) return bad('اكتب وصف العطل.', 'title');
      if (!v('projectId')) return bad('اختر المشروع.', 'projectId');
      const data = {}; Object.keys(F).forEach((k) => { data[k] = v(k); });
      const it = { clientId: newId(), kind, data, files: st.file ? [{ sha: st.file.sha, name: st.file.name, type: st.file.type, size: st.file.size }] : [], status: 'queued', createdAt: new Date().toISOString(), attempts: 0 };
      btn.disabled = true;
      try { await saveNew(it, st.file ? [{ sha: st.file.sha, name: st.file.name, type: st.file.type, size: st.file.size, blob: st.file.blob }] : []); }
      catch (e) { btn.disabled = false; return bad('تعذّر الحفظ على الجوال: ' + e.message + '. لم يُسجل الطلب؛ حاول مرة أخرى.'); }
      await renderHome();
      main.prepend(h('div', { class: 'callout ok', role: 'status', text: navigator.onLine ? 'حُفظ الطلب ويُرسل الآن.' : 'حُفظ الطلب على الجوال، وسيُرسل تلقائياً عند عودة الاتصال.' }));
      sync();
    } });
    show(h('div', { class: 'row' }, h('button', { class: 'back', 'aria-label': 'رجوع', onclick: renderHome, text: '→' }), h('h2', { style: 'font-size:17px', text: title })),
      err, h('div', { class: 'card stack' }, inputs, photoInput('t-up', kind === 'fault' ? 'صورة الموقع' : 'تصوير الفاتورة', st)), btn,
      kind !== 'fault' ? h('div', { class: 'xs muted', text: 'يُرسل الطلب للمحاسب بحالة «قيد المراجعة» ولا يُخصم من العهدة إلا بعد الاعتماد.' }) : null);
  }
  function renderLogin(msg) {
    current = 'login';
    const u = h('input', { id: 'l-u', autocomplete: 'username', autocapitalize: 'none', dir: 'ltr' }); const p = h('input', { id: 'l-p', type: 'password', autocomplete: 'current-password', dir: 'ltr' });
    const err = h('div', { role: 'alert' }, typeof msg === 'string' ? h('div', { class: 'callout info', text: msg }) : null);
    const go = async () => {
      err.replaceChildren();
      try {
        const r = await api('/api/login', { json: { username: u.value.trim(), password: p.value, deviceName: (navigator.userAgent || '').slice(0, 60) } });
        if (!r.ok) return err.replaceChildren(h('div', { class: 'callout err', text: r.error || 'تعذّر الدخول' }));
        if (r.user.role !== 'technician') return err.replaceChildren(h('div', { class: 'callout err', text: 'هذه البوابة لحسابات الفنيين فقط.' }));
        authNeeded = false; await loadBoot(); renderHome(); sync();
      } catch (e) { err.replaceChildren(h('div', { class: 'callout err', text: navigator.onLine ? 'تعذّر الاتصال بالخادم. أعد المحاولة.' : 'لا يوجد اتصال. سجّل الدخول عند توفر الإنترنت.' })); }
    };
    show(h('h1', { style: 'font-size:19px', text: 'دخول الفني' }), err, h('form', { class: 'card stack', onsubmit: (e) => { e.preventDefault(); go(); } }, field('l-u', 'اسم المستخدم', u), field('l-p', 'كلمة المرور', p), h('button', { class: 'btn primary', type: 'submit', text: 'دخول' })),
      boot ? h('button', { class: 'btn', onclick: renderHome, text: 'رجوع إلى طلباتي' }) : null);
    u.focus();
  }
  async function loadBoot() { const b = await api('/api/tech/bootstrap'); if (b.ok) { boot = { tech: b.tech, projects: b.projects, categories: b.categories, vehicle: b.vehicle, user: b.user }; localStorage.setItem('gridx.tech.boot', JSON.stringify(boot)); } return b; }
  async function logout() {
    const pend = (await allItems()).filter((x) => !['received', 'rejected'].includes(x.status)).length;
    if (pend && !confirm('لديك ' + pend + ' طلب لم يصل بعد. تبقى محفوظة على الجوال وتُرسل بعد الدخول مجدداً. تسجيل الخروج؟')) return;
    try { await api('/api/logout', { json: {} }); } catch (e) { /* بلا اتصال */ }
    authNeeded = true; renderLogin('سُجّل الخروج.');
  }

  /* ---------- البدء ---------- */
  (async () => {
    setNet();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/tech/sw.js', { scope: '/tech/' }).catch(() => {});
    try { await loadBoot(); renderHome(); sync(); }
    catch (e) { if (e.auth) { authNeeded = true; if (boot) { renderHome(); } else renderLogin(); } else if (boot) renderHome(); else renderLogin('لا يوجد اتصال بالخادم. يلزم الاتصال مرة واحدة لتسجيل الدخول.'); setNet(); }
  })();
})();
