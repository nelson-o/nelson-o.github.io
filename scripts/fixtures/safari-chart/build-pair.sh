#!/usr/bin/env bash
# Run only inside the pinned Linux image. The normal Pages export is untouched.
set -euo pipefail
checkout_root=$(pwd -P)
workspace_root=$(cd -- "$GITHUB_WORKSPACE" && pwd -P)
if [[ "$checkout_root" != "$workspace_root" ]]; then
  echo "Expected to run in the Actions checkout" >&2
  exit 1
fi
fixture="$checkout_root/scripts/fixtures/safari-chart"
pair="$RUNNER_TEMP/diagram-pair"
mkdir -p "$pair"/{base,trial,inputs}
git -c safe.directory="$checkout_root" -C "$checkout_root" archive --output="$pair/base.tar" "$BASE_SHA"
for variant in base trial; do
  tar -xf "$pair/base.tar" -C "$pair/$variant"
done
(cd "$pair/trial" && git apply --no-index "$fixture/experiment.patch")
cd "$pair/inputs"
curl -fsSL 'https://deb.debian.org/debian/pool/main/f/fonts-noto-cjk/fonts-noto-cjk_20240730+repack1-1_all.deb' -o noto.deb
echo 'f5dc28a754e17327d99f0a612134d92c8dd6187314ae967cb77f25df60860139  noto.deb' | sha256sum -c -
dpkg-deb -x noto.deb .
fonts="$PWD/usr/share/fonts/opentype/noto"
sed -i "s|CJK_FONT_DIR|$fonts|" "$pair/trial/scripts/fixtures/noto-sans/fonts.conf"
export FONTCONFIG_FILE="$pair/trial/scripts/fixtures/noto-sans/fonts.conf"
cd "$pair/base"
bun ci
shell=$(node -e "const r=require('playwright-core/package.json'); if(r.version!=='1.59.1') process.exit(1); console.log(require('path').join(process.env.PLAYWRIGHT_BROWSERS_PATH,'chromium_headless_shell-1217/chrome-headless-shell-linux64/chrome-headless-shell'))")
echo "22d72b589f908111fa29ff4e61ead8a0601e925177f59c70e2e851c22e9b1886  $shell" | sha256sum -c -
ln -s "$pair/base/node_modules" "$pair/trial/node_modules"
for variant in base trial; do
  (cd "$pair/$variant" && bun run build)
done
cd "$pair/trial"
echo 'ecb389562a0eb5fbc6939fe37677ef8a71d696684db486ebc8f7b3f7cae25496  lib/mdx/chart-probe.json' | sha256sum -c -
cd "$pair"
mkdir -p "$GITHUB_WORKSPACE/pair"
for variant in base trial; do
  (cd "$variant/out" && tar -czf "$GITHUB_WORKSPACE/pair/$variant.tgz" .)
done
(cd "$GITHUB_WORKSPACE/pair" && sha256sum base.tgz trial.tgz > SHA256SUMS)
