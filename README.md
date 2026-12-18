# diff-peek

Zero-dependency Node CLI that inspects a unified diff before you review it:
per-file churn sorted biggest-first, flags for binary blobs / renames / mode
changes / huge files, and secret-looking **added** lines — always masked,
the raw value never appears in the report.

## Usage

```sh
git diff HEAD~1 | diff-peek          # Markdown table (default)
git diff --staged | diff-peek --json # machine-readable
diff-peek changes.patch              # from a patch file
diff-peek --git --staged             # run git diff yourself
diff-peek --check changes.patch      # exit 1 if a secret-like line was added
diff-peek --huge 200 changes.patch   # flag files with >=200 changed lines
```

Example output:

```md
**3 file(s)** · +42 / −17 · 1 binary · ⚠ 1 secret-like line(s)

| File | + | − | Flags |
| --- | ---: | ---: | --- |
| `src/app.js` | 40 | 15 | |
| `logo.png` | 0 | 0 | binary, new |
| `.env` | 2 | 2 | ⚠ 1 secret-like |

Secret-like added lines (masked):
- `.env` — aws-access-key: AKIA…LE (20 chars)
```

## What it flags

- **binary** files, **new** / **deleted** files, **renames** (`old → new`)
- **mode changes** (e.g. `100644→100755`)
- **huge** files at or over `--huge` changed lines (default 500)
- **secret-like added lines**: AWS access keys, GitHub tokens, `sk-` keys,
  private-key headers, bearer tokens, and `api_key/secret/password/token = "…"`
  assignments. Removed lines are never flagged — deleting a secret is good.

Works on `git diff` output and plain `diff -u` patches. Node 18+, no deps.

## Library

```js
const { parseDiff, toMarkdown } = require('diff-peek');
const report = parseDiff(patchText); // { files, totals }
console.log(toMarkdown(report));
```

## Tests

```sh
npm test   # node --test, 9 tests
```

MIT licensed.
