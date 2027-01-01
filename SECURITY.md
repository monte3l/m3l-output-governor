# Security Policy

## Scope

This covers `m3l-output-governor`: the scripts in `scripts/` and `evals/`, and
the CI that checks them. `scripts/measure.mjs` reads local Claude Code session
transcripts and prints counts and tool names only, never prompt text, tool output or paths.
`evals/p4.mjs` runs `claude -p` with whichever credential `claude` resolves and
spends money only when given `--live`.

## Supported versions

| Version | Supported |
| --- | --- |
| Latest `1.x` release | Yes |
| Latest commit on `main` | Yes |
| Anything else | No |

This is a single-maintainer project. Only the latest release and the latest
commit on `main` get a fix.

### Scope and duration of support

Support has no fixed length. Each release is supported until the next release is
published, and from then on it gets no security update. A fix ships as a new
patch release on the current `1.x` line, never as a backport. When a `2.x`
release appears, `1.x` is supported for 90 days after it, and the release notes
state the date. Someone on an unsupported version should update to the latest
release.

## Reporting a vulnerability

Use GitHub's [private vulnerability reporting](https://github.com/monte3l/m3l-output-governor/security/advisories/new)
for this repository.

> [!IMPORTANT]
> Do not open a public issue for a suspected vulnerability.

Include the affected version, the steps to reproduce and the impact you think
it has. If you think any output of `measure.mjs` or `summarize.mjs` can leak
transcript content, name the exact field. A live eval also writes full answer
text to `evals/.results/texts/`, which is gitignored and stays on the
maintainer's machine.

You should get an acknowledgment within 7 days.

## Response process

This is the coordinated disclosure policy. The security contact is the
maintainer, reached through the advisory form above.

| Step | Target |
| --- | --- |
| Acknowledge the report | Within 7 days |
| Confirm or reject it, and say how severe it is | Within 14 days of the acknowledgment |
| Ship a fix for a confirmed medium, high or critical vulnerability | Within 60 days of confirmation |
| Publish a GitHub security advisory | When the fix is released, or after 90 days from the report if the reporter and the maintainer agree there is no fix to wait for |

Please keep the report private until the advisory is published. If a target
slips, the maintainer says so in the advisory thread and gives a new date.

## Credit

The advisory credits the reporter by the name or handle they choose, unless they
ask not to be named.

## Published vulnerability data

Every confirmed vulnerability gets a GitHub security advisory, with a CVE
requested when it qualifies. The advisories for this repository are listed under
its Security tab. None has been published so far.

## Dependency and code-scanning findings

