import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SEMESTERS } from '@shared/engine.js';
import { api } from '../lib/api.js';
import { useApp, useLoad } from '../lib/app.jsx';
import { fmt, dateFmt, daysLeft } from '../lib/format.js';
import { Icon } from '../lib/icons.jsx';
import { PageHead } from '../components/Layout.jsx';
import { CreditRuler, StatusTrack, StatusPill, DeadlineTag, Loading, SummaryTables, FeedbackItem, Timeline, Modal, ConfirmModal } from '../components/ui.jsx';
import { ActivityTable, ActivityModal } from '../components/Activities.jsx';

/* ===================== Dashboard ===================== */
export function LecturerDashboard() {
  const { user, ay, catLabel } = useApp();
  const year = useLoad(() => api.get(`/lecturer/year?ay=${ay}`), [ay]);
  const fb = useLoad(() => api.get('/lecturer/feedback'), []);
  if (!year.data) return <Loading error={year.error} />;
  const y = year.data;
  const { total, teaching } = y.summary.indicators;
  const over = y.summary.byCategory.filter((c) => c.status.startsWith('OVER'));

  // the open semester that still needs submitting, nearest deadline first
  const due = y.semesters
    .filter((s) => s.period && new Date(s.period.opens_on + 'T00:00:00') <= new Date() && ['not_started', 'draft', 'returned'].includes(s.status))
    .sort((a, b) => a.period.deadline.localeCompare(b.period.deadline))[0];
  const returned = y.semesters.filter((s) => s.status === 'returned');

  return (
    <>
      <PageHead title={`Hi, ${user.name.split(' ')[0]}`} lede={`${ay} · ${user.study_program || 'No study program set'} · ${user.position_title || 'Lecturer'}`}>
        <Link className="btn btn-primary" to={`/my-ewmp${due ? `?semester=${due.semester}` : ''}`}><Icon name="plus" size={16} /> Add activities</Link>
      </PageHead>

      <div className="stack">
        {returned.map((s) => <ReturnedBanner key={s.semester} s={s} />)}
        {due && <DueBanner s={due} />}

        <section className="panel panel-pad"><CreditRuler byStage={y.byStage} indicator={total} /></section>

        <div className="grid grid-3">
          <div className="panel stat">
            <div className="stat-label">Still needed this year</div>
            <div className="stat-val">{total.remaining > 0 ? fmt(total.remaining) : '0'}</div>
            <div className="small muted">{total.remaining > 0 ? `credits to reach the ${total.min}-credit minimum` : total.value > total.max ? `You are ${fmt(total.value - total.max)} over the ${total.max} maximum` : 'Minimum reached'}</div>
          </div>
          <div className="panel stat">
            <div className="stat-label">Teaching load (Teaching + Structural)</div>
            <div className="stat-val">{fmt(teaching.value)}<span className="muted" style={{ fontSize: 18 }}> / {teaching.min}</span></div>
            <div className="meter"><div style={{ width: `${Math.min(100, (teaching.value / teaching.min) * 100)}%` }} /></div>
            <div className="small muted" style={{ marginTop: 6 }}>{teaching.met ? 'Requirement met' : `${fmt(teaching.remaining)} more needed`}</div>
          </div>
          <div className="panel stat">
            <div className="stat-label">Category caps per semester</div>
            <div className="stat-val">{over.length ? over.length : 'All OK'}</div>
            <div className="small muted">{over.length ? `Over the cap: ${over.map((o) => catLabel(o.category)).join(', ')}` : 'No category is above its semester maximum'}</div>
          </div>
        </div>

        <section className="panel">
          <div className="panel-head"><h2>Approval progress</h2><span className="right small muted">Draft → Head of Faculty → Admin</span></div>
          {y.semesters.map((s) => (
            <div className="sem-row" key={s.semester}>
              <div>
                <div style={{ fontWeight: 700, fontFamily: 'var(--font-display)', fontSize: 17 }}>{s.semester}</div>
                <DeadlineTag period={s.period} status={s.status} />
              </div>
              <StatusTrack s={s} />
              <div style={{ textAlign: 'right' }}>
                <div className="num" style={{ fontWeight: 800, fontSize: 20 }}>{fmt(s.credits)}</div>
                <Link className="small" to={`/my-ewmp?semester=${s.semester}`}>Open</Link>
              </div>
            </div>
          ))}
        </section>

        <section className="panel">
          <div className="panel-head"><h2>Feedback for your next semester</h2><Link className="right small" to="/feedback">See all</Link></div>
          <div className="panel-pad">
            {fb.data?.length ? fb.data.slice(0, 2).map((f) => <FeedbackItem key={f.id} f={f} />)
              : <p className="muted">When your Head of Faculty or the Admin finishes reviewing a semester, their advice for the next one appears here.</p>}
          </div>
        </section>
      </div>
    </>
  );
}

