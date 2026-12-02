import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * PostgreSQL everywhere:
 *  - DATABASE_URL / POSTGRES_URL set (Vercel + Supabase) -> the shared hosted database, so every server instance sees the same data
 *  - no DATABASE_URL (local `npm run dev`) -> PGlite, an embedded Postgres stored in server/data/pgdata,
 *    so nothing has to be installed on the laptop.
 * The app's SQL is written once; `?` placeholders and datetime('now') are translated below.
 */
const __dirname = path.dirname(fileURLToPath(import.meta.url));
// On Vercel the deployed files are read-only, so anything written to disk goes to /tmp.
export const DATA_DIR = process.env.EWMP_DATA_DIR || (process.env.VERCEL ? '/tmp/ewmp' : path.resolve(__dirname, '../data'));
fs.mkdirSync(DATA_DIR, { recursive: true });
const DATABASE_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL;

const NOW = "to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')";
// COUNT(*) is BIGINT and ROUND(...) is NUMERIC in Postgres; both come back as JS numbers.
const PARSERS = { 20: (v) => parseInt(v, 10), 1700: (v) => parseFloat(v) };

async function pgDriver() {
  const { default: pg } = await import('pg');
  for (const [oid, fn] of Object.entries(PARSERS)) pg.types.setTypeParser(Number(oid), fn);
  // Supabase URLs say sslmode=require, which newer pg reads as "verify the CA" and Supabase's pooler fails;
  // libpq's meaning (encrypted, CA not checked) is what the URL intends.
  const url = new URL(DATABASE_URL);
  if (url.searchParams.get('sslmode') === 'require' && !url.searchParams.has('uselibpqcompat')) url.searchParams.set('uselibpqcompat', 'true');
  const pool = new pg.Pool({ connectionString: url.toString(), max: 5, idleTimeoutMillis: 10_000 });
  if (process.env.VERCEL) {
    try { (await import('@vercel/functions')).attachDatabasePool(pool); } catch { /* optional helper */ }
  }
  return {
    kind: 'postgres',
    query: async (client, text, params) => (await (client || pool).query(text, params)).rows,
    exec: async (client, text) => { await (client || pool).query(text); },
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const r = await fn(client);
        await client.query('COMMIT');
        return r;
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

async function pgliteDriver() {
  const { PGlite } = await import('@electric-sql/pglite');
  // EWMP_DB points the tests at a throwaway database directory.
  const db = new PGlite(process.env.EWMP_DB || path.join(DATA_DIR, 'pgdata'), { parsers: PARSERS });
  await db.waitReady;
  return {
    kind: 'pglite',
    query: async (client, text, params) => (await (client || db).query(text, params)).rows,
    exec: async (client, text) => { await (client || db).exec(text); },
    transaction: (fn) => db.transaction(fn),
    close: () => db.close(),
  };
}

const driver = DATABASE_URL ? await pgDriver() : await pgliteDriver();
export const DB_KIND = driver.kind;
const current = new AsyncLocalStorage(); // the transaction client, if the caller is inside tx()

function toPg(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`).replace(/datetime\('now'\)/g, NOW);
}
async function run(sql, params) {
  try {
    // undefined/NaN become NULL (SQLite was lenient here; Postgres rejects NaN for an INTEGER column)
    return await driver.query(current.getStore(), toPg(sql), params.map((v) => (v === undefined || Number.isNaN(v) ? null : v)));
  } catch (e) {
    // Keep SQLite-style messages so callers can keep checking for "UNIQUE".
    if (e.code === '23505') e.message = `UNIQUE constraint failed: ${e.detail || e.message}`;
    throw e;
  }
}

export const q = {
  get: async (sql, ...p) => (await run(sql, p))[0],
  all: (sql, ...p) => run(sql, p),
  run: async (sql, ...p) => { await run(sql, p); },
  /** INSERT ... and return the new row's id. */
  insert: async (sql, ...p) => (await run(`${sql} RETURNING id`, p))[0].id,
  exec: (sql) => driver.exec(current.getStore(), toPg(sql)),
};

/** Run fn inside one transaction; queries made by fn (and anything it calls) use the same connection. */
export async function tx(fn) {
  if (current.getStore()) return fn();
  return driver.transaction((client) => current.run(client, fn));
}

export const closeDb = () => driver.close();

const DATE_DEFAULT = `DEFAULT (${NOW})`;
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS faculties (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS study_programs (
  name TEXT PRIMARY KEY,
  faculty_id INTEGER NOT NULL REFERENCES faculties(id)
);
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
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
  created_at TEXT NOT NULL ${DATE_DEFAULT}
);
-- Master_Category sheet
CREATE TABLE IF NOT EXISTS categories (
  name TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  max_per_semester DOUBLE PRECISION NOT NULL,
  legacy_group TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);
-- Master_Rules sheet
CREATE TABLE IF NOT EXISTS rules (
  id SERIAL PRIMARY KEY,
  category TEXT NOT NULL REFERENCES categories(name),
  sub_category TEXT NOT NULL,
  rule_code TEXT NOT NULL,
  base_credit DOUBLE PRECISION NOT NULL DEFAULT 0,
  divisor DOUBLE PRECISION NOT NULL DEFAULT 0,
  default_capacity DOUBLE PRECISION NOT NULL DEFAULT 0,
  max_credit_row DOUBLE PRECISION NOT NULL DEFAULT 0,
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
  id SERIAL PRIMARY KEY,
  academic_year TEXT NOT NULL,
  semester TEXT NOT NULL CHECK (semester IN ('Fall','Spring','Summer')),
  opens_on TEXT NOT NULL,
  deadline TEXT NOT NULL,
  UNIQUE (academic_year, semester)
);
-- One EWMP form per lecturer per semester
CREATE TABLE IF NOT EXISTS submissions (
  id SERIAL PRIMARY KEY,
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
  created_at TEXT NOT NULL ${DATE_DEFAULT},
  updated_at TEXT NOT NULL ${DATE_DEFAULT},
  UNIQUE (lecturer_id, academic_year, semester)
);
-- EWMP_Input rows
CREATE TABLE IF NOT EXISTS activities (
  id SERIAL PRIMARY KEY,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  sub_category TEXT NOT NULL,
  description TEXT,
  evidence_url TEXT,
  qty DOUBLE PRECISION, course_sks DOUBLE PRECISION, students DOUBLE PRECISION, capacity DOUBLE PRECISION,
  meetings_lecturer DOUBLE PRECISION, meetings_all DOUBLE PRECISION, progress_pct DOUBLE PRECISION, role_pct DOUBLE PRECISION,
  -- computed snapshot (columns P..Y)
  rule_code TEXT, base DOUBLE PRECISION, divisor DOUBLE PRECISION, capacity_used DOUBLE PRECISION, max_row DOUBLE PRECISION,
  credit_raw DOUBLE PRECISION, credit_final DOUBLE PRECISION, required_input TEXT, check_msg TEXT, legacy_group TEXT,
  review_flag TEXT,          -- set by reviewer: NULL | 'flagged'
  review_note TEXT,
  created_at TEXT NOT NULL ${DATE_DEFAULT},
  updated_at TEXT NOT NULL ${DATE_DEFAULT}
);
CREATE TABLE IF NOT EXISTS status_history (
  id SERIAL PRIMARY KEY,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_id INTEGER REFERENCES users(id),
  comment TEXT,
  created_at TEXT NOT NULL ${DATE_DEFAULT}
);
CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  dedupe_key TEXT UNIQUE,
  read_at TEXT,
  created_at TEXT NOT NULL ${DATE_DEFAULT}
);
CREATE TABLE IF NOT EXISTS feedback (
  id SERIAL PRIMARY KEY,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id),
  author_role TEXT NOT NULL,
  strengths TEXT,
  improvements TEXT,
  focus_category TEXT,
  target_credits DOUBLE PRECISION,
  for_period TEXT,
  created_at TEXT NOT NULL ${DATE_DEFAULT},
  UNIQUE (submission_id, author_id)
);
CREATE TABLE IF NOT EXISTS audit_log (
  id SERIAL PRIMARY KEY,
  actor_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL ${DATE_DEFAULT}
);
`;
export const TABLES = ['audit_log', 'feedback', 'notifications', 'status_history', 'activities', 'submissions', 'periods', 'settings', 'rules', 'categories', 'users', 'study_programs', 'faculties'];

export async function getSettings() {
  const rows = await q.all('SELECT key, value FROM settings');
  const s = {};
  for (const r of rows) s[r.key] = isNaN(Number(r.value)) || r.value === '' ? r.value : Number(r.value);
  return s;
}

export async function audit(actorId, action, detail) {
  await q.run('INSERT INTO audit_log (actor_id, action, detail) VALUES (?,?,?)', actorId ?? null, action, typeof detail === 'string' ? detail : JSON.stringify(detail ?? null));
}
