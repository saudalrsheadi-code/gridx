'use strict';
// قاعدة SQLite (وضع WAL). حالة المحرك تُخزَّن كما هي حرفياً؛ القيود لا تُخزَّن بل تُشتق من المحرك.
process.removeAllListeners('warning'); // تحذير node:sqlite التجريبي فقط
const { DatabaseSync } = require('node:sqlite');
const SCHEMA_VERSION = 1;
const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT NOT NULL);
-- مستندات المحرك: كل عنصر من مصفوفة في الحالة صف مستقل بترتيبه؛ والقيم غير المصفوفة صف واحد (coll يبدأ بـ $)
CREATE TABLE IF NOT EXISTS engine_docs(coll TEXT NOT NULL, ord INTEGER NOT NULL, id TEXT, json TEXT NOT NULL, PRIMARY KEY(coll, ord));
CREATE INDEX IF NOT EXISTS engine_docs_id ON engine_docs(coll, id);
-- طلبات الكتابة بمفتاح عدم التكرار: الطلب نفسه لا يُنفذ مرتين، وتُعاد نتيجته الأولى
CREATE TABLE IF NOT EXISTS op_requests(key TEXT PRIMARY KEY, user_id INTEGER, role TEXT, device_id TEXT, op TEXT NOT NULL, payload_hash TEXT NOT NULL,
  ok INTEGER NOT NULL, result TEXT NOT NULL, version_after INTEGER, at TEXT NOT NULL);
-- سجل التدقيق: إضافة فقط، بتسلسل وبصمات مترابطة
CREATE TABLE IF NOT EXISTS audit_log(seq INTEGER PRIMARY KEY, ts TEXT NOT NULL, actor TEXT, role TEXT, device TEXT, action TEXT NOT NULL, target TEXT,
  detail TEXT, reason TEXT, result TEXT NOT NULL, state_version INTEGER, prev_hash TEXT NOT NULL, hash TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log: append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log: append-only'); END;
CREATE TABLE IF NOT EXISTS audit_anchors(seq INTEGER NOT NULL, hash TEXT NOT NULL, at TEXT NOT NULL, dest TEXT NOT NULL);
-- الهوية
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL,
  tech_id TEXT, partner_id TEXT, pass TEXT NOT NULL, totp TEXT, active INTEGER NOT NULL DEFAULT 1, failed INTEGER NOT NULL DEFAULT 0, locked_until TEXT, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, name TEXT, created TEXT NOT NULL, revoked_at TEXT);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, device_id TEXT, created TEXT NOT NULL, expires TEXT NOT NULL, revoked_at TEXT, last_seen TEXT);
-- الملفات حسب البصمة، وربطها بالسجلات
CREATE TABLE IF NOT EXISTS files(sha TEXT PRIMARY KEY, att_id TEXT UNIQUE, size INTEGER NOT NULL, type TEXT, name TEXT, stored_at TEXT NOT NULL, uploaded_by INTEGER, device TEXT);
CREATE TABLE IF NOT EXISTS doc_files(coll TEXT NOT NULL, rec_id TEXT NOT NULL, sha TEXT NOT NULL, name TEXT, linked_at TEXT NOT NULL, linked_by TEXT, PRIMARY KEY(coll, rec_id, sha));
-- طلبات الفنيين الواردة من صناديق الإرسال
CREATE TABLE IF NOT EXISTS tech_submissions(client_id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, device_id TEXT, kind TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1,
  payload TEXT NOT NULL, payload_hash TEXT NOT NULL, files TEXT NOT NULL, status TEXT NOT NULL, result TEXT, received_at TEXT NOT NULL, updated_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 1);
-- بنية جاهزة للتوسع (فارغة في المرحلة الأولى؛ لا يراها المحرك ولا تغيّر القيود)
CREATE TABLE IF NOT EXISTS dimension_types(code TEXT PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS dimension_values(id INTEGER PRIMARY KEY, type TEXT NOT NULL REFERENCES dimension_types(code), code TEXT NOT NULL, name TEXT NOT NULL,
  parent_id INTEGER REFERENCES dimension_values(id), valid_from TEXT, valid_to TEXT, status TEXT NOT NULL DEFAULT 'active', UNIQUE(type, code));
CREATE TABLE IF NOT EXISTS doc_dimensions(coll TEXT NOT NULL, rec_id TEXT NOT NULL, line_ref TEXT NOT NULL DEFAULT '', dim_type TEXT NOT NULL REFERENCES dimension_types(code),
  value_id INTEGER NOT NULL REFERENCES dimension_values(id), source TEXT, set_by TEXT, set_at TEXT NOT NULL, PRIMARY KEY(coll, rec_id, line_ref, dim_type));
CREATE TABLE IF NOT EXISTS parties(id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('vendor','customer')), name TEXT NOT NULL, aliases TEXT NOT NULL DEFAULT '[]',
  vat_no TEXT, vat_status TEXT NOT NULL DEFAULT 'unknown', vat_checked_at TEXT, pay_terms TEXT, bank TEXT, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS due_terms(coll TEXT NOT NULL, rec_id TEXT NOT NULL, due_date TEXT, source TEXT NOT NULL, set_by TEXT, set_at TEXT NOT NULL, PRIMARY KEY(coll, rec_id));
CREATE TABLE IF NOT EXISTS policies(key TEXT NOT NULL, version INTEGER NOT NULL, value TEXT NOT NULL, effective_from TEXT, status TEXT NOT NULL DEFAULT 'draft',
  approved_by TEXT, approval_ref TEXT, created TEXT NOT NULL, PRIMARY KEY(key, version));
CREATE TABLE IF NOT EXISTS periods(id TEXT PRIMARY KEY, date_from TEXT NOT NULL, date_to TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', closed_by TEXT, closed_at TEXT);
`;
const DIMENSIONS = [['project', 'المشروع'], ['contract', 'العقد'], ['team', 'الفريق'], ['technician', 'الفني'], ['vehicle', 'المركبة'], ['branch', 'الفرع'],
  ['vendor', 'المورد'], ['customer', 'العميل'], ['cost_center', 'مركز التكلفة'], ['activity', 'نوع النشاط']];
function open(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  db.exec(SCHEMA);
  const ins = db.prepare('INSERT OR IGNORE INTO dimension_types(code, name) VALUES (?, ?)');
  DIMENSIONS.forEach(([c, n]) => ins.run(c, n));
  if (!getMeta(db, 'schema_version')) setMeta(db, 'schema_version', String(SCHEMA_VERSION));
  return db;
}
const getMeta = (db, k) => { const r = db.prepare('SELECT v FROM meta WHERE k = ?').get(k); return r ? r.v : null; };
const setMeta = (db, k, v) => db.prepare('INSERT INTO meta(k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').run(k, String(v));
// معاملة: كل شيء أو لا شيء
function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (x) {} throw e; }
}
module.exports = { open, getMeta, setMeta, tx, SCHEMA_VERSION };
