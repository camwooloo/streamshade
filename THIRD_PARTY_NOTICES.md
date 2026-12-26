# Third-party notices

## TwitchAdSolutions / VAFT 68.24.2

Upstream: https://github.com/Helli24/TwitchAdSolutions, a maintained fork of https://github.com/ryanbr/TwitchAdSolutions, which continues https://github.com/pixeltris/TwitchAdSolutions (archived 2026-03-05).

Source: `vaft/vaft-ublock-origin.js` (VAFT 68.24.2, internal version 142) at repository commit `14537d11ef6c47e1527e1ac54057a5586ab8e30b`, retrieved 2026-12-27 and kept verbatim in `reference/vaft.js`. SHA-256: `af299bca1fe5f239ae39b4a61ef678fa23a405b4019043ab6ffe154d401358f9`. Distributed under the MIT License, copyright (c) 2020-present TwitchAdSolutions Contributors. The full license is included as `LICENSE-VAFT.txt` in the packaged extension and in `reference/LICENSE` in the source tree.

Streamshade modifies the upstream integration for Manifest V3, switches between fallback orders, adds configuration and status bridging, replaces runtime eval with an import of Twitch's originally requested blob worker, adds request guards, leaves other extensions' Worker prototypes untouched, removes page-exposed debugging helpers, the upstream player banner and the upstream update check, interpolates worker values as JSON literals, and omits localStorage overrides. The original contributors do not endorse this extension.

## Fonts

Manrope and DM Mono are distributed under the SIL Open Font License 1.1. The build includes their original license files in `fonts/LICENSE-manrope.txt` and `fonts/LICENSE-dm-mono.txt`. Fonts are bundled locally using the Fontsource npm packages.

## Original assets

The GitHub icon is bundled from Lucide 0.468.0 (`icons/github.svg`), distributed under the ISC license. The license is included at `extension/icons/LICENSE-lucide.txt` in source and `icons/LICENSE-lucide.txt` in the packaged extension. Source: https://github.com/lucide-icons/lucide/tree/0.468.0. Its SVG paths are also inlined in the shared GitHub link component.

7TV's public extension repository was consulted for feature behavior and compatibility selectors (commit `9225dc089759510ae100496a7adeb6db92bf8117`). Its implementation code is not bundled. Streamshade's appearance and uptime implementations are original; the 7TV repository is licensed Apache 2.0 plus Commons Clause, not the VAFT MIT license.

The Streamshade icon and interface artwork are original SVG/CSS assets created for this project. Twitch and 7TV names are used only to describe compatibility and future scope; their logos are not included.
