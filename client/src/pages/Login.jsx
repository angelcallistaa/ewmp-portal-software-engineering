import { useState } from 'react';
import { useApp } from '../lib/app.jsx';
import { PasswordInput } from '../components/ui.jsx';

const DEMO = [
  { email: 'frank@ewmp.test', who: 'Frank Wijaya', role: 'Lecturer · Computer Science' },
  { email: 'dewi@ewmp.test', who: 'Dewi Anggraini', role: 'Lecturer · form returned' },
  { email: 'head.fet@ewmp.test', who: 'Frank Senior', role: 'Head of Faculty · Engineering & Tech' },
  { email: 'admin@ewmp.test', who: 'Clara Admin', role: 'Admin' },
];

export default function Login() {
  const { login } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e, em = email, pw = password) => {
    e?.preventDefault();
    setErr(null); setBusy(true);
    try { await login(em, pw); } catch (x) { setErr(x.message); setBusy(false); }
  };

  return (
    <div className="login">
      <section className="login-art">
        <div className="login-logo">
          <img src="/aui-logo-light.png" alt="The American University of Indonesia" />
        </div>
        <div style={{ position: 'relative', zIndex: 1 }}>
          <div className="app-tag">EWMP Portal · Lecturer Workload</div>
          <h1>Every credit of your semester, in one place.</h1>
          <p>Log teaching, research and service activities, watch your credits add up against the 30–36 target, and follow your form from submission to final approval.</p>
        </div>
        <LoginRuler />
      </section>
      <section className="login-form">
        <div className="login-card">
          <h2>Sign in</h2>
          <p className="muted" style={{ margin: '6px 0 22px' }}>Use your university email.</p>
          <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
            <div className="field"><label htmlFor="em">Email</label><input id="em" className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
            <div className="field"><label htmlFor="pw">Password</label><PasswordInput id="pw" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
            {err && <div className="error-box">{err}</div>}
            <button className="btn btn-primary" style={{ justifyContent: 'center', padding: '10px' }} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          </form>
          <div className="demo-list" style={{ marginTop: 28 }}>
            <div className="small muted">Demo accounts · password <b>ewmp1234</b></div>
            {DEMO.map((d) => (
              <button key={d.email} type="button" onClick={(e) => submit(e, d.email, 'ewmp1234')} disabled={busy}>
                <span><b>{d.who}</b><br /><span className="small muted">{d.role}</span></span>
                <span className="small muted">{d.email}</span>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

function LoginRuler() {
  // decorative scale echoing the credit ruler inside the app
  const ticks = Array.from({ length: 43 }, (_, i) => i);
  return (
    <svg viewBox="-8 0 446 70" width="100%" style={{ maxWidth: 520, position: 'relative', zIndex: 1 }} aria-hidden="true">
      <rect x="300" y="0" width="60" height="30" fill="rgba(74,171,201,.18)" stroke="#4aabc9" strokeDasharray="4 3" rx="3" />
      <rect x="0" y="8" width="210" height="14" fill="#ffffff" rx="2" />
      <rect x="210" y="8" width="45" height="14" fill="#4aabc9" />
      <rect x="255" y="8" width="25" height="14" fill="#ad2c4d" />
      {ticks.map((t) => <line key={t} x1={t * 10} x2={t * 10} y1="34" y2={t % 5 === 0 ? 44 : 39} stroke="#8f93c4" />)}
      {[0, 10, 20, 30, 36, 40].map((t) => <text key={t} x={t * 10} y="60" fill="#cfd2ee" fontSize="11" textAnchor="middle" fontFamily="Montserrat">{t}</text>)}
    </svg>
  );
}
