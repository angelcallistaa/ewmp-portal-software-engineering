# EWMP Portal

**Lecturer workload (EWMP) management web application for The American University of Indonesia.**
Capstone project of Group 4, Software Engineering, Faculty of Engineering and Technology. Client: Mr. Panji Nursetia Darma.

**Live system:** https://ewmp-portal.vercel.app · **Version:** 1.1.0 (PostgreSQL on Supabase, 2 December 2026) · [What changed](CHANGES.md)

The EWMP Portal replaces the *Lecturer EWMP Form Calculator* Excel workbook with a shared web application, a real backend, three user roles and an enforced two stage approval:

- **Lecturer** fills in activities per semester, sees credits calculated live with the workbook's 59 rules, tracks progress and approval status, can withdraw a submitted form to fix it, gets deadline reminders and reads feedback.
- **Head of Faculty** reviews the forms of their own faculty, flags rows, approves or returns them (and can take back an approval until the Admin acts), then leaves feedback for the next semester.
- **Admin (HR)** sets the points (all of Master_Rules and Master_Category), deadlines and targets, gives final approval, can reopen a final approved form with a reason, manages users and exports a CSV.

## Documentation

| Document | What it contains |
|---|---|
| [Final project report (PDF)](docs/Group4_EWMP_Final_Report.pdf) | Requirements, models, architecture, implementation, testing and project management |
| [User guide](docs/USER_GUIDE.md) | Full software usage, step by step, for each role |
| [Test documentation](docs/TESTING.md) | Test plan, all 41 test cases with expected output, latest results, how to run |
| [Defect log](docs/DEFECT_LOG.md) | Every defect found after the proposal, its fix and retest |
| [Maintenance handover note](docs/HANDOVER.md) | One page for whoever maintains the system next |
| [Project proposal (PDF)](docs/Group4_EWMP_Proposal_Final.pdf) | The approved proposal of 12 November 2026 |

## Dependencies

| Needed | Version | Notes |
|---|---|---|
| **Node.js** | **22.13 or newer** (22 LTS or 24 LTS) | Nothing else to install: on your computer the database runs embedded inside the app |
| npm | comes with Node.js | |
| Python 3 and Playwright | only for the browser test | `pip install playwright && playwright install chromium` |

Runtime libraries (versions locked in `package-lock.json`): Express 4.21.2, jsonwebtoken 9.0.2, bcryptjs 2.4.3, pg 8 (PostgreSQL client), @electric-sql/pglite 0.5 (embedded PostgreSQL for local use), @vercel/functions 3.

## Database

The app uses **PostgreSQL** everywhere, with the same SQL and the same tables:

| Where | Database | How it is chosen |
|---|---|---|
| Live system (Vercel) | **Supabase PostgreSQL**, shared by every server instance | `POSTGRES_URL` (or `DATABASE_URL`) is set by the Vercel and Supabase integration |
| Your computer, `npm run dev` / `npm start` | **PGlite**, an embedded PostgreSQL stored in `server/data/pgdata` | No database URL set |
| Automated tests | A throwaway PGlite database | `npm test` points `EWMP_DB` at a temporary folder |

The tables are created and the demo data seeded automatically on the first start. The version that used SQLite (`node:sqlite`) is kept unchanged in the branch [`v1.0-sqlite`](../../tree/v1.0-sqlite).
Build and development: React 18.3.1, React Router 6.28.0, Vite 5.4.11, @vitejs/plugin-react 4.3.4, concurrently 9.1.0.

## Configuration

All settings have safe defaults, so nothing has to be configured to run the app locally.

| Environment variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | Port of the API server (and of the whole app with `npm start`) |
| `POSTGRES_URL` or `DATABASE_URL` | not set | Connection string of a hosted PostgreSQL (Supabase). When not set, the embedded PGlite database is used |
| `EWMP_DATA_DIR` | `server/data` (on Vercel `/tmp/ewmp`) | Folder for the local database and the generated JWT secret |
| `EWMP_DB` | `server/data/pgdata` | Folder of the embedded database (used by the tests) |
| `JWT_SECRET` | random, generated once into `server/data/` | Secret used to sign login sessions. **Set a long random value in production.** |

