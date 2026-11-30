import { useEffect, useState } from 'react';
import { Icon } from '../lib/icons.jsx';
import { fmt, dateFmt, STATUS_TEXT, daysLeft, ROLE_TEXT } from '../lib/format.js';
import { useApp } from '../lib/app.jsx';

export const STAGES = [
  { key: 'final_approved', label: 'Final approved', color: 'var(--stage-final)' },
  { key: 'head_approved', label: 'Approved by Head', color: 'var(--stage-head)' },
  { key: 'submitted', label: 'Waiting for Head', color: 'var(--stage-submitted)' },
  { key: 'draft', label: 'Draft / not submitted', color: 'var(--stage-draft)' },
];

/**
 * The credit ruler: one horizontal scale showing where the lecturer's annual
 * credits sit against the 30–36 target band, split by approval stage.
 */
export function CreditRuler({ byStage, indicator }) {
  const { value, min, max } = indicator;
  const scaleMax = Math.max(max + 6, Math.ceil(value / 5) * 5 + 2);
  const x = (v) => `${Math.min(100, (v / scaleMax) * 100)}%`;
  const ticks = Array.from({ length: Math.floor(scaleMax) + 1 }, (_, i) => i);
  const status = value === 0 ? 'No activities yet'
    : value < min ? `${fmt(min - value)} credits to reach the minimum`
      : value > max ? `${fmt(value - max)} credits over the maximum`
        : 'Inside the target range';
  return (
    <div className="ruler">
      <div className="ruler-top">
        <span className="ruler-total">{fmt(value)}</span>
        <span className="ruler-of">of {min}–{max} credits this year</span>
        <div className="ruler-msg">
          <div style={{ fontWeight: 700, color: value > max ? 'var(--danger)' : value >= min ? 'var(--primary-ink)' : 'var(--ink)' }}>{status}</div>
          <div className="small muted">Approved so far: {fmt(byStage.final_approved)} credits</div>
        </div>
      </div>
      <div className="ruler-track" role="img" aria-label={`${fmt(value)} credits claimed. Target ${min} to ${max}. ${status}.`}>
        <div className="ruler-band" style={{ left: x(min), width: `calc(${x(max)} - ${x(min)})` }}>
          <span className="ruler-band-label" style={{ left: '50%' }}>Target</span>
        </div>
        <div className="ruler-bar">
          {STAGES.map((s) => <div key={s.key} className={`ruler-seg ${s.key}`} style={{ width: x(byStage[s.key] || 0) }} title={`${s.label}: ${fmt(byStage[s.key])}`} />)}
        </div>
        {value > 0 && <div className="ruler-pointer" style={{ left: `calc(${x(value)} - 1px)` }} />}
        <div className="ruler-ticks">
          {ticks.map((t) => {
            const key = t === min || t === max;
            const major = t % 5 === 0 || key;
            const crowded = !key && (Math.abs(t - min) < 3 || Math.abs(t - max) < 3);
            return (
              <div key={t}>
                <div className={`tick ${major ? 'major' : ''}`} style={{ left: x(t) }} />
                {major && !crowded && <span className="tick-label" style={{ left: x(t), fontWeight: t === min || t === max ? 700 : 400 }}>{t}</span>}
              </div>
            );
          })}
        </div>
      </div>
      <div className="legend">
        {STAGES.map((s) => (
          <span key={s.key}><i className={`ruler-seg ${s.key}`} style={{ background: s.key === 'draft' ? undefined : s.color }} />{s.label} <b className="num">{fmt(byStage[s.key] || 0)}</b></span>
        ))}
      </div>
    </div>
  );
}

export function MiniBar({ byStage, min, max, value }) {
  const scale = Math.max(max + 6, value + 2);
  return (
    <div className="mini" title={`${fmt(value)} / ${min}–${max}`}>
      {STAGES.map((s) => <div key={s.key} className={`ruler-seg ${s.key}`} style={{ width: `${((byStage[s.key] || 0) / scale) * 100}%` }} />)}
      <div className="mini-mark" style={{ left: `${(min / scale) * 100}%` }} />
    </div>
  );
}

