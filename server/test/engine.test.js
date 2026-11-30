/**
 * Formula parity test.
 * fixtures/cases.json  = 36 activity rows covering every rule code and edge case
 * fixtures/excel.json  = what the ORIGINAL Excel calculator produced for those rows
 *                        (written into EWMP_Input, recalculated by LibreOffice)
 * The web engine must produce exactly the same credits, checks and summary.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeActivity, buildSummary } from '../../shared/engine.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const cases = JSON.parse(fs.readFileSync(path.join(dir, 'cases.json'), 'utf8'));
const excel = JSON.parse(fs.readFileSync(path.join(dir, 'excel.json'), 'utf8'));
const master = JSON.parse(fs.readFileSync(path.join(dir, '../../src/master-data.json'), 'utf8'));
const settings = { annual_min: 30, annual_max: 36, teaching_min: 24, remedial_min_students: 10 };
const close = (a, b) => Math.abs(Number(a) - Number(b)) < 1e-9;

const rows = cases.map(([semester, category, sub, input]) => {
  const rule = master.rules.find((r) => r.category === category && r.sub_category === sub) || null;
  const cat = master.categories.find((c) => c.name === category);
  return { semester, category, ...computeActivity({ category, sub_category: sub, ...input }, rule, semester, cat, settings) };
});

test('every row: Credit (Raw), CREDIT (FINAL), Check and Legacy Group match Excel', () => {
  rows.forEach((r, i) => {
    const e = excel.rows[i];
    const label = `row ${i + 11} ${cases[i][2]}`;
    assert.ok(close(r.credit_raw, e.raw), `${label}: raw ${r.credit_raw} vs Excel ${e.raw}`);
    assert.ok(close(r.credit_final, e.final), `${label}: final ${r.credit_final} vs Excel ${e.final}`);
    assert.equal(r.check_msg, e.check, label);
    assert.equal(r.legacy_group, e.legacy, label);
  });
});

test('Summary sheet: category totals, caps, indicators and legacy recap match Excel', () => {
  const s = buildSummary(rows, master.categories, settings);
  excel.summary.cats.forEach(([name, fall, spring, summer, total, max, maxActual, status], i) => {
    const c = s.byCategory[i];
    assert.equal(c.category, name);
    for (const [a, b] of [[c.Fall, fall], [c.Spring, spring], [c.Summer, summer], [c.total, total], [c.max_actual, maxActual]]) assert.ok(close(a, b), `${name}: ${a} vs ${b}`);
    assert.equal(c.max_per_semester, max);
    assert.equal(c.status, status);
  });
  const [gf, gs, gu, gt] = excel.summary.grand;
  assert.ok(close(s.grand.Fall, gf) && close(s.grand.Spring, gs) && close(s.grand.Summer, gu) && close(s.grand.total, gt));
  assert.equal(s.indicators.total.status, excel.summary.F22);
  assert.ok(close(s.indicators.teaching.value, excel.summary.C23));
  assert.equal(s.indicators.rows.status, excel.summary.F24);
  excel.summary.legacy.forEach(([g, f, sp, su, t]) => {
    const l = s.byLegacy.find((x) => x.group === g);
    assert.ok(close(l.Fall, f) && close(l.Spring, sp) && close(l.Summer, su) && close(l.total, t), g);
  });
});
