// Behaviour test for .claude/workflows/full-repo-review.mjs, run with a stubbed agent().
//
// Why this exists: the workflow starts a large set of agents, so it is run rarely and
// never in CI, and ESLint ignores .claude/**. Its failure paths used to be silent: a
// review agent that failed was logged as "0 finding(s)", and a finding whose verifiers all
// failed was reported as confirmed (PR #309).
//
// The real script is read from disk and run whole. Only the hooks the Workflow tool
// injects are stubbed, so no agent is ever started. The stubs assume that agent() resolves
// to null when an agent fails, and that parallel() and pipeline() turn a throw into null
// for that item. These cases cannot prove that the real tool behaves that way.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOW_SRC = fs.readFileSync(
  path.join(REPO_ROOT, '.claude', 'workflows', 'full-repo-review.mjs'), 'utf8');

// The script has a top-level `return` and an `export`, so it cannot be imported. The
// Workflow tool runs it as an async function body, and so does this.
const BODY = WORKFLOW_SRC.replace('export const meta', 'const meta');
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const runWorkflow = new AsyncFunction(
  'agent', 'parallel', 'pipeline', 'log', 'phase', `'use strict';\n${BODY}`);

const parallel = thunks => Promise.all(thunks.map(async (thunk) => {
  try { return await thunk(); } catch { return null; }
}));
const pipeline = (items, ...stages) => Promise.all(items.map(async (item, i) => {
  try {
    let value = item;
    for (const stage of stages) value = await stage(value, item, i);
    return value;
  } catch { return null; }
}));

const THROW = Symbol('agent throws');
const settle = (result) => {
  if (result === THROW) throw new Error('stubbed agent failure');
  return result;
};

// review(groupKey) gives each review agent's result; votes[file][n] gives verifier n's.
async function run(review, votes = {}) {
  const logs = [];
  const groupKeys = [];
  // A mistake in the stub would be swallowed as an agent failure, so record it instead.
  const unexpected = [];
  const agent = async (_prompt, { label = '(no label)' } = {}) => {
    const verify = /^verify:(.+):v(\d)$/.exec(label);
    if (verify && Number(verify[2]) in (votes[verify[1]] ?? [])) {
      return settle(votes[verify[1]][Number(verify[2])]);
    }
    const key = /^review:(.+)$/.exec(label)?.[1];
    if (!key) {
      unexpected.push(label);
      return null;
    }
    groupKeys.push(key);
    return settle(review(key));
  };
  const report = await runWorkflow(agent, parallel, pipeline, m => logs.push(m), () => {});
  expect(unexpected).toEqual([]);
  return { report, groupKeys, logs };
}

const NO_FINDINGS = { findings: [] };
const finding = (file, severity) => ({
  file, severity, line: '7', category: 'correctness', description: `${severity} in ${file}`, suggestion: 'fix it',
});
const files = findings => findings.map(f => f.file).sort();
const filesByList = report => Object.fromEntries(
  Object.entries(report.findings).map(([list, found]) => [list, files(found)]));
// Findings in a fixed order, so a test can compare their details without relying on report order.
const sorted = findings => [...findings].sort(
  (a, b) => `${a.file}:${a.line}`.localeCompare(`${b.file}:${b.line}`));
const REFUTE = { refuted: true, reasoning: 'refute' };
const KEEP = { refuted: false, reasoning: 'keep' };

// Every finding comes from one group, the first to ask; the other groups are clean.
function runWithFindings(findings, votes) {
  let given = false;
  return run(() => {
    if (given) return NO_FINDINGS;
    given = true;
    return { findings };
  }, votes);
}

describe('full-repo-review: review phase', () => {
  it('control: counts every group as reviewed when none fails', async () => {
    const { report, groupKeys, logs } = await run(() => NO_FINDINGS);
    expect(groupKeys.length).toBeGreaterThan(1);
    expect(report.summary).toMatchObject({
      groupsReviewed: groupKeys.length, groupsFailed: 0, failedGroups: [], totalRawFindings: 0,
    });
    expect(logs.filter(l => l.includes('0 finding(s)'))).toHaveLength(groupKeys.length);
    expect(logs.join('\n')).not.toContain('FAILED');
  });

  it.each([['returns null', null], ['throws', THROW]])(
    'reports a group whose agent %s as failed, not as clean', async (_name, failure) => {
      const { groupKeys } = await run(() => NO_FINDINGS);
      const failed = [groupKeys[0], groupKeys[2]];
      const { report, logs } = await run(k => (failed.includes(k) ? failure : NO_FINDINGS));
      expect(report.summary).toMatchObject({
        groupsReviewed: groupKeys.length - 2, groupsFailed: 2, failedGroups: failed,
      });
      expect(logs.filter(l => l.includes('0 finding(s)'))).toHaveLength(groupKeys.length - 2);
      const failLine = logs.find(l => l.startsWith('FAILED'));
      for (const key of failed) expect(failLine).toContain(key);
    });

  it('reports zero groups reviewed when every agent fails', async () => {
    const { report, groupKeys } = await run(() => null);
    expect(report.summary).toMatchObject({
      groupsReviewed: 0, groupsFailed: groupKeys.length, failedGroups: groupKeys,
    });
  });
});