export function StatusPill({ status, returnedBy }) {
  let text = STATUS_TEXT[status] || status;
  if (status === 'returned' && returnedBy) text = `Returned by ${returnedBy === 'head' ? 'Head' : 'Admin'}`;
  return <span className={`pill ${status}`}>{text}</span>;
}

/** Four-step approval tracker: Draft → Submitted → Head of Faculty → Admin */
export function StatusTrack({ s }) {
  const st = s.status;
  const order = ['draft', 'submitted', 'head_approved', 'final_approved'];
  let idx = order.indexOf(st);
  if (st === 'not_started') idx = -1;
  const returned = st === 'returned';
  const retHead = returned && s.returned_by === 'head';
  const retAdmin = returned && s.returned_by === 'admin';

  const steps = [
    { title: 'Fill in activities', sub: st === 'not_started' ? 'Not started' : returned ? 'Revise and resubmit' : idx >= 1 ? 'Done' : 'In progress' },
    { title: 'Submitted', sub: s.submitted_at ? dateFmt(s.submitted_at) : '—' },
    { title: 'Head of Faculty', sub: retHead ? 'Returned' : idx >= 2 || retAdmin ? `Approved ${dateFmt(s.head_reviewed_at)}` : idx === 1 ? 'Reviewing' : '—' },
    { title: 'Admin', sub: retAdmin ? 'Returned' : idx >= 3 ? `Approved ${dateFmt(s.admin_reviewed_at)}` : idx === 2 ? 'Reviewing' : '—' },
  ];
  const cls = (i) => {
    if (returned) {
      if (i === 0) return 'current';
      if (i === 1) return 'done';
      if (i === 2) return retHead ? 'bad' : 'done';
      if (i === 3) return retAdmin ? 'bad' : '';
    }
    if (st === 'final_approved') return 'done';
    if (i < idx) return 'done';
    if (i === idx || (idx === -1 && i === 0)) return i === 0 ? 'current' : 'done';
    if (i === idx + 1 && idx >= 1) return 'current';
    return '';
  };
  return (
    <ol className="track" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {steps.map((x, i) => (
        <li key={i} className={`track-step ${cls(i)}`}>
          <span className="track-dot">{cls(i) === 'done' && <Icon name="check" size={10} stroke={3.5} style={{ color: '#fff' }} />}</span>
          <div className="track-title">{x.title}</div>
          <div className="track-sub">{x.sub}</div>
        </li>
      ))}
    </ol>
  );
}

export function DeadlineTag({ period, status }) {
  if (!period) return null;
  const d = daysLeft(period.deadline);
  const done = ['submitted', 'head_approved', 'final_approved'].includes(status);
  if (done) return <span className="small muted">Deadline {dateFmt(period.deadline)}</span>;
  const opens = new Date(period.opens_on + 'T00:00:00');
  if (opens > new Date()) return <span className="tag">Opens {dateFmt(period.opens_on, { day: 'numeric', month: 'short' })}</span>;
  if (d < 0) return <span className="tag bad">Overdue by {-d} day{d === -1 ? '' : 's'}</span>;
  if (d <= 7) return <span className="tag warn">Due in {d} day{d === 1 ? '' : 's'}</span>;
  return <span className="tag">Due {dateFmt(period.deadline, { day: 'numeric', month: 'short' })}</span>;
}

export function Modal({ title, onClose, children, footer, width }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} style={width ? { width: `min(${width}px, 100%)` } : undefined}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Loading({ error }) {
  if (error) return <div className="error-box">{error}</div>;
  return <div className="empty muted">Loading…</div>;
}

