"""Firefox integration tests for real cascade, storage, iframe, and media behavior."""

from __future__ import annotations

import functools
import http.server
import io
import json
import subprocess
import threading
import time
import unittest
import uuid
from pathlib import Path

try:
    from PIL import Image
except ImportError:  # pragma: no cover - optional until dev requirements are installed
    Image = None

try:
    from selenium import webdriver
    from selenium.webdriver.common.action_chains import ActionChains
    from selenium.webdriver.common.by import By
    from selenium.webdriver.firefox.options import Options
    from selenium.webdriver.firefox.service import Service
    from selenium.webdriver.support.ui import WebDriverWait
except ImportError:  # pragma: no cover - exercised by contributors without dev deps
    webdriver = None

ROOT = Path(__file__).resolve().parents[1]
FIXTURE_ROOT = ROOT / "tests" / "browser-fixture"
GECKO_ID = "{6e4be4a5-98dd-476f-8b94-df64b8e4c681}"


class QuietFixtureHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, _format, *_args):
        pass


@unittest.skipIf(webdriver is None, "selenium is not installed")
class FirefoxIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        subprocess.run(
            ["python3", "tools/build_xpi.py"],
            cwd=ROOT,
            check=True,
            capture_output=True,
            text=True,
        )
        manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
        cls.xpi = (ROOT / "dist" / f"palette-themes-{manifest['version']}.xpi").resolve()

        handler = functools.partial(QuietFixtureHandler, directory=str(FIXTURE_ROOT))
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        cls.port = cls.server.server_address[1]
        cls.server_thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.server_thread.start()

        cls.internal_uuid = str(uuid.uuid4())
        options = Options()
        options.add_argument("-headless")
        options.set_preference(
            "extensions.webextensions.uuids",
            json.dumps({GECKO_ID: cls.internal_uuid}),
        )
        service = Service(service_args=["--allow-system-access"])
        cls.driver = webdriver.Firefox(options=options, service=service)
        extension = cls.driver.install_web_extension(str(cls.xpi), permanent=False)
        cls.installed_extension_id = extension.id

    @classmethod
    def tearDownClass(cls):
        if hasattr(cls, "driver"):
            cls.driver.quit()
        if hasattr(cls, "server"):
            cls.server.shutdown()
            cls.server.server_close()
            cls.server_thread.join(timeout=5)

    def setUp(self):
        self.reset_extension_storage()

    def extension_url(self, path="src/options/options.html"):
        return f"moz-extension://{self.internal_uuid}/{path}"

    def fixture_url(self, path="index.html"):
        return f"http://127.0.0.1:{self.port}/{path}"

    def open_extension_page(self, path="src/options/options.html"):
        self.driver.get(self.extension_url(path))
        WebDriverWait(self.driver, 10).until(
            lambda driver: driver.execute_script("return document.readyState === 'complete'")
        )

    def run_extension_async(self, javascript):
        self.open_extension_page()
        return self.driver.execute_async_script(
            """
            const done = arguments[arguments.length - 1];
            (async () => {
              try {
                const result = await (async () => {
                  %s
                })();
                done({ ok: true, result: result === undefined ? null : result });
              } catch (error) {
                done({ ok: false, error: String(error && error.message ? error.message : error) });
              }
            })();
            """
            % javascript
        )

    def reset_extension_storage(self):
        result = self.run_extension_async("return await browser.storage.local.clear();")
        self.assert_extension_result(result)

    def assert_extension_result(self, result):
        self.assertIsInstance(result, dict)
        self.assertTrue(result.get("ok"), result.get("error"))

    def set_extension_storage(self, values):
        payload = json.dumps(values)
        result = self.run_extension_async(
            f"return await browser.storage.local.set({payload});"
        )
        self.assert_extension_result(result)

    def open_fixture(self):
        self.driver.get(self.fixture_url())
        WebDriverWait(self.driver, 10).until(
            lambda driver: driver.execute_script("return document.readyState === 'complete'")
        )

    def wait_for_activation(self, timeout=8):
        WebDriverWait(self.driver, timeout).until(
            lambda driver: driver.execute_script(
                "return document.documentElement.hasAttribute('data-palette-themes-active')"
            )
        )

    def wait_for_mask_icon_fix(self, timeout=8):
        WebDriverWait(self.driver, timeout).until(
            lambda driver: driver.execute_script(
                """
                return document.getElementById('mask-icon').classList.contains('palette-themes-mask-icon')
                  && document.getElementById('pseudo-mask-icon').classList.contains('palette-themes-mask-icon-before');
                """
            )
        )

    def test_default_theme_applies_and_user_origin_wins_author_important(self):
        self.open_fixture()
        self.wait_for_activation()
        styles = self.driver.execute_script(
            """
            const computed = (selector) => getComputedStyle(document.querySelector(selector));
            return {
              active: document.documentElement.hasAttribute('data-palette-themes-active'),
              bodyBg: computed('body').backgroundColor,
              bodyColor: computed('body').color,
              plainColor: computed('#plain-text').color,
              forcefulBg: computed('#forceful').backgroundColor,
              forcefulColor: computed('#forceful').color,
              linkColor: computed('#test-link').color,
              sidebarBg: computed('#test-sidebar').backgroundColor,
              inputBg: computed('#test-input').backgroundColor,
              inputColor: computed('#test-input').color,
              buttonBg: computed('#test-button').backgroundColor,
              buttonColor: computed('#test-button').color,
              rootBgVariable: document.documentElement.style.getPropertyValue('--pt-bg'),
              colorScheme: getComputedStyle(document.documentElement).colorScheme,
            };
            """
        )
        self.assertTrue(styles["active"])
        self.assertEqual(styles["bodyBg"], "rgb(0, 0, 0)")
        self.assertEqual(styles["bodyColor"], "rgb(255, 255, 255)")
        self.assertEqual(styles["plainColor"], "rgb(255, 255, 255)")
        self.assertNotEqual(styles["forcefulBg"], "rgb(255, 255, 255)")
        self.assertEqual(styles["forcefulColor"], "rgb(255, 255, 255)")
        self.assertEqual(styles["linkColor"], "rgb(142, 195, 245)")
        self.assertEqual(styles["sidebarBg"], "rgb(0, 0, 0)")
        self.assertEqual(styles["inputBg"], "rgb(13, 13, 13)")
        self.assertEqual(styles["inputColor"], "rgb(255, 255, 255)")
        self.assertEqual(styles["buttonBg"], "rgb(20, 20, 20)")
        self.assertEqual(styles["buttonColor"], "rgb(255, 255, 255)")
        self.assertEqual(styles["rootBgVariable"], "#000000")
        self.assertIn("dark", styles["colorScheme"])

    def test_classed_media_overlay_buttons_do_not_become_opaque(self):
        self.open_fixture()
        self.wait_for_activation()
        result = self.driver.execute_script(
            """
            return {
              overlay: getComputedStyle(document.getElementById('media-overlay-button')).backgroundColor,
              native: getComputedStyle(document.getElementById('test-button')).backgroundColor,
            };
            """
        )
        self.assertIn(result["overlay"], {"transparent", "rgba(0, 0, 0, 0)"})
        self.assertEqual(result["native"], "rgb(20, 20, 20)")

    def test_images_and_css_background_images_are_not_blanked_or_rewritten(self):
        self.open_fixture()
        self.wait_for_activation()
        result = self.driver.execute_script(
            """
            const img = document.getElementById('test-image');
            const cssImage = document.getElementById('css-image');
            const imgStyle = getComputedStyle(img);
            const bgStyle = getComputedStyle(cssImage);
            return {
              complete: img.complete,
              naturalWidth: img.naturalWidth,
              naturalHeight: img.naturalHeight,
              renderedWidth: img.getBoundingClientRect().width,
              renderedHeight: img.getBoundingClientRect().height,
              filter: imgStyle.filter,
              opacity: imgStyle.opacity,
              display: imgStyle.display,
              visibility: imgStyle.visibility,
              mixBlendMode: imgStyle.mixBlendMode,
              clipPath: imgStyle.clipPath,
              backgroundImage: bgStyle.backgroundImage,
              backgroundColor: bgStyle.backgroundColor,
            };
            """
        )
        self.assertTrue(result["complete"])
        self.assertEqual((result["naturalWidth"], result["naturalHeight"]), (2, 2))
        self.assertGreaterEqual(result["renderedWidth"], 20)
        self.assertGreaterEqual(result["renderedHeight"], 20)
        self.assertIn(result["filter"], {"", "none"})
        self.assertEqual(result["opacity"], "1")
        self.assertNotEqual(result["display"], "none")
        self.assertEqual(result["visibility"], "visible")
        self.assertIn(result["mixBlendMode"], {"", "normal"})
        self.assertIn(result["clipPath"], {"", "none"})
        self.assertIn("pixel.png", result["backgroundImage"])
        self.assertNotEqual(result["backgroundImage"], "none")

    def assert_rendered_palette_pixels(self, png_bytes):
        image = Image.open(io.BytesIO(png_bytes)).convert("RGB")
        width, height = image.size

        def pixel(fx, fy):
            x = min(width - 1, max(0, round(width * fx)))
            y = min(height - 1, max(0, round(height * fy)))
            return image.getpixel((x, y))

        top_left = pixel(0.25, 0.25)
        top_right = pixel(0.75, 0.25)
        bottom_left = pixel(0.25, 0.75)
        bottom_right = pixel(0.75, 0.75)

        self.assertGreater(top_left[0], 180, f"red quadrant was {top_left}")
        self.assertLess(top_left[1], 110, f"red quadrant was {top_left}")
        self.assertLess(top_left[2], 110, f"red quadrant was {top_left}")

        self.assertLess(top_right[0], 110, f"green quadrant was {top_right}")
        self.assertGreater(top_right[1], 180, f"green quadrant was {top_right}")
        self.assertLess(top_right[2], 110, f"green quadrant was {top_right}")

        self.assertLess(bottom_left[0], 110, f"blue quadrant was {bottom_left}")
        self.assertLess(bottom_left[1], 110, f"blue quadrant was {bottom_left}")
        self.assertGreater(bottom_left[2], 180, f"blue quadrant was {bottom_left}")

        self.assertGreater(bottom_right[0], 180, f"yellow quadrant was {bottom_right}")
        self.assertGreater(bottom_right[1], 180, f"yellow quadrant was {bottom_right}")
        self.assertLess(bottom_right[2], 120, f"yellow quadrant was {bottom_right}")

    @unittest.skipIf(Image is None, "pillow is not installed")
    def test_rendered_image_pixels_remain_unaltered(self):
        self.open_fixture()
        self.wait_for_activation()
        image_element = self.driver.find_element(By.ID, "test-image")
        css_image_element = self.driver.find_element(By.ID, "css-image")
        self.assert_rendered_palette_pixels(image_element.screenshot_as_png)
        self.assert_rendered_palette_pixels(css_image_element.screenshot_as_png)

    @unittest.skipIf(Image is None, "pillow is not installed")
    def test_transparent_images_receive_neutral_backing_without_recolouring(self):
        self.open_fixture()
        self.wait_for_activation()
        transparent = self.driver.find_element(By.ID, "transparent-image")
        computed = self.driver.execute_script(
            """
            return {
              image: getComputedStyle(document.getElementById('transparent-image')).backgroundColor,
              svgImage: getComputedStyle(document.getElementById('svg-image-icon')).backgroundColor,
              svg: getComputedStyle(document.getElementById('test-svg')).backgroundColor,
            };
            """
        )
        self.assertEqual(computed["image"], "rgba(255, 255, 255, 0.3)")
        self.assertIn(computed["svgImage"], {"transparent", "rgba(0, 0, 0, 0)"})
        self.assertIn(computed["svg"], {"transparent", "rgba(0, 0, 0, 0)"})

        image = Image.open(io.BytesIO(transparent.screenshot_as_png)).convert("RGB")
        width, height = image.size

        def pixel(fx, fy):
            return image.getpixel((min(width - 1, round(width * fx)), min(height - 1, round(height * fy))))

        backing = pixel(0.25, 0.25)
        black_artwork = pixel(0.75, 0.25)
        white_artwork = pixel(0.25, 0.75)
        self.assertTrue(all(60 <= channel <= 120 for channel in backing), f"backing was {backing}")
        self.assertTrue(max(black_artwork) < 80, f"black artwork was {black_artwork}")
        self.assertTrue(min(white_artwork) > 180, f"white artwork was {white_artwork}")

    def test_css_background_image_strip_mode_is_opt_in_and_effective(self):
        self.open_fixture()
        self.wait_for_activation()
        self.assertNotEqual(
            self.driver.execute_script("return getComputedStyle(document.getElementById('css-image')).backgroundImage"),
            "none",
        )
        original_window = self.driver.current_window_handle
        self.driver.switch_to.new_window("tab")
        try:
            self.set_extension_storage({"stripBackgroundImages": True})
        finally:
            self.driver.close()
            self.driver.switch_to.window(original_window)

        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return getComputedStyle(document.getElementById('css-image')).backgroundImage === 'none'"
            )
        )
        self.assertTrue(
            self.driver.execute_script(
                "return document.getElementById('test-image').complete && document.getElementById('test-image').naturalWidth > 0"
            )
        )

    def test_transparent_image_backing_can_be_disabled(self):
        self.set_extension_storage({"mediaBackdrop": False})
        self.open_fixture()
        self.wait_for_activation()
        result = self.driver.execute_script(
            """
            return {
              active: document.documentElement.hasAttribute('data-palette-themes-media-backdrop'),
              backing: getComputedStyle(document.getElementById('transparent-image')).backgroundColor,
            };
            """
        )
        self.assertFalse(result["active"])
        self.assertIn(result["backing"], {"transparent", "rgba(0, 0, 0, 0)"})

    def test_masked_icons_receive_palette_ink_without_recolouring_images(self):
        self.open_fixture()
        self.wait_for_activation()
        self.wait_for_mask_icon_fix()
        result = self.driver.execute_script(
            """
            const own = document.getElementById('mask-icon');
            const pseudo = document.getElementById('pseudo-mask-icon');
            const image = document.getElementById('test-image');
            return {
              ownClass: own.classList.contains('palette-themes-mask-icon'),
              pseudoClass: pseudo.classList.contains('palette-themes-mask-icon-before'),
              ownBackground: getComputedStyle(own).backgroundColor,
              pseudoBackground: getComputedStyle(pseudo, '::before').backgroundColor,
              ownMask: getComputedStyle(own).maskImage,
              pseudoMask: getComputedStyle(pseudo, '::before').maskImage,
              imageFilter: getComputedStyle(image).filter,
            };
            """
        )
        self.assertTrue(result["ownClass"])
        self.assertTrue(result["pseudoClass"])
        self.assertEqual(result["ownBackground"], "rgb(255, 255, 255)")
        self.assertEqual(result["pseudoBackground"], "rgb(255, 255, 255)")
        self.assertNotIn(result["ownMask"], {"", "none"})
        self.assertNotIn(result["pseudoMask"], {"", "none"})
        self.assertIn(result["imageFilter"], {"", "none"})

    def test_dynamically_inserted_masked_icons_are_fixed(self):
        self.open_fixture()
        self.wait_for_activation()
        self.wait_for_mask_icon_fix()
        self.driver.execute_script(
            """
            const added = document.createElement('span');
            added.id = 'dynamic-mask-icon';
            added.className = 'fixture-icon';
            document.body.append(added);
            """
        )
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.getElementById('dynamic-mask-icon').classList.contains('palette-themes-mask-icon')"
            )
        )
        self.assertEqual(
            self.driver.execute_script(
                "return getComputedStyle(document.getElementById('dynamic-mask-icon')).backgroundColor"
            ),
            "rgb(255, 255, 255)",
        )

    def test_mask_icon_fix_can_be_disabled(self):
        self.set_extension_storage({"maskIconFix": False})
        self.open_fixture()
        self.wait_for_activation()
        time.sleep(0.4)
        result = self.driver.execute_script(
            """
            const own = document.getElementById('mask-icon');
            const pseudo = document.getElementById('pseudo-mask-icon');
            return {
              ownClass: own.classList.contains('palette-themes-mask-icon'),
              pseudoClass: pseudo.classList.contains('palette-themes-mask-icon-before'),
              ownBackground: getComputedStyle(own).backgroundColor,
              pseudoBackground: getComputedStyle(pseudo, '::before').backgroundColor,
            };
            """
        )
        self.assertFalse(result["ownClass"])
        self.assertFalse(result["pseudoClass"])
        self.assertIn(result["ownBackground"], {"transparent", "rgba(0, 0, 0, 0)"})
        self.assertIn(result["pseudoBackground"], {"transparent", "rgba(0, 0, 0, 0)"})

    def open_media_overlap_fixture(self):
        self.driver.get(self.fixture_url("media-overlap.html"))
        WebDriverWait(self.driver, 10).until(
            lambda driver: driver.execute_script("return document.readyState === 'complete'")
        )
        self.wait_for_activation()

    def open_overlay_fixture(self):
        self.driver.get(self.fixture_url("overlay.html"))
        WebDriverWait(self.driver, 10).until(
            lambda driver: driver.execute_script("return document.readyState === 'complete'")
        )
        self.wait_for_activation()

    def test_overlay_surfaces_occlude_underlying_content(self):
        self.open_overlay_fixture()
        self.driver.execute_script("document.getElementById('open-overlay-button').click()")
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.getElementById('search-overlay').classList.contains('palette-themes-overlay-surface')"
            )
        )
        result = self.driver.execute_script(
            """
            return {
              overlayBg: getComputedStyle(document.getElementById('search-overlay')).backgroundColor,
              scrimBg: getComputedStyle(document.getElementById('empty-scrim')).backgroundColor,
              scrimTagged: document.getElementById('empty-scrim').classList.contains('palette-themes-overlay-surface'),
            };
            """
        )
        self.assertEqual(result["overlayBg"], "rgb(0, 0, 0)")
        self.assertIn(result["scrimBg"], {"transparent", "rgba(0, 0, 0, 0)"})
        self.assertFalse(result["scrimTagged"])

    def test_hidden_overlay_keeps_surface_tag(self):
        """Hidden-but-connected overlays keep their tags: invisible paint costs
        nothing, and stripping whenever a scan catches the hidden state is what
        made recycled singleton surfaces (hover tooltips, dropdowns) flap
        between backed and transparent on every activation."""
        self.open_overlay_fixture()
        self.driver.execute_script("document.getElementById('open-overlay-button').click()")
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.getElementById('search-overlay').classList.contains('palette-themes-overlay-surface')"
            )
        )
        self.driver.execute_script("document.getElementById('search-overlay').classList.remove('overlay-open')")
        time.sleep(1.5)
        still_tagged = self.driver.execute_script(
            "return document.getElementById('search-overlay').classList.contains('palette-themes-overlay-surface')"
        )
        self.assertTrue(still_tagged)

    def open_tooltip_fixture(self):
        self.driver.get(self.fixture_url("tooltip.html"))
        WebDriverWait(self.driver, 10).until(
            lambda driver: driver.execute_script("return document.readyState === 'complete'")
        )
        self.wait_for_activation()

    def test_hover_tooltip_is_painted_by_mouseover_alone(self):
        """Hover-driven tooltips produce no clicks, focus, or keystrokes, and
        this fixture's static-content hover produces no class or childList
        mutation on the tooltip either - only the mouseover-triggered scan
        burst can paint it."""
        self.open_tooltip_fixture()
        slot = self.driver.find_element(By.CSS_SELECTOR, ".slot-static")
        ActionChains(self.driver).move_to_element(slot).perform()
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.getElementById('hover-tooltip').classList.contains('palette-themes-overlay-surface')"
            )
        )
        bg = self.driver.execute_script(
            "return getComputedStyle(document.getElementById('hover-tooltip')).backgroundColor"
        )
        self.assertEqual(bg, "rgb(0, 0, 0)")

    def test_hover_tooltip_backing_survives_hide_show_cycles(self):
        """The singleton tooltip is recycled across hovers: hiding it between
        items must not strip the tag, or every hover races the scan and the
        backing flaps on and off - an item-database tooltip regression."""
        self.open_tooltip_fixture()
        slots = self.driver.find_elements(By.CSS_SELECTOR, ".slot")
        ActionChains(self.driver).move_to_element(slots[0]).perform()
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.getElementById('hover-tooltip').classList.contains('palette-themes-overlay-surface')"
            )
        )
        # move away onto ordinary content: the tooltip hides inline
        away = self.driver.find_element(By.CSS_SELECTOR, ".content-lines p")
        ActionChains(self.driver).move_to_element(away).perform()
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return getComputedStyle(document.getElementById('hover-tooltip')).display === 'none'"
            )
        )
        time.sleep(1.5)
        tagged_while_hidden = self.driver.execute_script(
            "return document.getElementById('hover-tooltip').classList.contains('palette-themes-overlay-surface')"
        )
        self.assertTrue(tagged_while_hidden)
        # hover the next slot: backing must already be in place
        slots = self.driver.find_elements(By.CSS_SELECTOR, ".slot")
        ActionChains(self.driver).move_to_element(slots[1]).perform()
        time.sleep(0.3)
        state = self.driver.execute_script(
            """
            const tt = document.getElementById('hover-tooltip');
            return {
              tagged: tt.classList.contains('palette-themes-overlay-surface'),
              display: getComputedStyle(tt).display,
              bg: getComputedStyle(tt).backgroundColor,
            };
            """
        )
        self.assertEqual(state["display"], "block")
        self.assertTrue(state["tagged"])
        self.assertEqual(state["bg"], "rgb(0, 0, 0)")

    def surface_tagged(self, element_id):
        return self.driver.execute_script(
            "return document.getElementById(arguments[0]).classList.contains('palette-themes-overlay-surface')",
            element_id,
        )

    def test_hover_tooltip_is_painted_on_large_displays(self):
        """A tooltip has a fixed pixel size, so on a large display it is well
        under the relative floor and usually misses the sample lattice."""
        original = self.driver.get_window_size()
        self.addCleanup(self.driver.set_window_size, original["width"], original["height"])
        self.driver.set_window_size(2560, 1440)
        for index in range(5):
            with self.subTest(slot=index):
                self.open_tooltip_fixture()
                slot = self.driver.find_elements(By.CSS_SELECTOR, "#slot-grid .slot")[index]
                ActionChains(self.driver).move_to_element(slot).perform()
                WebDriverWait(self.driver, 4).until(lambda _driver: self.surface_tagged("hover-tooltip"))
                share = self.driver.execute_script(
                    """
                    const rect = document.getElementById('hover-tooltip').getBoundingClientRect();
                    return rect.width * rect.height / (innerWidth * innerHeight);
                    """
                )
                self.assertLess(share, 0.02)

    def test_faded_and_parked_tooltips_keep_their_backing(self):
        for kind in ("fade", "parked"):
            with self.subTest(kind=kind):
                self.open_tooltip_fixture()
                slot = self.driver.find_element(By.ID, f"{kind}-slot")
                ActionChains(self.driver).move_to_element(slot).perform()
                WebDriverWait(self.driver, 4).until(lambda _driver: self.surface_tagged(f"{kind}-tooltip"))
                away = self.driver.find_element(By.CSS_SELECTOR, ".content-lines p")
                ActionChains(self.driver).move_to_element(away).perform()
                time.sleep(1.5)
                self.assertTrue(self.surface_tagged(f"{kind}-tooltip"))

    def test_card_with_display_contents_children_is_painted(self):
        self.open_tooltip_fixture()
        slot = self.driver.find_element(By.ID, "contents-slot")
        ActionChains(self.driver).move_to_element(slot).perform()
        WebDriverWait(self.driver, 4).until(lambda _driver: self.surface_tagged("contents-tooltip"))
        background = self.driver.execute_script(
            "return getComputedStyle(document.getElementById('contents-tooltip')).backgroundColor"
        )
        self.assertEqual(background, "rgb(0, 0, 0)")

    def open_picture_case(self, case):
        self.driver.get("about:blank")
        self.driver.get(self.fixture_url(f"picture-chrome.html#{case}"))
        self.wait_for_activation()
        time.sleep(1.5)

    def test_click_layer_over_a_photo_is_not_painted(self):
        self.open_picture_case("photo")
        self.assertFalse(self.surface_tagged("photo-chrome"))

    def test_click_layer_over_a_video_in_a_modal_viewer_is_not_painted(self):
        self.open_picture_case("viewer")
        self.assertFalse(self.surface_tagged("viewer-chrome"))

    def test_full_screen_layer_over_wallpaper_and_text_is_painted(self):
        self.open_picture_case("wallpaper")
        self.assertTrue(self.surface_tagged("search-layer"))

    def test_row_hover_highlights_data_tables_only(self):
        self.driver.get(self.fixture_url("tables.html"))
        self.wait_for_activation()
        background = "return getComputedStyle(document.getElementById(arguments[0])).backgroundColor"
        before = self.driver.execute_script(background, "layout-row")
        ActionChains(self.driver).move_to_element(self.driver.find_element(By.ID, "layout-text")).perform()
        self.assertTrue(self.driver.execute_script("return document.getElementById('layout-row').matches(':hover')"))
        self.assertEqual(self.driver.execute_script(background, "layout-row"), before)
        ActionChains(self.driver).move_to_element(self.driver.find_element(By.ID, "data-row")).perform()
        self.assertEqual(self.driver.execute_script(background, "data-row"), "rgb(30, 30, 30)")
        self.assertEqual(self.driver.execute_script(background, "layout-row"), before)

    def test_overlay_fix_can_be_disabled(self):
        self.set_extension_storage({"overlayFix": False})
        self.open_overlay_fixture()
        self.driver.execute_script("document.getElementById('open-overlay-button').click()")
        time.sleep(1.2)
        result = self.driver.execute_script(
            """
            return {
              tagged: document.getElementById('search-overlay').classList.contains('palette-themes-overlay-surface'),
              bg: getComputedStyle(document.getElementById('search-overlay')).backgroundColor,
            };
            """
        )
        self.assertFalse(result["tagged"])
        self.assertIn(result["bg"], {"transparent", "rgba(0, 0, 0, 0)"})

    def test_overlay_scan_protects_media_covering_layers(self):
        self.open_overlay_fixture()
        self.driver.execute_script(
            """
            const video = document.createElement('video');
            video.id = 'big-video';
            video.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:50;';
            document.body.append(video);
            const overlay = document.createElement('div');
            overlay.id = 'media-cover-overlay';
            overlay.textContent = 'Video title and playback controls overlay text';
            overlay.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:60;color:#111111;';
            document.body.append(overlay);
            """
        )
        time.sleep(1.5)
        tagged = self.driver.execute_script(
            "return document.getElementById('media-cover-overlay').classList.contains('palette-themes-overlay-surface')"
        )
        self.assertFalse(tagged)

    def test_overlay_scan_paints_scrim_backed_modal_over_media(self):
        self.driver.get(self.fixture_url("overlay-media-modal.html"))
        WebDriverWait(self.driver, 10).until(
            lambda driver: driver.execute_script("return document.readyState === 'complete'")
        )
        self.wait_for_activation()
        self.driver.execute_script("document.getElementById('open-modal').click()")
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.getElementById('modal-panel').classList.contains('palette-themes-overlay-surface')"
            )
        )
        self.assertEqual(
            self.driver.execute_script(
                "return getComputedStyle(document.getElementById('modal-panel')).backgroundColor"
            ),
            "rgb(0, 0, 0)",
        )
        scrim_tagged = self.driver.execute_script(
            "return document.getElementById('modal-scrim').classList.contains('palette-themes-overlay-surface')"
        )
        self.assertFalse(scrim_tagged)

    def test_overlay_scan_protects_unscrimped_panels_over_media(self):
        self.driver.get(self.fixture_url("overlay-media-modal.html"))
        WebDriverWait(self.driver, 10).until(
            lambda driver: driver.execute_script("return document.readyState === 'complete'")
        )
        self.wait_for_activation()
        self.driver.execute_script("document.getElementById('open-bare').click()")
        time.sleep(1.5)
        tagged = self.driver.execute_script(
            "return document.getElementById('bare-panel').classList.contains('palette-themes-overlay-surface')"
        )
        self.assertFalse(tagged)

    def test_occlusion_tier_paints_only_content_occluding_layers(self):
        self.open_overlay_fixture()
        self.driver.execute_script(
            """
            document.getElementById('small-popup').classList.add('overlay-open');
            document.getElementById('idle-popup').classList.add('overlay-open');
            """
        )
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.getElementById('small-popup').classList.contains('palette-themes-overlay-surface')"
            )
        )
        result = self.driver.execute_script(
            """
            return {
              smallBg: getComputedStyle(document.getElementById('small-popup')).backgroundColor,
              idleTagged: document.getElementById('idle-popup').classList.contains('palette-themes-overlay-surface'),
              idleBg: getComputedStyle(document.getElementById('idle-popup')).backgroundColor,
            };
            """
        )
        # The small popup floats over independent result lines: backing is what
        # separates overlapping text, so the occlusion tier paints it even
        # though it is below the large-layer coverage threshold.
        self.assertEqual(result["smallBg"], "rgb(0, 0, 0)")
        # The twin over genuinely empty space occludes nothing: painting it
        # would be noise, so it stays transparent.
        self.assertFalse(result["idleTagged"])
        self.assertIn(result["idleBg"], {"transparent", "rgba(0, 0, 0, 0)"})

    def test_small_layer_over_empty_space_stays_transparent(self):
        self.open_overlay_fixture()
        self.driver.execute_script(
            """
            const layer = document.createElement('div');
            layer.id = 'empty-region-layer';
            layer.textContent = 'Floating card with text content';
            layer.style.cssText = 'position:absolute;left:950px;top:430px;width:260px;height:150px;z-index:1002;color:#111111;background:transparent;';
            document.body.append(layer);
            """
        )
        time.sleep(1.5)
        tagged = self.driver.execute_script(
            "return document.getElementById('empty-region-layer').classList.contains('palette-themes-overlay-surface')"
        )
        self.assertFalse(tagged)

    def test_box_borders_ring_flattened_boxes_when_enabled(self):
        self.set_extension_storage({"boxBorders": True})
        self.driver.get(self.fixture_url("box-borders.html"))
        WebDriverWait(self.driver, 10).until(
            lambda driver: driver.execute_script("return document.readyState === 'complete'")
        )
        self.wait_for_activation()
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.getElementById('bubble-one').classList.contains('palette-themes-box-border')"
            )
        )
        result = self.driver.execute_script(
            """
            const cls = (id) => document.getElementById(id).classList.contains('palette-themes-box-border');
            return {
              one: cls('bubble-one'),
              two: cls('bubble-two'),
              plain: cls('plain-box'),
              backed: cls('backed-form'),
              ring: getComputedStyle(document.getElementById('bubble-one')).boxShadow,
              backing: getComputedStyle(document.getElementById('bubble-one')).backgroundColor,
            };
            """
        )
        self.assertTrue(result["one"])
        self.assertTrue(result["two"])
        self.assertFalse(result["plain"])
        self.assertFalse(result["backed"])
        self.assertNotIn(result["ring"], {"none", ""})
        # The ring replaces backing; the box itself must stay transparent.
        self.assertIn(result["backing"], {"transparent", "rgba(0, 0, 0, 0)"})

    def test_box_borders_default_off(self):
        self.driver.get(self.fixture_url("box-borders.html"))
        WebDriverWait(self.driver, 10).until(
            lambda driver: driver.execute_script("return document.readyState === 'complete'")
        )
        self.wait_for_activation()
        time.sleep(1.5)
        tagged = self.driver.execute_script(
            "return document.querySelectorAll('.palette-themes-box-border').length"
        )
        self.assertEqual(tagged, 0)

    def test_box_borders_per_site_override(self):
        self.set_extension_storage({"siteOverrides": {"127.0.0.1": {"boxBorders": True}}})
        self.driver.get(self.fixture_url("box-borders.html"))
        WebDriverWait(self.driver, 10).until(
            lambda driver: driver.execute_script("return document.readyState === 'complete'")
        )
        self.wait_for_activation()
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.getElementById('bubble-one').classList.contains('palette-themes-box-border')"
            )
        )

    def test_overlay_scan_ignores_hidden_media(self):
        self.driver.get(self.fixture_url("overlay-media-modal.html"))
        WebDriverWait(self.driver, 10).until(
            lambda driver: driver.execute_script("return document.readyState === 'complete'")
        )
        self.wait_for_activation()
        self.driver.execute_script(
            """
            document.getElementById('map-backdrop').style.visibility = 'hidden';
            document.getElementById('open-bare').click();
            """
        )
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.getElementById('bare-panel').classList.contains('palette-themes-overlay-surface')"
            )
        )

    def test_aria_hidden_closed_drawer_is_never_a_surface(self):
        self.open_overlay_fixture()
        time.sleep(1.0)
        drawer_bg = self.driver.execute_script(
            "return getComputedStyle(document.getElementById('closed-drawer')).backgroundColor"
        )
        self.assertIn(drawer_bg, {"transparent", "rgba(0, 0, 0, 0)"})

    def test_drawer_becomes_surface_when_aria_hidden_removed(self):
        self.open_overlay_fixture()
        self.driver.execute_script("document.getElementById('open-drawer-button').click()")
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return getComputedStyle(document.getElementById('closed-drawer')).backgroundColor === 'rgb(13, 13, 13)'"
            )
        )

    def open_shell_fixture(self):
        self.driver.get(self.fixture_url("overlay-shell.html"))
        WebDriverWait(self.driver, 10).until(
            lambda driver: driver.execute_script("return document.readyState === 'complete'")
        )
        self.wait_for_activation()

    def test_positioning_shell_is_never_painted(self):
        self.open_shell_fixture()
        time.sleep(1.5)
        shell = self.driver.execute_script(
            """
            return {
              tagged: document.getElementById('consent-shell').classList.contains('palette-themes-overlay-surface'),
              bg: getComputedStyle(document.getElementById('consent-shell')).backgroundColor,
            };
            """
        )
        self.assertFalse(shell["tagged"])
        self.assertIn(shell["bg"], {"transparent", "rgba(0, 0, 0, 0)"})

    def test_small_card_over_large_player_is_painted(self):
        self.open_shell_fixture()
        self.driver.execute_script("document.getElementById('open-offline').click()")
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.getElementById('offline-card').classList.contains('palette-themes-overlay-surface')"
            )
        )

    def test_endscreen_covering_player_is_still_protected(self):
        self.open_shell_fixture()
        self.driver.execute_script("document.getElementById('open-endscreen').click()")
        time.sleep(1.5)
        tagged = self.driver.execute_script(
            "return document.getElementById('endscreen').classList.contains('palette-themes-overlay-surface')"
        )
        self.assertFalse(tagged)

    def test_medium_banner_is_painted(self):
        self.open_shell_fixture()
        self.driver.execute_script("document.getElementById('open-banner').click()")
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.getElementById('medium-banner').classList.contains('palette-themes-overlay-surface')"
            )
        )

    def test_inline_style_overlay_is_caught_by_interaction_scan(self):
        self.open_overlay_fixture()
        self.driver.execute_script("document.getElementById('open-overlay-inline-style').click()")
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.getElementById('search-overlay').classList.contains('palette-themes-overlay-surface')"
            )
        )
        self.assertEqual(
            self.driver.execute_script(
                "return getComputedStyle(document.getElementById('search-overlay')).backgroundColor"
            ),
            "rgb(0, 0, 0)",
        )

    def test_reading_surfaces_use_base_background(self):
        self.open_fixture()
        chapter_bg = self.driver.execute_script(
            "return getComputedStyle(document.getElementById('chapter-text')).backgroundColor"
        )
        self.assertEqual(chapter_bg, "rgb(0, 0, 0)")
        nested_bg = self.driver.execute_script(
            "return getComputedStyle(document.getElementById('nested-quote')).backgroundColor"
        )
        self.assertEqual(nested_bg, "rgb(0, 0, 0)")
        article_bg = self.driver.execute_script(
            "return getComputedStyle(document.getElementById('article-card')).backgroundColor"
        )
        self.assertEqual(article_bg, "rgb(0, 0, 0)")
        # Embedded objects keep the panel elevation.
        table_bg = self.driver.execute_script(
            "return getComputedStyle(document.querySelector('table')).backgroundColor"
        )
        self.assertEqual(table_bg, "rgb(13, 13, 13)")

    def test_per_site_override_disables_overlay_fix(self):
        self.set_extension_storage({"siteOverrides": {"127.0.0.1": {"overlayFix": False}}})
        self.open_overlay_fixture()
        self.driver.execute_script("document.getElementById('open-overlay-button').click()")
        time.sleep(1.2)
        tagged = self.driver.execute_script(
            "return document.getElementById('search-overlay').classList.contains('palette-themes-overlay-surface')"
        )
        self.assertFalse(tagged)

    def test_per_site_override_for_other_host_does_not_apply(self):
        self.set_extension_storage({"siteOverrides": {"example.com": {"overlayFix": False}}})
        self.open_overlay_fixture()
        self.driver.execute_script("document.getElementById('open-overlay-button').click()")
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.getElementById('search-overlay').classList.contains('palette-themes-overlay-surface')"
            )
        )

    def test_per_site_override_enables_strip_backgrounds(self):
        self.set_extension_storage({"siteOverrides": {"127.0.0.1": {"stripBackgroundImages": True}}})
        self.open_fixture()
        self.wait_for_activation()
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return getComputedStyle(document.getElementById('css-image')).backgroundImage === 'none'"
            )
        )

    def test_per_site_override_disables_media_backdrop(self):
        self.set_extension_storage({"siteOverrides": {"127.0.0.1": {"mediaBackdrop": False}}})
        self.open_fixture()
        self.wait_for_activation()
        active = self.driver.execute_script(
            "return document.documentElement.hasAttribute('data-palette-themes-media-backdrop')"
        )
        self.assertFalse(active)

    def test_media_overlap_fix_off_by_default(self):
        self.open_media_overlap_fixture()
        time.sleep(1.2)
        tagged = self.driver.execute_script(
            "return document.getElementById('detail-column').classList.contains('palette-themes-media-overlap-surface')"
        )
        self.assertFalse(tagged)
        column_bg = self.driver.execute_script(
            "return getComputedStyle(document.getElementById('detail-column')).backgroundColor"
        )
        self.assertIn(column_bg, {"transparent", "rgba(0, 0, 0, 0)"})

    def test_media_overlap_fix_surfaces_content_over_canvas_backdrop(self):
        self.set_extension_storage({"mediaOverlapFix": True})
        self.open_media_overlap_fixture()
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.getElementById('detail-column').classList.contains('palette-themes-media-overlap-surface')"
            )
        )
        column_bg = self.driver.execute_script(
            "return getComputedStyle(document.getElementById('detail-column')).backgroundColor"
        )
        self.assertEqual(column_bg, "rgb(0, 0, 0)")

    def test_media_overlap_fix_can_be_enabled_per_site(self):
        self.set_extension_storage({"siteOverrides": {"127.0.0.1": {"mediaOverlapFix": True}}})
        self.open_media_overlap_fixture()
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.getElementById('detail-column').classList.contains('palette-themes-media-overlap-surface')"
            )
        )

    def test_media_overlap_fix_never_covers_videos(self):
        self.set_extension_storage({"mediaOverlapFix": True})
        self.driver.get(self.fixture_url("video-overlap.html"))
        WebDriverWait(self.driver, 10).until(
            lambda driver: driver.execute_script("return document.readyState === 'complete'")
        )
        self.wait_for_activation()
        time.sleep(1.5)
        tagged = self.driver.execute_script(
            "return document.getElementById('video-caption-content').classList.contains('palette-themes-media-overlap-surface')"
        )
        self.assertFalse(tagged)

    def test_media_overlap_fix_never_tags_media_internal_layers(self):
        self.set_extension_storage({"mediaOverlapFix": True})
        self.open_media_overlap_fixture()
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.getElementById('detail-column').classList.contains('palette-themes-media-overlap-surface')"
            )
        )
        time.sleep(1.0)
        internal_tagged = self.driver.execute_script(
            "return document.getElementById('map-internal-overlay').classList.contains('palette-themes-media-overlap-surface')"
        )
        self.assertFalse(internal_tagged)

    def test_floating_role_surfaces_receive_panel_background(self):
        self.open_overlay_fixture()
        panel_bg = self.driver.execute_script(
            "return getComputedStyle(document.getElementById('role-listbox-panel')).backgroundColor"
        )
        self.assertEqual(panel_bg, "rgb(13, 13, 13)")

    def test_global_disable_leaves_page_unthemed(self):
        self.set_extension_storage({"enabled": False})
        self.open_fixture()
        time.sleep(0.8)
        result = self.driver.execute_script(
            """
            return {
              active: document.documentElement.hasAttribute('data-palette-themes-active'),
              bodyBg: getComputedStyle(document.body).backgroundColor,
              bodyColor: getComputedStyle(document.body).color,
            };
            """
        )
        self.assertFalse(result["active"])
        self.assertEqual(result["bodyBg"], "rgb(255, 255, 255)")
        self.assertEqual(result["bodyColor"], "rgb(17, 17, 17)")

    def test_excluded_host_leaves_page_unthemed(self):
        self.set_extension_storage({"excludedHosts": ["127.0.0.1"]})
        self.open_fixture()
        time.sleep(0.8)
        result = self.driver.execute_script(
            """
            return {
              active: document.documentElement.hasAttribute('data-palette-themes-active'),
              bodyBg: getComputedStyle(document.body).backgroundColor,
              bodyColor: getComputedStyle(document.body).color,
            };
            """
        )
        self.assertFalse(result["active"])
        self.assertEqual(result["bodyBg"], "rgb(255, 255, 255)")
        self.assertEqual(result["bodyColor"], "rgb(17, 17, 17)")

    def test_custom_theme_normalizes_three_digit_hex_and_applies(self):
        result = self.run_extension_async(
            """
            const base = PaletteThemes.BUILTIN_THEMES['true-black'].colors;
            const colors = { ...base, bg: '#abc', fg: '#123' };
            const id = 'custom:browser-test-theme';
            const customThemes = {};
            customThemes[id] = { id, name: 'Browser Test Theme', builtin: false, colors };
            await browser.storage.local.set({ customThemes, selectedThemeId: id });
            return true;
            """
        )
        self.assert_extension_result(result)
        self.open_fixture()
        self.wait_for_activation()
        styles = self.driver.execute_script(
            """
            return {
              bgVariable: document.documentElement.style.getPropertyValue('--pt-bg'),
              fgVariable: document.documentElement.style.getPropertyValue('--pt-fg'),
              bodyBg: getComputedStyle(document.body).backgroundColor,
              bodyColor: getComputedStyle(document.body).color,
            };
            """
        )
        self.assertEqual(styles["bgVariable"], "#aabbcc")
        self.assertEqual(styles["fgVariable"], "#112233")
        self.assertEqual(styles["bodyBg"], "rgb(170, 187, 204)")
        self.assertEqual(styles["bodyColor"], "rgb(17, 34, 51)")

    def test_options_editor_saves_custom_theme_and_popup_lists_it(self):
        self.open_extension_page("src/options/options.html")
        WebDriverWait(self.driver, 8).until(
            lambda driver: len(driver.find_elements(By.CSS_SELECTOR, ".color-row")) == 15
        )

        name_input = self.driver.find_element(By.ID, "themeName")
        name_input.clear()
        name_input.send_keys("Selenium Workflow Theme")

        self.driver.execute_script(
            """
            const picker = document.getElementById('color-bg');
            picker.value = '#010203';
            picker.dispatchEvent(new Event('input', { bubbles: true }));

            const fgHex = document.getElementById('hex-fg');
            fgHex.value = '#abc';
            fgHex.dispatchEvent(new Event('input', { bubbles: true }));
            fgHex.dispatchEvent(new Event('change', { bubbles: true }));
            """
        )
        self.assertEqual(
            self.driver.find_element(By.ID, "hex-bg").get_attribute("value"),
            "#010203",
        )
        self.assertEqual(
            self.driver.find_element(By.ID, "hex-fg").get_attribute("value"),
            "#aabbcc",
        )

        self.driver.find_element(By.ID, "saveAsNew").click()
        WebDriverWait(self.driver, 8).until(
            lambda driver: "Saved" in driver.find_element(By.ID, "editorStatus").text
        )

        stored = self.run_extension_async(
            "return await browser.storage.local.get(['customThemes', 'selectedThemeId']);"
        )
        self.assert_extension_result(stored)
        payload = stored["result"]
        theme_id = payload["selectedThemeId"]
        self.assertTrue(theme_id.startswith("custom:"))
        theme = payload["customThemes"][theme_id]
        self.assertEqual(theme["name"], "Selenium Workflow Theme")
        self.assertEqual(theme["colors"]["bg"], "#010203")
        self.assertEqual(theme["colors"]["fg"], "#aabbcc")

        self.open_extension_page("src/popup/popup.html")
        WebDriverWait(self.driver, 8).until(
            lambda driver: "Selenium Workflow Theme" in driver.find_element(By.ID, "themeSelect").text
        )
        self.assertEqual(
            self.driver.find_element(By.ID, "themeSelect").get_attribute("value"),
            theme_id,
        )

    def test_builtin_palettes_keep_core_text_combinations_readable(self):
        result = self.run_extension_async(
            """
            return Object.fromEntries(Object.entries(PaletteThemes.BUILTIN_THEMES).map(([key, theme]) => [
              key,
              PaletteThemes.paletteCompletenessReport(theme).ratios,
            ]));
            """
        )
        self.assert_extension_result(result)
        self.assertEqual(len(result["result"]), 6)
        for theme_key, ratios in result["result"].items():
            for ratio_name, ratio in ratios.items():
                self.assertGreaterEqual(
                    ratio,
                    4.5,
                    f"{theme_key}:{ratio_name} was {ratio:.2f}:1",
                )

    def test_host_matching_parent_domain_semantics(self):
        result = self.run_extension_async(
            """
            return {
              exact: PaletteThemes.hostMatches('example.com', 'example.com'),
              child: PaletteThemes.hostMatches('www.example.com', 'example.com'),
              sibling: PaletteThemes.hostMatches('other.example.com', 'mail.example.com'),
              unrelated: PaletteThemes.hostMatches('example.org', 'example.com'),
              invalid: PaletteThemes.hostMatches('not a host', 'example.com'),
              pastedUrl: PaletteThemes.normalizeHost('https://www.example.com:8443/path?q=1'),
              trailingDot: PaletteThemes.normalizeHost('example.com.'),
            };
            """
        )
        self.assert_extension_result(result)
        self.assertEqual(
            result["result"],
            {
                "exact": True,
                "child": True,
                "sibling": False,
                "unrelated": False,
                "invalid": False,
                "pastedUrl": "www.example.com",
                "trailingDot": "example.com",
            },
        )

    def test_storage_changes_apply_live_without_reload(self):
        self.open_fixture()
        self.wait_for_activation()
        self.assertEqual(
            self.driver.execute_script("return getComputedStyle(document.body).backgroundColor"),
            "rgb(0, 0, 0)",
        )

        original_window = self.driver.current_window_handle
        self.driver.switch_to.new_window("tab")
        try:
            self.set_extension_storage({
                "selectedThemeId": "builtin:sepia",
                "mediaBackdrop": False,
            })
        finally:
            self.driver.close()
            self.driver.switch_to.window(original_window)

        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.documentElement.style.getPropertyValue('--pt-bg') === '#f4ecd8'"
            )
        )
        result = self.driver.execute_script(
            """
            return {
              bodyBg: getComputedStyle(document.body).backgroundColor,
              bodyColor: getComputedStyle(document.body).color,
              backdrop: document.documentElement.hasAttribute('data-palette-themes-media-backdrop'),
            };
            """
        )
        self.assertEqual(result["bodyBg"], "rgb(244, 236, 216)")
        self.assertEqual(result["bodyColor"], "rgb(58, 46, 26)")
        self.assertFalse(result["backdrop"])

    def test_hydration_style_interference_is_repaired_without_storage_change(self):
        self.set_extension_storage({"selectedThemeId": "builtin:sepia"})
        self.open_fixture()
        self.wait_for_activation()
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.documentElement.style.getPropertyValue('--pt-bg') === '#f4ecd8'"
            )
        )
        self.driver.execute_script(
            """
            const root = document.documentElement;
            root.removeAttribute('data-palette-themes-active');
            root.removeAttribute('data-palette-themes-media-backdrop');
            const names = [];
            for (let index = 0; index < root.style.length; index += 1) {
              names.push(root.style.item(index));
            }
            for (const name of names) {
              if (name.startsWith('--pt-')) {
                root.style.removeProperty(name);
              }
            }
            """
        )
        self.assertFalse(
            self.driver.execute_script(
                "return document.documentElement.hasAttribute('data-palette-themes-active')"
            )
        )
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                """
                return document.documentElement.hasAttribute('data-palette-themes-active')
                  && document.documentElement.style.getPropertyValue('--pt-bg') === '#f4ecd8';
                """
            )
        )
        self.assertEqual(
            self.driver.execute_script("return getComputedStyle(document.body).backgroundColor"),
            "rgb(244, 236, 216)",
        )

    def test_iframes_are_themed_independently(self):
        self.open_fixture()
        self.wait_for_activation()
        frame = self.driver.find_element(By.ID, "test-frame")
        self.driver.switch_to.frame(frame)
        try:
            WebDriverWait(self.driver, 8).until(
                lambda driver: driver.execute_script(
                    "return document.documentElement.hasAttribute('data-palette-themes-active')"
                )
            )
            result = self.driver.execute_script(
                """
                return {
                  bodyBg: getComputedStyle(document.body).backgroundColor,
                  bodyColor: getComputedStyle(document.body).color,
                };
                """
            )
            self.assertEqual(result["bodyBg"], "rgb(0, 0, 0)")
            self.assertEqual(result["bodyColor"], "rgb(255, 255, 255)")
        finally:
            self.driver.switch_to.default_content()

    def test_options_and_popup_pages_render_without_build_steps(self):
        self.open_extension_page("src/options/options.html")
        WebDriverWait(self.driver, 8).until(
            lambda driver: len(driver.find_elements(By.CSS_SELECTOR, ".color-row")) == 15
        )
        self.assertEqual(len(self.driver.find_elements(By.CSS_SELECTOR, "input[type='color']")), 15)
        self.assertEqual(len(self.driver.find_elements(By.CSS_SELECTOR, ".color-row input[type='text']")), 15)
        self.assertTrue(self.driver.find_element(By.ID, "mediaBackdropToggle").is_selected())
        self.assertTrue(self.driver.find_element(By.ID, "maskIconFixToggle").is_selected())
        self.assertEqual(len(self.driver.find_elements(By.ID, "websiteAccessNotice")), 0)
        self.assertIn("True Black", self.driver.find_element(By.ID, "activeThemeSelect").text)

        self.open_extension_page("src/popup/popup.html")
        WebDriverWait(self.driver, 8).until(
            lambda driver: len(driver.find_elements(By.CSS_SELECTOR, "#themeSelect option")) >= 6
        )
        self.assertTrue(self.driver.find_element(By.ID, "enabledToggle").is_selected())
        self.assertTrue(self.driver.find_element(By.ID, "mediaBackdropToggle").is_selected())
        self.assertEqual(len(self.driver.find_elements(By.ID, "websiteAccessCard")), 0)
        self.assertIn("True Black", self.driver.find_element(By.ID, "themeSelect").text)


