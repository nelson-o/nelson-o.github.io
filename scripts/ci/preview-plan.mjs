import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const sha = /^[0-9a-f]{40}$/;
const reviewMarkdown = /^docs\/reviews\/(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.md$/;
const full = (reason) => ({ mode: "full", reason });

const git = (args) => execFileSync("git", args, {
  maxBuffer: 8 * 1024 * 1024,
  stdio: ["ignore", "pipe", "pipe"],
});

export function previewPlan({ event, base, head, tested, headRef }, runGit = git) {
  // Only an exact PR merge tree may use the narrow evidence-only exemption.
  // Main, diagnostics, unknown events, malformed refs or any Git error run all tests.
  if (event !== "pull_request" || headRef === "ci/266-five-chart-print") return full("event");
  if (![base, head, tested].every((value) => typeof value === "string" && sha.test(value))) {
    return full("refs");
  }
  try {
    const parents = String(runGit(["rev-list", "--parents", "-n", "1", tested])).trim().split(/\s+/);
    if (parents.length !== 3 || parents[0] !== tested || parents[1] !== base || parents[2] !== head) {
      return full("merge-identity");
    }

    // --no-renames makes moves a delete/add (both full). Raw modes reject mode/type
    // changes, NUL separators preserve odd names, and Git reads the entire tree diff.
    const raw = runGit(["diff", "--raw", "--no-abbrev", "--no-renames", "-z", base, tested, "--"]);
    const diff = new TextDecoder("utf-8", { fatal: true }).decode(raw);
    if (!diff.endsWith("\0")) return full("empty-or-incomplete-diff");
    const entries = diff.slice(0, -1).split("\0");
    if (entries.length % 2 !== 0) return full("unexpected-diff");
    for (let i = 0; i < entries.length; i += 2) {
      const record = /^:100644 100644 [0-9a-f]{40} [0-9a-f]{40} M$/.test(entries[i]);
      const path = entries[i + 1];
      if (!record || !reviewMarkdown.test(path) || path.split("/").some((part) => part === "." || part === "..")) {
        return full("non-evidence-change");
      }
    }
    return { mode: "docs-review-only", reason: "modified-review-markdown-only" };
  } catch {
    return full("git-or-decode-error");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = previewPlan({
    event: process.env.GITHUB_EVENT_NAME,
    base: process.env.PR_BASE_SHA,
    head: process.env.PR_HEAD_SHA,
    tested: process.env.GITHUB_SHA,
    headRef: process.env.GITHUB_HEAD_REF,
  });
  // Both values come from the fixed decision vocabulary, never changed paths or input.
  console.log(`Preview plan: ${result.mode} (${result.reason})`);
  appendFileSync(process.env.GITHUB_OUTPUT, `mode=${result.mode}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Browser preview plan\n\n${result.mode}: ${result.reason}\n\n`);
  }
}