describe('full-repo-review: verify phase', () => {
  it.each([
    ['no votes', [null, null, null], 'unverified'],
    ['three thrown votes', [THROW, THROW, THROW], 'unverified'],
    ['one keep', [KEEP, null, null], 'unverified'],
    ['one refute', [null, REFUTE, null], 'unverified'],
    ['two keeps', [KEEP, KEEP, null], 'confirmed'],
    ['a 1-1 split', [REFUTE, null, KEEP], 'confirmed'],
    ['two refutes, one missing', [REFUTE, REFUTE, null], 'refuted'],
    ['three keeps', [KEEP, KEEP, KEEP], 'confirmed'],
    ['one refute of three', [REFUTE, KEEP, KEEP], 'confirmed'],
    ['two refutes of three', [REFUTE, REFUTE, KEEP], 'refuted'],
    ['three refutes', [REFUTE, REFUTE, REFUTE], 'refuted'],
  ])('%s: the finding is reported once, in the right list', async (_name, panel, outcome) => {
    for (const severity of ['critical', 'high']) {
      const { report } = await runWithFindings([finding('a.js', severity)], { 'a.js': panel });
      const expected = { critical: [], high: [], medium: [], low: [], refuted: [], unverified: [] };
      expected[outcome === 'confirmed' ? severity : outcome] = ['a.js'];
      expect(filesByList(report)).toEqual(expected);
      const [reported] = Object.values(report.findings).flat();
      expect(reported).toMatchObject(finding('a.js', severity));
      const cast = panel.filter(v => v !== null && v !== THROW);
      expect(reported.adversarial).toEqual({
        refuteCount: cast.filter(v => v.refuted).length,
        totalVotes: cast.length,
        reasoning: cast.map(v => v.reasoning),
      });
      expect(report.summary).toMatchObject({
        highSeveritySubmitted: 1,
        highSeverityConfirmed: outcome === 'confirmed' ? 1 : 0,
        highSeverityRefuted: outcome === 'refuted' ? 1 : 0,
        highSeverityUnverified: outcome === 'unverified' ? 1 : 0,
      });
    }
  });
});

describe('full-repo-review: report', () => {
  it('returns medium and low findings without sending them to verifiers', async () => {
    // votes is empty, so run() rejects any verifier call.
    const { report } = await runWithFindings([finding('m.js', 'medium'), finding('l.js', 'low')]);
    expect(report.findings.medium).toMatchObject([finding('m.js', 'medium')]);
    expect(report.findings.low).toMatchObject([finding('l.js', 'low')]);
    expect(report.summary.totalRawFindings).toBe(2);
  });

  it('keeps every finding from the other groups when one group fails', async () => {
    const { groupKeys } = await run(() => NO_FINDINGS);
    // a.js has two findings of every severity, on different lines, so dropping
    // "duplicates" by file name fails here whichever list it is done on. Every other
    // detail differs too, so mixing up the two findings fails as well.
    const onLine9 = severity => ({
      ...finding('a.js', severity),
      line: '9', category: 'security', description: `other ${severity} in a.js`, suggestion: 'fix line 9',
    });
    const results = {
      [groupKeys[0]]: null,
      [groupKeys[1]]: { findings: [
        finding('a.js', 'critical'), finding('a.js', 'high'), finding('a.js', 'medium'), finding('a.js', 'low'),
        onLine9('critical'), onLine9('high'), onLine9('medium'), onLine9('low'),
        finding('b.js', 'critical'), finding('b.js', 'high'), finding('m.js', 'medium'),
      ] },
      [groupKeys[2]]: { findings: [
        finding('c.js', 'critical'), finding('c.js', 'high'), finding('l.js', 'low'),
      ] },
    };
    const { report } = await run(k => (k in results ? results[k] : NO_FINDINGS), {
      'a.js': [KEEP, KEEP, KEEP], 'b.js': [REFUTE, REFUTE, KEEP], 'c.js': [null, null, KEEP],
    });
    expect(filesByList(report)).toEqual({
      critical: ['a.js', 'a.js'], high: ['a.js', 'a.js'],
      medium: ['a.js', 'a.js', 'm.js'], low: ['a.js', 'a.js', 'l.js'],
      refuted: ['b.js', 'b.js'], unverified: ['c.js', 'c.js'],
    });
    expect(sorted(report.findings.critical)).toMatchObject(
      [finding('a.js', 'critical'), onLine9('critical')]);
    expect(sorted(report.findings.high)).toMatchObject(
      [finding('a.js', 'high'), onLine9('high')]);
    expect(sorted(report.findings.medium)).toMatchObject(
      [finding('a.js', 'medium'), onLine9('medium'), finding('m.js', 'medium')]);
    expect(sorted(report.findings.low)).toMatchObject(
      [finding('a.js', 'low'), onLine9('low'), finding('l.js', 'low')]);
    expect(report.summary).toMatchObject({
      failedGroups: [groupKeys[0]],
      totalRawFindings: 14,
      highSeveritySubmitted: 8,
      highSeverityConfirmed: 4,
      highSeverityRefuted: 2,
      highSeverityUnverified: 2,
    });
  });
});
