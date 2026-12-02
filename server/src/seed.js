/**
 * Seeds the database with the master data from the Excel workbook
 * (Master_Category, Master_Rules, Ref_Lists) and a set of demo accounts
 * whose forms sit at every stage of the approval flow.
 *
 *   npm run seed   -> wipes the database and re-seeds it (handy before a presentation)
 */
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { q, tx, SCHEMA, TABLES, getSettings, closeDb } from './db.js';
import { computeActivity } from '../../shared/engine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const master = JSON.parse(fs.readFileSync(path.join(__dirname, 'master-data.json'), 'utf8'));

export const DEMO_PASSWORD = 'ewmp1234';

const CATEGORY_LABELS = {
  Teaching: 'Teaching', Research: 'Research', Community_Service: 'Community Service',
  Professional_Development: 'Professional Development', Structural_Position: 'Structural Position',
  Supporting_Activity: 'Supporting Activity', Committee_Assessor: 'Committee & Assessor',
};
const FACULTIES = {
  'Faculty of Engineering & Technology': ['Computer Science', 'Industrial Engineering', 'Information System', 'Mechanical Engineering'],
  'Faculty of Business': ['Accounting', 'Management'],
  'Faculty of Education': ['English Language Education', 'Mathematics Education', 'General Education'],
  'Faculty of Arts & Social Sciences': ['Psychology', 'Visual Communication Design'],
};

const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (n, base = new Date()) => { const d = new Date(base); d.setDate(d.getDate() + n); return d; };
const ts = (n) => addDays(n).toISOString().replace('T', ' ').slice(0, 19);

async function wipe() {
  await q.exec(`DROP TABLE IF EXISTS ${TABLES.join(', ')} CASCADE`);
  await q.exec(SCHEMA);
}

