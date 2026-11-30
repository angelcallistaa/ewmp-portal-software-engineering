import { q, getSettings } from './db.js';
import { computeActivity, buildSummary, SEMESTERS, round } from '../../shared/engine.js';

export const INPUT_FIELDS = ['qty', 'course_sks', 'students', 'capacity', 'meetings_lecturer', 'meetings_all', 'progress_pct', 'role_pct'];
export const EDITABLE_STATUSES = ['draft', 'returned'];

export const STATUS_LABEL = {
  draft: 'Draft',
  submitted: 'Waiting for Head of Faculty',
  head_approved: 'Approved by Head · waiting for Admin',
  returned: 'Returned for revision',
  final_approved: 'Final approved',
};

export function categories() {
  return q.all('SELECT * FROM categories ORDER BY sort_order');
}
export function findRule(category, sub) {
  return q.get('SELECT * FROM rules WHERE category = ? AND sub_category = ? AND active = 1', category, sub) || null;
}

/** Compute the P..Y snapshot for an activity input. */
export function computeFor(input, semester) {
  const rule = findRule(input.category, input.sub_category);
  const cat = q.get('SELECT * FROM categories WHERE name = ?', input.category) || null;
  return computeActivity(input, rule, semester, cat, getSettings());
}

/** Re-run the engine for every editable (draft/returned) activity — used after admin changes points. */
export function recomputeEditable() {
  const rows = q.all(`SELECT a.*, s.semester FROM activities a JOIN submissions s ON s.id = a.submission_id
                      WHERE s.status IN ('draft','returned')`);
  const upd = 'UPDATE activities SET rule_code=?, base=?, divisor=?, capacity_used=?, max_row=?, credit_raw=?, credit_final=?, required_input=?, check_msg=?, legacy_group=? WHERE id=?';
  for (const r of rows) {
    const c = computeFor(r, r.semester);
    q.run(upd, c.rule_code, c.base, c.divisor, c.capacity_used, c.max_row, c.credit_raw, c.credit_final, c.required_input, c.check_msg, c.legacy_group, r.id);
  }
  return rows.length;
}

export function notify(userId, { type, title, body = '', link = '', dedupe = null }) {
  try {
    q.run('INSERT INTO notifications (user_id, type, title, body, link, dedupe_key) VALUES (?,?,?,?,?,?)', userId, type, title, body, link, dedupe);
    return true;
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return false; // already sent
    throw e;
  }
}
export function notifyRole(role, payload, facultyId = null) {
  const users = facultyId
    ? q.all('SELECT id FROM users WHERE role = ? AND faculty_id = ? AND active = 1', role, facultyId)
    : q.all('SELECT id FROM users WHERE role = ? AND active = 1', role);
  users.forEach((u) => notify(u.id, payload));
}

export function getOrCreateSubmission(lecturerId, ay, semester) {
  let s = q.get('SELECT * FROM submissions WHERE lecturer_id=? AND academic_year=? AND semester=?', lecturerId, ay, semester);
  if (!s) {
    q.run('INSERT INTO submissions (lecturer_id, academic_year, semester) VALUES (?,?,?)', lecturerId, ay, semester);
    s = q.get('SELECT * FROM submissions WHERE lecturer_id=? AND academic_year=? AND semester=?', lecturerId, ay, semester);
  }
  return s;
}

export function history(submissionId) {
  return q.all(`SELECT h.*, u.name AS actor_name, u.role AS actor_role FROM status_history h
                LEFT JOIN users u ON u.id = h.actor_id WHERE submission_id = ? ORDER BY h.id`, submissionId);
}

export function setStatus(sub, to, actor, comment = null, extra = {}) {
  const sets = ['status = ?', "updated_at = datetime('now')"];
  const vals = [to];
  for (const [k, v] of Object.entries(extra)) {
    sets.push(`${k} = ${v === 'NOW' ? "datetime('now')" : '?'}`);
    if (v !== 'NOW') vals.push(v);
  }
  q.run(`UPDATE submissions SET ${sets.join(', ')} WHERE id = ?`, ...vals, sub.id);
  q.run('INSERT INTO status_history (submission_id, from_status, to_status, actor_id, comment) VALUES (?,?,?,?,?)', sub.id, sub.status, to, actor?.id ?? null, comment);
}

/** Activities + per-semester totals for a submission. */
export function submissionDetail(id) {
  const s = q.get(`SELECT s.*, u.name AS lecturer_name, u.nik, u.study_program, u.position_title, u.faculty_id,
                     u.supervisor_name, f.name AS faculty_name,
                     hr.name AS head_reviewer_name, ar.name AS admin_reviewer_name
                   FROM submissions s JOIN users u ON u.id = s.lecturer_id
                   LEFT JOIN faculties f ON f.id = u.faculty_id
                   LEFT JOIN users hr ON hr.id = s.head_reviewer_id
                   LEFT JOIN users ar ON ar.id = s.admin_reviewer_id
                   WHERE s.id = ?`, id);
  if (!s) return null;
  const activities = q.all('SELECT * FROM activities WHERE submission_id = ? ORDER BY id', id);
  const period = q.get('SELECT * FROM periods WHERE academic_year=? AND semester=?', s.academic_year, s.semester);
  const fb = q.all(`SELECT fb.*, u.name AS author_name FROM feedback fb JOIN users u ON u.id = fb.author_id WHERE submission_id = ? ORDER BY fb.id`, id);
  const total = round(activities.reduce((t, a) => t + Number(a.credit_final || 0), 0));
  const needFix = activities.filter((a) => String(a.check_msg).startsWith('CEK:')).length;
  return { ...s, status_label: STATUS_LABEL[s.status], period, activities, total, needFix, history: history(id), feedback: fb };
}

/**
 * Yearly progress for a lecturer: Excel Summary + credits split by workflow stage.
 */
export function lecturerYear(lecturerId, ay) {
  const subs = q.all('SELECT * FROM submissions WHERE lecturer_id=? AND academic_year=?', lecturerId, ay);
  const rows = q.all(`SELECT a.*, s.semester, s.status FROM activities a JOIN submissions s ON s.id = a.submission_id
                      WHERE s.lecturer_id = ? AND s.academic_year = ?`, lecturerId, ay);
  const settings = getSettings();
  const summary = buildSummary(rows, categories(), settings);
  const byStage = { final_approved: 0, head_approved: 0, submitted: 0, draft: 0 };
  for (const r of rows) {
    const k = r.status === 'returned' ? 'draft' : r.status;
    byStage[k] = round(byStage[k] + Number(r.credit_final || 0));
  }
  const semesters = SEMESTERS.map((sem) => {
    const s = subs.find((x) => x.semester === sem);
    const period = q.get('SELECT * FROM periods WHERE academic_year=? AND semester=?', ay, sem);
    const credits = round(rows.filter((r) => r.semester === sem).reduce((t, r) => t + Number(r.credit_final || 0), 0));
    return {
      semester: sem,
      submission_id: s?.id ?? null,
      status: s?.status ?? 'not_started',
      returned_by: s?.returned_by ?? null,
      submitted_at: s?.submitted_at ?? null,
      head_reviewed_at: s?.head_reviewed_at ?? null,
      admin_reviewed_at: s?.admin_reviewed_at ?? null,
      credits,
      activity_count: rows.filter((r) => r.semester === sem).length,
      period,
    };
  });
  return { academic_year: ay, settings, summary, byStage, semesters };
}

export function daysUntil(dateStr, now = new Date()) {
  const d = new Date(dateStr + 'T23:59:59');
  return Math.ceil((d - now) / 86400000);
}
