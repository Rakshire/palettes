# Palette Themes — findings log

Technical discoveries and validation notes. Add new entries with dates.

## 2026-12-13 — source palette extraction

The source skin exports are generated, colour-only CSS files. Their
built-in theme palettes:

- True Black: `#000000` background, `#ffffff` foreground, `#8ec3f5` links
- Light: `#fafafa` background, `#1a1a1a` foreground, `#1a5aaa` links
- Terminal Green: `#000000` background, `#33ff66` foreground, `#66ff99` links
- Midnight Blue: `#0a1020` background, `#e8eeff` foreground, `#8ab8f5` links
- Sepia Paper: `#f4ecd8` background, `#3a2e1a` foreground, `#7a5a20` links
- Gilded: `#050403` background, `#e8c558` foreground, `#f0d578` links

The full 15-field palettes were copied from the same palette definitions used
to generate those skins. The site-specific selectors are not reused because this
extension targets arbitrary websites rather than one site's DOM.

## 2026-12-13 — prior embedded-browser theming lesson

An earlier skin-generation project's forced-webpage CSS used a deliberately
brutal reset including `background-image: none !important`. That approach is not
carried over. It can erase content-bearing CSS images and is directly at odds
with the image-safety requirement for this extension.

The useful parts carried over are narrower:

- normalize and validate hex colours;
- derive text-on-accent/button colours using WCAG contrast;
- set `color-scheme` so native controls and scrollbars match the palette;
- treat forced theming as user-controlled, never invisible or automatic beyond
  the user's explicit extension settings.

## 2026-12-13 — Firefox APIs

Firefox 144 added support for specifying the cascade origin of CSS declared in
manifest content scripts. The project uses:

- `run_at: "document_start"` for early application;
- `all_frames: true` so matching iframes are themed independently;
- `css_origin: "user"` so important theme rules have stronger cascade priority
  on current Firefox;
- no background script.

Firefox is installed in the development environment (`Mozilla Firefox 160.0`).
Node.js/npm are not installed, so tests should not require Node. Python's
standard library can run static checks; Selenium is the planned optional browser
automation layer because it can install temporary Firefox extensions and inspect
real computed styles.

## 2026-12-13 — architectural constraint discovered

A declarative content CSS file cannot be dynamically removed merely because a
content script chooses not to run. Therefore the stylesheet scopes all visual
rules behind `html[data-palette-themes-active="true"]`. The content script adds
or removes that attribute based on settings. CSS custom properties may exist on
`:root` without visual effect until the activation attribute is present.

## 2026-12-13 — Firefox automation findings

Firefox 153+ blocks WebDriver navigation to `moz-extension://` pages unless
geckodriver is started with system access. The browser tests therefore start
geckodriver with `--allow-system-access`. Because extension internal UUIDs are
normally random, the test profile pins `extensions.webextensions.uuids` to a
per-test UUID and uses that UUID for deterministic extension-page URLs.

This setup was verified on Mozilla Firefox 160.0. The options page can then be
automated normally and has access to `browser.storage.local`.

## 2026-12-13 — transparent artwork problem

Simply “not touching images” is not enough for transparent dark artwork: when
a white-designed page becomes black, black transparent PNG/SVG content can
visually disappear even though its pixels are unchanged. A mid-grey backing is
the least invasive deterministic mitigation found:

- opaque images are unaffected because their pixels cover the backing;
- black artwork remains visible against grey;
- white artwork also remains visible against grey;
- no inversion/filter/opacity changes are needed.

Inline SVG icons can look more boxed-in with this backing, so the setting is
user-toggleable. It defaults on because the user explicitly prioritized image
legibility.

## 2026-12-13 — real-site smoke test and CSS mask icons

Headless Firefox smoke checks were run with the packaged extension on live
Wikipedia and MDN pages. Broad theming applied, raster article images remained
visible, and MDN rendered readably. `example.com` failed DNS resolution in the
development network during the same pass; that appeared environmental rather
than extension-related and was not treated as a compatibility result.

Wikipedia exposed an important edge case: toolbar/menu icons were invisible.
Investigation showed they were not ordinary `<img>` elements. They were `span`
elements using CSS masks, where the mask supplies the shape and the element's
`background-color` supplies the visible ink. The extension's transparent
surface reset removed that ink, effectively blanking the icons. After the
bounded mask-icon compatibility fix, 33 masked icons on the Wikipedia test
page received palette foreground ink and were visible in the rendered page.
A measurement pass found 76 icon-like candidates among 4,823 elements and an
approximately 2 ms scan cost in that headless run.

