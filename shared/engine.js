/**
 * EWMP calculation engine
 * ------------------------------------------------------------
 * A line-by-line port of the formulas in "Lecturer_EWMP_Form_Calculator.xlsx".
 * This file is shared: the server uses it as the source of truth when saving,
 * and the browser uses it for the live preview while a lecturer types.
 *
 * Excel column  ->  field here
 *   H Qty               qty
 *   I Course SKS        course_sks
 *   J Students          students
 *   K Class/Lab Cap.    capacity
 *   L Meetings (Lect.)  meetings_lecturer
 *   M Meetings (All)    meetings_all
 *   N Progress %        progress_pct   (fraction, 1 = 100%)
 *   O Role %            role_pct       (fraction: 1, 0.6, 0.4)
 *   P..Y                computed by computeActivity()
 */

export const SEMESTERS = ['Fall', 'Spring', 'Summer'];
export const ROLE_OPTIONS = [
  { value: 1, label: '100% (sole / lead author)' },
  { value: 0.6, label: '60% (lead in a team)' },
  { value: 0.4, label: '40% (member)' },
];
export const RULE_CODES = ['FIXED', 'COURSE', 'PRACTICUM', 'STUDENT_DIV', 'ADVISOR12', 'REMEDIAL'];
export const RULE_CODE_FORMULAS = {
  FIXED: 'Credit = Base_Credit × Qty × Progress% × Role%',
  COURSE: 'Credit = Course SKS × (Meetings Lecturer / Meetings All) × (1 + MAX(0, Students − Capacity) / Capacity)',
  PRACTICUM: 'Same as COURSE, but Class/Lab Capacity must be filled in manually',
  STUDENT_DIV: 'Credit = Students / Divisor',
  ADVISOR12: 'Credit = MIN(Students / Divisor, Max/Row)  (Excel: MIN(Students/12, 2))',
  REMEDIAL: 'Credit = IF(Students ≥ 10, Course SKS, 0)',
};

/**
 * Allowed range of every number a lecturer can type (the Excel only said "decimal >= 0").
 * One list, used by the form in the browser and by the server, so they always agree.
 * progress_pct is a fraction here (1 = 100%).
 */
export const FIELD_LIMITS = {
  qty: { label: 'Quantity', min: 0, max: 100 },
  course_sks: { label: 'Course SKS', min: 0, max: 12 },
  students: { label: 'Students', min: 0, max: 1000, integer: true },
  capacity: { label: 'Class / lab capacity', min: 1, max: 1000, integer: true },
  meetings_lecturer: { label: 'Meetings you taught', min: 0, max: 60, integer: true },
  meetings_all: { label: 'Total meetings', min: 1, max: 60, integer: true },
  progress_pct: { label: 'Progress', min: 0, max: 1 },
  role_pct: { label: 'Your role', min: 0, max: 1 },
};
export const TEXT_LIMITS = { description: 300, evidence_url: 500, comment: 1000, feedback: 2000 };

/**
 * Check the numbers of one activity. Returns { field: message } for every problem (empty object = fine).
 * Empty values are allowed here; whether a field is required is decided by the "CEK" checks.
 */
export function validateInputs(a) {
  const errors = {};
  for (const [k, lim] of Object.entries(FIELD_LIMITS)) {
    const v = a[k];
    if (v === '' || v === null || v === undefined) continue;
    const n = typeof v === 'number' ? v : Number(String(v).trim());
    const pctField = k === 'progress_pct';
    const show = (x) => (pctField ? `${x * 100}%` : String(x));
    if (String(v).trim() === '' || !Number.isFinite(n)) errors[k] = `${lim.label} must be a number.`;
    else if (n < lim.min) errors[k] = lim.min === 0 ? `${lim.label} cannot be negative.` : `${lim.label} must be at least ${show(lim.min)}.`;
    else if (n > lim.max) errors[k] = `${lim.label} cannot be more than ${show(lim.max)}.`;
    else if (lim.integer && !Number.isInteger(n)) errors[k] = `${lim.label} must be a whole number.`;
  }
  if (!errors.role_pct && a.role_pct !== '' && a.role_pct != null && ![1, 0.6, 0.4].includes(Number(a.role_pct))) errors.role_pct = 'Your role must be 100%, 60% or 40%.';
  const ml = a.meetings_lecturer, ma = a.meetings_all;
  if (!errors.meetings_lecturer && !errors.meetings_all && ml !== '' && ml != null && ma !== '' && ma != null && Number(ml) > Number(ma))
    errors.meetings_lecturer = 'Meetings you taught cannot be more than the total meetings.';
  return errors;
}

