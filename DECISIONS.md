# Palette Themes — decision log

Update this file whenever a significant architectural, compatibility, or
project-direction decision is made. The goal is that a future session can
continue without re-deriving intent.

## 2026-12-13 — initial project direction

### Standalone project, separate repository

The extension is a new project under `palette-themes`,
not a feature of an earlier skins project. The upstream repository has unrelated
uncommitted source-skin work and must not be used as the extension runtime or
accidentally committed as part of this project.

**Consequence:** palette values are copied into the extension as standalone
source data. The the reading site CSS files are design/provenance input, not runtime inputs.

### Working name

The working title is **Palette Themes for Firefox**. This is deliberately plain
and descriptive. Final naming can be revisited before GitHub publication.

### Manifest V3, no background worker

The extension uses Manifest V3 and no background script. A static content
stylesheet is declared in the manifest; a small content script reads local
settings and sets CSS custom properties on the document root.

**Why:** this avoids an always-running background process and minimizes per-page
work. There is no need for a service worker merely to change colours.

### Declarative CSS variables instead of generated inline CSS

`src/content/content.css` contains the selectors and cascade rules once. The
content script only sets variables such as `--pt-bg` and toggles the activation
attribute `data-palette-themes-active`.

**Why:**

- the stylesheet can be injected at `document_start` by Firefox itself;
- the activation attribute allows global disable/per-host exclusion even though
  the CSS file is declarative;
- CSS is easy to audit statically;
- custom themes only change variable values, not selector logic;
- Firefox 144+ supports `css_origin` in manifest content scripts, letting the
  stylesheet participate as user-origin CSS rather than ordinary author CSS.

### No Dark Reader-style inversion or runtime colour analysis

Dark Reader's performance and media problems are explicit inputs to this
design. Palette Themes does not inspect each element's computed colours, does
not invert the page, does not apply SVG/CSS filters, and does not run mutation
or colour-analysis logic proportional to page size. A later narrow mutation
observer exception for CSS mask icons is documented below; it does not perform
colour analysis and remains user-disableable.

**Trade-off:** some sites will retain visual quirks, especially when they use
opaque background images behind text. That is accepted in v1 because deleting
or transforming images can destroy content.

### Images are preserved, not “fixed”

The content stylesheet neutralizes page-authored solid background colours but
never removes `background-image`. Media elements are excluded from the broad
surface reset. The extension does not attempt to classify whether an image is
decorative or content-bearing.

**Why:** the user's requirement is that images must not become blank or
unreadable as a consequence of the extension. Preserving them is safer than
algorithmically editing them.

### Local storage only

Settings and custom themes use `browser.storage.local`.

**Why:** `storage.sync` would introduce browser-account synchronization and an
external service dependency. The project requirement is standalone/local-only
operation.

### Per-host exclusions instead of per-site themes in v1

The first version supports a global theme plus excluded hostnames. Per-site
theme selection is a plausible later feature but is intentionally not baked
into the initial data model.

### Parent-domain exclusion semantics

If `example.com` is excluded, `www.example.com` and other subdomains are also
excluded. If `mail.example.com` is excluded, unrelated sibling subdomains are
not affected. This is predictable and matches common user expectations.

### MIT license (provisional)

The repository starts with the MIT license because the user asked for an
open-source project and no copyleft preference was given. This is easy to
change before the first public release if desired.

### Neutral backing for transparent artwork (initially enabled)

Changing a light page to a dark palette can make black transparent PNG/SVG
artwork disappear even though the artwork pixels were never modified. The
extension therefore puts a mid-grey backing behind `img`, image inputs, and
inline `svg` elements by default. Opaque images cover the backing completely;
transparent dark and light artwork both retain contrast against mid-grey. No
image pixels are recoloured, filtered, or analyzed.

This is deliberately a deterministic compromise rather than runtime image
classification. Users can disable it in Settings if they prefer cleaner page
visuals over maximum artwork visibility.

### Manual host input accepts pasted URLs

Host exclusion input is normalized through URL parsing, so pasting
`https://www.example.com:8443/path` becomes `www.example.com`. Parent-domain
matching remains deliberate and documented.

### Theme editor loads the selected source explicitly

The editor initially required pressing “Load into editor”, while update/delete
buttons keyed off the dropdown. That made it possible to overwrite a custom
theme with unrelated colours merely by changing the dropdown. The dropdown now
loads the selected source immediately, asks before discarding dirty edits, and
the editor tracks the loaded source.

## 2026-12-13 — bounded CSS mask-icon compatibility scan

A real-site smoke test on Wikipedia exposed a media-adjacent failure that pure
CSS cannot solve reliably: many sites draw icons with CSS masks. In that
pattern the mask supplies the shape and the element/pseudo-element's
`background-color` supplies the visible ink. The broad surface reset made
those backgrounds transparent, so the icons disappeared entirely. Leaving
their original black backgrounds would only change the failure to
black-on-black. There is no CSS selector for “this element has a computed mask”.

The project therefore makes a narrow, explicit exception to the otherwise
strict no-DOM-walking rule:

- only elements matching icon-like signals (`icon`/`glyph`/`symbol` in class or
  `role="img"`) are candidates;
- the scan checks `mask-image` on the element and its `::before`/`::after`
  pseudo-elements, then adds extension-scoped classes only when a real mask is
  present;
- the CSS gives those masked nodes the palette foreground colour as their ink;
- no element colours, images, pixels, canvas content, or media are analyzed or
  rewritten;
- the scan is debounced, starts its mutation observer only after initial document
  parsing, scans only newly added relevant subtrees where possible, and can be
  disabled through the `maskIconFix` setting.

A headless Firefox smoke pass on Wikipedia measured 76 candidates and 33
masked icons among 4,823 elements, with the scan itself taking about 2 ms.
This is materially different from Dark Reader-style continuous colour analysis:
it is bounded, deterministic, and exists solely to prevent masked UI icons from
being blanked by the transparent-surface reset.

## Lessons carried over from source-skin generation

- Palettes are application-neutral hex data; derived UI colours (such as text
  on buttons) should be computed with WCAG contrast checks.
- Palette identity matters: do not always fall back to pure black/white if the
  palette foreground already clears the 4.5:1 readability threshold.
- Colour-only changes are more portable and predictable than layout rewriting.
- Validation should normalize 3-digit hex to 6-digit lowercase hex.
- Invalid custom themes should not crash the content script; fall back to the
  default built-in theme.