function DueBanner({ s }) {
  const d = daysLeft(s.period.deadline);
  const overdue = d < 0;
  return (
    <div className={`banner ${overdue || d <= 3 ? 'bad' : 'warn'}`} role="alert">
      <Icon name="clock" size={22} />
      <div className="grow">
        <b>{overdue ? `${s.semester} EWMP is ${-d} day${d === -1 ? '' : 's'} overdue` : `${s.semester} EWMP is due ${d === 0 ? 'today' : `in ${d} day${d === 1 ? '' : 's'}`}`}</b>
        <div className="small">Deadline {dateFmt(s.period.deadline)} · {s.activity_count} activit{s.activity_count === 1 ? 'y' : 'ies'} ({fmt(s.credits)} credits) not submitted yet.</div>
      </div>
      <Link className="btn btn-primary" to={`/my-ewmp?semester=${s.semester}`}>Finish and submit</Link>
    </div>
  );
}

function ReturnedBanner({ s }) {
  return (
    <div className="banner bad" role="alert">
      <Icon name="flag" size={20} />
      <div className="grow"><b>{s.semester} was returned by the {s.returned_by === 'admin' ? 'Admin' : 'Head of Faculty'}</b><div className="small">Open the form to read the comments, fix the flagged rows and submit again.</div></div>
      <Link className="btn" to={`/my-ewmp?semester=${s.semester}`}>Review comments</Link>
    </div>
  );
}