This is why the extension now has a narrowly scoped, user-disableable runtime
mask scan despite the general prohibition on DOM walking. It does not inspect
colours or image pixels; it only detects computed masks on likely icon
elements/pseudo-elements.

## 2026-12-13 — development dependency versions

Selenium 4.55.0 was initially resolved but had been published only three days
earlier. The project deliberately uses Selenium 4.54.0 instead because it had
been available long enough to receive basic ecosystem scrutiny. Pillow 13.0.0
is used only for screenshot-pixel assertions in development tests.

## 2026-12-13 — interactive-site regression report

The user reported three related behaviors on Google and
an interactive site:

- interface icons appeared inside rectangular boxes;
- picture/collage regions could acquire box-like backings;
- a theme applied after switching themes, but a reload appeared to lose it
  until another theme was selected.

Headless reproduction confirmed the first two were primarily caused by the
original opaque mid-grey backing. Inline SVG icons on both sites were already
visible through `currentColor` or hard-coded light strokes, so backing them
only created rectangular artifacts. Raster image backing also became visible
around transparent/letterboxed assets. Removing inline SVG from the backing and
making the raster backing translucent/theme-aware substantially cleaned up the
visual result. The backing is now also available as a popup toggle because the
trade-off is preference- and site-dependent.

The reload behavior is consistent with hydration/startup code rewriting root
inline styles after initial extension activation. A regression test now removes
all extension variables and activation attributes from the document root and
verifies that the extension restores them without another settings change.

The affected page repeatedly activated correctly in headless reload checks.

## 2026-12-13 — opaque media click overlays

After the raster/SVG backing fix, the user still saw a solid black rectangle
over the media pane. Public reproduction on a public media page found the
same structure: a large `<button class="absolute inset-0 z-10 cursor-default">`
situated above video elements. Before the fix its computed background was the
palette button color (`rgb(24, 19, 7)` in Gilded), confirming that the generic
button-surface rule—not the translucent media backing—was responsible.

Restricting generic button backgrounds to classless native controls made the
real site overlay compute as transparent, and the underlying video became
visible in the headless screenshot. A fixture regression test now covers this
transparent media-overlay button pattern.

## 2026-12-14 — SVG-in-`img` icon backing

On an interactive site, the remaining
grey squares were computed as `rgba(255, 255, 255, 0.3)` backing on tiny
`<img>` elements whose sources were SVG icon files. After the selector fix,
those same elements computed transparent while transparent raster artwork in
the fixture retained its backing.

The same inspection found zero active mask-icon compatibility fixes on the
page, so a separate duplicated-logo report is not explained by that scanner.


## 2026-12-14 — duplicate logo follow-up

The duplicate logo disappears when the site is excluded, so
the extension is involved even though it does not duplicate DOM nodes. The
remaining plausible mechanism is occlusion: the surface reset makes sidebar
chrome transparent, allowing another logo-bearing layer underneath to show
through. Navigation/sidebar surfaces now receive the opaque base theme
background.


## 2026-12-14 — duplicate logo fix confirmed by user

After navigation/sidebar chrome was changed to retain an opaque theme
background, the duplicated logo disappeared on the previously
affected page. This supports the occlusion-layer
diagnosis: the second graphic was an underlying layer that the page expected
opaque sidebar chrome to conceal.


## 2026-12-15 — optional CSS background stripping

Testing a small phpBB forum showed light decorative CSS background images
remaining behind white themed text. Because blanket background removal can
delete content, the extension now has an opt-in Strip CSS backgrounds mode in
the popup/options. When enabled, non-media elements have CSS background images
removed while real image elements remain untouched. The mode is off by default.

## 2026-12-16 — Android MV3 host permission loss reproduces the activation symptom

The user reported that the signed extension installed successfully from a local
file in IronFox for Android, but themes did not apply automatically to newly
opened or refreshed pages. Interacting with the extension/theme selector made
the current page appear to recover. The same behavior appeared in Android's
desktop-site mode, pointing to Android extension permission behavior rather
than the earlier desktop hydration bug.

