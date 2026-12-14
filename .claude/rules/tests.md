---
paths:
  - "tests/**"
  - "**/*.test.mjs"
---

# Testing rules (`tests/**`, `*.test.mjs`)

> This file is the terse checklist that auto-loads when you edit a test.

## This repo

- **Use `node:test` and `node:assert/strict`.** No test framework dependency.
- **Synthetic transcripts only, never real session data.** Build the JSONL in
  the test; a real transcript leaks prompts and paths into git.
- **Offline and cheap.** No network, and never spawn a live eval
  (`evals/p4.mjs --live` spends money). Exercise the dry run only.
- **Strip `NODE_TEST_CONTEXT` when a test spawns `node --test`.** A nested run
  inherits it and reports success whatever happened (see `tests/evals.test.mjs`).
- **An output-shape change keeps the planted-secret counts-only test passing**
  in `tests/measure.test.mjs`, and it must still fail if the output starts
  echoing prompt text, tool output or paths.
- **Run one file with `node --test tests/<file>.test.mjs`.** The full run is
  `node --test "tests/*.test.mjs"`; a bare `tests/` directory fails on Node 24.

## Tests under the sandbox

Claude Code runs commands in the organization's sandbox, so a test that works in a plain shell
can fail there. Three rules keep them working (tracker: M3L-168):

- A test fixture that makes a git commit passes `-c commit.gpgsign=false`. The sandbox cannot
  reach `~/.gnupg`, so a global `commit.gpgsign` fails the commit.
- A script or test makes temporary files with a template under `$TMPDIR`
  (`mktemp -d "${TMPDIR:-/tmp}/name.XXXXXX"`). On macOS a `mktemp` with no template writes under
  `/var/folders`, which the sandbox refuses.
- Node's built-in `fetch` ignores the proxy and fails with `ENOTFOUND`. Set
  `NODE_USE_ENV_PROXY=1` on the one command that needs the network, never globally, because a
  test's stub server on `127.0.0.1` would then go through the proxy.

What they mean here. `buildFixture()` in `evals/p4.mjs` is the one fixture that commits, and
`tests/evals.test.mjs` runs it, so its `git` helper passes `-c commit.gpgsign=false`; without it
the fixture has no commits in the sandbox and the two-commits test fails. The `.claude/tests`
fixtures that commit pass it too. There is no shell script; a test, `p4.mjs` and
`scripts/doc-parity.mjs` make temporary directories with `mkdtempSync(join(tmpdir(), "name-"))`,
because `os.tmpdir()` reads `$TMPDIR`; never a fixed path such as `/tmp/fixture`. No test reaches
the network, so the third rule applies only to a new one that does. On Linux the failing `fetch`
can also report `EAI_AGAIN`.

## General

- **Assert the named behavior, not a proxy** — not `length > 0`, and not merely
  that the call "doesn't throw". If a positive and a negative claim are both met
  by nothing happening, assert the positive one explicitly.
- **A test that claims to guard something must be mutation-tested** — delete the
  guard clause, invert the flag, drop the de-duplication, and confirm the test
  fails. Verify the mutation actually changed the file before trusting a
  "survivor"; an equivalent mutant needs a note, not a new test.
- **A guard can go vacuous later.** When a change adds a consumer of a signal a
  test observes indirectly, re-mutate the tests watching it.
- **A check whose two sides come from one source can never fail** — a fixture
  that echoes the value under test passes either way. Pin one side by hand.
- **A test naming an "every X", ordering or precedence guarantee must make every
  arm reachable in its own setup.** Enumerate the set, not one member.
- **Never mock the behavior the test exists to validate.** Exercise the real
  collaborator at least once.
- **Real filesystem only inside a per-test `mkdtemp` sandbox**, removed in the
  same test.
- **Never make a test wait by counting event-loop turns** or sleeping; anchor on
  a structural guarantee.
- **Thread `now` or a home directory as a parameter** instead of reading the
  clock or `homedir()` inside the unit (`projectDir(cwd, home)` is the model).
- **Fail loud.** Prefer a specific `assert.throws`/`assert.equal` over a catch
  that lets the test pass on error.
- **Assemble a secret-shaped fixture at runtime**, never as one source literal,
  if a secret scanner runs over the source.
- **Test-first.** Write the test from the documented contract, watch it fail for
  the right reason, then implement; don't backfill a mirror of existing code.
- **A gate failing outside your change's blast radius is presumed pre-existing**
  until `git diff origin/main -- <path>` says otherwise. A flaky green re-run is
  a flake to diagnose, not a pass.
- **A failure while other work is running may be contention** — re-run alone
  first.
