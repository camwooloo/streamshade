<div align="center">

<img src="extension/icons/mark.svg" width="88" height="88" alt="Streamshade icon">

# streamshade.

### A little less noise. A lot more live.

A thoughtfully designed Twitch companion for Chrome.<br>
Alternative streams during ads, a calmer interface, and the little extras that make it yours.

[![Release](https://img.shields.io/github/v/release/camwooloo/streamshade?style=flat-square&color=b9f6cf&label=download)](https://github.com/camwooloo/streamshade/releases/latest)
![Manifest V3](https://img.shields.io/badge/Chrome-Manifest_V3-b9f6cf?style=flat-square)
[![License: MIT](https://img.shields.io/badge/license-MIT-b9f6cf?style=flat-square)](LICENSE)
![No analytics](https://img.shields.io/badge/analytics-none-b9f6cf?style=flat-square)

**[Download the extension](https://github.com/camwooloo/streamshade/releases/latest)** · **[Install guide](#install-in-chrome)** · **[Report an issue](https://github.com/camwooloo/streamshade/issues)**

<img src="docs/images/settings.png" width="1100" alt="Streamshade settings: Smart quality, playback controls, and a mint-green interface on a charcoal background">

</div>

> **Version 1.0** — Ready to load unpacked. Chrome Web Store installation is not available yet. Clean replacement streams depend on Twitch; higher resolution and ad-free playback are not guaranteed.

## Stay with the stream

Streamshade adapts the locally bundled **VAFT** engine from [TwitchAdSolutions](https://github.com/Helli24/TwitchAdSolutions) (a maintained fork of the archived pixeltris project) for Manifest V3. Choose how it handles an ad break, then fine-tune the rest of Twitch from one place.

| Playback mode | What it does |
| :--- | :--- |
| **Smart quality** · default | Tries clean streams at your current resolution before stepping down. Tries site, popout, mobile and embed alternatives, requested as a signed-out viewer, with autoplay (360p) as a last resort. |
| **Low-bandwidth** | Prefers a near-360p alternative during the break. Your normal quality returns afterwards. |
| **Mute ads** | Leaves normal ad playback in place and temporarily silences the video. |

When no clean backup is available, the default fallback mutes the ad. You can turn that fallback off to wait for a clean stream instead; playback may pause. There is no external proxy and no blocker script downloaded at runtime.

## Your Twitch, a little tidier

| Area | Included controls |
| :--- | :--- |
| **Everyday extras** | Automatically claim earned Twitch Drops and available channel-point bonuses; show a small player-status notice. |
| **Chat** | Alternating message backgrounds, hidden scrollbar, chat on the left, and deleted-message styles. |
| **Channel sidebar** | Hover to expand; hide Stories, Viewers Also Watch, suggested live channels, and recommended categories individually. |
| **Less promotion** | Hide Bits buying, the Prime crown, and Turbo promotions, including **Try 1-Month Ad-Free**. |
| **Browsing** | Stream-preview uptime and an option to pause featured front-page autoplay. |
| **New home page (experimental, off by default)** | Replace the Twitch front page with your own channels: live favourites on a wall, followed channels in sidebar order, a schedule with a Just started filter, drops with your progress and 24/7 channels first, and top categories. Choose Wall, Shelves or Compact, the tile count and each section; Twitch recommendations come back only if you switch them on. Watch together opens up to four channels side by side with one chat. Has its own guide page. |
| **Appearance menu** | A palette button in Twitch's top bar opens a menu with a live preview: OLED pitch black, Graphite, Midnight, Plum, Forest, Espresso or your own dark background; an accent colour for buttons, links and highlights (nine presets or any colour); and Twitch's logo, Streamshade's or your own image in the corner. The same choices are in the toolbar popup. |
| **Player** | Preferred quality, catch up to live, error recovery, rewind, screenshot, sleep timer, picture-in-picture, stats overlay, a movable and resizable mini player, per-channel volume, volume levelling, scroll volume and extra hotkeys. |
| **Channels & drops** | Don't follow raids, stop offline autoplay, channel in the tab title, and keep earning drops by switching to another stream in the same category. |
| **Chat filters** | Highlight mentions and words; hide words, users, bots, badges, pins, predictions, Bits and cheering; timestamps, text size, readable names and private notes. |
| **Videos** | Resume where you left off, speeds up to 4×, and hide lengths to avoid spoilers. |
| **Favourites alerts** | Optional go-live desktop notifications and a live count on the toolbar icon. |
| **Backup & sync** | Sync settings through your Chrome profile, or export and import them as a file. |
| **First-run setup** | Seven steps covering every playback, extras, chat, sidebar, and browsing preference, with a review before saving. |

Bonus claiming clicks the available bonus button, with Twitch's own claim request as a backup; it never spends points or redeems rewards. Drops claiming checks your Drops inventory every few minutes while a Twitch tab is open and claims drops you have fully earned, using the session Twitch's page already has. Drops that need a linked game account still need you to link it. Deleted-message styles can retain text received while enabled in the current tab, but cannot recover messages deleted before they arrived. 7TV emote rendering is not included.

## A quick switch. A space of your own.

<table>
<tr>
<td width="34%" valign="top">
<h3>Quick controls</h3>
<p>Change modes, toggle protection, and reach all settings from the toolbar.</p>
<img src="docs/images/popup.png" width="400" alt="Streamshade toolbar popup with playback modes and bonus-point controls">
</td>
<td width="66%" valign="top">
<h3>A warm welcome</h3>
<p>Choose your preferences on first install. Run setup again whenever you like.</p>
<img src="docs/images/onboarding.png" width="800" alt="Streamshade first-run welcome page with a Make it mine button">
</td>
</tr>
</table>

<details>
<summary><strong>See the complete settings page</strong></summary>
<br>
<img src="docs/images/settings-full.png" width="1100" alt="All Streamshade controls, including chat appearance, channel sidebar, browsing, and setup">
</details>

<details>
<summary><strong>See chat preferences during onboarding</strong></summary>
<br>
<img src="docs/images/onboarding-chat.png" width="900" alt="Onboarding chat step with alternating backgrounds, scrollbar, chat position, and deleted-message style">
</details>

Screenshots show the actual extension interface using test data, with no personal account information.

## Install in Chrome

**No build tools required.** Download the packaged release and load it once.

1. **[Download the latest release](https://github.com/camwooloo/streamshade/releases/latest).** Under **Assets**, choose `streamshade-1.1.0.zip`, not the automatic “Source code” download.
2. **Extract the ZIP** into a permanent folder, such as `Documents/Streamshade`.
3. Enter **`chrome://extensions`** in Chrome's address bar.
4. Enable **Developer mode** in the top-right corner.
5. Click **Load unpacked** and select the extracted folder that contains **`manifest.json`**.
6. Complete the welcome flow and **pin Streamshade** from Chrome's extensions menu.
7. Disable your previous **Twitch-specific** uBlock script or other Twitch ad blocker, then **reload Twitch**. General uBlock filtering can stay enabled.

Keep the extracted folder in place. Chrome remembers your installation across restarts. New installs default to Smart quality and hiding Turbo promotions; Drops claiming is on and bonus claiming is opt-in.

**Already installed?** Replace the files inside the same extension folder, click Streamshade's reload button at `chrome://extensions`, and reload Twitch. Existing preferences are preserved. Unpacked builds do not update automatically from GitHub.

**Need setup again?** Open **All settings → About & setup → Run setup again**.

[Detailed installation and troubleshooting →](INSTALL.md)

## Private by design

[Read the privacy policy →](store/PRIVACY.md)

- **Extension API permissions:** `storage` and `alarms`. Go-live alerts ask for `notifications` and `gql.twitch.tv` access only when you switch them on. Content scripts run on `www.twitch.tv`, `player.twitch.tv`, and `m.twitch.tv`.
- **Local preferences:** settings, favourite channels, setup completion, and aggregate counters stay in your browser.
- **No analytics, account, or external proxy.** Fonts, icons, and blocker logic are bundled.
- **Twitch requests stay with Twitch:** playback URLs, tokens, and existing session headers are processed in page/worker memory for playback. Optional uptime uses Twitch data and bounded Twitch API lookups.
- **Optional local lists:** per-channel volume, video resume positions and chatter notes are stored only if you turn those features on.
- **No persistent chat history.** Deleted-message text is held only in a bounded in-memory cache in the active tab.

The counters report detected ad breaks and observed bonus-button claims. They do not prove that every ad was blocked or measure the number of points awarded.

## What to expect

Twitch changes its player and interface regularly. Replacement streams can be unavailable, ads can get through, and playback can buffer. The current integration uses classic blob player workers; other worker shapes and new Twitch internals may need updates. Some sidebar label fallbacks currently recognize English only.

The automated suite covers playback fixtures, mode selection, settings, onboarding, and appearance controls. A live Twitch smoke check confirmed ordinary playback and several UI features. **A real ad break has not yet been verified in the live smoke test.** See the [validation notes](VALIDATION.md) for the exact scope.

A Chrome Web Store release is a separate step and requires review. The [publishing guide](store/PUBLISHING.md) explains the process; MV3 compatibility alone does not guarantee approval.

## Build & contribute

Use **Node.js 22 or newer**:

```sh
git clone https://github.com/camwooloo/streamshade.git
cd streamshade
npm ci
npm run build
npm test
```

Load **`dist/streamshade`** through Chrome's **Load unpacked** button.

```sh
# Browser integration tests
npx playwright install chromium
npm run test:browser

# Standalone interface preview
npm run preview
```

The preview runs at `http://127.0.0.1:4173` with separate preview preferences and no Twitch effects. On Windows, tests can use installed Edge by setting `STREAMSHADE_BROWSER` to its executable path.

| Path | Purpose |
| :--- | :--- |
| `extension/` | Manifest, playback integration, content features, and interface |
| `reference/vaft.js` | Pinned upstream VAFT source |
| `scripts/adapt-vaft.mjs` | Explicit, checked transformations for the MV3 integration |
| `tests/` | Unit tests and browser fixtures |
| `store/` | Chrome Web Store publishing guide and draft submission materials |

Found a problem? [Open an issue](https://github.com/camwooloo/streamshade/issues) with your browser and extension versions, mode, and steps to reproduce. Please remove private chat details, cookies, and tokens from logs or screenshots.

## Credits & license

Streamshade is [MIT licensed](LICENSE). Its playback engine adapts VAFT 68.24.2 from [Helli24/TwitchAdSolutions](https://github.com/Helli24/TwitchAdSolutions), a maintained fork of [ryanbr/TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions) and of the archived [pixeltris/TwitchAdSolutions](https://github.com/pixeltris/TwitchAdSolutions), with the upstream MIT license preserved. Manrope and DM Mono are bundled under the SIL Open Font License. See [third-party notices](THIRD_PARTY_NOTICES.md) for provenance and modifications.

Independent project. Not affiliated with or endorsed by Twitch, 7TV, or TwitchAdSolutions contributors.

<div align="center">
<br>
<sub>Less interruption. More stream.</sub>
</div>
