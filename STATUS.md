# Palette Themes — current status

Last updated: 2026-12-24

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

- Local git repository initialized on branch `main`.
- GitHub remote: `git@github.com:Rakshire/palettes.git` (private repository).
- Mozilla unlisted/self-distribution signing was completed for version 0.1.0.
  The signed 0.1.0 file downloaded by the user was
  `8840abb9d033474cbacc-0.1.0.xpi`, SHA-256
  `868c9a1e01951f95c392af9224aff43b734596d8a63be1e6616656e8c9bc191e`.
- Current verified development archive: `dist/palette-themes-0.1.16.xpi`,
  SHA-256 `5d1289c7fbf89d5721b4ccfd37ccc573551b0fa1aacd0321b6d1dd3a0ae897c7`.
- 0.1.15 was published on GitHub Releases in both AMO-signed and unsigned
  forms. 0.1.16 fixes hover-tooltip backing flapping (item-database tooltips):
  hidden singleton surfaces keep their tags, lattice-missed tagged layers are
  unjudgeable rather than disqualified, media protection evaluates before the
  tier logic, and mouseover is a throttled interaction-scan trigger.
  This archive is unsigned and must be submitted to Mozilla signing before
  permanent installation in normal Firefox/IronFox. The signed 0.1.2 build
  (approved on AMO with correct Firefox + Firefox for Android 144.0–*
  compatibility) is the current working Android baseline. Archives under
  `dist/` are local build artifacts and intentionally not committed.
- Test state: 23 static tests and 51 Firefox integration tests passing.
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
  batch with all compatibility fixes enabled; zero cost when pages are quiet.
  See FINDINGS.md for the measurement method and DECISIONS.md for the
  interaction-trigger tradeoff.

## Next steps

1. Submit `dist/palette-themes-0.1.14.xpi` through the same Mozilla unlisted
   signing flow when the user is ready; Android compatibility is derived from
   the manifest automatically (verified with 0.1.2).
2. Install the signed 0.1.9 file on Android/IronFox and re-test Google mobile
   search specifically: tapping the search box should show the suggestion layer
   opaquely, and search results must not bleed through. Also watch other
   autocomplete/overlay interfaces. Record results in `FINDINGS.md`.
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

This project is standalone; do not merge it into any other repository.