Relevant platform facts:

- Since Firefox's MV3 host-permission changes, content scripts execute only
  when the extension has a granted host permission for the page origin.
- Static `content_scripts` match patterns count as host-permission requests,
  but those grants are optional/revocable in MV3.
- Firefox for Android has historically had MV3 cases where content scripts did
  not run until the add-on popup/menu was opened; Mozilla's Android permission
  UI and runtime permission support were only completed around Firefox 128.
- Installing a signed local `.xpi` can bypass or alter the normal install-time
  permission flow, especially in a hardened fork such as IronFox.
- `activeTab` is temporary invocation access. It can make the current tab seem
  to wake up when the popup is opened without granting persistent access for
  future pages.

A controlled desktop Firefox 161 probe reproduced the mechanism exactly:

1. The extension initially had `http://*/*` and `https://*/*` in
   `browser.permissions.getAll().origins` and activated normally.
2. Removing those two origins through `browser.permissions.remove` made a
   fresh fixture page remain completely inactive, even though the extension
   and storage were still installed.
3. Opening the popup/options then exposed the new recovery UI because
   `browser.permissions.contains` correctly reported the missing grant.

The browser-level `permissions.request` prompt cannot be meaningfully accepted
from headless Selenium, so the automated regression stops before approving the
prompt. It does verify that missing host permission produces the reported
no-activation state and that both recovery surfaces appear. Manual Android
verification was still required at that point; the 0.1.1 path was superseded
later the same day by the MV2 conversion documented below.


## 2026-12-16 — IronFox's MV3 hardening explains the failed recovery path

After the user reported that 0.1.1 behavior did not change on Android,
the locally available packages were inspected. The only signed package present
on the desktop was still the 0.1.0 XPI; the unsigned local 0.1.1 archive did
correctly contain `browser_specific_settings.gecko_android.strict_min_version`
`144.0`. Both the MV3 0.1.1 archive and the replacement MV2 archive pass
addons-linter 10.17.0 with zero errors, warnings, or notices, so the Android
compatibility problem is not caused by an invalid manifest.

Mozilla's current Android extension documentation still recommends Manifest V2
for Android-targeted extensions because Firefox for Android lacks full MV3
feature parity and has known host-permission UX gaps. Independently, IronFox's
current build configuration consumes Phoenix as an external hardening layer;
the pinned Phoenix input (`8cdbbacae65438081ae0d9677c421c819dbe91a9` at the
time of inspection) contains
`defaultPref("extensions.originControls.grantByDefault", false)`. That
preference prevents ordinary MV3 extensions from receiving their optional
host permissions automatically at install time. IronFox's own patch notes only
restore MV2-like automatic origin access for built-in extensions, not for
self-installed third-party extensions. This closely matches the observed
IronFox behavior: opening the extension can invoke temporary current-tab
access, while new/refreshed pages remain untreated.

A desktop Firefox probe of a Manifest V2 conversion verified that the critical
`css_origin: "user"` cascade behavior still works: activation was present and
an author-important white fixture surface was overridden exactly as in MV3.
Because the extension has no background worker and uses no MV3-only feature,
MV2 is the lower-risk Android compatibility path. Manual IronFox verification
of signed 0.1.2 is still pending.

AMO upload behavior appears to be a separate metadata/UI issue. Mozilla's
current developer hub has had version-upload compatibility regressions where a
new version inherits the previous version's application compatibility and the
control is only available later on the manage-version page. The correct manual
remedy is to open the version's manage page and add/confirm **Firefox for
Android** compatibility. This affects AMO metadata; local-file installation is
primarily governed by the `gecko_android` entry inside the signed manifest.


## 2026-12-16 — AMO auto-derived Android compatibility for the 0.1.2 upload

Uploading the MV2 0.1.2 package through the unlisted flow produced correct
compatibility metadata without manual intervention: the Manage Version page
lists both Firefox 144.0–* and Firefox for Android 144.0–*. The Android row is
read-only (grayed out, no removal control). This is documented Mozilla
behavior, not broken metadata: since October 2023 the AMO signing pipeline
derives Firefox for Android min/max compatibility directly from the manifest's
`browser_specific_settings.gecko_android` entry, and the Extension Workshop
version-compatibility documentation states that `browser_specific_settings`
"is also used to populate AMO's compatibility controls" and recommends using
it as the only compatibility mechanism. The desktop row remains manually
editable as a legacy per-version override. Version 0.1.0 had no
`gecko_android` key at all, which is why its compatibility rows were fully
manual/editable while 0.1.1+ rows are manifest-derived. The manual
compatibility fix contemplated in earlier notes proved unnecessary for this
upload. The freshly uploaded file initially displays as an unsigned `.zip`
with "Awaiting Review" status; the signed `.xpi` became downloadable after
automated review/signing completed (version 0.1.2 was approved the same day).


