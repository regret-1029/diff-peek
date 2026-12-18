# diff-peek skill

Inspect a unified diff before reviewing or committing it.

## When to use
- Summarising what a patch / PR / commit actually changes, biggest files first.
- Pre-commit or CI guard: fail if a secret-looking line was added.
- Checking for accidental binary blobs, mode changes, or huge generated files.

## Commands
```sh
git diff HEAD~1 | node bin/diff-peek.js            # Markdown summary
git diff --staged | node bin/diff-peek.js --check  # exit 1 on secret-like adds
node bin/diff-peek.js --json changes.patch         # structured report
node bin/diff-peek.js --git --staged               # let it run git diff
```

Secret values are always masked in output; never paste the raw diff line
into a report when diff-peek flags it.
