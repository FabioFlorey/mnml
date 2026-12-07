# Changelog

All subsequent implementation passes must update this file. The published
v1.0.0 baseline is immutable; unreleased changes do not imply release
approval.

## [Unreleased] — 2026-12-07

### Shared layout and Cards
- Generate browser and native launcher layout dimensions from one appearance
  contract. Align the Apps heading row, header targets and gutters with the
  primary app headings; retain responsive font scaling.
- Replace Card tilt interpolation with a bounded, damped spring (k=180,
  c=22), fixed substeps, a single animation frame, drag velocity and throw
  momentum. Catch and teardown reset motion; respect reduced motion.
- Add a brief printed-preview reveal, substrate-only sheen, reversible
  metadata face (double tap or accessible Flip action), and saved-card
  sharing where supported. Provide one rate-limited haptic on a completed
  intentional throw. Keep the actual code bitmap and its quiet zones intact.
- Resolve a saved-card single tap after a 240 ms double-tap window; explicit
  Enlarge and keyboard activation remain immediate. Scope dialog observers
  and use the current enlarge handler.

### Android runtime and architecture
- Introduce typed same-UID laptop start/status/approve/stop IPC. The isolated
  runtime owns the TLS listener and pairing state; the native foreground
  service owns Wi-Fi admission, fingerprint UI and an independent revocable
  runtime lease. Check the original network/address, certificate configuration
  and request identity; fail closed on lease loss.
- Keep the runtime alive while a laptop listener or its shutdown is active,
  even after the Activity's loopback HTTP lease drains.
- Extract NFC/mesh exchange, RSS playback, document-bound media picker and
  capture permissions, and sensor/instrument bridge responsibilities from
  MainActivity. Preserve route and lifecycle admission.
- Earlier unreleased work: extract runtime lease and launcher snapshot
  ownership, use bounded retirement backoff, and retain ordered state updates
  and native scheduling.

### RSS
- Earlier unreleased work: scope articles, counts, filters, refresh and mark
  read to the exact folder; use a one-line full-width title and remove the
  redundant play glyph.
- Use player-first video detail. Load the disposable native YouTube player
  or browser embed only after explicit Play, release it on lifecycle
  boundaries, and retain the external link fallback.
- Explicit Play remains the required behavior.

### Verification and release status
- Host Python: 176 tests, two optional skips; Java: 23 fixtures; JS: 16
  suites. Staged runtime smoke includes laptop listener/shutdown retirement
  admission. Browser: heading parity at three widths and 30 palette/page
  combinations; Codes, laptop parity, RSS folders and RSS media pass.
  A concurrent Codes browser-control timeout passed on standalone rerun.
- Physical phone disconnected for this pass. Keep the production variant
  embedded and the retirement pilot opt-in; actual paired-device acceptance
  and native look-and-feel testing remain mandatory before promotion.
- Rebuild production and pilot candidates locally; publish source changes
  without replacing the existing v1.0.0 release or tag.

## [1.0.0] — 2026-12-07

- Initial clean public baseline, including the Android application and
  shared browser apps, active build scripts, regression fixtures and current
  architecture/design contracts.
