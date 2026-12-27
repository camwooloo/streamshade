# Streamshade privacy policy

Streamshade is an independent, open-source Twitch companion published by camwooloo.

Publisher: **camwooloo**

Privacy and support contact: [Streamshade support](https://github.com/camwooloo/streamshade/issues). GitHub issues are public: do not post credentials, tokens, private conversations, or other sensitive information.

Applies to Streamshade version 1.1.0. Last updated: 27 December 2026.

## What Streamshade processes

Streamshade runs on supported Twitch pages to provide the features you enable. It processes Twitch playback playlists, stream URLs, playback tokens, and existing Twitch authorization/device/session headers to request alternative playback. Those values remain in page/worker memory and are sent only to Twitch's playback services as required for that feature. By default, alternative streams during an ad break are requested as a signed-out viewer: without your authorization, integrity or session headers, and with a separate random device identifier. On replay (VOD) pages, Twitch's client-side ad requests are blocked locally. Streamshade does not ask for your Twitch password.

Optional sidebar and chat clean-up features read the Twitch page you are viewing (for example, highlight types and the category behind a hype-train label) to decide what to hide. That information stays in page memory. The optional Twitch Farmer button is a plain link to camwooloo.com; nothing is sent unless you click it.

Optional sidebar live previews send the login of the channel you hover over to Twitch to fetch its title, category and start time, and play a muted Twitch player for it; followed categories in the sidebar and on the home page are read from Twitch with your existing Twitch session, the same way Twitch's own page does. These answers are cached briefly in page memory.

Optional uptime display reads visible stream-card metadata or requests stream start times from Twitch using the channel login. Channel identifiers and start times are cached temporarily in page memory.

This handling includes Twitch channel usernames, device/session identifiers, authentication information, current Twitch page and stream-resource URLs, website content, and network activity needed for the viewing features. No general browsing-history log, keystroke logger, location tracking, health-data feature, or financial-data feature is provided. Streamshade does not access your email or private-message inboxes.

Deleted-message display temporarily caches already-received chat text in the current tab. The cache is bounded and is not written to persistent storage. It cannot retrieve text deleted before the tab received it. Closing the tab discards this memory; disabling the feature clears its retained display/cache.

Automatic bonus claiming, when enabled, clicks the available Twitch channel-point bonus button. It does not purchase Bits, redeem rewards, or spend points.

## What is stored locally

The extension stores preferences, display choices (home page layout, where you left the mini player, background and accent colours, and a custom logo image if you upload one, shrunk to a small icon and never synced), the favourite channels you star (channel login, display name and Twitch avatar URL), first-run setup timestamps/completion, and aggregate counts of detected ad breaks and observed bonus claims in this browser's extension storage. It does not store chat messages, session headers, passwords, or playback tokens there.

Some optional features, all off by default, keep small lists in the same local storage so they can work: "Remember volume per channel" keeps a volume level for up to 200 channel names, "Resume videos" keeps a playback position for up to 300 video IDs (removed after 90 days), and "Private notes on chatters" keeps the notes you write for up to 500 usernames. Turning a feature off stops new entries; uninstalling removes them.

If you turn on "Sync settings across computers", your preferences (not the lists above) are copied to Chrome's own sync storage for your Chrome profile, which Google handles under its own policies.

## Sharing and network requests

Streamshade has no analytics endpoint, advertising service, external proxy, or publisher-operated data backend. It does not sell user data or use it for advertising. Playback, optional uptime, rewind, sidebar preview, followed-category, sorting, drops-category and go-live requests go directly to Twitch and its content-delivery services over HTTPS. Go-live notifications and the live badge are opt-in: Chrome asks for the notifications and gql.twitch.tv permissions when you switch them on, and every two minutes the extension sends only the names of your favourite channels to Twitch to see which are live. Twitch handles those requests under its own policies. Fonts and extension assets are bundled locally.

Data is used only to deliver the enabled viewing features. It is not transferred to the publisher for unrelated processing.

Streamshade's use of user data follows the Chrome Web Store User Data Policy, including its Limited Use requirements. Data is not used or transferred for advertising, creditworthiness, lending, or purposes unrelated to the extension's stated viewing features. The publisher has no backend that receives extension-collected user data for human review. Twitch receives only the requests needed for Twitch functionality. If you voluntarily contact support through GitHub, GitHub processes that communication under its own privacy policy and the publisher can read what you submit.

## Your controls

Change individual features from the toolbar popup or the settings page, or pause the extension from the popup. Export your settings to a file whenever you like. Reset aggregate counters in All settings. Closing Twitch tabs discards their transient memory; uninstalling the extension removes its local extension storage. If you revisit this setup guide, choices are applied only when you finish it.

## Contact and changes

Use the publisher privacy contact above for questions. Any future release that changes data handling must update this policy and the store disclosures accordingly.
