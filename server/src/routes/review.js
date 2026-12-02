import { Router } from 'express';
import { q, tx, getSettings, audit } from '../db.js';
import { requireRole } from '../auth.js';
import { submissionDetail, setStatus, notify, notifyRole, lecturerYear, STATUS_LABEL } from '../services.js';
import { SEMESTERS, TEXT_LIMITS } from '../../../shared/engine.js';

/** Trimmed comment; throws when it is longer than allowed. */
function cleanText(v, max, label) {
  const s = String(v ?? '').trim();
  if (s.length > max) throw new Error(`${label} is too long (at most ${max} characters).`);
  return s;
}

export const reviewRouter = Router();
reviewRouter.use(requireRole('head', 'admin'));

/** Head of Faculty only sees lecturers in their own faculty. Admin sees everyone. */
function inScope(user, lecturer) {
  return user.role === 'admin' || (lecturer && lecturer.faculty_id === user.faculty_id);
}
async function loadSub(req, res) {
  const d = await submissionDetail(Number(req.params.id));
  if (!d || !inScope(req.user, d)) { res.status(404).json({ error: 'Form not found.' }); return null; }
  return d;
}

reviewRouter.get('/queue', async (req, res) => {
  const status = req.user.role === 'head' ? 'submitted' : 'head_approved';
  const scope = req.user.role === 'head' ? 'AND u.faculty_id = ?' : '';
  const args = req.user.role === 'head' ? [status, req.user.faculty_id] : [status];
  const rows = await q.all(`SELECT s.id, s.academic_year, s.semester, s.status, s.submitted_at, s.head_reviewed_at,
        u.name AS lecturer_name, u.study_program, f.name AS faculty_name, p.deadline,
        (SELECT COUNT(*) FROM activities a WHERE a.submission_id = s.id) AS activity_count,
        (SELECT ROUND(COALESCE(SUM(credit_final),0)::numeric, 2) FROM activities a WHERE a.submission_id = s.id) AS total
      FROM submissions s JOIN users u ON u.id = s.lecturer_id
      LEFT JOIN faculties f ON f.id = u.faculty_id
      LEFT JOIN periods p ON p.academic_year = s.academic_year AND p.semester = s.semester
      WHERE s.status = ? ${scope} ORDER BY s.submitted_at`, ...args);
  res.json(rows);
});

/** Final-approved forms where this reviewer has not left feedback yet. */
reviewRouter.get('/feedback-due', async (req, res) => {
  const scope = req.user.role === 'head' ? 'AND u.faculty_id = ?' : '';
  const args = req.user.role === 'head' ? [req.user.id, req.user.faculty_id] : [req.user.id];
  res.json(await q.all(`SELECT s.id, s.academic_year, s.semester, s.admin_reviewed_at, u.name AS lecturer_name, u.study_program,
        (SELECT ROUND(COALESCE(SUM(credit_final),0)::numeric, 2) FROM activities a WHERE a.submission_id = s.id) AS total
      FROM submissions s JOIN users u ON u.id = s.lecturer_id
      WHERE s.status = 'final_approved' AND NOT EXISTS (SELECT 1 FROM feedback fb WHERE fb.submission_id = s.id AND fb.author_id = ?) ${scope}
      ORDER BY s.admin_reviewed_at DESC LIMIT 50`, ...args));
});

/** All lecturers in scope with yearly progress — the monitoring table. */
reviewRouter.get('/lecturers', async (req, res) => {
  const ay = req.query.ay || (await getSettings()).active_academic_year;
  const lecturers = req.user.role === 'head'
    ? await q.all("SELECT u.*, f.name AS faculty_name FROM users u LEFT JOIN faculties f ON f.id=u.faculty_id WHERE role='lecturer' AND u.active=1 AND faculty_id=? ORDER BY name", req.user.faculty_id)
    : await q.all("SELECT u.*, f.name AS faculty_name FROM users u LEFT JOIN faculties f ON f.id=u.faculty_id WHERE role='lecturer' AND u.active=1 ORDER BY f.name, u.name");
  res.json(await Promise.all(lecturers.map(async (l) => {
    const y = await lecturerYear(l.id, ay);
    return {
      id: l.id, name: l.name, nik: l.nik, study_program: l.study_program, faculty_name: l.faculty_name,
      total: y.summary.indicators.total, teaching: y.summary.indicators.teaching, byStage: y.byStage,
      semesters: y.semesters.map((s) => ({ semester: s.semester, status: s.status, credits: s.credits, submission_id: s.submission_id })),
    };
  })));
});