Business settings (credit targets 30 to 36, teaching minimum 24, reminder days 7/3/1, semester deadlines, all 59 point rules) are stored in the database and changed by the Admin in the app, not in files.

## How to run

The commands are the same on **Windows** (Command Prompt, PowerShell or the "Node.js command prompt"), **macOS** (Terminal) and **Linux**.

```bash
git clone https://github.com/angelcallistaa/ewmp-portal-software-engineering.git
cd ewmp-portal-software-engineering
npm run setup        # installs the libraries and creates the database with sample data (about 1 minute)
npm run dev          # starts the API on :4000 and the web app on :5173
```

Open **http://localhost:5173**. Keep the terminal open while you use the app; press `Ctrl + C` to stop it.
Next time only `npm run dev` is needed.

**Production mode** (one server, as deployed):
```bash
npm start            # builds the web app and serves it with the API on http://localhost:4000
```

### Commands
| Command | What it does |
|---|---|
| `npm run setup` | `npm install` + `npm run seed` |
| `npm run dev` | Development servers with automatic reload |
| `npm run build` | Builds the web app into `client/dist` |
| `npm start` | Builds and serves everything from one server on `PORT` |
| `npm run seed` | **Resets** the database to the sample data |
| `npm test` | Runs the parity and API tests on a temporary database (your data is not touched) |

## Sample data

`npm run seed` creates the 59 rules and 7 categories from the workbook, two faculties, study programs, semester periods (the Fall deadline is always 5 days after the reset, so the reminder banner shows) and these demo accounts. **Password for all: `ewmp1234`.**

| Role | Email | What you'll see |
|---|---|---|
| Lecturer | `frank@ewmp.test` | Draft Fall form due in 5 days (reminder banner), feedback from last year |
| Lecturer | `dewi@ewmp.test` | Form returned by the Head with a flagged row |
| Lecturer | `sinta@ewmp.test`, `kevin@ewmp.test`, `andi@ewmp.test`, `lina@ewmp.test` | Waiting for Head / waiting for Admin / final approved / not started |
| Head of Faculty | `head.fet@ewmp.test` | Engineering and Technology: 1 form to review |
| Head of Faculty | `head.fob@ewmp.test` | Business: can give feedback to Andi |
| Admin | `admin@ewmp.test` | 1 form waiting for final approval, all configuration pages |

The login page also has one click buttons for the main demo accounts.

## Tests

```bash
npm test                                             # 12 suites: 2 Excel parity + 10 API
npm start   # in a second terminal, on a freshly seeded database:
EWMP_URL=http://localhost:4000 python3 tests/e2e/ui_test.py   # 41 browser checks
```
Latest run (2 December 2026, PostgreSQL version): **12/12 suites and 41/41 browser checks passed.** Details in [docs/TESTING.md](docs/TESTING.md); defects in [docs/DEFECT_LOG.md](docs/DEFECT_LOG.md).

## Deployment

The live system runs on **Vercel** (Singapore region) at https://ewmp-portal.vercel.app, with its data in a **Supabase** PostgreSQL database; first deployed 30 November 2026.

- `vercel.json` tells Vercel to build the web app (`npm run build`, output `client/dist`) and to send every `/api/*` request to `api/index.js`, which runs the same Express app as a serverless function.
- In the Vercel project, connect Supabase (Storage → Supabase) so that `POSTGRES_URL` is set, and set `JWT_SECRET`. Connection details are never stored in the code.
- `/api/health` reports which database is in use (`"database": "postgres"` live, `"pglite"` locally).

Before each release: run `npm test`, push to `main`, deploy, open `/api/health` and sign in once with each role. See the handover note for details.

## Fixing a form after it was sent

