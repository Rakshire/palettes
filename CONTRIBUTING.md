# Contributing

This project is intentionally small, local-only, and dependency-light.

## Ground rules

- Do not add telemetry, analytics, donation links, AI-service calls, remote
  assets, or network requests.
- Do not add Dark Reader-style runtime inversion or image filtering.
- Do not remove page images or CSS background images by default.
- Do not add runtime element-colour analysis or general DOM walking. The
  masked-icon compatibility scan and the hit-test overlay occlusion scan are
  intentionally narrow, bounded, and user-disableable; do not broaden them
  without documenting the reasons in `DECISIONS.md` and adding
  performance/image-safety tests.
- Prefer declarative CSS and small amounts of JavaScript over frameworks or a
  build pipeline.
- Keep Firefox WebExtension compatibility as the first-class target.

## Development loop

1. Edit the plain files under `src/`.
2. Run static tests:

   ```sh
   python3 -m unittest tests.test_static -v
   ```

3. Build the development archive:

   ```sh
   python3 tools/build_xpi.py
   ```

4. Load `manifest.json` as a temporary add-on through `about:debugging`, or use
   the browser integration tests when Selenium is available.

## Documentation expectations

Update `DECISIONS.md` for significant choices and `FINDINGS.md` for discovered
browser/site behavior. Keep `STATUS.md` current enough that a fresh contributor
or agent can resume without reading the whole conversation history.
