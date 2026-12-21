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
  const agent = async (_prompt, { label }) => {
    const verify = /^verify:(.+):v(\d)$/.exec(label);
    if (verify) return settle(votes[verify[1]][Number(verify[2])]);
    const key = /^review:(.+)$/.exec(label)[1];
    groupKeys.push(key);
    return settle(review(key));
  };
  const report = await runWorkflow(agent, parallel, pipeline, m => logs.push(m), () => {});
  return { report, groupKeys, logs };
}

const NO_FINDINGS = { findings: [] };
const finding = (file, severity) => ({ file, severity, category: 'correctness', description: 'd' });
const files = findings => findings.map(f => f.file).sort();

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
  const REFUTE = { refuted: true, reasoning: 'refute' };
  const KEEP = { refuted: false, reasoning: 'keep' };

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
      const actual = Object.fromEntries(
        Object.entries(report.findings).map(([list, found]) => [list, files(found)]));
      expect(actual).toEqual(expected);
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
    // votes is empty, so a verifier asked about either finding would throw in the stub
    // and the finding would land in `unverified`.
    const { report } = await runWithFindings([finding('m.js', 'medium'), finding('l.js', 'low')]);
    expect(files(report.findings.medium)).toEqual(['m.js']);
    expect(files(report.findings.low)).toEqual(['l.js']);
    expect(Object.values(report.findings).flat()).toHaveLength(report.summary.totalRawFindings);
  });
});
