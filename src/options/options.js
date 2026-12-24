(function runPaletteThemesOptions() {
  "use strict";

  const PT = globalThis.PaletteThemes;

  const elements = {
    enabled: document.getElementById("enabledToggle"),
    mediaBackdrop: document.getElementById("mediaBackdropToggle"),
    maskIconFix: document.getElementById("maskIconFixToggle"),
    overlayFix: document.getElementById("overlayFixToggle"),
    mediaOverlapFix: document.getElementById("mediaOverlapFixToggle"),
    boxBorders: document.getElementById("boxBordersToggle"),
    stripBackgroundImages: document.getElementById("stripBackgroundImagesToggle"),
    activeTheme: document.getElementById("activeThemeSelect"),
    addExclusionForm: document.getElementById("addExclusionForm"),
    exclusionInput: document.getElementById("exclusionInput"),
    exclusionList: document.getElementById("exclusionList"),
    addOverrideForm: document.getElementById("addOverrideForm"),
    overrideInput: document.getElementById("overrideInput"),
    overrideList: document.getElementById("overrideList"),
    noOverrides: document.getElementById("noOverrides"),
    noExclusions: document.getElementById("noExclusions"),
    editorSource: document.getElementById("editorSourceSelect"),
    loadSource: document.getElementById("loadSource"),
    themeName: document.getElementById("themeName"),
    paletteEditor: document.getElementById("paletteEditor"),
    contrastReport: document.getElementById("contrastReport"),
    saveAsNew: document.getElementById("saveAsNew"),
    saveExisting: document.getElementById("saveExisting"),
    deleteTheme: document.getElementById("deleteTheme"),
    editorStatus: document.getElementById("editorStatus"),
  };

  /* Clicks on the hover-help indicators must not toggle the surrounding
   * label's checkbox; they exist only to show the tooltip. */
  document.addEventListener("click", (event) => {
    if (event.target && event.target.closest && event.target.closest(".info-tip")) {
      event.preventDefault();
    }
  });

  const colorInputs = new Map();
  let settings = null;
  let editorDirty = false;
  let loadedSourceId = "";

  function setEditorStatus(message, isError = false) {
    elements.editorStatus.textContent = message || "";
    elements.editorStatus.classList.toggle("error", Boolean(message && isError));
  }

  function formatRatio(value) {
    return `${value.toFixed(2)}:1`;
  }

  function fillThemeSelect(select, themes, selectedId) {
    select.replaceChildren();
    for (const theme of themes) {
      const option = document.createElement("option");
      option.value = theme.id;
      option.textContent = theme.builtin ? `${theme.name} (built in)` : `${theme.name} (custom)`;
      select.append(option);
    }
    if (themes.some((theme) => theme.id === selectedId)) {
      select.value = selectedId;
    }
  }

  function renderThemeSelects(currentSettings, preferredEditorSource) {
    const themes = PT.listThemes(currentSettings);
    const resolved = PT.resolveTheme(currentSettings);
    fillThemeSelect(elements.activeTheme, themes, resolved.id);

    const sourceChoice = preferredEditorSource
      || elements.editorSource.value
      || resolved.id
      || PT.DEFAULT_SETTINGS.selectedThemeId;
    fillThemeSelect(elements.editorSource, themes, sourceChoice);
    if (!elements.editorSource.value && themes.length > 0) {
      elements.editorSource.value = themes[0].id;
    }
  }

  function renderGeneral(currentSettings) {
    elements.enabled.checked = currentSettings.enabled;
    elements.mediaBackdrop.checked = currentSettings.mediaBackdrop;
    elements.maskIconFix.checked = currentSettings.maskIconFix;
    elements.overlayFix.checked = currentSettings.overlayFix;
    elements.mediaOverlapFix.checked = currentSettings.mediaOverlapFix;
    elements.boxBorders.checked = currentSettings.boxBorders;
    elements.stripBackgroundImages.checked = currentSettings.stripBackgroundImages;
  }

  function renderExclusions(currentSettings) {
    elements.exclusionList.replaceChildren();
    elements.noExclusions.hidden = currentSettings.excludedHosts.length > 0;

    for (const host of currentSettings.excludedHosts) {
      const item = document.createElement("li");
      const label = document.createElement("code");
      label.textContent = host;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "secondary";
      remove.dataset.host = host;
      remove.textContent = "Remove";
      item.append(label, remove);
      elements.exclusionList.append(item);
    }
  }

  const OVERRIDE_FEATURE_LABELS = Object.freeze({
    mediaBackdrop: "Image backing",
    stripBackgroundImages: "Strip CSS backgrounds",
    maskIconFix: "Mask icons",
    overlayFix: "Overlays readable",
    mediaOverlapFix: "Over-map content",
    boxBorders: "Box rings",
  });

  function renderOverrides(currentSettings) {
    elements.overrideList.replaceChildren();
    const hosts = Object.keys(currentSettings.siteOverrides).sort();
    elements.noOverrides.hidden = hosts.length > 0;

    for (const host of hosts) {
      const entry = currentSettings.siteOverrides[host];
      const item = document.createElement("li");
      item.className = "override-row";

      const label = document.createElement("code");
      label.className = "override-host";
      label.textContent = host;
      item.append(label);

      for (const key of PT.FEATURE_OVERRIDE_KEYS) {
        const field = document.createElement("label");
        field.className = "override-field";
        const caption = document.createElement("span");
        caption.textContent = OVERRIDE_FEATURE_LABELS[key] || key;
        const select = document.createElement("select");
        select.dataset.host = host;
        select.dataset.feature = key;
        for (const [value, text] of [["default", "Default"], ["on", "On"], ["off", "Off"]]) {
          const option = document.createElement("option");
          option.value = value;
          option.textContent = text;
          select.append(option);
        }
        select.value = typeof entry[key] === "boolean" ? (entry[key] ? "on" : "off") : "default";
        field.append(caption, select);
        item.append(field);
      }

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "secondary";
      remove.dataset.removeHost = host;
      remove.textContent = "Remove";
      item.append(remove);
      elements.overrideList.append(item);
    }
  }

  function buildPaletteEditor() {
    elements.paletteEditor.replaceChildren();
    colorInputs.clear();

    for (const key of PT.PALETTE_KEYS) {
      const labelText = PT.PALETTE_LABELS[key] || key;
      const row = document.createElement("div");
      row.className = "color-row";

      const label = document.createElement("label");
      label.htmlFor = `hex-${key}`;
      label.textContent = labelText;

      const picker = document.createElement("input");
      picker.type = "color";
      picker.id = `color-${key}`;
      picker.setAttribute("aria-label", `${labelText} colour picker`);

      const hex = document.createElement("input");
      hex.type = "text";
      hex.id = `hex-${key}`;
      hex.maxLength = 7;
      hex.autocomplete = "off";
      hex.spellcheck = false;
      hex.placeholder = "#000000";
      hex.setAttribute("aria-label", `${labelText} hex value`);

      picker.addEventListener("input", () => {
        hex.value = picker.value;
        hex.classList.remove("invalid");
        editorDirty = true;
        updateContrastReport();
      });

      hex.addEventListener("input", () => {
        try {
          picker.value = PT.normalizeHex(hex.value);
          hex.classList.remove("invalid");
        } catch (_error) {
          hex.classList.add("invalid");
        }
        editorDirty = true;
        updateContrastReport();
      });

      hex.addEventListener("change", () => {
        try {
          hex.value = PT.normalizeHex(hex.value);
          picker.value = hex.value;
          hex.classList.remove("invalid");
        } catch (_error) {
          hex.classList.add("invalid");
        }
        updateContrastReport();
      });

      row.append(label, picker, hex);
      elements.paletteEditor.append(row);
      colorInputs.set(key, { picker, hex });
    }
  }

  function collectEditorColors() {
    const colors = {};
    for (const key of PT.PALETTE_KEYS) {
      colors[key] = colorInputs.get(key).hex.value;
    }
    return colors;
  }

  function markInvalidFields(errors) {
    const invalid = new Set(errors);
    for (const key of PT.PALETTE_KEYS) {
      colorInputs.get(key).hex.classList.toggle("invalid", invalid.has(key));
    }
  }

  function updateContrastReport() {
    const result = PT.paletteCompletenessReport({ colors: collectEditorColors() });
    elements.contrastReport.replaceChildren();

    if (!result.ok) {
      const message = document.createElement("p");
      message.className = "warn";
      message.textContent = `Invalid hex value for: ${result.errors.join(", ")}`;
      elements.contrastReport.append(message);
      markInvalidFields(result.errors);
      return;
    }

    markInvalidFields([]);
    const labels = {
      primaryText: "Primary text on background",
      secondaryText: "Secondary text on panels",
      linkText: "Links on background",
      buttonText: "Button text",
      selectedText: "Selected text",
      accentText: "Text on accent",
    };
    const list = document.createElement("ul");
    for (const [key, label] of Object.entries(labels)) {
      const ratio = result.ratios[key];
      const item = document.createElement("li");
      const value = document.createElement("strong");
      value.className = ratio >= 4.5 ? "good" : "warn";
      value.textContent = formatRatio(ratio);
      item.append(`${label}: `, value, ratio >= 4.5 ? " (AA)" : " (below AA)");
      list.append(item);
    }
    elements.contrastReport.append(list);
  }

  function setEditorTheme(theme) {
    const normalized = PT.normalizePalette(theme.colors);
    if (!normalized.ok) {
      setEditorStatus(`The selected theme has invalid colours: ${normalized.errors.join(", ")}`, true);
      return;
    }
    elements.themeName.value = theme.builtin ? `${theme.name} copy` : theme.name;
    for (const key of PT.PALETTE_KEYS) {
      const inputs = colorInputs.get(key);
      inputs.picker.value = normalized.palette[key];
      inputs.hex.value = normalized.palette[key];
      inputs.hex.classList.remove("invalid");
    }
    editorDirty = false;
    updateContrastReport();
  }

  function selectedSourceTheme() {
    const themes = PT.listThemes(settings);
    return themes.find((theme) => theme.id === elements.editorSource.value) || themes[0];
  }

  function loadEditorSource(silent = false) {
    const theme = selectedSourceTheme();
    if (!theme) {
      return;
    }
    setEditorTheme(theme);
    loadedSourceId = theme.id;
    if (!silent) {
      setEditorStatus(`Loaded “${theme.name}” into the editor.`);
    }
    updateEditorButtons();
  }

  function updateEditorButtons() {
    const isCustom = elements.editorSource.value.startsWith("custom:");
    elements.saveExisting.disabled = !isCustom;
    elements.deleteTheme.disabled = !isCustom;
  }

  function uniqueCustomName(baseName, customThemes, excludeId = "") {
    const used = new Set(
      Object.entries(customThemes)
        .filter(([id]) => id !== excludeId)
        .map(([, theme]) => theme.name.toLowerCase())
    );
    if (!used.has(baseName.toLowerCase())) {
      return baseName;
    }
    for (let index = 2; index < 1000; index += 1) {
      const candidate = `${baseName} ${index}`;
      if (!used.has(candidate.toLowerCase())) {
        return candidate;
      }
    }
    return `${baseName} ${Date.now()}`;
  }

  function validatedEditorPalette() {
    const normalized = PT.normalizePalette(collectEditorColors());
    markInvalidFields(normalized.errors);
    if (!normalized.ok) {
      setEditorStatus(`Fix invalid hex values first: ${normalized.errors.join(", ")}`, true);
      const first = colorInputs.get(normalized.errors[0]);
      if (first) {
        first.hex.focus();
      }
      return null;
    }
    return normalized.palette;
  }

  async function refresh(options = {}) {
    const { reloadEditor = false, preferredEditorSource = "" } = options;
    settings = await PT.loadSettings();
    renderGeneral(settings);
    renderThemeSelects(settings, preferredEditorSource);
    renderExclusions(settings);
    renderOverrides(settings);
    updateEditorButtons();
    if (reloadEditor || !editorDirty) {
      loadEditorSource(true);
    }
  }

  async function savePatch(patch) {
    await browser.storage.local.set(patch);
    settings = await PT.loadSettings();
  }

  elements.enabled.addEventListener("change", async () => {
    await browser.storage.local.set({ enabled: elements.enabled.checked });
  });

  elements.mediaBackdrop.addEventListener("change", async () => {
    await browser.storage.local.set({ mediaBackdrop: elements.mediaBackdrop.checked });
  });

  elements.maskIconFix.addEventListener("change", async () => {
    await browser.storage.local.set({ maskIconFix: elements.maskIconFix.checked });
  });

  elements.overlayFix.addEventListener("change", async () => {
    await browser.storage.local.set({ overlayFix: elements.overlayFix.checked });
  });

  elements.mediaOverlapFix.addEventListener("change", async () => {
    await browser.storage.local.set({ mediaOverlapFix: elements.mediaOverlapFix.checked });
  });

  elements.boxBorders.addEventListener("change", async () => {
    await browser.storage.local.set({ boxBorders: elements.boxBorders.checked });
  });

  elements.stripBackgroundImages.addEventListener("change", async () => {
    await browser.storage.local.set({ stripBackgroundImages: elements.stripBackgroundImages.checked });
  });

  elements.activeTheme.addEventListener("change", async () => {
    await browser.storage.local.set({ selectedThemeId: elements.activeTheme.value });
  });

  elements.addExclusionForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const host = PT.normalizeHost(elements.exclusionInput.value);
    if (!host) {
      elements.exclusionInput.setCustomValidity("Enter a hostname such as example.com");
      elements.exclusionInput.reportValidity();
      return;
    }
    elements.exclusionInput.setCustomValidity("");
    const current = await PT.loadSettings();
    if (!current.excludedHosts.includes(host)) {
      await browser.storage.local.set({ excludedHosts: [...current.excludedHosts, host] });
    }
    elements.exclusionInput.value = "";
  });

  elements.exclusionList.addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-host]");
    if (!button) {
      return;
    }
    const current = await PT.loadSettings();
    await browser.storage.local.set({
      excludedHosts: current.excludedHosts.filter((host) => host !== button.dataset.host),
    });
  });

  elements.addOverrideForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const host = PT.normalizeHost(elements.overrideInput.value);
    if (!host) {
      elements.overrideInput.setCustomValidity("Enter a hostname such as example.com");
      elements.overrideInput.reportValidity();
      return;
    }
    elements.overrideInput.setCustomValidity("");
    const current = await PT.loadSettings();
    if (!Object.prototype.hasOwnProperty.call(current.siteOverrides, host)) {
      await browser.storage.local.set({ siteOverrides: { ...current.siteOverrides, [host]: {} } });
    }
    elements.overrideInput.value = "";
  });

  elements.overrideList.addEventListener("change", async (event) => {
    const select = event.target.closest("select[data-host][data-feature]");
    if (!select) {
      return;
    }
    const current = await PT.loadSettings();
    const siteOverrides = { ...current.siteOverrides };
    const entry = { ...(siteOverrides[select.dataset.host] || {}) };
    if (select.value === "default") {
      delete entry[select.dataset.feature];
    } else {
      entry[select.dataset.feature] = select.value === "on";
    }
    siteOverrides[select.dataset.host] = entry;
    await browser.storage.local.set({ siteOverrides });
  });

  elements.overrideList.addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-remove-host]");
    if (!button) {
      return;
    }
    const current = await PT.loadSettings();
    const siteOverrides = { ...current.siteOverrides };
    delete siteOverrides[button.dataset.removeHost];
    await browser.storage.local.set({ siteOverrides });
  });

  elements.loadSource.addEventListener("click", () => {
    loadEditorSource();
  });

  elements.editorSource.addEventListener("change", () => {
    if (elements.editorSource.value === loadedSourceId) {
      updateEditorButtons();
      return;
    }
    if (editorDirty && !window.confirm("Discard unsaved editor changes and load the selected theme?")) {
      elements.editorSource.value = loadedSourceId;
      updateEditorButtons();
      return;
    }
    editorDirty = false;
    loadEditorSource();
  });

  elements.themeName.addEventListener("input", () => {
    editorDirty = true;
  });

  elements.saveAsNew.addEventListener("click", async () => {
    const palette = validatedEditorPalette();
    if (!palette) {
      return;
    }
    const current = await PT.loadSettings();
    const baseName = PT.cleanThemeName(elements.themeName.value, "Custom theme");
    const name = uniqueCustomName(baseName, current.customThemes);
    const id = PT.createCustomThemeId();
    const customThemes = {
      ...current.customThemes,
      [id]: {
        id,
        name,
        builtin: false,
        colors: palette,
      },
    };
    await browser.storage.local.set({ customThemes, selectedThemeId: id });
    editorDirty = false;
    await refresh({ preferredEditorSource: id });
    elements.editorSource.value = id;
    updateEditorButtons();
    setEditorStatus(`Saved “${name}” and made it the active theme.`);
  });

  elements.saveExisting.addEventListener("click", async () => {
    const id = elements.editorSource.value;
    if (!id.startsWith("custom:")) {
      setEditorStatus("Built-in themes cannot be overwritten. Save a copy instead.", true);
      return;
    }
    const palette = validatedEditorPalette();
    if (!palette) {
      return;
    }
    const current = await PT.loadSettings();
    const existing = current.customThemes[id];
    if (!existing) {
      setEditorStatus("That custom theme no longer exists. Save as a new theme instead.", true);
      return;
    }
    const baseName = PT.cleanThemeName(elements.themeName.value, existing.name);
    const name = uniqueCustomName(baseName, current.customThemes, id);
    const customThemes = {
      ...current.customThemes,
      [id]: {
        ...existing,
        name,
        colors: palette,
      },
    };
    await browser.storage.local.set({ customThemes });
    editorDirty = false;
    await refresh({ preferredEditorSource: id });
    elements.editorSource.value = id;
    updateEditorButtons();
    setEditorStatus(`Updated “${name}”.`);
  });

  elements.deleteTheme.addEventListener("click", async () => {
    const id = elements.editorSource.value;
    if (!id.startsWith("custom:")) {
      setEditorStatus("Built-in themes cannot be deleted.", true);
      return;
    }
    const current = await PT.loadSettings();
    const existing = current.customThemes[id];
    if (!existing) {
      setEditorStatus("That custom theme no longer exists.", true);
      return;
    }
    if (!window.confirm(`Delete custom theme “${existing.name}”? This cannot be undone.`)) {
      return;
    }
    const customThemes = { ...current.customThemes };
    delete customThemes[id];
    const patch = { customThemes };
    if (current.selectedThemeId === id) {
      patch.selectedThemeId = PT.DEFAULT_SETTINGS.selectedThemeId;
    }
    await browser.storage.local.set(patch);
    editorDirty = false;
    await refresh({ reloadEditor: true, preferredEditorSource: PT.DEFAULT_SETTINGS.selectedThemeId });
    setEditorStatus(`Deleted “${existing.name}”.`);
  });

  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") {
      return;
    }
    const watched = ["enabled", "mediaBackdrop", "maskIconFix", "overlayFix", "stripBackgroundImages", "mediaOverlapFix", "boxBorders", "selectedThemeId", "customThemes", "excludedHosts", "siteOverrides"];
    if (!watched.some((key) => Object.prototype.hasOwnProperty.call(changes, key))) {
      return;
    }
    refresh().catch((error) => setEditorStatus(`Could not refresh settings: ${error.message}`, true));
  });

  buildPaletteEditor();
  refresh({ reloadEditor: true }).catch((error) => {
    setEditorStatus(`Could not load settings: ${error.message}`, true);
  });
})();
