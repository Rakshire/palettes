# Palette Themes — decision log

Update this file whenever a significant architectural, compatibility, or
project-direction decision is made. The goal is that a future session can
continue without re-deriving intent.

## 2026-12-13 — initial project direction

### Standalone project, separate repository

The extension is a new project under `palette-themes`,
created as a standalone repository rather than a feature of any existing
project.

**Consequence:** palette values are copied into the extension as standalone
source data. The original skin CSS files are design/provenance input, not
runtime inputs.

### Working name

The working title is **Palette Themes for Firefox**. This is deliberately plain
and descriptive. Final naming can be revisited before GitHub publication.

### Initially Manifest V3, no background worker — manifest-version part superseded

The extension initially used Manifest V3 and no background script. A static
content stylesheet is declared in the manifest; a small content script reads
local settings and sets CSS custom properties on the document root.

**Why:** this avoids an always-running background process and minimizes per-page
work. There is no need for a service worker merely to change colours.

**Current status:** the no-background-worker and static-content-script parts
remain in force. The Manifest V3 choice was superseded later on 2026-12-16 by
the Android-compatible Manifest V2 permission decision documented at the end of
this file.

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

**Superseded in part:** real-site artifacts later led to raster-only,
translucent, polarity-aware backing. See “backing narrowed after real-site
artifacts” below.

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

## Lessons carried over from the original skin-generation work

- Palettes are application-neutral hex data; derived UI colours (such as text
  on buttons) should be computed with WCAG contrast checks.
- Palette identity matters: do not always fall back to pure black/white if the
  palette foreground already clears the 4.5:1 readability threshold.
- Colour-only changes are more portable and predictable than layout rewriting.
- Validation should normalize 3-digit hex to 6-digit lowercase hex.
- Invalid custom themes should not crash the content script; fall back to the
  default built-in theme.

## 2026-12-13 — hydration-interference activation guard

Manual testing on an interactive Next.js site showed a repeatable pattern:
changing the selected theme applied it, but reloading the page appeared to lose
it until another theme was selected. The most likely cause is page startup or
hydration code rewriting the root `style` attribute/attributes after the
extension first applies its variables. Selecting another theme later merely
re-ran the application logic after hydration had finished.

The content script now keeps the last sanitized settings in memory, reapplies
them at DOMContentLoaded/load, and uses a root-only mutation observer for
`style` and the extension activation attributes. If the extension's sentinel
variables or activation attributes are removed, they are restored without a
storage read or another user action. The observer does not inspect page
colours, does not walk the DOM, and only watches the root element, so the
overhead is bounded and small.

This intentionally protects only extension-owned custom properties/attributes.
It does not overwrite unrelated root inline styles belonging to the page.

## 2026-12-13 — backing narrowed after real-site artifacts

The original opaque mid-grey backing applied to every raster image and inline
SVG. Real-site testing showed that this preserved some transparent artwork but
created highly visible rectangles around ordinary interface icons and logos,
especially on Google and the interactive site. Most inline SVG interface
icons already use `currentColor` or visible hard-coded strokes/fills, so the
backing was usually unnecessary and visually harmful.

The backing is now:

- limited to raster `img` and image inputs;
- translucent rather than opaque;
- polarity-aware: light-on-dark themes receive a translucent light backing,
  while light themes receive a translucent dark backing;
- exposed directly in the toolbar popup as well as the options page.

This remains a deterministic compromise. It cannot know which pixels are
transparent without prohibited image analysis, so rectangular backing can still
be visible around transparent or letterboxed raster assets. Users who prefer
cleaner visuals can disable it; users who encounter disappearing transparent
artwork can keep it enabled.

## 2026-12-13 — classed controls keep transparent backgrounds

A remaining black rectangle over media on the interactive site was traced
to the generic control-surface rule. The site uses large classed `<button>`
elements with utility classes such as `absolute inset-0 z-10` as invisible
click-capture layers above video/image content. Painting every button with
`--pt-bg-button` made those layers opaque and hid the media beneath them.

