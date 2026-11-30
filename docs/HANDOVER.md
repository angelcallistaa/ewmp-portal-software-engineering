# Maintenance Handover Note

**System:** EWMP Portal 1.0.0, live at https://ewmp-portal.vercel.app · **Repository:** https://github.com/angelcallistaa/ewmp-portal
**Handed over by:** Group 4 (contact: Maheswara Mahirataqi, team leader) · **To:** Mr. Panji Nursetia Darma and the system's future maintainer · **Date:** 1 December 2026

**What it is.** A web application that replaces the Lecturer EWMP Form Calculator workbook. Lecturers record activities; the Head of Faculty and then the Admin (HR) approve each form. React web app (`client/`), Express API (`server/src/`), one shared calculation module (`shared/engine.js`) used by both, and one SQLite database file. Three runtime libraries only.

**Run it.** Node.js 22.13 or newer. `npm run setup` once, then `npm run dev` (development) or `npm start` (production, port `PORT`, default 4000). Set `JWT_SECRET` to a long random value in production; `EWMP_DB` sets the database path. Details in the README.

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

**Before every change to the code.** Run `npm test` (11 suites) and, for screen changes, the browser test `tests/e2e/ui_test.py` (41 checks). Log every bug in `docs/DEFECT_LOG.md` with the next ID, add a test that reproduces it, then fix it. Never edit `shared/engine.js` without running the parity test: it proves the formulas still equal the workbook.

**Where to change things**
| Change | File |
|---|---|
| Credit formulas, input limits (`FIELD_LIMITS`) | `shared/engine.js` |
| Approval rules (who may do what, in which status) | `server/src/routes/review.js`, `lecturer.js`, `services.js` (`setStatus`) |
| Database tables | `server/src/db.js`; sample data in `server/src/seed.js` |
| Reminders | `server/src/reminders.js` (hourly) |
| Screens and colours | `client/src/pages/`, `client/src/styles.css` |

**Backups and data.** All data is in the database file (`ewmp.db`). Back it up before each semester's deadline and before every upgrade. `npm run seed` **deletes all data** and must never be run on the live system.

**Known limitations** (full list in the final report, Section 5.6): no university SSO; reminders appear in the app only, no email; the reminder job only runs while the server runs, so on a host that sleeps use "Send due reminders"; one SQLite file suits one university but not several servers; evidence is a link, not an upload; passwords are reset by the Admin.

**Recommended next steps.** 1) Email notifications in `notify()` in `services.js`. 2) University SSO. 3) Evidence file upload. 4) Export in the SISTER BKD format. 5) PostgreSQL if the portal grows beyond one university.
