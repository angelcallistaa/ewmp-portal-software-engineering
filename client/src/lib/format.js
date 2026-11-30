export const fmt = (n, d = 2) => {
  const v = Number(n || 0);
  return Number.isInteger(v) ? String(v) : v.toFixed(d).replace(/0+$/, '').replace(/\.$/, '');
};
export const pct = (v) => (v === null || v === undefined || v === '' ? '' : `${Math.round(Number(v) * 100)}%`);

export function dateFmt(s, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!s) return '';
  const d = new Date(s.length === 10 ? s + 'T00:00:00' : s.replace(' ', 'T') + 'Z');
  return d.toLocaleDateString('en-GB', opts);
}
export function timeAgo(s) {
  if (!s) return '';
  const d = new Date(s.replace(' ', 'T') + 'Z');
  const m = Math.round((Date.now() - d) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days} day${days > 1 ? 's' : ''} ago`;
  return dateFmt(s);
}
export function daysLeft(deadline) {
  if (!deadline) return null;
  const end = new Date(deadline + 'T23:59:59');
  return Math.ceil((end - new Date()) / 86400000);
}
export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export const STATUS_TEXT = {
  not_started: 'Not started',
  draft: 'Draft',
  submitted: 'With Head of Faculty',
  head_approved: 'With Admin',
  returned: 'Returned',
  final_approved: 'Final approved',
};
export const ROLE_TEXT = { admin: 'Admin', head: 'Head of Faculty', lecturer: 'Lecturer' };
