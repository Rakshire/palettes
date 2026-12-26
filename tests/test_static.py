"""Dependency-free static checks for the extension package."""

from __future__ import annotations

import json
import re
import subprocess
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"


def strip_css_comments(text: str) -> str:
    return re.sub(r"/\*.*?\*/", "", text, flags=re.S)


class ManifestTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))

    def test_manifest_is_firefox_mv2_and_backgroundless(self):
        manifest = self.manifest
        self.assertEqual(manifest["manifest_version"], 2)
        self.assertNotIn("background", manifest)
        self.assertEqual(sorted(manifest["permissions"]), ["activeTab", "storage"])
        self.assertNotIn("optional_host_permissions", manifest)
        self.assertNotIn("optional_permissions", manifest)
        self.assertNotIn("host_permissions", manifest)
        self.assertIn("browser_action", manifest)
        self.assertNotIn("action", manifest)
        self.assertEqual(manifest["browser_specific_settings"]["gecko"]["data_collection_permissions"]["required"], ["none"])

    def test_content_script_is_early_declarative_and_user_origin(self):
        scripts = self.manifest["content_scripts"]
        self.assertEqual(len(scripts), 1)
        script = scripts[0]
        self.assertEqual(script["run_at"], "document_start")
        self.assertTrue(script["all_frames"])
        self.assertEqual(script["css_origin"], "user")
        self.assertEqual(script["matches"], ["http://*/*", "https://*/*"])
        self.assertEqual(script["css"], ["src/content/content.css"])
        self.assertEqual(script["js"], ["src/shared/themes.js", "src/content/content.js"])

    def test_no_network_or_service_permissions(self):
        text = json.dumps(self.manifest)
        for forbidden in ("webRequest", "cookies", "proxy", "nativeMessaging", "scripting", "unlimitedStorage"):
            self.assertNotIn(forbidden, text)

    def test_android_compatibility_floor_is_explicit(self):
        android = self.manifest["browser_specific_settings"]["gecko_android"]
        self.assertEqual(android["strict_min_version"], "144.0")
        self.assertNotIn("id", android)


class StandaloneAuditTests(unittest.TestCase):
    def test_extension_source_has_no_remote_urls_or_network_apis(self):
        forbidden_patterns = [
            r"(?:src|href)\s*=\s*['\"]https?://",
            r"url\(\s*['\"]?https?://",
            r"\bfetch\s*\(",
            r"XMLHttpRequest",
            r"sendBeacon",
            r"WebSocket",
            r"EventSource",
            r"openai",
            r"anthropic",
            r"patreon\s*=",
            r"opencollective\s*=",
            r"donat(?:e|ion)\s*=",
        ]
        for path in SRC.rglob("*"):
            if path.suffix not in {".js", ".css", ".html"}:
                continue
            text = path.read_text(encoding="utf-8")
            for pattern in forbidden_patterns:
                self.assertIsNone(
                    re.search(pattern, text, flags=re.I),
                    f"{path.relative_to(ROOT)} contains forbidden pattern {pattern!r}",
                )


class ThemeDataTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.text = (SRC / "shared" / "themes.js").read_text(encoding="utf-8")

    def test_six_source_palettes_are_present(self):
        for key, label in {
            "true-black": "True Black",
            "light": "Light",
            "terminal": "Terminal Green",
            "midnight": "Midnight Blue",
            "sepia": "Sepia Paper",
            "gilded": "Gilded (black & gold)",
        }.items():
            self.assertRegex(self.text, rf'(?<![\w-])"?{re.escape(key)}"?: frozenTheme')
            self.assertIn(label, self.text)

    def test_palette_fields_are_documented_for_editor(self):
        for key in (
            "bg", "bg_alt", "bg_panel", "bg_button", "bg_button_hover", "bg_selected",
            "fg", "fg_dim", "fg_disabled", "border", "border_focus", "scrollbar",
            "scrollbar_hover", "progress", "link",
        ):
            self.assertRegex(self.text, rf'"{key}"')

    def test_embedded_hex_values_are_canonical_six_digit_lowercase(self):
        for match in re.finditer(r"#[0-9a-fA-F]{3,6}\b", self.text):
            value = match.group(0)
            self.assertRegex(value, r"^#[0-9a-f]{6}$", f"non-canonical hex literal {value}")

    def test_contrast_helpers_are_shared_not_duplicated(self):
        for name in ("normalizeHex", "contrastRatio", "bestTextColor", "deriveColors", "variablesForTheme"):
            self.assertIn(f"function {name}", self.text)

    def test_compatibility_fixes_default_on_and_merge_forward(self):
        self.assertIn("maskIconFix: true", self.text)
        self.assertIn("overlayFix: true", self.text)
        self.assertIn('overlayFix: typeof source.overlayFix === "boolean" ? source.overlayFix : true', self.text)


