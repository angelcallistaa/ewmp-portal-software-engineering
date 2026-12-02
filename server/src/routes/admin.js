import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { q, tx, getSettings, audit } from '../db.js';
import { requireRole, publicUser, loadUser, checkNewPassword } from '../auth.js';
import { recomputeEditable, lecturerYear, notifyRole } from '../services.js';
import { runReminders } from '../reminders.js';
import { RULE_CODES, SEMESTERS } from '../../../shared/engine.js';

export const adminRouter = Router();
adminRouter.use(requireRole('admin'));

/** A number from 0 up to max; anything else (negative, text, huge) is refused with a clear message. */
const nonNeg = (v, name, max = 1000) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').trim() === '' ? NaN : v);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${name} must be a number of 0 or more.`);
  if (n > max) throw new Error(`${name} cannot be more than ${max}.`);
  return n;
};
const shortText = (v, max, name) => {
  const s = String(v ?? '').trim();
  if (s.length > max) throw new Error(`${name} is too long (at most ${max} characters).`);
  return s;
};
/** Limits for the admin's own numbers. Credits per row or semester never get near 100 in the SK. */
const LIMITS = { base_credit: 100, divisor: 1000, default_capacity: 1000, max_credit_row: 100, max_per_semester: 100, annual: 200, students: 1000 };

/* ---------- Points & rules (Master_Rules) ---------- */
adminRouter.get('/rules', async (req, res) => {
  res.json(await q.all(`SELECT r.*, u.name AS updated_by_name FROM rules r LEFT JOIN users u ON u.id = r.updated_by
                  JOIN categories c ON c.name = r.category ORDER BY c.sort_order, r.sort_order, r.id`));
});

async function cleanRule(b) {
  if (!RULE_CODES.includes(b.rule_code)) throw new Error('Pick a valid rule code.');
  if (!String(b.sub_category || '').trim()) throw new Error('Activity name is required.');
  if (!await q.get('SELECT 1 FROM categories WHERE name = ?', b.category)) throw new Error('Pick a valid category.');
  return {
    category: b.category, sub_category: shortText(b.sub_category, 150, 'Activity name'), rule_code: b.rule_code,
    base_credit: nonNeg(b.base_credit ?? 0, 'Base credit', LIMITS.base_credit), divisor: nonNeg(b.divisor ?? 0, 'Divisor', LIMITS.divisor),
    default_capacity: nonNeg(b.default_capacity ?? 0, 'Standard class capacity', LIMITS.default_capacity),
    max_credit_row: nonNeg(b.max_credit_row ?? 0, 'Max credit per row', LIMITS.max_credit_row),
    required_input: shortText(b.required_input, 100, 'Lecturer enters'), formula_description: shortText(b.formula_description, 300, 'Explanation'),
    note: shortText(b.note, 300, 'Internal note') || null,
    active: b.active === false || b.active === 0 ? 0 : 1,
  };
}

adminRouter.post('/rules', async (req, res) => {
  try {
    const r = await cleanRule(req.body || {});
    const order = (await q.get('SELECT COALESCE(MAX(sort_order),0)+1 AS n FROM rules WHERE category=?', r.category)).n;
    await q.run(`INSERT INTO rules (category, sub_category, rule_code, base_credit, divisor, default_capacity, max_credit_row, required_input,
           formula_description, note, active, sort_order, updated_at, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'),?)`,
      r.category, r.sub_category, r.rule_code, r.base_credit, r.divisor, r.default_capacity, r.max_credit_row, r.required_input,
      r.formula_description, r.note, r.active, order, req.user.id);
    await audit(req.user.id, 'rule.create', r);
    res.status(201).json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: String(e.message).includes('UNIQUE') ? 'That activity already exists in this category.' : e.message });
  }
});

