# Palette Themes — current status

Last updated: 2026-12-13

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
- Static tests: 16 passing.
- Firefox integration tests: 20 passing.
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

## Repository state

- Local git repository initialized on branch `main`.
- GitHub remote: `git@github.com:Rakshire/palettes.git` (private repository).
- Final verified development archive: `dist/palette-themes-0.1.0.xpi`,
  SHA-256 `b76a2ea2c88dff582ea30ae83afb93645f8e5697333a254a20a661a7b5e8f43e`.
  The archive is a local build artifact and is intentionally not committed.

## Next steps

1. Manually test the temporary add-on in the user's normal Firefox profile.
2. Consider a wider real-site compatibility pass before public release.
3. Only after the user asks, create a public GitHub repository.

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
