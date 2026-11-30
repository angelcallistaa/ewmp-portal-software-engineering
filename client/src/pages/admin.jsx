import { useState } from 'react';
import { RULE_CODES, RULE_CODE_FORMULAS, SEMESTERS } from '@shared/engine.js';
import { api } from '../lib/api.js';
import { useApp, useLoad } from '../lib/app.jsx';
import { fmt, dateFmt, daysLeft, ROLE_TEXT } from '../lib/format.js';
import { Icon } from '../lib/icons.jsx';
import { PageHead } from '../components/Layout.jsx';
import { Loading, Modal, NumberInput, PasswordInput, numberProblem } from '../components/ui.jsx';

/* ===================== Points & rules ===================== */
export function RulesPage() {
  const { meta, loadMeta, toast } = useApp();
  const rules = useLoad(() => api.get('/admin/rules'), []);
  const [cat, setCat] = useState(meta.categories[0].name);
  const [edit, setEdit] = useState(null);
  const category = meta.categories.find((c) => c.name === cat);
  const [cap, setCap] = useState({});
  const capVal = cap[cat] ?? { max_per_semester: category.max_per_semester, legacy_group: category.legacy_group };

  const capErr = numberProblem(capVal.max_per_semester, { label: 'Max credits', max: 100, required: true });
  const saveCap = async () => {
    try { await api.put(`/admin/categories/${cat}`, capVal); await loadMeta(); toast(`${category.label} cap saved`); }
    catch (e) { toast(e.message, 'bad'); }
  };
  const list = (rules.data || []).filter((r) => r.category === cat);

  return (
    <>
      <PageHead title="Points & rules" lede="The credit values behind every calculation (Master_Rules and Master_Category). Changes apply right away to draft and returned forms; forms already under review keep the credits they were submitted with.">
        <button className="btn btn-primary" onClick={() => setEdit({ category: cat, rule_code: 'FIXED', base_credit: 0, divisor: 0, default_capacity: 0, max_credit_row: 0, active: 1, required_input: 'Qty', sub_category: '', formula_description: '' })}><Icon name="plus" size={16} /> Add activity</button>
      </PageHead>

      <div className="tabs" role="tablist">
        {meta.categories.map((c) => <button key={c.name} className={c.name === cat ? 'on' : ''} onClick={() => setCat(c.name)}>{c.label}</button>)}
      </div>

      <div className="stack">
        <section className="panel panel-pad">
          <div className="row" style={{ alignItems: 'flex-end', gap: 16 }}>
            <div className="field" style={{ width: 200 }}><label htmlFor="mps">Max credits per semester</label>
              <NumberInput id="mps" min={0} max={100} step="0.25" value={capVal.max_per_semester} error={capErr} onChange={(e) => setCap({ ...cap, [cat]: { ...capVal, max_per_semester: e.target.value } })} /></div>
            <div className="field" style={{ width: 240 }}><label htmlFor="lg">Legacy group</label>
              <input id="lg" className="input" maxLength={60} value={capVal.legacy_group} onChange={(e) => setCap({ ...cap, [cat]: { ...capVal, legacy_group: e.target.value } })} /></div>
            <button className="btn" onClick={saveCap} disabled={!!capErr}>Save category</button>
            <p className="small muted" style={{ flex: 1, minWidth: 220 }}>The Summary marks a category “Over the cap” when any single semester goes above this number.</p>
          </div>
        </section>

        <section className="panel">
          {!rules.data ? <Loading error={rules.error} /> : (
            <div className="table-wrap"><table className="t">
              <thead><tr><th>Activity</th><th>Rule</th><th className="r">Base</th><th className="r">Divisor</th><th className="r">Std. capacity</th><th className="r">Max / row</th><th>Lecturer enters</th><th /></tr></thead>
              <tbody>{list.map((r) => (
                <tr key={r.id} style={{ opacity: r.active ? 1 : 0.5 }}>
                  <td style={{ minWidth: 220 }}><b>{r.sub_category}</b><div className="small muted">{r.formula_description}</div>
                    {r.note && <div className="small" style={{ color: '#8a5a07' }}>Note: {r.note}</div>}
                    {!r.active && <span className="tag">Hidden</span>}</td>
                  <td><span className="tag">{r.rule_code}</span></td>
                  <td className="r num">{fmt(r.base_credit, 3)}</td><td className="r num">{fmt(r.divisor)}</td>
                  <td className="r num">{fmt(r.default_capacity)}</td><td className="r num">{r.max_credit_row ? fmt(r.max_credit_row) : <span className="muted">no cap</span>}</td>
                  <td className="small">{r.required_input}</td>
                  <td className="r"><button className="icon-btn" onClick={() => setEdit(r)} aria-label={`Edit ${r.sub_category}`}><Icon name="edit" size={16} /></button></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
      </div>

      {edit && <RuleModal rule={edit} onClose={() => setEdit(null)} onSaved={async (msg) => { setEdit(null); await rules.reload(); await loadMeta(); toast(msg); }} />}
    </>
  );
}

function RuleModal({ rule, onClose, onSaved }) {
  const { catLabel } = useApp();
  const [f, setF] = useState({ ...rule, note: rule.note || '' });
  const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target.checked ? 1 : 0) : e.target.value });
  const save = async () => {
    setErr(null);
    try {
      if (rule.id) {
        const r = await api.put(`/admin/rules/${rule.id}`, f);
        onSaved(`Saved. ${r.recalculated} draft activit${r.recalculated === 1 ? 'y' : 'ies'} recalculated.`);
      } else { await api.post('/admin/rules', f); onSaved('Activity added'); }
    } catch (e) { setErr(e.message); }
  };
  const RULE_MAX = { base_credit: 100, divisor: 1000, default_capacity: 1000, max_credit_row: 100 };
  const problems = Object.fromEntries(Object.entries({ base_credit: 'Base credit', divisor: 'Divisor', default_capacity: 'Standard capacity', max_credit_row: 'Max credit per row' })
    .map(([k, label]) => [k, numberProblem(f[k], { label, max: RULE_MAX[k], required: true })]).filter(([, v]) => v));
  if (!String(f.sub_category || '').trim()) problems.sub_category = 'Activity name is required.';
  const invalid = Object.keys(problems).length > 0;
  const num = (k, label, hint) => (
    <div className="field"><label htmlFor={k}>{label}</label><NumberInput id={k} min={0} max={RULE_MAX[k]} value={f[k]} onChange={set(k)} error={problems[k]} />{hint && !problems[k] && <span className="hint">{hint} · max {RULE_MAX[k]}</span>}</div>
  );
  return (
    <Modal title={rule.id ? 'Edit points' : `New activity · ${catLabel(rule.category)}`} onClose={onClose}
      footer={<>{err && <span className="small" style={{ color: 'var(--danger)', marginRight: 'auto' }}>{err}</span>}<button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={invalid}>Save</button></>}>
      <div className="form-grid">
        <div className="field full"><label htmlFor="sc">Activity name</label><input id="sc" className={`input ${problems.sub_category ? 'invalid' : ''}`} maxLength={150} value={f.sub_category} onChange={set('sub_category')} />
          {problems.sub_category && <span className="field-error">{problems.sub_category}</span>}</div>
        <div className="field"><label htmlFor="rc">Rule code</label>
          <select id="rc" className="select" value={f.rule_code} onChange={set('rule_code')}>{RULE_CODES.map((c) => <option key={c}>{c}</option>)}</select>
          <span className="hint">{RULE_CODE_FORMULAS[f.rule_code]}</span></div>
        {num('base_credit', 'Base credit', 'Used by FIXED')}
        {num('divisor', 'Divisor', 'Used by STUDENT_DIV and ADVISOR12')}
        {num('default_capacity', 'Standard class capacity', 'Used by COURSE (0 = no overload factor)')}
        {num('max_credit_row', 'Max credit per row', '0 means no cap')}
        <div className="field"><label htmlFor="ri">Lecturer enters</label><input id="ri" className="input" maxLength={100} value={f.required_input} onChange={set('required_input')} />
          <span className="hint">For FIXED: mention Qty, Progress and/or Role to show those fields. “-” for none.</span></div>
        <div className="field full"><label htmlFor="fd">Explanation shown to lecturers</label><input id="fd" className="input" maxLength={300} value={f.formula_description} onChange={set('formula_description')} /></div>
        <div className="field full"><label htmlFor="nt">Internal note</label><input id="nt" className="input" maxLength={300} value={f.note} onChange={set('note')} /></div>
        <label className="row full small"><input type="checkbox" checked={!!f.active} onChange={set('active')} /> Lecturers can choose this activity</label>
      </div>
    </Modal>
  );
}

/* ===================== Deadlines & targets ===================== */
export function DeadlinesPage() {
  const { meta, loadMeta, toast } = useApp();
  const [s, setS] = useState({ ...meta.settings });
  const [newAy, setNewAy] = useState('');
  const ays = [...new Set([...meta.academic_years, ...(/^AY\d{4}$/.test(newAy) ? [newAy] : [])])].sort().reverse();
  const [drafts, setDrafts] = useState({});
  const key = (ay, sem) => `${ay}|${sem}`;
  const val = (ay, sem) => drafts[key(ay, sem)] ?? meta.periods.find((p) => p.academic_year === ay && p.semester === sem) ?? { opens_on: '', deadline: '' };

  const saveSettings = async () => {
    try { await api.put('/admin/settings', s); await loadMeta(); toast('Targets saved — draft forms recalculated'); } catch (e) { toast(e.message, 'bad'); }
  };
  const savePeriod = async (ay, sem) => {
    const v = val(ay, sem);
    try { await api.put('/admin/periods', { academic_year: ay, semester: sem, opens_on: v.opens_on, deadline: v.deadline }); await loadMeta(); toast(`${sem} ${ay} saved · lecturers notified`); }
    catch (e) { toast(e.message, 'bad'); }
  };
  const set = (k) => (e) => setS({ ...s, [k]: e.target.value });
  const sErr = {
    annual_min: numberProblem(s.annual_min, { label: 'Minimum credits', max: 200, required: true }),
    annual_max: numberProblem(s.annual_max, { label: 'Maximum credits', max: 200, required: true }),
    teaching_min: numberProblem(s.teaching_min, { label: 'Minimum teaching credits', max: 200, required: true }),
    remedial_min_students: numberProblem(s.remedial_min_students, { label: 'Minimum students', max: 1000, integer: true, required: true }),
  };
  if (!sErr.annual_min && !sErr.annual_max && Number(s.annual_min) > Number(s.annual_max)) sErr.annual_min = 'The minimum cannot be higher than the maximum.';
  if (!sErr.teaching_min && !sErr.annual_max && Number(s.teaching_min) > Number(s.annual_max)) sErr.teaching_min = 'Cannot be higher than the maximum credits per year.';
  if (!/^AY\d{4}$/.test(String(s.active_academic_year))) sErr.active_academic_year = 'Use the format AY2627.';
  const dayList = String(s.reminder_days).replace(/\s/g, '').split(',');
  if (!dayList.every((x) => /^\d{1,3}$/.test(x) && Number(x) >= 1 && Number(x) <= 60) || dayList.length > 10) sErr.reminder_days = 'Use up to 10 whole numbers between 1 and 60, separated by commas.';
  const settingsInvalid = Object.values(sErr).some(Boolean);

  return (
    <>
      <PageHead title="Deadlines & targets" lede="Set when each semester’s form opens and closes, and the yearly credit targets from SK E.3, E.4 and E.7.1." />
      <div className="stack">
        <section className="panel">
          <div className="panel-head"><h2>Targets</h2><div className="right"><button className="btn btn-primary" onClick={saveSettings} disabled={settingsInvalid}>Save targets</button></div></div>
          <div className="panel-pad form-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
            <div className="field"><label htmlFor="amin">Minimum credits per year</label><NumberInput id="amin" min={0} max={200} value={s.annual_min} onChange={set('annual_min')} error={sErr.annual_min} /></div>
            <div className="field"><label htmlFor="amax">Maximum credits per year</label><NumberInput id="amax" min={0} max={200} value={s.annual_max} onChange={set('annual_max')} error={sErr.annual_max} /></div>
            <div className="field"><label htmlFor="tmin">Minimum teaching credits per year</label><NumberInput id="tmin" min={0} max={200} value={s.teaching_min} onChange={set('teaching_min')} error={sErr.teaching_min} /></div>
            <div className="field"><label htmlFor="rms">Remedial: minimum students</label><NumberInput id="rms" min={0} max={1000} integer value={s.remedial_min_students} onChange={set('remedial_min_students')} error={sErr.remedial_min_students} /></div>
            <div className="field"><label htmlFor="aay">Current academic year</label><input id="aay" className={`input ${sErr.active_academic_year ? 'invalid' : ''}`} maxLength={6} value={s.active_academic_year} onChange={(e) => setS({ ...s, active_academic_year: e.target.value.toUpperCase() })} />{sErr.active_academic_year ? <span className="field-error">{sErr.active_academic_year}</span> : <span className="hint">Format AY2627</span>}</div>
            <div className="field"><label htmlFor="rd">Remind lecturers (days before deadline)</label><input id="rd" className={`input ${sErr.reminder_days ? 'invalid' : ''}`} maxLength={40} value={s.reminder_days} onChange={set('reminder_days')} />{sErr.reminder_days ? <span className="field-error">{sErr.reminder_days}</span> : <span className="hint">Comma separated, e.g. 7,3,1. Overdue reminders are sent automatically.</span>}</div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head"><h2>Submission windows</h2>
            <div className="right row">
              <input className="input" style={{ width: 120 }} placeholder="AY2728" maxLength={6} value={newAy} onChange={(e) => setNewAy(e.target.value.toUpperCase())} aria-label="New academic year" />
              <span className="small muted">add a year</span>
            </div>
          </div>
          <div className="table-wrap"><table className="t">
            <thead><tr><th>Academic year</th><th>Semester</th><th>Form opens</th><th>Deadline</th><th>Status</th><th /></tr></thead>
            <tbody>{ays.flatMap((ay) => SEMESTERS.map((sem) => {
              const v = val(ay, sem);
              const d = v.deadline ? daysLeft(v.deadline) : null;
              const upd = (k) => (e) => setDrafts({ ...drafts, [key(ay, sem)]: { ...v, [k]: e.target.value } });
              return (
                <tr key={key(ay, sem)}>
                  <td>{ay}</td><td>{sem}</td>
                  <td><input className="input" type="date" value={v.opens_on} onChange={upd('opens_on')} aria-label={`${sem} ${ay} opens`} /></td>
                  <td><input className="input" type="date" value={v.deadline} onChange={upd('deadline')} aria-label={`${sem} ${ay} deadline`} /></td>
                  <td className="small">{d === null ? <span className="muted">Not set</span> : d < 0 ? 'Closed' : v.opens_on > new Date().toISOString().slice(0, 10) ? `Opens ${dateFmt(v.opens_on)}` : <span className={`tag ${d <= 7 ? 'warn' : 'ok'}`}>Open · {d} day{d === 1 ? '' : 's'} left</span>}</td>
                  <td className="r"><button className="btn btn-sm" disabled={!drafts[key(ay, sem)]} onClick={() => savePeriod(ay, sem)}>Save</button></td>
                </tr>
              );
            }))}</tbody>
          </table></div>
        </section>
      </div>
    </>
  );
}

/* ===================== Users ===================== */
export function UsersPage() {
  const { toast } = useApp();
  const users = useLoad(() => api.get('/admin/users'), []);
  const [edit, setEdit] = useState(null);
  const [role, setRole] = useState('all');
  const list = (users.data || []).filter((u) => role === 'all' || u.role === role);
  return (
    <>
      <PageHead title="Users" lede="Create accounts for lecturers and Heads of Faculty. A Head of Faculty reviews every lecturer in the same faculty.">
        <button className="btn btn-primary" onClick={() => setEdit({ role: 'lecturer', active: 1 })}><Icon name="plus" size={16} /> Add user</button>
      </PageHead>
      <div className="seg" style={{ marginBottom: 16 }}>
        {['all', 'lecturer', 'head', 'admin'].map((r) => <button key={r} className={role === r ? 'on' : ''} onClick={() => setRole(r)}>{r === 'all' ? 'All' : ROLE_TEXT[r]}</button>)}
      </div>
      <section className="panel">
        {!users.data ? <Loading error={users.error} /> : (
          <div className="table-wrap"><table className="t">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Faculty / program</th><th>Status</th><th /></tr></thead>
            <tbody>{list.map((u) => (
              <tr key={u.id}>
                <td><b>{u.name}</b><div className="small muted">{u.position_title}{u.nik ? ` · NIK ${u.nik}` : ''}</div></td>
                <td className="small">{u.email}</td>
                <td>{ROLE_TEXT[u.role]}</td>
                <td className="small">{u.faculty_name}{u.study_program ? <div className="muted">{u.study_program}</div> : null}</td>
                <td>{u.active ? <span className="tag ok">Active</span> : <span className="tag">Deactivated</span>}</td>
                <td className="r"><button className="icon-btn" onClick={() => setEdit(u)} aria-label={`Edit ${u.name}`}><Icon name="edit" size={16} /></button></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
      {edit && <UserModal u={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); users.reload(); toast('User saved'); }} />}
    </>
  );
}

function UserModal({ u, onClose, onSaved }) {
  const { meta } = useApp();
  const [f, setF] = useState({ name: '', email: '', nik: '', position_title: '', study_program: '', supervisor_name: '', faculty_id: '', ...u, password: '' });
  const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target.checked ? 1 : 0) : e.target.value });
  const save = async () => {
    setErr(null);
    try { u.id ? await api.put(`/admin/users/${u.id}`, f) : await api.post('/admin/users', f); onSaved(); } catch (e) { setErr(e.message); }
  };
  return (
    <Modal title={u.id ? `Edit ${u.name}` : 'Add user'} onClose={onClose}
      footer={<>{err && <span className="small" style={{ color: 'var(--danger)', marginRight: 'auto' }}>{err}</span>}<button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>Save user</button></>}>
      <div className="form-grid">
        <div className="field"><label htmlFor="ur">Role</label>
          <select id="ur" className="select" value={f.role} onChange={set('role')}>{['lecturer', 'head', 'admin'].map((r) => <option key={r} value={r}>{ROLE_TEXT[r]}</option>)}</select></div>
        <div className="field"><label htmlFor="un">Full name</label><input id="un" className="input" maxLength={120} value={f.name} onChange={set('name')} /></div>
        <div className="field"><label htmlFor="ue">Email</label><input id="ue" className="input" type="email" maxLength={120} value={f.email} onChange={set('email')} /></div>
        <div className="field"><label htmlFor="up">{u.id ? 'New password (leave empty to keep)' : 'Password'}</label><PasswordInput id="up" autoComplete="new-password" value={f.password} onChange={set('password')} placeholder="At least 8 characters" invalid={!!f.password && f.password.length < 8} />
          {!!f.password && f.password.length < 8 && <span className="field-error">At least 8 characters.</span>}</div>
        <div className="field"><label htmlFor="uk">NIK</label><input id="uk" className="input" maxLength={120} value={f.nik || ''} onChange={set('nik')} /></div>
        <div className="field"><label htmlFor="ut">Position title</label><input id="ut" className="input" maxLength={120} value={f.position_title || ''} onChange={set('position_title')} /></div>
        {f.role === 'lecturer' ? (
          <>
            <div className="field"><label htmlFor="us">Study program</label>
              <select id="us" className="select" value={f.study_program || ''} onChange={set('study_program')}>
                <option value="">Choose…</option>{meta.study_programs.map((p) => <option key={p.name} value={p.name}>{p.name} ({p.faculty_name.replace('Faculty of ', '')})</option>)}
              </select><span className="hint">Faculty follows the study program</span></div>
            <div className="field"><label htmlFor="usv">Supervisor</label><input id="usv" className="input" maxLength={120} value={f.supervisor_name || ''} onChange={set('supervisor_name')} /></div>
          </>
        ) : f.role === 'head' ? (
          <div className="field"><label htmlFor="uf">Faculty</label>
            <select id="uf" className="select" value={f.faculty_id || ''} onChange={set('faculty_id')}>
              <option value="">Choose…</option>{meta.faculties.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select></div>
        ) : null}
        {u.id && <label className="row full small"><input type="checkbox" checked={!!f.active} onChange={set('active')} /> Account active (can sign in)</label>}
      </div>
    </Modal>
  );
}

/* ===================== Profile (everyone) ===================== */
export function ProfilePage() {
  const { user, setUser, meta, toast } = useApp();
  const [f, setF] = useState({ name: user.name, nik: user.nik || '', position_title: user.position_title || '', study_program: user.study_program || '', supervisor_name: user.supervisor_name || '' });
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const longEnough = pw.next.length >= 8;
  const different = pw.next !== pw.current;
  const matches = pw.next === pw.confirm;
  const pwOk = !!pw.current && longEnough && different && matches;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => { try { const r = await api.put('/auth/me', f); setUser(r.user); toast('Profile saved'); } catch (e) { toast(e.message, 'bad'); } };
  const savePw = async () => { try { await api.put('/auth/me/password', { current: pw.current, next: pw.next }); setPw({ current: '', next: '', confirm: '' }); toast('Password changed'); } catch (e) { toast(e.message, 'bad'); } };
  return (
    <>
      <PageHead title="Profile" lede={user.role === 'lecturer' ? 'These details appear at the top of your EWMP form (Name, NIK, Position, Study Program, Supervisor).' : `${ROLE_TEXT[user.role]}${user.faculty_name ? ` · ${user.faculty_name}` : ''}`} />
      <div className="grid grid-2">
        <section className="panel panel-pad">
          <h2 style={{ marginBottom: 16 }}>Your details</h2>
          <div className="form-grid">
            <div className="field full"><label htmlFor="pn">Name</label><input id="pn" className="input" maxLength={120} value={f.name} onChange={set('name')} /></div>
            <div className="field"><label htmlFor="pk">NIK</label><input id="pk" className="input" maxLength={120} value={f.nik} onChange={set('nik')} /></div>
            <div className="field"><label htmlFor="pt">Position title</label><input id="pt" className="input" maxLength={120} value={f.position_title} onChange={set('position_title')} /></div>
            {user.role === 'lecturer' && <>
              <div className="field"><label htmlFor="ps">Study program</label>
                <select id="ps" className="select" value={f.study_program} onChange={set('study_program')}>{meta.study_programs.map((p) => <option key={p.name}>{p.name}</option>)}</select></div>
              <div className="field"><label htmlFor="pv">Supervisor</label><input id="pv" className="input" maxLength={120} value={f.supervisor_name} onChange={set('supervisor_name')} /></div>
            </>}
            <div className="field full"><label>Email</label><input className="input" value={user.email} disabled /></div>
          </div>
          <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={save}>Save profile</button>
        </section>
        <section className="panel panel-pad">
          <h2 style={{ marginBottom: 16 }}>Change password</h2>
          <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); if (pwOk) savePw(); }}>
            <div className="field"><label htmlFor="pc">Current password</label><PasswordInput id="pc" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></div>
            <div className="field"><label htmlFor="pnw">New password</label><PasswordInput id="pnw" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} invalid={!!pw.next && (!longEnough || !different)} />
              <ul className="pw-rules">
                <li className={!pw.next ? '' : longEnough ? 'ok' : 'no'}><Icon name={pw.next && longEnough ? 'check' : 'x'} size={13} stroke={2.6} /> At least 8 characters</li>
                <li className={!pw.next || !pw.current ? '' : different ? 'ok' : 'no'}><Icon name={pw.next && pw.current && different ? 'check' : 'x'} size={13} stroke={2.6} /> Different from the current password</li>
              </ul></div>
            <div className="field"><label htmlFor="pcf">Confirm new password</label><PasswordInput id="pcf" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} invalid={!!pw.confirm && !matches} />
              {!!pw.confirm && !matches && <span className="field-error" role="alert">The two new passwords do not match.</span>}
              {!!pw.confirm && matches && <span className="hint" style={{ color: 'var(--success, #1f8a5b)' }}>Passwords match.</span>}</div>
            <button className="btn" style={{ marginTop: 4, alignSelf: 'flex-start' }} disabled={!pwOk}>Change password</button>
          </form>
        </section>
      </div>
    </>
  );
}
