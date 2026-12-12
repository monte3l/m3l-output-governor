---
paths:
  - "scripts/**"
  - "evals/**"
  - "tests/**"
  - "plugin-evals/**"
  - "skills/**"
---

# Architecture (`scripts/**`, `evals/**`)

> Loads when you read or edit `scripts/`, `evals/`, `tests/`, `plugin-evals/` or `skills/`. Moved word for word from `.claude/CLAUDE.md`, which keeps the overview, the commands and the recovery steps.

| File | Role |
| --- | --- |
| `scripts/measure.mjs` | `measure(files, { gateChars })` returns exact usage totals (including the thinking split from `usage.output_tokens_details.thinking_tokens`) and estimates derived from characters. The CLI wrapper parses arguments, resolves `--project` from the current directory, expands directories (including each session's `subagents/`), rejects unknown `--` flags with exit 2, and reports a count of unreadable paths on stderr |
| `tests/measure.test.mjs` | Synthetic transcripts: totals, duplicate message ids, the gate, the counts-only invariant, unreadable files, `expandPaths` (directories and `subagents/`), `projectDir`, and the CLI's flag handling and exit codes |
| `evals/p4.mjs` | `buildFixture()` makes a scratch copy (tracked files only) of this repo with a seeded `>` bug, two commits and an uncommitted diff; `TASKS` holds 8 prompts with objective checks; the runner pairs the arms it is given (`STYLES`: `concise` is built-in Concise, `terse` the custom style in `evals/styles/terse.md`, copied in by `addStyles`), stops at the first error row and resumes past valid ones. The T7 and T8 checks read the expected values from the fixture |
| `evals/summarize.mjs` | `summarize(rows, { base, candidate })` pairs a base and a candidate arm (default and concise unless told) by task and rep, drops errored runs, and returns totals, per-task medians and bootstrap intervals (5000 resamples, fixed seed 12345). The result keeps the keys `default` and `concise` for the base and candidate. `poolRuns` joins runs with renumbered reps; the CLI takes several files. `pairUp`, `validRows` and `toMarkdown` are exported too |
| `evals/p4-2026-10-19.jsonl`, `-run2.jsonl`, `-run3.jsonl`, `evals/p4-2026-12-12-terse.jsonl`, `-run2.jsonl`, `evals/results.md` | The three default-against-Concise runs, the two Concise-against-Terse runs (counts only, no answer text) and their reading |
| `tests/evals.test.mjs` | Dry run spawns nothing, pairing and summary maths, the fixture, the task checks |
| `skills/measure/SKILL.md` | The plugin's one skill, `/m3l-output-governor:measure`. It injects `measure.mjs --project` output with the `!` shell syntax and has Claude interpret it. User-invoked only |
| `plugin-evals/` | `claude plugin eval` cases for the skill (a `prompt.md` and `graders/*.md` each), found through `experimental.evals` in `plugin.json` because `evals/` holds the P4 files. Free graders only (`regex`, `tool_used`). A run is billed and its sandbox cannot read the home directory, so it cannot reach the transcript path (`UNVERIFIED.md` Closed 27). Results land in `plugin-evals/results/`, gitignored |
| `.claude-plugin/` | The plugin manifest. There is no `marketplace.json`: the plugin is listed in the `monte3l/m3l-plugins` catalog. One skill; no hooks, mods or output styles |
| `.claude/` | The working harness for this repository: settings, hooks, agents, rules and skills for the people and agents who change it. It is not the plugin's own surface, which stays at the root (`skills/`, `.claude-plugin/`). See "Harness" below |
| `tools/ci/` | `package.json` and lockfile pinning `@anthropic-ai/claude-code`; the `plugin` lane of `verify.yml` installs it with its install script (an accepted risk, see `SECURITY.md`). Dependabot proposes bumps after a one-day cooldown |
| `tools/fuzz/` | `package.json` and lockfile pinning `fast-check`, and `measure.fuzz.test.js`: property tests of `measure()` on generated transcripts (malformed rows give finite counts and no crash, exact totals, counts-only output, the gate). The `fuzz` lane of `verify.yml` runs them; left out of the P4 fixture (`EXCLUDED`) |
| `scripts/doc-parity.mjs` | A kit parity module (listed in `docs.config.mjs` `parity`). Compares the README with `measure.mjs` flags, the gate default and the JSON field paths (flattened from `measure()` run on a synthetic transcript), with `p4.mjs` flags, defaults, task count, per-run caps and the dry-run plan, and with the result-row key count. It recomputes the committed `evals/p4-2026-10-19*.jsonl` runs through `summarize.mjs` and asserts every figure in `NUMBER_TABLE` (README Levers, `evals/results.md`, `UNVERIFIED.md` items 14, 17, 19 and 30; the Terse runs come from `STYLE_RUN_FILES`). It also checks the skill invocation and `disable-model-invocation`. `tests/doc-parity.test.mjs` covers its pure helpers |
| `docs.config.mjs` | The docs site config: pages, nav groups, `exclude` (each with a reason), the manifest, and the parity module |
| `tools/deploy/`, `.github/workflows/docs.yml`, `docs-live.yml` | Cloudflare Workers Static Assets deploy (Worker `m3l-output-governor-docs`, `output-governor.monte3l.com`), the post-deploy smoke test and the daily live check with `--metadata` |
| `.github/workflows/labeler.yml`, `.github/labeler.yml` | Labels each PR by area (`area:ci`, `docs`, `design`, `harness` from the org blueprint; `area:plugin`, `area:evals` specific to this repo) with `actions/labeler`. Labels only, not a required check. The labels already exist on GitHub, so a new rule needs its label created first |
| `docs/` | `GOVERNANCE.md`, `ROADMAP.md`, `architecture.md` and `assurance-case.md`: the OpenSSF Silver and Baseline documents. Site pages, and left out of the P4 fixture. `.bestpractices.json` at the root is the self-assessment that cites them |
| `design/README.md` | The m3l-design marker, vendored tier. `design/source/`, `tokens.css` and `SHA256SUMS` are the verbatim copy |

Constraints that are not obvious from one file:

- **Output is counts only.** `measure.mjs` never prints prompt text, tool output or
  file paths from a transcript. `tests/measure.test.mjs` checks this with a planted
  secret; keep that test passing when changing the output.
- **Label every number exact or estimated.** Usage fields are exact. Anything
  derived from characters (characters divided by 4, re-read counts) is an estimate,
  and the re-read figure ignores compaction, so it overstates.
- **Count an assistant message once.** Transcripts can repeat a message id; the
  script de-duplicates on `message.id` (falling back to the row `uuid`), within each file.
- **A live eval never runs by default.** `evals/p4.mjs` is a dry run until `--live`, and it
  spends money on whichever credential `claude` resolves (a shell `ANTHROPIC_API_KEY` wins over
  the claude.ai login). Get approval for the cost first. A spend-limit error returns a zero-token
  400, so the runner stops at the first error row and `summarize.mjs` excludes errored runs.
  `claude -p` runs without `--bare`, so it loads the user's hooks, plugins and `CLAUDE.md`. The
  headless docs say `--bare` becomes the `-p` default; then a live run ignores the claude.ai
  login and needs `ANTHROPIC_API_KEY`. Do not add the flag before that: it changes the
  conditions the three recorded runs were taken under.
- **A nested `node --test` inherits `NODE_TEST_CONTEXT` and then reports success.** Strip it from
  the child environment when a test or the runner spawns `node --test` (see `testsPass` in
  `evals/p4.mjs` and `tests/evals.test.mjs`).
- **Keep `disable-model-invocation: true` on the measure skill.** It reads the user's session
  history, so only the user may trigger it. Its `allowed-tools` pre-approves only
  `node "${CLAUDE_PLUGIN_ROOT}/scripts/measure.mjs" *` (checked headless: that rule runs the
  injection, a non-matching one stops it with 0 turns); the skill report must stay counts only.
- **Claims about Claude Code behaviour cite a code.claude.com page** or are marked
  unconfirmed in `UNVERIFIED.md`.
- **No LLM rewriting of assistant prose, no `MessageDisplay` for savings, no
  editing of earlier turns.** Output tokens are billed when generated, and
  rewriting the past breaks the cached prefix.
