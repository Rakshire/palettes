/* Palette Themes content activation script.
 *
 * The declarative CSS is already injected by Firefox. This script reads local
 * settings, sets CSS variables, and toggles the activation attribute. It never
 * inspects element colours or rewrites images. A narrow, user-disableable
 * compatibility pass checks only likely icon elements for CSS masks because
 * mask icons use background-color as their visible ink. */
(function runPaletteThemesContentScript() {
  "use strict";

  const PT = globalThis.PaletteThemes;
  if (!PT) {
    return;
  }

  const MASK_ICON_CLASS = "palette-themes-mask-icon";
  const MASK_ICON_BEFORE_CLASS = "palette-themes-mask-icon-before";
  const MASK_ICON_AFTER_CLASS = "palette-themes-mask-icon-after";
  const MASK_ICON_CLASSES = [MASK_ICON_CLASS, MASK_ICON_BEFORE_CLASS, MASK_ICON_AFTER_CLASS];
  const MASK_ICON_CLASS_SELECTOR = MASK_ICON_CLASSES.map((name) => `.${name}`).join(",");
  const MASK_ICON_CANDIDATE_SELECTOR = [
    '[class*="icon" i]',
    '[class*="glyph" i]',
    '[class*="symbol" i]',
    '[role="img"]',
  ].join(",");
  const MASK_SCAN_SELECTOR = `${MASK_ICON_CANDIDATE_SELECTOR},${MASK_ICON_CLASS_SELECTOR}`;
  const OVERLAY_SURFACE_CLASS = "palette-themes-overlay-surface";
  const OVERLAY_MIN_COVERAGE = 0.12;
  const OVERLAY_MIN_OCCLUSION_COVERAGE = 0.02;
  const OVERLAY_MIN_FILL_RATIO = 0.05;
  const OVERLAY_MEDIA_PROTECTION_RATIO = 0.4;
  const OVERLAY_PICTURE_MATCH_RATIO = 0.85;
  const OVERLAY_MIN_TEXT_LENGTH = 2;
  const OVERLAY_MAX_STACK_PER_POINT = 24;
  const OVERLAY_MEDIA_TAGS = new Set(["VIDEO", "CANVAS", "IFRAME", "OBJECT", "EMBED"]);
  const OVERLAY_SCRIM_MIN_COVERAGE = 0.5;
  /* A coarse lattice misses entire classes of overlay geometry: bottom
   * consent banners live below the lowest row, and floating cards sit in the
   * gaps. Twenty-five points with edge coverage cost little - hit testing is
   * the browser's own fast path - and the fill/scrim/media checks constrain
   * what the wider net can catch. */
  const OVERLAY_SAMPLE_POINTS = Object.freeze(
    [0.06, 0.28, 0.5, 0.72, 0.94].flatMap((fx) => [0.06, 0.28, 0.5, 0.72, 0.94].map((fy) => [fx, fy]))
  );
  /* Hover tooltips open beside the pointer, usually between lattice points, and
   * keep a fixed pixel size: on large displays they are a tiny share of the
   * viewport. The area around the pointer is therefore sampled as well, and
   * layers found there are held to an absolute size floor, not a relative one. */
  const OVERLAY_POINTER_MIN_AREA = 6000;
  const OVERLAY_POINTER_OFFSETS = Object.freeze(
    [16, 48, 110].flatMap((radius) => (
      [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]
        .map(([dx, dy]) => [dx * radius, dy * radius])
    ))
  );
  /* Delimitation signals that survive background flattening: rounded corners,
   * shadows, and pre-existing borders mark boxes the original design visually
   * contained. Borderless flat containers are deliberately excluded - ringing
   * every layout div would be noise. */
  const BOX_BORDER_CLASS = "palette-themes-box-border";
  const BOX_BORDER_MIN_COVERAGE = 0.002;
  const BOX_BORDER_MAX_COVERAGE = 0.85;
  const BOX_BORDER_MIN_RADIUS = 2;
  const BOX_BORDER_EXCLUDED_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT", "BUTTON", "VIDEO", "CANVAS", "IFRAME", "OBJECT", "EMBED", "IMG", "SVG"]);
  /* The flatten makes every element transparent; the only non-transparent
   * backgrounds left come from the declarative surface repaint rules and the
   * scan-tagged overlay classes. Matching those rules structurally therefore
   * identifies already-backed boxes exactly - without ever reading a colour,
   * which the extension's core invariant forbids. */
  const BOX_BORDER_BACKED_SELECTOR = [
    "dialog", "form", "fieldset", "pre", "table",
    '[role="dialog"]', '[role="form"]', '[role="note"]',
    "article", "blockquote", '[role="article"]',
    "aside", "nav", '[role="navigation"]', "[data-sidebar]", '[data-slot="sidebar-inner"]',
    '[role="menu"]', '[role="listbox"]', '[role="tooltip"]', '[role="alertdialog"]', '[aria-modal="true"]', "[popover]",
    "code", "kbd", "samp", "mark",
    ".palette-themes-overlay-surface", ".palette-themes-media-overlap-surface",
  ].join(",");
  const OVERLAY_INTERACTIVE_SELECTOR = 'input,textarea,select,button,a[href],li,[role="option"],[role="menuitem"],[role="link"]';
  const OVERLAY_MEDIA_SELECTOR = "video,canvas,iframe,object,embed";
  /* Reverse hit-testing for in-flow content layered over large canvas/iframe
   * backdrops (maps are the common case). Video is deliberately excluded:
   * videos are almost always foreground players rather than backdrops, and
   * mistaking player overlap for backdrop overlap would recreate the media
   * occlusion problem this feature cannot afford. */
  const MEDIA_OVERLAP_SURFACE_CLASS = "palette-themes-media-overlap-surface";
  const MEDIA_OVERLAP_MEDIA_SELECTOR = "canvas,iframe";
  const MEDIA_OVERLAP_MIN_MEDIA_COVERAGE = 0.25;
  const MEDIA_OVERLAP_MAX_MEDIA = 8;
  const MEDIA_OVERLAP_MIN_WIDTH_RATIO = 0.35;
  const MEDIA_OVERLAP_MIN_HEIGHT_RATIO = 0.25;
  const MEDIA_OVERLAP_MAX_MEDIA_COVERAGE = 0.9;
  const MEDIA_OVERLAP_SAMPLE_OFFSETS = Object.freeze([
    [0.5, 0.5],
    [0.3, 0.4],
    [0.7, 0.6],
  ]);
  const STRIP_BG_IMAGES_ATTRIBUTE = "data-palette-themes-strip-bg-images";
  const ACTIVATION_GUARD_VARIABLES = Object.freeze(["--pt-bg", "--pt-fg", "--pt-link"]);

  let refreshSequence = 0;
  let activeSettings = null;
  let activeVariables = null;
  let expectedMediaBackdrop = false;
  let themeShouldBeActive = false;
  let activationObserver = null;
  let reapplySequence = 0;
  let reapplyTimer = 0;
  let maskIconFixEnabled = false;
  let maskScanSequence = 0;
  let maskScanTimer = 0;
  let mutationObserver = null;
  let observerStartListenerRegistered = false;
  let overlayFixEnabled = false;
  let overlayScanTimer = 0;
  let overlayPointerTimers = [];
  let lastPointer = null;
  const pendingMaskScanRoots = new Set();
  const taggedOverlayElements = new Set();
  const taggedMediaOverlapElements = new Set();
  const taggedBoxBorderElements = new Set();
  let mediaOverlapFixEnabled = false;
  let boxBordersEnabled = false;

  function rootElement() {
    return document.documentElement;
  }

  function cancelPendingReapply() {
    reapplySequence += 1;
    if (reapplyTimer) {
      clearTimeout(reapplyTimer);
      reapplyTimer = 0;
    }
  }

  function cancelPendingMaskScan() {
    maskScanSequence += 1;
    pendingMaskScanRoots.clear();
    if (maskScanTimer) {
      clearTimeout(maskScanTimer);
      maskScanTimer = 0;
    }
  }

  function clearMaskIconFixes() {
    cancelPendingMaskScan();
    if (!document.querySelectorAll) {
      return;
    }
    for (const element of document.querySelectorAll(MASK_ICON_CLASS_SELECTOR)) {
      element.classList.remove(...MASK_ICON_CLASSES);
    }
  }

  function stopPageObserver() {
    if (mutationObserver) {
      mutationObserver.disconnect();
      mutationObserver = null;
    }
  }

  function cancelPendingOverlayScan() {
    if (overlayScanTimer) {
      clearTimeout(overlayScanTimer);
      overlayScanTimer = 0;
    }
    overlayPointerTimers.forEach(clearTimeout);
    overlayPointerTimers = [];
  }

  function clearMediaOverlapFixes() {
    for (const element of taggedMediaOverlapElements) {
      element.classList.remove(MEDIA_OVERLAP_SURFACE_CLASS);
    }
    taggedMediaOverlapElements.clear();
  }

  function clearBoxBorderFixes() {
    for (const element of taggedBoxBorderElements) {
      element.classList.remove(BOX_BORDER_CLASS);
    }
    taggedBoxBorderElements.clear();
  }

  function clearOverlayFixes() {
    cancelPendingOverlayScan();
    for (const element of taggedOverlayElements) {
      element.classList.remove(OVERLAY_SURFACE_CLASS);
    }
    taggedOverlayElements.clear();
    clearMediaOverlapFixes();
    clearBoxBorderFixes();
  }

  function viewportIntersectionArea(rect, viewportWidth, viewportHeight) {
    const width = Math.max(0, Math.min(rect.right, viewportWidth) - Math.max(rect.left, 0));
    const height = Math.max(0, Math.min(rect.bottom, viewportHeight) - Math.max(rect.top, 0));
    return width * height;
  }

  function rectangleIntersectionArea(first, second) {
    const width = Math.max(0, Math.min(first.right, second.right) - Math.max(first.left, second.left));
    const height = Math.max(0, Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top));
    return width * height;
  }

  function overlayHasMeaningfulContent(element) {
    let text = "";
    try {
      text = element.textContent || "";
    } catch (_error) {
      text = "";
    }
    if (text.replace(/\s+/g, "").length >= OVERLAY_MIN_TEXT_LENGTH) {
      return true;
    }
    try {
      return Boolean(element.querySelector(OVERLAY_INTERACTIVE_SELECTOR));
    } catch (_error) {
      return false;
    }
  }

  /* Media protection is media-centric: what matters is how much of the media
   * the candidate would cover, since painting the candidate hides at most its
   * own footprint. Small floating cards over large players (stream offline
   * notices, chat widgets) cover little of the media and desperately need
   * their opaque backing; endscreens and control layers covering most of a
   * player must still never be painted. */
  function coversMedia(element, rect, entry) {
    const mediaArea = rectArea(entry.rect);
    return mediaArea > 0
      && !element.contains(entry.element)
      && rectangleIntersectionArea(rect, entry.rect) / mediaArea >= OVERLAY_MEDIA_PROTECTION_RATIO;
  }

  function isScrim(element, context) {
    if (OVERLAY_MEDIA_TAGS.has(element.tagName)) {
      return false;
    }
    let style;
    try {
      style = getComputedStyle(element);
    } catch (_error) {
      return false;
    }
    if (style.position !== "fixed" && style.position !== "absolute") {
      return false;
    }
    const coverage = viewportIntersectionArea(element.getBoundingClientRect(), context.viewportWidth, context.viewportHeight) / context.viewportArea;
    return coverage >= OVERLAY_SCRIM_MIN_COVERAGE && !overlayHasMeaningfulContent(element);
  }

  /* A large empty positioned layer beneath a candidate in the hit-test stack
   * is a modal scrim: the design already occludes everything below it, so
   * media behind the scrim needs no protection and the modal may be painted.
   * Media in front of the scrim is what the modal is showing - a video viewer
   * - and stays protected. Media may ignore hit-testing, so its containers
   * mark its place in the stack. Ancestors and descendants of the candidate
   * are not scrims - ancestors include the full-viewport layout wrappers every
   * SPA carries, and descendants are part of the candidate itself. */
  function scrimHidesMedia(element, media, stacks, context) {
    let scrimFound = false;
    for (const stack of stacks) {
      const candidateIndex = stack.indexOf(element);
      if (candidateIndex < 0) {
        continue;
      }
      for (const below of stack.slice(candidateIndex + 1)) {
        if (below.contains(element) || element.contains(below)) {
          continue;
        }
        if (below.contains(media)) {
          return false;
        }
        if (isScrim(below, context)) {
          scrimFound = true;
          break;
        }
      }
    }
    return scrimFound;
  }

  /* A layer laid over one picture with nothing readable in between is that
   * picture's own chrome: click targets, captions, tags, or player controls
   * waiting for their video. Painting it would hide the picture. Search layers
   * and modals differ by covering page text, or by being much larger than the
   * pictures beneath them. */
  function isPictureChrome(element, rect, stacks) {
    let picture = false;
    for (const stack of stacks) {
      const candidateIndex = stack.indexOf(element);
      if (candidateIndex < 0) {
        continue;
      }
      for (const below of stack.slice(candidateIndex + 1)) {
        if (below.contains(element) || element.contains(below)) {
          continue;
        }
        if (below.tagName === "IMG") {
          const pictureRect = below.getBoundingClientRect();
          const shared = rectangleIntersectionArea(rect, pictureRect);
          if (
            shared / rectArea(rect) >= OVERLAY_PICTURE_MATCH_RATIO
            && shared / rectArea(pictureRect) >= OVERLAY_MEDIA_PROTECTION_RATIO
          ) {
            picture = true;
            break;
          }
        } else if (overlayHasMeaningfulContent(below)) {
          return false;
        }
      }
    }
    return picture;
  }

  function rectArea(rect) {
    return Math.max(0, rect.width) * Math.max(0, rect.height);
  }

  /* Small floating layers need backing only when they actually occlude
   * independent content - a transparent autocomplete panel floating over
   * route results reads as overlapping garbage, while the same panel over an
   * empty region is harmless. The hit-test stack answers this directly: what
   * lies beneath the candidate at the sample point. Ancestors, descendants,
   * media, and the document shell do not count as occluded content. */
  function occludesIndependentContent(element, stack) {
    if (!stack) {
      return false;
    }
    const candidateIndex = stack.indexOf(element);
    if (candidateIndex < 0) {
      return false;
    }
    for (const below of stack.slice(candidateIndex + 1)) {
      if (!below || below.nodeType !== 1) {
        continue;
      }
      if (below.tagName === "HTML" || below.tagName === "BODY" || OVERLAY_MEDIA_TAGS.has(below.tagName)) {
        continue;
      }
      if (below.contains(element) || element.contains(below)) {
        continue;
      }
      if (overlayHasMeaningfulContent(below)) {
        return true;
      }
    }
    return false;
  }

  /* Sites hide recycled layers in several ways: display, visibility, a fade to
   * zero opacity, or parking them outside the viewport. */
  function overlayElementIsHidden(element, context) {
    let style;
    try {
      style = getComputedStyle(element);
    } catch (_error) {
      return false;
    }
    if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") {
      return true;
    }
    if (Number.parseFloat(style.opacity) < 0.05) {
      return true;
    }
    return viewportIntersectionArea(element.getBoundingClientRect(), context.viewportWidth, context.viewportHeight) <= 0;
  }

  /* A display: contents child has no box of its own; its children are laid out
   * as if they were direct children, so they are measured in its place. */
  function childFillArea(element, rect) {
    const area = rectArea(rect);
    let filled = 0;
    for (const child of element.children) {
      const childRect = child.getBoundingClientRect();
      if (rectArea(childRect) > 0) {
        filled += rectangleIntersectionArea(childRect, rect);
      } else if (getComputedStyle(child).display === "contents") {
        filled += childFillArea(child, rect);
      }
      if (filled >= area) {
        break;
      }
    }
    return filled;
  }

  /* Cheap structural qualification, evaluated for every hit-test candidate.
   * The comparatively expensive media-overlap check runs only for finalists. */
  function qualifiesCheaplyAsOverlay(element, context, minArea) {
    if (!element || element.nodeType !== 1 || !element.isConnected) {
      return false;
    }
    if (OVERLAY_MEDIA_TAGS.has(element.tagName) || element.tagName === "HTML" || element.tagName === "BODY") {
      return false;
    }
    let style;
    try {
      style = getComputedStyle(element);
    } catch (_error) {
      return false;
    }
    if (style.position !== "fixed" && style.position !== "absolute") {
      return false;
    }
    if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") {
      return false;
    }
    if (Number.parseFloat(style.opacity) < 0.05) {
      return false;
    }
    const rect = element.getBoundingClientRect();
    if (rectArea(rect) <= 0) {
      return false;
    }
    if (viewportIntersectionArea(rect, context.viewportWidth, context.viewportHeight) < minArea) {
      return false;
    }
    /* Empty positioning shells are not surfaces: consent frameworks and
     * component libraries mount full-viewport transparent wrappers whose
     * content occupies a small concentrated region (a consent card in one
     * corner), and painting the wrapper blankets the page. Real occlusion
     * panels are filled by their content. Measured from direct child rects -
     * layout siblings rarely overlap, so the area sum is a sound fill proxy. */
    if (childFillArea(element, rect) / rectArea(rect) < OVERLAY_MIN_FILL_RATIO) {
      return false;
    }
    return overlayHasMeaningfulContent(element);
  }

  /* Overlay surfaces are detected by sampling a few viewport points with the
   * browser's own hit-testing instead of walking the DOM. This finds exactly
   * the layers the user can see overlapping, in paint order, at trivial cost.
   * Structural checks only: no colours, pixels, or image contents are read. */
  function viewportPointMediaStack(x, y) {
    try {
      return document.elementsFromPoint(x, y) || [];
    } catch (_error) {
      return [];
    }
  }

  /* Detect in-flow content columns layered over large canvas/iframe backdrops
   * and give them an opaque base-colour surface. The hit-test stack at points
   * inside the media reveals exactly which content layers sit above it: any
   * meaningful content-bearing element stacked over a backdrop-sized canvas or
   * iframe only reads correctly with an opaque backing, because the site's own
   * design assumed one. Candidate selection prefers deeper (smaller) content
   * containers over page-wide wrappers so empty regions of large layout
   * containers do not hide more of the backdrop than necessary. */
  function scanMediaOverlapSurfaces(viewportWidth, viewportHeight) {
    const surviving = new Set();
    if (mediaOverlapFixEnabled) {
      const viewportArea = viewportWidth * viewportHeight;
      let mediaElements = [];
      try {
        mediaElements = Array.from(document.querySelectorAll(MEDIA_OVERLAP_MEDIA_SELECTOR));
      } catch (_error) {
        mediaElements = [];
      }
      let examined = 0;
      for (const media of mediaElements) {
        if (examined >= MEDIA_OVERLAP_MAX_MEDIA) {
          break;
        }
        const mediaRect = media.getBoundingClientRect();
        const mediaArea = rectArea(mediaRect);
        if (mediaArea <= 0) {
          continue;
        }
        const visibleArea = viewportIntersectionArea(mediaRect, viewportWidth, viewportHeight);
        if (visibleArea / viewportArea < MEDIA_OVERLAP_MIN_MEDIA_COVERAGE) {
          continue;
        }
        examined += 1;
        for (const [fractionX, fractionY] of MEDIA_OVERLAP_SAMPLE_OFFSETS) {
          const x = Math.min(viewportWidth - 1, Math.max(0, Math.round(mediaRect.left + mediaRect.width * fractionX)));
          const y = Math.min(viewportHeight - 1, Math.max(0, Math.round(mediaRect.top + mediaRect.height * fractionY)));
          const stack = viewportPointMediaStack(x, y);
          const mediaIndex = stack.indexOf(media);
          if (mediaIndex <= 0) {
            /* Media absent from its own hit-test stack means something opaque
             * already covers it there; nothing needs fixing. Index 0 means the
             * media itself is topmost. */
            continue;
          }
          for (const element of stack.slice(0, mediaIndex)) {
            if (!element || element.nodeType !== 1) {
              continue;
            }
            if (element.tagName === "HTML" || element.tagName === "BODY" || OVERLAY_MEDIA_TAGS.has(element.tagName)) {
              continue;
            }
            if (element.contains(media)) {
              continue;
            }
            const rect = element.getBoundingClientRect();
            if (rect.width < mediaRect.width * MEDIA_OVERLAP_MIN_WIDTH_RATIO) {
              continue;
            }
            if (rect.height < mediaRect.height * MEDIA_OVERLAP_MIN_HEIGHT_RATIO) {
              continue;
            }
            /* A candidate covering nearly all of the media is the media's own
             * chrome (tile panes, boundary layers) rather than independent
             * content; painting it would erase the backdrop the feature exists
             * to keep visible. Legitimate overlapping columns extend beyond
             * the media's bounds. */
            if (rectangleIntersectionArea(rect, mediaRect) / mediaArea >= MEDIA_OVERLAP_MAX_MEDIA_COVERAGE) {
              continue;
            }
            if (!overlayHasMeaningfulContent(element)) {
              continue;
            }
            surviving.add(element);
            break;
          }
        }
      }
    }
    for (const element of Array.from(taggedMediaOverlapElements)) {
      if (!surviving.has(element) || !element.isConnected) {
        taggedMediaOverlapElements.delete(element);
        element.classList.remove(MEDIA_OVERLAP_SURFACE_CLASS);
      }
    }
    for (const element of surviving) {
      if (!element.classList.contains(MEDIA_OVERLAP_SURFACE_CLASS)) {
        element.classList.add(MEDIA_OVERLAP_SURFACE_CLASS);
      }
      taggedMediaOverlapElements.add(element);
    }
  }

  /* Boxes the original design visually contained carry delimitation signals
   * that survive background flattening: rounded corners, a shadow, or a
   * pre-existing border. Already-backed boxes (semantic surfaces, tagged
   * overlays) are excluded structurally - ringing them would duplicate a
   * boundary they already have. */
  function qualifiesAsBorderedBox(element, viewportWidth, viewportHeight) {
    if (!element || element.nodeType !== 1 || !element.isConnected) {
      return false;
    }
    if (element.tagName === "HTML" || element.tagName === "BODY" || BOX_BORDER_EXCLUDED_TAGS.has(element.tagName)) {
      return false;
    }
    let style;
    try {
      style = getComputedStyle(element);
    } catch (_error) {
      return false;
    }
    if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") {
      return false;
    }
    if (Number.parseFloat(style.opacity) < 0.05) {
      return false;
    }
    let alreadyBacked = false;
    try {
      alreadyBacked = element.matches(BOX_BORDER_BACKED_SELECTOR);
    } catch (_error) {
      alreadyBacked = false;
    }
    if (alreadyBacked) {
      return false;
    }
    const rect = element.getBoundingClientRect();
    if (rectArea(rect) <= 0) {
      return false;
    }
    const coverage = viewportIntersectionArea(rect, viewportWidth, viewportHeight) / (viewportWidth * viewportHeight);
    if (coverage < BOX_BORDER_MIN_COVERAGE || coverage > BOX_BORDER_MAX_COVERAGE) {
      return false;
    }
    const hasRadius = [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomLeftRadius, style.borderBottomRightRadius]
      .some((radius) => Number.parseFloat(radius) >= BOX_BORDER_MIN_RADIUS);
    const hasShadow = style.boxShadow && style.boxShadow !== "none";
    const hasBorder = ["Top", "Right", "Bottom", "Left"].some((side) => {
      const width = Number.parseFloat(style[`border${side}Width`]);
      const borderStyle = style[`border${side}Style`];
      return width >= 1 && borderStyle !== "none" && borderStyle !== "hidden";
    });
    if (!hasRadius && !hasShadow && !hasBorder) {
      return false;
    }
    return overlayHasMeaningfulContent(element);
  }

  /* Shares the overlay scan's lattice hit-test stacks: boxes large enough to
   * need visual containment are hit constantly, and incremental cost is a
   * handful of cheap style reads per scan. Missed-in-the-gaps small boxes are
   * an accepted limitation of the bounded design. */
  function scanBoxBorderSurfaces(latticeStacks, viewportWidth, viewportHeight) {
    const surviving = new Set();
    if (boxBordersEnabled) {
      const examined = new Set();
      for (const stack of latticeStacks) {
        for (const element of stack) {
          if (!element || element.nodeType !== 1 || examined.has(element)) {
            continue;
          }
          examined.add(element);
          if (qualifiesAsBorderedBox(element, viewportWidth, viewportHeight)) {
            surviving.add(element);
          }
        }
      }
    }
    for (const element of Array.from(taggedBoxBorderElements)) {
      if (!surviving.has(element) || !element.isConnected) {
        taggedBoxBorderElements.delete(element);
        element.classList.remove(BOX_BORDER_CLASS);
      }
    }
    for (const element of surviving) {
      if (!element.classList.contains(BOX_BORDER_CLASS)) {
        element.classList.add(BOX_BORDER_CLASS);
      }
      taggedBoxBorderElements.add(element);
    }
  }

  function hitTestStack(x, y) {
    return viewportPointMediaStack(x, y).slice(0, OVERLAY_MAX_STACK_PER_POINT);
  }

  function rectContainsPoint(rect, point) {
    return point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom;
  }

  /* Hit-test stacks per candidate, plus whether it sits beside the pointer. A
   * layer under the pointer is the hovered content itself (a stretched link or
   * card overlay), so only layers next to the pointer count as tooltips. */
  function collectOverlayCandidates(latticeStacks, viewportWidth, viewportHeight) {
    const candidates = new Map();
    for (const element of taggedOverlayElements) {
      candidates.set(element, { stacks: [], besidePointer: false });
    }
    for (const stack of latticeStacks) {
      for (const element of stack) {
        if (!candidates.has(element)) {
          candidates.set(element, { stacks: [], besidePointer: false });
        }
        candidates.get(element).stacks.push(stack);
      }
    }
    if (!lastPointer) {
      return candidates;
    }
    for (const [dx, dy] of OVERLAY_POINTER_OFFSETS) {
      const x = lastPointer.x + dx;
      const y = lastPointer.y + dy;
      if (x < 0 || y < 0 || x >= viewportWidth || y >= viewportHeight) {
        continue;
      }
      const stack = hitTestStack(x, y);
      for (const element of stack) {
        let entry = candidates.get(element);
        if (!entry) {
          if (rectContainsPoint(element.getBoundingClientRect(), lastPointer)) {
            continue;
          }
          entry = { stacks: [], besidePointer: true };
          candidates.set(element, entry);
        } else if (!entry.besidePointer) {
          entry.besidePointer = !rectContainsPoint(element.getBoundingClientRect(), lastPointer);
        }
        entry.stacks.push(stack);
      }
    }
    return candidates;
  }

  function scanOverlaySurfaces() {
    const root = rootElement();
    if ((!overlayFixEnabled && !mediaOverlapFixEnabled && !boxBordersEnabled) || !root || !root.hasAttribute(PT.ACTIVE_ATTRIBUTE)) {
      return;
    }
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    if (!viewportWidth || !viewportHeight) {
      return;
    }

    /* Lattice hit-test stacks are collected once and shared by the overlay
     * scan and the box-border scan: both consume exactly the layering the
     * user can see, and the browser's hit-testing is the cheap part either
     * way. */
    const latticeStacks = [];
    if (overlayFixEnabled || boxBordersEnabled) {
      for (const [fractionX, fractionY] of OVERLAY_SAMPLE_POINTS) {
        const x = Math.min(viewportWidth - 1, Math.max(0, Math.round(viewportWidth * fractionX)));
        const y = Math.min(viewportHeight - 1, Math.max(0, Math.round(viewportHeight * fractionY)));
        latticeStacks.push(hitTestStack(x, y));
      }
    }

    if (overlayFixEnabled) {
      const candidates = collectOverlayCandidates(latticeStacks, viewportWidth, viewportHeight);

      /* Media rects are snapshotted lazily: most scans find no candidate that
       * passes the cheap structural checks, so the document-wide media query
       * would usually be wasted work. */
      const context = {
        viewportWidth,
        viewportHeight,
        viewportArea: viewportWidth * viewportHeight,
        mediaRects: null,
      };
      const finalists = [];
      const latticeMinArea = context.viewportArea * OVERLAY_MIN_OCCLUSION_COVERAGE;
      const pointerMinArea = Math.min(latticeMinArea, OVERLAY_POINTER_MIN_AREA);
      for (const [element, { stacks, besidePointer }] of candidates) {
        const tagged = taggedOverlayElements.has(element);
        if (qualifiesCheaplyAsOverlay(element, context, tagged || besidePointer ? pointerMinArea : latticeMinArea)) {
          finalists.push({ element, stacks });
        } else if (tagged && (!element.isConnected || !overlayElementIsHidden(element, context))) {
          /* Tooltips and dropdowns are often one element recycled for every
           * use. Untagging it while hidden makes its backing flicker on each
           * reopening, and paint on a hidden element shows nothing, so only
           * disconnected or visibly unqualified elements lose the tag. */
          taggedOverlayElements.delete(element);
          element.classList.remove(OVERLAY_SURFACE_CLASS);
        }
      }
      if (finalists.length > 0) {
        const mediaRects = [];
        try {
          for (const media of document.querySelectorAll(OVERLAY_MEDIA_SELECTOR)) {
            const rect = media.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) {
              continue;
            }
            /* Invisible media shows nothing, so there is nothing to protect:
             * hidden media must not block overlay surfacing. */
            let mediaStyle;
            try {
              mediaStyle = getComputedStyle(media);
            } catch (_error) {
              continue;
            }
            if (mediaStyle.visibility === "hidden" || mediaStyle.visibility === "collapse") {
              continue;
            }
            mediaRects.push({ element: media, rect });
          }
        } catch (_error) {
          mediaRects.length = 0;
        }
        context.mediaRects = mediaRects;
        for (const { element, stacks } of finalists) {
          const rect = element.getBoundingClientRect();
          /* Two qualification tiers. Large layers (over the coverage
           * threshold) are occlusion surfaces by size alone. Small floating
           * layers qualify only when the hit-test stack proves they occlude
           * independent content right now - autocomplete panels floating over
           * results, suggestion cards over listings - because backing is what
           * separates the overlapping text, and painting layers that occlude
           * nothing would be pure noise. */
          const coverage = viewportIntersectionArea(rect, viewportWidth, viewportHeight) / context.viewportArea;
          /* Media protection comes first: a tagged layer must never keep its
           * paint after moving over a player or picture. */
          const protectedByMedia = context.mediaRects.some((entry) => (
            coversMedia(element, rect, entry) && !scrimHidesMedia(element, entry.element, stacks, context)
          ));
          if (protectedByMedia || isPictureChrome(element, rect, stacks)) {
            if (taggedOverlayElements.has(element)) {
              taggedOverlayElements.delete(element);
              element.classList.remove(OVERLAY_SURFACE_CLASS);
            }
            continue;
          }
          /* Once a small layer has proven it covers content it stays tagged:
           * judging it again at every position would make the same tooltip
           * backed over text and transparent over a gap. */
          if (
            coverage < OVERLAY_MIN_COVERAGE
            && !taggedOverlayElements.has(element)
            && !stacks.some((stack) => occludesIndependentContent(element, stack))
          ) {
            continue;
          }
          if (!element.classList.contains(OVERLAY_SURFACE_CLASS)) {
            element.classList.add(OVERLAY_SURFACE_CLASS);
          }
          taggedOverlayElements.add(element);
        }
      }
    }

    scanBoxBorderSurfaces(latticeStacks, viewportWidth, viewportHeight);
    scanMediaOverlapSurfaces(viewportWidth, viewportHeight);
  }

  /* Throttled rather than debounced: pages with continuous mutations would
   * otherwise starve a debounced scan forever, leaving an open overlay
   * unpainted. Each scan is cheap by design. */
  function scheduleOverlayScan() {
    if ((!overlayFixEnabled && !mediaOverlapFixEnabled && !boxBordersEnabled) || overlayScanTimer) {
      return;
    }
    overlayScanTimer = setTimeout(() => {
      overlayScanTimer = 0;
      scanOverlaySurfaces();
    }, 100);
  }

  const OVERLAY_INTERACTION_SCAN_DELAYS = Object.freeze([120, 450, 1000]);

  /* Overlay interfaces open in response to user actions - tapping a search
   * box, focusing an input, typing - often asynchronously or with animation.
   * Interaction-triggered scan bursts replace far costlier observation of
   * every inline-style mutation on the page. */
  function scheduleOverlayInteractionScan() {
    if (!overlayFixEnabled && !mediaOverlapFixEnabled && !boxBordersEnabled) {
      return;
    }
    for (const delay of OVERLAY_INTERACTION_SCAN_DELAYS) {
      setTimeout(() => {
        if (overlayFixEnabled || mediaOverlapFixEnabled || boxBordersEnabled) {
          scanOverlaySurfaces();
        }
      }, delay);
    }
  }

  /* Hover tooltips open without clicks, focus, or typing. Each mouseover
   * restarts the burst, so scans run once the pointer settles on something and
   * sweeping across a dense page costs nothing beyond resetting timers. */
  function scheduleOverlayPointerScan() {
    overlayPointerTimers.forEach(clearTimeout);
    overlayPointerTimers = [];
    if (overlayFixEnabled) {
      overlayPointerTimers = OVERLAY_INTERACTION_SCAN_DELAYS.map((delay) => setTimeout(scanOverlaySurfaces, delay));
    }
  }

  function rememberPointer(event) {
    lastPointer = { x: event.clientX, y: event.clientY };
  }

  function listenForOverlayInteraction() {
    const options = { capture: true, passive: true };
    for (const type of ["click", "focusin", "input", "keyup"]) {
      window.addEventListener(type, scheduleOverlayInteractionScan, options);
    }
    window.addEventListener("mousemove", rememberPointer, options);
    window.addEventListener("mouseover", (event) => {
      rememberPointer(event);
      scheduleOverlayPointerScan();
    }, options);
  }

  function stopActivationObserver() {
    if (activationObserver) {
      activationObserver.disconnect();
      activationObserver = null;
    }
  }

  function clearTheme() {
    themeShouldBeActive = false;
    activeVariables = null;
    expectedMediaBackdrop = false;
    cancelPendingReapply();
    stopActivationObserver();
    maskIconFixEnabled = false;
    overlayFixEnabled = false;
    mediaOverlapFixEnabled = false;
    boxBordersEnabled = false;
    stopPageObserver();
    clearMaskIconFixes();
    clearOverlayFixes();

    const root = rootElement();
    if (!root) {
      return;
    }
    root.removeAttribute(PT.ACTIVE_ATTRIBUTE);
    root.removeAttribute(PT.MEDIA_BACKDROP_ATTRIBUTE);
    root.removeAttribute(STRIP_BG_IMAGES_ATTRIBUTE);
    for (const name of PT.VARIABLE_NAMES) {
      root.style.removeProperty(name);
    }
  }

  function activationIsIntact() {
    if (!themeShouldBeActive) {
      return true;
    }
    const root = rootElement();
    if (!root || !activeVariables || !root.hasAttribute(PT.ACTIVE_ATTRIBUTE)) {
      return false;
    }
    if (root.hasAttribute(PT.MEDIA_BACKDROP_ATTRIBUTE) !== expectedMediaBackdrop) {
      return false;
    }
    for (const name of ACTIVATION_GUARD_VARIABLES) {
      if (root.style.getPropertyValue(name) !== activeVariables[name]) {
        return false;
      }
    }
    return true;
  }

  function scheduleReapplyCurrentSettings() {
    if (!activeSettings) {
      return;
    }
    const sequence = ++reapplySequence;
    if (reapplyTimer) {
      clearTimeout(reapplyTimer);
    }
    reapplyTimer = setTimeout(() => {
      reapplyTimer = 0;
      if (sequence !== reapplySequence || !activeSettings) {
        return;
      }
      if (themeShouldBeActive && !activationIsIntact()) {
        applySettings(activeSettings);
      }
    }, 60);
  }

  function ensureActivationObserver() {
    const root = rootElement();
    if (activationObserver || !root || !themeShouldBeActive) {
      return;
    }
    activationObserver = new MutationObserver(() => {
      if (themeShouldBeActive && !activationIsIntact()) {
        scheduleReapplyCurrentSettings();
      }
    });
    activationObserver.observe(root, {
      attributes: true,
      attributeFilter: ["style", PT.ACTIVE_ATTRIBUTE, PT.MEDIA_BACKDROP_ATTRIBUTE],
    });
  }

  function applyTheme(theme, mediaBackdrop, stripBackgroundImages) {
    const root = rootElement();
    if (!root) {
      return false;
    }
    const variables = PT.variablesForTheme(theme);
    if (!variables) {
      return false;
    }
    for (const [name, value] of Object.entries(variables)) {
      root.style.setProperty(name, value);
    }
    expectedMediaBackdrop = Boolean(mediaBackdrop);
    if (expectedMediaBackdrop) {
      root.setAttribute(PT.MEDIA_BACKDROP_ATTRIBUTE, "true");
    } else {
      root.removeAttribute(PT.MEDIA_BACKDROP_ATTRIBUTE);
    }
    if (stripBackgroundImages) {
      root.setAttribute(STRIP_BG_IMAGES_ATTRIBUTE, "true");
    } else {
      root.removeAttribute(STRIP_BG_IMAGES_ATTRIBUTE);
    }
    root.setAttribute(PT.ACTIVE_ATTRIBUTE, "true");
    activeVariables = variables;
    themeShouldBeActive = true;
    ensureActivationObserver();
    return true;
  }

  function applySettings(settings) {
    const features = PT.resolveHostFeatures(window.location.hostname, settings);
    maskIconFixEnabled = Boolean(features.maskIconFix);
    overlayFixEnabled = Boolean(features.overlayFix);
    mediaOverlapFixEnabled = Boolean(features.mediaOverlapFix);
    boxBordersEnabled = Boolean(features.boxBorders);
    const excluded = PT.isHostExcluded(window.location.hostname, settings.excludedHosts);
    if (!settings.enabled || excluded) {
      clearTheme();
      return;
    }
    const applied = applyTheme(PT.resolveTheme(settings), features.mediaBackdrop, features.stripBackgroundImages);
    if (!applied) {
      return;
    }

    if (maskIconFixEnabled || overlayFixEnabled || mediaOverlapFixEnabled || boxBordersEnabled) {
      ensurePageObserver();
    } else {
      stopPageObserver();
    }
    if (maskIconFixEnabled) {
      scheduleMaskIconScan(document);
    } else {
      clearMaskIconFixes();
    }
    if (overlayFixEnabled || mediaOverlapFixEnabled || boxBordersEnabled) {
      scheduleOverlayScan();
    } else {
      clearOverlayFixes();
    }
  }

  function reapplyCurrentSettings() {
    if (activeSettings) {
      applySettings(activeSettings);
    } else {
      refresh();
    }
  }

  function hasCssMask(style) {
    return Boolean(style && (
      (style.maskImage && style.maskImage !== "none")
      || (style.webkitMaskImage && style.webkitMaskImage !== "none")
    ));
  }

  function scanCandidates(rootNode) {
    const candidates = [];
    if (!rootNode) {
      return candidates;
    }
    try {
      if (rootNode.nodeType === 1) {
        if (rootNode.matches(MASK_SCAN_SELECTOR)) {
          candidates.push(rootNode);
        }
        candidates.push(...rootNode.querySelectorAll(MASK_SCAN_SELECTOR));
      } else if (rootNode.querySelectorAll) {
        candidates.push(...rootNode.querySelectorAll(MASK_SCAN_SELECTOR));
      }
    } catch (_error) {
      return [];
    }
    return candidates;
  }

  function scanMaskIcons(rootNode = document) {
    const root = rootElement();
    if (!maskIconFixEnabled || !root || !root.hasAttribute(PT.ACTIVE_ATTRIBUTE)) {
      return;
    }

    for (const element of scanCandidates(rootNode)) {
      if (!element || element.nodeType !== 1 || !element.classList) {
        continue;
      }
      let ownMask = false;
      let beforeMask = false;
      let afterMask = false;
      try {
        ownMask = hasCssMask(getComputedStyle(element));
        beforeMask = hasCssMask(getComputedStyle(element, "::before"));
        afterMask = hasCssMask(getComputedStyle(element, "::after"));
      } catch (_error) {
        continue;
      }
      element.classList.toggle(MASK_ICON_CLASS, ownMask);
      element.classList.toggle(MASK_ICON_BEFORE_CLASS, beforeMask);
      element.classList.toggle(MASK_ICON_AFTER_CLASS, afterMask);
    }
  }

  function scanScheduledRoots() {
    const roots = [...pendingMaskScanRoots];
    pendingMaskScanRoots.clear();
    if (roots.includes(document)) {
      scanMaskIcons(document);
      return;
    }
    for (const root of roots) {
      if (root && root.isConnected) {
        scanMaskIcons(root);
      }
    }
  }

  function scheduleMaskIconScan(rootNode = document) {
    if (!maskIconFixEnabled) {
      return;
    }
    if (rootNode === document || rootNode === document.documentElement) {
      pendingMaskScanRoots.clear();
      pendingMaskScanRoots.add(document);
    } else if (rootNode && !pendingMaskScanRoots.has(document)) {
      pendingMaskScanRoots.add(rootNode);
    }

    const sequence = ++maskScanSequence;
    if (maskScanTimer) {
      clearTimeout(maskScanTimer);
    }
    maskScanTimer = setTimeout(() => {
      maskScanTimer = 0;
      if (sequence === maskScanSequence) {
        scanScheduledRoots();
      }
    }, 80);
  }

  function elementMayContainScanCandidate(element) {
    try {
      return element.matches(MASK_SCAN_SELECTOR) || Boolean(element.querySelector(MASK_SCAN_SELECTOR));
    } catch (_error) {
      return false;
    }
  }

  function nonFixClassTokens(value) {
    return new Set(
      String(value || "")
        .split(/\s+/)
        .filter((token) => token && !MASK_ICON_CLASSES.includes(token))
    );
  }

  function classChangeOnlyMaskFixes(oldValue, element) {
    const before = nonFixClassTokens(oldValue);
    const after = nonFixClassTokens(element.getAttribute("class"));
    if (before.size !== after.size) {
      return false;
    }
    for (const token of before) {
      if (!after.has(token)) {
        return false;
      }
    }
    return true;
  }

  function ensurePageObserver() {
    const root = rootElement();
    if (mutationObserver || !root || (!maskIconFixEnabled && !overlayFixEnabled && !mediaOverlapFixEnabled && !boxBordersEnabled)) {
      return;
    }
    if (document.readyState === "loading") {
      if (!observerStartListenerRegistered) {
        observerStartListenerRegistered = true;
        document.addEventListener("DOMContentLoaded", () => {
          observerStartListenerRegistered = false;
          if (maskIconFixEnabled || overlayFixEnabled || mediaOverlapFixEnabled || boxBordersEnabled) {
            ensurePageObserver();
          }
        }, { once: true });
      }
      return;
    }
    mutationObserver = new MutationObserver((mutations) => {
      let overlayScanNeeded = false;
      const classMutationTargets = new Set();
      for (const mutation of mutations) {
        if (mutation.type === "childList") {
          overlayScanNeeded = true;
          if (maskIconFixEnabled) {
            for (const node of mutation.addedNodes) {
              if (node.nodeType === 1 && elementMayContainScanCandidate(node)) {
                scheduleMaskIconScan(node);
              }
            }
          }
        } else if (mutation.type === "attributes" && mutation.target && mutation.target.nodeType === 1) {
          overlayScanNeeded = true;
          if (
            maskIconFixEnabled
            && mutation.attributeName === "class"
            && !classChangeOnlyMaskFixes(mutation.oldValue, mutation.target)
          ) {
            classMutationTargets.add(mutation.target);
          }
        }
      }
      for (const target of classMutationTargets) {
        if (elementMayContainScanCandidate(target)) {
          scheduleMaskIconScan(target);
        }
      }
      if (overlayScanNeeded) {
        scheduleOverlayScan();
      }
    });
    mutationObserver.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "hidden"],
      attributeOldValue: true,
    });
  }

  function scheduleLifecycleWork() {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => {
        reapplyCurrentSettings();
        scheduleMaskIconScan(document);
        scheduleOverlayScan();
      }, { once: true });
    } else {
      scheduleMaskIconScan(document);
      scheduleOverlayScan();
    }
    window.addEventListener("load", () => {
      reapplyCurrentSettings();
      scheduleMaskIconScan(document);
      scheduleOverlayScan();
    }, { once: true });
    window.addEventListener("resize", () => {
      scheduleOverlayScan();
    }, { passive: true });
  }

  async function refresh() {
    const sequence = ++refreshSequence;
    let settings;
    try {
      settings = await PT.loadSettings();
    } catch (_error) {
      activeSettings = null;
      clearTheme();
      return;
    }
    if (sequence !== refreshSequence) {
      return;
    }
    activeSettings = settings;
    applySettings(settings);
  }

  const extensionApi = globalThis.browser;
  if (extensionApi && extensionApi.storage && extensionApi.storage.onChanged) {
    extensionApi.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") {
        return;
      }
      const watched = ["enabled", "mediaBackdrop", "maskIconFix", "overlayFix", "stripBackgroundImages", "boxBorders", "mediaOverlapFix", "selectedThemeId", "customThemes", "excludedHosts", "siteOverrides"];
      if (watched.some((key) => Object.prototype.hasOwnProperty.call(changes, key))) {
        refresh();
      }
    });
  }

  listenForOverlayInteraction();
  scheduleLifecycleWork();
  refresh();
})();