@unittest.skipIf(webdriver is None, "selenium is not installed")
class FirefoxPermissionIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        subprocess.run(
            ["python3", "tools/build_xpi.py"],
            cwd=ROOT,
            check=True,
            capture_output=True,
            text=True,
        )
        manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
        cls.xpi = (ROOT / "dist" / f"palette-themes-{manifest['version']}.xpi").resolve()

        handler = functools.partial(QuietFixtureHandler, directory=str(FIXTURE_ROOT))
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        cls.port = cls.server.server_address[1]
        cls.server_thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.server_thread.start()

        cls.internal_uuid = str(uuid.uuid4())
        options = Options()
        options.add_argument("-headless")
        options.set_preference(
            "extensions.webextensions.uuids",
            json.dumps({GECKO_ID: cls.internal_uuid}),
        )
        service = Service(service_args=["--allow-system-access"])
        cls.driver = webdriver.Firefox(options=options, service=service)
        cls.driver.install_web_extension(str(cls.xpi), permanent=False)

    @classmethod
    def tearDownClass(cls):
        if hasattr(cls, "driver"):
            cls.driver.quit()
        if hasattr(cls, "server"):
            cls.server.shutdown()
            cls.server.server_close()
            cls.server_thread.join(timeout=5)

    def extension_url(self, path):
        return f"moz-extension://{self.internal_uuid}/{path}"

    def open_extension_page(self, path):
        self.driver.get(self.extension_url(path))
        WebDriverWait(self.driver, 10).until(
            lambda driver: driver.execute_script("return document.readyState === 'complete'")
        )

    def run_extension_async(self, javascript):
        self.open_extension_page("src/options/options.html")
        return self.driver.execute_async_script(
            """
            const done = arguments[arguments.length - 1];
            (async () => {
              try {
                const result = await (async () => {
                  %s
                })();
                done({ ok: true, result: result === undefined ? null : result });
              } catch (error) {
                done({ ok: false, error: String(error && error.message ? error.message : error) });
              }
            })();
            """
            % javascript
        )

    def open_fixture(self, query=""):
        suffix = f"?{query}" if query else ""
        self.driver.get(f"http://127.0.0.1:{self.port}/index.html{suffix}")
        WebDriverWait(self.driver, 10).until(
            lambda driver: driver.execute_script("return document.readyState === 'complete'")
        )

    def test_mv2_content_scripts_do_not_depend_on_optional_host_grants(self):
        permissions = self.run_extension_async("return await browser.permissions.getAll();")
        self.assertTrue(permissions.get("ok"), permissions.get("error"))
        self.assertEqual(sorted(permissions["result"]["permissions"]), ["activeTab", "storage"])
        self.assertNotIn("http://*/*", permissions["result"]["origins"])
        self.assertNotIn("https://*/*", permissions["result"]["origins"])

        self.open_fixture()
        WebDriverWait(self.driver, 8).until(
            lambda driver: driver.execute_script(
                "return document.documentElement.hasAttribute('data-palette-themes-active')"
            )
        )

        self.open_extension_page("src/popup/popup.html")
        self.assertEqual(len(self.driver.find_elements(By.ID, "websiteAccessCard")), 0)
        self.open_extension_page("src/options/options.html")
        self.assertEqual(len(self.driver.find_elements(By.ID, "websiteAccessNotice")), 0)


if __name__ == "__main__":
    unittest.main()
