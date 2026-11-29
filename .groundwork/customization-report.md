# Customization report

Run 2026-11-29 by `/customize` (adopt mode, second pass), CLI 1.6.1, inventory schema 6. Changes are on branch `chore/customize-2026-11-29` in the worktree `.claude/worktrees/chore-customize-2026-11-29`, uncommitted.

## Interview (all confirmed, none dismissed)

| Question | Answer |
| --- | --- |
| Project kind | Claude Code plugin (plugin manifest plus root `skills/measure`) |
| Runtime target | Node (`.node-version` 24) |
| Tests mandatory in the gate | Yes: the required `verify.yml` check runs `node --test` with an 80% coverage gate |
| CI depth | Thorough |
| Agents kept | Explore, code-reviewer, silent-failure-hunter |

## Step 0 findings the CLI report missed

- This repository was already adopted and tailored (PR #16; harness sweeps 2026-10-20, 10-22 and 11-04). Nearly every conflict is a deliberate local tailoring, so 17 harness files and the 6 repo files were kept.
- There are no local git hooks. All enforcement is in CI: `verify.yml` (checks, plugin and dco lanes) and `commit-lint.yml` are required; gitleaks, Scorecard, scancode, REUSE, dependency-review, actionlint and zizmor also run.
- The 48 baseline additions are almost all TypeScript or pnpm scaffolding. A root `CLAUDE.md` would fail `claude plugin validate --strict` and a root `bin/` would land on plugin users' PATH. None were added.

## Round 1 (deterministic)

| File | Change | Class |
| --- | --- | --- |
| `.claude/settings.json` | `permissions.deny` gained `Read(**/credentials.json)`, `Read(**/secrets.yaml)`, `Edit(**/.git/**)` | tailored |
| `.gitignore` | added `.claude/worktrees/`; replaced the blanket `.groundwork/` ignore with `.groundwork/*` plus exceptions for the two reports (the owner chose to track them) | tailored |
| `docs.config.mjs` | `exclude` gained `.groundwork/*.md` with a reason, because the docs gate requires every tracked Markdown file to be a page or excluded | tailored |
| `evals/p4.mjs` | `EXCLUDED` gained `.groundwork`, so the tracked reports stay out of the eval fixture and a live run sees the same files as the three recorded runs | tailored |
| `.claude/skills/starting-work/SKILL.md` | step 1 now checks the Node major against `.node-version` | tailored |

Dropped: removing `subagentStatusLine` (the docs do not say it is deprecated, so it stays), and the `rules/refactoring.md` merge (the rule is already there at line 43). Nothing was mechanically retargeted, and no pack was installed.

## Round 2 (live guidance sweeps)

`harness-guidance` refresh ran against Claude Code 2.1.332 (tracker last verified 2026-11-04 at 2.1.318). The `typescript-guidance` sweep was **skipped**: the repo has no TypeScript and that skill is not installed.

Applied (each approved by the owner):

| Row | Change |
| --- | --- |
| 22 | `permissions.deny` gained `Read(**/.env)` and `Read(**/.env.*)`, because `Read(./.env)` is anchored to the working directory |
| 23 | `plugin.json` declares `engines {"claude-code": ">=2.1.323"}` |
| 24 | `skills/measure/SKILL.md` also handles a hook that blocks the injected command |
| 26 | tracker rows corrected |

Where the findings disagreed with what Round 0 and 1 shipped (the disagreement list):

- The earlier pass proposed dropping `subagentStatusLine` as deprecated; no official page says that.
- Tracker text claiming only some guards fail closed, 33 hook events, the fork-subagent `-p` sentence, `CLAUDE.md` at 187 lines and `plugin.json` at 1.0.0 were all stale.
- Two facet-agent claims were wrong and were corrected against the repo: the CI pin is 2.1.330, not 2.1.303, and the refactoring rule already existed.

Tracker: `.claude/research/harness-refresh.md`, `last-verified=2026-11-29 claude-code-version=2.1.332`. Outstanding: row 17 (sandbox, an owner decision) and row 25 (`subagentStatusLine`, unverified).

## Grade

`node check-harness.mjs` from the staged grader: 56 structural checks passed, rubric 100% over 46 checks, `claude plugin validate` clean. The CLI counted 57 because the main checkout also holds the gitignored local `customize` skill. Also run: `node --test ".claude/tests/*.test.mjs"` (554 pass), the unit tests with the coverage gate (90% lines), `claude plugin validate --strict .` and `build.mjs --check`.

## Needs a human read

- `skills/measure/SKILL.md` (row 24): **not live-tested**. No probe of a blocking `PreSkillShellCommand` hook was run.
- `Read(**/.env)` and the three baseline deny rules (row 22): the syntax is documented; a refusal on a nested file was not observed.
- `engines` (row 23): a Claude Code older than 2.1.76 rejects the key as unrecognized (documented). Release-please will carry it into the next release.

## Assumed, not answered

None.

## Plugins and packs

- Packs installed: none. `github`, `harness-extras`, `statusline` and `supply-chain` already exist in tailored form. `licensing` and `publishing` are fresh-only.
- Plugins enabled this run: none. The 8 existing `enabledPlugins` entries are untouched, including `security-guidance: false` (the table would pre-select it at thorough depth; an explicit `false` is the owner's decision). Declined: `claude-code-setup`, `agent-sdk-dev`, `mcp-server-dev`. No integrations apply (no `package.json`).
- Existing entries still need `claude plugin install <id> --scope project` once per collaborator. `typescript-lsp` also needs the `typescript-language-server` binary on PATH, and `claude-security` needs Python 3.9 or newer.

## Follow-ups for you

- **Your uncommitted `.claude/settings.json` in the main checkout** (a key reorder plus `m3l-prompt-optimizer@monte3l` and `m3l-mentor@monte3l` enabled) was left untouched. This run's settings edit is on the branch, so expect a small merge when you commit yours.
- **The local `/customize` skill is stale.** `.claude/skills/customize/` lacks `pack-install.md`, `update.md` and newer Round 1 rules; this run followed the CLI's copy in `.groundwork/customize/`. To refresh it, delete `.claude/skills/customize/` and re-run `npx @monte3l/groundwork .`.
- **Reports live in the worktree.** The shared-checkout guard blocks writes to the main checkout, so `adoption-decisions.json`, `customization-report.md` and the rewritten `adoption-report.md` are in `.claude/worktrees/chore-customize-2026-11-29/.groundwork/` (gitignored). Copy them to the main checkout's `.groundwork/` if you want them there.
- **Dependabot:** adopt mode never applies the npm grouping block. `dependabot.yml` already covers github-actions and npm in `/tools/ci` and `/tools/deploy`, so nothing was added.
- **Notifications:** Claude Code sends a desktop notification by itself only in Ghostty, Kitty and iTerm2. In another terminal, set `"preferredNotifChannel": "terminal_bell"` in `~/.claude/settings.json`.
- **Fewer permission prompts:** after a few sessions, run `/fewer-permission-prompts`.
