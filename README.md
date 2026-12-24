# Palette Themes for Firefox

**Working title.** Palette Themes is a lightweight, local-only Firefox web
extension that applies readable colour themes across websites. Its built-in
palettes are derived from the source-skin generated in an earlier skins project, but the extension is fully standalone and does not depend on
that application.

The project is intentionally **not** a Dark Reader clone. It does not invert or
analyze page colours at runtime, does not apply image filters, and does not run
a persistent background worker. It uses a small declarative stylesheet plus CSS
custom properties selected by the user.

## AI development disclaimer

This extension was designed and written with substantial AI assistance
([Devin](https://devin.ai), by Cognition): architecture, implementation,
test authoring, live-site diagnosis, and documentation were driven largely
by an AI agent under human direction. The human maintainer selected the
requirements and constraints, performed real-browser acceptance testing,
reviewed behavioral tradeoffs, and directed iteration. If AI authorship
matters to you when evaluating software, consider this your notice; the
extension itself contains no AI features and makes no network calls.

## Features

- Six built-in palettes: True Black, Light, Terminal Green, Midnight Blue,
  Sepia Paper, and Gilded.
- Global enable/disable and per-host exclusions.
- Per-site feature overrides: tune individual compatibility features (image backing, CSS background stripping, mask icons, overlay readability) per host without changing global defaults, from the popup or the options page.
- Theme editor with native colour pickers and direct hex input.
- User-created themes saved in local extension storage.
- Image-safe design: no inversion, filters, opacity changes, or blanket removal
  of images/background images. Transparent raster artwork receives an optional
  theme-aware translucent backing so dark/light assets remain visible. SVG
  icons are not boxed in by that backing, whether inline or loaded through
  `<img>`.
- Reload-resistant activation: bounded root guards reapply theme variables when
  site hydration/startup code removes them.
- CSS mask-icon compatibility: icons drawn with masks keep palette-colored ink
  through a tiny bounded, user-disableable compatibility scan. The scan checks
  masks only; it does not inspect colours or image pixels.
- Optional stripping of decorative CSS background images for older light-themed
  sites.
- Overlay-safe control handling: transparent media click-capture buttons are
  not painted into opaque rectangles.
- Overlay occlusion handling: full-screen search, suggestion, and autocomplete
  layers keep an opaque theme backing so the page beneath cannot bleed through,
  using a bounded structural hit-test check that never analyses colours or
  images and skips layers covering media.
- Android-oriented permission model: HTTP/HTTPS content-script access is fixed
  at install time under Manifest V2 rather than exposed as a revocable
  Manifest V3 origin grant, avoiding the incomplete MV3 permission flow on
  Firefox for Android and hardened forks.
- No network calls, telemetry, analytics, donation links, AI integrations, or
  remote assets.
- No build step required for development; the extension is plain WebExtensions
  HTML/CSS/JavaScript.

## Project status

Early implementation. See `STATUS.md` for the current state and next steps.
The target is Firefox and Firefox for Android 144+ because Firefox 144 added
support for declaring the cascade origin of statically injected content CSS.

## Development layout

- `manifest.json` — WebExtension manifest (Manifest V2)
- `src/shared/` — palette data, validation, contrast derivation, storage helpers
- `src/content/` — tiny content script that activates/deactivates theme variables
- `src/content/content.css` — declarative image-safe stylesheet
- `src/popup/` — toolbar popup
- `src/options/` — settings and theme editor
- `tests/` — static and browser integration tests
- `tools/` — packaging/verification helpers

## Running tests

Static tests use only Python's standard library:

```sh
python3 -m unittest tests.test_static -v
```

Browser integration tests require Firefox and the optional development
dependencies described in `TESTING.md`.

## Loading in Firefox

During development, open `about:debugging`, choose **This Firefox**, then
**Load Temporary Add-on...**, and select this repository's `manifest.json`.

For an installable development archive, run:

```sh
python3 tools/build_xpi.py
```

The resulting `.xpi` is written under `dist/`.

## Firefox for Android and IronFox

Install a Mozilla-signed `.xpi` through the browser's **Install add-on from
file** flow. Since version 0.1.2 the extension uses Manifest V2, so the static
HTTP/HTTPS content scripts have install-time access rather than revocable MV3
origin controls. The extension's explicit permission list remains small
(`storage` and `activeTab`); it does not add broad host API permissions.
Accept the add/update prompt completely. There is no separate **Allow website
access** button in current versions; if that button appears, the superseded
0.1.1 build is still installed.

The browser-side compatibility floor is declared in the manifest through
`browser_specific_settings.gecko_android`. AMO's version-management page may
still need **Firefox for Android** added manually because new-version uploads
can inherit the previous version's desktop-only compatibility metadata; that
AMO metadata issue is separate from local-file installation.

## License

MIT. See `LICENSE`.