/** Evidence must be a normal web link (blocks things like "javascript:" links). */
export function validEvidenceUrl(u) {
  if (u === '' || u === null || u === undefined) return true;
  return /^https?:\/\/[^\s<>"']+\.[^\s<>"']+$/i.test(String(u).trim()) && String(u).length <= TEXT_LIMITS.evidence_url;
}

const blank = (v) => v === null || v === undefined || v === '' || Number.isNaN(v);
const num = (v) => (blank(v) ? null : Number(v));
export const round = (v, d = 4) => Math.round((Number(v) + Number.EPSILON) * 10 ** d) / 10 ** d;

/** Which input fields a rule needs (drives the form). Mirrors Master_Rules "Required_Input". */
export function fieldsFor(rule) {
  if (!rule) return [];
  const req = String(rule.required_input || '');
  switch (rule.rule_code) {
    case 'COURSE':
      return ['course_sks', 'students', 'meetings_lecturer', 'meetings_all', 'capacity'];
    case 'PRACTICUM':
      return ['course_sks', 'students', 'capacity', 'meetings_lecturer', 'meetings_all'];
    case 'REMEDIAL':
      return ['course_sks', 'students'];
    case 'STUDENT_DIV':
    case 'ADVISOR12':
      return ['students'];
    case 'FIXED': {
      const f = [];
      if (/qty/i.test(req)) f.push('qty');
      if (/progress/i.test(req)) f.push('progress_pct');
      if (/role/i.test(req)) f.push('role_pct');
      return f;
    }
    default:
      return [];
  }
}

/** Fields that must be filled for the row to be "complete" (Excel column X "CEK:" checks). */
export function requiredFieldsFor(rule) {
  if (!rule) return [];
  switch (rule.rule_code) {
    case 'COURSE': return ['course_sks'];
    case 'PRACTICUM': return ['course_sks', 'capacity'];
    case 'REMEDIAL': return ['course_sks'];
    case 'STUDENT_DIV':
    case 'ADVISOR12': return ['students'];
    default: return [];
  }
}

/**
 * Compute one activity row exactly like EWMP_Input columns P..Y.
 * @param {object} a        the activity inputs (category, sub_category, qty, ...)
 * @param {object|null} rule the matching Master_Rules row (null => "NOT FOUND")
 * @param {string} semester Fall | Spring | Summer  (Excel column D)
 * @param {object} cat      the Master_Category row for a.category (for legacy group)
 * @param {object} settings { remedial_min_students }
 */
export function computeActivity(a, rule, semester, cat = null, settings = {}) {
  const remedialMin = Number(settings.remedial_min_students ?? 10);
  const qty = num(a.qty), sks = num(a.course_sks), students = num(a.students);
  const capIn = num(a.capacity), ml = num(a.meetings_lecturer), ma = num(a.meetings_all);
  const prog = num(a.progress_pct), role = num(a.role_pct);

  // P: Rule Code  (NOT FOUND when Category|Sub Category is not in Master_Rules)
  const rule_code = rule ? rule.rule_code : 'NOT FOUND';
  // Q, R, T: lookups (IFERROR -> 0)
  const base = rule ? Number(rule.base_credit) : 0;
  const divisor = rule ? Number(rule.divisor) : 0;
  const max_row = rule ? Number(rule.max_credit_row) : 0;
  // S: Capacity Used = manual capacity if given, else rule default
  const capacity_used = capIn !== null ? capIn : rule ? Number(rule.default_capacity) : 0;

  // U: Credit (Raw)
  let raw = 0;
  switch (rule_code) {
    case 'FIXED':
      raw = base * (qty ?? 1) * (prog ?? 1) * (role ?? 1);
      break;
    case 'STUDENT_DIV':
      raw = students === null || divisor === 0 ? 0 : students / divisor;
      break;
    case 'ADVISOR12': {
      // Excel: MIN(Students/12, 2). Divisor (12) and cap (2) are admin-editable here.
      const d = divisor || 12;
      const cap = max_row || 2;
      raw = students === null ? 0 : Math.min(students / d, cap);
      break;
    }
    case 'REMEDIAL':
      raw = sks === null || students === null ? 0 : students >= remedialMin ? sks : 0;
      break;
    case 'COURSE':
    case 'PRACTICUM':
      if (sks === null) raw = 0;
      else {
        const meetingFactor = ml === null || ma === null || ma === 0 ? 1 : ml / ma;
        const overload = capacity_used <= 0 ? 1 : 1 + Math.max(0, (students ?? 0) - capacity_used) / capacity_used;
        raw = sks * meetingFactor * overload;
      }
      break;
    default:
      raw = 0;
  }

  // V: CREDIT (FINAL) — Structural Position in Summer = 0, else cap by Max/Row (0 = no cap)
  let final;
  if (a.category === 'Structural_Position' && semester === 'Summer') final = 0;
  else final = max_row === 0 ? raw : Math.min(raw, max_row);

  // X: Check
  let check = 'OK';
  if (rule_code === 'NOT FOUND') check = 'CEK: Sub Category tidak ada di Master_Rules';
  else if (!semester) check = 'CEK: Semester belum dipilih';
  else if (['COURSE', 'PRACTICUM', 'REMEDIAL'].includes(rule_code) && sks === null) check = 'CEK: isi Course SKS';
  else if (rule_code === 'PRACTICUM' && capacity_used <= 0) check = 'CEK: isi Class/Lab Capacity';
  else if (['STUDENT_DIV', 'ADVISOR12'].includes(rule_code) && students === null) check = 'CEK: isi Students';
  else if (rule_code === 'REMEDIAL' && (students ?? 0) < remedialMin)
    check = `Remedial < ${remedialMin} mahasiswa: 0 credit (SK E.7.1)`;
  else if (a.category === 'Structural_Position' && semester === 'Summer') check = 'Structural Position di Summer: 0 credit';
  else if (final < raw) check = 'Dipotong plafon aturan (Max/Row)';

  return {
    rule_code,
    base,
    divisor,
    capacity_used,
    max_row,
    credit_raw: round(raw),
    credit_final: round(final),
    required_input: rule ? rule.required_input : '',
    check_msg: check,
    needs_fix: check.startsWith('CEK:'),
    legacy_group: cat ? cat.legacy_group : '',
  };
}

/**
 * Build the "Summary" sheet for one lecturer / one academic year.
 * @param {Array} rows       activities with { semester, category, credit_final, legacy_group, check_msg }
 * @param {Array} categories Master_Category rows { name, max_per_semester, legacy_group }
 * @param {object} settings  { annual_min, annual_max, teaching_min }
 */
export function buildSummary(rows, categories, settings = {}) {
  const min = Number(settings.annual_min ?? 30);
  const max = Number(settings.annual_max ?? 36);
  const teachMin = Number(settings.teaching_min ?? 24);
  const sumIf = (pred) => round(rows.filter(pred).reduce((s, r) => s + Number(r.credit_final || 0), 0));

  const byCategory = categories.map((c) => {
    const sem = Object.fromEntries(SEMESTERS.map((s) => [s, sumIf((r) => r.category === c.name && r.semester === s)]));
    const total = round(SEMESTERS.reduce((s, k) => s + sem[k], 0));
    const maxActual = Math.max(...SEMESTERS.map((k) => sem[k]));
    const status = total === 0 ? '-' : maxActual > Number(c.max_per_semester) ? 'OVER (cek plafon SK)' : 'OK';
    return { category: c.name, ...sem, total, max_per_semester: Number(c.max_per_semester), max_actual: maxActual, status };
  });
  const grand = Object.fromEntries(
    [...SEMESTERS, 'total'].map((k) => [k, round(byCategory.reduce((s, r) => s + r[k], 0))])
  );

  const total = grand.total;
  let totalStatus;
  if (total === 0) totalStatus = 'Belum ada data';
  else if (total < min) totalStatus = `BELUM MEMENUHI - kurang ${(min - total).toFixed(2)} credits`;
  else if (total > max) totalStatus = `MELEBIHI MAKSIMUM - kelebihan ${(total - max).toFixed(2)} credits`;
  else totalStatus = `MEMENUHI (${min}-${max} credits)`;

  // Summary!C23 = Teaching + Structural_Position (F10+F14).
  // Note: in the Excel, the status cell F23 compares only F10 to 24 while its message uses F10+F14.
  // We use the C23 definition (Teaching + Structural) consistently for both value and status.
  const teaching = byCategory.find((r) => r.category === 'Teaching')?.total ?? 0;
  const structural = byCategory.find((r) => r.category === 'Structural_Position')?.total ?? 0;
  const teachVal = round(teaching + structural);
  const teachStatus = teachVal >= teachMin
    ? `MEMENUHI (>= ${teachMin} credits)`
    : `BELUM MEMENUHI - kurang ${(teachMin - teachVal).toFixed(2)} credits`;

  const needFix = rows.filter((r) => String(r.check_msg || '').startsWith('CEK:')).length;

  const legacyGroups = [...new Set(categories.map((c) => c.legacy_group))];
  const byLegacy = legacyGroups.map((g) => {
    const sem = Object.fromEntries(SEMESTERS.map((s) => [s, sumIf((r) => r.legacy_group === g && r.semester === s)]));
    return { group: g, ...sem, total: round(SEMESTERS.reduce((s, k) => s + sem[k], 0)) };
  });

  return {
    byCategory,
    grand,
    indicators: {
      total: { value: total, min, max, status: totalStatus, met: total >= min && total <= max, remaining: round(Math.max(0, min - total)) },
      teaching: { value: teachVal, min: teachMin, status: teachStatus, met: teachVal >= teachMin, remaining: round(Math.max(0, teachMin - teachVal)) },
      rows: { value: rows.length, needFix, status: needFix > 0 ? `ADA ${needFix} BARIS PERLU DILENGKAPI` : 'Semua baris lengkap' },
    },
    byLegacy,
  };
}

/** Progress stage hints shown next to the Progress % field (from Master_Rules descriptions). */
export function stageHint(rule) {
  if (!rule) return '';
  const m = String(rule.formula_description || '').match(/\(([^)]*%[^)]*)\)/);
  return m ? m[1] : '';
}
