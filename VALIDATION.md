# Validation

Validated on 2026-09-12. This file distinguishes automated fixtures from a live Twitch ad break.

## Results

Version 1.1.0: combines category sorting (PR 9), the home page update and full setup (PR 10), the movable mini player (PR 11), the appearance menu (PR 12), smoother loading (PR 13) and the steady sidebar with followed categories and live previews (PR 14). All 19 unit tests and the full browser suite pass on the combined build, including the popup exposing every preference, setup walking through every setting including a new Appearance step, followed categories respecting Hide viewer counts, and smoother loading running the sidebar's followed categories in the same frame as Twitch. Not verified on real Twitch: the whole redesigned home page layout, and the palette and Twitch Farmer buttons side by side.

Version 1.0.0: combines the 0.4.0 engine work, favourites and declutter options, the quality-of-life batch, Drops claiming and the experimental home page. All 18 unit tests and the full browser suite pass on the combined build, including checks that the popup exposes every preference and every home page layout option, Drops claiming against fixture inventory, and the Watch wall against mocked Twitch data. Not verified on real Twitch: ad breaks with the new engine, a real Drops claim, the home page's schedule, drops and category queries, raids, the player error screen and prediction banners.

Version 0.4.0: all 17 unit tests (14 engine tests driving the real worker fetch path against VAFT 68.24.2 from Helli24/TwitchAdSolutions) and the browser suite pass. New checks: ad stripping stays on whatever the mute setting, a stripped ad segment is answered with a blank clip, a break replaced by a clean backup never touches the sound, and in mute mode the mute follows a rebuilt player and Twitch's saved mute setting is restored. The browser check for untouched sound fails against 0.3.0. Real Twitch ad breaks are not yet verified.

Version 0.4.0: the browser suite adds fixtures for favourite channels, show-all followed, hidden viewer counts, Streamer Shouts, hype-train/gift/Bonus Round cards, gift notices, sponsored channels, the Turbo banner above chat and the Twitch Farmer button. These features were also checked on a signed-in live Twitch page by injecting the content scripts (favourites, star click without navigation, in-app navigation from a favourite, hover peek, Shouts, sponsored, Bonus Round ticker, gift notices, collapsed-sidebar gap). Hype-train sidebar labels were not live at the time, so that one is fixture-tested only.

Version 0.3.0: all 16 unit tests (13 engine tests now driving the real worker fetch path against VAFT v230) and the browser suite pass, including the blob-worker ad replacement, mute mode and protection-off fixtures. Real Twitch ad breaks are not yet verified.

Version 0.2.1: all 14 unit tests and the browser suite pass. Added checks that onboarding exposes every key in the settings schema, retains choices through Back, saves every section only on Finish, and displays GitHub links with Lucide SVGs. Settings navigation follows programmatic/manual scroll position in both directions, native section-link jumps, and the bottom of the page. Geometry checks confirm the sidebar navigation does not overlap its supporting text and fits short windows. The browser suite isolates onboarding choices from subsequent playback and appearance fixtures.

Version 0.2.0: **14 unit tests passed**, including first-install onboarding, migration without preference resets, and no repeated setup on updates. Browser regression tests passed for the screenshot's Turbo button, dynamically inserted Turbo buttons, preservation of unrelated navigation/chat text, and the full onboarding flow (back navigation, mobile layout, save/completion). UI screenshots were visually reviewed. The real user account's current Turbo DOM was not directly inspected; this fix is verified against its supplied label/button shape.

- `npm test`: **14 passed**. Covers settings validation, the upstream HLS parser, 1080p and 360p selection, clean fallback replacement, end-of-ad restoration, fallback order, mute-only pass-through, disabling, Request preservation, MV3 permission boundaries, and onboarding lifecycle.
- `npm run test:browser` with installed Microsoft Edge: **passed** against the actual unpacked extension. Covers Chrome storage persistence, popup/settings synchronization, 390px and 1440px layouts, the 600px popup height limit, classic blob Worker injection, a mocked ad-to-clean-stream flow, sound restoration, one-time bonus claiming, UI hiding without hiding followed channels, sidebar hover, left chat, uptime, deleted-message styling, front-page autoplay pausing using a real canvas MediaStream, and reverting changes when disabled. No uncaught page errors in the suite.
- Read-only, logged-out live Twitch smoke check: a real stream played with `readyState=4` and advancing playback time. Sidebar hover expanded/collapsed successfully; the Prime crown was hidden; eight real stream-card uptime badges appeared. Left-chat layout switched Twitch's current three-column flex layout and retained playing video.
- **No real ad break occurred during the live smoke check.** No claim is made that real pre-rolls or mid-rolls were successfully blocked. Authenticated rewards, every moderation event shape, HEVC recovery, alternate Twitch layouts, and Chrome Web Store approval remain unverified.
- Downloaded Playwright Chromium failed to launch on this Windows host with a side-by-side assembly error. Installed branded Chrome did not load the extension through command-line flags. Automated extension checks therefore ran in installed Edge's Chromium engine; the user must still load the build into their normal Chrome via Developer mode.

Evidence: `artifacts/browser-results.json`, `artifacts/live-smoke.json`, and UI screenshots in `artifacts/`. `scripts/live-smoke.mjs` is an optional live inspection command; ordinary tests use fixtures and do not contact a real Twitch channel.

## Manual live acceptance

1. Disable the old Twitch uBlock script and other Twitch blockers; load Streamshade unpacked; reload Twitch.
2. Open a live channel at a chosen quality. During a real pre-roll and mid-roll, record whether Smart quality replaces the ad and which resolution the player actually displays.
3. Confirm the original quality, mute state, volume, and playback resume after the ad. Check AVC and, if available, HEVC streams separately.
4. Try Low-bandwidth and Mute ads separately with a reload between each. Test unavailable backups, paused playback, a muted stream, and manually unmuting during an ad.
5. Opt into bonus claiming. Confirm a real bonus increases Twitch's channel-point balance exactly once. Check navigation between channels and multiple tabs.
6. Check the Chrome extension error list and player console for CSP or worker failures.

Passing synthetic tests does not verify actual Twitch ad blocking or Chrome Web Store approval.
