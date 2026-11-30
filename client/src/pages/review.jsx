import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { SEMESTERS } from '@shared/engine.js';
import { api } from '../lib/api.js';
import { useApp, useLoad } from '../lib/app.jsx';
import { fmt, dateFmt, daysLeft, timeAgo } from '../lib/format.js';
import { Icon } from '../lib/icons.jsx';
import { PageHead } from '../components/Layout.jsx';
import { MiniBar, StatusPill, StatusTrack, Loading, Timeline, FeedbackItem, Modal, SummaryTables, CreditRuler, ConfirmModal, NumberInput, numberProblem } from '../components/ui.jsx';
import { ActivityTable } from '../components/Activities.jsx';

/* ===================== Overview (head: own faculty, admin: everyone) ===================== */
export function ReviewOverview() {
  const { user, ay, meta, toast } = useApp();
  const nav = useNavigate();
  const ls = useLoad(() => api.get(`/review/lecturers?ay=${ay}`), [ay]);
  const queue = useLoad(() => api.get('/review/queue'), []);
  const [filter, setFilter] = useState('all');
  const isAdmin = user.role === 'admin';

  const rows = ls.data || [];
  const today = new Date().toISOString().slice(0, 10);
  const openPeriods = meta.periods.filter((p) => p.academic_year === ay && p.opens_on <= today);
  const isLate = (l) => l.semesters.some((s) => {
    const p = openPeriods.find((x) => x.semester === s.semester);
    return p && daysLeft(p.deadline) < 0 && ['not_started', 'draft', 'returned'].includes(s.status);
  });
  const stats = {
    total: rows.length,
    met: rows.filter((l) => l.total.met).length,
    below: rows.filter((l) => !l.total.met).length,
    late: rows.filter(isLate).length,
  };
  const shown = rows.filter((l) => filter === 'all' || (filter === 'below' && !l.total.met) || (filter === 'met' && l.total.met) || (filter === 'late' && isLate(l)));

  const remind = async () => {
    try { const r = await api.post('/admin/reminders/run'); toast(r.sent ? `Sent ${r.sent} reminder${r.sent > 1 ? 's' : ''}` : 'Everyone has already been reminded for this window'); }
    catch (e) { toast(e.message, 'bad'); }
  };

  return (
    <>
      <PageHead title={isAdmin ? 'Overview' : user.faculty_name} lede={isAdmin ? `Every lecturer’s EWMP progress for ${ay}.` : `Progress of the lecturers in your faculty for ${ay}.`}>
        {isAdmin && <button className="btn" onClick={remind}><Icon name="bell" size={16} /> Send due reminders</button>}
        {isAdmin && <button className="btn" onClick={() => api.download(`/admin/export.csv?ay=${ay}`, `EWMP_${ay}_summary.csv`)}><Icon name="download" size={16} /> Export CSV</button>}
      </PageHead>

      <div className="stack">
        {queue.data?.length > 0 && (
          <div className="banner info">
            <Icon name="inbox" size={20} />
            <div className="grow"><b>{queue.data.length} form{queue.data.length > 1 ? 's are' : ' is'} waiting for your {isAdmin ? 'final approval' : 'review'}</b>
              <div className="small">Oldest submitted {timeAgo(queue.data[0].submitted_at)} by {queue.data[0].lecturer_name}.</div></div>
            <Link className="btn btn-primary" to="/review">Open queue</Link>
          </div>
        )}

        <div className="grid grid-4">
          {[['all', 'Lecturers', stats.total], ['met', `Inside ${meta.settings.annual_min}–${meta.settings.annual_max} target`, stats.met], ['below', 'Not yet in target', stats.below], ['late', 'Missed a deadline', stats.late]].map(([k, label, v]) => (
            <button key={k} className="panel stat" onClick={() => setFilter(k)} style={{ textAlign: 'left', cursor: 'pointer', outline: filter === k ? '2px solid var(--ink)' : undefined }}>
              <div className="stat-label">{label}</div><div className="stat-val" style={{ color: k === 'late' && v ? 'var(--danger)' : undefined }}>{v}</div>
            </button>
          ))}
        </div>

        <section className="panel">
          <div className="panel-head"><h2>Lecturers</h2><span className="right small muted">Bar = credits claimed this year, line = minimum</span></div>
          {!ls.data ? <Loading error={ls.error} /> : shown.length === 0 ? <div className="empty">No lecturers match this filter.</div> : (
            <div className="table-wrap">
              <table className="t">
                <thead><tr><th>Lecturer</th>{isAdmin && <th>Faculty</th>}<th>This year</th><th className="r">Credits</th>{SEMESTERS.map((s) => <th key={s}>{s}</th>)}</tr></thead>
                <tbody>
                  {shown.map((l) => (
                    <tr key={l.id} className="click" onClick={() => nav(`/lecturers/${l.id}`)}>
                      <td><b>{l.name}</b><div className="small muted">{l.study_program}</div></td>
                      {isAdmin && <td className="small">{l.faculty_name?.replace('Faculty of ', '')}</td>}
                      <td style={{ verticalAlign: 'middle' }}><MiniBar byStage={l.byStage} min={l.total.min} max={l.total.max} value={l.total.value} /></td>
                      <td className="r num"><b>{fmt(l.total.value)}</b>{!l.total.met && l.total.value > 0 && <div className="small muted">−{fmt(l.total.remaining)}</div>}</td>
                      {l.semesters.map((s) => <td key={s.semester}><StatusPill status={s.status} /></td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

/* ===================== Queue ===================== */
export function ReviewQueue() {
  const { user } = useApp();
  const nav = useNavigate();
  const queue = useLoad(() => api.get('/review/queue'), []);
  const isAdmin = user.role === 'admin';
  return (
    <>
      <PageHead title={isAdmin ? 'Final approvals' : 'Review queue'}
        lede={isAdmin ? 'Forms already approved by a Head of Faculty. Your approval locks the credits.' : 'Forms submitted by lecturers in your faculty. Approve to send them to the Admin, or return them with a comment.'} />
      <section className="panel">
        {!queue.data ? <Loading error={queue.error} /> : queue.data.length === 0 ? (
          <div className="empty"><h3>You’re all caught up</h3><p>New submissions will appear here and in your notifications.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>Lecturer</th><th>Semester</th><th className="r">Activities</th><th className="r">Credits</th><th>Submitted</th>{isAdmin && <th>Head approved</th>}<th /></tr></thead>
              <tbody>
                {queue.data.map((s) => (
                  <tr key={s.id} className="click" onClick={() => nav(`/review/${s.id}`)}>
                    <td><b>{s.lecturer_name}</b><div className="small muted">{s.study_program}{isAdmin ? ` · ${s.faculty_name?.replace('Faculty of ', '')}` : ''}</div></td>
                    <td>{s.semester} {s.academic_year}</td>
                    <td className="r num">{s.activity_count}</td>
                    <td className="r num"><b>{fmt(s.total)}</b></td>
                    <td className="small">{dateFmt(s.submitted_at)}{s.deadline && s.submitted_at?.slice(0, 10) > s.deadline && <span className="tag bad" style={{ marginLeft: 6 }}>Late</span>}</td>
                    {isAdmin && <td className="small">{dateFmt(s.head_reviewed_at)}</td>}
                    <td className="r"><span className="btn btn-sm">Review</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

/* ===================== Review one submission ===================== */
const nextPeriod = (sem, ay) => {
  if (sem === 'Fall') return `Spring ${ay}`;
  if (sem === 'Spring') return `Summer ${ay}`;
  const a = Number(ay.slice(2, 4)) + 1;
  return `Fall AY${String(a).padStart(2, '0')}${String(a + 1).padStart(2, '0')}`;
};

export function ReviewSubmission() {
  const { id } = useParams();
  const { user, meta, catLabel, toast } = useApp();
  const sub = useLoad(() => api.get(`/review/submissions/${id}`), [id]);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [flagging, setFlagging] = useState(null);
  const [backOpen, setBackOpen] = useState(false);
  const [backNote, setBackNote] = useState('');
  const d = sub.data;

  const caps = useMemo(() => {
    if (!d) return [];
    return meta.categories.map((c) => ({ ...c, sum: d.activities.filter((a) => a.category === c.name).reduce((t, a) => t + a.credit_final, 0) })).filter((c) => c.sum > 0);
  }, [d, meta]);

  if (!d) return <Loading error={sub.error} />;
  const mine = (user.role === 'head' && d.status === 'submitted') || (user.role === 'admin' && d.status === 'head_approved');
  const flagged = d.activities.filter((a) => a.review_flag).length;
  const myFeedback = d.feedback.find((f) => f.author_id === user.id);

  const act = async (kind) => {
    setBusy(true);
    try {
      sub.setData(await api.post(`/review/submissions/${d.id}/${kind}`, { comment }));
      setComment('');
      toast(kind === 'approve' ? (user.role === 'admin' ? 'Final approved' : 'Approved and sent to Admin') : 'Returned to the lecturer');
    } catch (e) { toast(e.message, 'bad'); }
    setBusy(false);
  };
  // After approval: a Head can take back their approval while the Admin has not acted; the Admin can reopen a final approved form.
  const canTakeBack = user.role === 'head' && d.status === 'head_approved';
  const canReopen = user.role === 'admin' && d.status === 'final_approved';
  const sendBack = async () => {
    setBusy(true);
    try {
      sub.setData(await api.post(`/review/submissions/${d.id}/${canReopen ? 'reopen' : 'return'}`, { comment: backNote }));
      setBackOpen(false); setBackNote('');
      toast(canReopen ? 'Form reopened and sent back to the lecturer' : 'Approval taken back. The form is with the lecturer again.');
    } catch (e) { toast(e.message, 'bad'); }
    setBusy(false);
  };
  const toggleFlag = async (a) => {
    if (a.review_flag) { sub.setData(await api.put(`/review/activities/${a.id}/flag`, { flagged: false })); return; }
    setFlagging({ a, note: '' });
  };

  return (
    <>
      <PageHead back={mine ? '/review' : `/lecturers/${d.lecturer_id}`} title={`${d.lecturer_name}`} lede={`${d.semester} ${d.academic_year} · ${d.study_program} · ${d.position_title || 'Lecturer'} · NIK ${d.nik || '—'}`}>
        <StatusPill status={d.status} returnedBy={d.returned_by} />
      </PageHead>

      <div className="grid grid-main">
        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>Activities</h2>
              <div className="right"><span className="small muted">Semester total</span><b className="num" style={{ fontSize: 20 }}>{fmt(d.total)}</b></div>
            </div>
            {d.activities.length ? <ActivityTable activities={d.activities} reviewer={mine} onFlag={toggleFlag} /> : <div className="empty">No activities.</div>}
          </section>
          <section className="panel">
            <div className="panel-head"><h2>Semester caps</h2><span className="right small muted">Max per semester (SK E.6)</span></div>
            <div className="panel-pad grid grid-2" style={{ gap: 14 }}>
              {caps.map((c) => (
                <div key={c.name}>
                  <div className="row small" style={{ justifyContent: 'space-between' }}><b>{catLabel(c.name)}</b><span className="num">{fmt(c.sum)} / {fmt(c.max_per_semester)}</span></div>
                  <div className={`meter ${c.sum > c.max_per_semester ? 'over' : ''}`}><div style={{ width: `${Math.min(100, (c.sum / c.max_per_semester) * 100)}%` }} /></div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="stack">
          {mine && (
            <section className="panel panel-pad">
              <h3>Your decision</h3>
              <p className="small muted" style={{ margin: '4px 0 12px' }}>
                {user.role === 'head' ? 'Approving sends this form to the Admin for final approval.' : 'Final approval locks these credits for the lecturer.'}
              </p>
              {flagged > 0 && <p className="small" style={{ color: 'var(--danger)', marginBottom: 10 }}>{flagged} flagged row{flagged > 1 ? 's' : ''} — return the form so the lecturer can fix {flagged > 1 ? 'them' : 'it'}.</p>}
              <textarea className="textarea" maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Comment for the lecturer (required when returning)" aria-label="Comment" />
              {!comment.trim() && <p className="small muted" style={{ marginTop: 6 }}>Write a comment to enable “Return for revision”.</p>}
              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn btn-primary" disabled={busy || flagged > 0} onClick={() => act('approve')}><Icon name="check" size={16} /> {user.role === 'admin' ? 'Final approve' : 'Approve'}</button>
                <button className="btn btn-danger" disabled={busy || !comment.trim()} onClick={() => act('return')}>Return for revision</button>
              </div>
            </section>
          )}
          {(canTakeBack || canReopen) && (
            <section className="panel panel-pad action-panel">
              <h3><Icon name="undo" size={17} /> {canReopen ? 'Found a mistake after approval?' : 'Changed your mind?'}</h3>
              <p className="small muted" style={{ margin: '6px 0 12px' }}>
                {canReopen
                  ? 'Reopen this form to send it back to the lecturer, for example when credits are incomplete. It will need both approvals again.'
                  : 'The Admin has not reviewed this form yet, so you can still take back your approval and return it to the lecturer.'}
              </p>
              <button className="btn btn-danger" onClick={() => setBackOpen(true)}>{canReopen ? 'Reopen for revision' : 'Return for revision'}</button>
            </section>
          )}
          <section className="panel panel-pad">
            <h3 style={{ marginBottom: 14 }}>Progress</h3>
            <StatusTrack s={d} />
            {d.period && <p className="small muted" style={{ marginTop: 14 }}>Deadline {dateFmt(d.period.deadline)}{d.submitted_at && d.submitted_at.slice(0, 10) > d.period.deadline ? ' · submitted late' : ''}</p>}
          </section>
          {d.status === 'final_approved' && (
            <FeedbackForm d={d} existing={myFeedback} onSaved={(r) => { sub.setData(r); toast('Feedback sent to the lecturer'); }} />
          )}
          {d.feedback.filter((f) => f.author_id !== user.id).length > 0 && (
            <section className="panel panel-pad">
              <h3 style={{ marginBottom: 12 }}>Other feedback</h3>
              {d.feedback.filter((f) => f.author_id !== user.id).map((f) => <FeedbackItem key={f.id} f={f} />)}
            </section>
          )}
          <section className="panel panel-pad"><h3 style={{ marginBottom: 12 }}>History</h3><Timeline history={d.history} /></section>
        </aside>
      </div>

      {backOpen && (
        <ConfirmModal title={canReopen ? `Reopen ${d.semester} ${d.academic_year}?` : `Return ${d.semester} ${d.academic_year}?`} danger busy={busy} disabled={!backNote.trim()}
          confirmLabel={canReopen ? 'Reopen and return to lecturer' : 'Return to lecturer'} onConfirm={sendBack} onClose={() => setBackOpen(false)}>
          <p style={{ marginBottom: 12 }}>
            {canReopen
              ? <>The {fmt(d.total)} credits of <b>{d.lecturer_name}</b> will no longer count as final. The lecturer can edit the form, and it must be approved by the Head of Faculty and by you again.</>
              : <>Your approval is removed and <b>{d.lecturer_name}</b> can edit the form again. It returns to your queue when it is resubmitted.</>}
          </p>
          <div className="field"><label htmlFor="bn">{canReopen ? 'Reason (the lecturer sees this)' : 'What needs to change? (the lecturer sees this)'}</label>
            <textarea id="bn" className="textarea" autoFocus maxLength={1000} value={backNote} onChange={(e) => setBackNote(e.target.value)} placeholder={canReopen ? 'e.g. The research activity is missing, so the credits are incomplete.' : 'e.g. Please add the second class.'} /></div>
        </ConfirmModal>
      )}
      {flagging && (
        <Modal title="Flag this activity" onClose={() => setFlagging(null)} width={480}
          footer={<><button className="btn" onClick={() => setFlagging(null)}>Cancel</button>
            <button className="btn btn-danger" disabled={!flagging.note.trim()} onClick={async () => {
              try { sub.setData(await api.put(`/review/activities/${flagging.a.id}/flag`, { flagged: true, note: flagging.note })); setFlagging(null); }
              catch (e) { toast(e.message, 'bad'); }
            }}>Flag activity</button></>}>
          <p style={{ marginBottom: 10 }}><b>{flagging.a.sub_category}</b> — {flagging.a.description}</p>
          <div className="field"><label htmlFor="fn">What needs to change?</label>
            <textarea id="fn" className="textarea" autoFocus maxLength={500} value={flagging.note} onChange={(e) => setFlagging({ ...flagging, note: e.target.value })} placeholder="e.g. Attach the SK for this committee" /></div>
        </Modal>
      )}
    </>
  );
}

function FeedbackForm({ d, existing, onSaved }) {
  const { meta } = useApp();
  const start = existing?.for_period || nextPeriod(d.semester, d.academic_year);
  const [sem0, ay0] = /^(Fall|Spring|Summer) (AY\d{4})$/.test(start) ? start.split(' ') : nextPeriod(d.semester, d.academic_year).split(' ');
  const [f, setF] = useState({
    strengths: existing?.strengths || '', improvements: existing?.improvements || '',
    focus_category: existing?.focus_category || '', target_credits: existing?.target_credits ?? '',
    sem: sem0, ay: ay0,
  });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  // this year, the next two, and whatever the feedback already points at
  const base = Number(d.academic_year.slice(2, 4));
  const ayOf = (a) => `AY${String(a % 100).padStart(2, '0')}${String((a + 1) % 100).padStart(2, '0')}`;
  const years = [...new Set([ayOf(base), ayOf(base + 1), ayOf(base + 2), ay0])].sort();
  const maxTarget = Number(meta.settings.annual_max) || 36;
  const targetErr = numberProblem(f.target_credits, { label: 'Target credits', max: maxTarget });
  const textErr = !f.strengths.trim() && !f.improvements.trim() ? 'Write at least one of the two boxes.' : null;
  const periodErr = !f.sem || !f.ay ? 'Choose the semester and the academic year.' : null;
  const save = async () => {
    setTried(true); setErr(null);
    if (targetErr || textErr || periodErr) return;
    setBusy(true);
    try {
      onSaved(await api.put(`/review/submissions/${d.id}/feedback`, { strengths: f.strengths, improvements: f.improvements, focus_category: f.focus_category, target_credits: f.target_credits, for_period: `${f.sem} ${f.ay}` }));
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <section className="panel panel-pad" style={{ borderColor: 'var(--primary)' }}>
      <h3>{existing ? 'Your feedback' : 'Feedback for the next semester'}</h3>
      <p className="small muted" style={{ margin: '4px 0 12px' }}>The lecturer sees this on their dashboard.</p>
      <div className="stack" style={{ gap: 12 }}>
        <div className="form-grid">
          <div className="field"><label htmlFor="fps">For semester *</label>
            <select id="fps" className={`select ${tried && !f.sem ? 'invalid' : ''}`} value={f.sem} onChange={set('sem')}>
              <option value="">Choose…</option>{SEMESTERS.map((s) => <option key={s}>{s}</option>)}
            </select></div>
          <div className="field"><label htmlFor="fpy">Academic year *</label>
            <select id="fpy" className={`select ${tried && !f.ay ? 'invalid' : ''}`} value={f.ay} onChange={set('ay')}>
              <option value="">Choose…</option>{years.map((y) => <option key={y}>{y}</option>)}
            </select></div>
          {tried && periodErr && <span className="field-error full" role="alert">{periodErr}</span>}
        </div>
        <div className="field"><label htmlFor="fs">What went well</label><textarea id="fs" className={`textarea ${tried && textErr ? 'invalid' : ''}`} maxLength={2000} value={f.strengths} onChange={set('strengths')} /></div>
        <div className="field"><label htmlFor="fi">What to focus on next</label><textarea id="fi" className={`textarea ${tried && textErr ? 'invalid' : ''}`} maxLength={2000} value={f.improvements} onChange={set('improvements')} />
          {tried && textErr && <span className="field-error" role="alert">{textErr}</span>}</div>
        <div className="form-grid">
          <div className="field"><label htmlFor="fc">Priority area</label>
            <select id="fc" className="select" value={f.focus_category} onChange={set('focus_category')}>
              <option value="">None</option>{meta.categories.map((c) => <option key={c.name} value={c.name}>{c.label}</option>)}
            </select></div>
          <div className="field"><label htmlFor="ft">Target credits</label>
            <NumberInput id="ft" min={0} max={maxTarget} step="0.25" value={f.target_credits} onChange={set('target_credits')} error={targetErr} />
            {!targetErr && <span className="hint">Optional · up to {maxTarget}</span>}</div>
        </div>
        {err && <div className="error-box">{err}</div>}
        <button className="btn btn-primary" onClick={save} disabled={busy}>{existing ? 'Update feedback' : 'Send feedback'}</button>
      </div>
    </section>
  );
}

/* ===================== One lecturer's year ===================== */
export function LecturerYearView() {
  const { id } = useParams();
  const { ay } = useApp();
  const nav = useNavigate();
  const y = useLoad(() => api.get(`/review/lecturers/${id}/year?ay=${ay}`), [id, ay]);
  if (!y.data) return <Loading error={y.error} />;
  const d = y.data;
  return (
    <>
      <PageHead back="/" title={d.lecturer.name} lede={`${d.lecturer.study_program} · ${d.lecturer.position_title || 'Lecturer'} · NIK ${d.lecturer.nik || '—'} · ${ay}`} />
      <div className="stack">
        <section className="panel panel-pad"><CreditRuler byStage={d.byStage} indicator={d.summary.indicators.total} /></section>
        <section className="panel">
          <div className="panel-head"><h2>Semesters</h2></div>
          {d.semesters.map((s) => (
            <div className="sem-row" key={s.semester}>
              <div><div style={{ fontWeight: 700, fontFamily: 'var(--font-display)', fontSize: 17 }}>{s.semester}</div><StatusPill status={s.status} returnedBy={s.returned_by} /></div>
              <StatusTrack s={s} />
              <div style={{ textAlign: 'right' }}>
                <div className="num" style={{ fontWeight: 800, fontSize: 20 }}>{fmt(s.credits)}</div>
                {s.submission_id && s.status !== 'not_started' && <button className="btn btn-sm" onClick={() => nav(`/review/${s.submission_id}`)}>Open</button>}
              </div>
            </div>
          ))}
        </section>
        <SummaryTables summary={d.summary} />
      </div>
    </>
  );
}

/* ===================== Feedback due ===================== */
export function FeedbackDue() {
  const nav = useNavigate();
  const list = useLoad(() => api.get('/review/feedback-due'), []);
  return (
    <>
      <PageHead title="Give feedback" lede="Semesters that are final approved and still waiting for your advice for the next semester." />
      <section className="panel">
        {!list.data ? <Loading error={list.error} /> : list.data.length === 0 ? (
          <div className="empty"><h3>No feedback waiting</h3><p>Once a form is final approved, it shows up here.</p></div>
        ) : (
          <div className="table-wrap"><table className="t">
            <thead><tr><th>Lecturer</th><th>Semester</th><th className="r">Credits</th><th>Final approved</th><th /></tr></thead>
            <tbody>{list.data.map((s) => (
              <tr key={s.id} className="click" onClick={() => nav(`/review/${s.id}`)}>
                <td><b>{s.lecturer_name}</b><div className="small muted">{s.study_program}</div></td>
                <td>{s.semester} {s.academic_year}</td><td className="r num">{fmt(s.total)}</td><td className="small">{dateFmt(s.admin_reviewed_at)}</td>
                <td className="r"><span className="btn btn-sm">Write feedback</span></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
