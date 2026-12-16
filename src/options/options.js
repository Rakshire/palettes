(function runPaletteThemesOptions() {
  "use strict";

  const PT = globalThis.PaletteThemes;

  const elements = {
    enabled: document.getElementById("enabledToggle"),
    mediaBackdrop: document.getElementById("mediaBackdropToggle"),
    maskIconFix: document.getElementById("maskIconFixToggle"),
    stripBackgroundImages: document.getElementById("stripBackgroundImagesToggle"),
    websiteAccessNotice: document.getElementById("websiteAccessNotice"),
    websiteAccessButton: document.getElementById("websiteAccessButton"),
    websiteAccessStatus: document.getElementById("websiteAccessStatus"),
    activeTheme: document.getElementById("activeThemeSelect"),
    addExclusionForm: document.getElementById("addExclusionForm"),
    exclusionInput: document.getElementById("exclusionInput"),
    exclusionList: document.getElementById("exclusionList"),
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

  const colorInputs = new Map();
  let settings = null;
  let editorDirty = false;
  let loadedSourceId = "";
  let websiteAccessCheckSequence = 0;

  function setEditorStatus(message, isError = false) {
    elements.editorStatus.textContent = message || "";
    elements.editorStatus.classList.toggle("error", Boolean(message && isError));
  }

  function setWebsiteAccessStatus(message) {
    elements.websiteAccessStatus.textContent = message || "";
  }

  async function refreshWebsiteAccess() {
    const sequence = ++websiteAccessCheckSequence;
    try {
      const granted = await PT.hasWebsiteAccess();
      if (sequence === websiteAccessCheckSequence) {
        elements.websiteAccessNotice.hidden = granted;
      }
    } catch (_error) {
      if (sequence === websiteAccessCheckSequence) {
        elements.websiteAccessNotice.hidden = true;
      }
    }
  }

  async function grantWebsiteAccess() {
    elements.websiteAccessButton.disabled = true;
    try {
      const granted = await PT.requestWebsiteAccess();
      setWebsiteAccessStatus(granted
        ? "Website access granted. Reload open pages to apply the theme."
        : "Website access was not granted.");
    } catch (error) {
      setWebsiteAccessStatus(`Could not request website access: ${error.message}`);
    }
    elements.websiteAccessButton.disabled = false;
    refreshWebsiteAccess();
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

  elements.stripBackgroundImages.addEventListener("change", async () => {
    await browser.storage.local.set({ stripBackgroundImages: elements.stripBackgroundImages.checked });
  });

  elements.websiteAccessButton.addEventListener("click", () => {
    grantWebsiteAccess();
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
    const watched = ["enabled", "mediaBackdrop", "maskIconFix", "stripBackgroundImages", "selectedThemeId", "customThemes", "excludedHosts"];
    if (!watched.some((key) => Object.prototype.hasOwnProperty.call(changes, key))) {
      return;
    }
    refresh().catch((error) => setEditorStatus(`Could not refresh settings: ${error.message}`, true));
  });

  if (browser.permissions && browser.permissions.onAdded) {
    browser.permissions.onAdded.addListener(refreshWebsiteAccess);
  }
  if (browser.permissions && browser.permissions.onRemoved) {
    browser.permissions.onRemoved.addListener(refreshWebsiteAccess);
  }

  buildPaletteEditor();
  refreshWebsiteAccess();
  refresh({ reloadEditor: true }).catch((error) => {
    setEditorStatus(`Could not load settings: ${error.message}`, true);
  });
})();
