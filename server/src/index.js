import './async-routes.js';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { q, getSettings, DB_KIND } from './db.js';
import { authRouter, requireAuth } from './auth.js';
import { lecturerRouter } from './routes/lecturer.js';
import { reviewRouter } from './routes/review.js';
import { adminRouter } from './routes/admin.js';
import { startReminderJob } from './reminders.js';
import { ensureDatabase } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4000);

// Tables and demo data must exist before the first request is served.
await ensureDatabase();

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', async (req, res) => {
  const users = (await q.get('SELECT COUNT(*) AS n FROM users')).n;
  res.json({ ok: true, time: new Date().toISOString(), database: DB_KIND, users });
});
app.use('/api/auth', authRouter);

// Everything below needs a signed-in user
app.use('/api', requireAuth);

app.get('/api/meta', async (req, res) => {
  const [settings, categories, rules, periods, faculties, programs, ays] = await Promise.all([
    getSettings(),
    q.all('SELECT * FROM categories ORDER BY sort_order'),
    q.all('SELECT r.* FROM rules r JOIN categories c ON c.name=r.category WHERE r.active=1 ORDER BY c.sort_order, r.sort_order, r.id'),
    q.all('SELECT * FROM periods ORDER BY academic_year DESC, opens_on'),
    q.all('SELECT * FROM faculties ORDER BY name'),
    q.all('SELECT sp.*, f.name AS faculty_name FROM study_programs sp JOIN faculties f ON f.id=sp.faculty_id ORDER BY sp.name'),
    q.all('SELECT DISTINCT academic_year FROM periods ORDER BY academic_year DESC'),
  ]);
  res.json({ settings, categories, rules, periods, faculties, study_programs: programs, academic_years: ays.map((r) => r.academic_year) });
});

app.get('/api/notifications', async (req, res) => {
  res.json({
    items: await q.all('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 60', req.user.id),
    unread: (await q.get('SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND read_at IS NULL', req.user.id)).n,
  });
});
app.post('/api/notifications/read-all', async (req, res) => {
  await q.run("UPDATE notifications SET read_at=datetime('now') WHERE user_id=? AND read_at IS NULL", req.user.id);
  res.json({ ok: true });
});
app.post('/api/notifications/:id/read', async (req, res) => {
  await q.run("UPDATE notifications SET read_at=datetime('now') WHERE id=? AND user_id=?", Number(req.params.id), req.user.id);
  res.json({ ok: true });
});

app.use('/api/lecturer', lecturerRouter);
app.use('/api/review', reviewRouter);
app.use('/api/admin', adminRouter);

app.use('/api', (req, res) => res.status(404).json({ error: 'Unknown API endpoint.' }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server. Check the terminal for details.' });
});

// Production: serve the built React app
const dist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// Vercel runs the app as a serverless function (api/index.js), so it is exported instead of listening on a port.
export default app;

if (process.env.VERCEL) {
  startReminderJob().unref();
} else {
  app.listen(PORT, () => {
    console.log(`\n  EWMP API running on http://localhost:${PORT}  (database: ${DB_KIND})`);
    if (fs.existsSync(dist)) console.log(`  Open the app at   http://localhost:${PORT}\n`);
    startReminderJob();
  });
}
