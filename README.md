# Palette Themes for Firefox

**Working title.** Palette Themes is a lightweight, local-only Firefox web
extension that applies readable colour themes across websites. Its built-in
palettes are derived from the source-skin generated in an earlier skins project, but the extension is fully standalone and does not depend on
that application.

The project is intentionally **not** a Dark Reader clone. It does not invert or
analyze page colours at runtime, does not apply image filters, and does not run
a persistent background worker. It uses a small declarative stylesheet plus CSS
custom properties selected by the user.

## Features

- Six built-in palettes: True Black, Light, Terminal Green, Midnight Blue,
  Sepia Paper, and Gilded.
- Global enable/disable and per-host exclusions.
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
- Manifest V3 website-access recovery: if Android/Firefox does not persist the
  content-script host permission, the popup and options page expose an explicit
  user action to grant it again.
- No network calls, telemetry, analytics, donation links, AI integrations, or
  remote assets.
- No build step required for development; the extension is plain WebExtensions
  HTML/CSS/JavaScript.

## Project status

Early implementation. See `STATUS.md` for the current state and next steps.
The target is Firefox and Firefox for Android 144+ because Firefox 144 added
support for declaring the cascade origin of statically injected content CSS.

## Development layout

- `manifest.json` — WebExtension manifest (Manifest V3)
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
file** flow. Manifest V3 requires a persistent website-access grant before
static content scripts can run automatically. Local-file installation or a
hardened fork may complete without that grant.

If themes only appear after opening the extension or changing themes, open the
Palette Themes popup or settings page and choose **Allow website access**, then
reload already-open pages. This permission allows the existing local content
script to run on websites; it does not add networking, telemetry, or remote
communication.

## License

MIT. See `LICENSE`.
