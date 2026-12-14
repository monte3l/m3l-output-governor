# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

**This file lives in `.claude/`, not the repository root.** The repository root is the plugin root, and `claude plugin validate --strict .` fails on a `CLAUDE.md` there.

## What this is

A Claude Code plugin that lowers the token cost of Claude Code's output side
without lowering the quality of the work. Today it does that by measurement
and one recorded eval: `scripts/measure.mjs` reads session transcripts and reports
where tokens go, and `evals/` holds a paired comparison of the built-in Concise
style, so the official levers (effort, a concise output style, subagents) are
chosen from data. It is a separate project from m3l-prompt-optimizer, which
rewrites typed prompts.

A tool-result shrinking hook was designed and **rejected**: over 359 real
sessions, Bash results of 8,000 characters or more carried about 2% of billed input
(`UNVERIFIED.md`, Closed item 2; re-measured with subagent transcripts in item 18: 2.4%; on transcripts after 2.1.307 in item 28: 3.7%). Do not rebuild it without rerunning
`scripts/measure.mjs` on a workload that clears 10% at the planned gate.

There is no package.json at the repository root, no build and no runtime dependency (the only
`package.json` files are in `tools/ci/`, which pins the Claude Code that CI uses,
`tools/deploy/`, which pins the wrangler that deploys the docs site, and `tools/fuzz/`,
which pins fast-check for the property tests).
Scripts are plain Node `.mjs`. The README is the user-facing spec.
`UNVERIFIED.md` records what was confirmed by a live check and what is open.

## Commands

| Command | What it does |
| --- | --- |
| `node --test "tests/*.test.mjs"` | Runs the unit tests. Pass a file path to run one |
| `node --test --experimental-test-coverage --test-coverage-include="scripts/**" --test-coverage-include="evals/**" --test-coverage-lines=80 --test-coverage-branches=80 --test-coverage-functions=80 "tests/*.test.mjs"` | The unit tests with the 80% coverage gate that `verify.yml` enforces (OpenSSF Silver). It measures about 90% lines today. CI also runs `editorconfig-checker -disable-indent-size` over tracked files, skipping `design/source/`, `design/tokens.css`, `design/SHA256SUMS`, `LICENSES/`, `*.jsonl` and lockfiles |
| `npm ci --prefix tools/fuzz --ignore-scripts`, then `node --test "tools/fuzz/*.test.js"` | The fast-check property tests of `measure.mjs`, the `fuzz` lane of `verify.yml`. `.js`, not `.mjs`, because OpenSSF Scorecard's Fuzzing check scans only `*.js` for the import. A failure prints the seed and the shrunk counterexample |
| `claude plugin validate --strict .` | Checks the plugin manifest. CI runs the Claude Code version pinned in `tools/ci/` (`npm ci --prefix tools/ci`, then put its `node_modules/.bin` first on `PATH`) |
| `node tools/ci/check-plugin-metadata.mjs --repo monte3l/m3l-output-governor` | The org's plugin metadata check, which `verify.yml` runs in the `plugin` lane: `description` in `.claude-plugin/plugin.json` equals the GitHub repository description, and `keywords`, if set, equal its topics. Needs `gh` signed in. It compares with the live repository, so change the GitHub setting first (`gh repo edit`), then the manifest. It lives in `tools/ci/`, not `bin/`, because a plugin's top-level `bin/` goes on the `PATH` of every user's Bash tool |
| `node design/source/docs-kit/build.mjs --check` | The docs site gate (writes nothing): links, every tracked `*.md` is a page or excluded with a reason, `design/SHA256SUMS`, the `design/local/` CSS rule, and `scripts/doc-parity.mjs`. CI runs it in `verify.yml` |
| `node design/source/docs-kit/build.mjs --out _site` | Builds the site locally. `_site/` is gitignored |
| `node scripts/doc-parity.mjs` | Only the doc-versus-code parity checks. Prints `ok` or each drift, exit 1 on drift |
| `node scripts/measure.mjs [--gate <chars>] [--project] <transcript.jsonl or directory…>` | Token baseline from session transcripts. `--project` means the current directory's transcript folder. Prints counts only |
| `node evals/summarize.mjs <results.jsonl>... [--base <arm> --candidate <arm>]` | Prints the P4 table from result rows, pooling several files. Free, deterministic (seeded bootstrap). `--base concise --candidate terse` for the custom style runs |
| `node evals/p4.mjs [--live]` | Default versus Concise on `claude-opus-5-5` at `medium`. **Without `--live` it is a dry run** that prints the plan and a cost estimate. `--live` spawns `claude -p` sessions and spends about $5 |
| `.github/bin/apply-repo-baseline.sh monte3l/m3l-output-governor` | Run from the `.github` repo checkout, read-only: compares this repository with the org baseline |

