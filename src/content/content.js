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

  let refreshSequence = 0;
  let maskIconFixEnabled = false;
  let maskScanSequence = 0;
  let maskScanTimer = 0;
  let mutationObserver = null;
  let observerStartListenerRegistered = false;
  const pendingMaskScanRoots = new Set();

  function rootElement() {
    return document.documentElement;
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

  function stopMaskIconObserver() {
    if (mutationObserver) {
      mutationObserver.disconnect();
      mutationObserver = null;
    }
  }

  function clearTheme() {
    maskIconFixEnabled = false;
    stopMaskIconObserver();
    clearMaskIconFixes();

    const root = rootElement();
    if (!root) {
      return;
    }
    root.removeAttribute(PT.ACTIVE_ATTRIBUTE);
    root.removeAttribute(PT.MEDIA_BACKDROP_ATTRIBUTE);
    for (const name of PT.VARIABLE_NAMES) {
      root.style.removeProperty(name);
    }
  }

  function applyTheme(theme, mediaBackdrop) {
    const root = rootElement();
    if (!root) {
      return;
    }
    const variables = PT.variablesForTheme(theme);
    if (!variables) {
      return;
    }
    for (const [name, value] of Object.entries(variables)) {
      root.style.setProperty(name, value);
    }
    if (mediaBackdrop) {
      root.setAttribute(PT.MEDIA_BACKDROP_ATTRIBUTE, "true");
    } else {
      root.removeAttribute(PT.MEDIA_BACKDROP_ATTRIBUTE);
    }
    root.setAttribute(PT.ACTIVE_ATTRIBUTE, "true");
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

  function ensureMaskIconObserver() {
    const root = rootElement();
    if (mutationObserver || !root) {
      return;
    }
    if (document.readyState === "loading") {
      if (!observerStartListenerRegistered) {
        observerStartListenerRegistered = true;
        document.addEventListener("DOMContentLoaded", () => {
          observerStartListenerRegistered = false;
          if (maskIconFixEnabled) {
            ensureMaskIconObserver();
          }
        }, { once: true });
      }
      return;
    }
    mutationObserver = new MutationObserver((mutations) => {
      if (!maskIconFixEnabled) {
        return;
      }
      for (const mutation of mutations) {
        if (mutation.type === "childList") {
          for (const node of mutation.addedNodes) {
            if (node.nodeType === 1 && elementMayContainScanCandidate(node)) {
              scheduleMaskIconScan(node);
            }
          }
        } else if (
          mutation.type === "attributes"
          && mutation.target
          && mutation.target.nodeType === 1
          && !classChangeOnlyMaskFixes(mutation.oldValue, mutation.target)
          && elementMayContainScanCandidate(mutation.target)
        ) {
          scheduleMaskIconScan(mutation.target);
        }
      }
    });
    mutationObserver.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class"],
      attributeOldValue: true,
    });
  }

  function scheduleLifecycleScans() {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => scheduleMaskIconScan(document), { once: true });
    } else {
      scheduleMaskIconScan(document);
    }
    window.addEventListener("load", () => scheduleMaskIconScan(document), { once: true });
  }

  async function refresh() {
    const sequence = ++refreshSequence;
    let settings;
    try {
      settings = await PT.loadSettings();
    } catch (_error) {
      clearTheme();
      return;
    }
    if (sequence !== refreshSequence) {
      return;
    }

    maskIconFixEnabled = Boolean(settings.maskIconFix);
    const excluded = PT.isHostExcluded(window.location.hostname, settings.excludedHosts);
    if (!settings.enabled || excluded) {
      clearTheme();
      return;
    }
    applyTheme(PT.resolveTheme(settings), settings.mediaBackdrop);

    if (maskIconFixEnabled) {
      ensureMaskIconObserver();
      scheduleMaskIconScan(document);
    } else {
      stopMaskIconObserver();
      clearMaskIconFixes();
    }
  }

  const extensionApi = globalThis.browser;
  if (extensionApi && extensionApi.storage && extensionApi.storage.onChanged) {
    extensionApi.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") {
        return;
      }
      const watched = ["enabled", "mediaBackdrop", "maskIconFix", "selectedThemeId", "customThemes", "excludedHosts"];
      if (watched.some((key) => Object.prototype.hasOwnProperty.call(changes, key))) {
        refresh();
      }
    });
  }

  scheduleLifecycleScans();
  refresh();
})();
