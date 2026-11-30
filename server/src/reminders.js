import { q, getSettings } from './db.js';
import { notify, daysUntil } from './services.js';

/**
 * Deadline reminder job.
 * For every period that is open and whose deadline is within one of the reminder
 * windows (Settings → reminder_days, e.g. "7,3,1"), every active lecturer who has
 * not yet submitted gets an in-app notification. Overdue lecturers get one "overdue"
 * notice. Heads get a nudge when submissions are waiting for them.
 * dedupe_key guarantees each reminder is sent only once, so the job is safe to run often.
 */
export function runReminders(now = new Date()) {
  const settings = getSettings();
  const windows = String(settings.reminder_days || '7,3,1')
    .split(',').map((x) => parseInt(x, 10)).filter((x) => !isNaN(x)).sort((a, b) => b - a);
  const today = now.toISOString().slice(0, 10);
  const periods = q.all('SELECT * FROM periods WHERE opens_on <= ?', today);
  const lecturers = q.all("SELECT id, name FROM users WHERE role='lecturer' AND active=1");
  let sent = 0;

  for (const p of periods) {
    const left = daysUntil(p.deadline, now);
    if (left < -14) continue; // stop nagging two weeks after the deadline
    // smallest window that is >= days left (e.g. 5 days left -> "7-day" bucket)
    const bucket = left < 0 ? 'overdue' : windows.filter((w) => left <= w).pop();
    if (bucket === undefined) continue;

    for (const l of lecturers) {
      const s = q.get('SELECT status FROM submissions WHERE lecturer_id=? AND academic_year=? AND semester=?', l.id, p.academic_year, p.semester);
      if (s && !['draft', 'returned'].includes(s.status)) continue;
      const title = bucket === 'overdue'
        ? `${p.semester} ${p.academic_year} EWMP is overdue`
        : `${p.semester} ${p.academic_year} EWMP due in ${left} day${left === 1 ? '' : 's'}`;
      const body = bucket === 'overdue'
        ? `The deadline was ${p.deadline}. Submit your form as soon as possible — it will be marked late.`
        : `Submit your activities before ${p.deadline} so your Head of Faculty can review them.`;
      if (notify(l.id, { type: 'reminder', title, body, link: `/my-ewmp?semester=${p.semester}`, dedupe: `remind:${l.id}:${p.academic_year}:${p.semester}:${bucket}` })) sent++;
    }
  }

  // Heads: pending reviews (one nudge per head per day)
  const heads = q.all("SELECT id, faculty_id FROM users WHERE role='head' AND active=1");
  for (const h of heads) {
    const n = q.get(`SELECT COUNT(*) AS n FROM submissions s JOIN users u ON u.id=s.lecturer_id
                     WHERE s.status='submitted' AND u.faculty_id=?`, h.faculty_id).n;
    if (n > 0 && notify(h.id, { type: 'reminder', title: `${n} EWMP form${n > 1 ? 's' : ''} waiting for your review`, body: 'Open the review queue to approve or return them.', link: '/review', dedupe: `headq:${h.id}:${today}` })) sent++;
  }
  const admins = q.all("SELECT id FROM users WHERE role='admin' AND active=1");
  const pendingAdmin = q.get("SELECT COUNT(*) AS n FROM submissions WHERE status='head_approved'").n;
  for (const a of admins) {
    if (pendingAdmin > 0 && notify(a.id, { type: 'reminder', title: `${pendingAdmin} form${pendingAdmin > 1 ? 's' : ''} waiting for final approval`, body: 'Approved by Head of Faculty and ready for you.', link: '/review', dedupe: `adminq:${a.id}:${today}` })) sent++;
  }
  return sent;
}

export function startReminderJob() {
  const tick = () => {
    try {
      const n = runReminders();
      if (n) console.log(`[reminders] sent ${n} notification(s)`);
    } catch (e) {
      console.error('[reminders] failed', e);
    }
  };
  tick();
  return setInterval(tick, 60 * 60 * 1000); // hourly
}