## 2026-12-16 — signed 0.1.2 works on IronFox; Google mobile overlay flaw found and fixed

The user installed the Mozilla-signed MV2 0.1.2 package on IronFox and
confirmed that themes now apply automatically on most webpages, validating the
Manifest V2 install-time access decision end to end on the target platform.

The same testing exposed a systemic overlay defect on Google's mobile search
interface: tapping the search box overlapped the suggestion layer with the
page beneath it, and search results rendered underneath the suggestions,
unreadable. The Strip CSS backgrounds toggle was irrelevant; disabling the
extension for the site removed the problem, confirming the extension as the
cause. Live headless reproduction against Google was blocked by a CAPTCHA
wall, but even the CAPTCHA page contained confirming evidence: a full-screen
fixed overlay scaffolding element (z-index 2000000000) computed `rgb(255, 255,
255)` without the extension and `rgba(0, 0, 0, 0)` with it. A synthetic
fixture reproducing the same structure (full-screen fixed overlay with an
opaque author background over underlying content) demonstrated the identical
failure and now serves as the regression test.

The 0.1.3 fix paints qualifying overlay surfaces with the opaque theme
background. Verification on the fixture: the search overlay computes
`rgb(0, 0, 0)` when open, while an empty full-screen scrim and a small popup
correctly remain transparent. The untag-on-close path, the user-facing
disable toggle, media-overlap protection, and role-based floating panels are
all covered by browser integration tests (26 passing). Real-device validation
on Google mobile search is pending the signed 0.1.3 build; the user suspects
autocomplete overlays generally, which is exactly the class this fix targets.


## 2026-12-16 — audit and performance measurements

Repository audit: the only construction residue on disk was the gitignored
`tmp-review/` screenshot directory (6.7 MB of development captures), superseded
unsigned xpi archives in `dist/` (0.1.0-0.1.2), and `tests/__pycache__/`; all
were removed. One source-level residue was found and fixed: a redundant
misindented `removeAttribute` line in `applyTheme` left over from the
strip-backgrounds feature (the adjacent if/else fully owns that attribute).
No dead code, stale exports, debugging leftovers, or TODO markers remain; the
packaged archive contents are enforced by the static packaging test.

Performance measurement method: a benchmark page interleaving DOM churn,
inline-style churn, and class churn with fast MessageChannel yields (setTimeout
yields are clamped to ~4 ms and hide observer cost). Baselines versus the
installed extension, five runs, medians. Initial finding: the 0.1.3 overlay
implementation inflated small mutation-task costs by up to 300-400% for
style/class-heavy work, dominated by observing inline `style` attribute
mutations. After switching overlay triggers to interaction events and the
bounded optimizations, the final measurements are:

- inline-style churn: 0% measurable overhead (was +300%),
- DOM churn: ~17 microseconds per heavy insertion batch,
- class churn: ~17 microseconds per batch after per-batch deduplication,
- combined workload: ~50% inflation of a micro-baseline (was ~150%), which
  amounts to about 25 microseconds worst case per heavy mutation batch and
  zero cost when pages are quiet. Page-load cost is unaffected because the
  mutation observer only starts at DOMContentLoaded.

These optimizations ship as version 0.1.4 because 0.1.3 had already been
submitted to AMO when the audit completed.

The remaining DOM/class costs are inherent to the mask-scan candidate
prefilter, which is required to catch icon insertions; they are bounded per
batch and small in absolute terms.


## 2026-12-16 — a reading site's chapter text lives in a bare blockquote

Live probe of a long-form reading work page: both summaries and
chapter text are wrapped in `<blockquote>` with no article
or role="article" semantics anywhere in the ancestor chain (the chain is
plain div structures). Any treatment of
blockquote as elevated chrome therefore recolours the entire reading surface.
This is a useful reminder that semantic HTML elements are frequently repurposed
as top-level content containers on long-form reading sites, and elevation
decisions based on element semantics alone will misjudge them.