/* ===================== My EWMP form ===================== */
export function MyEwmp() {
  const { ay, toast } = useApp();
  const [params, setParams] = useSearchParams();
  const semester = SEMESTERS.includes(params.get('semester')) ? params.get('semester') : 'Fall';
  const sub = useLoad(() => api.get(`/lecturer/submission?ay=${ay}&semester=${semester}`), [ay, semester]);
  const [modal, setModal] = useState(null); // {initial?}
  const [confirm, setConfirm] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const d = sub.data;
  const editable = d && ['draft', 'returned'].includes(d.status);

  const save = async (body) => {
    const r = modal.initial
      ? await api.put(`/lecturer/activities/${modal.initial.id}`, body)
      : await api.post(`/lecturer/submission/${d.id}/activities`, body);
    sub.setData(r); setModal(null);
    toast(modal.initial ? 'Activity updated' : 'Activity added');
  };
  const [toDelete, setToDelete] = useState(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const del = async () => {
    setBusy(true);
    try { sub.setData(await api.del(`/lecturer/activities/${toDelete.id}`)); toast('Activity deleted'); } catch (e) { toast(e.message, 'bad'); }
    setToDelete(null); setBusy(false);
  };
  const withdraw = async () => {
    setBusy(true);
    try { sub.setData(await api.post(`/lecturer/submission/${d.id}/withdraw`)); toast('Form withdrawn. You can edit it again.'); }
    catch (e) { toast(e.message, 'bad'); sub.reload?.(); }
    setWithdrawing(false); setBusy(false);
  };
  const submit = async () => {
    setBusy(true);
    try { sub.setData(await api.post(`/lecturer/submission/${d.id}/submit`, { note })); setConfirm(false); setNote(''); toast('Submitted to your Head of Faculty'); }
    catch (e) { toast(e.message, 'bad'); }
    setBusy(false);
  };

  return (
    <>
      <PageHead title="My EWMP form" lede="Add every activity you did this semester. Credits are calculated with the official EWMP rules as you type.">
        {editable && <button className="btn btn-primary" onClick={() => setModal({})}><Icon name="plus" size={16} /> Add activity</button>}
      </PageHead>

      <div className="tabs" role="tablist">
        {SEMESTERS.map((s) => (
          <button key={s} role="tab" aria-selected={s === semester} className={s === semester ? 'on' : ''} onClick={() => setParams({ semester: s })}>{s}</button>
        ))}
      </div>

      {!d ? <Loading error={sub.error} /> : (
        <div className="grid grid-main">
          <div className="stack">
            {d.status === 'returned' && (
              <div className="banner bad">
                <Icon name="flag" size={20} />
                <div className="grow">
                  <b>Returned by the {d.returned_by === 'admin' ? 'Admin' : 'Head of Faculty'}</b>
                  <div className="small">“{d.returned_by === 'admin' ? d.admin_comment : d.head_comment}”</div>
                </div>
              </div>
            )}
            <section className="panel">
              <div className="panel-head">
                <h2>{semester} {d.academic_year}</h2>
                <StatusPill status={d.status} returnedBy={d.returned_by} />
                <div className="right"><span className="small muted">Total</span><b className="num" style={{ fontSize: 20 }}>{fmt(d.total)}</b></div>
              </div>
              {d.activities.length === 0 ? (
                <div className="empty">
                  <h3>No activities yet</h3>
                  <p>Start with your courses, then add research, service and any structural roles.</p>
                  {editable && <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => setModal({})}><Icon name="plus" size={16} /> Add your first activity</button>}
                </div>
              ) : (
                <ActivityTable activities={d.activities} editable={editable} onEdit={(a) => setModal({ initial: a })} onDelete={setToDelete} />
              )}
            </section>
          </div>

          <aside className="stack">
            <section className="panel panel-pad">
              <h3 style={{ marginBottom: 14 }}>Status</h3>
              <StatusTrack s={d} />
              <div style={{ marginTop: 18 }} className="small">
                {d.period && <p>Deadline <b>{dateFmt(d.period.deadline)}</b> <DeadlineTag period={d.period} status={d.status} /></p>}
              </div>
              {editable && (
                <div style={{ marginTop: 16 }}>
                  {d.needFix > 0 && <p className="small" style={{ color: 'var(--danger)', marginBottom: 8 }}>{d.needFix} row{d.needFix > 1 ? 's need' : ' needs'} more information before you can submit.</p>}
                  <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={!d.activities.length || d.needFix > 0} onClick={() => setConfirm(true)}>
                    <Icon name="send" size={16} /> {d.status === 'returned' ? 'Resubmit for review' : 'Submit for review'}
                  </button>
                </div>
              )}
              {d.status === 'submitted' && (
                <div style={{ marginTop: 16 }}>
                  <p className="small muted" style={{ marginBottom: 10 }}>Waiting for your Head of Faculty. Spotted a mistake? You can take the form back to edit it until the review starts.</p>
                  <button className="btn" style={{ width: '100%', justifyContent: 'center' }} onClick={() => setWithdrawing(true)}><Icon name="undo" size={16} /> Withdraw to edit</button>
                </div>
              )}
              {d.status === 'head_approved' && <div className="locked-note"><Icon name="clock" size={16} /><span>Approved by your Head of Faculty and waiting for the Admin. If something needs to change, ask your Head of Faculty or the Admin to return the form.</span></div>}
              {d.status === 'final_approved' && <div className="locked-note"><Icon name="check" size={16} /><span>Final approved. These credits are locked. If you find a mistake, ask the Admin to reopen the form.</span></div>}
            </section>
            <section className="panel panel-pad">
              <h3 style={{ marginBottom: 12 }}>History</h3>
              <Timeline history={d.history} />
            </section>
            {d.feedback.length > 0 && (
              <section className="panel panel-pad">
                <h3 style={{ marginBottom: 12 }}>Feedback</h3>
                {d.feedback.map((f) => <FeedbackItem key={f.id} f={f} />)}
              </section>
            )}
          </aside>
        </div>
      )}

      {modal && <ActivityModal initial={modal.initial} semester={semester} onClose={() => setModal(null)} onSave={save} />}
      {toDelete && (
        <ConfirmModal title="Delete this activity?" confirmLabel="Delete activity" danger busy={busy} onConfirm={del} onClose={() => setToDelete(null)}>
          <p><b>{toDelete.sub_category}</b>{toDelete.description ? ` (${toDelete.description})` : ''} and its {fmt(toDelete.credit_final)} credits will be removed from this form.</p>
        </ConfirmModal>
      )}
      {withdrawing && (
        <ConfirmModal title={`Withdraw ${semester} ${d.academic_year}?`} confirmLabel="Withdraw form" busy={busy} onConfirm={withdraw} onClose={() => setWithdrawing(false)}>
          <p>The form goes back to draft so you can edit it. Your Head of Faculty will not review it until you submit it again.</p>
        </ConfirmModal>
      )}
      {confirm && (
        <Modal title={`Submit ${semester} ${d.academic_year}?`} onClose={() => setConfirm(false)} width={520}
          footer={<><button className="btn" onClick={() => setConfirm(false)}>Keep editing</button><button className="btn btn-primary" disabled={busy} onClick={submit}>Submit {fmt(d.total)} credits</button></>}>
          <p>Your Head of Faculty will review {d.activities.length} activit{d.activities.length === 1 ? 'y' : 'ies'}. You can withdraw the form to edit it until the review starts.</p>
          <div className="field" style={{ marginTop: 14 }}>
            <label htmlFor="note">Note for the reviewer (optional)</label>
            <textarea id="note" className="textarea" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything they should know?" />
          </div>
        </Modal>
      )}
    </>
  );
}

