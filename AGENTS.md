# Palette Themes — project notes for agents

This is the independent Firefox WebExtension project. Read `SPEC.md`,
`STATUS.md`, `DECISIONS.md`, `FINDINGS.md`, and `TESTING.md` before substantial
work; those files are the detailed project memory.

## Commands

- Static tests: `python3 -m unittest tests.test_static -v`
- Browser tests: `.venv/bin/python -m unittest tests.test_browser_integration -v`
  after `.venv/bin/pip install -r requirements-dev.txt`
- Build XPI: `python3 tools/build_xpi.py` (output in `dist/`)

## Invariants

- Fully standalone/local-only: no network calls, telemetry, analytics, donation
  links, remote assets, or AI features in the shipped extension.
- Not a Dark Reader clone: no runtime colour inversion/analysis, no image
  filters, and no persistent background worker.
- Images must remain readable; do not blank/invert/filter images or CSS
  backgrounds indiscriminately.
- Plain WebExtensions HTML/CSS/JavaScript; no required development build step.
- Target Firefox and Firefox for Android 144+ using Manifest V2.

## Session isolation

This is a standalone top-level project. Do not use or inherit any other
project's `AGENTS.md`/`DECISIONS.md` for ordinary work here; the extension
itself is fully self-contained.