reviewRouter.get('/lecturers/:id/year', async (req, res) => {
  const l = await q.get("SELECT * FROM users WHERE id = ? AND role='lecturer'", Number(req.params.id));
  if (!inScope(req.user, l)) return res.status(404).json({ error: 'Lecturer not found.' });
  const ay = req.query.ay || (await getSettings()).active_academic_year;
  res.json({ lecturer: { id: l.id, name: l.name, nik: l.nik, study_program: l.study_program, position_title: l.position_title }, ...(await lecturerYear(l.id, ay)) });
});

reviewRouter.get('/submissions/:id', async (req, res) => {
  const d = await loadSub(req, res); if (!d) return;
  res.json(d);
});

/** Reviewer can flag individual activities with a note (shown to the lecturer when returned). */
reviewRouter.put('/activities/:id/flag', async (req, res) => {
  const a = await q.get('SELECT * FROM activities WHERE id = ?', Number(req.params.id));
  if (!a) return res.status(404).json({ error: 'Activity not found.' });
  req.params.id = a.submission_id;
  const d = await loadSub(req, res); if (!d) return;
  const expected = req.user.role === 'head' ? 'submitted' : 'head_approved';
  if (d.status !== expected) return res.status(409).json({ error: 'You can only flag activities while the form is waiting for you.' });
  const flag = req.body?.flagged ? 'flagged' : null;
  await q.run('UPDATE activities SET review_flag = ?, review_note = ? WHERE id = ?', flag, flag ? String(req.body.note || '').trim().slice(0, 500) : null, a.id);
  res.json(await submissionDetail(d.id));
});

reviewRouter.post('/submissions/:id/approve', async (req, res) => {
  const d = await loadSub(req, res); if (!d) return;
  let comment;
  try { comment = cleanText(req.body?.comment, TEXT_LIMITS.comment, 'Comment') || null; } catch (e) { return res.status(400).json({ error: e.message }); }
  if (req.user.role === 'head') {
    if (d.status !== 'submitted') return res.status(409).json({ error: `This form is "${STATUS_LABEL[d.status]}", not waiting for the Head of Faculty.` });
    if (d.activities.some((a) => a.review_flag)) return res.status(400).json({ error: 'Clear the flagged activities or return the form for revision.' });
    await tx(async () => {
      await setStatus(d, 'head_approved', req.user, comment, { head_reviewer_id: req.user.id, head_reviewed_at: 'NOW', head_comment: comment });
      await notify(d.lecturer_id, { type: 'status', title: `${d.semester} ${d.academic_year} approved by Head of Faculty`, body: comment || 'Now waiting for final approval from the Admin.', link: `/my-ewmp?semester=${d.semester}` });
      await notifyRole('admin', { type: 'review', title: `${d.lecturer_name} · ${d.semester} ${d.academic_year} ready for final approval`, body: `Approved by ${req.user.name}`, link: `/review/${d.id}` });
    });
  } else {
    if (d.status !== 'head_approved') return res.status(409).json({ error: 'Final approval is only possible after the Head of Faculty approves.' });
    if (d.activities.some((a) => a.review_flag)) return res.status(400).json({ error: 'Clear the flagged activities or return the form for revision.' });
    await tx(async () => {
      await setStatus(d, 'final_approved', req.user, comment, { admin_reviewer_id: req.user.id, admin_reviewed_at: 'NOW', admin_comment: comment });
      await notify(d.lecturer_id, { type: 'status', title: `${d.semester} ${d.academic_year} EWMP final approved`, body: `${d.total} credits are now locked in.${comment ? ' ' + comment : ''}`, link: `/my-ewmp?semester=${d.semester}` });
      await notifyRole('head', { type: 'status', title: `${d.lecturer_name} · ${d.semester} final approved`, body: 'You can now leave feedback for the next semester.', link: `/review/${d.id}` }, d.faculty_id);
    });
  }
  await audit(req.user.id, 'approve', { submission: d.id, role: req.user.role });
  res.json(await submissionDetail(d.id));
});

reviewRouter.post('/submissions/:id/return', async (req, res) => {
  const d = await loadSub(req, res); if (!d) return;
  let comment;
  try { comment = cleanText(req.body?.comment, TEXT_LIMITS.comment, 'Comment'); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!comment) return res.status(400).json({ error: 'Tell the lecturer what to fix before returning the form.' });
  // A Head can also take back their own approval while the form is still waiting for the Admin.
  const allowed = req.user.role === 'head' ? ['submitted', 'head_approved'] : ['head_approved'];
  if (!allowed.includes(d.status)) {
    return res.status(409).json({ error: d.status === 'final_approved'
      ? 'This form is final approved. Only the Admin can reopen it.'
      : 'This form is not waiting for your review.' });
  }
  const extra = req.user.role === 'head'
    ? { returned_by: 'head', head_reviewer_id: req.user.id, head_reviewed_at: 'NOW', head_comment: comment }
    : { returned_by: 'admin', admin_reviewer_id: req.user.id, admin_reviewed_at: 'NOW', admin_comment: comment };
  await tx(async () => {
    await setStatus(d, 'returned', req.user, comment, extra);
    await notify(d.lecturer_id, { type: 'status', title: `${d.semester} ${d.academic_year} returned for revision`, body: comment, link: `/my-ewmp?semester=${d.semester}` });
  });
  await audit(req.user.id, 'return', { submission: d.id, role: req.user.role, from: d.status });
  res.json(await submissionDetail(d.id));
});

