#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { parseDiff, toMarkdown } = require('../lib/diff.js');

const HELP = `diff-peek — inspect a unified diff before you review it

Usage:
  git diff | diff-peek [options]
  diff-peek [options] <patch-file>
  diff-peek --git [git-diff-args...]     run git diff yourself

Options:
  --json          machine-readable report
  --md            Markdown table (default)
  --huge <n>      flag files with at least n changed lines (default 500)
  --check         exit 1 if any secret-like added line is found
  -h, --help      this help

Examples:
  git diff HEAD~1 | diff-peek
  diff-peek --git --staged
  diff-peek --check changes.patch
`;

function main(argv) {
  const args = [...argv];
  let json = false, check = false, hugeAt = 500, file = null, gitArgs = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-h' || a === '--help') { process.stdout.write(HELP); return 0; }
    else if (a === '--json') json = true;
    else if (a === '--md') json = false;
    else if (a === '--check') check = true;
    else if (a === '--huge') hugeAt = Number(args[++i]) || hugeAt;
    else if (a === '--git') { gitArgs = args.slice(i + 1); break; }
    else if (!a.startsWith('-')) file = a;
    else { process.stderr.write(`unknown option: ${a}\n`); return 2; }
  }

  let text;
  if (gitArgs) {
    text = execFileSync('git', ['diff', ...gitArgs], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  } else if (file) {
    text = fs.readFileSync(file, 'utf8');
  } else {
    text = fs.readFileSync(0, 'utf8');
  }

  const report = parseDiff(text);
  if (json) process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  else process.stdout.write(toMarkdown(report, { hugeAt }));

  if (check && report.totals.secrets > 0) return 1;
  return 0;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (err) { process.stderr.write(`diff-peek: ${err.message}\n`); process.exitCode = 2; }
}
