'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parseDiff, flagsFor, toMarkdown, scanSecrets } = require('../lib/diff.js');

const SAMPLE = `diff --git a/src/app.js b/src/app.js
index 111..222 100644
--- a/src/app.js
+++ b/src/app.js
@@ -1,3 +1,4 @@
 const a = 1;
-const b = 2;
+const b = 3;
+const c = 4;
diff --git a/logo.png b/logo.png
new file mode 100644
index 000..333
Binary files /dev/null and b/logo.png differ
diff --git a/old.txt b/new.txt
similarity index 90%
rename from old.txt
rename to new.txt
diff --git a/run.sh b/run.sh
old mode 100644
new mode 100755
diff --git a/gone.js b/gone.js
deleted file mode 100644
--- a/gone.js
+++ /dev/null
@@ -1,2 +0,0 @@
-x
-y
`;

test('per-file added/removed counts', () => {
  const { files, totals } = parseDiff(SAMPLE);
  const app = files.find((f) => f.path === 'src/app.js');
  assert.equal(app.added, 2);
  assert.equal(app.removed, 1);
  assert.equal(app.hunks, 1);
  assert.equal(totals.files, 5);
  assert.equal(totals.added, 2);
  assert.equal(totals.removed, 3);
});

test('binary, rename, mode, delete flags', () => {
  const { files } = parseDiff(SAMPLE);
  const by = (p) => files.find((f) => f.path === p);
  assert.equal(by('logo.png').binary, true);
  assert.equal(by('logo.png').newFile, true);
  assert.equal(by('new.txt').renamed, true);
  assert.equal(by('new.txt').oldPath, 'old.txt');
  assert.deepEqual(by('run.sh').modeChange, { from: '100644', to: '100755' });
  assert.equal(by('gone.js').deletedFile, true);
  assert.equal(by('gone.js').removed, 2);
});

test('files sorted by churn desc', () => {
  const { files } = parseDiff(SAMPLE);
  assert.equal(files[0].path, 'src/app.js');
});

test('secret-like added lines are flagged and masked', () => {
  const patch = `diff --git a/.env b/.env
--- a/.env
+++ b/.env
@@ -0,0 +1,2 @@
+AWS_KEY=AKIAIOSFODNN7EXAMPLE
+api_key = "supersecretvalue123"
`;
  const { files, totals } = parseDiff(patch);
  assert.equal(totals.secrets, 2);
  const kinds = files[0].secrets.map((s) => s.kind).sort();
  assert.deepEqual(kinds, ['assigned-secret', 'aws-access-key']);
  const md = toMarkdown(parseDiff(patch));
  assert.ok(!md.includes('AKIAIOSFODNN7EXAMPLE'));
  assert.ok(!md.includes('supersecretvalue123'));
  assert.ok(md.includes('secret-like'));
});

test('removed secret lines are not flagged', () => {
  const patch = `diff --git a/.env b/.env
--- a/.env
+++ b/.env
@@ -1 +1 @@
-AWS_KEY=AKIAIOSFODNN7EXAMPLE
+AWS_KEY=
`;
  assert.equal(parseDiff(patch).totals.secrets, 0);
});

test('plain diff -u without git headers', () => {
  const patch = `--- a/one.txt
+++ b/one.txt
@@ -1 +1 @@
-old
+new
`;
  const { files } = parseDiff(patch);
  assert.equal(files.length, 1);
  assert.equal(files[0].path, 'one.txt');
  assert.equal(files[0].added, 1);
});

test('huge flag threshold', () => {
  const big = { binary: false, newFile: false, deletedFile: false, renamed: false,
    modeChange: null, churn: 600, secrets: [] };
  assert.ok(flagsFor(big).some((f) => f.startsWith('huge')));
  assert.equal(flagsFor(big, { hugeAt: 1000 }).length, 0);
});

test('scanSecrets kinds', () => {
  assert.equal(scanSecrets('token ghp_abcdefghijklmnopqrstuvwxyz0123')[0].kind, 'github-token');
  assert.equal(scanSecrets('-----BEGIN RSA PRIVATE KEY-----')[0].kind, 'private-key');
  assert.equal(scanSecrets('const x = 1;').length, 0);
});

test('empty diff', () => {
  const { files, totals } = parseDiff('');
  assert.equal(files.length, 0);
  assert.equal(totals.added, 0);
  assert.ok(toMarkdown(parseDiff('')).includes('0 file(s)'));
});
