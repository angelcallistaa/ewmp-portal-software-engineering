import { useEffect, useRef, useState } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { useApp, refreshData } from '../lib/app.jsx';
import { api } from '../lib/api.js';
import { Icon } from '../lib/icons.jsx';
import { initials, ROLE_TEXT, timeAgo } from '../lib/format.js';

const NAV = {
  lecturer: [
    { to: '/', icon: 'home', label: 'Dashboard', end: true },
    { to: '/my-ewmp', icon: 'form', label: 'My EWMP form' },
    { to: '/summary', icon: 'chart', label: 'Annual summary' },
    { to: '/feedback', icon: 'chat', label: 'Feedback' },
  ],
  head: [
    { to: '/', icon: 'home', label: 'Faculty overview', end: true },
    { to: '/review', icon: 'inbox', label: 'Review queue', badge: 'queue' },
    { to: '/feedback-due', icon: 'chat', label: 'Give feedback', badge: 'fb' },
  ],
  admin: [
    { to: '/', icon: 'home', label: 'Overview', end: true },
    { to: '/review', icon: 'inbox', label: 'Final approvals', badge: 'queue' },
    { to: '/feedback-due', icon: 'chat', label: 'Give feedback', badge: 'fb' },
    { group: 'Configuration' },
    { to: '/rules', icon: 'sliders', label: 'Points & rules' },
    { to: '/deadlines', icon: 'calendar', label: 'Deadlines & targets' },
    { to: '/users', icon: 'users', label: 'Users' },
  ],
};

export default function Layout({ children }) {
  const { user, logout, meta, ay, setAy } = useApp();
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState({});
  const loc = useLocation();

  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    if (user.role === 'lecturer') return;
    const loadCounts = () => Promise.all([api.get('/review/queue'), api.get('/review/feedback-due')])
      .then(([qq, fb]) => setCounts({ queue: qq.length, fb: fb.length }))
      .catch(() => {});
    loadCounts();
    window.addEventListener('ewmp:refresh', loadCounts); // keep the sidebar badges current too
    return () => window.removeEventListener('ewmp:refresh', loadCounts);
  }, [user.role, loc.pathname]);

  return (
    <div className="shell">
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Main navigation">
        <div className="brand">
          <img className="brand-logo" src="/aui-logo.png" alt="The American University of Indonesia" />
          <div className="brand-app">
            <div>
              <div className="brand-name">EWMP PORTAL</div>
              <div className="brand-sub">Lecturer workload</div>
            </div>
          </div>
        </div>
        <nav className="nav">
          {NAV[user.role].map((n, i) =>
            n.group ? <div key={i} className="nav-group">{n.group}</div> : (
              <NavLink key={n.to} to={n.to} end={n.end}>
                <Icon name={n.icon} /> {n.label}
                {n.badge && counts[n.badge] > 0 && <span className="count">{counts[n.badge]}</span>}
              </NavLink>
            ))}
        </nav>
        <div className="sidebar-foot">
          <div className="who">
            <div className="avatar">{initials(user.name)}</div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{user.name}</div>
              <div className="role-chip">{ROLE_TEXT[user.role]}{user.faculty_name && user.role === 'head' ? ` · ${user.faculty_name.replace('Faculty of ', '')}` : ''}</div>
            </div>
          </div>
          <nav className="nav">
            <NavLink to="/profile"><Icon name="user" /> Profile</NavLink>
            <a href="#" onClick={(e) => { e.preventDefault(); logout(); }}><Icon name="logout" /> Sign out</a>
          </nav>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setOpen(!open)} aria-label="Open menu"><Icon name="menu" /></button>
          <label className="row small" style={{ gap: 8 }}>
            <span className="muted">Academic year</span>
            <select className="select" style={{ width: 'auto', padding: '5px 8px' }} value={ay || ''} onChange={(e) => setAy(e.target.value)}>
              {meta.academic_years.map((y) => <option key={y} value={y}>{y}{y === meta.settings.active_academic_year ? ' (current)' : ''}</option>)}
            </select>
          </label>
          <div className="spacer" />
          <Bell />
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}

function Bell() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ items: [], unread: 0 });
  const ref = useRef(null);
  const nav = useNavigate();
  const loc = useLocation();
  const newest = useRef(null);
  // Every status change creates a notification for the people it affects, so a notification newer than the
  // last one seen means the page on screen may be out of date: ask it to refresh.
  const load = () => api.get('/notifications').then((d) => {
    const top = d.items[0]?.id ?? 0;
    if (newest.current !== null && top > newest.current) refreshData();
    newest.current = top;
    setData(d);
  }).catch(() => {});
  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible); };
  }, []);
  useEffect(() => { load(); }, [loc.pathname]);
  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const go = async (n) => {
    setOpen(false);
    if (!n.read_at) await api.post(`/notifications/${n.id}/read`);
    load();
    if (n.link) nav(n.link);
  };

  return (
    <div className="bell" ref={ref}>
      <button className="icon-btn" onClick={() => setOpen(!open)} aria-label={`Notifications, ${data.unread} unread`} aria-expanded={open}>
        <Icon name="bell" size={21} />
        {data.unread > 0 && <span className="dot">{data.unread}</span>}
      </button>
      {open && (
        <div className="panel popover">
          <div className="panel-head">
            <h3>Notifications</h3>
            <div className="right">
              {data.unread > 0 && <button className="btn btn-ghost btn-sm" onClick={async () => { await api.post('/notifications/read-all'); load(); }}>Mark all read</button>}
            </div>
          </div>
          {data.items.length === 0 && <div className="empty small">Nothing yet. Reminders and approvals will show up here.</div>}
          {data.items.map((n) => (
            <a key={n.id} href={n.link || '#'} className={`notif ${n.read_at ? '' : 'unread'}`} onClick={(e) => { e.preventDefault(); go(n); }}>
              <div className="row" style={{ gap: 8 }}>
                {n.type === 'reminder' && <Icon name="clock" size={15} />}
                <span className="notif-title">{n.title}</span>
              </div>
              {n.body && <div className="notif-body">{n.body}</div>}
              <div className="notif-time">{timeAgo(n.created_at)}</div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

export function PageHead({ title, lede, children, back }) {
  return (
    <div className="page-head">
      <div>
        {back && <Link to={back} className="row small" style={{ gap: 6, marginBottom: 8, textDecoration: 'none' }}><Icon name="arrowLeft" size={15} /> Back</Link>}
        <h1>{title}</h1>
        {lede && <p className="lede">{lede}</p>}
      </div>
      {children && <div className="actions">{children}</div>}
    </div>
  );
}
