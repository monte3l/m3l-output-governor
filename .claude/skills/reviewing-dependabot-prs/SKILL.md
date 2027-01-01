---
name: reviewing-dependabot-prs
description: >-
  Reviews every open Dependabot pull request, classifies each by semver bump
  level and CI check status, and proposes merge/hold/close per PR -- then
  acts only on the batch the user confirms, never a PR the user didn't
  approve. Use for /reviewing-dependabot-prs, "review the dependabot PRs",
  "triage dependency updates", or when several Dependabot PRs have
  accumulated. GitHub stance: gh CLI.
---

Triage every open Dependabot pull request in this repository: classify each
by how risky its bump is and whether its checks are green, propose an
action per PR, then act only on the batch the user actually confirms. This
skill never merges or closes a PR the user hasn't approved, and never
guesses at a version bump's safety from the checks alone -- a major bump is
always held for a human look, checks or no checks.

## Repo facts that change a decision

- **Ecosystems** (`.github/dependabot.yml`): `github-actions` at `/` (weekly,
  7-day cooldown), `npm` for `/tools/ci` (pins
  `@anthropic-ai/claude-code`) and `npm` for `/tools/fuzz` (pins
  fast-check), both with a 1-day cooldown. All use the `ci` commit prefix, so
  titles read `ci: Bump <package> from <old> to <new>`.
- **Patch and minor updates are grouped and merge themselves.** They arrive as
  one `minor-and-patch` PR per ecosystem entry each week, and
  `dependabot-automerge.yml` approves it and turns on auto-merge. GitHub merges
  it once the required checks pass. A major update is a PR of its own, gets the
  `major-update` label and waits for a person.
- **An update to a sensitive tool or folder waits for a person, whatever its
  size.** Here that is every `/tools/ci` bump, because Claude Code is a sensitive
  tool. A patch or minor one gets no label, and the auto-merge run says why it
  was held. The lists are under "Dependabot auto-merge" in
  [the organization's blueprint](https://github.com/monte3l/.github/blob/main/blueprint/README.md#dependabot-auto-merge).
- **So this skill is for the PRs left open**: a major update, an update to a
  sensitive tool or folder, a PR with a failing check, and one the auto-merge
  workflow held for another reason, for example because someone else pushed a
  commit to it. A green patch or minor PR with auto-merge on needs nothing:
  report it as merging by itself.
- **A `/tools/ci` bump changes the Claude Code version CI validates against**
  (`claude plugin validate --strict .`). Even at patch/minor, tell the user to
  read the Claude Code changelog before approving it.
- **A `github-actions` bump must keep the full commit SHA pin with its version
  comment** (`uses: owner/repo@<sha> # vX`). Check the diff; `workflow-lint`
  (actionlint + zizmor) is the backstop. A tag-only pin is a hold.
- **Required checks** are `verify` (aggregate of `checks`, `node-lts-1`,
  `node-lts-2`, `fuzz`, `plugin` and `dco`), `Dependency Review`, `Secret scan`,
  `DCO sign-off`, `Commit lint` and the CodeQL results. Other workflows (`reuse`,
  `workflow-lint`) also appear in the rollup and count toward red/green.
- **The DCO check lets Dependabot PRs carry the bot as author**, so a missing
  human sign-off on one is expected, not a failure.

## Steps

### 1 — List every open Dependabot PR

```bash
gh pr list --search "author:app/dependabot" --state open --limit 100 --json \
  number,title,body,labels,autoMergeRequest,headRefName,isDraft,mergeable,statusCheckRollup
```

`--limit 100` avoids `gh pr list`'s 30-result default silently truncating a
large backlog. If this returns nothing, report that there is nothing to
triage and stop.

### 2 — Classify each PR's bump level

Dependabot's own titles follow `Bump <package> from <old> to <new>` (or
`Bump <package> in <dir> from <old> to <new>` for a monorepo/directory-scoped
config) -- but a project with a `commit-message.prefix` in its
`dependabot.yml` gets a prefixed, often-lowercased title instead, e.g.
`chore(deps): bump <package> from <old> to <new>`. Match case-insensitively
and allow an optional prefix before `bump`, then parse `<old>`/`<new>` and
compare them as semver:

- **major**: the leftmost _non-zero_ version segment differs (not simply
  the first segment -- under semver a `0.x` package treats its second
  segment as breaking, so `0.3.0 -> 0.4.0` is major, not minor). A major
  bump is a breaking-change risk by definition, regardless of check status.
