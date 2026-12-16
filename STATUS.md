# Palette Themes — current status

Last updated: 2026-12-16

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
- Static tests: 19 passing.
- Firefox integration tests: 21 passing.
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
- Diagnosed the Android/IronFox activation recurrence as missing persistent
  MV3 host permission rather than the earlier hydration bug. Version 0.1.1 adds
  popup/options website-access recovery through a user-action permission
  prompt and declares an explicit `gecko_android` Firefox 144 floor.

## Repository state

- Local git repository initialized on branch `main`.
- GitHub remote: `git@github.com:Rakshire/palettes.git` (private repository).
- Mozilla unlisted/self-distribution signing was completed for version 0.1.0.
  The signed 0.1.0 file downloaded by the user was
  `8840abb9d033474cbacc-0.1.0.xpi`, SHA-256
  `868c9a1e01951f95c392af9224aff43b734596d8a63be1e6616656e8c9bc191e`.
- Current verified development archive: `dist/palette-themes-0.1.1.xpi`,
  SHA-256 `80381758876bbe21dd82c9e02d7967de274dd897aee557bad46c997c070de495`.
  This 0.1.1 archive is unsigned and must be submitted to Mozilla signing before
  permanent installation in normal Firefox/IronFox. Archives under `dist/` are
  local build artifacts and intentionally not committed.

## Next steps

1. Submit `dist/palette-themes-0.1.1.xpi` through the same Mozilla unlisted
   signing flow, then install the signed 0.1.1 file on Android/IronFox.
2. On Android, if themes do not activate automatically, open the Palette Themes
   popup or settings and use **Allow website access**, then reload open pages.
   Record whether this resolves the issue in `FINDINGS.md`.
3. Continue manual desktop-site compatibility testing and consider a wider
   real-site pass before any public release.
4. Decide whether the private GitHub repository should eventually become public;
   do not make it public without explicit user approval.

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

Do not merge this project into any other repository; that is the
separate an earlier skins project repository and currently has unrelated uncommitted
source-skin changes.
