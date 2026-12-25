#!/usr/bin/env node
// Every GitHub Action in every workflow must be pinned to a commit and come from an owner
// already in use here. check-codeql-config.cjs and check-docker-smoke.cjs pin the exact
// actions of codeql.yml and of the smoke job; this covers all the rest, the jobs that
// publish and deploy included.
//
// It reads lines, not YAML, and accepts one spelling:
//     uses: owner/action@<40-hex commit> # v1.2.3
// Any other line holding the word `uses` is a problem, unless it is a comment line. So a
// quoted key, a flow-style step or a value on the next line fails instead of being missed.
// The cost is that a step name or a command cannot contain the word.
//
// Limits: it cannot tell whether the commit IS that version, because the comment is the
// author's word, and it does not decode YAML escapes. It catches mistakes; a change written
// to get past it is for review to catch.

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.join(__dirname, '..');
const ALLOWED_OWNERS = ['actions', 'docker', 'github'];
const PINNED = new RegExp(
  `^\\s*(?:- )?uses: (?:${ALLOWED_OWNERS.join('|')})(?:/[\\w.-]+)+@[0-9a-f]{40} # v\\d+\\.\\d+\\.\\d+$`,
);

function checkActionPins(file, text) {
  const problems = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!/\buses\b/i.test(line) || /^\s*#/.test(line) || PINNED.test(line)) return;
    problems.push(`${file}:${i + 1} is not a pinned action from an allowed owner: ${line.trim()}`);
  });
  return problems;
}

function yamlFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { recursive: true })
    .filter(name => /\.ya?ml$/i.test(name))
    .map(name => path.join(dir, name))
    .sort();
}

// `root` is a parameter so the tests can point it at a temp directory.
function checkRepo(root = REPO_ROOT) {
  const workflows = yamlFiles(path.join(root, '.github', 'workflows'));
  if (workflows.length === 0) return ['no workflow files found under .github/workflows'];
  return [...workflows, ...yamlFiles(path.join(root, '.github', 'actions'))].flatMap(file =>
    checkActionPins(path.relative(root, file).replace(/\\/g, '/'), fs.readFileSync(file, 'utf8')));
}

if (require.main === module) {
  const problems = checkRepo();
  if (problems.length > 0) {
    console.error('✗ action pin check failed:');
    for (const p of problems) console.error(`  ${p}`);
    console.error('  Expected: uses: owner/action@<40-hex commit> # v1.2.3');
    console.error(`  Allowed owners: ${ALLOWED_OWNERS.join(', ')}`);
    console.error('  The word "uses" may appear only in that form or on a comment line, so reword a step name or command.');
    process.exit(1);
  }
  console.log('✓ every action is pinned to a commit and comes from an allowed owner');
}

module.exports = { checkActionPins, checkRepo };