- **minor**/**patch**: lower risk, but still gated on checks (next step).
- **grouped** (the title names a group, or several packages, instead of one
  version pair): read each `from <old> to <new>` line in the PR body and use the
  **largest** bump among them. If any package's versions cannot be read, the
  whole PR is unknown.
- **unparseable** (a non-semver ecosystem, or a title and body that don't
  give the versions even with the prefix/case allowance above): mark it **unknown** and never guess a risk
  level for it -- always propose _hold_ for a human look, and say why
  parsing failed.

### 3 — Classify each PR's check status and mergeability

`statusCheckRollup` mixes two entry shapes: a GitHub Actions **check run**
(carries `conclusion`) and a third-party **commit status** (carries `state`
instead -- no `conclusion` field at all). Read whichever field the entry
actually has, and reduce the whole set to one of:

- **green**: every entry's `conclusion` is `SUCCESS`, `NEUTRAL`, or
  `SKIPPED` (not a failure), or its `state` is `SUCCESS`.
- **red**: at least one entry's `conclusion` is `FAILURE`, `CANCELLED`,
  `TIMED_OUT`, `ACTION_REQUIRED`, `STARTUP_FAILURE`, or `STALE`, or its
  `state` is `FAILURE`/`ERROR`.
- **pending**: at least one entry is still queued/in-progress (`conclusion`
  absent, or `state: PENDING`) and none are red.
- **no checks configured**: `statusCheckRollup` is empty -- this is _not_
  the same as green; propose **hold** and say the repository has no CI
  configured for this PR, rather than treating silence as success.

Also read `mergeable`: a PR reported as `CONFLICTING` is never proposed for
merge regardless of bump level or check status. A draft PR (`isDraft:
true`) is never proposed for merge either.

### 4 — Propose an action per PR

| Bump level          | Checks    | Mergeable        | Draft | Proposal                                              |
| ------------------- | --------- | ---------------- | ----- | ----------------------------------------------------- |
| patch/minor, auto-merge on | not red | yes        | no    | **none** -- it merges by itself                       |
| patch/minor         | green     | yes              | no    | **merge** -- say why auto-merge is off, if known      |
| patch/minor         | red       | any              | no    | **hold** -- name the failing check                    |
| patch/minor         | pending   | any              | no    | **hold** -- checks still running, re-check later      |
| patch/minor         | no checks | any              | no    | **hold** -- no CI configured, needs a human look      |
| any                 | any       | no (conflicting) | any   | **hold** -- merge conflict, needs a rebase/human look |
| major               | any       | any              | no    | **hold** -- breaking-change risk, needs a human read  |
| unknown/unparseable | any       | any              | any   | **hold** -- couldn't classify the bump safely         |
| any                 | any       | any              | yes   | **skip** -- draft PR                                  |

For a **held** PR whose changelog or release notes look clearly abandoned,
irrelevant, or superseded by a newer PR for the same package, note **close**
as an alternative to raise with the user in the next step -- this skill
never closes a PR on its own initiative, only on explicit confirmation.

### 5 — Present the report and confirm the batch

Show one table: PR number, title, bump level, check status, mergeable,
proposed action. Then ask the user which of the **merge**-proposed PRs to
actually merge, and separately whether any **held** PR should instead be
**closed** -- offer "all of them", a subset by number, or none for each.
Never treat silence or a general "looks good" as consent to act; get an
explicit list or an explicit "yes, all of them" for merges, and a separate
explicit confirmation for any close.

### 6 — Act only on the confirmed batch

For each confirmed merge:

```bash
gh pr merge <number>
```

This adds the PR to the `main` merge queue, which squashes it into one commit
named after its title. Pass no merge method, because the queue sets it. `main`
needs an approval from someone other than the PR's author, so a Dependabot PR
the user confirms here may still need that review: the command then turns on
auto-merge and the PR waits for it. Report that PR as waiting for review and
continue with the rest of the batch. Never pass `--admin`, which bypasses the
queue and the ruleset. If `gh pr merge` reports the PR isn't mergeable (a
conflict, a newly-failed check since step 1), report that PR's failure and
continue rather than aborting the batch.

For each confirmed close:

```bash
gh pr close <number> --comment "<one-line reason from step 4>"
```

### 7 — Report outcomes

Summarize what was merged, what is waiting on a review, what was closed,
and what was held or skipped, with a one-line reason for every held/skipped/
closed PR.
