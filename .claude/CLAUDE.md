# CLAUDE.md

<!-- The sections follow blueprint/claude-md-reference.md in monte3l/.github, which says when each
one earns its lines. Claude Code strips these comments, so they cost no context. -->

m3l-output-governor is a Claude Code plugin that lowers the token cost of Claude Code's output side
without lowering the quality of the work. It does that by measurement: `scripts/measure.mjs` reads
session transcripts and reports where tokens go, and `evals/` holds recorded paired comparisons of
output styles, so the official levers (effort, a concise output style, subagents) are chosen from
data. It is a separate project from m3l-prompt-optimizer, which rewrites typed prompts.

The README is the user-facing spec. `UNVERIFIED.md` records what a live check confirmed and what is
still open.

## Tech stack

- Plain Node ES modules (`.mjs`), with no build and no runtime dependency. `.node-version` is the
  authority for development and CI. CI also runs the unit tests on the two older LTS lines.
- There is no `package.json` at the root. The only two pin CI tools: Claude Code in `tools/ci/` and
  fast-check in `tools/fuzz/`.

## Environment setup

```bash
npm ci --prefix tools/fuzz --ignore-scripts   # fast-check, for the property tests
npm ci --prefix tools/ci                      # the Claude Code version CI uses; put its node_modules/.bin first on PATH
```

`enabledPlugins` in `.claude/settings.json` lists `claude-plugins-official` plugins only. The
`m3l-*` plugins from the `monte3l` marketplace, this one included, stay out of it: each contributor
who wants one runs `claude plugin install <name>@monte3l --scope local`, which enables it in the
uncommitted `.claude/settings.local.json` for that clone only.

## Commands

There is no single check command. The first table is the full check, in order. Run all of it before a
pull request, and all of it must pass.

| Check | Command |
| --- | --- |
| Unit tests, with the 80% coverage gate (OpenSSF Silver) | `node --test --experimental-test-coverage --test-coverage-include="scripts/**" --test-coverage-include="evals/**" --test-coverage-lines=80 --test-coverage-branches=80 --test-coverage-functions=80 "tests/*.test.mjs"` |
| `.editorconfig` style | `editorconfig-checker -disable-indent-size`, with the `-exclude` pattern in `verify.yml`. CI installs the binary |
| Harness tests | `node --test ".claude/tests/*.test.mjs"` |
| Docs | `node tools/ci/check.mjs`: doc-versus-code parity, relative links and anchors, no italics, no open fences, alert runs, and `design/SHA256SUMS`. It writes nothing |
| Property tests of `measure.mjs` | `node --test "tools/fuzz/*.test.js"`. A failure prints the seed and the shrunk counterexample |
| Plugin manifest | `claude plugin validate --strict .` |
| Plugin metadata | `node tools/ci/check-plugin-metadata.mjs --repo monte3l/m3l-output-governor`. Needs `gh` signed in, which the macOS sandbox hides: there, read the `Plugin` lane in CI instead |

| Other command | When |
| --- | --- |
| `node --test tests/measure.test.mjs` | One test file, while you work |
| `node scripts/doc-parity.mjs` | Only the parity checks. Prints `ok` or each drift |
| `node scripts/measure.mjs [--gate <chars>] [--project] <transcript.jsonl or directory…>` | A token baseline, counts only. `--project` means the current directory's transcript folder |
| `node evals/summarize.mjs <results.jsonl>... [--base <arm> --candidate <arm>]` | The P4 table from result rows, pooling several files. Free and deterministic. `--base concise --candidate terse` for the custom style runs |
| `node evals/p4.mjs` | A dry run that prints the plan and a cost estimate. `--live` spawns `claude -p` sessions and spends about $5: get approval for the cost first |
| `.github/bin/apply-repo-baseline.sh monte3l/m3l-output-governor` | Compares this repository with the org baseline, read-only. Run it from the folder that holds the `monte3l/.github` checkout |

## Conventions

- **The repository root is the plugin root.** A `CLAUDE.md` there fails
  `claude plugin validate --strict .`, so this file lives in `.claude/`. A root `bin/` would go on the
  `PATH` of every user's Bash tool, so CI scripts live in `tools/ci/`.
- **Put harness files under `.claude/`, never beside it.** `EXCLUDED` in `evals/p4.mjs` leaves that
  folder out of the eval fixture, so a harness change never changes what a live run sees. It also
  leaves out `docs/`, `plugin-evals/`, `tools/fuzz/`, the vendored design files and the docs check
  with its tests. A new file of those kinds needs an entry there.
- **When you change a flag, a default, an output field or a quoted number, update the README or
  `evals/results.md` in the same commit.** `doc-parity.mjs` names what drifted. A quoted number that
  comes from the committed runs belongs in its `NUMBER_TABLE`. One that does not (the author's 36%
  thinking share, the 2%, 2.4% and 3.7% baselines, the 359 sessions, post hoc re-scoring) cannot be
  derived and stays hand-kept.
- When behaviour changes, update the README tables and, if a host behaviour is newly confirmed or
  open, `UNVERIFIED.md`.
- **When the docs check fails, fix the page, never the check.** The docs are the Markdown in this
  repository, which GitHub renders. There is no docs site.
- Markdown follows m3l-design: bold, never italics or underlines (`ITALICS_ALLOWED` in
  `tools/ci/check.mjs` lists the exceptions), GitHub alerts matched to severity and at most two in a
  row, `[!CAUTION]` only for data loss or anything irreversible, plain direct sentences, tables for
  tabular data.
