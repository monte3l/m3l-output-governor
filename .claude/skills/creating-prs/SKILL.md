---
name: creating-prs
description: >-
  Verifies quality gates, pushes the branch, opens a PR with a Conventional
  Commit title and the repo's PR template body, then reports its URL and check
  status.
  Use for /creating-prs, "open a PR", "create a pull request", "ship this for
  review", or after finishing a fix. Requires gh CLI auth.
---

# creating-prs

Takes a branch with committed work from "ready" to "opened and gated". Every
change to `main` goes through a PR, and a PR merges only with the required
checks green and one approval from someone other than the author, so
this skill opens the PR and stops. Assumes `starting-work` already put you on
the right branch.

## Steps

### 1 — Preflight

Confirm you are not on `main` and `git status --porcelain` is empty (or
everything is intentionally staged). Confirm every commit is signed off and
signed: `git log origin/main..HEAD --format='%h %G? %(trailers:key=Signed-off-by)'`
shows `G` and a trailer on each non-merge commit. A missing sign-off fails the
`dco` job; an unsigned commit is rejected by the `main` ruleset.

### 2 — Resync with `origin/main`

The ruleset does not require an up-to-date branch, because the merge queue
tests each PR on top of the latest `main`. Resyncing first surfaces conflicts
before the review.

```bash
git fetch origin
git rebase origin/main   # only while the branch has never been pushed
git merge origin/main    # once it has been pushed
```

Run one of the two. A rebase rewrites the commits, so a branch that is already
on GitHub would then need a force-push, which this repository never does. The
merge queue squashes the pull request, so the merge commit leaves no trace on
`main`.

### 3 — Run the quality gate

Run every row of the first table under "Commands" in `.claude/CLAUDE.md`, in
order. That table is the full check and the only list to keep current, so it is
not repeated here. The property tests need
`npm ci --prefix tools/fuzz --ignore-scripts` first. Run `reuse lint` too where
`reuse` is installed, because `reuse.yml` checks it. If a command cannot run on
this machine, say which one and why in the pull request.

CI uses the Claude Code version pinned in `tools/ci/`
(`npm ci --prefix tools/ci`, then put its `node_modules/.bin` first on
`PATH`); a different local version can disagree with CI. Fix everything
before pushing. If the change touched a flag, default, output field or
quoted number, confirm the README, `evals/results.md` or `UNVERIFIED.md`
changed in the same branch.

### 4 — Pre-push review (optional)

For a non-trivial diff, offer a `code-reviewer` pass over the diff (and
`silent-failure-hunter` if it has error-handling paths). Fix Must-fix items
before pushing.

### 5 — Push

```bash
git push -u origin <branch>
```

The `guard-git-push-signed` hook blocks pushing unsigned commits. Never
force-push, `--force-with-lease` included. If the push is rejected because the
remote branch has commits you lack, fetch and merge them, then push again.

### 6 — Title and body

Read `git log origin/main..HEAD --oneline`. The title is a Conventional
Commit summarizing the PR as a whole: `<type>(<scope>): <subject>`,
imperative, lowercase, ≤ 70 chars. The `main` merge queue squashes the pull
request into one commit named after its title, so the title is what reaches
the release notes and sets the version bump: a breaking change needs its `!`
there.

Read `.github/pull_request_template.md` and fill it in: the "What and why"
section in prose, and tick only the checklist items you actually verified.
End the body with the attribution line from the session's system reminder.

### 7 — Submit

```bash
gh pr create --title "<title>" --body "$(cat <<'EOF2'
<body>
EOF2
)"
```

### 8 — Report

```bash
gh pr view --json url,mergeable,mergeStateStatus
gh pr checks
```

If `mergeable` is `CONFLICTING`, resolve it. Report the PR URL and the check
status to the user, and say it needs one approval from someone other
than the author. Do **not** merge and do **not** enable auto-merge unless the
user explicitly asks; if they do, run `gh pr merge <number>`, which adds the
PR to the `main` merge queue. Pass no merge method, because the queue sets it.
Run before the required checks and the approval are in, the command turns on
auto-merge instead, so it needs the same explicit ask. After it merges,
`finishing-work` takes over. On a red check, use `triaging-ci`.

## Notes

- Use the `gh` CLI for every GitHub operation, not the raw REST API.
- Open an issue first for anything beyond a small fix (see `CONTRIBUTING.md`).
