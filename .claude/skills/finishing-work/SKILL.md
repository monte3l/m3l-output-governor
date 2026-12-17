---
name: finishing-work
description: >-
  Runs the post-merge close-out tail creating-prs doesn't: verifies the PR
  actually merged, returns to main and pulls, deletes the merged local
  branches, and prunes stale remote refs. Use for /finishing-work, "clean up
  after this PR", "the PR merged, wrap this up", "delete the merged
  branches", "prune stale remote refs", or when a merged branch or stale refs
  linger -- even when it sounds like a one-line git command, because deleting
  a branch that never merged loses work and this skill checks first. GitHub
  stance: gh CLI.
allowed-tools: Bash(git status --porcelain) Bash(git worktree list --porcelain) Bash(gh pr view *)
---

# finishing-work

`creating-prs` stops at an open PR, and nothing else checks whether it
merged or cleans up afterward. This skill is that owner. The `main` merge
queue squashes each PR into one new commit, so a merged branch's own commits
never become ancestors of `main`. Git alone cannot tell that the branch
merged: the proof is the PR's state on GitHub plus the check in Step 4.

## Steps

### 1 — Confirm the PR actually merged

```bash
gh pr view --json number,state,mergedAt,headRefName,baseRefName
```

- `state: "MERGED"` with a non-null `mergedAt`: proceed.
- `state: "OPEN"`: stop. It still needs checks or an approval, or it is
  waiting in the merge queue; the merge is not done.
- `state: "CLOSED"` with null `mergedAt`: stop. Closed without merging; ask
  whether the branch should still be cleaned up.

Record `number` and `headRefName`; every later step operates on that PR and
branch.

### 2 — Check for a linked worktree

```bash
git worktree list --porcelain
```

If a worktree has `headRefName` checked out and this session entered it with
`EnterWorktree`, use `ExitWorktree` (keep, don't remove) first, because
`git checkout main` fails while `main` is checked out in another worktree.
Then run `git config core.bare`; if it prints `true`, run
`git config --local core.bare false` (known Claude Code worktree bug). Plain
`git worktree add` checkouts: just `cd` back to the main checkout.

### 3 — Return to `main` and pull

```bash
git checkout main
git pull --ff-only
```

### 4 — Delete the merged branch

First make sure no backgrounded command (a push, a check run) is still
running against the branch. Then confirm the merged PR held every commit on
it. GitHub keeps the PR's last commit at `pull/<number>/head`, even after the
remote branch is deleted:

```bash
git fetch origin pull/<number>/head
git log <headRefName> ^FETCH_HEAD ^origin/main --oneline
```

A non-empty result is a commit the PR never merged, about to be abandoned;
stop and ask. Comparing with `origin/main` alone proves nothing here, because
after a squash it lists every commit on the branch.

If Step 2 found a linked worktree, remove it before the branch (git refuses
to delete a checked-out branch). Confirm with the user before `remove` or
`unlock`, since gitignored files exist only in that worktree:

```bash
git -C <worktree-path> status --porcelain   # must be empty
git worktree unlock <worktree-path>         # only if locked, after confirming
git worktree remove <worktree-path>         # confirm first
git worktree prune
```

Then delete the branch, once the user confirms:

```bash
git branch -D <headRefName>
```

It takes `-D` because `git branch -d` looks for the branch's own commits in
its upstream or in `main`, so it refuses a squashed branch once the remote
copy is gone. `-D` checks nothing: use it only when Step 1 showed `MERGED` and
the `git log` above printed nothing. Never delete an unmerged branch.

### 5 — Prune and sweep other merged branches

```bash
git fetch --prune
git branch -vv
```

A branch marked `: gone]` lost its remote copy, which GitHub deletes on merge.
That makes it a candidate, not proof, because a closed PR's branch can be
deleted too. `git branch --merged main` misses squashed branches, so look up
each candidate's PR instead:

```bash
gh pr list --state merged --head <branch> --json number,mergedAt
```

If it lists a PR, run the Step 4 check with that number. Show the user the
branches that pass, and delete them as in Step 4 once they confirm. Leave
every other branch.

### 6 — Report

One line: worktree removed (if any), branches deleted (or kept, with why),
refs pruned.

## Notes

Every destructive step asks first. A cautious tail beats none.