## Architecture

The per-file table and the constraints that are not obvious from one file are in
`.claude/rules/scripts.md`, which loads when you read or edit anything under `scripts/`,
`evals/`, `tests/`, `plugin-evals/` or `skills/`.

## Harness

Everything here lives under `.claude/`, which `evals/p4.mjs` (`EXCLUDED`) and
`docs.config.mjs` (`exclude`) both leave out, so none of it changes what a live eval
run sees or fails the docs check. There is no root `bin/` or `CLAUDE.md`: a
root `CLAUDE.md` fails `claude plugin validate --strict .`, and `bin/` is not excluded
from the eval fixture. Put harness files under `.claude/`, never beside it. The root
`docs/` holds reader-facing pages (governance, roadmap, architecture, assurance case),
all listed in `docs.config.mjs` `pages` and left out of the fixture.

The per-file table (every hook, agent, rule and skill under `.claude/`) is in
`.claude/rules/harness.md`, which loads when you read or edit anything under `.claude/`.

The five rule files in `.claude/rules/` are `scripts.md`, `harness.md`, `tests.md`,
`refactoring.md` and `sandbox-tests.md`; `harness.md` says when each one loads. Name a new
rule file here as well: m3l-groundwork's harness grader looks for `CLAUDE.md` at the
repository root, so it never checks this file.

`enabledPlugins` in `.claude/settings.json` lists `claude-plugins-official` plugins
only. The `m3l-*` plugins from the `monte3l` marketplace, this one included, stay out
of it: each contributor who wants one runs `claude plugin install <name>@monte3l --scope local`,
which enables it in the uncommitted `.claude/settings.local.json` for that clone only
(see `CONTRIBUTING.md`, "Building and testing").

### If a guard breaks

Every PreToolUse guard fails closed (`onFailure: "block"`): a hook that cannot start, times
out or exits unexpectedly blocks the call. So a hook with a missing import, or a
`settings.json` that names a file that is not there, blocks every Bash, Write and Edit call,
the commands that would fix it included. That has happened once. To recover, run the fix
as a `!` command in the prompt, which runs without the hooks, for example
`! git checkout -- .claude` or `! rm .claude/settings.json` for a settings file that was
never committed. To avoid it, run `node --test ".claude/tests/*.test.mjs"` before trusting
a change to a hook or to settings; they would have caught it.

Six hook files are verbatim copies from two sources. `require-signoff.sh` and
`guard-shared-checkout.mjs` are org starters in `monte3l/.github` (`blueprint/files/`), which
the template sync refreshes. `guard-secret-writes.mjs`, `guard-double-background.mjs`,
`guard-git-push-signed.mjs`, `guard-shell-portability.mjs` and the push guard's helper
`lib/signed-range.mjs` belong to m3l-groundwork (`templates/core/` and the `harness-extras`
pack), and its `--update` refreshes them, never the template sync (tracker: M3L-315). The four
groundwork `.mjs` guards also exit 2 on a payload that is not a JSON object
(`could not read the hook payload; blocking`), because `onFailure` covers a crash and not a
deliberate `exit 0`. If Claude Code ever stopped sending a JSON object on stdin, every Bash
call and file write would be refused: recover as above. Do not edit these files here; change
the source and let its sync or update refresh them.

Git workflow, enforced by the hooks above and by the `main` ruleset:

