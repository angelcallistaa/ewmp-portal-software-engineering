# Maintenance Handover Note

**System:** EWMP Portal 1.1.0, live at https://ewmp-portal.vercel.app · **Repository:** https://github.com/angelcallistaa/ewmp-portal-software-engineering
**Handed over by:** Group 4 (contact: Maheswara Mahirataqi, team leader) · **To:** Mr. Panji Nursetia Darma and the system's future maintainer · **Date:** 2 December 2026

**What it is.** A web application that replaces the Lecturer EWMP Form Calculator workbook. Lecturers record activities; the Head of Faculty and then the Admin (HR) approve each form. React web app (`client/`), Express API (`server/src/`), one shared calculation module (`shared/engine.js`) used by both, and a PostgreSQL database: Supabase on the live system (Vercel), an embedded PGlite database on a laptop and in the tests.

**Run it.** Node.js 22.13 or newer. `npm run setup` once, then `npm run dev` (development) or `npm start` (production, port `PORT`, default 4000). On Vercel, `POSTGRES_URL` (set by the Supabase integration) and `JWT_SECRET` must be set in the project settings; without `POSTGRES_URL` the embedded database in `server/data/pgdata` is used. Details in the README.

**Routine tasks (Admin, inside the app, no code needed)**
| Task | Where |
|---|---|
| Open a new semester and set its deadline | Admin → Deadlines and targets → Submission windows |
| Change a point value, divisor or cap | Admin → Points and rules (only draft and returned forms are recalculated) |
| Change credit targets or reminder days | Admin → Deadlines and targets → Targets |
| Add a lecturer or reset a forgotten password | Admin → Users |
| Correct a final approved form | Open the form → "Reopen for revision" with a reason |
| Export results for reporting | Admin → Overview → Export CSV |
| Send reminders now | Admin → Overview → Send due reminders |

**Before every change to the code.** Run `npm test` (12 suites) and, for screen changes, the browser test `tests/e2e/ui_test.py` (41 checks). Log every bug in `docs/DEFECT_LOG.md` with the next ID, add a test that reproduces it, then fix it. Never edit `shared/engine.js` without running the parity test: it proves the formulas still equal the workbook.

**Where to change things**
| Change | File |
|---|---|
| Credit formulas, input limits (`FIELD_LIMITS`) | `shared/engine.js` |
| Approval rules (who may do what, in which status) | `server/src/routes/review.js`, `lecturer.js`, `services.js` (`setStatus`) |
| Database connection and tables | `server/src/db.js`; sample data in `server/src/seed.js` |
| Vercel settings | `vercel.json`, `api/index.js`, Vercel project → Settings → Environment Variables |
| Reminders | `server/src/reminders.js` (hourly) |
| Screens and colours | `client/src/pages/`, `client/src/styles.css` |

**Backups and data.** Live data is in the Supabase database: download a backup from the Supabase dashboard (Database → Backups) before each semester's deadline and before every upgrade. `npm run seed` **deletes all data** and must never be run against the live database.

**Known limitations** (full list in the final report, Section 5.6): no university SSO; reminders appear in the app only, no email; the hourly reminder job only runs while a server instance is awake, which on Vercel is not guaranteed, so use "Send due reminders" or add a Vercel Cron job; evidence is a link, not an upload; passwords are reset by the Admin.

**Recommended next steps.** 1) Email notifications in `notify()` in `services.js`. 2) University SSO. 3) Evidence file upload. 4) Export in the SISTER BKD format. 5) Vercel Cron for the reminder job.