- **Never hand-edit `design/source/`, `design/tokens.css` or `design/SHA256SUMS`.** They are a verbatim
  copy of m3l-design at the vendored tier. Move to a newer release with
  `bin/sync-design.sh vX.Y.Z <repo>` from an `m3l-design` checkout, and never add a live
  `@monte3l/m3l-design` dependency.
- Never add a dependency. Having none is part of why the plugin is safe to install.
- Never write CommonJS. A hook refuses it from the Write and Edit tools, but not from Bash.
- `tools/ci/lib/markdown-checks.mjs` is a copy of `bin/lib/markdown-checks.mjs` in `monte3l/.github`,
  with a private-use character in place of a NUL sentinel. `tools/ci/lib/parity.mjs` is a copy of the
  docs kit's parity helpers. A fix upstream belongs here too.
- The plugin's `description` equals the GitHub description, and its `keywords` equal the topics.
  Change GitHub first (`gh repo edit`), then `.claude-plugin/plugin.json`, because the metadata check
  reads the live repository.
- `REUSE.toml` covers `**` as MIT, so new files need no SPDX header. A third-party file needs its own
  annotation there.

## Testing

- Tests use `node:test` and `node:assert/strict`, offline, with synthetic transcripts. Real session
  data in a test would leak prompts and paths into git.
- The property tests are `.js`, not `.mjs`, because OpenSSF Scorecard's Fuzzing check scans only
  `*.js` for the fast-check import.
- The sandbox rules in `.claude/rules/sandbox-tests.md` apply. The template sync keeps that file
  current, so change it in `monte3l/.github`, not here.

## Git workflow

- Work in a worktree off a freshly fetched `origin/main`. `.claude/hooks/guard-shared-checkout.mjs`
  blocks edits and commits in the main checkout. Name the branch with a `feat/`, `fix/`, `ci/`,
  `chore/` or `docs/` prefix. Run commands from inside this repository, never from the folder above.
- **Every change goes through a pull request.** `main` rejects direct pushes and needs one approval.
  The merge queue squashes, so the title becomes the commit release-please reads.
- **Commit with `git commit -s`, signed, as a Conventional Commit**, with a lowercase imperative
  subject and a prose body. A hook and the `dco` lane of `verify.yml` refuse a missing
  `Signed-off-by`, and the ruleset rejects unsigned commits. `commit-lint.yml` checks the title and
  every non-merge commit subject on the branch, so a new title does not fix a bad subject.
- **Releases are release-please's job.** `release.yml` bumps `version` in
  `.claude-plugin/plugin.json`, writes `CHANGELOG.md` and tags `m3l-output-governor--vX.Y.Z` as a
  draft. Never hand-edit that version or the release sections. See "Releasing" in `CONTRIBUTING.md`.
- Never force-push.

## Decisions

- **No hook that shrinks tool results.** One was designed and rejected: over 359 real sessions, Bash
  results of 8,000 characters or more carried about 2% of billed input (`UNVERIFIED.md`, Closed
  item 2). It was 2.4% with subagent transcripts (item 18) and 3.7% on transcripts after Claude Code
  2.1.307 (item 28). Do not rebuild it unless `scripts/measure.mjs` finds a workload that clears 10%
  at the planned gate.

## Security

- Never write a secret or an `.env` file. Hooks refuse both, from the Write and Edit tools and from
  Bash.
- **The guards are a safety net, not a sandbox.** They check the text of a call. The read-only guard
  covers only `Explore`, `code-reviewer` and `silent-failure-hunter`, not the main session,
  `general-purpose` or plugin agents.
- Claude Code's own sandbox is the OS-level control for shell commands
  (https://code.claude.com/docs/en/sandboxing). Nothing in this repository turns it on. The
  organization does, so a contributor outside it may work without one.

### If a guard breaks

Every PreToolUse guard fails closed (`onFailure: "block"`): a hook that cannot start, times out or
exits unexpectedly blocks the call. So a hook with a missing import, or a `settings.json` that names a
file that is not there, blocks every Bash, Write and Edit call, the commands that would fix it
included. That has happened once.

- **To recover**, run the fix as a `!` command in the prompt, which runs without the hooks:
  `! git checkout -- .claude`, or `! rm .claude/settings.json` for a settings file that was never
  committed.
- **To avoid it**, run the harness tests before you trust a change to a hook or to settings.

Six hook files are verbatim copies. Do not edit them here: change the source, and its sync or update
refreshes them.

- From `monte3l/.github` (`blueprint/files/`), through the template sync: `require-signoff.sh` and
  `guard-shared-checkout.mjs`.
- From m3l-groundwork (`templates/core/` and the `harness-extras` pack), through its `--update` and
  never the template sync (tracker: M3L-315): `guard-secret-writes.mjs`,
  `guard-double-background.mjs`, `guard-shell-portability.mjs`, and `guard-git-push-signed.mjs` with
  its helper `lib/signed-range.mjs`. These four also exit 2 on a payload that is not a JSON object
  (`could not read the hook payload; blocking`), because `onFailure` covers a crash and not a
  deliberate `exit 0`. If Claude Code ever stopped sending one, every Bash call and file write would
  be refused: recover as above.

## Definition of done

- The full check under Commands passes. If a command cannot run, say which one and why.
- New behaviour has a test, and a bug fix has a regression test.

## Gotchas

<!-- Add a line here each time Claude gets something wrong twice: what it did, what is true.
Remove it when it is fixed. -->

- `guard-secret-writes.mjs` also blocks a Bash command it cannot read completely, even a read-only
  one such as a chain ending in `grep -v design/source`. Split it into plain steps, and do not weaken
  the guard.
- Run `gh` as its own Bash call and filter with `--jq`. Beside another command it stays in the
  sandbox, where its TLS check fails on macOS.
