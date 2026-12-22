# Round 4 · Which file did the loader get?

21 December 2026, Taipei. A compatibility test with a fictional card printer. The fixture measures acceptance, diagnostics and loaded values. There is no timing comparison.

## Reproduce

From this directory on Linux x86-64 with glibc, Node 24.22.2, npm and Python 3.12.14, use an isolated package directory. Keep Python assertions enabled. The compiler aliases let each command invoke a specific package even though both expose a binary called `tsc`.

```sh
set -eu
lab=$(mktemp -d)
npm install --prefix "$lab" --ignore-scripts --no-audit --no-fund --save-exact \
  ts70@npm:typescript@7.0.2 ts71@npm:typescript@7.1.2 @deno/linux-x64-glibc@2.9.9
python3 check.py "$lab/node_modules" >"$lab/first.txt"
python3 check.py "$lab/node_modules" >"$lab/second.txt"
cmp "$lab/first.txt" "$lab/second.txt"
diff -u results.txt "$lab/first.txt"
```

The script creates its own temporary source tree, config and Deno cache. It checks both compiler versions, then invokes each with `-p . --noEmit --pretty false`. Both read the same explicit file list, strict checking, ES2022 target, ESNext modules, bundler resolution and no automatic ambient type packages. No bundler is involved. The script checks the diagnostic code set and file, then prints the exit status and first diagnostic. A 7.0.2 parser failure in the declaration file says nothing about acceptance of the consumer. The 7.1.2 mixed case appends the ordinary wildcard to the two qualified declarations.

Each run has 30 no-emit compiler invocations, one 7.1.2 emit and 14 Deno launches. Diagnostics and process exit codes are recorded separately. Only the generated fixture directory in file URLs is normalized. The two compiler wrapper packages, both native Linux packages and the Deno package were checked against npm integrity metadata.

The Deno command is `deno run --no-check --no-config --cached-only`, with and without `--unstable-raw-imports` for each source. The transcript labels those modes `default` and `raw`. Deno reports its bundled TypeScript version but does no type checking here. The last two launches for the text case use emitted JavaScript and no experimental flag. The first must fail on a missing file in the output folder. The second must print the expected value after copying exactly six bytes. The script checks that the JavaScript stayed identical. This is a local output directory test, with no deployment, browser, CDN or application bundler.

## Primary sources

- Microsoft’s [December 17 announcement](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1/) explains attribute-qualified ambient declarations and their file lookup limit. Compared [7.0.2](https://github.com/microsoft/TypeScript/releases/tag/v7.0.2) with [7.1.2](https://github.com/microsoft/TypeScript/releases/tag/v7.1.2). The [npm registry](https://registry.npmjs.org/typescript) listed those as the two most recent stable versions on the test date.
- Deno’s [July 2025 introduction](https://deno.com/blog/v2.4) describes the original experimental flag. This run tests the behavior of [2.9.9](https://github.com/denoland/deno/releases/tag/v2.9.9) directly. It does not generalize the flag requirement to other releases.
