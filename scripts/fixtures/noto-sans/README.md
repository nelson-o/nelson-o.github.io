# Native font fixture for the issue 266 preview diagnostic

These unmodified files come from Debian's fonts-noto-core 20201225-2 (architecture all). The fonts are distributed under the SIL Open Font License 1.1. The accompanying COPYRIGHT file preserves upstream attribution and the license text. This directory sits outside the site's public assets.

[Official Debian package](https://deb.debian.org/debian/pool/main/f/fonts-noto/fonts-noto-core_20201225-2_all.deb)

| File | SHA-256 |
|---|---|
| fonts-noto-core_20201225-2_all.deb | 97978d09b68445fcf85342b106cd2e812d7813e3d5626f9884a5f344c3a55973 |
| usr/share/fonts/truetype/noto/NotoSans-Regular.ttf | 89c3c497f618fdaa0b2d1e98fef93582f28c71debd2c4a8cdf41f190ced2909d |
| usr/share/fonts/truetype/noto/NotoSans-Bold.ttf | e83493c945848ecd4a9ad0f6d19164541a0d3e23a9c952304a00a46e00272ac5 |

To reproduce provenance, verify the archive digest, extract the archive with dpkg-deb -x, and compare both font digests. CI reads the checked-in fixtures and checks their digests before launching Chromium.
