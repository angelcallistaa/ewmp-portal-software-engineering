import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { q, getSettings } from './db.js';
import { authRouter, requireAuth } from './auth.js';
import { lecturerRouter } from './routes/lecturer.js';
import { reviewRouter } from './routes/review.js';
import { adminRouter } from './routes/admin.js';
import { startReminderJob } from './reminders.js';
import { seedIfEmpty } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4000);

seedIfEmpty();

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));
app.use('/api/auth', authRouter);

// Everything below needs a signed-in user
app.use('/api', requireAuth);

app.get('/api/meta', (req, res) => {
  const ays = q.all('SELECT DISTINCT academic_year FROM periods ORDER BY academic_year DESC').map((r) => r.academic_year);
  res.json({
    settings: getSettings(),
    categories: q.all('SELECT * FROM categories ORDER BY sort_order'),
    rules: q.all('SELECT r.* FROM rules r JOIN categories c ON c.name=r.category WHERE r.active=1 ORDER BY c.sort_order, r.sort_order, r.id'),
    periods: q.all('SELECT * FROM periods ORDER BY academic_year DESC, opens_on'),
    faculties: q.all('SELECT * FROM faculties ORDER BY name'),
    study_programs: q.all('SELECT sp.*, f.name AS faculty_name FROM study_programs sp JOIN faculties f ON f.id=sp.faculty_id ORDER BY sp.name'),
    academic_years: ays,
  });
});

app.get('/api/notifications', (req, res) => {
  res.json({
    items: q.all('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 60', req.user.id),
    unread: q.get('SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND read_at IS NULL', req.user.id).n,
  });
});
app.post('/api/notifications/read-all', (req, res) => {
  q.run("UPDATE notifications SET read_at=datetime('now') WHERE user_id=? AND read_at IS NULL", req.user.id);
  res.json({ ok: true });
});
app.post('/api/notifications/:id/read', (req, res) => {
  q.run("UPDATE notifications SET read_at=datetime('now') WHERE id=? AND user_id=?", Number(req.params.id), req.user.id);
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

app.listen(PORT, () => {
  console.log(`\n  EWMP API running on http://localhost:${PORT}`);
  if (fs.existsSync(dist)) console.log(`  Open the app at   http://localhost:${PORT}\n`);
  startReminderJob();
});