/**
 * Reopen a final approved form (Admin only), for when a mistake is found after approval.
 * The form goes back to the lecturer as "returned" and must pass both approvals again.
 */
reviewRouter.post('/submissions/:id/reopen', requireRole('admin'), async (req, res) => {
  const d = await loadSub(req, res); if (!d) return;
  let comment;
  try { comment = cleanText(req.body?.comment, TEXT_LIMITS.comment, 'Reason'); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!comment) return res.status(400).json({ error: 'Give the reason for reopening, so the lecturer knows what to fix.' });
  if (d.status !== 'final_approved') return res.status(409).json({ error: 'Only a final approved form can be reopened.' });
  await tx(async () => {
    await setStatus(d, 'returned', req.user, `Reopened after final approval: ${comment}`,
      { returned_by: 'admin', admin_reviewer_id: req.user.id, admin_reviewed_at: 'NOW', admin_comment: comment });
    await notify(d.lecturer_id, { type: 'status', title: `${d.semester} ${d.academic_year} reopened by the Admin`, body: `${comment} Its credits no longer count as final until it is approved again.`, link: `/my-ewmp?semester=${d.semester}` });
    await notifyRole('head', { type: 'status', title: `${d.lecturer_name} · ${d.semester} reopened by the Admin`, body: 'It will return to your queue when the lecturer submits it again.', link: `/review/${d.id}` }, d.faculty_id);
  });
  await audit(req.user.id, 'reopen', { submission: d.id });
  res.json(await submissionDetail(d.id));
});

/** Feedback for the next semester — only once the form is final approved. */
reviewRouter.put('/submissions/:id/feedback', async (req, res) => {
  const d = await loadSub(req, res); if (!d) return;
  if (d.status !== 'final_approved') return res.status(409).json({ error: 'Feedback opens after the form is final approved.' });
  const b = req.body || {};
  let strengths, improvements;
  try {
    strengths = cleanText(b.strengths, TEXT_LIMITS.feedback, 'What went well');
    improvements = cleanText(b.improvements, TEXT_LIMITS.feedback, 'What to focus on next');
  } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!strengths && !improvements) return res.status(400).json({ error: 'Write at least one of: what went well, what to improve.' });
  const for_period = String(b.for_period ?? '').trim();
  const m = /^(\w+) AY(\d{2})(\d{2})$/.exec(for_period);
  if (!for_period) return res.status(400).json({ error: 'Choose the semester and academic year this feedback is for.' });
  if (!m || !SEMESTERS.includes(m[1]) || Number(m[3]) !== (Number(m[2]) + 1) % 100)
    return res.status(400).json({ error: 'The period must be a semester and an academic year, for example "Spring AY2627".' });
  const focus_category = String(b.focus_category ?? '').trim() || null;
  if (focus_category && !await q.get('SELECT 1 FROM categories WHERE name = ?', focus_category)) return res.status(400).json({ error: 'Pick a priority area from the list.' });
  let t = null;
  if (b.target_credits !== '' && b.target_credits !== null && b.target_credits !== undefined) {
    t = Number(b.target_credits);
    const max = Number((await getSettings()).annual_max) || 36;
    if (!Number.isFinite(t) || t < 0) return res.status(400).json({ error: 'Target credits must be a number of 0 or more.' });
    if (t > max) return res.status(400).json({ error: `Target credits cannot be more than the yearly maximum of ${max}.` });
  }
  await q.run(`INSERT INTO feedback (submission_id, author_id, author_role, strengths, improvements, focus_category, target_credits, for_period)
         VALUES (?,?,?,?,?,?,?,?)
         ON CONFLICT(submission_id, author_id) DO UPDATE SET strengths=excluded.strengths, improvements=excluded.improvements,
           focus_category=excluded.focus_category, target_credits=excluded.target_credits, for_period=excluded.for_period, created_at=datetime('now')`,
    d.id, req.user.id, req.user.role, strengths || null, improvements || null, focus_category, t, for_period);
  await notify(d.lecturer_id, { type: 'feedback', title: `New feedback from ${req.user.name}`, body: `For ${for_period}`, link: '/feedback', dedupe: `fb:${d.id}:${req.user.id}:${Date.now()}` });
  res.json(await submissionDetail(d.id));
});
