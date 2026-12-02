/**
 * API tests: security, input limits and the full approval workflow.
 * Starts the real server on a throwaway database (your real data is never touched).
 * Run with: npm test
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ewmp-test-'));
const PORT = 4100 + Math.floor(Math.random() * 800);
const B = `http://127.0.0.1:${PORT}/api`;
let server;
const T = {}; // tokens
let meta, lecturerEmail, courseRule, fixedRule;
const PW = 'ewmp1234';

async function call(method, url, token, body) {
  const r = await fetch(B + url, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let j = null;
  try { j = await r.json(); } catch { /* no body */ }
  return { s: r.status, j };
}
const login = (email, password = PW) => call('POST', '/auth/login', null, { email, password });

before(async () => {
  server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/src/index.js'], {
    cwd: root, env: { ...process.env, DATABASE_URL: '', POSTGRES_URL: '', EWMP_DB: path.join(tmp, 'test.db'), PORT: String(PORT), JWT_SECRET: 'test-secret' }, stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${B}/health`)).ok) break; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  T.admin = (await login('admin@ewmp.test')).j.token;
  T.head = (await login('head.fet@ewmp.test')).j.token;
  T.otherHead = (await login('head.fob@ewmp.test')).j.token;
  meta = (await call('GET', '/meta', T.admin)).j;

  // a brand new lecturer in the Head's faculty, so every test starts from an empty form
  const headUser = (await call('GET', '/auth/me', T.head)).j.user;
  const program = meta.study_programs.find((p) => p.faculty_id === headUser.faculty_id);
  lecturerEmail = `test.${Date.now()}@ewmp.test`;
  const made = await call('POST', '/admin/users', T.admin, { role: 'lecturer', name: 'Test Lecturer', email: lecturerEmail, password: PW, study_program: program.name });
  assert.equal(made.s, 201);
  T.lect = (await login(lecturerEmail)).j.token;
  T.otherLect = (await login('andi@ewmp.test')).j.token;
  courseRule = meta.rules.find((r) => r.rule_code === 'COURSE');
  fixedRule = meta.rules.find((r) => r.rule_code === 'FIXED' && /qty/i.test(r.required_input || ''));
});
after(() => { server?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

const course = (extra = {}) => ({ category: courseRule.category, sub_category: courseRule.sub_category, description: 'Test course', course_sks: 3, students: 20, meetings_lecturer: 14, meetings_all: 14, ...extra });
async function freshForm(semester) {
  const r = await call('GET', `/lecturer/submission?semester=${semester}`, T.lect);
  assert.equal(r.s, 200);
  return r.j;
}
async function submittedForm(semester) {
  const f = await freshForm(semester);
  assert.equal((await call('POST', `/lecturer/submission/${f.id}/activities`, T.lect, course())).s, 201);
  const s = await call('POST', `/lecturer/submission/${f.id}/submit`, T.lect, {});
  assert.equal(s.j.status, 'submitted');
  return s.j;
}

/* ------------------------------------------------------------------ security */
test('login and access control', async () => {
  const ok = await login(lecturerEmail);
  assert.equal(ok.s, 200);
  assert.ok(!('password_hash' in ok.j.user), 'password hash must never be sent');
  assert.equal((await login(lecturerEmail, 'wrong')).s, 401);
  assert.equal((await login("' OR 1=1 --", 'x')).s, 401);
  assert.equal((await call('GET', '/meta')).s, 401);
  assert.equal((await call('GET', '/meta', 'abc.def.ghi')).s, 401);
  assert.equal((await call('GET', '/admin/users', T.lect)).s, 403);
  assert.equal((await call('GET', '/review/queue', T.lect)).s, 403);
  assert.equal((await call('GET', '/admin/users', T.head)).s, 403);
});

/* ------------------------------------------------------------------ bug: numbers */
test('activity numbers: negative, huge and nonsense values are rejected', async () => {
  const bad = [
    { course_sks: -1 }, { students: -5 }, { course_sks: 999 }, { students: 1e9 }, { students: 1e308 },
    { students: 20.5 }, { capacity: 0 }, { capacity: 1e6 }, { meetings_all: 500 }, { meetings_lecturer: 20, meetings_all: 14 },
    { course_sks: 'abc' }, { students: 'Infinity' },
  ];
  for (const b of bad) {
    const r = await call('POST', '/lecturer/preview', T.lect, { ...course(b), semester: 'Fall' });
    assert.equal(r.s, 400, `preview should reject ${JSON.stringify(b)}`);
  }
  const f = await freshForm('Summer');
  for (const b of bad) {
    const r = await call('POST', `/lecturer/submission/${f.id}/activities`, T.lect, course(b));
    assert.equal(r.s, 400, `save should reject ${JSON.stringify(b)}`);
  }
  const fx = { category: fixedRule.category, sub_category: fixedRule.sub_category };
  for (const b of [{ qty: -1 }, { qty: 100000 }, { progress_pct: 2 }, { progress_pct: -0.5 }, { role_pct: 0.5 }]) {
    assert.equal((await call('POST', '/lecturer/preview', T.lect, { ...fx, ...b, semester: 'Fall' })).s, 400, JSON.stringify(b));
  }
  // sensible values still work
  const good = await call('POST', '/lecturer/preview', T.lect, { ...course({ students: 40, capacity: 30 }), semester: 'Fall' });
  assert.equal(good.s, 200);
  assert.ok(good.j.credit_final > 0);
  assert.equal((await freshForm('Summer')).activities.length, 0, 'nothing invalid was saved');
});

test('activity text: unknown activity and unsafe evidence links are rejected', async () => {
  const f = await freshForm('Summer');
  assert.equal((await call('POST', `/lecturer/submission/${f.id}/activities`, T.lect, { category: 'X', sub_category: 'Y' })).s, 400);
  assert.equal((await call('POST', `/lecturer/submission/${f.id}/activities`, T.lect, course({ evidence_url: 'javascript:alert(1)' }))).s, 400);
  const ok = await call('POST', `/lecturer/submission/${f.id}/activities`, T.lect, course({ evidence_url: 'https://drive.google.com/file/abc' }));
  assert.equal(ok.s, 201);
  await call('DELETE', `/lecturer/activities/${ok.j.activities[0].id}`, T.lect);
});

test('admin numbers: rule values, category caps and targets have limits', async () => {
  const rule = meta.rules[0];
  for (const b of [{ base_credit: -1 }, { base_credit: 1e9 }, { divisor: 1e9 }, { default_capacity: -3 }, { max_credit_row: 1e7 }]) {
    assert.equal((await call('PUT', `/admin/rules/${rule.id}`, T.admin, b)).s, 400, JSON.stringify(b));
  }
  const cat = meta.categories[0];
  for (const v of [-1, 1e6, 'abc']) assert.equal((await call('PUT', `/admin/categories/${cat.name}`, T.admin, { max_per_semester: v })).s, 400, String(v));
  for (const b of [{ annual_max: 99999 }, { annual_min: -1 }, { annual_min: 50, annual_max: 40 }, { teaching_min: 1e6 }, { remedial_min_students: 1e6 },
    { reminder_days: '7,3,9999' }, { reminder_days: 'soon' }, { active_academic_year: 'AY2699' }]) {
    assert.equal((await call('PUT', '/admin/settings', T.admin, b)).s, 400, JSON.stringify(b));
  }
  const after = (await call('GET', '/meta', T.admin)).j;
  assert.deepEqual(after.settings, meta.settings, 'settings unchanged by rejected saves');
  assert.equal((await call('PUT', '/admin/settings', T.admin, { annual_min: meta.settings.annual_min })).s, 200);
});

/* ------------------------------------------------------------------ bug: edit after submitting */
test('lecturer can withdraw a submitted form to edit it, until a reviewer has acted', async () => {
  const s = await submittedForm('Fall');
  assert.equal((await call('POST', `/lecturer/submission/${s.id}/activities`, T.lect, course())).s, 409, 'locked while submitted');
  assert.equal((await call('POST', `/lecturer/submission/${s.id}/withdraw`, T.otherLect, {})).s, 404, 'only the owner can withdraw');
  const w = await call('POST', `/lecturer/submission/${s.id}/withdraw`, T.lect, {});
  assert.equal(w.s, 200);
  assert.equal(w.j.status, 'draft');
  assert.ok(w.j.history.some((h) => h.from_status === 'submitted' && h.to_status === 'draft'), 'withdrawal is in the history');
  assert.ok(!(await call('GET', '/review/queue', T.head)).j.some((x) => x.id === s.id), 'gone from the review queue');
  assert.equal((await call('POST', `/lecturer/submission/${s.id}/activities`, T.lect, course({ description: 'Second course' }))).s, 201, 'editable again');
  assert.equal((await call('POST', `/lecturer/submission/${s.id}/withdraw`, T.lect, {})).s, 409, 'a draft cannot be withdrawn');

  // resubmit, Head approves: now it is too late to withdraw
  assert.equal((await call('POST', `/lecturer/submission/${s.id}/submit`, T.lect, {})).j.status, 'submitted');
  assert.equal((await call('POST', `/review/submissions/${s.id}/approve`, T.head, {})).j.status, 'head_approved');
  assert.equal((await call('POST', `/lecturer/submission/${s.id}/withdraw`, T.lect, {})).s, 409);
});

/* ------------------------------------------------------------------ workflow + bug: return after approval */
test('full workflow, and a form can still be returned after approval', async () => {
  const sub = (await freshForm('Fall'));
  const id = sub.id;
  assert.equal(sub.status, 'head_approved');

  // Head changed their mind before the Admin acted
  assert.equal((await call('POST', `/review/submissions/${id}/return`, T.otherHead, { comment: 'x' })).s, 404, 'other faculty cannot touch it');
  assert.equal((await call('POST', `/review/submissions/${id}/return`, T.head, {})).s, 400, 'comment required');
  const back = await call('POST', `/review/submissions/${id}/return`, T.head, { comment: 'Please add the second class.' });
  assert.equal(back.s, 200);
  assert.equal(back.j.status, 'returned');
  assert.equal(back.j.returned_by, 'head');

  assert.equal((await call('POST', `/lecturer/submission/${id}/submit`, T.lect, {})).j.status, 'submitted');
  assert.equal((await call('POST', `/review/submissions/${id}/approve`, T.admin, {})).s, 409, 'Admin cannot skip the Head');
  assert.equal((await call('POST', `/review/submissions/${id}/approve`, T.head, { comment: 'ok' })).j.status, 'head_approved');
  assert.equal((await call('POST', `/review/submissions/${id}/approve`, T.head, {})).s, 409, 'no double approval');
  assert.equal((await call('PUT', `/review/submissions/${id}/feedback`, T.head, { strengths: 'x', for_period: 'Spring AY2627' })).s, 409, 'feedback only after final approval');
  const fin = await call('POST', `/review/submissions/${id}/approve`, T.admin, { comment: 'final' });
  assert.equal(fin.j.status, 'final_approved');

  // the reported bug: credits turn out to be incomplete after final approval
  assert.equal((await call('POST', `/review/submissions/${id}/reopen`, T.head, { comment: 'x' })).s, 403, 'only the Admin can reopen');
  assert.equal((await call('POST', `/review/submissions/${id}/reopen`, T.lect, { comment: 'x' })).s, 403);
  assert.equal((await call('POST', `/review/submissions/${id}/reopen`, T.admin, {})).s, 400, 'reason required');
  const re = await call('POST', `/review/submissions/${id}/reopen`, T.admin, { comment: 'Credits are incomplete: the research activity is missing.' });
  assert.equal(re.s, 200);
  assert.equal(re.j.status, 'returned');
  assert.equal(re.j.returned_by, 'admin');
  assert.ok(re.j.history.some((h) => h.from_status === 'final_approved' && h.to_status === 'returned'), 'reopening is in the history');
  assert.equal((await call('POST', `/review/submissions/${id}/reopen`, T.admin, { comment: 'again' })).s, 409, 'only final approved forms can be reopened');
  const notes = (await call('GET', '/notifications', T.lect)).j;
  assert.ok(notes.items.some((n) => /reopened/i.test(n.title)), 'lecturer is told');

  // lecturer fixes it and the form goes through approval again
  const add = await call('POST', `/lecturer/submission/${id}/activities`, T.lect, { category: fixedRule.category, sub_category: fixedRule.sub_category, qty: 1 });
  assert.equal(add.s, 201);
  assert.equal((await call('POST', `/lecturer/submission/${id}/submit`, T.lect, {})).j.status, 'submitted');
  assert.equal((await call('POST', `/review/submissions/${id}/approve`, T.head, {})).j.status, 'head_approved');
  const fin2 = await call('POST', `/review/submissions/${id}/approve`, T.admin, {});
  assert.equal(fin2.j.status, 'final_approved');
  assert.equal(fin2.j.activities.length, add.j.activities.length);
  for (const st of ['submitted', 'head_approved', 'final_approved']) assert.ok(fin2.j.history.some((h) => h.to_status === st));
});

/* ------------------------------------------------------------------ bug: feedback */
test('feedback needs a period and sensible values', async () => {
  const id = (await freshForm('Fall')).id;
  const base = { strengths: 'Good teaching load.', improvements: '', focus_category: '', target_credits: '', for_period: 'Spring AY2627' };
  for (const b of [{ for_period: '' }, { for_period: '   ' }, { for_period: 'next year' }, { for_period: 'Winter AY2627' }, { for_period: undefined },
    { target_credits: -5 }, { target_credits: 1e6 }, { target_credits: 'lots' }, { focus_category: 'Nope' }, { strengths: '', improvements: '  ' }]) {
    const r = await call('PUT', `/review/submissions/${id}/feedback`, T.head, { ...base, ...b });
    assert.equal(r.s, 400, `feedback should reject ${JSON.stringify(b)}`);
  }
  const ok = await call('PUT', `/review/submissions/${id}/feedback`, T.head, { ...base, target_credits: 12, focus_category: meta.categories[0].name });
  assert.equal(ok.s, 200);
  assert.equal(ok.j.feedback.length, 1);
  assert.equal(ok.j.feedback[0].for_period, 'Spring AY2627');
});

/* ------------------------------------------------------------------ passwords */
test('changing a password is validated and takes effect', async () => {
  const p = (b) => call('PUT', '/auth/me/password', T.lect, b);
  assert.equal((await p({ current: 'wrong', next: 'newpassword1' })).s, 400);
  assert.equal((await p({ current: PW, next: 'short' })).s, 400);
  assert.equal((await p({ current: PW, next: PW })).s, 400, 'new password must be different');
  assert.equal((await p({ current: PW, next: 'x'.repeat(200) })).s, 400, 'too long');
  assert.equal((await p({ current: PW, next: 'newpassword1' })).s, 200);
  assert.equal((await login(lecturerEmail, PW)).s, 401);
  assert.equal((await login(lecturerEmail, 'newpassword1')).s, 200);
  assert.equal((await call('POST', '/admin/users', T.admin, { role: 'admin', name: 'A', email: `a.${Date.now()}@ewmp.test`, password: 'x'.repeat(200) })).s, 400);
});

/* ------------------------------------------------------------------ data protection */
test('forms are private to their owner and faculty', async () => {
  const id = (await freshForm('Fall')).id;
  assert.equal((await call('POST', `/lecturer/submission/${id}/activities`, T.otherLect, course())).s, 404);
  assert.equal((await call('GET', `/review/submissions/${id}`, T.otherHead)).s, 404);
  assert.equal((await call('GET', `/review/submissions/${id}`, T.head)).s, 200);
});

/* ------------------------------------------------------------------ reviewer overviews */
test("a lecturer's yearly overview loads for their Head and the Admin", async () => {
  const me = (await call('GET', '/auth/me', T.lect)).j.user;
  for (const token of [T.head, T.admin]) {
    const r = await call('GET', `/review/lecturers/${me.id}/year`, token);
    assert.equal(r.s, 200);
    assert.equal(r.j.lecturer.name, 'Test Lecturer');
    assert.equal(r.j.semesters?.length, 3, 'the year data comes with the lecturer');
    assert.ok(r.j.summary?.indicators, 'the summary comes with the lecturer');
    const list = (await call('GET', '/review/lecturers', token)).j;
    assert.equal(list.find((l) => l.id === me.id)?.semesters?.length, 3, 'the monitoring table lists the lecturer');
  }
  assert.equal((await call('GET', `/review/lecturers/${me.id}/year`, T.otherHead)).s, 404, 'other faculty cannot see it');
});
