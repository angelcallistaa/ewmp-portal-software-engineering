import { useMemo, useState } from 'react';
import { computeActivity, fieldsFor, requiredFieldsFor, ROLE_OPTIONS, RULE_CODE_FORMULAS, stageHint, FIELD_LIMITS, TEXT_LIMITS, validateInputs, validEvidenceUrl } from '@shared/engine.js';
import { useApp } from '../lib/app.jsx';
import { Icon } from '../lib/icons.jsx';
import { fmt, pct } from '../lib/format.js';
import { Modal, NumberInput } from './ui.jsx';

const FIELD_META = {
  qty: { label: 'Quantity', hint: 'How many (articles, modules, events…)', step: '1' },
  course_sks: { label: 'Course SKS', hint: 'Credit units of the course', step: '1' },
  students: { label: 'Students', hint: 'Number of students', step: '1' },
  capacity: { label: 'Class / lab capacity', hint: 'Leave empty to use the standard capacity', step: '1' },
  meetings_lecturer: { label: 'Meetings you taught', hint: 'For team teaching only', step: '1' },
  meetings_all: { label: 'Total meetings', hint: 'For team teaching only', step: '1' },
  progress_pct: { label: 'Progress', hint: '', step: '1' },
  role_pct: { label: 'Your role', hint: '' },
};