class PermissionModelTests(unittest.TestCase):
    def test_content_script_hosts_are_fixed_not_optional_runtime_grants(self):
        manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["content_scripts"][0]["matches"], ["http://*/*", "https://*/*"])
        self.assertNotIn("http://*/*", manifest["permissions"])
        self.assertNotIn("https://*/*", manifest["permissions"])
        self.assertNotIn("optional_host_permissions", manifest)
        self.assertNotIn("optional_permissions", manifest)
        self.assertNotIn("host_permissions", manifest)

    def test_extension_pages_do_not_carry_mv3_runtime_recovery_ui(self):
        for relative in (
            "popup/popup.html",
            "popup/popup.js",
            "options/options.html",
            "options/options.js",
            "shared/themes.js",
        ):
            text = (SRC / relative).read_text(encoding="utf-8")
            self.assertNotIn("websiteAccess", text)
            self.assertNotIn("requestWebsiteAccess", text)
            self.assertNotIn("hasWebsiteAccess", text)


class ContentCssTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        raw = (SRC / "content" / "content.css").read_text(encoding="utf-8")
        cls.raw = raw
        cls.css = strip_css_comments(raw)

    def test_visual_rules_are_activation_scoped(self):
        self.assertIn('html[data-palette-themes-active="true"]', self.css)
        visual_rules = [line for line in self.css.splitlines() if line.strip().startswith(("html", ":root"))]
        self.assertGreater(len(visual_rules), 5)
        unscoped_visual = [
            line.strip() for line in visual_rules
            if line.strip().startswith("html") and "data-palette-themes-active" not in line
        ]
        self.assertEqual(unscoped_visual, [])

    def test_no_image_or_media_destructive_declarations(self):
        forbidden = [
            "background-image",
            "filter:",
            "invert(",
            "brightness(",
            "contrast(",
            "grayscale(",
            "mix-blend-mode",
            "display: none",
            "visibility: hidden",
            "content-visibility",
        ]
        css_without_opt_in_strip = self.css.replace(
            'html[data-palette-themes-active="true"][data-palette-themes-strip-bg-images="true"] '
            'body *:not(:where(img, picture, video, canvas, svg, iframe, object, embed)) {\n'
            '  background-image: none !important;\n'
            '}',
            ''
        )
        self.assertNotEqual(css_without_opt_in_strip, self.css)
        lowered = css_without_opt_in_strip.lower()
        for token in forbidden:
            self.assertNotIn(token, lowered)

        # Media tags are expected inside :not(:where(...)) exclusions. Remove
        # those exclusion lists before checking for direct media-targeting
        # rules. The single permitted direct rule is the activation-scoped
        # bounded backing for transparent artwork; it may set a backing colour
        # but must not restyle, hide, filter, or remove the media itself.
        without_exclusions = re.sub(r":not\(:where\([^)]*\)\)", "", self.css, flags=re.I)
        media_token = re.compile(r"\b(?:img|picture|video|canvas|svg|iframe|object|embed)\b", re.I)
        permitted_selector = (
            'html[data-palette-themes-active="true"][data-palette-themes-media-backdrop="true"] '
            'body :is(img, input[type="image"]):not([src*=".svg" i])'
        )
        direct_media_rules = []
        for match in re.finditer(r"([^{}]+)\{([^{}]*)\}", without_exclusions):
            selector = " ".join(match.group(1).split())
            declarations = match.group(2)
            if media_token.search(selector):
                direct_media_rules.append((selector, declarations))

        self.assertEqual(len(direct_media_rules), 1)
        selector, declarations = direct_media_rules[0]
        self.assertEqual(selector, permitted_selector)
        self.assertIn("background-color: var(--pt-media-backdrop) !important;", declarations)
        self.assertNotIn("filter", declarations)
        self.assertNotIn("opacity", declarations)
        self.assertNotIn("display", declarations)
        self.assertNotIn("visibility", declarations)

    def test_media_elements_are_excluded_from_broad_surface_reset(self):
        for tag in ("img", "picture", "video", "canvas", "svg", "iframe", "object", "embed"):
            self.assertIn(tag, self.css)
        self.assertIn(":not(:where(img, picture, video, canvas, svg, iframe, object, embed))", self.css)

    def test_aria_hidden_elements_are_excluded_from_surfaces(self):
        self.assertIn(
            'body [aria-hidden="true"]',
            self.css,
            "aria-hidden elements must never receive surface backgrounds",
        )

    def test_core_theme_surfaces_are_variable_driven(self):
        for token in (
            "color-scheme: var(--pt-color-scheme)",
            "background-color: var(--pt-bg)",
            "color: var(--pt-fg)",
            "color: var(--pt-link)",
            "background-color: var(--pt-bg-panel)",
            "background-color: var(--pt-bg-button)",
            "outline-color: var(--pt-border-focus)",
            "::selection",
            "::placeholder",
        ):
            self.assertIn(token, self.css)

    def test_opacity_is_only_used_to_make_placeholder_visible(self):
        opacity_lines = [line.strip() for line in self.css.splitlines() if "opacity" in line]
        self.assertEqual(opacity_lines, ["opacity: 1 !important;"])


class ContentScriptTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.text = (SRC / "content" / "content.js").read_text(encoding="utf-8")

    def test_mask_icon_scan_is_bounded_and_user_controllable(self):
        for token in (
            "maskIconFix",
            '[class*="icon" i]',
            '[class*="glyph" i]',
            '[class*="symbol" i]',
            '[role="img"]',
            'attributeFilter: ["class", "hidden"]',
        ):
            self.assertIn(token, self.text)
        self.assertNotIn('querySelectorAll("*")', self.text)
        self.assertNotIn("querySelectorAll('*')", self.text)
        for forbidden in ("getImageData", "drawImage", "backgroundColor", "computedStyle.color"):
            self.assertNotIn(forbidden, self.text)

    def test_overlay_scan_is_bounded_structural_and_user_controllable(self):
        for token in (
            "overlayFix",
            "elementsFromPoint",
            "palette-themes-overlay-surface",
            "OVERLAY_MIN_COVERAGE",
            "overlaysExternalMedia",
            "clearOverlayFixes",
            "listenForOverlayInteraction",
            "scheduleOverlayInteractionScan",
        ):
            self.assertIn(token, self.text)
        # Inline-style mutations are deliberately not observed by the page
        # mutation observer: interaction events are the cheaper trigger for
        # overlay state changes. (The root-only hydration guard still watches
        # the root element's own style attribute by design.)
        self.assertNotIn('attributeFilter: ["class", "style"', self.text)
        self.assertNotIn('attributeFilter: ["style", "class"', self.text)
        # The scan must stay structural: it may inspect position, size,
        # visibility, and text presence, but never colours or image contents.
        for forbidden in ("getImageData", "drawImage", "backgroundColor", "computedStyle.color"):
            self.assertNotIn(forbidden, self.text)

    def test_per_site_feature_overrides_are_wired(self):
        shared = (ROOT / "src" / "shared" / "themes.js").read_text(encoding="utf-8")
        for token in ("FEATURE_OVERRIDE_KEYS", "resolveHostFeatures", "siteOverrides"):
            self.assertIn(token, shared)
        content = (ROOT / "src" / "content" / "content.js").read_text(encoding="utf-8")
        self.assertIn("resolveHostFeatures", content)
        self.assertIn('"siteOverrides"', content)

    def test_media_overlap_scan_is_bounded_structural_and_opt_in(self):
        for token in (
            "mediaOverlapFix",
            "scanMediaOverlapSurfaces",
            "palette-themes-media-overlap-surface",
            "MEDIA_OVERLAP_MAX_MEDIA",
            "clearMediaOverlapFixes",
        ):
            self.assertIn(token, self.text)
        # Video elements are deliberately excluded: players are foreground
        # content, never backdrops.
        self.assertIn('MEDIA_OVERLAP_MEDIA_SELECTOR = "canvas,iframe"', self.text)
        popup = (ROOT / "src" / "popup" / "popup.html").read_text(encoding="utf-8")
        for control in ("siteMediaBackdrop", "siteMaskIconFix", "siteOverlayFix", "siteStripBackgroundImages", "siteOverridesReset"):
            self.assertIn(control, popup)
        options = (ROOT / "src" / "options" / "options.html").read_text(encoding="utf-8")
        for control in ("addOverrideForm", "overrideList"):
            self.assertIn(control, options)


class PackagingTests(unittest.TestCase):
    def test_build_archive_contains_runtime_only(self):
        subprocess.run(["python3", "tools/build_xpi.py"], cwd=ROOT, check=True, capture_output=True, text=True)
        archives = sorted((ROOT / "dist").glob("palette-themes-*.xpi"))
        self.assertTrue(archives)
        with zipfile.ZipFile(archives[-1]) as archive:
            names = set(archive.namelist())
        expected = {
            "LICENSE",
            "manifest.json",
            "icons/icon.svg",
            "src/shared/themes.js",
            "src/content/content.css",
            "src/content/content.js",
            "src/popup/popup.html",
            "src/popup/popup.css",
            "src/popup/popup.js",
            "src/options/options.html",
            "src/options/options.css",
            "src/options/options.js",
        }
        self.assertEqual(names, expected)
        self.assertFalse(any(name.startswith("tests/") or name.endswith(".md") for name in names))


class ContinuityDocumentationTests(unittest.TestCase):
    def test_session_continuity_documents_exist_and_are_nontrivial(self):
        for name in ("README.md", "SPEC.md", "DECISIONS.md", "FINDINGS.md", "STATUS.md", "TESTING.md"):
            path = ROOT / name
            self.assertTrue(path.exists(), name)
            self.assertGreater(len(path.read_text(encoding="utf-8")), 500, name)


if __name__ == "__main__":
    unittest.main()