adminRouter.put('/rules/:id', async (req, res) => {
  const old = await q.get('SELECT * FROM rules WHERE id=?', Number(req.params.id));
  if (!old) return res.status(404).json({ error: 'Rule not found.' });
  try {
    const r = await cleanRule({ ...old, ...req.body, category: old.category });
    const recalculated = await tx(async () => {
      await q.run(`UPDATE rules SET sub_category=?, rule_code=?, base_credit=?, divisor=?, default_capacity=?, max_credit_row=?, required_input=?,
             formula_description=?, note=?, active=?, updated_at=datetime('now'), updated_by=? WHERE id=?`,
        r.sub_category, r.rule_code, r.base_credit, r.divisor, r.default_capacity, r.max_credit_row, r.required_input,
        r.formula_description, r.note, r.active, req.user.id, old.id);
      if (r.sub_category !== old.sub_category)
        await q.run(`UPDATE activities SET sub_category=? WHERE category=? AND sub_category=? AND submission_id IN
               (SELECT id FROM submissions WHERE status IN ('draft','returned'))`, r.sub_category, old.category, old.sub_category);
      return await recomputeEditable();
    });
    await audit(req.user.id, 'rule.update', { id: old.id, before: old, after: r });
    res.json({ ok: true, recalculated });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

/* ---------- Category caps (Master_Category) ---------- */
adminRouter.put('/categories/:name', async (req, res) => {
  const c = await q.get('SELECT * FROM categories WHERE name=?', req.params.name);
  if (!c) return res.status(404).json({ error: 'Category not found.' });
  try {
    const max = nonNeg(req.body.max_per_semester, 'Max credits per semester', LIMITS.max_per_semester);
    const legacy = shortText(req.body.legacy_group || c.legacy_group, 60, 'Legacy group');
    await q.run('UPDATE categories SET max_per_semester=?, legacy_group=? WHERE name=?', max, legacy, c.name);
    await q.run(`UPDATE activities SET legacy_group=? WHERE category=? AND submission_id IN (SELECT id FROM submissions WHERE status IN ('draft','returned'))`, legacy, c.name);
    await audit(req.user.id, 'category.update', { name: c.name, max, legacy });
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

/** AY2627 style: the second year must follow the first. */
const validAY = (v) => { const m = /^AY(\d{2})(\d{2})$/.exec(String(v)); return !!m && Number(m[2]) === (Number(m[1]) + 1) % 100; };

/* ---------- Thresholds & settings ---------- */
const SETTING_KEYS = ['annual_min', 'annual_max', 'teaching_min', 'remedial_min_students', 'active_academic_year', 'reminder_days'];
adminRouter.put('/settings', async (req, res) => {
  try {
    const b = req.body || {};
    const s = { ...(await getSettings()) };
    for (const k of SETTING_KEYS) if (b[k] !== undefined) s[k] = b[k];
    s.annual_min = nonNeg(s.annual_min, 'Minimum credits per year', LIMITS.annual);
    s.annual_max = nonNeg(s.annual_max, 'Maximum credits per year', LIMITS.annual);
    s.teaching_min = nonNeg(s.teaching_min, 'Minimum teaching credits per year', LIMITS.annual);
    s.remedial_min_students = nonNeg(s.remedial_min_students, 'Remedial minimum students', LIMITS.students);
    if (s.annual_min > s.annual_max) throw new Error('Minimum credits per year cannot be higher than the maximum.');
    if (s.teaching_min > s.annual_max) throw new Error('Minimum teaching credits cannot be higher than the maximum credits per year.');
    if (!Number.isInteger(s.remedial_min_students)) throw new Error('Remedial minimum students must be a whole number.');
    if (!validAY(s.active_academic_year)) throw new Error('Academic year looks like AY2627 (two years in a row).');
    const days = String(s.reminder_days).replace(/\s/g, '');
    if (!/^\d{1,3}(,\d{1,3})*$/.test(days)) throw new Error('Reminder days is a list like 7,3,1.');
    const list = days.split(',').map(Number);
    if (list.length > 10 || list.some((d) => d < 1 || d > 60)) throw new Error('Use up to 10 reminder days, each between 1 and 60.');
    s.reminder_days = [...new Set(list)].sort((a, b) => b - a).join(',');
    await tx(async () => {
      for (const k of SETTING_KEYS) await q.run('INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, String(s[k]));
      await recomputeEditable();
    });
    await audit(req.user.id, 'settings.update', s);
    res.json(await getSettings());
  } catch (e) { res.status(400).json({ error: e.message }); }
});

/* ---------- Periods & deadlines ---------- */
adminRouter.put('/periods', async (req, res) => {
  const { academic_year, semester, opens_on, deadline } = req.body || {};
  if (!validAY(academic_year)) return res.status(400).json({ error: 'Academic year looks like AY2627 (two years in a row).' });
  if (!SEMESTERS.includes(semester)) return res.status(400).json({ error: 'Unknown semester.' });
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!iso.test(opens_on) || !iso.test(deadline)) return res.status(400).json({ error: 'Pick both dates.' });
  if (opens_on > deadline) return res.status(400).json({ error: 'The form must open before the deadline.' });
  const before = await q.get('SELECT * FROM periods WHERE academic_year=? AND semester=?', academic_year, semester);
  await q.run(`INSERT INTO periods (academic_year, semester, opens_on, deadline) VALUES (?,?,?,?)
         ON CONFLICT(academic_year, semester) DO UPDATE SET opens_on=excluded.opens_on, deadline=excluded.deadline`, academic_year, semester, opens_on, deadline);
  if (!before || before.deadline !== deadline)
    await notifyRole('lecturer', { type: 'deadline', title: `${semester} ${academic_year} deadline ${before ? 'changed' : 'set'}: ${deadline}`, body: `The EWMP form opens ${opens_on}.`, link: `/my-ewmp?semester=${semester}` });
  await audit(req.user.id, 'period.upsert', req.body);
  res.json(await q.all('SELECT * FROM periods ORDER BY academic_year DESC, opens_on'));
});

adminRouter.post('/reminders/run', async (req, res) => res.json({ sent: await runReminders() }));

/* ---------- Users ---------- */
adminRouter.get('/users', async (req, res) => {
  res.json((await q.all('SELECT u.*, f.name AS faculty_name FROM users u LEFT JOIN faculties f ON f.id=u.faculty_id ORDER BY role, name')).map(publicUser));
});

async function cleanUser(b, isNew) {
  if (!['admin', 'head', 'lecturer'].includes(b.role)) throw new Error('Pick a role.');
  if (!String(b.name || '').trim()) throw new Error('Name is required.');
  if (!/^\S+@\S+\.\S+$/.test(String(b.email || ''))) throw new Error('Enter a valid email.');
  if (isNew && checkNewPassword(b.password)) throw new Error(checkNewPassword(b.password));
  for (const [label, v] of [['Name', b.name], ['Email', b.email], ['NIK', b.nik], ['Position title', b.position_title], ['Supervisor', b.supervisor_name]])
    if (v && String(v).length > 120) throw new Error(`${label} is too long (at most 120 characters).`);
  let faculty_id = b.faculty_id ? Number(b.faculty_id) : null;
  if (b.study_program) {
    const sp = await q.get('SELECT * FROM study_programs WHERE name=?', b.study_program);
    if (!sp) throw new Error('Unknown study program.');
    if (b.role === 'lecturer') faculty_id = sp.faculty_id;
  }
  if (b.role !== 'admin' && !faculty_id) throw new Error('Heads and lecturers need a faculty.');
  return { ...b, name: String(b.name).trim(), email: String(b.email).trim().toLowerCase(), faculty_id };
}

adminRouter.post('/users', async (req, res) => {
  try {
    const u = await cleanUser(req.body || {}, true);
    const id = await q.insert(`INSERT INTO users (email, password_hash, role, name, nik, position_title, faculty_id, study_program, supervisor_name)
                     VALUES (?,?,?,?,?,?,?,?,?)`, u.email, bcrypt.hashSync(u.password, 10), u.role, u.name, u.nik || null,
      u.position_title || null, u.faculty_id, u.study_program || null, u.supervisor_name || null);
    await audit(req.user.id, 'user.create', { email: u.email, role: u.role });
    res.status(201).json(publicUser(await loadUser(id)));
  } catch (e) { res.status(400).json({ error: String(e.message).includes('UNIQUE') ? 'That email is already used.' : e.message }); }
});

adminRouter.put('/users/:id', async (req, res) => {
  const old = await q.get('SELECT * FROM users WHERE id=?', Number(req.params.id));
  if (!old) return res.status(404).json({ error: 'User not found.' });
  try {
    const u = await cleanUser({ ...old, ...req.body }, false);
    if (old.id === req.user.id && (u.role !== 'admin' || u.active === 0 || u.active === false)) throw new Error('You can’t remove your own admin access.');
    if (req.body.password && checkNewPassword(req.body.password)) throw new Error(checkNewPassword(req.body.password));
    await q.run(`UPDATE users SET email=?, role=?, name=?, nik=?, position_title=?, faculty_id=?, study_program=?, supervisor_name=?, active=? WHERE id=?`,
      u.email, u.role, u.name, u.nik || null, u.position_title || null, u.faculty_id, u.study_program || null, u.supervisor_name || null,
      u.active === false || u.active === 0 ? 0 : 1, old.id);
    if (req.body.password) {
      await q.run('UPDATE users SET password_hash=? WHERE id=?', bcrypt.hashSync(String(req.body.password), 10), old.id);
    }
    await audit(req.user.id, 'user.update', { id: old.id });
    res.json(publicUser(await loadUser(old.id)));
  } catch (e) { res.status(400).json({ error: String(e.message).includes('UNIQUE') ? 'That email is already used.' : e.message }); }
});

/* ---------- Reports ---------- */
adminRouter.get('/stats', async (req, res) => {
  const ay = req.query.ay || (await getSettings()).active_academic_year;
  const byStatus = await q.all('SELECT semester, status, COUNT(*) AS n FROM submissions WHERE academic_year=? GROUP BY semester, status', ay);
  const lecturers = (await q.get("SELECT COUNT(*) AS n FROM users WHERE role='lecturer' AND active=1")).n;
  res.json({ ay, lecturers, byStatus });
});

adminRouter.get('/export.csv', async (req, res) => {
  const ay = req.query.ay || (await getSettings()).active_academic_year;
  const ls = await q.all("SELECT u.*, f.name AS faculty_name FROM users u LEFT JOIN faculties f ON f.id=u.faculty_id WHERE role='lecturer' ORDER BY f.name, u.name");
  const cats = (await q.all('SELECT name FROM categories ORDER BY sort_order')).map((c) => c.name);
  const head = ['Name', 'NIK', 'Faculty', 'Study Program', ...cats, 'Total', 'Teaching+Structural', 'Total status', 'Fall status', 'Spring status', 'Summer status'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [head.map(esc).join(',')];
  for (const l of ls) {
    const y = await lecturerYear(l.id, ay);
    lines.push([l.name, l.nik, l.faculty_name, l.study_program, ...y.summary.byCategory.map((c) => c.total),
      y.summary.indicators.total.value, y.summary.indicators.teaching.value, y.summary.indicators.total.status,
      ...y.semesters.map((s) => s.status)].map(esc).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="EWMP_${ay}_summary.csv"`);
  res.send('﻿' + lines.join('\n'));
});

adminRouter.get('/audit', async (req, res) => {
  res.json(await q.all('SELECT a.*, u.name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT 200'));
});
