# Version 1.1.0 (2 December 2026): PostgreSQL and Vercel

Changes on top of version 1.0.0 (git tag `v1.0-sqlite`).

Live at https://ewmp-portal.vercel.app — backend on Vercel, data in a Supabase PostgreSQL database.

## 1. Database: SQLite → PostgreSQL
- `server/src/db.js` now talks to PostgreSQL.
  - Online (Vercel): the Supabase database, through the `POSTGRES_URL` environment variable that the
    Vercel–Supabase integration sets. Every device and every server instance shares the same data.
  - On your laptop (`npm run dev`): an embedded PostgreSQL (PGlite) in `server/data/pgdata`, so there is
    still nothing to install. `npm run setup` / `npm run seed` work as before (stop `npm run dev` before seeding).
- Every database call is now `await`ed, so all route handlers, `services.js`, `reminders.js`, `seed.js` and
  `auth.js` are `async`. `server/src/async-routes.js` makes Express pass errors from async handlers on.
- SQLite-only SQL was translated (`datetime('now')`, `ROUND(... ::numeric, 2)`, `ON CONFLICT DO NOTHING`
  for duplicate notifications). The schema is created and the demo data seeded automatically on first start.
- New packages: `pg`, `@electric-sql/pglite`, `@vercel/functions`. Run `npm install` after pulling.

## 2. Deploying on Vercel
- `api/index.js` (Vercel entry point) and `vercel.json` (build settings, Singapore region, routing).
- The database connection details come from Vercel's environment variables, never from the code.

## 3. Fix: lecturer overview page was blank (`/lecturers/:id`)
- `server/src/routes/review.js`: the yearly data is now awaited before the reply is sent.
- `server/test/api.test.js`: new test "a lecturer's yearly overview loads for their Head and the Admin".

## 4. Pages now update by themselves when a status changes
- Before: a page loaded its data once, so e.g. a lecturer still saw "With Head of Faculty" after the Head
  returned the form, until they reloaded.
- `client/src/lib/app.jsx` (`useLoad`): pages refresh quietly when a new notification arrives and when you
  come back to the tab or window. What is on screen stays visible while it refreshes.
- `client/src/components/Layout.jsx`: the notification bell checks every 15 seconds (was 30) and triggers
  that refresh; the sidebar counters refresh too.

All 12 tests pass (`npm test`).