| Form status | Who can undo it | How |
|---|---|---|
| Submitted (waiting for Head) | Lecturer | **Withdraw to edit** on My EWMP form |
| Submitted | Head of Faculty | **Return for revision** |
| Approved by Head (waiting for Admin) | Head of Faculty | **Return for revision** ("Changed your mind?") |
| Approved by Head | Admin | **Return for revision** |
| Final approved | Admin only | **Reopen for revision** (a reason is required) |

Every one of these steps is written to the form history and the audit log, and the lecturer is notified.

## Troubleshooting
- **`command not found: npm`** or **`'npm' is not recognized`**: Node.js isn't installed. Install the LTS from https://nodejs.org, then close and reopen the terminal.
- **Errors about the Node version or an unknown module**: your Node is older than 22.13. Install the current LTS, then run `npm install` again.
- **`npm run seed` fails with a lock error**: stop `npm run dev` first; the embedded database can only be opened by one process.
- **`EADDRINUSE: port 4000` or `5173`**: the app is already running in another terminal. Close it (macOS/Linux: `lsof -i :4000` then `kill <PID>`; Windows: `netstat -ano | findstr :4000` then `taskkill /PID <PID> /F`).
- **Page says "Can't reach the server"**: the terminal running `npm run dev` was closed. Start it again.
- **Forgot a password**: `npm run seed` resets all demo accounts to `ewmp1234` (this also resets the data).

---

## Suggested demo script (≈ 8 minutes)

1. **Lecturer (frank)** – dashboard: credit ruler (where you stand vs. the 30–36 target), "still needed", teaching load, deadline banner, approval tracker per semester, feedback from last year.
2. **My EWMP form → Add activity** – pick *Teaching → Practicum Lecturing*, type SKS and students: the credit and the *Check* message update live (it says the lab capacity is missing, exactly like column X in the Excel). Add the capacity → credit appears. **Submit for review.**
3. **Head of Faculty (head.fet)** – bell shows the new submission → Review queue → flag a row with a note → *Return for revision*.
4. **Lecturer** – sees the returned banner and the flag note, fixes, resubmits.
5. **Head** approves → **Admin** gets it in *Final approvals* → final approve. The lecturer's credit ruler turns dark green (final approved layer).
6. **Head / Admin → Give feedback** – write advice for the next semester → lecturer sees it on the dashboard.
7. **Admin → Points & rules** – change a value (e.g. Thesis Adviser divisor). Draft forms recalculate; already-submitted forms keep their credits (audit integrity).
8. **Admin → Deadlines & targets** – change a deadline (lecturers get notified). On **Overview**: *Send due reminders*, *Export CSV*.

---

## How it maps to the Excel

| Excel | Web app |
|---|---|
| `EWMP_Input` header (Name, NIK, Position, Study Program, Supervisor, Academic Year) | Profile page + academic-year switcher |
| `EWMP_Input` rows, yellow columns D–O | *Add activity* form (only the fields the rule needs are shown) |
| `EWMP_Input` grey columns P–Y | Calculated by `shared/engine.js`, stored with each activity |
| `Master_Rules` (59 activities) | Admin → Points & rules (editable) |
| `Master_Category` (max/semester, legacy group) | Admin → Points & rules, category panel |
| `Ref_Lists` (programs, semesters, dropdowns) | Database tables + dropdowns |
| `Summary` sheet | Lecturer → Annual summary, and on each lecturer's page for Head/Admin |
| 30 / 36 / 24 credit thresholds, remedial ≥ 10 | Admin → Deadlines & targets |

Formulas ported exactly (see `shared/engine.js`):
- **FIXED**: Base × Qty × Progress% × Role% (blank Qty/Progress/Role count as 1)
- **COURSE / PRACTICUM**: SKS × (Meetings Lecturer / Meetings All) × (1 + MAX(0, Students − Capacity) / Capacity)
- **STUDENT_DIV**: Students / Divisor
- **ADVISOR12**: MIN(Students / 12, 2)
- **REMEDIAL**: IF(Students ≥ 10, SKS, 0)
- **Final credit**: capped by Max/Row; Structural Position in Summer = 0
- **Check column**: same messages as Excel column X ("CEK: isi Course SKS", "Dipotong plafon aturan (Max/Row)", …). Rows starting with *CEK:* block submission.

