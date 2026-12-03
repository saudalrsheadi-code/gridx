'use strict';
// الإقفال الشهري (المرحلة الرابعة): المحاسب يراجع ويطلب، المالك يعتمد، إعادة الفتح للمالك بسبب مكتوب.
// الحماية في دفتر الأستاذ نفسه (guard): أي عملية تضيف أو تغيّر أو تحذف قيداً تاريخه في شهر مقفل تُرفض قبل الحفظ،
// أياً كان مسارها (عملية فردية، اعتماد مستند، استيراد Excel). التصحيح بعد الإقفال: إلغاء بقيد عكسي أو تسوية بتاريخ في فترة مفتوحة.
// المحرك لم يُعدَّل: الحارس يقارن قيود المحرك قبل العملية وبعدها.
const audit = require('./audit');
const { nowISO } = require('./util');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS month_close(ym TEXT PRIMARY KEY, status TEXT NOT NULL CHECK(status IN ('open','requested','closed')),
  requested_by TEXT, requested_at TEXT, request_note TEXT, review TEXT, approved_by TEXT, approved_at TEXT, snapshot TEXT, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS month_close_events(id INTEGER PRIMARY KEY, ym TEXT NOT NULL, ts TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT);
CREATE TRIGGER IF NOT EXISTS mce_no_update BEFORE UPDATE ON month_close_events BEGIN SELECT RAISE(ABORT, 'month_close_events: no update'); END;
CREATE TRIGGER IF NOT EXISTS mce_no_delete BEFORE DELETE ON month_close_events BEGIN SELECT RAISE(ABORT, 'month_close_events: no delete'); END;
`;
const YM = /^\d{4}-(0[1-9]|1[0-2])$/;
const AR_M = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const label = (ym) => AR_M[Number(ym.slice(5, 7)) - 1] + ' ' + ym.slice(0, 4);
const lastDay = (ym) => { const [y, m] = ym.split('-').map(Number); return ym + '-' + String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0'); };
const range = (ym) => [ym + '-01', lastDay(ym)];

function init(db) { db.exec(SCHEMA); }
function closedSet(db) { return new Set(db.prepare("SELECT ym FROM month_close WHERE status = 'closed'").all().map((r) => r.ym)); }
function row(db, ym) { const r = db.prepare('SELECT * FROM month_close WHERE ym = ?').get(ym); if (!r) return { ym, status: 'open' }; ['review', 'snapshot'].forEach((k) => { r[k] = r[k] ? JSON.parse(r[k]) : null; }); return r; }
function event(db, ym, actor, action, detail) { db.prepare('INSERT INTO month_close_events(ym, ts, actor, action, detail) VALUES (?,?,?,?,?)').run(ym, nowISO(), actor, action, detail ? JSON.stringify(detail) : null); }

// الحارس: يقارن قيود الأشهر المقفلة قبل العملية وبعدها (التاريخ والحسابات والمبالغ والأطراف والمشروع)
function makeGuard(G, db) {
  return (prev, next) => {
    const closed = closedSet(db); if (!closed.size) return null;
    const pick = (s) => { const m = new Map(); for (const j of G.journal(s)) { if (closed.has(String(j.date).slice(0, 7))) m.set(j.id, j); } return m; };
    const sig = (j) => JSON.stringify([j.date, j.kind, j.lines.map((l) => [l.acc, G.r2(l.dr || 0), G.r2(l.cr || 0), l.sub || null, l.projectId || l.project || null])]);
    const a = pick(prev), b = pick(next);
    let bad = null;
    for (const [id, j] of b) { const o = a.get(id); if (!o || sig(o) !== sig(j)) { bad = j; break; } }
    if (!bad) for (const [id, j] of a) { if (!b.has(id)) { bad = j; break; } }
    if (!bad) return null;
    const ym = String(bad.date).slice(0, 7);
    return 'شهر ' + label(ym) + ' مقفل؛ لا تُضاف إليه عمليات ولا تُعدَّل (' + (bad.no || bad.id) + ' بتاريخ ' + bad.date + '). '
      + 'سجّل العملية بتاريخ في فترة مفتوحة واذكر التاريخ الأصلي في الملاحظات، أو صحّح بإلغاء/تسوية في فترة مفتوحة. إعادة فتح الشهر للمالك فقط.';
  };
}

// مراجعة الشهر قبل الإقفال: ما يمنع وما يحتاج تأكيداً، مع لقطة الأرقام
function review(ctx, ym) {
  const { G, db } = ctx; const s = ctx.state(); const [from, to] = range(ym); const today = G.todayISO();
  const errors = [], warnings = [], info = [];
  if (!YM.test(ym)) return { errors: ['الشهر غير صالح.'], warnings, info };
  if (to >= today) errors.push('لا يُقفل شهر قبل انتهائه (آخر يوم ' + to + ').');
  const inM = (d) => d && d >= from && d <= to;
  const pend = (s.expenses || []).filter((e) => e.status === 'pending' && inM(e.date));
  if (pend.length) warnings.push(pend.length + ' طلب مصروف بانتظار الاعتماد بتاريخ في الشهر — بعد الإقفال يُعتمد بتاريخ في فترة مفتوحة فقط.');
  const drafts = (s.extracts || []).filter((x) => inM(x.date) && !G.extractCalc(s, x).isApproved && x.status !== 'cancelled' && x.status !== 'rejected');
  if (drafts.length) warnings.push(drafts.length + ' مستخلص غير معتمد بتاريخ في الشهر.');
  let docs = []; try { docs = db.prepare("SELECT id, fields FROM fin_docs WHERE status NOT IN ('posted','rejected')").all().filter((d) => { try { const f = JSON.parse(d.fields || '{}'); return inM(f.date && f.date.value); } catch (e) { return false; } }); } catch (e) { /* لا جدول */ }
  if (docs.length) warnings.push(docs.length + ' مستند وارد لم يُراجع بعد بتاريخ في الشهر.');
  let undoc = []; try { undoc = db.prepare("SELECT rec_id FROM expense_class WHERE class = 'none'").all().map((r) => r.rec_id); } catch (e) { /* */ }
  const und = (s.expenses || []).filter((e) => e.status === 'approved' && inM(e.date) && undoc.includes(e.id));
  if (und.length) warnings.push(und.length + ' مصروف غير موثق (بلا مستند) في الشهر بإجمالي ' + G.r2(G.sum(und, (e) => e.amount + e.vat)).toFixed(2) + ' ر.س.');
  const prevOpen = [];
  const start = ((s.meta && s.meta.opsStart) || from).slice(0, 7); const closed = closedSet(db);
  for (let m = start; m < ym; m = nextYm(m)) if (!closed.has(m)) prevOpen.push(m);
  if (prevOpen.length) warnings.push('أشهر سابقة غير مقفلة: ' + prevOpen.slice(0, 6).map(label).join('، ') + (prevOpen.length > 6 ? '…' : '') + '.');
  if (!G.ledgerCheck(s).ok) errors.push('القيود لا تجتاز فحص التوازن؛ عالج ذلك قبل الإقفال.');
  const snapshot = snap(G, s, ym);
  info.push('الإيرادات ' + snapshot.revenue.toFixed(2) + ' · المصروفات ' + snapshot.opex.toFixed(2) + ' · الربح التشغيلي ' + snapshot.opProfit.toFixed(2) + ' · النقد آخر الشهر ' + snapshot.cashEnd.toFixed(2));
  return { ym, label: label(ym), from, to, errors, warnings, info, snapshot };
}
function nextYm(m) { const [y, mo] = m.split('-').map(Number); return mo === 12 ? (y + 1) + '-01' : y + '-' + String(mo + 1).padStart(2, '0'); }
// أرقام الشهر التي يجب ألا تتغير بعد الإقفال
function snap(G, s, ym) {
  const [from, to] = range(ym); const p = G.pnl(s, from, to); const tb = G.trialBalance(s, to);
  const bal = (pre) => G.r2(G.sum(tb.filter((r) => r.acc.startsWith(pre)), (r) => r.dr - r.cr));
  const jm = G.journal(s).filter((j) => j.date >= from && j.date <= to);
  return { revenue: G.r2(p.revenue), opex: G.r2(p.opex), opProfit: G.r2(p.opProfit), cashEnd: bal('111'), receivable: G.r2(bal('121') + bal('122')),
    suppliers: G.r2(-bal('211')), partnerDues: G.r2(-(bal('231') + bal('232') + bal('233') + bal('234'))), vatIn: bal('131'), vatOut: G.r2(-bal('221')),
    entries: jm.length, dr: G.r2(G.sum(jm, (j) => G.sum(j.lines, (l) => l.dr || 0))) };
}

function request(ctx, ym, who, note, ack) {
  const { db } = ctx; const cur = row(db, ym);
  if (cur.status === 'closed') return { ok: false, error: 'الشهر مقفل فعلاً.' };
  const rv = review(ctx, ym);
  if (rv.errors.length) return { ok: false, error: rv.errors.join(' '), review: rv };
  if (rv.warnings.length && String(ack || '').trim().length < 5) return { ok: false, needAck: true, error: 'توجد ملاحظات على الشهر. راجعها واكتب تأكيدك (5 أحرف على الأقل) لطلب الإقفال.', review: rv };
  db.prepare(`INSERT INTO month_close(ym, status, requested_by, requested_at, request_note, review, updated_at) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(ym) DO UPDATE SET status = excluded.status, requested_by = excluded.requested_by, requested_at = excluded.requested_at, request_note = excluded.request_note, review = excluded.review, updated_at = excluded.updated_at`)
    .run(ym, 'requested', who.username, nowISO(), String(note || ack || '').trim() || null, JSON.stringify(rv), nowISO());
  event(db, ym, who.username, 'requested', { note: note || null, ack: ack || null, warnings: rv.warnings });
  audit.append(db, { action: 'close.request', actor: who.username, role: who.role, target: ym, reason: ack || note || null, detail: { warnings: rv.warnings, snapshot: rv.snapshot } });
  return { ok: true, msg: 'أُرسل طلب إقفال ' + label(ym) + ' إلى المالك للاعتماد.', review: rv };
}
function approve(ctx, ym, who) {
  const { db, G } = ctx; const cur = row(db, ym);
  if (cur.status !== 'requested') return { ok: false, error: cur.status === 'closed' ? 'الشهر مقفل فعلاً.' : 'لا يوجد طلب إقفال لهذا الشهر؛ يبدأ الإقفال بطلب من المحاسب بعد المراجعة.' };
  const rv = review(ctx, ym); if (rv.errors.length) return { ok: false, error: rv.errors.join(' ') };
  db.prepare("UPDATE month_close SET status = 'closed', approved_by = ?, approved_at = ?, snapshot = ?, review = ?, updated_at = ? WHERE ym = ?").run(who.username, nowISO(), JSON.stringify(rv.snapshot), JSON.stringify(rv), nowISO(), ym);
  event(db, ym, who.username, 'closed', { snapshot: rv.snapshot });
  audit.append(db, { action: 'close.approve', actor: who.username, role: who.role, target: ym, detail: { snapshot: rv.snapshot, requestedBy: cur.requested_by } });
  return { ok: true, msg: 'أُقفل ' + label(ym) + '. لا تُضاف إليه عمليات ولا تُعدَّل إلا بإعادة فتحه.', snapshot: rv.snapshot };
}
function rejectRequest(ctx, ym, who, reason) {
  const { db } = ctx; const cur = row(db, ym);
  if (cur.status !== 'requested') return { ok: false, error: 'لا يوجد طلب إقفال معلق لهذا الشهر.' };
  if (String(reason || '').trim().length < 5) return { ok: false, error: 'اكتب سبب رفض الطلب (5 أحرف على الأقل).' };
  db.prepare("UPDATE month_close SET status = 'open', updated_at = ? WHERE ym = ?").run(nowISO(), ym);
  event(db, ym, who.username, 'request_rejected', { reason });
  audit.append(db, { action: 'close.reject', actor: who.username, role: who.role, target: ym, reason: String(reason).trim() });
  return { ok: true, msg: 'رُفض طلب الإقفال وأُعيد للمحاسب.' };
}
function reopen(ctx, ym, who, reason) {
  const { db } = ctx; const cur = row(db, ym);
  if (cur.status !== 'closed') return { ok: false, error: 'الشهر ليس مقفلاً.' };
  if (String(reason || '').trim().length < 10) return { ok: false, error: 'اكتب سبب إعادة الفتح بوضوح (10 أحرف على الأقل). يُحفظ في سجل التدقيق.' };
  db.prepare("UPDATE month_close SET status = 'open', updated_at = ? WHERE ym = ?").run(nowISO(), ym);
  event(db, ym, who.username, 'reopened', { reason, snapshot: cur.snapshot });
  audit.append(db, { action: 'close.reopen', actor: who.username, role: who.role, target: ym, reason: String(reason).trim(), detail: { snapshotAtClose: cur.snapshot } });
  return { ok: true, msg: 'أُعيد فتح ' + label(ym) + '. أقفله من جديد بعد التصحيح.' };
}
// قائمة الأشهر مع التحقق من ثبات أرقام الأشهر المقفلة (يجب أن تطابق لقطة الإقفال)
function list(ctx) {
  const { db, G } = ctx; const s = ctx.state(); const today = G.todayISO();
  const start = ((s.meta && s.meta.opsStart) || today).slice(0, 7); const out = [];
  const firstData = [].concat(s.extracts || [], s.expenses || [], s.collections || [], s.payments || [], s.contributions || []).map((x) => x.date).filter(Boolean).sort()[0];
  let m = (firstData && firstData.slice(0, 7) < start ? firstData.slice(0, 7) : start);
  for (; m <= today.slice(0, 7); m = nextYm(m)) {
    const r = row(db, m); const o = { ym: m, label: label(m), status: r.status, requested_by: r.requested_by || null, requested_at: r.requested_at || null, approved_by: r.approved_by || null, approved_at: r.approved_at || null, ended: lastDay(m) < today };
    if (r.status === 'closed' && r.snapshot) { const now = snap(G, s, m); o.snapshot = r.snapshot; o.drift = Object.keys(r.snapshot).filter((k) => G.r2(r.snapshot[k]) !== G.r2(now[k])).map((k) => ({ k, atClose: r.snapshot[k], now: now[k] })); }
    out.push(o);
  }
  return out.reverse();
}
function events(db, ym) { return db.prepare('SELECT ts, actor, action, detail FROM month_close_events WHERE ym = ? ORDER BY id').all(ym).map((e) => Object.assign(e, { detail: e.detail ? JSON.parse(e.detail) : null })); }
module.exports = { init, makeGuard, closedSet, review, request, approve, rejectRequest, reopen, list, events, row, label, range, snap };
