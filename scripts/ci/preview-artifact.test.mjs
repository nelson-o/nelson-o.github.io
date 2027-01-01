import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const script = fileURLToPath(new URL("./preview-artifact.sh", import.meta.url));

test("artifact receipt rejects changes, missing/extra files, wrong revision and unexpected hidden files", () => {
  const cwd = mkdtempSync(join(tmpdir(), "preview-artifact-test-"));
  try {
    const git = (...args) => execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    git("init", "-q");
    git("-c", "user.name=CI fixture", "-c", "user.email=fixture@example.invalid",
      "commit", "--allow-empty", "-qm", "Synthetic fixture");
    const revision = git("rev-parse", "HEAD").toString().trim();
    let digest = "";
    const run = (mode, sha = revision, expected = digest, workspace = cwd) => spawnSync("bash", [script, mode], {
      cwd, env: { ...process.env, GITHUB_ACTIONS: "true", GITHUB_WORKSPACE: workspace,
        GIT_TEST_ASSUME_DIFFERENT_OWNER: "1", GITHUB_SHA: sha, GITHUB_OUTPUT: join(cwd, "output"),
        EXPECTED_PREVIEW_DIGEST: expected }, encoding: "utf-8",
    }).status;
    mkdirSync(join(cwd, "out"));
    writeFileSync(join(cwd, "out/index.html"), "<main>Fixture</main>");
    writeFileSync(join(cwd, "out/.nojekyll"), "");
    assert.equal(run("stamp"), 0);
    digest = createHash("sha256").update(readFileSync(join(cwd, "preview-integrity/sha256.txt"))).digest("hex");
    assert.equal(readFileSync(join(cwd, "output"), "utf-8"), `digest=${digest}\n`);
    assert.equal(run("verify"), 0);
    assert.notEqual(run("verify", revision, digest, join(cwd, "out")), 0);
    assert.notEqual(run("verify", revision, "0".repeat(64)), 0);

    writeFileSync(join(cwd, "out/index.html"), "<main>Changed</main>");
    assert.notEqual(run("verify"), 0);
    writeFileSync(join(cwd, "out/index.html"), "<main>Fixture</main>");
    rmSync(join(cwd, "out/.nojekyll"));
    assert.notEqual(run("verify"), 0);
    writeFileSync(join(cwd, "out/.nojekyll"), "");
    writeFileSync(join(cwd, "out/extra.txt"), "unexpected");
    assert.notEqual(run("verify"), 0);
    rmSync(join(cwd, "out/extra.txt"));
    assert.notEqual(run("verify", "0".repeat(40)), 0);

    writeFileSync(join(cwd, "out/.unreviewed"), "synthetic");
    assert.notEqual(run("stamp"), 0);
    rmSync(join(cwd, "out/.unreviewed"));
    symlinkSync("index.html", join(cwd, "out/link.html"));
    assert.notEqual(run("stamp"), 0);
    rmSync(join(cwd, "out/link.html"));
    assert.equal(run("stamp"), 0);
    assert.equal(run("verify"), 0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
