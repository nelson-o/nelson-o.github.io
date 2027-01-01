#!/usr/bin/env bash
set -euo pipefail

# Bind every downloaded preview export to the exact tested commit and file set.
# This is an integrity receipt for the workflow's own artifact, not an external
# signature or protection from a malicious change to the workflow itself.
revision=${GITHUB_SHA:-}
[[ "$revision" =~ ^[0-9a-f]{40}$ ]]
# The container may run as a different user from actions/checkout. Scope
# trust to this one command, only at the exact workspace root.
if [[ ${GITHUB_ACTIONS:-} == true ]]; then
  root=$(pwd -P)
  workspace=$(cd -- "${GITHUB_WORKSPACE:?}" && pwd -P)
  test "$root" = "$workspace"
  test "$(git -c safe.directory="$root" rev-parse HEAD)" = "$revision"
else
  test "$(git rev-parse HEAD)" = "$revision"
fi

receipt=preview-integrity
manifest() {
  test -s out/index.html
  # The only hidden file currently expected in the public export is .nojekyll.
  # Refuse unexpected hidden files or symlinks before enabling hidden uploads.
  test -z "$(find out -mindepth 1 -name '.*' ! -path out/.nojekyll -print -quit)"
  test -z "$(find out -type l -print -quit)"
  find out -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum
}

case "${1:-}" in
  stamp)
    mkdir -p "$receipt"
    printf '%s\n' "$revision" > "$receipt/revision.txt"
    manifest > "$receipt/sha256.txt"
    test -s "$receipt/sha256.txt"
    if test -n "${GITHUB_OUTPUT:-}"; then
      digest=$(sha256sum "$receipt/sha256.txt")
      printf 'digest=%s\n' "${digest%% *}" >> "$GITHUB_OUTPUT"
    fi
    ;;
  verify)
    test "$(cat "$receipt/revision.txt")" = "$revision"
    test -s "$receipt/sha256.txt"
    actual=$(mktemp)
    trap 'rm -f "$actual"' EXIT
    manifest > "$actual"
    cmp "$receipt/sha256.txt" "$actual"
    digest=$(sha256sum "$receipt/sha256.txt")
    test "${digest%% *}" = "${EXPECTED_PREVIEW_DIGEST:-}"
    echo "Preview export revision and complete file hashes match."
    ;;
  *)
    echo 'Usage: preview-artifact.sh stamp|verify' >&2
    exit 2
    ;;
esac
