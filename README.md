# TrollSpeed for Jinsb

Jinsb external source for a SpringBoard-resident network-speed HUD. This is a source package, not an IPA.

## Install

Host the contents of this directory on HTTPS (GitHub Pages works), then add the site root in Jinsb's Sources screen. Enable TrollSpeed and inject it. Disable Jinsb NetHUD while testing to avoid duplicate indicators.

The `source-template/` directory is the canonical input for Jinsb's current `tools/make_source.py`; the root `repo.json` and `packages/` directory are its generated GitHub Pages output.

## Validation

The package was generated with the current Jinsb `tools/make_source.py`. JSON parsing, JavaScript syntax, generated package layout, and SHA-256 manifest consistency pass locally. Device-side SpringBoard behavior and iOS 27 view-class compatibility still require testing on a real device.

## Feature status

Implemented: live upload/download rates, bytes/bits units, incoming-only mode, arrows/triangles, font sizing, alignment, offsets, light/dark pill styling, refresh interval, landscape visibility, preference updates, and enable/disable handling.

Not exposed: FPS mode, drag/tap interaction, and screenshot exclusion. Those require native APIs not exposed by the verified Jinsb source API, so no non-functional toggles are included.
