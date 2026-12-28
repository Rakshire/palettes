# Palette Themes — current status

Last updated: 2026-12-28

## Current phase

Initial standalone implementation.

## Done

- Referenced the exported skin CSS files as design/provenance input.
- Extracted the six source palettes and design lessons.
- Chosen a standalone Firefox WebExtension architecture with no background
  worker, no network calls, no telemetry, and no runtime colour inversion.
- Created the project documentation baseline (`README.md`, `SPEC.md`,
  `DECISIONS.md`, `FINDINGS.md`, `STATUS.md`, `TESTING.md`).

## Done since baseline

- Implemented shared palette validation, WCAG contrast derivation, settings
  sanitation, custom-theme resolution, and parent-domain host matching.
- Implemented declarative user-origin content CSS activated by a tiny
  backgroundless content script.
- Implemented global enable/disable, per-host exclusions, live storage updates,
  iframe support, and optional backing for transparent raster artwork.
- Implemented the toolbar popup and full options/theme editor with native color
  pickers, direct hex input, custom theme save/update/delete, and readability
  reporting.
- Implemented deterministic `.xpi` packaging.
- Diagnosed and fixed real-world CSS mask-icon disappearance using a narrow,
  debounced, user-disableable compatibility scan that checks masks only and
  never inspects colours or image pixels.
- Added static guardrails keeping that scan bounded.
- Real-site smoke checks: Wikipedia and MDN themed readably; Wikipedia's
  masked toolbar icons were initially invisible and are now visible after the
  compatibility fix. `example.com` DNS resolution failed environmentally during
  the pass and is not counted as a site result.
- Follow-up interactive-site fixes: added a root-only hydration-interference
  guard so themes are restored after page startup removes them; narrowed the
  media backing to translucent raster-only backing after rectangular SVG/icon
  artifacts were reproduced on Google and the interactive site; exposed the backing
  toggle in the popup.
- Additional media-overlay fix: classed transparent click-capture buttons no
  longer receive an opaque generic button surface, while classless native
  buttons remain visibly themed.
- SVG files loaded through `<img>` are now excluded from raster backing after
  small interface icons reproduced the remaining grey-box artifact.
- Navigation/sidebar chrome now keeps an opaque theme background so underlying
  fixed/mobile layers cannot show through as duplicate graphics; this
  resolved the duplicated logo.
- Added opt-in CSS background stripping for legacy sites whose decorative
  background images conflict with recolored text; real `<img>` content remains
  untouched.
- Diagnosed the Android/IronFox activation recurrence as an MV3 host-permission
  platform problem rather than the earlier hydration bug. Version 0.1.1 added a
  runtime recovery prompt, but the user reported no improvement on IronFox.
  Further investigation found that IronFox/Phoenix hardening disables automatic
  MV3 host-permission grants and Mozilla still recommends MV2 for
  Android-targeted extensions. Version 0.1.2 therefore converts the extension
  to Manifest V2 fixed install-time content-script access while preserving the
  same no-background architecture, minimal `storage`/`activeTab` permission
  list, and desktop cascade behavior.
- The signed MV2 0.1.2 build was confirmed working on Android/IronFox: themes
  apply automatically on most webpages. Testing then exposed a systemic
  overlay defect: full-screen search/autocomplete layers (reported on Google
  mobile) rely on opaque backgrounds to occlude the page beneath, which the
  transparent-surface reset stripped. Version 0.1.3 adds a bounded
  hit-test-based overlay occlusion scan (`document.elementsFromPoint`
  point-sampling, structural checks only, media-overlap protection,
  user-toggleable) plus declarative opaque panel surfaces for
  menu/listbox/tooltip/modal/popover semantics.

## Repository state

- GitHub remote: `git@github.com:Rakshire/palettes.git` (public, AGPL-3.0).
- Current version: 0.1.18, awaiting Mozilla signing. It backs hover cards whose
  content sits inside `display: contents` elements, and stops blacking out
  videos in modal viewers and photos under click layers. 0.1.17 is the latest
  signed release on GitHub.
- Archives under `dist/` are local build artifacts and are not committed.
  Release downloads and their SHA-256 hashes are on GitHub Releases.
- Signing uses Mozilla's unlisted/self-distribution flow. Android
  compatibility is derived from the manifest.
- Test state: 24 static tests and 60 Firefox integration tests passing;
  addons-linter reports no errors, warnings, or notices.
- Version note: the performance audit work ships as 0.1.4 because 0.1.3 was
  already submitted to AMO before the audit completed. The reading-surface
  background fix (top-level quotations use the base background) then shipped
  as 0.1.5 to avoid two different binaries sharing the 0.1.4 version while
  signing was in progress, the article/reading-surface correction shipped
  as 0.1.6 for the same reason, and per-site feature overrides shipped as
  0.1.7, the opt-in media-overlap surfacing feature shipped as 0.1.8, and the
  media-internal-chrome exclusion for that scan shipped as 0.1.9.
- Performance state: mutation-workload benchmarks show zero inline-style
  overhead and roughly 25 microseconds worst-case cost per heavy mutation
  batch with all compatibility fixes enabled. Those benchmarks predate the
  hover scan, which runs up to three times after the pointer settles.
  See FINDINGS.md for the measurement method and DECISIONS.md for the
  interaction-trigger tradeoff.

## Next steps

1. Confirm the black-video fix with the tester on signed-in Instagram pages.
2. Sign 0.1.18, then publish it on GitHub Releases.
3. Continue manual desktop-site compatibility testing.

## Verification commands

```sh
python3 -m unittest tests.test_static -v
.venv/bin/python -m unittest tests.test_browser_integration -v
python3 tools/build_xpi.py
```

Browser integration test setup is documented in `TESTING.md`.

## Session-resume notes

If a new session picks this up, read in this order:

1. `STATUS.md`
2. `DECISIONS.md`
3. `SPEC.md`
4. `FINDINGS.md`
5. `README.md`

This project is standalone; do not merge it into any other repository.