## 2026-12-16 — chapter containers use role="article" on plain divs

A correction to the earlier finding: the first probe matched the summary's
ancestor chain. The actual chapter content sits in plain divs inside a `<div
role="article">` - no blockquote at all. Both semantic patterns therefore mark
reading surfaces there, and both needed the base-background treatment. Lesson
recorded for future probing: when a selector matches multiple regions of a
page, verify the chain for the specific region under investigation rather than
the first match.

## 2026-12-24 — hover-tooltip flapping root-caused on a live item database

User report: item hover tooltips on item-database guide pages showed backing
inconsistently - some black, some transparent with stat text bleeding over the
gear grids - and the backing appeared to change colour per hovered element.
Live probe reproduction found the mechanism in the mutation log of the
singleton tooltip element (one recycled absolutely positioned
div under body, shown/hidden by inline style only):

1. hover shows tooltip (inline style only - no observed mutation type);
   the content swap's childList mutation schedules the scan that tags it;
2. mouseout hides it; a scan running in the hidden window strips the tag
   because hidden elements fail every qualification check;
3. next hover shows it transparent again until the cycle repeats.

Whether any given hover appeared backed depended on the race, exactly
matching the report. The "changes colour" symptom had a separate
cause, recorded in the 2026-12-26 entry.

A second flap hid behind the first: tagged small layers moving with the
pointer fall off the sample lattice, and the absent hit-test stack was
treated as disproof of occlusion, stripping the tag again. Both are fixed
(hidden elements keep tags; lattice-missed tagged layers are unjudgeable,
not disqualified; media protection evaluates first since it is rect-based).
Post-fix live verification: eight sequential hovers across equipment slots
all rendered with consistent opaque backing, and the tooltip text was fully
separated from the guide content beneath. YouTube/reddit/GitHub regression
captures showed no blackouts and intact video players.

## 2026-12-26 — tooltip backing depended on window size

Re-testing the same item database at three window sizes, twelve visible
tooltips each, counting those still transparent after about one second:

| Viewport | 0.1.16 | 0.1.17 |
|---|---|---|
| 1366x682 | 1 | 0 |
| 1920x994 | 8 | 0 |
| 2560x1354 | 12 | 0 |

The changing background colour was the `tr:hover` rule. The site places its
whole page in one layout table, so the hovered row was about 27,000 pixels
tall. Tooltip opacity, blamed in the previous entry's first version, was not
the cause. Test hover behaviour at several window sizes in future.

## 2026-12-26 — signed 0.1.17 confirmed on real devices

The user confirmed two fixes with 0.1.17:

- Hover tooltips on the item database that exposed the window-size problem
  work well on their desktop display.
- Google mobile search works well in IronFox on Android. This was the
  real-device check outstanding since the 0.1.3 overlay fix.

## 2026-12-27 — transparent link preview cards in Google AI Mode

Hovering an inline link in a Google AI Mode answer opens a small fixed-position
preview card. In 0.1.17 it stayed transparent over the text beneath. The card
keeps three slots mounted and shows one with `display: contents`; the others
are `display: none`. No direct child had a box, so the empty-shell check
rejected the card. Hit-testing and occlusion checks both passed.

The content script was run on the live page before and after the fix. Before,
the card was transparent. After, three cards in a row were opaque: the first
about 0.1 seconds after opening, the later ones from the start because the
card is reused. This check ran in a Chromium-based browser because Google
blocks automated Firefox; the fixture test covers Firefox.

The user has since confirmed the fix on Google in Firefox with the signed
0.1.18 build.

## 2026-12-28 — black videos on a video feed

A tester reported on desktop that Instagram videos never appear. Signed-in
pages could not be inspected. On public pages every video was visible in
0.1.14, 0.1.15, and 0.1.17, and in 0.1.17 with each feature setting changed.

The public player has a transparent control layer over the video that contains
text, so only media protection keeps it unpainted. Adding an empty full-size
layer behind the live player, as a modal viewer does, turned the video black
in 0.1.17 while its controls stayed visible. The same page was correct with
the fix. This matches the report, but whether the signed-in pages have such a
layer is inferred, not observed.
