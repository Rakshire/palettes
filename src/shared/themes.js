/* Palette Themes shared palette, validation, contrast, and storage helpers.
 * Plain browser-global JavaScript: no modules or build step, so the same file
 * can be loaded by the content script, popup, and options page. */
(function attachPaletteThemes(root) {
  "use strict";

  const ACTIVE_ATTRIBUTE = "data-palette-themes-active";
  const MEDIA_BACKDROP_ATTRIBUTE = "data-palette-themes-media-backdrop";
  const STORAGE_VERSION = 1;

  /* Feature booleans that can be overridden per host. Site overrides are
   * sparse: a key absent from a host entry inherits the global setting. */
  const FEATURE_OVERRIDE_KEYS = Object.freeze([
    "mediaBackdrop",
    "maskIconFix",
    "overlayFix",
    "stripBackgroundImages",
    "mediaOverlapFix",
    "boxBorders",
  ]);

  const PALETTE_KEYS = Object.freeze([
    "bg",
    "bg_alt",
    "bg_panel",
    "bg_button",
    "bg_button_hover",
    "bg_selected",
    "fg",
    "fg_dim",
    "fg_disabled",
    "border",
    "border_focus",
    "scrollbar",
    "scrollbar_hover",
    "progress",
    "link",
  ]);

  const PALETTE_LABELS = Object.freeze({
    bg: "Page background",
    bg_alt: "Alternate row background",
    bg_panel: "Panels, inputs, and code",
    bg_button: "Button background",
    bg_button_hover: "Button hover background",
    bg_selected: "Selection/highlight background",
    fg: "Primary text",
    fg_dim: "Secondary text",
    fg_disabled: "Disabled text",
    border: "Borders",
    border_focus: "Focus/accent",
    scrollbar: "Scrollbar",
    scrollbar_hover: "Scrollbar hover",
    progress: "Progress indicators",
    link: "Links",
  });

  function frozenTheme(key, name, colors) {
    return Object.freeze({
      key,
      id: `builtin:${key}`,
      name,
      builtin: true,
      colors: Object.freeze({ ...colors }),
    });
  }

  const BUILTIN_THEME_ORDER = Object.freeze([
    "true-black",
    "light",
    "terminal",
    "midnight",
    "sepia",
    "gilded",
  ]);

  const BUILTIN_THEMES = Object.freeze({
    "true-black": frozenTheme("true-black", "True Black", {
      bg: "#000000",
      bg_alt: "#0a0a0a",
      bg_panel: "#0d0d0d",
      bg_button: "#141414",
      bg_button_hover: "#1e1e1e",
      bg_selected: "#1a4a8a",
      fg: "#ffffff",
      fg_dim: "#c8c8c8",
      fg_disabled: "#8a8a8a",
      border: "#2e2e2e",
      border_focus: "#5a90d0",
      scrollbar: "#2e2e2e",
      scrollbar_hover: "#3a3a3a",
      progress: "#2a6aba",
      link: "#8ec3f5",
    }),
    light: frozenTheme("light", "Light", {
      bg: "#fafafa",
      bg_alt: "#f0f0f0",
      bg_panel: "#ffffff",
      bg_button: "#f0f0f0",
      bg_button_hover: "#e0e8f0",
      bg_selected: "#2a6aba",
      fg: "#1a1a1a",
      fg_dim: "#4a4a4a",
      fg_disabled: "#9a9a9a",
      border: "#c0c0c0",
      border_focus: "#2a6aba",
      scrollbar: "#c8c8c8",
      scrollbar_hover: "#a8a8a8",
      progress: "#2a6aba",
      link: "#1a5aaa",
    }),
    terminal: frozenTheme("terminal", "Terminal Green", {
      bg: "#000000",
      bg_alt: "#020a02",
      bg_panel: "#030d03",
      bg_button: "#051505",
      bg_button_hover: "#0a250a",
      bg_selected: "#0a3a0a",
      fg: "#33ff66",
      fg_dim: "#22aa44",
      fg_disabled: "#1a5c2a",
      border: "#1a4a1a",
      border_focus: "#33ff66",
      scrollbar: "#1a4a1a",
      scrollbar_hover: "#2a6a2a",
      progress: "#33ff66",
      link: "#66ff99",
    }),
    midnight: frozenTheme("midnight", "Midnight Blue", {
      bg: "#0a1020",
      bg_alt: "#0e1628",
      bg_panel: "#101a30",
      bg_button: "#16223c",
      bg_button_hover: "#1e2e50",
      bg_selected: "#2a4a7a",
      fg: "#e8eeff",
      fg_dim: "#a8b4cc",
      fg_disabled: "#5a6680",
      border: "#2a3a55",
      border_focus: "#5a8ad0",
      scrollbar: "#2a3a55",
      scrollbar_hover: "#3a4e70",
      progress: "#3a7aca",
      link: "#8ab8f5",
    }),
    sepia: frozenTheme("sepia", "Sepia Paper", {
      bg: "#f4ecd8",
      bg_alt: "#ece2c8",
      bg_panel: "#faf4e4",
      bg_button: "#e8dcc0",
      bg_button_hover: "#dccfa8",
      bg_selected: "#b8935a",
      fg: "#3a2e1a",
      fg_dim: "#6a5a40",
      fg_disabled: "#a89a80",
      border: "#c8b890",
      border_focus: "#9a7a4a",
      scrollbar: "#c8b890",
      scrollbar_hover: "#b09868",
      progress: "#b8935a",
      link: "#7a5a20",
    }),
    gilded: frozenTheme("gilded", "Gilded (black & gold)", {
      bg: "#050403",
      bg_alt: "#0b0906",
      bg_panel: "#100d08",
      bg_button: "#181307",
      bg_button_hover: "#2a2110",
      bg_selected: "#4a3812",
      fg: "#e8c558",
      fg_dim: "#b89444",
      fg_disabled: "#6a5830",
      border: "#38300f",
      border_focus: "#d4af37",
      scrollbar: "#38300f",
      scrollbar_hover: "#554520",
      progress: "#d4af37",
      link: "#f0d578",
    }),
  });

  const DEFAULT_SETTINGS = Object.freeze({
    settingsVersion: STORAGE_VERSION,
    enabled: true,
    mediaBackdrop: true,
    maskIconFix: true,
    overlayFix: true,
    stripBackgroundImages: false,
    mediaOverlapFix: false,
    boxBorders: false,
    selectedThemeId: "builtin:true-black",
    customThemes: Object.freeze({}),
    excludedHosts: Object.freeze([]),
    siteOverrides: Object.freeze({}),
  });

  const HEX_COLOR_RE = /^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?$/;

  function normalizeHex(value) {
    if (typeof value !== "string") {
      throw new TypeError("hex colour must be a string");
    }
    let text = value.trim();
    if (!HEX_COLOR_RE.test(text)) {
      throw new Error(`not a 3- or 6-digit hex colour: ${value}`);
    }
    if (text.length === 4) {
      text = `#${text.slice(1).split("").map((ch) => ch + ch).join("")}`;
    }
    return text.toLowerCase();
  }

  function normalizePalette(input) {
    const source = input && typeof input === "object" ? input : {};
    const palette = {};
    const errors = [];
    for (const key of PALETTE_KEYS) {
      try {
        palette[key] = normalizeHex(source[key]);
      } catch (_error) {
        errors.push(key);
      }
    }
    return {
      ok: errors.length === 0,
      errors,
      palette: errors.length === 0 ? palette : null,
    };
  }

  function rgb(hexColor) {
    const value = normalizeHex(hexColor);
    return [1, 3, 5].map((index) => parseInt(value.slice(index, index + 2), 16));
  }

  function hexFromRgb(channels) {
    return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
  }

  function mixHex(first, second, firstWeight = 0.5) {
    const a = rgb(first);
    const b = rgb(second);
    const weight = Math.min(1, Math.max(0, firstWeight));
    return hexFromRgb(a.map((channel, index) => Math.round(channel * weight + b[index] * (1 - weight))));
  }

  function linearChannel(channel) {
    const value = channel / 255;
    if (value <= 0.04045) {
      return value / 12.92;
    }
    return ((value + 0.055) / 1.055) ** 2.4;
  }

  function relativeLuminance(hexColor) {
    const [r, g, b] = rgb(hexColor);
    return 0.2126 * linearChannel(r) + 0.7152 * linearChannel(g) + 0.0722 * linearChannel(b);
  }

  function contrastRatio(first, second) {
    const firstLum = relativeLuminance(first);
    const secondLum = relativeLuminance(second);
    const light = Math.max(firstLum, secondLum);
    const dark = Math.min(firstLum, secondLum);
    return (light + 0.05) / (dark + 0.05);
  }

  function bestTextColor(background, candidates) {
    const unique = [];
    for (const candidate of candidates) {
      try {
        const normalized = normalizeHex(candidate);
        if (!unique.includes(normalized)) {
          unique.push(normalized);
        }
      } catch (_error) {
        // Invalid fallback candidates are ignored; palette validation catches user input.
      }
    }
    if (unique.length === 0) {
      return "#ffffff";
    }
    if (contrastRatio(unique[0], background) >= 4.5) {
      return unique[0];
    }
    return unique.reduce((best, candidate) => (
      contrastRatio(candidate, background) > contrastRatio(best, background) ? candidate : best
    ));
  }

  function deriveColors(palette) {
    const dark = relativeLuminance(palette.bg) < 0.35;
    return {
      colorScheme: dark ? "dark" : "light",
      visitedLink: palette.fg_dim,
      textOnButton: bestTextColor(palette.bg_button, [palette.fg, palette.bg, "#000000", "#ffffff"]),
      textOnHover: bestTextColor(palette.bg_button_hover, [palette.fg, palette.bg, "#000000", "#ffffff"]),
      textOnAccent: bestTextColor(palette.border_focus, [palette.bg, palette.fg, "#000000", "#ffffff"]),
      textOnSelected: bestTextColor(palette.bg_selected, [palette.fg, palette.bg, "#000000", "#ffffff"]),
      shadow: dark ? "#000000" : mixHex(palette.fg, palette.bg, 0.28),
      rowHover: palette.bg_button_hover,
      inputFocusBg: palette.bg_alt,
      error: dark ? "#ff7575" : "#a32121",
      errorText: dark ? "#ffada8" : "#7d1616",
      warning: dark ? "#ffd875" : "#8a6500",
      warningText: dark ? "#ffe6a8" : "#5f4900",
      success: dark ? "#a8ffad" : "#24703a",
      notice: palette.border_focus,
      mediaBackdrop: dark ? "rgba(255, 255, 255, 0.3)" : "rgba(0, 0, 0, 0.3)",
    };
  }

  const VARIABLE_NAMES = Object.freeze([
    "--pt-color-scheme",
    "--pt-bg",
    "--pt-bg-alt",
    "--pt-bg-panel",
    "--pt-bg-button",
    "--pt-bg-button-hover",
    "--pt-bg-selected",
    "--pt-fg",
    "--pt-fg-dim",
    "--pt-fg-disabled",
    "--pt-border",
    "--pt-border-focus",
    "--pt-scrollbar",
    "--pt-scrollbar-hover",
    "--pt-progress",
    "--pt-link",
    "--pt-visited-link",
    "--pt-text-on-button",
    "--pt-text-on-hover",
    "--pt-text-on-accent",
    "--pt-text-on-selected",
    "--pt-shadow",
    "--pt-row-hover",
    "--pt-input-focus-bg",
    "--pt-error",
    "--pt-error-text",
    "--pt-warning",
    "--pt-warning-text",
    "--pt-success",
    "--pt-notice",
    "--pt-media-backdrop",
  ]);

  function variablesForTheme(theme) {
    const result = normalizePalette(theme && theme.colors);
    if (!result.ok) {
      return null;
    }
    const palette = result.palette;
    const derived = deriveColors(palette);
    return {
      "--pt-color-scheme": derived.colorScheme,
      "--pt-bg": palette.bg,
      "--pt-bg-alt": palette.bg_alt,
      "--pt-bg-panel": palette.bg_panel,
      "--pt-bg-button": palette.bg_button,
      "--pt-bg-button-hover": palette.bg_button_hover,
      "--pt-bg-selected": palette.bg_selected,
      "--pt-fg": palette.fg,
      "--pt-fg-dim": palette.fg_dim,
      "--pt-fg-disabled": palette.fg_disabled,
      "--pt-border": palette.border,
      "--pt-border-focus": palette.border_focus,
      "--pt-scrollbar": palette.scrollbar,
      "--pt-scrollbar-hover": palette.scrollbar_hover,
      "--pt-progress": palette.progress,
      "--pt-link": palette.link,
      "--pt-visited-link": derived.visitedLink,
      "--pt-text-on-button": derived.textOnButton,
      "--pt-text-on-hover": derived.textOnHover,
      "--pt-text-on-accent": derived.textOnAccent,
      "--pt-text-on-selected": derived.textOnSelected,
      "--pt-shadow": derived.shadow,
      "--pt-row-hover": derived.rowHover,
      "--pt-input-focus-bg": derived.inputFocusBg,
      "--pt-error": derived.error,
      "--pt-error-text": derived.errorText,
      "--pt-warning": derived.warning,
      "--pt-warning-text": derived.warningText,
      "--pt-success": derived.success,
      "--pt-notice": derived.notice,
      "--pt-media-backdrop": derived.mediaBackdrop,
    };
  }

  function normalizeHost(value) {
    if (typeof value !== "string") {
      return null;
    }
    let host = value.trim().toLowerCase();
    if (!host || /\s/.test(host)) {
      return null;
    }

    try {
      const url = new URL(host.includes("://") ? host : `https://${host}`);
      host = url.hostname || host;
    } catch (_error) {
      return null;
    }

    while (host.endsWith(".")) {
      host = host.slice(0, -1);
    }
    if (host.startsWith(".")) {
      host = host.replace(/^\.+/, "");
    }
    if (!host || host.length > 253 || /\s/.test(host)) {
      return null;
    }
    return host;
  }

  function hostMatches(host, excludedHost) {
    const normalizedHost = normalizeHost(host);
    const normalizedExclusion = normalizeHost(excludedHost);
    if (!normalizedHost || !normalizedExclusion) {
      return false;
    }
    return normalizedHost === normalizedExclusion || normalizedHost.endsWith(`.${normalizedExclusion}`);
  }

  function isHostExcluded(host, excludedHosts) {
    return (Array.isArray(excludedHosts) ? excludedHosts : []).some((entry) => hostMatches(host, entry));
  }

  function cleanThemeName(value, fallback = "Custom theme") {
    if (typeof value !== "string") {
      return fallback;
    }
    const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, "").trim();
    return cleaned || fallback;
  }

  function sanitizeCustomTheme(id, value) {
    if (typeof id !== "string" || !id.startsWith("custom:")) {
      return null;
    }
    if (!value || typeof value !== "object") {
      return null;
    }
    const result = normalizePalette(value.colors);
    if (!result.ok) {
      return null;
    }
    return {
      id,
      key: id,
      name: cleanThemeName(value.name),
      builtin: false,
      colors: result.palette,
    };
  }

  function sanitizeSettings(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const settings = {
      settingsVersion: STORAGE_VERSION,
      enabled: typeof source.enabled === "boolean" ? source.enabled : true,
      mediaBackdrop: typeof source.mediaBackdrop === "boolean" ? source.mediaBackdrop : true,
      maskIconFix: typeof source.maskIconFix === "boolean" ? source.maskIconFix : true,
      overlayFix: typeof source.overlayFix === "boolean" ? source.overlayFix : true,
      stripBackgroundImages: typeof source.stripBackgroundImages === "boolean" ? source.stripBackgroundImages : false,
    mediaOverlapFix: typeof source.mediaOverlapFix === "boolean" ? source.mediaOverlapFix : false,
    boxBorders: typeof source.boxBorders === "boolean" ? source.boxBorders : false,
      selectedThemeId: typeof source.selectedThemeId === "string"
        ? source.selectedThemeId
        : DEFAULT_SETTINGS.selectedThemeId,
      customThemes: {},
      excludedHosts: [],
      siteOverrides: {},
    };

    if (source.customThemes && typeof source.customThemes === "object" && !Array.isArray(source.customThemes)) {
      for (const [id, value] of Object.entries(source.customThemes)) {
        const theme = sanitizeCustomTheme(id, value);
        if (theme) {
          settings.customThemes[id] = theme;
        }
      }
    }

    if (Array.isArray(source.excludedHosts)) {
      const seen = new Set();
      for (const entry of source.excludedHosts) {
        const host = normalizeHost(entry);
        if (host && !seen.has(host)) {
          seen.add(host);
          settings.excludedHosts.push(host);
        }
      }
    }

    if (source.siteOverrides && typeof source.siteOverrides === "object" && !Array.isArray(source.siteOverrides)) {
      for (const [rawHost, rawEntry] of Object.entries(source.siteOverrides)) {
        const host = normalizeHost(rawHost);
        if (!host || !rawEntry || typeof rawEntry !== "object" || Array.isArray(rawEntry)) {
          continue;
        }
        const clean = {};
        for (const key of FEATURE_OVERRIDE_KEYS) {
          if (typeof rawEntry[key] === "boolean") {
            clean[key] = rawEntry[key];
          }
        }
        settings.siteOverrides[host] = clean;
      }
    }

    return settings;
  }

  /* Effective feature values for a host: global settings overlaid with any
   * matching per-host overrides. Matching follows the same parent-domain
   * semantics as exclusions; when several entries match, more specific hosts
   * win over parent domains. Runs once per settings refresh, never in scan or
   * mutation hot paths, so its cost is negligible. */
  function resolveHostFeatures(host, settings) {
    const clean = sanitizeSettings(settings);
    const effective = {
      mediaBackdrop: clean.mediaBackdrop,
      maskIconFix: clean.maskIconFix,
      overlayFix: clean.overlayFix,
      stripBackgroundImages: clean.stripBackgroundImages,
      mediaOverlapFix: clean.mediaOverlapFix,
      boxBorders: clean.boxBorders,
    };
    const matches = Object.keys(clean.siteOverrides)
      .filter((entry) => hostMatches(host, entry))
      .sort((a, b) => a.length - b.length);
    for (const entry of matches) {
      Object.assign(effective, clean.siteOverrides[entry]);
    }
    return effective;
  }

  function resolveTheme(settings) {
    const clean = sanitizeSettings(settings);
    if (clean.selectedThemeId.startsWith("custom:")) {
      const custom = clean.customThemes[clean.selectedThemeId];
      if (custom) {
        return custom;
      }
    }
    if (clean.selectedThemeId.startsWith("builtin:")) {
      const key = clean.selectedThemeId.slice("builtin:".length);
      if (BUILTIN_THEMES[key]) {
        return BUILTIN_THEMES[key];
      }
    }
    return BUILTIN_THEMES["true-black"];
  }

  function listThemes(settings) {
    const clean = sanitizeSettings(settings);
    const builtins = BUILTIN_THEME_ORDER.map((key) => BUILTIN_THEMES[key]);
    const customs = Object.values(clean.customThemes).sort((a, b) => (
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id.localeCompare(b.id)
    ));
    return [...builtins, ...customs];
  }

  function createCustomThemeId() {
    if (root.crypto && typeof root.crypto.randomUUID === "function") {
      return `custom:${root.crypto.randomUUID()}`;
    }
    const random = Math.random().toString(36).slice(2, 10);
    return `custom:${Date.now().toString(36)}-${random}`;
  }

  async function loadSettings() {
    if (!root.browser || !root.browser.storage || !root.browser.storage.local) {
      throw new Error("browser.storage.local is unavailable");
    }
    const raw = await root.browser.storage.local.get(DEFAULT_SETTINGS);
    return sanitizeSettings(raw);
  }

  function paletteCompletenessReport(theme) {
    const result = normalizePalette(theme && theme.colors);
    if (!result.ok) {
      return { ok: false, errors: result.errors, ratios: {} };
    }
    const palette = result.palette;
    const derived = deriveColors(palette);
    return {
      ok: true,
      errors: [],
      ratios: {
        primaryText: contrastRatio(palette.fg, palette.bg),
        secondaryText: contrastRatio(palette.fg_dim, palette.bg_panel),
        linkText: contrastRatio(palette.link, palette.bg),
        buttonText: contrastRatio(derived.textOnButton, palette.bg_button),
        selectedText: contrastRatio(derived.textOnSelected, palette.bg_selected),
        accentText: contrastRatio(derived.textOnAccent, palette.border_focus),
      },
    };
  }

  root.PaletteThemes = Object.freeze({
    ACTIVE_ATTRIBUTE,
    MEDIA_BACKDROP_ATTRIBUTE,
    STORAGE_VERSION,
    PALETTE_KEYS,
    PALETTE_LABELS,
    BUILTIN_THEME_ORDER,
    BUILTIN_THEMES,
    DEFAULT_SETTINGS,
    VARIABLE_NAMES,
    normalizeHex,
    normalizePalette,
    mixHex,
    relativeLuminance,
    contrastRatio,
    bestTextColor,
    deriveColors,
    variablesForTheme,
    normalizeHost,
    hostMatches,
    isHostExcluded,
    resolveHostFeatures,
    FEATURE_OVERRIDE_KEYS,
    cleanThemeName,
    sanitizeCustomTheme,
    sanitizeSettings,
    resolveTheme,
    listThemes,
    createCustomThemeId,
    loadSettings,
    paletteCompletenessReport,
  });
})(globalThis);
