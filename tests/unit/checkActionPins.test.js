// Behaviour test for scripts/check-action-pins.cjs, driven by mutating the committed
// workflows. Each rejection case differs from a passing file by one step.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { checkActionPins, checkRepo } = require(path.join(REPO_ROOT, 'scripts', 'check-action-pins.cjs'));

const DOCKER = fs
  .readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'docker.yml'), 'utf8')
  .replace(/\r\n/g, '\n');
const SHA = 'a'.repeat(40);

// The login step sits in the publish job, which check-docker-smoke.cjs does not read.
const LOGIN = DOCKER.match(/uses: (docker\/login-action@[0-9a-f]{40} # v[0-9.]+)/)[1];
const withLogin = replacement => {
  const text = DOCKER.replace(LOGIN, () => replacement);
  expect(text).not.toEqual(DOCKER);
  return text;
};
const insertStep = step => {
  const at = '    steps:\n';
  expect(DOCKER).toContain(at);
  return DOCKER.replace(at, () => at + step);
};
const check = text => checkActionPins('docker.yml', text);

describe('check-action-pins', () => {
  it('passes on every committed workflow', () => {
    expect(checkRepo()).toEqual([]);
  });

  const ACCEPTED = [
    ['a patch bump, which is what Dependabot opens', withLogin(`docker/login-action@${SHA} # v4.99.1`)],
    ['a new major version, which only the narrower guards hold back', withLogin(`docker/login-action@${SHA} # v99.0.0`)],
    ['CRLF line endings', DOCKER.replace(/\n/g, '\r\n')],
    ['a word that only contains it', insertStep('      - name: Reuses the cache\n')],
    ['the word in a comment', insertStep('      # this job uses: nothing/special@v1\n')],
  ];
  for (const [name, text] of ACCEPTED) {
    it(`accepts ${name}`, () => {
      expect(check(text)).toEqual([]);
    });
  }

  const REJECTED = [
    ['a movable tag', withLogin('docker/login-action@v4')],
    ['a movable tag with a version comment', withLogin('docker/login-action@v4 # v4.8.0')],
    ['a branch', withLogin('docker/login-action@main')],
    ['a short commit', withLogin('docker/login-action@8aa5831 # v4.8.0')],
    ['a commit with no version comment', withLogin(`docker/login-action@${SHA}`)],
    ['a version comment without minor and patch', withLogin(`docker/login-action@${SHA} # v4`)],
    ['text after the version', withLogin(`docker/login-action@${SHA} # v4.8.0 junk`)],
    ['another owner', withLogin(`evil/login-action@${SHA} # v4.8.0`)],
    ['an owner that only starts like an allowed one', withLogin(`docker-evil/login-action@${SHA} # v4.8.0`)],
    ['a container image', withLogin('docker://alpine:3')],
    ['the form the narrower guards compare internally', withLogin('docker/login-action#v4')],
    ['a flow-style step', insertStep('      - { uses: evil/x@v1 }\n')],
    ['a flow-style step holding a valid pin', insertStep(`      - { uses: docker/x@${SHA} } # v1.0.0\n`)],
    ['a flow-style step ending in a valid pin', insertStep(`      - { name: x, uses: docker/x@${SHA} # v1.0.0\n`)],
    ['a capitalised key', insertStep('      - Uses: evil/x@v1\n')],
    ['a quoted key', insertStep(`      - "uses": docker/x@${SHA} # v1.0.0\n`)],
    ['a space before the colon', insertStep(`      - uses : docker/x@${SHA} # v1.0.0\n`)],
    ['a quoted value', insertStep(`      - uses: "docker/x@${SHA}" # v1.0.0\n`)],
    ['a value on the next line', insertStep('      - uses:\n          evil/x@v1\n')],
    ['a block scalar value', insertStep('      - uses: |-\n          evil/x@v1\n')],
    ['an explicit key', insertStep('      - ? uses\n        : evil/x@v1\n')],
  ];
  for (const [name, text] of REJECTED) {
    it(`rejects ${name}`, () => {
      expect(check(text)).toHaveLength(1);
    });
  }

  it('names the file and line', () => {
    const line = DOCKER.split('\n').findIndex(l => l.includes(LOGIN)) + 1;
    expect(check(withLogin('docker/login-action@v4'))[0]).toContain(`docker.yml:${line}`);
  });
});

describe('check-action-pins: which files it reads', () => {
  let root;
  const put = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'pins-')); });
  afterEach(() => { fs.rmSync(root, { recursive: true, force: true }); });

  it('reports a missing workflow folder instead of passing', () => {
    expect(checkRepo(root)).toHaveLength(1);
  });

  it('reads .yml and .yaml workflows, and local actions', () => {
    put('.github/workflows/good.yml', `      - uses: actions/checkout@${SHA} # v7.0.1\n`);
    expect(checkRepo(root)).toEqual([]);
    put('.github/workflows/a.yml', '      - uses: actions/checkout@v7\n');
    put('.github/workflows/b.YAML', '      - uses: actions/checkout@v7\n');
    put('.github/actions/local/action.yml', '    - uses: actions/checkout@v7\n');
    expect(checkRepo(root)).toHaveLength(3);
  });
});

describe('check-action-pins: wired into CI', () => {
  it('is its own build.yml step and part of npm test', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
    const build = fs.readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'build.yml'), 'utf8');
    expect(pkg.scripts['check:action-pins']).toBe('node scripts/check-action-pins.cjs');
    expect(pkg.scripts.test).toContain('npm run check:action-pins');
    expect(build).toMatch(/^ {8}run: npm run check:action-pins\r?$/m);
  });
});
