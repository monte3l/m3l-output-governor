// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// tools/ci/check.mjs and tools/ci/lib/markdown-checks.mjs (tracker: M3L-298): the documentation check that
// replaces the docs kit's `--check`, so it no longer needs a site to run the parity module, the link check and
// the design-copy check. Follows monte3l/.github's tests/check.test.mjs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { PARITY, checkProblems } from "../tools/ci/check.mjs";
import {
  alertRunProblems,
  anchorsOf,
  brokenAnchorProblems,
  brokenLinkProblems,
  italicProblems,
  linkTargets,
  shaSumsProblems,
  slugifyHeading,
  trackedSet,
  unclosedFenceProblems,
} from "../tools/ci/lib/markdown-checks.mjs";

const root = path.join(import.meta.dirname, "..");

test("this repository passes the check", async () => {
  assert.deepEqual(await checkProblems(), []);
});

test("the command prints ok and exits 0 here", () => {
  const r = spawnSync(process.execPath, [path.join(root, "tools", "ci", "check.mjs")], { cwd: root, encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /ok {2}parity, links, anchors, emphasis, alerts and the design copy all pass/);
});

test("every parity module under scripts/ is in PARITY", () => {
  const modules = readdirSync(path.join(root, "scripts"))
    .filter((name) => /-parity\.mjs$/.test(name))
    .map((name) => `scripts/${name}`);
  assert.deepEqual(modules, ["scripts/doc-parity.mjs"]);
  for (const rel of modules) assert.ok(PARITY.includes(rel), `${rel} is not in PARITY`);
});

test("a drift a parity module finds is reported under its name, and a module with no default function is a problem", async () => {
  // A stand-in repository whose scripts/doc-parity.mjs is a stub, so the runner is tested without the real module.
  const dir = mkdtempSync(path.join(tmpdir(), "check-parity-"));
  try {
    mkdirSync(path.join(dir, "scripts"));
    const module = path.join(dir, "scripts", "doc-parity.mjs");
    writeFileSync(module, "export default async ({ root }) => [`README drifted under ${typeof root}`]\n");
    assert.deepEqual(await checkProblems({ root: dir, files: [] }), ["scripts/doc-parity.mjs: README drifted under string"]);
    const other = mkdtempSync(path.join(tmpdir(), "check-parity-"));
    try {
      mkdirSync(path.join(other, "scripts"));
      writeFileSync(path.join(other, "scripts", "doc-parity.mjs"), "export const check = () => []\n");
      assert.deepEqual(await checkProblems({ root: other, files: [] }), [
        "scripts/doc-parity.mjs: a parity module must default-export a function ({ root, config }) => string[]",
      ]);
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const tracked = trackedSet(["README.md", "docs/a.md", "blueprint/README.md", "blueprint/files/x.md", "bin/check.mjs"]);

test("a relative link must point at a tracked file or folder", () => {
  const md = [
    "[ok](blueprint/README.md) [folder](blueprint/) [anchor](#x) [site](https://example.com) [mail](mailto:a@b.c)",
    "[up](../README.md) from docs is fine only from a subfolder",
    "[gone](blueprint/nope.md) [file with anchor](bin/check.mjs#L3)",
    "`[code](not/a/link.md)`",
    "```",
    "[fenced](not/a/link.md)",
    "```",
    "[ref]: docs/missing.md",
  ].join("\n");
  assert.deepEqual(brokenLinkProblems("README.md", md, tracked), [
    "README.md: the link ../README.md leaves the repository",
    "README.md: the link blueprint/nope.md points at blueprint/nope.md, which the repository does not have",
    "README.md: the link docs/missing.md points at docs/missing.md, which the repository does not have",
  ]);
  assert.deepEqual(brokenLinkProblems("docs/a.md", "[up](../README.md) [abs](/bin/check.mjs)", tracked), []);
});

test("links are read outside code only, with a title or angle brackets", () => {
  assert.deepEqual(linkTargets('[a](x.md "title") [b](<y z.md>) `[c](no.md)`'), ["x.md", "y z.md"]);
});

test("link targets skip comments and footnotes, and keep balanced parentheses", () => {
  assert.deepEqual(linkTargets("<!-- [x](gone.md) -->\n[^1]: a note\n[a](a_(b).md)"), ["a_(b).md"]);
});

test("heading anchors follow GitHub: lowercase, punctuation dropped, repeats numbered, HTML ids kept", () => {
  const md = [
    "---",
    "title: x",
    "---",
    "# The `check` script: why?",
    "## Repeat",
    "## Repeat",
    "## **Bold** and [link](a.md)",
    "<!--",
    "## Commented",
    "-->",
    "```",
    "## Fenced",
    "```",
    '<a id="custom"></a>',
  ].join("\n");
  assert.deepEqual([...anchorsOf(md)].sort(), ["bold-and-link", "custom", "repeat", "repeat-1", "the-check-script-why"]);
  assert.equal(slugifyHeading("Café & co."), "café--co");
});

test("a link to a heading must name one that exists, in the same file or another Markdown file", () => {
  const anchors = new Map([
    ["README.md", new Set(["top", "the-check"])],
    ["docs/a.md", new Set(["here"])],
  ]);
  const anchorsFor = (rel) => anchors.get(rel) ?? null;
  const md = "[a](#top) [b](#nope) [c](docs/a.md#here) [d](docs/a.md#gone) [e](bin/check.mjs#L3) [f](https://x.y/#z) [g](#The-Check)";
  assert.deepEqual(brokenAnchorProblems("README.md", md, anchorsFor), [
    "README.md: the link #nope names no heading of README.md",
    "README.md: the link docs/a.md#gone names no heading of docs/a.md",
  ]);
});

test("italic emphasis is a problem, and bold, snake_case, wildcards, code and link targets are not", () => {
  const md = [
    "**bold** and __bold__ and snake_case_name and a-* or b-*",
    "`*code*` and [text](path_with_under_scores_.md) and 2 * 3 * 4",
    "*one* and _two_ on the same line",
  ].join("\n");
  assert.deepEqual(italicProblems("a.md", md), [
    "a.md:3: italic emphasis *one* (use **bold** instead)",
    "a.md:3: italic emphasis _two_ (use **bold** instead)",
  ]);
});

test("only a web or mail link may have a scheme", () => {
  const md = "[a](https://x.y) [b](mailto:a@b.c) [c](javascript:alert(1)) [d](file:///etc/passwd) [e](data:text/html,x)";
  assert.deepEqual(brokenLinkProblems("README.md", md, tracked), [
    "README.md: the link javascript:alert(1) uses the javascript: scheme",
    "README.md: the link file:///etc/passwd uses the file: scheme",
    "README.md: the link data:text/html,x uses the data: scheme",
  ]);
});

test("a link title may use single quotes or parentheses", () => {
  assert.deepEqual(linkTargets("[a](x.md 'T') [b](y.md (T))\n[r]: z.md 'T'"), ["x.md", "y.md", "z.md"]);
});

test("a fence closes only on the same character, at least as long, and an open one is a problem", () => {
  const md = ["````md", "```", "## Inside", "```", "````", "## Outside"].join("\n");
  assert.deepEqual([...anchorsOf(md)], ["outside"]);
  assert.deepEqual(unclosedFenceProblems("a.md", md), []);
  assert.deepEqual(unclosedFenceProblems("a.md", "text\n```\n[x](gone.md)\n"), ["a.md:2: a code fence that is never closed"]);
  // Inline code at the start of a line is not a fence, and a fence in a nested list item is.
  assert.deepEqual(unclosedFenceProblems("a.md", "```code``` here"), []);
  assert.deepEqual(linkTargets("- a\n  - b\n\n        ```\n        [x](gone.md)\n        ```\n"), []);
});

test("an underscore in a heading's word or code stays in its anchor", () => {
  assert.equal(slugifyHeading("foo_bar_baz"), "foo_bar_baz");
  assert.equal(slugifyHeading("The `snake_case_` key"), "the-snake_case_-key");
  assert.equal(slugifyHeading("_emphasis_ here"), "emphasis-here");
});

test("an underscore in a URL or a link definition is not italic", () => {
  assert.deepEqual(italicProblems("a.md", "see https://x.y/_a_/b and <https://x.y/_b_>\n[r]: https://x.y/_c_"), []);
});

test("a third GitHub alert in a row is a problem, and one after a paragraph is not", () => {
  const alert = (kind) => `> [!${kind}]\n> text\n`;
  assert.equal(alertRunProblems("a.md", [alert("NOTE"), alert("TIP"), alert("WARNING")].join("\n")).length, 1);
  assert.deepEqual(alertRunProblems("a.md", [alert("NOTE"), alert("TIP"), "Words.\n", alert("WARNING")].join("\n")), []);
});

test("the design copy must match its SHA256SUMS", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "check-design-"));
  mkdirSync(path.join(dir, "source"));
  writeFileSync(path.join(dir, "source", "a.txt"), "a\n");
  writeFileSync(path.join(dir, "source", "b.txt"), "b\n");
  // sha256 of "a\n"
  writeFileSync(path.join(dir, "SHA256SUMS"), "87428fc522803d31065e7bce3cf03fe475096631e5e07bbd7a0fde60c4cf25c7  source/a.txt\n");
  assert.deepEqual(await shaSumsProblems(dir), ["design: source/b.txt is not listed in SHA256SUMS"]);
  writeFileSync(path.join(dir, "source", "a.txt"), "changed\n");
  assert.match((await shaSumsProblems(dir))[0], /source\/a\.txt does not match SHA256SUMS/);
  rmSync(dir, { recursive: true, force: true });
});

// release.yml is tested here because the eval fixture leaves this file out. A release run can wait for an approval
// while main moves on, so it must build the released commit, never the run's own, and prove first that it is on main.
const release = readFileSync(path.join(root, ".github", "workflows", "release.yml"), "utf8");

// The steps of the `assets` job, each as its text. A comment above a step belongs to the one before it.
const assetsJob = release.slice(release.indexOf("\n  assets:\n"), release.indexOf("\n  finalize:\n"));
const assetsSteps = assetsJob.split(/^ {6}- /m).slice(1);

test("the release tarball is built from the released commit, and the publish job is told which one", () => {
  for (const key of ["RELEASED_SHA", "built-sha"]) {
    const values = [...release.matchAll(new RegExp(`^ +${key}: (.+)$`, "gm"))].map((m) => m[1]);
    assert.deepEqual(values, ["$" + "{{ fromJSON(needs.prepare.outputs.outputs_json).sha }}"], key);
  }
  assert.match(release, /git archive .+\\\n +--output=.+ HEAD\n/);
  assert.doesNotMatch(release, /GITHUB_SHA|github\.sha/);
});

test("main is checked out with its history, and the switch to the released commit is the next step", () => {
  assert.match(assetsSteps[0], /^uses: actions\/checkout@[0-9a-f]{40} /);
  assert.match(assetsSteps[0], /^ {10}ref: main$/m);
  assert.match(assetsSteps[0], /^ {10}fetch-depth: 0$/m);
  assert.match(assetsSteps[1], /^name: Switch to the released commit, which must be on main$/m);
  assert.equal(assetsJob.match(/uses: actions\/checkout@/g).length, 1);
});

const IDENT = ["-c", "commit.gpgsign=false", "-c", "user.name=Test", "-c", "user.email=test@example.com"];

function git(cwd, ...args) {
  const r = spawnSync("git", [...IDENT, ...args], { cwd, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

// main has two commits. `side` branches from the first and never reaches main. `origin/main` is set by hand, where
// the checkout action's fetch would leave it.
function releaseRepo(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "check-release-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const commit = (message) => {
    git(dir, "commit", "-q", "--allow-empty", "-m", message);
    return git(dir, "rev-parse", "HEAD");
  };
  git(dir, "init", "-q", "-b", "main");
  const first = commit("one");
  const tip = commit("two");
  git(dir, "update-ref", "refs/remotes/origin/main", tip);
  git(dir, "checkout", "-q", "-b", "side", first);
  const side = commit("side");
  git(dir, "checkout", "-q", "main");
  return { dir, first, tip, side };
}

// Runs the real script of the switch step, which is the last key of its step.
function runSwitch(cwd, sha) {
  const script = assetsSteps[1].split(/^ {8}run: \|\n/m)[1].replace(/^ {10}/gm, "");
  return spawnSync("bash", ["-e", "-c", script], { cwd, encoding: "utf8", env: { ...process.env, RELEASED_SHA: sha } });
}

test("the switch checks out a commit that is on main", (t) => {
  const { dir, first, tip } = releaseRepo(t);
  for (const sha of [tip, first]) {
    git(dir, "checkout", "-q", "main");
    const r = runSwitch(dir, sha);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(git(dir, "rev-parse", "HEAD"), sha);
  }
});

test("the switch refuses a commit that is not on main, and anything but a full SHA", (t) => {
  const { dir, first, tip, side } = releaseRepo(t);
  for (const [sha, message] of [
    [side, /is not in the history of main/],
    ["", /not a commit/],
    ["main", /not a commit/],
    [first.slice(0, 7), /not a commit/],
  ]) {
    const r = runSwitch(dir, sha);
    assert.equal(r.status, 1, `'${sha}' was accepted`);
    assert.match(r.stdout, message);
    assert.equal(git(dir, "rev-parse", "HEAD"), tip);
  }
});

test("the two shared release workflows are pinned to the same commit", () => {
  const pins = [...release.matchAll(/release-(prepare|publish)\.yml@([0-9a-f]{40}) /g)];
  assert.deepEqual(
    pins.map((pin) => pin[1]),
    ["prepare", "publish"],
  );
  assert.equal(pins[0][2], pins[1][2]);
});