async function seed() {
  await tx(async () => {
    // ---- Master data from the workbook ----
    for (const [i, c] of master.categories.entries())
      await q.run('INSERT INTO categories (name, label, max_per_semester, legacy_group, sort_order) VALUES (?,?,?,?,?)',
        c.name, CATEGORY_LABELS[c.name] || c.name, c.max_per_semester, c.legacy_group, i);
    for (const [i, r] of master.rules.entries())
      await q.run(`INSERT INTO rules (category, sub_category, rule_code, base_credit, divisor, default_capacity, max_credit_row,
             required_input, formula_description, note, sort_order, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,datetime('now'))`,
        r.category, r.sub_category, r.rule_code, r.base_credit, r.divisor, r.default_capacity, r.max_credit_row,
        r.required_input, r.formula_description, r.note, i);

    const fac = {};
    for (const [name, programs] of Object.entries(FACULTIES)) {
      fac[name] = await q.insert('INSERT INTO faculties (name) VALUES (?)', name);
      for (const p of programs) await q.run('INSERT INTO study_programs (name, faculty_id) VALUES (?,?)', p, fac[name]);
    }
    for (const p of master.study_programs)
      if (!await q.get('SELECT 1 FROM study_programs WHERE name=?', p)) await q.run('INSERT INTO study_programs (name, faculty_id) VALUES (?,?)', p, fac['Faculty of Arts & Social Sciences']);

    // ---- Settings (Summary sheet thresholds: SK E.3, E.4, E.7.1) ----
    const settings = { annual_min: 30, annual_max: 36, teaching_min: 24, remedial_min_students: 10, active_academic_year: 'AY2627', reminder_days: '7,3,1' };
    for (const [k, v] of Object.entries(settings)) await q.run('INSERT INTO settings (key, value) VALUES (?,?)', k, String(v));

    // ---- Periods: Fall deadline is always 5 days after seeding so reminders show up in a demo ----
    const periods = [
      ['AY2526', 'Fall', iso(addDays(-420)), iso(addDays(-360))],
      ['AY2526', 'Spring', iso(addDays(-260)), iso(addDays(-200))],
      ['AY2526', 'Summer', iso(addDays(-120)), iso(addDays(-80))],
      ['AY2627', 'Fall', iso(addDays(-55)), iso(addDays(5))],
      ['AY2627', 'Spring', iso(addDays(105)), iso(addDays(165))],
      ['AY2627', 'Summer', iso(addDays(245)), iso(addDays(290))],
    ];
    for (const p of periods) await q.run('INSERT INTO periods (academic_year, semester, opens_on, deadline) VALUES (?,?,?,?)', ...p);

    // ---- Users ----
    const hash = bcrypt.hashSync(DEMO_PASSWORD, 10);
    const user = (email, role, name, extra = {}) => q.insert(
      `INSERT INTO users (email, password_hash, role, name, nik, position_title, faculty_id, study_program, supervisor_name) VALUES (?,?,?,?,?,?,?,?,?)`,
      email, hash, role, name, extra.nik ?? null, extra.position ?? null, extra.faculty ?? null, extra.program ?? null, extra.supervisor ?? null,
    );
    const FET = fac['Faculty of Engineering & Technology'], FOB = fac['Faculty of Business'];
    const FOE = fac['Faculty of Education'], FASS = fac['Faculty of Arts & Social Sciences'];

    const U = {
      admin: await user('admin@ewmp.test', 'admin', 'Clara Admin', { position: 'Academic Affairs Officer' }),
      headFET: await user('head.fet@ewmp.test', 'head', 'Frank Senior', { nik: '100001', position: 'Dean', faculty: FET }),
      headFOB: await user('head.fob@ewmp.test', 'head', 'Ratna Dewi', { nik: '100002', position: 'Dean', faculty: FOB }),
      headFOE: await user('head.foe@ewmp.test', 'head', 'Budi Santoso', { nik: '100003', position: 'Dean', faculty: FOE }),
      headFASS: await user('head.fass@ewmp.test', 'head', 'Maya Lestari', { nik: '100004', position: 'Dean', faculty: FASS }),
      frank: await user('frank@ewmp.test', 'lecturer', 'Frank Wijaya', { nik: '111111', position: 'Head of Study Program', faculty: FET, program: 'Computer Science', supervisor: 'Frank Senior' }),
      sinta: await user('sinta@ewmp.test', 'lecturer', 'Sinta Maharani', { nik: '111112', position: 'Lecturer', faculty: FET, program: 'Information System', supervisor: 'Frank Senior' }),
      kevin: await user('kevin@ewmp.test', 'lecturer', 'Kevin Hartono', { nik: '111113', position: 'Head of Laboratory', faculty: FET, program: 'Mechanical Engineering', supervisor: 'Frank Senior' }),
      dewi: await user('dewi@ewmp.test', 'lecturer', 'Dewi Anggraini', { nik: '111114', position: 'Lecturer', faculty: FET, program: 'Industrial Engineering', supervisor: 'Frank Senior' }),
      andi: await user('andi@ewmp.test', 'lecturer', 'Andi Pratama', { nik: '111115', position: 'Lecturer', faculty: FOB, program: 'Accounting', supervisor: 'Ratna Dewi' }),
      lina: await user('lina@ewmp.test', 'lecturer', 'Lina Kusuma', { nik: '111116', position: 'Lecturer', faculty: FASS, program: 'Psychology', supervisor: 'Maya Lestari' }),
    };

    // ---- Forms & activities ----
    const st = await getSettings();
    const form = async (lecturer, ay, semester, acts) => {
      const sid = await q.insert('INSERT INTO submissions (lecturer_id, academic_year, semester, created_at) VALUES (?,?,?,?)', lecturer, ay, semester, ts(-50));
      for (const a of acts) {
        const rule = await q.get('SELECT * FROM rules WHERE category=? AND sub_category=?', a.category, a.sub_category);
        const cat = await q.get('SELECT * FROM categories WHERE name=?', a.category);
        const c = computeActivity(a, rule, semester, cat, st);
        await q.run(`INSERT INTO activities (submission_id, category, sub_category, description, qty, course_sks, students, capacity, meetings_lecturer,
               meetings_all, progress_pct, role_pct, rule_code, base, divisor, capacity_used, max_row, credit_raw, credit_final, required_input,
               check_msg, legacy_group, review_flag, review_note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          sid, a.category, a.sub_category, a.description ?? null, a.qty ?? null, a.course_sks ?? null, a.students ?? null, a.capacity ?? null,
          a.meetings_lecturer ?? null, a.meetings_all ?? null, a.progress_pct ?? null, a.role_pct ?? null, c.rule_code, c.base, c.divisor,
          c.capacity_used, c.max_row, c.credit_raw, c.credit_final, c.required_input, c.check_msg, c.legacy_group, a.flag ?? null, a.flag_note ?? null);
      }
      return sid;
    };
    const step = async (sid, from, to, actor, day, comment = null, set = {}) => {
      await q.run('INSERT INTO status_history (submission_id, from_status, to_status, actor_id, comment, created_at) VALUES (?,?,?,?,?,?)', sid, from, to, actor, comment, ts(day));
      const cols = Object.keys(set);
      await q.run(`UPDATE submissions SET status=?, updated_at=? ${cols.map((c) => `, ${c}=?`).join('')} WHERE id=?`, to, ts(day), ...cols.map((c) => set[c]), sid);
    };
    const T = 'Teaching', R = 'Research', CS = 'Community_Service', SP = 'Structural_Position', SA = 'Supporting_Activity', CA = 'Committee_Assessor', PD = 'Professional_Development';
    const course = (name, sks, students, sci = true) => ({ category: T, sub_category: sci ? 'Course Lecturing - Sciences' : 'Course Lecturing - Social Sciences', description: name, course_sks: sks, students });

    // Frank Wijaya — current Fall is a DRAFT (ready to demo "submit"), based on the Excel sample rows
    await form(U.frank, 'AY2627', 'Fall', [
      { category: SA, sub_category: 'Academic Adviser', description: 'Academic adviser for CS 2024 cohort', students: 15 },
      { category: SP, sub_category: 'Head of Study Program/Centre/Unit/Institute', description: 'Head of Computer Science' },
      course('Data Structures & Algorithms', 3, 15),
      course('Software Engineering', 3, 42),
      { category: R, sub_category: 'Journal - Un-Indexed International', description: 'Paper on campus IoT energy monitoring', qty: 1, progress_pct: 1, role_pct: 1 },
      { category: T, sub_category: 'Thesis Adviser', description: 'Supervising 5 final-year students', students: 5 },
    ]);
    // Frank — last year, fully approved, with feedback for this year
    const fFall = await form(U.frank, 'AY2526', 'Fall', [
      course('Software Engineering', 3, 38), course('Database Systems', 3, 30), course('Web Programming', 3, 33),
      { category: SP, sub_category: 'Head of Study Program/Centre/Unit/Institute', description: 'Head of Computer Science' },
      { category: SA, sub_category: 'Academic Adviser', description: 'CS 2023 cohort', students: 26 },
      { category: R, sub_category: 'Proceeding Paper - International', description: 'IEEE conference paper', qty: 1, role_pct: 0.6 },
    ]);
    const fSpring = await form(U.frank, 'AY2526', 'Spring', [
      course('Object-Oriented Programming', 3, 36), course('Computer Networks', 3, 28),
      { category: SP, sub_category: 'Head of Study Program/Centre/Unit/Institute', description: 'Head of Computer Science' },
      { category: T, sub_category: 'Thesis Examiner', description: 'Examined 8 theses', students: 8 },
      { category: CS, sub_category: 'Training/Consultation/Seminar - Scheduled', description: 'Coding bootcamp for SMA teachers', qty: 1 },
    ]);
    for (const [sid, d] of [[fFall, -370], [fSpring, -205]]) {
      await step(sid, 'draft', 'submitted', U.frank, d, null, { submitted_at: ts(d) });
      await step(sid, 'submitted', 'head_approved', U.headFET, d + 3, 'Complete and well documented.', { head_reviewer_id: U.headFET, head_reviewed_at: ts(d + 3), head_comment: 'Complete and well documented.' });
      await step(sid, 'head_approved', 'final_approved', U.admin, d + 6, null, { admin_reviewer_id: U.admin, admin_reviewed_at: ts(d + 6) });
    }
    await q.run(`INSERT INTO feedback (submission_id, author_id, author_role, strengths, improvements, focus_category, target_credits, for_period, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
      fSpring, U.headFET, 'head', 'Strong teaching load and consistent thesis supervision. Students rate your Software Engineering class highly.',
      'Research is only one proceeding paper this year. Aim for a journal submission early in the Fall so the 50% submission credit lands this semester.',
      'Research', 3, 'Fall AY2627', ts(-198));
    await q.run(`INSERT INTO feedback (submission_id, author_id, author_role, strengths, improvements, focus_category, target_credits, for_period, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
      fSpring, U.admin, 'admin', 'Forms were submitted on time both semesters.',
      'Add evidence links (SK, attendance) to each activity — it speeds up final approval.', null, null, 'Fall AY2627', ts(-197));

    // Sinta — submitted, waiting for Head of FET
    const sSub = await form(U.sinta, 'AY2627', 'Fall', [
      course('Business Process Analysis', 3, 35, false), course('Enterprise Systems', 3, 31, false), course('IT Project Management', 3, 40, false),
      { category: T, sub_category: 'Practicum Lecturing', description: 'Database lab', course_sks: 1, students: 30, capacity: 24 },
      { category: SA, sub_category: 'Academic Adviser', description: 'IS 2025 cohort', students: 18 },
      { category: R, sub_category: 'Journal - Accredited National', description: 'SINTA-2 journal, submitted', qty: 1, progress_pct: 0.5, role_pct: 1 },
      { category: CA, sub_category: 'Member of Committee', description: 'Accreditation committee', qty: 1 },
    ]);
    await step(sSub, 'draft', 'submitted', U.sinta, -2, null, { submitted_at: ts(-2) });

    // Kevin — approved by Head, waiting for Admin
    const kSub = await form(U.kevin, 'AY2627', 'Fall', [
      course('Thermodynamics', 3, 34), course('Fluid Mechanics', 3, 29),
      { category: T, sub_category: 'Practicum Lecturing', description: 'Manufacturing lab', course_sks: 1, students: 20, capacity: 20, meetings_lecturer: 7, meetings_all: 14 },
      { category: SP, sub_category: 'Head of Laboratory/Studio', description: 'Head of Manufacturing Lab' },
      { category: R, sub_category: 'Proceeding Paper + Presentation - International', description: 'ICMME 2026', qty: 1, role_pct: 0.6 },
      { category: PD, sub_category: 'International Certification', description: 'Certified SolidWorks Professional', qty: 1 },
    ]);
    await step(kSub, 'draft', 'submitted', U.kevin, -9, null, { submitted_at: ts(-9) });
    await step(kSub, 'submitted', 'head_approved', U.headFET, -4, 'Looks good.', { head_reviewer_id: U.headFET, head_reviewed_at: ts(-4), head_comment: 'Looks good.' });

    // Dewi — returned by Head with a flagged activity
    const dSub = await form(U.dewi, 'AY2627', 'Fall', [
      course('Operations Research', 3, 45), course('Supply Chain Management', 3, 32),
      { category: T, sub_category: 'Guiding KKN / Job Training / Internship', description: 'Internship supervision', students: 9,
        flag: 'flagged', flag_note: 'Max 6 students can be claimed. Please split the rest to another supervisor or attach the SK.' },
      { category: CS, sub_category: 'Training/Consultation/Seminar - Incidental', description: 'Guest talk at SMK', qty: 2 },
    ]);
    await step(dSub, 'draft', 'submitted', U.dewi, -8, null, { submitted_at: ts(-8) });
    await step(dSub, 'submitted', 'returned', U.headFET, -6, 'Please fix the internship row and add your research plan for this semester.',
      { returned_by: 'head', head_reviewer_id: U.headFET, head_reviewed_at: ts(-6), head_comment: 'Please fix the internship row and add your research plan for this semester.' });

    // Andi — final approved, Head already left feedback
    const aSub = await form(U.andi, 'AY2627', 'Fall', [
      course('Financial Accounting', 3, 48, false), course('Auditing', 3, 40, false), course('Taxation', 3, 37, false),
      { category: T, sub_category: 'Remedial Class', description: 'Remedial Intermediate Accounting', course_sks: 3, students: 12 },
      { category: SA, sub_category: 'Academic Adviser', description: 'ACC 2024 cohort', students: 20 },
      { category: R, sub_category: 'Book Chapter - National', description: 'Chapter on SME bookkeeping', qty: 1, progress_pct: 0.4, role_pct: 1 },
    ]);
    await step(aSub, 'draft', 'submitted', U.andi, -20, null, { submitted_at: ts(-20) });
    await step(aSub, 'submitted', 'head_approved', U.headFOB, -17, null, { head_reviewer_id: U.headFOB, head_reviewed_at: ts(-17) });
    await step(aSub, 'head_approved', 'final_approved', U.admin, -15, 'Approved.', { admin_reviewer_id: U.admin, admin_reviewed_at: ts(-15), admin_comment: 'Approved.' });
    await q.run(`INSERT INTO feedback (submission_id, author_id, author_role, strengths, improvements, focus_category, target_credits, for_period, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
      aSub, U.headFOB, 'head', 'Heavy teaching semester handled well; the remedial class helped 12 students pass.',
      'Teaching is close to the 15-credit semester cap. Shift some load to research next semester.', 'Research', 2.5, 'Spring AY2627', ts(-14));

    // A few notifications so the bell is not empty
    await q.run(`INSERT INTO notifications (user_id, type, title, body, link, created_at) VALUES (?,?,?,?,?,?)`, U.dewi, 'status', 'Fall AY2627 returned for revision', 'Please fix the internship row and add your research plan for this semester.', '/my-ewmp?semester=Fall', ts(-6));
    await q.run(`INSERT INTO notifications (user_id, type, title, body, link, created_at) VALUES (?,?,?,?,?,?)`, U.kevin, 'status', 'Fall AY2627 approved by Head of Faculty', 'Now waiting for final approval from the Admin.', '/my-ewmp?semester=Fall', ts(-4));
    await q.run(`INSERT INTO notifications (user_id, type, title, body, link, created_at) VALUES (?,?,?,?,?,?)`, U.frank, 'feedback', 'New feedback from Frank Senior', 'For Fall AY2627', '/feedback', ts(-198));
  });
}

/**
 * Creates the tables and, if the database is empty, the demo data. Runs under an advisory lock so
 * that several server instances starting at the same time do not create or seed twice.
 */
export async function ensureDatabase() {
  await tx(async () => {
    await q.get('SELECT pg_advisory_xact_lock(424242)');
    await q.exec(SCHEMA);
    const n = (await q.get('SELECT COUNT(*) AS n FROM users')).n;
    if (n === 0) {
      await seed();
      console.log('  Database was empty — seeded demo data.');
    }
  });
}

// `npm run seed` -> full reset (stop `npm run dev` first when using the local database)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await wipe();
  await seed();
  await closeDb();
  console.log('\n  Database reset with demo data.');
  console.log(`  All demo accounts use the password: ${DEMO_PASSWORD}\n`);
  console.log('  admin@ewmp.test       Admin');
  console.log('  head.fet@ewmp.test    Head of Faculty (Engineering & Technology)');
  console.log('  frank@ewmp.test       Lecturer (Computer Science)\n');
}
