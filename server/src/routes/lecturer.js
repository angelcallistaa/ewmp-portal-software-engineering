import { Router } from 'express';
import { q, tx, getSettings, audit } from '../db.js';
import { requireRole } from '../auth.js';
import {
  INPUT_FIELDS, EDITABLE_STATUSES, computeFor, getOrCreateSubmission, submissionDetail,
  lecturerYear, setStatus, notifyRole, daysUntil,
} from '../services.js';
import { SEMESTERS, TEXT_LIMITS, validateInputs, validEvidenceUrl } from '../../../shared/engine.js';

export const lecturerRouter = Router();
lecturerRouter.use(requireRole('lecturer'));

const activeAY = async () => (await getSettings()).active_academic_year;

/** Validate & normalise the inputs of an activity (ranges live in shared/engine.js FIELD_LIMITS). */
function cleanInput(body) {
  const text = (v, max, label) => {
    if (v === null || v === undefined || String(v).trim() === '') return null;
    const s = String(v).trim();
    if (s.length > max) throw new Error(`${label} is too long (at most ${max} characters).`);
    return s;
  };
  const out = { category: String(body.category || ''), sub_category: String(body.sub_category || ''),
    description: text(body.description, TEXT_LIMITS.description, 'Description'),
    evidence_url: text(body.evidence_url, TEXT_LIMITS.evidence_url, 'Evidence link') };
  if (!out.category || !out.sub_category) throw new Error('Choose a category and an activity.');
  if (!validEvidenceUrl(out.evidence_url)) throw new Error('Evidence link must be a web address that starts with http:// or https://');
  const errors = validateInputs(body);
  const first = Object.values(errors)[0];
  if (first) throw new Error(first);
  for (const f of INPUT_FIELDS) {
    const v = body[f];
    out[f] = v === '' || v === null || v === undefined ? null : Number(v);
  }
  return out;
}

async function ownSubmission(req, res, id) {
  const s = await q.get('SELECT * FROM submissions WHERE id = ?', id);
  if (!s || s.lecturer_id !== req.user.id) { res.status(404).json({ error: 'Form not found.' }); return null; }
  return s;
}

lecturerRouter.get('/year', async (req, res) => {
  res.json(await lecturerYear(req.user.id, req.query.ay || await activeAY()));
});

lecturerRouter.get('/submission', async (req, res) => {
  const ay = req.query.ay || await activeAY();
  const semester = req.query.semester;
  if (!SEMESTERS.includes(semester)) return res.status(400).json({ error: 'Unknown semester.' });
  const s = await getOrCreateSubmission(req.user.id, ay, semester);
  res.json(await submissionDetail(s.id));
});

lecturerRouter.post('/preview', async (req, res) => {
  try {
    const input = cleanInput(req.body);
    res.json(await computeFor(input, req.body.semester));
  } catch (e) { res.status(400).json({ error: e.message }); }
});

const ACT_COLS = ['category', 'sub_category', 'description', 'evidence_url', ...INPUT_FIELDS,
  'rule_code', 'base', 'divisor', 'capacity_used', 'max_row', 'credit_raw', 'credit_final', 'required_input', 'check_msg', 'legacy_group'];

lecturerRouter.post('/submission/:id/activities', async (req, res) => {
  const s = await ownSubmission(req, res, Number(req.params.id)); if (!s) return;
  if (!EDITABLE_STATUSES.includes(s.status)) return res.status(409).json({ error: 'This form is under review and can’t be edited.' });
  try {
    const input = cleanInput(req.body);
    const c = await computeFor(input, s.semester);
    if (c.rule_code === 'NOT FOUND') return res.status(400).json({ error: 'That activity is not in the rules list.' });
    const row = { ...input, ...c };
    await q.run(`INSERT INTO activities (submission_id, ${ACT_COLS.join(',')}) VALUES (?, ${ACT_COLS.map(() => '?').join(',')})`, s.id, ...ACT_COLS.map((k) => row[k] ?? null));
    await q.run("UPDATE submissions SET updated_at = datetime('now') WHERE id = ?", s.id);
    res.status(201).json(await submissionDetail(s.id));
  } catch (e) { res.status(400).json({ error: e.message }); }
});

