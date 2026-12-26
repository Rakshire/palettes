# Testing Palette Themes

## Static tests

Static tests use only Python's standard library and should run anywhere:

```sh
python3 -m unittest tests.test_static -v
```

They cover:

- manifest validity, Android compatibility metadata, and permission hygiene;
- presence of the six source palettes;
- hex-color validation expectations;
- local-only guarantees (no network APIs/endpoints in extension code);
- stylesheet image-safety invariants;
- packaging contents.

## Browser integration tests

Browser tests are the meaningful image-safety and cascade verification layer.
They require:

- Firefox;
- Python Selenium;
- a GeckoDriver executable compatible with the installed Firefox.

Selenium 4 often manages driver resolution itself, but depending on network and
platform behavior a manual `geckodriver` install may still be necessary. The
extension itself remains dependency-free; these are development-only tools.
Firefox 153+ also requires geckodriver to be started with
`--allow-system-access` before tests may navigate to `moz-extension://` pages;
the test harness does this itself.

Recommended setup:

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
```

Then run:

```sh
.venv/bin/python -m unittest tests.test_browser_integration -v
```

The browser tests serve `tests/browser-fixture/` locally over HTTP, temporarily
install the packaged extension, and assert:

- the activation stylesheet is present and active by default;
- body text/background use the default True Black palette;
- links use the palette link colour;
- an ordinary `<img>` remains `complete` with nonzero dimensions;
- media computed styles do not acquire extension-created `filter`, `invert`,
  opacity, visibility, or display changes;
- a CSS background image remains present instead of being blanked;
- screenshot pixels of a colored image match the source image rather than an
  inverted/blank rendering;
- transparent black/white raster artwork remains visible through the
  translucent backing, inline or image-loaded SVG is not boxed in by that
  backing, and the backing can be disabled;
- CSS-masked icon elements and pseudo-elements receive palette foreground ink,
  dynamically inserted masked icons are handled, and the compatibility fix can
  be disabled;
- changing settings/custom themes through extension storage updates the page
  without reload;
- simulated site hydration that removes root activation/variables is repaired
  without another settings change;
- opt-in CSS background stripping removes fixture backgrounds without touching image elements;
- classed transparent media-overlay buttons remain transparent while native
  classless buttons still receive a visible themed surface;
- the options editor can save a custom theme through the actual UI and the
  popup lists/selects it;
- the Manifest V2 static content scripts activate without depending on
  optional host grants or broad host API permissions, and no obsolete MV3
  runtime recovery UI remains;
- full-screen overlay layers with meaningful content receive the opaque theme
  background through the hit-test occlusion scan, while empty scrims and
  media-covering layers are never painted, and small layers are painted only
  when they cover independent content; menu/listbox floating
  panels receive opaque panel surfaces declaratively.

## Manual test matrix

Before public release, manually test at least:

1. A text-heavy page.
2. An image-heavy page.
3. A page with CSS background images used as content.
4. A form-heavy page.
5. A page using iframes.
6. A single-page application that changes content without reloading.
7. A site using CSS-masked interface icons (Wikipedia is a useful example).
8. A site excluded through the popup.
9. A custom light theme and a custom dark theme.
10. Firefox for Android/IronFox after installing the signed 0.1.3+ file:
    confirm the installed version, then verify that both refreshed and newly
    opened pages are themed without a separate runtime permission action.
    Specifically re-test Google mobile search: the full-screen suggestion
    layer must occlude the page beneath it, and autocomplete/overlay
    interfaces on other sites should remain readable.

Record results in `FINDINGS.md`, especially any site classes that remain
unreadable because they use opaque background images behind text.