- **Every change goes through a PR**, from a `feat/`, `fix/`, `ci/`, `chore/` or `docs/`
  branch. `main` rejects direct pushes and needs one approval. A pull request lands
  through the merge queue, which squashes it, so its title becomes the commit
  release-please reads.
- **Commit with `git commit -s`** (`require-signoff.sh` refuses a commit without it; the `dco` lane of `verify.yml` needs a `Signed-off-by`)
  and with a signature (the ruleset rejects unsigned commits). Conventional Commits, a
  lowercase imperative subject, a prose body. `commit-lint.yml` checks the PR title and
  every non-merge commit subject on the branch, so a bad subject needs a new commit, not a
  retitled PR.
- **Releases are release-please's job.** `release.yml` (with `release-please-config.json`)
  bumps `.claude-plugin/plugin.json` `version`, writes `CHANGELOG.md` from the commits, and
  tags `m3l-output-governor--vX.Y.Z` as a draft. Never hand-edit either file's version or
  release sections. See "Releasing" in `CONTRIBUTING.md`.
- **Never force-push, never add a dependency, never hand-edit `design/source/`.**
- **Never write CommonJS, a secret or an `.env` file**; the hooks refuse them, from the
  Write and Edit tools and from Bash.
- **The guards are a safety net, not a sandbox.** The read-only guard covers only the three
  read-only agents (`Explore`, `code-reviewer`, `silent-failure-hunter`); the main session, `general-purpose` and plugin agents are not checked.
  Claude Code's own sandbox is the OS-level control for shell commands
  (https://code.claude.com/docs/en/sandboxing); it is not enabled here.

## Docs and style

- The repository follows **m3l-design** at the **vendored tier** (see
  `design/README.md`; `Version copied`). `design/source/`, `design/tokens.css`
  and `design/SHA256SUMS` are a verbatim copy: never hand-edit them. Move to a
  newer release with `bin/sync-design.sh vX.Y.Z <repo>` from an `m3l-design`
  checkout, and never add a live `@monte3l/m3l-design` dependency.
- **The docs site** (`output-governor.monte3l.com`) is built by the vendored kit
  from `docs.config.mjs`. A page is on the site only if it is in `pages`; every
  other tracked `*.md` must be in `exclude` with a reason, or `--check` fails.
  **Fix the source page, never the kit** (a kit bug goes to `m3l-design`). The
  kit renders h1 to h3, tables, fenced code, lists, blockquotes and alerts,
  footnotes and images, with no raw HTML and no italics.
- `skills/measure/SKILL.md` is a site page ("Measure skill prompt"). The kit drops its
  YAML frontmatter, and `scripts/doc-parity.mjs` still reads the file itself.
- When you change a flag, a default, an output field or a quoted number, update
  the README (or `evals/results.md`) in the same commit. `doc-parity.mjs` names
  what drifted. A quoted number that comes from the committed runs belongs in
  `NUMBER_TABLE`; one that does not (the author's 36% thinking share, the 2%,
  2.4% and 3.7% baselines, the 359 sessions, post hoc re-scoring) cannot be derived and
  stays hand-kept.
- `tests/doc-parity.test.mjs`, `scripts/doc-parity.mjs`, `docs.config.mjs`,
  `design/source`, `docs/`, `plugin-evals/` and `tools/fuzz/` are left out of the P4 fixture
  (`EXCLUDED` in `evals/p4.mjs`), so a docs-site file or a plugin-eval case
  never changes what a live run sees.
- `reuse.yml` checks licensing against `REUSE.toml`, which covers `**` as MIT, so new
  files need no SPDX header. A third-party file needs its own annotation there.
- Bold, never italics or underlines; a GitHub alert matched to severity, at most
  two in a row, `[!CAUTION]` only for data loss or anything irreversible; plain
  direct sentences; tables for tabular data.
- When behaviour changes, update the README tables and, if a host behaviour is
  newly confirmed or open, `UNVERIFIED.md`.
- Run git, package and verify commands from inside this repository, never from the
  workspace root.
