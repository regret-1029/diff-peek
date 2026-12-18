'use strict';

// Zero-dependency unified-diff inspector.
// Parses `git diff` / patch text into per-file stats and flags the
// changes a reviewer usually wants to see first: binary blobs, huge
// files, mode changes, renames, and secret-looking added lines
// (always masked — the raw value never leaves this module).

const SECRET_PATTERNS = [
  { kind: 'aws-access-key', re: /\b(AKIA[0-9A-Z]{16})\b/ },
  { kind: 'github-token', re: /\b(gh[pousr]_[A-Za-z0-9_]{20,})\b/ },
  { kind: 'openai-key', re: /\b(sk-[A-Za-z0-9_-]{20,})\b/ },
  { kind: 'private-key', re: /(-----BEGIN [A-Z ]*PRIVATE KEY-----)/ },
  { kind: 'bearer-token', re: /\b(Bearer\s+[A-Za-z0-9._-]{16,})/ },
  {
    kind: 'assigned-secret',
    re: /\b(?:api[_-]?key|secret|password|passwd|token|auth)\b\s*[:=]\s*['"]([^'"]{8,})['"]/i,
  },
];

function mask(value) {
  if (value.length <= 8) return '********';
  return value.slice(0, 4) + '…' + value.slice(-2) + ` (${value.length} chars)`;
}

function scanSecrets(line) {
  const hits = [];
  for (const { kind, re } of SECRET_PATTERNS) {
    const m = line.match(re);
    if (m) hits.push({ kind, masked: mask(m[1]) });
  }
  return hits;
}

function stripPrefix(p) {
  if (p === '/dev/null') return null;
  return p.replace(/^[ab]\//, '');
}

/**
 * Parse unified diff text.
 * @returns {{files: Array, totals: object}}
 */
function parseDiff(text) {
  const files = [];
  let cur = null;
  let inHunk = false;

  const push = () => { if (cur) files.push(cur); cur = null; inHunk = false; };

  for (const raw of text.split(/\r?\n/)) {
    const gitHead = raw.match(/^diff --git a\/(.+?) b\/(.+)$/);
    if (gitHead) {
      push();
      cur = {
        oldPath: gitHead[1], newPath: gitHead[2],
        added: 0, removed: 0, hunks: 0,
        binary: false, newFile: false, deletedFile: false,
        renamed: false, modeChange: null, secrets: [],
      };
      continue;
    }
    if (!cur) {
      // Plain `diff -u` without git headers: start a file at ---/+++.
      const oldHead = raw.match(/^---\s+(\S+)/);
      if (oldHead) {
        cur = {
          oldPath: stripPrefix(oldHead[1]), newPath: null,
          added: 0, removed: 0, hunks: 0,
          binary: false, newFile: false, deletedFile: false,
          renamed: false, modeChange: null, secrets: [],
        };
      }
      continue;
    }
    if (/^Binary files .* differ$/.test(raw) || raw === 'GIT binary patch') {
      cur.binary = true; continue;
    }
    if (/^new file mode/.test(raw)) { cur.newFile = true; continue; }
    if (/^deleted file mode/.test(raw)) { cur.deletedFile = true; continue; }
    const renameFrom = raw.match(/^rename from (.+)$/);
    if (renameFrom) { cur.renamed = true; cur.oldPath = renameFrom[1]; continue; }
    const renameTo = raw.match(/^rename to (.+)$/);
    if (renameTo) { cur.renamed = true; cur.newPath = renameTo[1]; continue; }
    const oldMode = raw.match(/^old mode (\d+)$/);
    if (oldMode) { cur.modeChange = { from: oldMode[1], to: null }; continue; }
    const newMode = raw.match(/^new mode (\d+)$/);
    if (newMode && cur.modeChange) { cur.modeChange.to = newMode[1]; continue; }
    const minus = raw.match(/^---\s+(\S+)/);
    if (minus && !inHunk) {
      const p = stripPrefix(minus[1]);
      if (p === null) cur.newFile = true; else if (!cur.renamed) cur.oldPath = p;
      continue;
    }
    const plus = raw.match(/^\+\+\+\s+(\S+)/);
    if (plus && !inHunk) {
      const p = stripPrefix(plus[1]);
      if (p === null) cur.deletedFile = true; else if (!cur.renamed) cur.newPath = p;
      continue;
    }
    if (/^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/.test(raw)) {
      cur.hunks += 1; inHunk = true; continue;
    }
    if (!inHunk) continue;
    if (raw.startsWith('+')) {
      cur.added += 1;
      for (const hit of scanSecrets(raw.slice(1))) {
        cur.secrets.push({ ...hit, line: raw.slice(1).trim().slice(0, 0) || undefined });
      }
    } else if (raw.startsWith('-')) {
      cur.removed += 1;
    }
  }
  push();

  for (const f of files) {
    // Drop the placeholder key; secrets carry kind + masked value only.
    for (const s of f.secrets) delete s.line;
    f.path = f.deletedFile ? f.oldPath : (f.newPath || f.oldPath);
    f.churn = f.added + f.removed;
  }
  files.sort((a, b) => b.churn - a.churn);

  const totals = {
    files: files.length,
    added: files.reduce((n, f) => n + f.added, 0),
    removed: files.reduce((n, f) => n + f.removed, 0),
    binary: files.filter((f) => f.binary).length,
    secrets: files.reduce((n, f) => n + f.secrets.length, 0),
  };
  return { files, totals };
}

function flagsFor(file, opts = {}) {
  const hugeAt = opts.hugeAt ?? 500;
  const flags = [];
  if (file.binary) flags.push('binary');
  if (file.newFile) flags.push('new');
  if (file.deletedFile) flags.push('deleted');
  if (file.renamed) flags.push('renamed');
  if (file.modeChange) flags.push(`mode ${file.modeChange.from}→${file.modeChange.to}`);
  if (file.churn >= hugeAt) flags.push(`huge (${file.churn} lines)`);
  if (file.secrets.length) flags.push(`⚠ ${file.secrets.length} secret-like`);
  return flags;
}

function toMarkdown(report, opts = {}) {
  const { files, totals } = report;
  const lines = [
    `**${totals.files} file(s)** · +${totals.added} / −${totals.removed}` +
      (totals.binary ? ` · ${totals.binary} binary` : '') +
      (totals.secrets ? ` · ⚠ ${totals.secrets} secret-like line(s)` : ''),
    '',
    '| File | + | − | Flags |',
    '| --- | ---: | ---: | --- |',
  ];
  for (const f of files) {
    const name = f.renamed && f.oldPath !== f.newPath
      ? `${f.oldPath} → ${f.newPath}` : f.path;
    lines.push(`| \`${name}\` | ${f.added} | ${f.removed} | ${flagsFor(f, opts).join(', ')} |`);
  }
  const secretFiles = files.filter((f) => f.secrets.length);
  if (secretFiles.length) {
    lines.push('', 'Secret-like added lines (masked):');
    for (const f of secretFiles) {
      for (const s of f.secrets) lines.push(`- \`${f.path}\` — ${s.kind}: ${s.masked}`);
    }
  }
  return lines.join('\n') + '\n';
}

module.exports = { parseDiff, flagsFor, toMarkdown, scanSecrets, mask };
