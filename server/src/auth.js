import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { q, DATA_DIR, audit } from './db.js';

// A random secret is generated once and kept in server/data so tokens survive restarts.
const secretFile = path.join(DATA_DIR, '.jwt-secret');
if (!process.env.JWT_SECRET && !fs.existsSync(secretFile)) fs.writeFileSync(secretFile, crypto.randomBytes(48).toString('hex'));
const SECRET = process.env.JWT_SECRET || fs.readFileSync(secretFile, 'utf8');

export function publicUser(u) {
  if (!u) return null;
  const { password_hash, ...rest } = u;
  return rest;
}

export async function loadUser(id) {
  return await q.get(`SELECT u.*, f.name AS faculty_name FROM users u LEFT JOIN faculties f ON f.id = u.faculty_id WHERE u.id = ?`, id);
}

export async function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Sign in to continue.' });
  let payload;
  try {
    payload = jwt.verify(token, SECRET);
  } catch {
    return res.status(401).json({ error: 'Your session expired. Sign in again.' });
  }
  const user = await loadUser(payload.sub);
  if (!user || !user.active) return res.status(401).json({ error: 'This account is no longer active.' });
  req.user = user;
  next();
}

export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'Your role does not have access to this.' });

export const authRouter = Router();

authRouter.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  const u = await q.get('SELECT * FROM users WHERE lower(email) = lower(?)', String(email || '').trim());
  if (!u || !bcrypt.compareSync(String(password || ''), u.password_hash))
    return res.status(401).json({ error: 'Email or password is incorrect.' });
  if (!u.active) return res.status(403).json({ error: 'This account has been deactivated by the admin.' });
  const token = jwt.sign({ sub: u.id, role: u.role }, SECRET, { expiresIn: '7d' });
  await audit(u.id, 'login', u.email);
  res.json({ token, user: publicUser(await loadUser(u.id)) });
});

authRouter.get('/me', requireAuth, async (req, res) => res.json({ user: publicUser(req.user) }));

authRouter.put('/me', requireAuth, async (req, res) => {
  const { name, nik, position_title, study_program, supervisor_name } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Name is required.' });
  for (const [label, v] of [['Name', name], ['NIK', nik], ['Position title', position_title], ['Supervisor', supervisor_name]])
    if (v && String(v).length > 120) return res.status(400).json({ error: `${label} is too long (at most 120 characters).` });
  let facultyId = req.user.faculty_id;
  if (study_program) {
    const sp = await q.get('SELECT * FROM study_programs WHERE name = ?', study_program);
    if (!sp) return res.status(400).json({ error: 'Pick a study program from the list.' });
    if (req.user.role === 'lecturer') facultyId = sp.faculty_id;
  }
  await q.run('UPDATE users SET name=?, nik=?, position_title=?, study_program=?, supervisor_name=?, faculty_id=? WHERE id=?',
    String(name).trim(), nik ?? null, position_title ?? null, study_program ?? null, supervisor_name ?? null, facultyId, req.user.id);
  res.json({ user: publicUser(await loadUser(req.user.id)) });
});

/** Shared password rules. bcrypt only reads the first 72 bytes, so longer passwords are refused instead of silently cut. */
export function checkNewPassword(pw) {
  const s = String(pw ?? '');
  if (s.length < 8) return 'Password needs at least 8 characters.';
  if (Buffer.byteLength(s, 'utf8') > 72) return 'Password can be at most 72 characters.';
  return null;
}

authRouter.put('/me/password', requireAuth, async (req, res) => {
  const { current, next: nw } = req.body || {};
  if (!bcrypt.compareSync(String(current || ''), req.user.password_hash)) return res.status(400).json({ error: 'Current password is incorrect.' });
  const problem = checkNewPassword(nw);
  if (problem) return res.status(400).json({ error: `New ${problem.charAt(0).toLowerCase()}${problem.slice(1)}` });
  if (String(nw) === String(current)) return res.status(400).json({ error: 'The new password must be different from the current one.' });
  await q.run('UPDATE users SET password_hash=? WHERE id=?', bcrypt.hashSync(String(nw), 10), req.user.id);
  await audit(req.user.id, 'password.change', null);
  res.json({ ok: true });
});
