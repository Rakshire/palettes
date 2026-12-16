/* Toolbar popup: fast access to enablement, active theme, and site exclusion. */
(function runPaletteThemesPopup() {
  "use strict";

  const PT = globalThis.PaletteThemes;

  const elements = {
    enabled: document.getElementById("enabledToggle"),
    mediaBackdrop: document.getElementById("mediaBackdropToggle"),
    stripBackgroundImages: document.getElementById("stripBackgroundImagesToggle"),
    websiteAccessCard: document.getElementById("websiteAccessCard"),
    websiteAccessButton: document.getElementById("websiteAccessButton"),
    themeSelect: document.getElementById("themeSelect"),
    currentHost: document.getElementById("currentHost"),
    siteToggle: document.getElementById("siteToggle"),
    siteNote: document.getElementById("siteNote"),
    openOptions: document.getElementById("openOptions"),
    status: document.getElementById("popupStatus"),
  };

  let currentHostname = "";
  let currentSettings = null;
  let websiteAccessCheckSequence = 0;

  function setStatus(message) {
    elements.status.textContent = message || "";
  }

  async function refreshWebsiteAccess() {
    const sequence = ++websiteAccessCheckSequence;
    try {
      const granted = await PT.hasWebsiteAccess();
      if (sequence === websiteAccessCheckSequence) {
        elements.websiteAccessCard.hidden = granted;
      }
    } catch (_error) {
      if (sequence === websiteAccessCheckSequence) {
        elements.websiteAccessCard.hidden = true;
      }
    }
  }

  async function grantWebsiteAccess() {
    elements.websiteAccessButton.disabled = true;
    try {
      const granted = await PT.requestWebsiteAccess();
      setStatus(granted
        ? "Website access granted. Reload open pages to apply the theme."
        : "Website access was not granted.");
    } catch (error) {
      setStatus(`Could not request website access: ${error.message}`);
    }
    elements.websiteAccessButton.disabled = false;
    refreshWebsiteAccess();
  }

  async function activeTabHostname() {
    try {
      const tabs = await browser.tabs.query({ active: true, currentWindow: true });
      const tab = tabs && tabs[0];
      if (!tab || !tab.url) {
        return "";
      }
      const url = new URL(tab.url);
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        return "";
      }
      return PT.normalizeHost(url.hostname) || "";
    } catch (_error) {
      return "";
    }
  }

  function matchingExclusions(hostname, excludedHosts) {
    return excludedHosts.filter((entry) => PT.hostMatches(hostname, entry));
  }

  function renderThemeOptions(settings) {
    const themes = PT.listThemes(settings);
    elements.themeSelect.replaceChildren();
    for (const theme of themes) {
      const option = document.createElement("option");
      option.value = theme.id;
      option.textContent = theme.builtin ? theme.name : `${theme.name} (custom)`;
      elements.themeSelect.append(option);
    }
    const resolved = PT.resolveTheme(settings);
    elements.themeSelect.value = resolved.id;
  }

  function renderSiteControls(settings) {
    if (!currentHostname) {
      elements.currentHost.textContent = "Unavailable on this page";
      elements.siteToggle.disabled = true;
      elements.siteToggle.textContent = "Site control unavailable";
      elements.siteNote.textContent = "Firefox internal and restricted pages cannot be themed.";
      return;
    }

    const matches = matchingExclusions(currentHostname, settings.excludedHosts);
    const excluded = matches.length > 0;
    elements.currentHost.textContent = currentHostname;
    elements.siteToggle.disabled = false;
    elements.siteToggle.textContent = excluded ? "Enable on this site" : "Disable on this site";
    elements.siteNote.textContent = excluded
      ? `Excluded by: ${matches.join(", ")}`
      : "Exclusions apply immediately and can cover subdomains.";
  }

  function render(settings) {
    currentSettings = settings;
    elements.enabled.checked = settings.enabled;
    elements.mediaBackdrop.checked = settings.mediaBackdrop;
    elements.stripBackgroundImages.checked = settings.stripBackgroundImages;
    renderThemeOptions(settings);
    renderSiteControls(settings);
  }

  async function refresh() {
    try {
      render(await PT.loadSettings());
      setStatus("");
    } catch (error) {
      setStatus(`Could not load settings: ${error.message}`);
    }
  }

  async function savePatch(patch) {
    try {
      await browser.storage.local.set(patch);
      setStatus("");
    } catch (error) {
      setStatus(`Could not save: ${error.message}`);
    }
  }

  async function toggleCurrentSite() {
    if (!currentHostname) {
      return;
    }
    const settings = await PT.loadSettings();
    const matches = matchingExclusions(currentHostname, settings.excludedHosts);
    let excludedHosts;
    if (matches.length > 0) {
      const remove = new Set(matches);
      excludedHosts = settings.excludedHosts.filter((entry) => !remove.has(entry));
    } else {
      excludedHosts = [...settings.excludedHosts, currentHostname];
    }
    await savePatch({ excludedHosts });
  }

  elements.enabled.addEventListener("change", () => {
    savePatch({ enabled: elements.enabled.checked });
  });

  elements.mediaBackdrop.addEventListener("change", () => {
    savePatch({ mediaBackdrop: elements.mediaBackdrop.checked });
  });

  elements.stripBackgroundImages.addEventListener("change", () => {
    savePatch({ stripBackgroundImages: elements.stripBackgroundImages.checked });
  });

  elements.themeSelect.addEventListener("change", () => {
    savePatch({ selectedThemeId: elements.themeSelect.value });
  });

  elements.siteToggle.addEventListener("click", () => {
    toggleCurrentSite().catch((error) => setStatus(`Could not update site: ${error.message}`));
  });

  elements.websiteAccessButton.addEventListener("click", () => {
    grantWebsiteAccess();
  });

  elements.openOptions.addEventListener("click", () => {
    browser.runtime.openOptionsPage();
    window.close();
  });

  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") {
      return;
    }
    const watched = ["enabled", "mediaBackdrop", "stripBackgroundImages", "selectedThemeId", "customThemes", "excludedHosts"];
    if (watched.some((key) => Object.prototype.hasOwnProperty.call(changes, key))) {
      refresh();
    }
  });

  if (browser.permissions && browser.permissions.onAdded) {
    browser.permissions.onAdded.addListener(refreshWebsiteAccess);
  }
  if (browser.permissions && browser.permissions.onRemoved) {
    browser.permissions.onRemoved.addListener(refreshWebsiteAccess);
  }

  refreshWebsiteAccess();
  activeTabHostname().then((hostname) => {
    currentHostname = hostname;
    if (currentSettings) {
      renderSiteControls(currentSettings);
    }
    return refresh();
  }).catch((error) => {
    setStatus(`Could not initialize popup: ${error.message}`);
  });
})();