The extension now separates control text/border theming from background
surfacing. All buttons still receive palette text and border colors, but only
classless native-style buttons receive the generic palette button background.
Classed custom controls remain transparent unless the page's preserved
background image/gradient supplies a surface. This is a heuristic, but it is
pure CSS, bounded, and avoids runtime geometry or DOM inspection. The trade-off
is that some classed buttons may look less filled-in after their author colors
are neutralized; readability is preserved through themed text, borders, focus
states, and preserved background images.

## 2026-12-14 — SVG files are excluded from image backing too

The raster-only backing still produced small grey rectangles on the interactive
site. Inspection showed the affected icons were not inline SVG; they were SVG
files loaded through ordinary `<img>` elements. These are interface icons with
the same transparency characteristics as inline SVG, so backing them has the
same rectangular-artifact problem.

The backing selector now excludes image inputs and `img` elements whose source
contains `.svg`, including query-stringed static asset URLs. This is a simple
source-extension heuristic rather than image-content analysis. Transparent
raster formats such as PNG/WebP/GIF still receive the optional backing.

A duplicated logo was also investigated. The extension does not clone or
duplicate DOM elements, and no site-specific DOM hiding rule was added.


## 2026-12-14 — navigation chrome remains an occlusion surface

The duplicated logo persisted after SVG backing was removed, and disabling
theming for the site made it disappear. The likely mechanism is transparent sidebar
chrome revealing another fixed/mobile/sidebar logo layer underneath. The
extension now gives semantic navigation/sidebar containers and common sidebar
data attributes the opaque base theme background. This preserves intentional
occlusion layering without restoring page-authored colours or adding runtime
layout analysis.


## 2026-12-15 — optional CSS background stripping

Testing a small phpBB forum showed light decorative CSS background images
remaining behind white themed text. Because blanket background removal can
delete content, the extension now has an opt-in Strip CSS backgrounds mode in
the popup/options. When enabled, non-media elements have CSS background images
removed while real image elements remain untouched. The mode is off by default.

## 2026-12-16 — user-recoverable MV3 website access for Android (superseded)

**Superseded by the Manifest V2 decision below.** This entry is retained because
it accurately records the 0.1.1 mitigation and the information available at that
point, but the recovery UI is no longer present in 0.1.2+.

Android testing in IronFox exposed a different version of the earlier
"only applies after changing themes" symptom. The cause is not the desktop
hydration guard regressing. In Manifest V3, Firefox treats content-script host
access as a revocable permission. A signed local-file installation on Android
can complete without a persistent host-access grant, especially when the
normal install prompt is bypassed or altered by a fork. Opening the extension
popup can temporarily invoke `activeTab` access for the current tab, which
makes the extension appear to wake up only after interacting with it; new
pages and refreshes still lack the persistent content-script grant.

The extension now detects whether both content-script origins (`http://*/*`
and `https://*/*`) are granted and, if not, exposes an explicit **Allow
website access** action in both the popup and options page. The action calls
`browser.permissions.request` from a real user click. Users are told to reload
already-open pages after granting access.

This approach was chosen instead of:

- switching back to Manifest V2, which would alter the extension's platform
  baseline merely to work around a permission UX problem;
- adding a background worker or programmatic reinjection, either of which
  would increase complexity and runtime cost;
- using Firefox's internal/test-oriented `granted_host_permissions` key, which
  is not appropriate for a production self-distributed extension and would
  bypass user control.

No additional host scope is being requested beyond the origins already present
in the static `content_scripts` match patterns. Firefox treats those MV3
content-script matches as optional/revocable host permissions. The same two
origins are also declared in `optional_host_permissions` so the runtime recovery
request is explicit and robust across Firefox/AMO permission handling; this is
not a broadening beyond the existing content-script scope. The manifest now
also declares an explicit `gecko_android` minimum of Firefox 144, matching the
desktop floor imposed by user-origin declarative CSS support.


## 2026-12-16 — Manifest V2 install-time content-script access for Android

The 0.1.1 recovery mitigation did not change behavior in the user's IronFox
installation, and AMO's upload flow did not offer a clear Android compatibility
control. Further investigation found two decisive platform facts:

- Mozilla's current Firefox for Android extension guidance still recommends
  Manifest V2 for Android-targeted extensions because Android lacks full MV3
  feature/permission parity.
