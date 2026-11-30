import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(__dirname, '../data');
fs.mkdirSync(DATA_DIR, { recursive: true });
export const DB_PATH = process.env.EWMP_DB || path.join(DATA_DIR, 'ewmp.db');

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS faculties (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS study_programs (
  name TEXT PRIMARY KEY,
  faculty_id INTEGER NOT NULL REFERENCES faculties(id)
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','head','lecturer')),
  name TEXT NOT NULL,
  nik TEXT,
  position_title TEXT,
  faculty_id INTEGER REFERENCES faculties(id),
  study_program TEXT,
  supervisor_name TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Master_Category sheet
CREATE TABLE IF NOT EXISTS categories (
  name TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  max_per_semester REAL NOT NULL,
  legacy_group TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);
-- Master_Rules sheet
CREATE TABLE IF NOT EXISTS rules (
  id INTEGER PRIMARY KEY,
  category TEXT NOT NULL REFERENCES categories(name),
  sub_category TEXT NOT NULL,
  rule_code TEXT NOT NULL,
  base_credit REAL NOT NULL DEFAULT 0,
  divisor REAL NOT NULL DEFAULT 0,
  default_capacity REAL NOT NULL DEFAULT 0,
  max_credit_row REAL NOT NULL DEFAULT 0,
  required_input TEXT,
  formula_description TEXT,
  note TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT,
  updated_by INTEGER REFERENCES users(id),
  UNIQUE (category, sub_category)
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS periods (
  id INTEGER PRIMARY KEY,
  academic_year TEXT NOT NULL,
  semester TEXT NOT NULL CHECK (semester IN ('Fall','Spring','Summer')),
  opens_on TEXT NOT NULL,
  deadline TEXT NOT NULL,
  UNIQUE (academic_year, semester)
);
-- One EWMP form per lecturer per semester
CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY,
  lecturer_id INTEGER NOT NULL REFERENCES users(id),
  academic_year TEXT NOT NULL,
  semester TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','submitted','head_approved','returned','final_approved')),
  returned_by TEXT,
  submitted_at TEXT,
  head_reviewer_id INTEGER REFERENCES users(id),
  head_reviewed_at TEXT,
  head_comment TEXT,
  admin_reviewer_id INTEGER REFERENCES users(id),
  admin_reviewed_at TEXT,
  admin_comment TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (lecturer_id, academic_year, semester)
);
-- EWMP_Input rows
CREATE TABLE IF NOT EXISTS activities (
  id INTEGER PRIMARY KEY,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  sub_category TEXT NOT NULL,
  description TEXT,
  evidence_url TEXT,
  qty REAL, course_sks REAL, students REAL, capacity REAL,
  meetings_lecturer REAL, meetings_all REAL, progress_pct REAL, role_pct REAL,
  -- computed snapshot (columns P..Y)
  rule_code TEXT, base REAL, divisor REAL, capacity_used REAL, max_row REAL,
  credit_raw REAL, credit_final REAL, required_input TEXT, check_msg TEXT, legacy_group TEXT,
  review_flag TEXT,          -- set by reviewer: NULL | 'flagged'
  review_note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS status_history (
  id INTEGER PRIMARY KEY,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_id INTEGER REFERENCES users(id),
  comment TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  dedupe_key TEXT UNIQUE,
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id),
  author_role TEXT NOT NULL,
  strengths TEXT,
  improvements TEXT,
  focus_category TEXT,
  target_credits REAL,
  for_period TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (submission_id, author_id)
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  actor_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;
db.exec(SCHEMA);

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export const q = {
  get: (sql, ...p) => db.prepare(sql).get(...p),
  all: (sql, ...p) => db.prepare(sql).all(...p),
  run: (sql, ...p) => db.prepare(sql).run(...p),
};

export function getSettings() {
  const rows = q.all('SELECT key, value FROM settings');
  const s = {};
  for (const r of rows) s[r.key] = isNaN(Number(r.value)) || r.value === '' ? r.value : Number(r.value);
  return s;
}

export function audit(actorId, action, detail) {
  q.run('INSERT INTO audit_log (actor_id, action, detail) VALUES (?,?,?)', actorId ?? null, action, typeof detail === 'string' ? detail : JSON.stringify(detail ?? null));
}