lecturerRouter.put('/activities/:id', async (req, res) => {
  const a = await q.get('SELECT * FROM activities WHERE id = ?', Number(req.params.id));
  if (!a) return res.status(404).json({ error: 'Activity not found.' });
  const s = await ownSubmission(req, res, a.submission_id); if (!s) return;
  if (!EDITABLE_STATUSES.includes(s.status)) return res.status(409).json({ error: 'This form is under review and can’t be edited.' });
  try {
    const input = cleanInput(req.body);
    const c = await computeFor(input, s.semester);
    const row = { ...input, ...c };
    await q.run(`UPDATE activities SET ${ACT_COLS.map((k) => `${k}=?`).join(',')}, review_flag = NULL, updated_at = datetime('now') WHERE id = ?`,
      ...ACT_COLS.map((k) => row[k] ?? null), a.id);
    res.json(await submissionDetail(s.id));
  } catch (e) { res.status(400).json({ error: e.message }); }
});

lecturerRouter.delete('/activities/:id', async (req, res) => {
  const a = await q.get('SELECT * FROM activities WHERE id = ?', Number(req.params.id));
  if (!a) return res.status(404).json({ error: 'Activity not found.' });
  const s = await ownSubmission(req, res, a.submission_id); if (!s) return;
  if (!EDITABLE_STATUSES.includes(s.status)) return res.status(409).json({ error: 'This form is under review and can’t be edited.' });
  await q.run('DELETE FROM activities WHERE id = ?', a.id);
  res.json(await submissionDetail(s.id));
});

lecturerRouter.post('/submission/:id/submit', async (req, res) => {
  const s = await ownSubmission(req, res, Number(req.params.id)); if (!s) return;
  if (!EDITABLE_STATUSES.includes(s.status)) return res.status(409).json({ error: 'This form has already been submitted.' });
  const d = await submissionDetail(s.id);
  if (d.activities.length === 0) return res.status(400).json({ error: 'Add at least one activity before submitting.' });
  if (d.needFix > 0) return res.status(400).json({ error: `${d.needFix} activit${d.needFix > 1 ? 'ies need' : 'y needs'} more information (see the Check column).` });
  const late = d.period && daysUntil(d.period.deadline) < 0;
  const note = String(req.body?.note || '').trim().slice(0, TEXT_LIMITS.comment) || null;
  await tx(async () => {
    await setStatus(s, 'submitted', req.user, [late ? 'Submitted after the deadline.' : null, note].filter(Boolean).join(' ') || null,
      { submitted_at: 'NOW', returned_by: null });
    await notifyRole('head', {
      type: 'review', title: `${req.user.name} submitted ${s.semester} ${s.academic_year}`,
      body: `${d.activities.length} activities · ${d.total} credits${late ? ' · late' : ''}`, link: `/review/${s.id}`,
    }, req.user.faculty_id);
  });
  await audit(req.user.id, 'submit', { submission: s.id });
  res.json(await submissionDetail(s.id));
});

/** Take a submitted form back to draft, as long as no reviewer has acted on it yet. */
lecturerRouter.post('/submission/:id/withdraw', async (req, res) => {
  const s = await ownSubmission(req, res, Number(req.params.id)); if (!s) return;
  if (s.status !== 'submitted') {
    return res.status(409).json({ error: EDITABLE_STATUSES.includes(s.status)
      ? 'This form has not been submitted, so there is nothing to withdraw.'
      : 'This form has already been approved. Ask the reviewer to return it if something needs to change.' });
  }
  await tx(async () => {
    await setStatus(s, 'draft', req.user, 'Withdrawn by the lecturer to make changes.', { submitted_at: null, returned_by: null });
    await notifyRole('head', {
      type: 'review', title: `${req.user.name} withdrew ${s.semester} ${s.academic_year}`,
      body: 'The form is back with the lecturer and will return to your queue when it is submitted again.', link: '/review',
    }, req.user.faculty_id);
  });
  await audit(req.user.id, 'withdraw', { submission: s.id });
  res.json(await submissionDetail(s.id));
});

lecturerRouter.get('/feedback', async (req, res) => {
  res.json(await q.all(`SELECT fb.*, u.name AS author_name, s.academic_year, s.semester FROM feedback fb
                  JOIN submissions s ON s.id = fb.submission_id JOIN users u ON u.id = fb.author_id
                  WHERE s.lecturer_id = ? ORDER BY fb.created_at DESC`, req.user.id));
});
