// The draft step of the watching-pr-checks skill: a draft cannot be merged, so the
// skill marks it ready and reads the checks again before it asks about the merge.
// Run: node --test .claude/tests/watching-pr-checks.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const skill = readFileSync(new URL("../skills/watching-pr-checks/SKILL.md", import.meta.url), "utf8");

/** The text from one heading up to the next one named. */
function section(from, to) {
  const start = skill.indexOf(from);
  const end = skill.indexOf(to);
  assert.ok(start >= 0 && end > start, `no section from "${from}" to "${to}"`);
  return skill.slice(start, end);
}

test("step 1 reads isDraft", () => {
  assert.ok(section("### 1", "### 2").includes("gh pr view --json number,headRefName,state,isDraft"));
});

test("step 3a stops on a kept draft, then marks ready, repeats step 2, then merges", () => {
  const step = section("### 3a", "### 3b");
  const order = [
    /keep\s+the\s+PR\s+a\s+draft/u,
    /gh pr ready <number>/u,
    /repeat\s+step\s+2\s+once/u,
    /gh pr merge <number>/u,
    /merge\s+queue/u,
  ].map((pattern) => step.search(pattern));
  assert.ok(order.every((index) => index >= 0), `a step is missing: ${order}`);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test("gh pr ready is not pre-approved", () => {
  const frontmatter = skill.split("---\n")[1];
  assert.ok(!frontmatter.includes("gh pr ready"));
});