- IronFox inherits Phoenix-style hardening that sets
  `extensions.originControls.grantByDefault` to false, deliberately preventing
  automatic grants of MV3 optional host permissions. IronFox only patches
  built-in MV3 extensions back into MV2-like origin access; ordinary
  self-installed MV3 extensions remain dependent on Android's incomplete
  runtime permission UX.

Palette Themes does not use a background worker, service worker, declarative
net request, or any feature that requires MV3. A desktop Firefox probe
confirmed that Firefox 144+ applies the declarative `css_origin: "user"`
correctly in a Manifest V2 package, so the cascade behavior that motivated the
Firefox 144 floor is preserved.

The extension therefore now uses Manifest V2, and `action` becomes
`browser_action`. In MV2, the existing static `content_scripts` matches for
`http://*/*` and `https://*/*` are fixed install-time content-script access
rather than optional/revocable origin controls. The explicit permissions list
remains only `storage` and `activeTab`; the broad HTTP/HTTPS patterns are not
repeated as host API permissions because that would add unnecessary
extension-page capabilities beyond the page access already inherent in the
content scripts. The short-lived popup/options runtime recovery UI was removed
because the core activation path no longer depends on optional runtime
permission requests.

Trade-offs accepted:

- users cannot revoke broad content-script website access while keeping the
  extension enabled, but they can disable the extension globally or exclude
  individual sites;
- Chrome/Chromium compatibility remains a non-goal;
- AMO signing still supports MV2, and the 0.1.2 archive passes the current
  addons-linter with zero errors, warnings, or notices.

Desktop behavior is intended to be unchanged apart from the manifest/permission
plumbing. Manual Android verification is still required after Mozilla signing.


## 2026-12-16 — hit-test overlay occlusion fix for search/autocomplete layers

Android confirmation of version 0.1.2 exposed a systemic rendering flaw on
Google's mobile search interface: tapping the search box opens a full-screen
suggestion layer, but with Palette Themes active the underlying page bled
through, making the overlapping text unreadable. Investigation confirmed the
mechanism on real Google markup (a full-screen fixed overlay element computing
opaque white without the extension and fully transparent with it) and a
faithful synthetic reproduction: the universal transparent-surface reset
strips the opaque backing that overlay layers rely on to hide the page
beneath. This affects any full-screen or large overlay UI - mobile search
suggestion screens, autocomplete sheets, drawers, and similar takeover
interfaces - not just Google.

The fix has two tiers:

1. Declarative: floating interface semantics (`role="menu"`, `role="listbox"`,
   `role="tooltip"`, `role="alertdialog"`, `aria-modal`, `[popover]`) receive
   the opaque panel colour. These panels are small but legibility-critical.
2. Hit-test occlusion scan: instead of walking the DOM, the content script
   samples five viewport points with `document.elementsFromPoint`, which
   returns exactly the layers the user sees, in paint order, at trivial cost.
   A candidate receives the opaque base theme background only when it is
   positioned fixed/absolute, visible, covers at least 35% of the viewport,
   and carries meaningful content (text or interactive descendants). Empty
   scrims and transparent click-catchers are therefore never painted, and
   layers overlapping external video/canvas/iframe/embed content are skipped
   so media is never occluded. The class is removed when the layer closes.

The scan is throttled (not debounced) at 100 ms so pages with continuous style
mutations cannot starve it, user-toggleable (`overlayFix`, default on) like
the mask-icon scan, and structural only: it never reads colours, pixels, or
image contents. This follows the precedent that bounded, purpose-specific
compatibility passes are acceptable where a universal declarative rule cannot
express the distinction, while a general DOM analysis pipeline remains
out of scope.


## 2026-12-16 — interaction-triggered overlay scans after performance measurement

A mutation-workload benchmark (fast message-channel yields so timer latency
does not hide observer cost) measured the overlay implementation's real
overhead: attribute mutation processing inflated small mutation tasks by up to
300-400%, dominated by observation of inline `style` attribute mutations.
Much of that cost is the browser's own mutation-record machinery and cannot be
reduced while `style` is observed.

