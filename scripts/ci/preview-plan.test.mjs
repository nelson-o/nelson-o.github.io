import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { previewPlan } from "./preview-plan.mjs";

const base = "a".repeat(40);
const head = "b".repeat(40);
const tested = "c".repeat(40);
const merge = { event: "pull_request", base, head, tested, headRef: "test/review" };
const record = (path, status = "M", mode = "100644") =>
  `:100644 ${mode} ${base} ${head} ${status}\0${path}\0`;
const fixture = (diff, parents = `${tested} ${base} ${head}\n`) => (args) => {
  if (args[0] === "rev-list") {
    assert.deepEqual(args, ["rev-list", "--parents", "-n", "1", tested]);
    return Buffer.from(parents);
  }
  assert.deepEqual(args, ["diff", "--raw", "--no-abbrev", "--no-renames", "-z", base, tested, "--"]);
  return Buffer.from(diff);
};
const decide = (diff, event = merge, parents) => previewPlan(event, fixture(diff, parents)).mode;

test("only existing ordinary review markdown modifications may omit preview", () => {
  assert.equal(decide(record("docs/reviews/bench/README.md")), "docs-review-only");
  assert.equal(decide(record("docs/reviews/a.md") + record("docs/reviews/b.md")), "docs-review-only");
});

test("code, shared assets, content, workflow, tooling, lock and policy all run full", () => {
  for (const path of [
    "app/page.tsx", "components/site.tsx", "lib/privacy.ts", "public/a.png", "content/en/a.mdx",
    ".github/workflows/deploy.yml", "bun.lock", "package.json", "playwright.config.ts",
    "scripts/ci/preview-plan.mjs", "e2e/privacy.spec.ts", "docs/design-tokens.json",
    "docs/maintenance.md", "docs/privacy-operations.md", "AGENTS.md", "README.md", "unknown",
    "docs/reviews/a.png", "docs/reviews/a.mdx", "docs/reviews/a.md\nclient.ts",
  ]) {
    assert.equal(decide(record("docs/reviews/a.md") + record(path)), "full", path);
  }
});

test("adds, removals, copies, renames and type/mode changes run full", () => {
  for (const status of ["A", "D", "C100", "R100", "T", "U"]) {
    assert.equal(decide(record("docs/reviews/a.md", status)), "full", status);
  }
  assert.equal(decide(record("docs/reviews/a.md", "M", "100755")), "full");
  assert.equal(decide(record("docs/reviews/a.md", "M", "120000")), "full");
});

test("pushes, diagnostic branch, unknown refs, parent mismatches and errors run full", () => {
  const diff = record("docs/reviews/a.md");
  for (const event of ["push", "workflow_dispatch", "unknown"]) {
    assert.equal(decide(diff, { ...merge, event }), "full");
  }
  assert.equal(decide(diff, { ...merge, headRef: "ci/266-five-chart-print" }), "full");
  assert.equal(decide(diff, { ...merge, base: "" }), "full");
  assert.equal(decide(diff, merge, `${tested} ${head} ${base}\n`), "full");
  assert.equal(decide(diff, merge, `${tested} ${base}\n`), "full");
  assert.equal(previewPlan(merge, () => { throw Error("Git failed"); }).mode, "full");
  assert.equal(previewPlan(merge, (args) => args[0] === "rev-list"
    ? Buffer.from(`${tested} ${base} ${head}\n`)
    : Buffer.from([255])).mode, "full");
});

test("empty, truncated, malformed and ambiguous output run full", () => {
  for (const diff of ["", "\0", record("docs/reviews/a.md").slice(0, -1),
    record("docs/reviews/a.md") + "truncated\0", "??\0docs/reviews/a.md\0"]) {
    assert.equal(decide(diff), "full");
  }
});


test("real Git merge trees distinguish modified review Markdown, mixed code, rename and deletion", () => {
  const cwd = mkdtempSync(join(tmpdir(), "preview-plan-test-"));
  try {
    const runGit = (args) => execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    const git = (...args) => runGit(args).toString().trim();
    git("init", "-q", "-b", "main");
    git("config", "user.name", "CI fixture");
    git("config", "user.email", "fixture@example.invalid");
    mkdirSync(join(cwd, "docs/reviews"), { recursive: true });
    writeFileSync(join(cwd, "docs/reviews/a.md"), "Before\n");
    writeFileSync(join(cwd, "source.ts"), "export const x = 1;\n");
    git("add", ".");
    git("commit", "-qm", "Synthetic base");
    const actualBase = git("rev-parse", "HEAD");

    const scenarios = [
      ["review", () => writeFileSync(join(cwd, "docs/reviews/a.md"), "After\n"), "docs-review-only"],
      ["mixed", () => {
        writeFileSync(join(cwd, "docs/reviews/a.md"), "After\n");
        writeFileSync(join(cwd, "source.ts"), "export const x = 2;\n");
      }, "full"],
      ["rename", () => renameSync(join(cwd, "docs/reviews/a.md"), join(cwd, "docs/reviews/b.md")), "full"],
      ["delete", () => rmSync(join(cwd, "docs/reviews/a.md")), "full"],
    ];
    for (const [name, change, expected] of scenarios) {
      git("checkout", "-qb", name, actualBase);
      change();
      git("add", "-A");
      git("commit", "-qm", name);
      const actualHead = git("rev-parse", "HEAD");
      git("checkout", "-qB", "fixture-merge", actualBase);
      git("merge", "--no-ff", "--no-edit", name);
      const actualTested = git("rev-parse", "HEAD");
      assert.equal(previewPlan({
        event: "pull_request", base: actualBase, head: actualHead,
        tested: actualTested, headRef: name,
      }, runGit).mode, expected, name);
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