/** Read-only or editable table of activities (EWMP_Input rows). */
export function ActivityTable({ activities, editable, onEdit, onDelete, reviewer, onFlag }) {
  const { catLabel } = useApp();
  if (!activities.length) return null;
  const detail = (a) => {
    const parts = [];
    if (a.course_sks != null) parts.push(`${fmt(a.course_sks)} SKS`);
    if (a.students != null) parts.push(`${fmt(a.students)} students`);
    if (a.capacity != null) parts.push(`cap ${fmt(a.capacity)}`);
    if (a.meetings_lecturer != null && a.meetings_all) parts.push(`${fmt(a.meetings_lecturer)}/${fmt(a.meetings_all)} meetings`);
    if (a.qty != null) parts.push(`qty ${fmt(a.qty)}`);
    if (a.progress_pct != null) parts.push(`progress ${pct(a.progress_pct)}`);
    if (a.role_pct != null) parts.push(`role ${pct(a.role_pct)}`);
    return parts.join(' · ');
  };
  return (
    <div className="table-wrap">
      <table className="t">
        <thead>
          <tr><th>Activity</th><th>Inputs</th><th className="r">Raw</th><th className="r">Credit</th><th>Check</th>{(editable || reviewer) && <th />}</tr>
        </thead>
        <tbody>
          {activities.map((a) => (
            <tr key={a.id} className={a.review_flag ? 'flagged' : ''}>
              <td style={{ minWidth: 220 }}>
                <div style={{ fontWeight: 700 }}>{a.sub_category}</div>
                <div className="small muted">{catLabel(a.category)}{a.description ? ` — ${a.description}` : ''}</div>
                {a.evidence_url && validEvidenceUrl(a.evidence_url) && <a className="small" href={a.evidence_url} target="_blank" rel="noopener noreferrer">Evidence</a>}
                {a.review_flag && <div className="small" style={{ color: 'var(--danger)', marginTop: 4 }}><Icon name="flag" size={13} /> {a.review_note || 'Flagged by reviewer'}</div>}
              </td>
              <td className="small">{detail(a) || <span className="muted">—</span>}</td>
              <td className="r num muted">{fmt(a.credit_raw)}</td>
              <td className="r num"><b>{fmt(a.credit_final)}</b></td>
              <td><CheckTag msg={a.check_msg} /></td>
              {editable && (
                <td className="r" style={{ whiteSpace: 'nowrap' }}>
                  <button className="icon-btn" onClick={() => onEdit(a)} aria-label="Edit activity"><Icon name="edit" size={16} /></button>
                  <button className="icon-btn" onClick={() => onDelete(a)} aria-label="Delete activity"><Icon name="trash" size={16} /></button>
                </td>
              )}
              {reviewer && (
                <td className="r">
                  <button className={`btn btn-sm ${a.review_flag ? 'btn-danger' : 'btn-ghost'}`} onClick={() => onFlag(a)}>
                    <Icon name="flag" size={14} /> {a.review_flag ? 'Unflag' : 'Flag'}
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CheckTag({ msg }) {
  if (!msg || msg === 'OK') return <span className="tag ok">OK</span>;
  if (msg.startsWith('CEK:')) return <span className="tag bad">{msg.replace('CEK: ', 'Fill in: ').replace('isi ', '')}</span>;
  return <span className="tag warn">{msg}</span>;
}

const empty = { category: '', sub_category: '', description: '', evidence_url: '', qty: '', course_sks: '', students: '', capacity: '', meetings_lecturer: '', meetings_all: '', progress_pct: '', role_pct: '' };

/** Add / edit an activity with a live credit preview computed by the shared engine. */
export function ActivityModal({ initial, semester, onClose, onSave }) {
  const { meta, catLabel } = useApp();
  const [f, setF] = useState(() => initial
    ? { ...empty, ...Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, v ?? ''])), progress_pct: initial.progress_pct != null ? Math.round(initial.progress_pct * 100) : '' }
    : empty);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const subs = meta.rules.filter((r) => r.category === f.category);
  const rule = meta.rules.find((r) => r.category === f.category && r.sub_category === f.sub_category) || null;
  const cat = meta.categories.find((c) => c.name === f.category) || null;
  const fields = fieldsFor(rule);
  const required = requiredFieldsFor(rule);
  const toPayload = () => ({ ...f, progress_pct: f.progress_pct === '' ? '' : Number(f.progress_pct) / 100, role_pct: f.role_pct === '' ? '' : Number(f.role_pct) });
  // Only the fields this rule uses are checked and sent, so stale values from another activity type don't leak in
  const errors = useMemo(() => {
    const p = toPayload();
    const all = validateInputs(Object.fromEntries(fields.map((k) => [k, p[k]])));
    if (all.progress_pct && f.progress_pct !== '' && !Number.isFinite(Number(f.progress_pct))) all.progress_pct = 'Progress must be a number.';
    if (!validEvidenceUrl(f.evidence_url)) all.evidence_url = 'Use a full web link that starts with https:// (for example a Google Drive link).';
    return all;
  }, [f, rule]); // eslint-disable-line
  const hasErrors = Object.keys(errors).length > 0;
  const calc = useMemo(() => (rule && !hasErrors ? computeActivity(toPayload(), rule, semester, cat, meta.settings) : null), [f, rule, semester, hasErrors]); // eslint-disable-line

  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const clearInputs = { qty: '', course_sks: '', students: '', capacity: '', meetings_lecturer: '', meetings_all: '', progress_pct: '', role_pct: '' };

  const save = async () => {
    setErr(null);
    if (!rule) return setErr('Choose a category and an activity.');
    if (hasErrors) return setErr('Fix the highlighted fields first.');
    const p = toPayload();
    const body = { category: f.category, sub_category: f.sub_category, description: f.description, evidence_url: f.evidence_url };
    for (const k of fields) body[k] = p[k];
    setBusy(true);
    try { await onSave(body); } catch (e) { setErr(e.message); setBusy(false); }
  };

  const hint = stageHint(rule);

  return (
    <Modal title={initial ? 'Edit activity' : `Add activity · ${semester}`} onClose={onClose} width={760}
      footer={<>
        {err && <span className="small" style={{ color: 'var(--danger)', marginRight: 'auto' }}>{err}</span>}
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save} disabled={busy || !rule || hasErrors}>{initial ? 'Save changes' : 'Add activity'}</button>
      </>}>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="cat">Category</label>
          <select id="cat" className="select" value={f.category} onChange={(e) => setF({ ...f, ...clearInputs, category: e.target.value, sub_category: '' })}>
            <option value="">Choose a category</option>
            {meta.categories.map((c) => <option key={c.name} value={c.name}>{c.label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="sub">Activity</label>
          <select id="sub" className="select" value={f.sub_category} disabled={!f.category} onChange={(e) => setF({ ...f, ...clearInputs, sub_category: e.target.value })}>
            <option value="">{f.category ? 'Choose an activity' : 'Pick a category first'}</option>
            {subs.map((r) => <option key={r.id} value={r.sub_category}>{r.sub_category}</option>)}
          </select>
        </div>
        <div className="field full">
          <label htmlFor="desc">Description</label>
          <input id="desc" className="input" value={f.description} onChange={set('description')} maxLength={TEXT_LIMITS.description} placeholder="e.g. Software Engineering, class A" />
        </div>

        {fields.map((k) => (
          <div className="field" key={k}>
            <label htmlFor={k}>{FIELD_META[k].label}{required.includes(k) ? ' *' : ''}</label>
            {k === 'role_pct' ? (
              <select id={k} className="select" value={f.role_pct} onChange={set('role_pct')}>
                <option value="">100% (default)</option>
                {ROLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : k === 'progress_pct' ? (
              <>
                <div className="row" style={{ flexWrap: 'nowrap' }}>
                  <NumberInput id={k} min={0} max={100} step="1" value={f.progress_pct} onChange={set('progress_pct')} placeholder="100" />
                  <span className="muted">%</span>
                </div>
                {errors[k] && <span className="field-error" role="alert">{errors[k]}</span>}
              </>
            ) : (
              <NumberInput id={k} min={FIELD_LIMITS[k].min} max={FIELD_LIMITS[k].max} integer={!!FIELD_LIMITS[k].integer} value={f[k]} onChange={set(k)} error={errors[k]}
                placeholder={k === 'capacity' && rule?.default_capacity ? `Standard: ${rule.default_capacity}` : k === 'qty' ? '1' : ''} />
            )}
            {!errors[k] && <span className="hint">{k === 'progress_pct' ? (hint || 'Stage reached this semester') : k === 'capacity' && rule?.rule_code === 'PRACTICUM' ? 'Required: capacity of the lab' : FIELD_META[k].hint}{FIELD_LIMITS[k] && k !== 'progress_pct' && k !== 'role_pct' ? `${FIELD_META[k].hint || k === 'capacity' ? ' · ' : ''}max ${FIELD_LIMITS[k].max}` : ''}</span>}
          </div>
        ))}
        {rule && fields.length === 0 && <p className="full small muted">No numbers needed — this activity has a fixed credit per semester.</p>}

        <div className="field full">
          <label htmlFor="ev">Evidence link (optional)</label>
          <input id="ev" className={`input ${errors.evidence_url ? 'invalid' : ''}`} type="url" value={f.evidence_url} onChange={set('evidence_url')} maxLength={TEXT_LIMITS.evidence_url} placeholder="https://drive.google.com/… (SK, attendance, LoA)" />
          {errors.evidence_url && <span className="field-error" role="alert">{errors.evidence_url}</span>}
        </div>

        {rule && hasErrors && (
          <div className="calc-box full small" style={{ color: 'var(--danger)' }}>The credit is shown once the highlighted {Object.keys(errors).length > 1 ? 'fields are' : 'field is'} fixed.</div>
        )}
        {rule && calc && (
          <div className="calc-box full">
            <div className="row" style={{ alignItems: 'flex-start', gap: 20 }}>
              <div>
                <div className="small muted">Credit for this row</div>
                <div className="calc-credit num">{fmt(calc.credit_final, 3)}</div>
                {calc.credit_final < calc.credit_raw && <div className="small muted">Raw {fmt(calc.credit_raw, 3)} · capped</div>}
              </div>
              <div style={{ flex: 1, minWidth: 220 }}>
                <div className="formula"><b>{rule.rule_code}</b> · {rule.formula_description}</div>
                <div className="formula" style={{ marginTop: 4 }}>{RULE_CODE_FORMULAS[rule.rule_code]}</div>
                <div className="row small" style={{ marginTop: 8, gap: 8 }}>
                  <CheckTag msg={calc.check_msg} />
                  {rule.max_credit_row > 0 && <span className="tag">Max {fmt(rule.max_credit_row)} per row</span>}
                  <span className="tag">{catLabel(rule.category)} cap {fmt(cat?.max_per_semester)} / semester</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