export function SummaryTables({ summary }) {
  const { catLabel } = useApp();
  const { byCategory, grand, indicators, byLegacy } = summary;
  return (
    <div className="stack">
      <div className="panel">
        <div className="panel-head"><h2>Credits by category</h2><span className="small muted right">Max per semester follows SK E.6</span></div>
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>Category</th><th className="r">Fall</th><th className="r">Spring</th><th className="r">Summer</th><th className="r">Total</th><th className="r">Max / semester</th><th className="r">Highest semester</th><th>Status</th></tr></thead>
            <tbody>
              {byCategory.map((r) => (
                <tr key={r.category}>
                  <td>{catLabel(r.category)}</td>
                  <td className="r num">{fmt(r.Fall)}</td><td className="r num">{fmt(r.Spring)}</td><td className="r num">{fmt(r.Summer)}</td>
                  <td className="r num"><b>{fmt(r.total)}</b></td>
                  <td className="r num">{fmt(r.max_per_semester)}</td>
                  <td className="r num">{fmt(r.max_actual)}</td>
                  <td>{r.status === '-' ? <span className="muted">—</span> : r.status === 'OK' ? <span className="tag ok">OK</span> : <span className="tag bad">Over the cap</span>}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td>Grand total</td><td className="r num">{fmt(grand.Fall)}</td><td className="r num">{fmt(grand.Spring)}</td><td className="r num">{fmt(grand.Summer)}</td><td className="r num">{fmt(grand.total)}</td><td colSpan="3" /></tr></tfoot>
          </table>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head"><h2>EWMP requirements</h2><span className="small muted right">SK E.3 &amp; E.4</span></div>
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>Indicator</th><th className="r">Value</th><th className="r">Min</th><th className="r">Max</th><th>Status</th></tr></thead>
            <tbody>
              <tr><td>Total EWMP per academic year</td><td className="r num">{fmt(indicators.total.value)}</td><td className="r num">{indicators.total.min}</td><td className="r num">{indicators.total.max}</td>
                <td><span className={`tag ${indicators.total.met ? 'ok' : indicators.total.value === 0 ? '' : 'bad'}`}>{indicators.total.status}</span></td></tr>
              <tr><td>Teaching load per year (Teaching + Structural)</td><td className="r num">{fmt(indicators.teaching.value)}</td><td className="r num">{indicators.teaching.min}</td><td className="r">—</td>
                <td><span className={`tag ${indicators.teaching.met ? 'ok' : 'bad'}`}>{indicators.teaching.status}</span></td></tr>
              <tr><td>Activity rows filled in</td><td className="r num">{indicators.rows.value}</td><td className="r">—</td><td className="r">—</td>
                <td><span className={`tag ${indicators.rows.needFix ? 'warn' : 'ok'}`}>{indicators.rows.status}</span></td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head"><h2>Recap by legacy group</h2></div>
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>Legacy group</th><th className="r">Fall</th><th className="r">Spring</th><th className="r">Summer</th><th className="r">Total</th></tr></thead>
            <tbody>{byLegacy.map((r) => (
              <tr key={r.group}><td>{r.group.replace(/_/g, ' ')}</td><td className="r num">{fmt(r.Fall)}</td><td className="r num">{fmt(r.Spring)}</td><td className="r num">{fmt(r.Summer)}</td><td className="r num"><b>{fmt(r.total)}</b></td></tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function FeedbackItem({ f, showPeriod = true }) {
  const { catLabel } = useApp();
  return (
    <div className="fb">
      <div className="row" style={{ gap: 8 }}>
        <b>{f.author_name}</b><span className="small muted">{ROLE_TEXT[f.author_role]} · {dateFmt(f.created_at)}</span>
        {showPeriod && f.for_period && <span className="tag ok" style={{ marginLeft: 'auto' }}>For {f.for_period}</span>}
      </div>
      {f.strengths && <><div className="fb-label">What went well</div><p>{f.strengths}</p></>}
      {f.improvements && <><div className="fb-label">Focus for next semester</div><p>{f.improvements}</p></>}
      {(f.focus_category || f.target_credits) && (
        <p className="small" style={{ marginTop: 8 }}>
          {f.focus_category && <>Priority area: <b>{catLabel(f.focus_category)}</b>. </>}
          {f.target_credits != null && <>Suggested target: <b>{fmt(f.target_credits)} credits</b>.</>}
        </p>
      )}
    </div>
  );
}

export function Timeline({ history }) {
  const label = { draft: 'Draft', submitted: 'Submitted', head_approved: 'Approved by Head of Faculty', returned: 'Returned for revision', final_approved: 'Final approved by Admin' };
  if (!history.length) return <p className="small muted">No activity yet.</p>;
  return (
    <ul className="timeline">
      {history.map((h) => (
        <li key={h.id} className={h.to_status}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>{label[h.to_status]}</div>
          <div className="small muted">{h.actor_name} · {dateFmt(h.created_at, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
          {h.comment && <div className="small" style={{ marginTop: 4 }}>“{h.comment}”</div>}
        </li>
      ))}
    </ul>
  );
}


/* ===================== Form helpers ===================== */

/** Password field with a show / hide button that works every time (the browser's own reveal button is hidden). */
export function PasswordInput({ id, value, onChange, autoComplete = 'off', placeholder, invalid, ...rest }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw-wrap">
      <input id={id} className={`input ${invalid ? 'invalid' : ''}`} type={show ? 'text' : 'password'} value={value} onChange={onChange}
        autoComplete={autoComplete} placeholder={placeholder} maxLength={72} spellCheck={false} autoCapitalize="off" {...rest} />
      <button type="button" className="pw-toggle" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} title={show ? 'Hide password' : 'Show password'}>
        <Icon name={show ? 'eyeOff' : 'eye'} size={18} />
      </button>
    </div>
  );
}

/** Message for a number typed into a field with limits, or null when it is fine. Empty is allowed unless required. */
export function numberProblem(value, { label = 'This value', min = 0, max, integer = false, required = false } = {}) {
  if (value === '' || value === null || value === undefined) return required ? `${label} is required.` : null;
  const n = Number(value);
  if (!Number.isFinite(n)) return `${label} must be a number.`;
  if (n < min) return min === 0 ? `${label} cannot be negative.` : `${label} must be at least ${min}.`;
  if (max !== undefined && n > max) return `${label} cannot be more than ${max}.`;
  if (integer && !Number.isInteger(n)) return `${label} must be a whole number.`;
  return null;
}

/**
 * Number field that does not accept a minus sign, "e" or "+", ignores the mouse wheel,
 * and shows a message as soon as the value is outside its limits.
 */
export function NumberInput({ id, value, onChange, min = 0, max, step = 'any', integer = false, error, placeholder, ...rest }) {
  const block = (e) => {
    if (['-', '+', 'e', 'E'].includes(e.key) || (integer && (e.key === '.' || e.key === ','))) e.preventDefault();
  };
  const paste = (e) => {
    const txt = e.clipboardData.getData('text').trim();
    if (!/^\d*[.,]?\d*$/.test(txt) || (integer && /[.,]/.test(txt))) e.preventDefault();
  };
  return (
    <>
      <input id={id} className={`input ${error ? 'invalid' : ''}`} type="number" inputMode={integer ? 'numeric' : 'decimal'} min={min} max={max} step={integer ? 1 : step}
        value={value} onChange={onChange} onKeyDown={block} onPaste={paste} onWheel={(e) => e.currentTarget.blur()} placeholder={placeholder}
        aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} {...rest} />
      {error && <span className="field-error" id={`${id}-err`} role="alert">{error}</span>}
    </>
  );
}

/** Small yes / no dialog used before actions that change a form's status or delete something. */
export function ConfirmModal({ title, children, confirmLabel, danger, busy, disabled, onConfirm, onClose }) {
  return (
    <Modal title={title} onClose={onClose} width={500}
      footer={<><button className="btn" onClick={onClose}>Cancel</button>
        <button className={`btn ${danger ? 'btn-danger-solid' : 'btn-primary'}`} disabled={busy || disabled} onClick={onConfirm}>{confirmLabel}</button></>}>
      {children}
    </Modal>
  );
}