/* ===================== Annual summary ===================== */
export function LecturerSummary() {
  const { ay, user } = useApp();
  const year = useLoad(() => api.get(`/lecturer/year?ay=${ay}`), [ay]);
  return (
    <>
      <PageHead title="Annual summary" lede={`${user.name} · NIK ${user.nik || '—'} · ${user.study_program || ''} · ${ay}. Calculated automatically from every activity you entered, like the Summary sheet.`} />
      {year.data ? <SummaryTables summary={year.data.summary} /> : <Loading error={year.error} />}
    </>
  );
}

/* ===================== Feedback ===================== */
export function LecturerFeedback() {
  const fb = useLoad(() => api.get('/lecturer/feedback'), []);
  const groups = {};
  (fb.data || []).forEach((f) => { const k = `${f.semester} ${f.academic_year}`; (groups[k] ||= []).push(f); });
  return (
    <>
      <PageHead title="Feedback" lede="Advice from your Head of Faculty and the Admin after each semester is final approved." />
      {!fb.data ? <Loading error={fb.error} /> : fb.data.length === 0 ? (
        <div className="panel empty"><h3>No feedback yet</h3><p>Feedback opens once a semester is final approved.</p></div>
      ) : (
        <div className="stack">
          {Object.entries(groups).map(([k, items]) => (
            <section className="panel" key={k}>
              <div className="panel-head"><h2>After {k}</h2></div>
              <div className="panel-pad">{items.map((f) => <FeedbackItem key={f.id} f={f} />)}</div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