| Tool | What it checks | Threshold |
| --- | --- | --- |
| Dependency Review (`dependency-review.yml`) | Dependencies a pull request adds or changes: known vulnerabilities and licenses | Fails the pull request on a `high` or `critical` vulnerability, or a license outside the allow list |
| Dependabot | Pinned Actions and the CI tools in `tools/ci/` and `tools/fuzz/` | A bump arrives as a pull request after a cooldown. The auto-merge App approves a patch or minor bump, except one to a [sensitive tool or folder](https://github.com/monte3l/.github/blob/main/blueprint/README.md#dependabot-auto-merge), such as Claude Code in `tools/ci/`. An owner approves that one, and every major one. A `critical` or `high` advisory is merged as soon as it has that approval and its checks pass |
| CodeQL (default setup) | Static analysis of the JavaScript and the workflows, on every push to `main` and every pull request | Not a required status check: the code-scanning rule of the `main` ruleset blocks a merge on a new alert of error severity or of high or critical security severity. GitHub [does not apply that rule](https://docs.github.com/en/code-security/concepts/code-scanning/merge-protection#exceptions-and-limitations) to a Dependabot pull request that default setup analyzes, or to a merge queue group |
| Secret scan (`secret-scan.yml`), run by Betterleaks | Secrets in the commits of a pull request or a push to `main`, and weekly in the full history with merge commits and commit messages | A required check, so a finding blocks the merge |
| zizmor and actionlint | The workflows | Fail their own `actionlint` and `zizmor` checks (`workflow-lint.yml`), which run only when a workflow changes and which the `main` ruleset does not require |
| fast-check property tests (`tools/fuzz/`, the `fuzz` lane of `verify.yml`) | `scripts/measure.mjs` on generated transcripts, malformed ones included: it never throws and reports only finite counts, its exact totals match the usage it was given, no transcript text reaches the report, and the Bash gate counts exactly the results at or over it | Part of the required `verify` check, so a failing property blocks the merge. A failure prints the seed and the shrunk counterexample to replay it |

**Fuzzing.** The property tests run on every pull request, at 100 to 500
generated cases a property. They are `.js` files that import `fast-check`, which
is what OpenSSF Scorecard's Fuzzing check looks for in a JavaScript repository.
fast-check is a CI-only package pinned in `tools/fuzz/`; the plugin and its
scripts still use none. The first run found that a `null` content block crashed
`measure.mjs`. The same fix stops a usage field written as a string from
turning a total into a string, and a tool named `constructor` from giving a
non-number. `tests/measure.test.mjs` keeps a case for each.

**Remediation thresholds.** A `critical` or `high` finding in a dependency or in
the code is fixed before the change that introduced it merges, or before the next
release if it was already on `main`. A `medium` finding is fixed within 60 days.
A `low` finding is fixed or dismissed with a recorded reason within 90 days. A
license violation is fixed before merge, with no exception.

**Before a release.** No release is cut with an open `critical` or `high`
finding. A dismissed finding names its reason in the alert, and the accepted ones
are listed below.

**Vulnerabilities that do not affect the project.** When a scanner reports a
vulnerability in a component that this project does not exercise, the finding is
dismissed with its reason in the alert. If it is worth telling users, it is
published as an [OpenVEX](https://openvex.dev) document under `docs/`, so
scanners can read the non-exploitability statement. None exists today, because
the plugin ships no dependency.

## Secrets and credentials

The plugin itself stores no credential and makes no network call. These are the
credentials the repository's automation uses.

| Secret | Scope | Reaches |
| --- | --- | --- |
| `RELEASE_APP_CLIENT_ID`, `RELEASE_APP_PRIVATE_KEY` | The `release` environment, limited to `main`, read by the jobs of the two shared release workflows, which run in that environment | A GitHub App, installed in every organization repository, that opens the release pull request, tags the released commit, creates the draft release, publishes it and tells `m3l-plugins`. Each job mints its own token, which lasts an hour. The prepare token is limited to this repository with `contents: write`, `pull-requests: write` and `workflows: write`. The publish token is limited to this repository with `contents: write` and `workflows: write`, and is made just before the publish step. The token that tells `m3l-plugins` is limited to that repository with `contents: write`. `workflows: write` is needed because GitHub refuses to create or publish a release without it when a workflow file changed on `main` after the released commit, and `GITHUB_TOKEN` cannot have it |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | The `docs-cloudflare` environment. No workflow reads them since this repository stopped publishing a docs site (tracker: M3L-298) | Nothing here. They are deleted with the environment |
| `JANITOR_APP_CLIENT_ID`, `JANITOR_APP_PRIVATE_KEY` | The `env-janitor` environment, limited to `main`, used by `environments.yml` | A GitHub App that deletes stale deployment environments |
| `DEPENDABOT_APP_CLIENT_ID`, `DEPENDABOT_APP_PRIVATE_KEY` | Organization Dependabot secrets, which only a run that Dependabot starts can read. `dependabot-automerge.yml` passes them to the shared `dependabot-merge.yml` in `monte3l/.github` | A GitHub App that approves a patch or minor Dependabot update, except one to a sensitive tool or folder, and turns on auto-merge. The token it mints is limited to this repository with `contents: write`, `pull-requests: write` and `workflows: write`, and lasts an hour |
| `SLACK_ALERTS_WEBHOOK_URL` | The `slack-alerts` environment, limited to `main`, used by `failure-notice.yml` | An incoming webhook that posts one line to a Slack channel when a workflow run on `main` fails or times out. It reads nothing |
| `GITHUB_TOKEN` | Created for each run, with the `permissions:` the workflow or job sets | In `release.yml`, the `assets` job holds `contents: write` to attach the assets to the draft, and `id-token: write` and `attestations: write` to attest the tarball. The publish job holds `contents: write` to find the draft, and publishes with the release App's token instead. Outside the release, three jobs can write: `labeler.yml` holds `pull-requests: write` to set labels, `scorecard.yml` holds `security-events: write` to upload its results and `id-token: write` to publish them, and `release-queue.yml` holds `actions: write` to cancel an older release run that still waits for approval |

No workflow holds an Anthropic API key. The live eval uses whichever credential
`claude` resolves on the maintainer's machine and never runs in CI.

**Storing.** A credential lives only in GitHub's secret store, or in the
maintainer's password manager. It is never written to a file in the repository,
a workflow log, an issue or a message. Push protection blocks a push that
contains a secret it recognizes, and the required `Secret scan` check
(`secret-scan.yml`, `.betterleaks.toml`) fails a pull request when it finds one.
That scan needs no secret.

**Accessing.** A workflow gets a credential only by name, and never through
`secrets: inherit`: through `env:` or `with:` on the one step that needs it, or
through `secrets:` on the job that calls a shared workflow. One pull request
workflow names a stored secret: `dependabot-automerge.yml` the Dependabot App
keys, which it uses without checking out code. A pull request from a fork gets
no stored secret. No workflow uses `pull_request_target`. `failure-notice.yml`
is the one `workflow_run`: it has no checkout and no action, reads event data
only through `env:`, and skips a run from a fork. Only the two organization owners can read or change a secret.

**Rotating.** Each GitHub App's private key is rotated at
least once a year. The old value is revoked when the new one is in place.
GitHub shows no expiry date for the App keys, so they are rotated by hand. For the release and janitor Apps that is
`bin/env-secrets.sh set NAME` in `monte3l/.github`, which writes a key to the
environment of every repository that has one. Those two keys were last rotated on
2026-12-01 and are next due on 2027-12-01. An owner stores the Dependabot App's
key in the organization's Dependabot secrets, which that script does not write.

**If one is exposed.** The owner revokes it at once, rotates it, checks the
workflow runs and the provider's audit log for use, and publishes an advisory if
anything was released or deployed with it.

## Verifying releases

A release has a git tag named `m3l-output-governor--vX.Y.Z` on a signed commit.
Only the tag of `1.0.0` is itself signed: the release workflow creates later
tags as lightweight tags. From the release after `1.0.0`, it also carries a source tarball
(`m3l-output-governor-X.Y.Z.tar.gz`) and its Sigstore bundle
(`m3l-output-governor-X.Y.Z.tar.gz.sigstore.json`). `1.0.0` was published
without assets, so only its tag can be verified.

**Integrity and authenticity of the tarball.** Download both assets, then run:

```zsh
gh attestation verify m3l-output-governor-X.Y.Z.tar.gz \
  --bundle m3l-output-governor-X.Y.Z.tar.gz.sigstore.json \
  -R monte3l/m3l-output-governor \
  --signer-workflow monte3l/m3l-output-governor/.github/workflows/release.yml
```

A pass means the file is byte-for-byte what the release workflow built from this
repository, and `--signer-workflow` pins the expected identity: that workflow
file in this repository, and nothing else. The commit in the provenance is the one
the workflow ran on. It is newer than the tagged commit when `main` moved on
before the build, but the tarball still holds the tagged commit.

**Identity of the commit's author.** Check the signature of the commit the tag
points at against the maintainer's public key, which is on their GitHub
account. This works for every tag, signed or lightweight:

```zsh
git verify-commit m3l-output-governor--vX.Y.Z^{commit}
```

Installing through the catalog pins the same tag and commit, so the commit it
resolves to is the one the tag points at.

> [!NOTE]
> Accepted risk: the `plugin` lane of `verify.yml` installs
> `@anthropic-ai/claude-code` from `tools/ci/` **with** its install script, because the script fetches
> the native binary. The lockfile pins the package by integrity hash, Dependabot
> proposes bumps after a one-day cooldown (`/tools/ci` in `dependabot.yml`), an
> owner approves each one because Claude Code is a sensitive tool, and the job
> holds read-only permissions and no repository secrets. The metadata check gets
> the read-only `GITHUB_TOKEN` after `npm ci`.

`secret-scan.yml` downloads the Betterleaks release archive and checks it against
a SHA-256 written in the workflow before it unpacks it. The job holds read-only
permissions and no secrets. Dependabot does not read that pin, so it is moved by
hand, version and digest together.

## Accepted OpenSSF Scorecard findings

Background, not policy: this explains the Scorecard results for anyone who
looks them up. `scorecard.yml` runs weekly and surfaces its findings as Code
Scanning alerts. The ones below are dismissed as deliberate or time-based, not
defects. Do not "fix" the first one into a standing bypass.

| Check | Score | Why it stays |
| --- | --- | --- |
| Branch-Protection | 8 | The top tier asks for two approvals and a code-owner review. The organization has two members, so a PR has one reviewer who is not its author, and requiring two would block every merge unless a standing bypass existed. The `main` ruleset has an empty bypass list on purpose. Code-owner review is off so that the dependency-update App's approval counts for a Dependabot PR that it approves, and a person who is not the author still approves every other change. Every other protection is on: one approval, approval of the last push, stale-review dismissal, resolved review threads, a merge queue, required checks, code scanning, signed commits, and no force-push or deletion |
| Maintained | 0 | Scorecard scores any repository under 90 days old as 0. This one was created on 2026-10-19, so it resolves itself in January 2027 |
| Contributors | 0 | The check counts contributors from distinct organizations, and every contributor here belongs to `monte3l`. It needs people from outside, which a code change cannot supply |
| CII-Best-Practices | 7 | The badge is at Silver, reached on 2026-10-23 (Scorecard scores Passing 5, Silver 7, Gold 10). Gold needs `bus_factor` and `contributors_unassociated`, which one organization cannot meet, see [Governance](docs/GOVERNANCE.md#gold-level-criteria-this-project-does-not-meet) |

The OpenSSF Best Practices badge met its Silver target on 2026-10-23, so the
score stays at 7: the gap from 7 to 10 is Gold, which is accepted for the
reason in the table.
