#!/usr/bin/env bash
set -euo pipefail

test "$VERIFY_RESULT" = success
[[ "$GITHUB_SHA" =~ ^[0-9a-f]{40}$ ]]
case "$PREVIEW_MODE:$SHARD_RESULT" in
  full:success)
    [[ "$PREVIEW_DIGEST" =~ ^[0-9a-f]{64}$ ]]
    for shard in 1 2 3 4; do
      test "$(cat "preview-passes/preview-pass-$shard/preview-pass.txt")" = "$GITHUB_SHA:$shard:$PREVIEW_DIGEST"
    done
    echo 'All four browser shards passed on the same export.'
    ;;
  docs-review-only:skipped)
    test -z "$PREVIEW_DIGEST"
    echo 'Review Markdown-only exemption; verify and privacy gates remain required.'
    ;;
  *)
    echo 'Browser preview result does not match the verified plan.' >&2
    exit 1
    ;;
esac
