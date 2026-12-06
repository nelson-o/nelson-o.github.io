# Japanese chart comparison for issue 156

This draft-only workflow builds two static exports of the PR base in one Linux container, then serves them on separate loopback ports in one Apple Silicon Safari session. Only the temporary candidate receives the article-scoped generation experiment. The patch includes its source collector, shared inline palette styles, per-occurrence IDs, and source fallback. It leaves the translation suggestion and ordinary repository build unchanged. No generated chart is committed.

The generation package, Chromium executable and expected twenty-chart manifest are checked by SHA-256. A mismatch ends the Linux job before Safari is scheduled. The CJK package is Debian fonts-noto-cjk 1:20240730+repack1-1; extraction is confined to the runner's temporary directory. The pinned Playwright image contains the headless shell. The normal Pages verification and deployment workflows are independent.

The native session visits the full Japanese article inside a 390 CSS pixel desktop browsing context and uses its Settings control. The artifact records observed inner and outer viewport, capabilities, palette, chart geometry, text wrapping and overhang, icon glyphs and marker references before and after switching themes. Inspect the chart screenshots alongside the measurements. Safari native PDF output is outside this layout smoke.
