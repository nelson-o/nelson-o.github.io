import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const script = fileURLToPath(new URL("./preview-gate.sh", import.meta.url));
const revision = "a".repeat(40);
const digest = "b".repeat(64);

test("required preview check accepts only full verified receipts or intentional review-only skip", () => {
  const cwd = mkdtempSync(join(tmpdir(), "preview-gate-test-"));
  try {
    const receipt = (shard) => join(cwd, "preview-passes", `preview-pass-${shard}`, "preview-pass.txt");
    for (let shard = 1; shard <= 4; shard++) {
      mkdirSync(join(cwd, "preview-passes", `preview-pass-${shard}`), { recursive: true });
      writeFileSync(receipt(shard), `${revision}:${shard}:${digest}\n`);
    }
    const run = (verify, mode, result, expected = digest) => spawnSync("bash", [script], {
      cwd,
      env: { ...process.env, VERIFY_RESULT: verify, PREVIEW_MODE: mode,
        SHARD_RESULT: result, PREVIEW_DIGEST: expected, GITHUB_SHA: revision },
      encoding: "utf-8",
    }).status;

    for (const verify of ["success", "failure", "cancelled", "skipped", ""]) {
      for (const mode of ["full", "docs-review-only", "unknown", ""]) {
        for (const result of ["success", "failure", "cancelled", "skipped", ""]) {
          const allowed = verify === "success" && (
            (mode === "full" && result === "success") || (mode === "docs-review-only" && result === "skipped")
          );
          assert.equal(run(verify, mode, result, mode === "docs-review-only" ? "" : digest) === 0, allowed, `${verify}:${mode}:${result}`);
        }
      }
    }

    assert.notEqual(run("success", "docs-review-only", "skipped", digest), 0);
    assert.notEqual(run("success", "full", "success", ""), 0);
    assert.notEqual(run("success", "full", "success", "c".repeat(64)), 0);
    rmSync(receipt(3));
    assert.notEqual(run("success", "full", "success"), 0);
    writeFileSync(receipt(3), `${revision}:2:${digest}\n`);
    assert.notEqual(run("success", "full", "success"), 0);
    writeFileSync(receipt(3), `${"c".repeat(40)}:3:${digest}\n`);
    assert.notEqual(run("success", "full", "success"), 0);
    writeFileSync(receipt(3), `${revision}:3:${digest}\n`);
    assert.equal(run("success", "full", "success"), 0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