Overlay interfaces almost always open in response to user actions - tapping a
search box, focusing an input, typing. The implementation therefore dropped
`style` from the mutation observer's attribute filter and instead listens for
`click`, `focusin`, `input`, and `keyup` in capture phase, running a small
burst of scans (120/450/1000 ms) after each interaction. The burst covers
overlays that open asynchronously or with animation after the user's action.
Programmatic inline-style-only openings with no user interaction can now be
missed until the next interaction or structural mutation; this tradeoff is
accepted because such openings are rare, consent-style popups are themselves
interaction targets, and class/childList/hidden-driven openings remain fully
covered.

Additional bounded optimizations from the same pass: media rects are
snapshotted lazily only when a scan actually produces finalists, class
mutation targets are deduplicated within each observer batch, and the overlay
scan loop evaluates each candidate once. Measured result on the benchmark:
inline-style mutation overhead eliminated entirely, combined workload overhead
reduced from ~150% to ~50% of a micro-baseline (about 25 microseconds per
heavy mutation batch worst case, zero cost when pages are quiet). The
regression suite also caught a real bug introduced during the restructure
(passing an element instead of its rect to the media-overlap area helper),
which was fixed before commit.


## 2026-12-16 — top-level quotations are reading surfaces, not elevated panels

The semantic-surface rule originally elevated all blockquotes to the palette
panel colour. Live verification on a long-form reading site showed it wraps
entire chapters - and even summaries - in a bare `<blockquote>`
with no article semantics anywhere in the ancestor chain, so the whole reading
surface rendered in the elevated panel colour. In the Gilded palette that is a
visible warm brown (#100d08) instead of the near-black base (#050403), which
the user correctly reported as wrong.

Long-form reading content IS the page, not chrome floating above it. Top-level
quotations now use the base theme background: they still occlude page-authored
background imagery behind text (the original purpose of the surface rules),
but no longer tint the reading surface. Quotations nested inside other
quotations keep the panel elevation so embedded quotes remain visually
distinct. Articles remain panel-elevated for now: on card-based feeds the
elevation is the intended card structure, and no reading-site regression has
been observed there. Verified live: chapter text there computes the base
background colour. Shipped as 0.1.5 because 0.1.4 signing may already have
been in progress.


## 2026-12-16 — articles are reading surfaces too; no nested-quote elevation

The 0.1.5 blockquote fix was incomplete: live probing of the actual chapter
content (the earlier probe had accidentally followed the summary's ancestor
chain) showed chapters render inside `<div role="article">`, a plain container
div rather than a blockquote. The deliberate decision to keep articles
panel-elevated was therefore wrong for reading sites: role="article" marks the
ENTIRE reading surface there, not a feed card. Articles and role="article" now
join quotations at the base background. The card-feed elevation this sacrifices
is cosmetic and minor compared to mistinting entire chapters, which is the
extension's core use case. The nested-quotation elevation rule was also
removed: indentation and margins already distinguish embedded quotes, and the
rule would have retinted chapters for authors who wrap entire chapters in
quotations. Embedded objects that are genuinely sub-surfaces - pre, table,
dialog, form, fieldset, notes - keep the panel colour.

Also verified during this investigation: the translucent media backing behind
transparent raster images is NOT a regression - it has existed since the
initial commit, was already narrowed once for exactly this artifact class
(SVG/icon exclusions), and is already user-toggleable in options. It protects
dark-on-transparent artwork (line art, diagrams) from disappearing on dark
backgrounds; the grey halo behind transparent-margin logos is the accepted
cost.


## 2026-12-16 — per-site feature overrides instead of smarter global heuristics

Investigating a photo-centric site surfaced a genuine
design conflict: the site uses full-viewport photographic imagery with
translucent message layers by design, while the overlay occlusion scan paints
large layers opaque for readability. The two goals are irreconcilable through
heuristics: protecting `<img>` elements in the overlay scan would break the
Google mobile fix (search pages are full of content images the overlay must
hide), and colour/alpha analysis to distinguish intentional translucency is
forbidden by the project's structural-only constraint. The user-facing answer
is control rather than cleverness: each feature toggle (media backing, CSS
background stripping, mask icons, overlay readability) can now be overridden
per host, sparse-overlaid on the global defaults, with parent-domain matching
and more-specific-wins semantics shared with exclusions. The popup exposes the
four features for the current site; the options page manages all entries with
tri-state (default/on/off) selects. Cost is a few object lookups per settings
refresh - nothing in scan or mutation hot paths - so the lightweight
constraint is unaffected. Also verified during diagnosis: the Strip CSS
backgrounds toggle only affects CSS background-images by design; photographic
content rendered through `<img>` elements is intentionally never stripped,
which is why the toggle has no visible effect on image-element-based sites.


## 2026-12-17 — opt-in media-overlap surfacing for map-backdrop layouts

Map-backed listing pages layer in-flow text columns over large map
backdrops and rely on opaque column backgrounds for readability. This is a
different gap from positioned overlays: the overlay scan only handles
fixed/absolute layers, and the column content is ordinary static flow. The
media protection question is also genuinely ambiguous here - painting content
over media is correct-by-design for map backdrops but wrong for video
players, and the two are structurally near-identical. The resolution is a new
compatibility feature, off by default so nothing can regress: reverse
hit-testing samples points inside large viewport-covering canvas/iframe
elements and reads the hit-test stack for content layers above them, tagging
the deepest content-bearing column candidate with the opaque base background.
Video elements are deliberately excluded since players are foreground
content. Per-site enablement through the existing override system is the
intended usage. Two implementation lessons recorded: storage.local.get only
returns keys present in the defaults object, so every new settings key must
be added to DEFAULT_SETTINGS (not just the sanitizer); and large multi-part
string replacements must each be verified, since two silent no-op replaces
shipped an inert scan that integration tests then caught. Live verification
against the listing site itself is blocked by PerimeterX bot-walling of
headless browsers, so coverage is fixture-based pending user confirmation.

Follow-up correction after user diagnostics on the live listing site: the scan
tagged a map-internal overlay layer (parcel/tile chrome sharing the media rect
exactly, painted above the iframe in stacking order), which erased the map
itself - the backdrop the feature exists to keep visible. Candidates whose
intersection with the media covers 90% or more of the media rect are now
excluded. Legitimate content columns extend beyond the media bounds (the
correctly tagged column overlaps only about half the map), so geometric
coverage cleanly separates independent content from media component chrome. The
browser console diagnostic snippets the user ran were what made this possible;
live structural data beats speculation when bot-walls block direct probing.

## 2026-12-21 — scrim-backed modals are exempt from media protection

A map-backed listing site's filters lightbox overlaps the map iframe by more
than half its area, so the overlay scan's media protection refused to paint it
and the panel stayed unreadably transparent. The protection exists for video
players, whose endscreens and control layers must never become opaque; but a
modal lightbox is a different design contract: its backing scrim already
occludes the entire page by design, so painting the panel cannot hide anything
the design meant to keep visible. The scan now records each hit-test
candidate's stack and exempts finalists that have a backing scrim - a
positioned, viewport-covering (>=50%), content-free element beneath the
candidate that neither contains nor is contained by it. The ancestor exclusion
is load-bearing: without it, the full-viewport layout wrappers every SPA
carries would qualify as scrims and gut the protection entirely. Two adjacent
fixes shipped with it: invisible media (visibility:hidden/collapse) no longer
counts for protection since hidden media shows nothing worth protecting, and a
tag/untag flapping bug introduced in the stack-tracking restructure -
pre-seeded tagged candidates never had their stack re-recorded, so the
exemption could not be evaluated on subsequent scans and tags stripped
depending on scan parity. Verified against the live site in map view with the
real map iframe present; regression fixtures cover scrim-backed painting,
unscrimped protection, and hidden media.

## 2026-12-21 — aria-hidden elements are never surfaces

A news site rendered as a solid black page: its navigation drawer is a web
component shell kept permanently mounted - full-viewport, fixed, z-index 1001,
carrying role="dialog" and aria-modal="true" even when closed. The closed
state is expressed through aria-hidden="true", inert contents translated
off-screen, and pointer-events:none, while the shell itself remains technically
visible-but-transparent. The floating-surface rule painted it the opaque panel
colour, producing a viewport-sized black blanket over the entire article. This
pattern is not site-specific: component frameworks (MUI, Angular CDK, web
components) routinely keep closed dialogs and drawers mounted in the DOM. The
resolution is declarative and general: elements hidden from the accessibility
tree are never surfaces, expressed as a single transparent-background override
placed after the surface rules so it wins equal-specificity cascade ties. The
behaviour is self-correcting by design - when the component actually opens,
aria-hidden flips off and the surface rules re-apply, so open drawers and
dialogs still receive their opaque backing. Verified live on the affected
article; regression coverage proves closed drawer shells stay transparent and
become surfaces when aria-hidden is removed.

## 2026-12-21 — systemic sweep fixes: shells, media-centric protection, lattice

A twenty-site sweep (reference, news, video, social, ecommerce, search, apps)
with paired extension/no-extension screenshots and structural probes surfaced
three overlay-scan defects, each verified against live sites:

1. Empty positioning shells were paintable. Consent frameworks (Ketch on
   AccuWeather) mount full-viewport fixed wrappers whose content occupies one
   small concentrated card; the wrapper qualified as an overlay and painting
   it blanketed the page black. Candidates whose direct-child fill ratio is
   under 5% are now excluded. The threshold sits far below sparse-but-legit
   overlays (search overlays fill 16%+ through full-width inputs and lists)
   because shell frameworks structurally rely on zero-size positioning
   children - the ketch wrapper's only direct child is literally zero-height.

2. Media protection was inverted. It measured how much of the candidate
   overlapped media, so small floating cards over large players (stream
   offline notices) were blocked even though painting them hides almost none
   of the media. Protection is now media-centric: painting is blocked only
   when the candidate covers 40% or more of the media element, which is the
   harm actually being prevented. Endscreens covering players remain
   protected; small corner cards are painted.

3. The five-point quincunx lattice missed entire geometries - bottom consent
   banners live below the lowest row, medium cards in the gaps. The scan now
   samples a 16-point lattice with edge coverage; hit-testing is cheap and
   the fill/scrim/media checks constrain what the wider net can catch. The
   coverage threshold dropped from 35% to 12% for the same reason (CNN's
   OneTrust banner is ~17% of viewport).

Known limitation recorded from the sweep: text layers nested inside video
player containers (twitch offline notices overlapping display text, CNN DRM
card text) overlap within the player rather than as discrete positioned
surfaces. Painting container backgrounds cannot fix intra-container layer
ordering, and painting inside players is exactly what media protection
exists to prevent. This class is out of scope by design.

## 2026-12-23 - occlusion tier for small floating layers; box-border rings

Coverage of the viewport is the wrong gate for small floating layers. Google
Maps direction autocomplete (and every small suggestion panel like it) floats
at 7-9% of viewport, below any safe coverage threshold, yet reads as
overlapping garbage without backing because it hides route results beneath.
What actually matters is not how big the layer is but whether it occludes
independent content - and the hit-test stack already answers that. The scan
now has two qualification tiers: layers over 12% of viewport qualify by size
as before, while layers down to 2% qualify only when the recorded hit-test
stack proves meaningful independent content beneath them (ancestors,
descendants, media, and the document shell do not count). Layers over empty
space stay transparent because painting them would be noise; video control
chrome stays unpainted because media is not occluded content. The lattice
grew to 25 edge-covering points so small layers are hit-tested at all.

Box-border rings are an opt-in compatibility feature for the opposite
problem: boxes the original design contained with a background colour (chat
bubbles over artwork being the motivating case) lose that backing to the
universal flatten, and the user WANTED the imagery visible through the box -
just with a boundary restored. Detection uses delimitation signals that
survive flattening: rounded corners, shadows, or pre-existing borders, plus a
transparent computed background (already-backed semantic surfaces and tagged
overlays exclude themselves). The ring is drawn with box-shadow rather than
border-width so layout never shifts, in the accent colour because the base
border colour is deliberately too subtle to delimit anything. Discovery
shares the overlay scan's lattice hit-tests, so only boxes in sampled regions
are found; small boxes in lattice gaps are an accepted limitation of the
bounded design. Default off; enable per site.

## 2026-12-24 — recycled singleton surfaces keep their tags while hidden

Hover tooltips on item-database sites flapped
between backed and transparent seemingly at random: some hovers showed a solid
black backing, others bled the page through the stat text. Live probing showed
the mechanism. These tooltips are singleton elements recycled across every
hover - one absolutely positioned div under body, shown and hidden purely by
inline style. The overlay scan stripped its tag whenever a scan happened to
run while hidden (a hidden element fails every qualification check), so each
hover became a race between the content-swap mutation scan and the user's
eyeballs. Two cooperating defects:

1. Strip-on-hide. Hidden-but-connected elements now keep their tags.
   Invisible paint costs nothing - the element renders nothing either way -
   and the tag is rejudged whenever the element is visible at scan time.
   Stripping still happens for disconnected elements (memory hygiene) and for
   visible elements that genuinely fail qualification.
2. Strip-on-no-evidence. Small occlusion-tier layers that move with the
   pointer fall off the lattice between scans; treating the absent hit-test
   stack as disproof stripped the tag again. A tagged small layer the lattice
   missed is now unjudgeable rather than disqualified; only positive evidence
   strips (a real lattice stack proving nothing independent beneath). Media
   protection was reordered to evaluate before the tier logic because it is
   rect-based evidence independent of lattice luck - unjudgeable layers must
   never keep paint over a player.

Hover was also invisible to the interaction scan, whose triggers were clicks,
focus, and keystrokes - none of which tooltip browsing produces. mouseover
now triggers the scan burst, throttled to one burst per second because dense
pages fire it constantly; the burst's internal delays already cover the range
of hover-intent timing sites use.

The untag-on-close integration test was replaced: the close path no longer
untags, and that is the deliberate contract. Regression fixtures cover
mouseover-only painting (static content, so no mutation scan can interfere)
and backing survival across hide/show cycles.

## 2026-12-26 — tooltips are found beside the pointer; row hover is for data tables

0.1.16 kept a tooltip's backing once it had been painted, but often never
painted it in the first place. Two limits scaled with the viewport while
tooltips do not: the 2% size floor, and the spacing of the sample lattice. A
300x98 tooltip is 3.2% of a 1366x682 viewport but 0.9% of a 2560x1354 one. The
original verification used only the smallest size and missed this.

- The scan also samples three rings around the pointer. Layers found there use
  an absolute floor (6000 square pixels). A layer that contains the pointer is
  the hovered content itself, such as a stretched link, and is not a tooltip.
- A small layer that has qualified once stays tagged while it remains a valid
  surface. This replaces the earlier rule of untagging it when a scan found
  nothing beneath it, which made one tooltip backed in some places and
  transparent in others. Media protection still runs first and can untag it.
- "Hidden" now includes zero opacity and positions outside the viewport.
- Each mouseover restarts the scan burst, replacing the one-per-second
  throttle, so scans run when the pointer settles.

The row-hover colour now applies only to tables with a header section. Sites
that lay out pages with tables have rows the size of the whole page, so the
old rule recoloured the page background under the pointer. The cost is that
data tables without a `thead` no longer highlight the hovered row.

## 2026-12-27 — display: contents children count towards an overlay's fill

The empty-shell check adds up the boxes of a layer's direct children. A child
with `display: contents` has no box, so a fully filled card could measure as
empty and stay transparent. The check now measures the children of such an
element in its place, at any depth. Children with `display: none` still count
as nothing, so genuinely empty shells are still skipped.

## 2026-12-28 — a scrim only lifts protection for media behind it

Media protection stops the overlay scan painting layers that cover a video.
Since 0.1.10 it was lifted whenever an empty full-size layer (a scrim) lay
anywhere beneath the candidate, on the assumption that the scrim hid the media.
In a modal viewer the video is in front of the scrim, so its transparent
control layer was painted and the video went black. The exemption is now
decided per media element: it applies only when the scrim lies between the
candidate and that media. Media that ignores hit-testing is located through
its containers.

Pictures get a narrower protection. A layer that covers one `<img>` almost
exactly, with nothing readable in between, is treated as that picture's chrome
and is not painted. This covers click layers over photos and players still
showing a poster image. Full-screen search layers are unaffected: they cover
page text or are much larger than the pictures beneath them. Posters drawn as
CSS backgrounds are not detected.