Two things worth knowing (found while porting):
1. In the Excel, `Ref_Lists` doesn't include **Course Lecturing – Parallel Class** and **Remedial Class** in the Teaching dropdown, even though `Master_Rules` has rules for them. The web app offers all 59 activities from Master_Rules.
2. In `Summary!F23` the teaching status checks only Teaching (F10 ≥ 24), but its value C23 and the "kurang …" message use Teaching + Structural (F10+F14). The web app uses Teaching + Structural for both, so the value and the status always agree.

---

## Architecture

```
Browser (React SPA, Vite)
   │  JSON over HTTP, JWT in Authorization header
   ▼
Express API (Node.js)  ──  shared/engine.js  (same formulas run in browser for live preview
   │                                          and on the server as the source of truth)
   ▼
PostgreSQL: Supabase on Vercel (POSTGRES_URL), embedded PGlite locally (server/data/pgdata)
   + hourly reminder job (in-app notifications, de-duplicated)
```

**Folders**
```
shared/engine.js          calculation engine (Excel formulas)
server/src/index.js       API server
server/src/db.js          database connection (Supabase or PGlite) and schema
api/index.js, vercel.json  Vercel entry point and build settings
server/src/auth.js        login, JWT, role guard
server/src/routes/        lecturer.js · review.js (head + admin) · admin.js
server/src/reminders.js   deadline reminder job
server/src/seed.js        master data from the Excel + demo data
server/test/              Excel parity tests and API tests
tests/e2e/                browser system test (Playwright)
docs/                     report, test documentation, defect log, handover note, user guide
client/src/pages/         lecturer · review · admin pages
client/src/components/    layout, credit ruler, status tracker, activity form
```

**Main tables**: `users`, `faculties`, `study_programs`, `categories` (Master_Category), `rules` (Master_Rules), `settings`, `periods` (deadlines), `submissions` (one per lecturer per semester), `activities` (EWMP_Input rows), `status_history`, `notifications`, `feedback`, `audit_log`.

**Workflow (state machine of a submission)**
```
draft ──submit──▶ submitted ──Head approves──▶ head_approved ──Admin approves──▶ final_approved ──▶ feedback
  ▲  ◀──withdraw──────┘│                             │                                  │
  │                    ▼                             ▼                                  ▼
  └──resubmit── returned ◀── Head returns ── Head takes back / Admin returns ── Admin reopens (reason)
```
Rules enforced by the server: lecturers edit only `draft`/`returned`; a lecturer can withdraw a `submitted` form until the Head acts; the Head can take back an approval until the Admin acts; only the Admin can reopen a `final_approved` form, with a reason; a Head only sees their own faculty; Admin can't approve before the Head; returning requires a comment; flagged rows block approval; feedback opens only after final approval; changing points recalculates only drafts.

**Security**: passwords hashed with bcrypt, JWT sessions (7 days), role checks on every API route, input validation from one shared list of limits (`FIELD_LIMITS` in `shared/engine.js`), evidence links limited to http/https, passwords 8 to 72 characters.

Possible next steps: email reminders (e.g. Nodemailer), university SSO, file uploads for evidence, export to SISTER, PostgreSQL for a university wide rollout. See [docs/HANDOVER.md](docs/HANDOVER.md).


---

## Team (Group 4)

| Member | Role |
|---|---|
| Maheswara Mahirataqi | Team Leader and Project Manager |
| Angel Callista Hanggara | Backend Developer |
| Bezallea Mesiah Soekalune | Frontend Developer |
| Rama Putera Hagiri Subardjo | Business Logic |
| Jessica Cheyzia | Quality Assurance |
| Axel Bastiaan | Documentation |
