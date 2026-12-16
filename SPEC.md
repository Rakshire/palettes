# Palette Themes — specification

Date: 2026-12-16

## Purpose

Palette Themes is a standalone Firefox WebExtension for applying user-selected
colour palettes across ordinary web pages. It is designed for readability,
predictability, low overhead, and local control.

The initial palettes come from the source-skin work in an earlier skins project, using the exported files in the source skin files as
the user-facing reference. The extension must not depend on an earlier skins project at runtime or build time.

## Requirements

### Functional

1. Apply a selected theme globally to HTTP/HTTPS pages.
2. Provide the six source palettes as built-ins:
   - True Black
   - Light
   - Terminal Green
   - Midnight Blue
   - Sepia Paper
   - Gilded (black & gold)
3. Allow the user to enable/disable theming globally.
4. Allow the user to exclude/include individual hostnames. A parent hostname in
   the exclusion list also covers its subdomains.
5. Provide a toolbar popup for common actions.
6. Provide an options page with a theme editor.
7. The editor must provide both a native colour picker and direct hex input
   (`#rgb` and `#rrggbb` accepted, normalized to lowercase `#rrggbb`).
8. Users must be able to save, update, delete, and select custom themes.
9. Custom themes and settings must be stored locally in extension storage.
10. Theme changes should apply without requiring a page reload where possible.
11. Transparent raster images must receive a theme-aware translucent backing
    by default so dark artwork does not disappear on darkened pages. This
    backing must be user-toggleable and must not recolour the artwork. SVG is
    not backed by default, whether inline or loaded through `<img>`, because
    most interface SVG already has visible hard-coded or `currentColor`
    artwork and backing produced rectangular artifacts on real sites.
12. CSS mask icons should remain visible where practical. Because masks use
    `background-color` as their visible ink, a narrow bounded compatibility
    scan may detect actual masks on likely icon elements. This scan must be
    user-toggleable, must not inspect colours or image pixels, and must not
    become a general DOM restyling pipeline.
13. HTTP/HTTPS content-script access must be fixed at install time under the
    manifest version in use. The extension must not depend on Firefox for
    Android's incomplete Manifest V3 runtime host-permission flow for its core
    activation path, and it must not add broad host API permissions beyond the
    access already inherent in the static content-script declaration.
14. Large overlay interfaces (full-screen search/suggestion layers, autocomplete
    sheets, modal surfaces) rely on opaque backgrounds to occlude the page
    beneath them. Because the universal transparent-surface reset removes that
    occlusion, a bounded hit-test-based compatibility scan may tag large
    positioned content-bearing overlay layers so they receive the opaque theme
    background. This scan must be user-toggleable, must use structural checks
    only (position, size, visibility, text presence), must never inspect
    colours or image pixels, must skip layers overlapping external media, and
    must not become a general DOM restyling pipeline. Smaller floating panels
    with menu/listbox/tooltip/popover semantics receive opaque panel surfaces
    declaratively.

### Image and media safety

1. Never invert images or pages.
2. Never use CSS filters or blend-mode rewrites to recolor media.
3. Never hide, dim, or blanket-remove `img`, `picture`, `video`, `canvas`,
   `svg`, `iframe`, `object`, or `embed` content.
4. Do not use the old brute-force `background-image: none` strategy by
   default: CSS background images may be content. An explicit user-controlled
   compatibility mode may strip them for older decorative themes.
5. Automated tests must check the stylesheet source, live computed styles,
   and rendered screenshot pixels for ordinary opaque images, CSS background
   images, transparent raster images, inline SVG backing behavior, and CSS
   mask-icon compatibility.
6. Do not turn transparent click-capture controls into opaque overlays. Because
   application frameworks often use classed empty buttons as invisible media
   overlays, generic button background coloring is limited to classless native
   controls; classed controls still receive themed text and border colors.

### Performance and architecture

1. No Dark Reader-style runtime colour analysis or transformation pipeline.
2. No persistent background worker. Use declarative content CSS plus a small
   event-driven content script.
3. Prefer user-origin CSS when Firefox supports it so theme rules win over
   page-authored rules predictably.
4. Keep runtime work bounded and small. Do not walk the DOM to restyle nodes
   or inspect colours. The permitted exceptions are the debounced masked-icon
   compatibility scan described above, the throttled hit-test overlay
   occlusion scan described above (it samples a few viewport points through
   the browser's own hit-testing instead of walking the DOM), and a root-only
   mutation guard that reapplies extension variables when page hydration
   removes them. None of them inspects element colours.
5. No build step should be required to run the extension.

### Standalone / privacy

1. No network requests from extension code.
2. No telemetry, analytics, crash reporting, AI calls, donation links, remote
   assets, remote fonts, or update callbacks to a project service.
3. `browser.storage.local`, not `storage.sync`, is the persistence layer so the
   extension does not depend on browser-account synchronization.
4. The repository must be suitable for open-source publication.

### Compatibility and known limits

1. Firefox Desktop and Firefox-compatible Android browsers are targets.
   Firefox 144+ is required because it supports `css_origin` in manifest
   content scripts; the manifest declares this floor for both `gecko` and
   `gecko_android`. Manifest V2 is deliberate: Mozilla currently recommends it
   for Android-targeted extensions, and the extension does not need any
   MV3-only background/service-worker capability.
2. HTTP/HTTPS pages are in scope. Browser-internal pages and restricted pages
   cannot be themed by WebExtensions.
3. Closed shadow DOM cannot be styled by a normal content script. Open shadow
   roots are not specially handled in v1 because doing so would require DOM
   walking beyond the bounded compatibility passes and violate the performance
   goals.
4. Pages that use opaque light background images behind text may still be hard
   to read. The extension preserves those images by default rather than
   deleting content; the user-controlled Strip CSS backgrounds compatibility
   mode is the deliberate escape hatch.

## Non-goals for v1

- Import/export of theme files.
- Automatic per-site theme selection.
- Runtime image-content analysis. The translucent raster backing is a
  deterministic compromise, not an attempt to classify or edit image pixels.
- Forcing themes into closed shadow DOM.
- Chrome/Chromium support. The API is mostly WebExtensions-compatible, but the
  project is designed and verified for Firefox first.
- Native OS application integration.
- Any kind of account, sync service, donation page, or cloud backend.

## Open-source release preparation

Before publication:

1. Choose final project name and extension ID ownership.
2. Confirm license choice with the owner.
3. Run the full static and browser test suites.
4. Perform a manual pass on representative sites, including image-heavy pages,
   form-heavy pages, and pages with CSS background images.
5. Create the GitHub repository only after the user asks to do so.
