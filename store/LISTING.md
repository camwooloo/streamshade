# Draft listing — review before submission

## Name

Streamshade — Twitch companion

## Short description

Favourites first, fewer interruptions: ad-break handling, a home page for your channels, auto-claim drops and chat filters.

## Detailed description

Streamshade 1.1 — a little less noise, a lot more live.

Make Twitch feel like your space. Streamshade brings ad-break handling, a home page built around your favourite channels, a smarter player, a calmer chat and dozens of small fixes together in one Chrome extension. Change every setting straight from the toolbar.

A HOME PAGE FOR YOUR CHANNELS (optional, experimental)
• Replace Twitch's recommendations with a Watch wall: your live favourites first, then followed channels in your sidebar order.
• Offline favourites with when they were last live, and a schedule of who is going live soon, with a Just started filter.
• See the drops running right now with your progress, and 24/7 channels for those games first.
• The categories you follow, with who is live in each, and top categories at a glance. Twitch's own recommendations come back only if you switch them on.
• Centred and filling wide screens, with a Customise panel to arrange it your way.
• Watch together: pick up to four channels and watch them side by side with one chat.
• Choose Wall, Shelves or Compact, how many big tiles you want, and which sections to show.

MAKE TWITCH YOURS
• A palette button in Twitch's top bar opens an appearance menu with a live preview.
• OLED pitch black or another dark background, any accent colour, and Twitch's logo, Streamshade's or your own image.

FAVOURITES AND A BETTER SIDEBAR
• Star channels to pin them at the top of your sidebar, and show every followed channel instead of a shortened list.
• Hover a live channel for a muted preview with its title, category and time live.
• Your followed categories in the sidebar, at the top, the bottom or not at all.
• Avatars stay put when the sidebar opens and closes, and the player no longer shifts on hover.
• Optional desktop notifications when a favourite goes live, and a live count on the toolbar icon.

CHOOSE HOW TO HANDLE AD BREAKS
• Smart quality: uses the bundled VAFT engine to look for a clean replacement stream at your current resolution before trying lower-quality alternatives.
• Low-bandwidth: prefers a lighter replacement stream near 360p during ad breaks.
• Mute ads: keeps normal ad playback and temporarily silences the video.
• When every stream has ads, play the channel's own recording a little behind live instead of freezing.
• Your sound comes back after the break: a replaced ad never touches the volume.

A SMARTER PLAYER
• Start every stream at your preferred quality instead of Auto.
• Catch up to live automatically after the stream falls behind.
• Recover from player errors and frozen streams, and skip the mature-content prompt.
• Rewind a live stream by a minute (when the streamer saves broadcasts).
• Screenshot button, sleep timer, picture-in-picture and a stats overlay.
• Drag the mini player to any corner and resize it; it remembers where you left it.
• Remember volume per channel, scroll to change volume, volume levelling and extra hotkeys.
• Open streams in theatre mode, show the channel in the tab title.

STAY WHERE YOU WANT TO BE
• Don't follow raids, and stop autoplay when a stream ends.
• Keep earning drops: when a stream ends or changes game, switch to another live channel in the same category.
• Claim channel-point bonuses and finished drops automatically. Streamshade never spends points or redeems rewards.

ONLY THE CHAT YOU WANT
• Highlight mentions of you and words you care about.
• Hide words, users and common bots.
• Hide Bits and cheering, badges, pinned messages, predictions and Hype Chat pins.
• Timestamps, bigger text, readable username colours and private notes on chatters.
• Alternating message backgrounds, chat on the left and deleted-message styles.

A QUIETER TWITCH
• Hide viewer counts, sponsored streams, streamer shoutouts, hype trains and gift-sub banners.
• Hide Bits purchase buttons, the Prime crown and Turbo promotions.
• Hide Stories and sidebar recommendations; expand the collapsed sidebar on hover.
• Hide channels and categories you never watch from browse pages.
• Sort Just Chatting and similar categories by viewers low to high or recently started.
• Resume past broadcasts where you left off, play them up to 4×, or hide their lengths to avoid spoilers.
• Show stream uptime on preview cards and pause front-page autoplay.
• Smoother page loads: hidden parts never flash up and the page doesn't jump as Twitch fills it in.

YOUR SETTINGS, EVERYWHERE
• Every option lives in the toolbar popup, with a full settings page when you want more room.
• Sync settings across computers with your Chrome profile, or export and import them as a file.
• A guided setup walks you through every feature when you first install.

LOCAL PREFERENCES, NO ANALYTICS
Settings stay in your browser (or your Chrome profile if you turn on sync). No Streamshade account, analytics or external proxy. Requests go only to Twitch. Go-live alerts ask for permission when you switch them on and send only your favourite channel names to Twitch. See the privacy policy for details.

PLEASE NOTE
Replacement streams depend on Twitch and may not always be available. Ad-free playback and higher-resolution replacements are not guaranteed. Twitch player and layout changes can affect features. Disable other Twitch-specific ad blockers or uBlock Twitch scripts before using Streamshade, then reload Twitch. General uBlock filtering can stay enabled.

Streamshade is open source and uses the MIT-licensed VAFT engine from TwitchAdSolutions. It is an independent project, not affiliated with or endorsed by Twitch, 7TV or TwitchAdSolutions contributors.

Source, releases and support:
https://github.com/camwooloo/streamshade

## Single purpose

Provide a customizable Twitch viewing experience by reducing playback interruptions and on-page interface distractions.

## Permission justification

`storage`: stores viewing preferences, starred favourite channels, display choices (home page layout, mini player position, background and accent colours, and an optional small logo image the user uploads), setup completion, and aggregate ad-break/bonus counters locally. Optional, off-by-default features also store per-channel volume, video resume positions and private chatter notes locally; turning on sync copies preferences (not those lists) to `chrome.storage.sync`. Does not persist chat messages, credentials, or playback tokens.

`alarms`: schedules the two-minute favourites live check, only while go-live notifications or the live badge are on.

Optional `notifications` and `https://gql.twitch.tv/*`: requested at runtime only when the person switches on go-live notifications or the live badge. Used to look up whether favourite channels are live and show a notification.

Twitch content-script access: runs on www.twitch.tv, player.twitch.tv, and m.twitch.tv to apply the selected player and interface features. No all-sites access is requested.

## Reviewer notes

The executable extension is self-contained in the ZIP. `engine/vaft.js` is generated from a pinned, MIT-licensed VAFT 68.24.2 source (Helli24/TwitchAdSolutions). The MAIN-world integration wraps only same-origin classic blob workers initiated by Twitch. It includes the bundled ad-handling functions and imports the original Twitch blob worker. No Streamshade code, feature flags, or JavaScript updates are downloaded from a remote service; updates require an extension release. This integration runs without extension APIs. Please assess this design under the MV3 context-isolation exemption. The isolated content scripts bridge settings and limited player statuses; arbitrary background fetches are not exposed.

Data disclosure preparation: review authentication information (transient Twitch authorization/device/session headers), website content (playlists, rendered chat, card metadata), user activity (bonus-button clicks), and Twitch URLs/channel identifiers. Do not select a blanket “no user data handled” claim solely because there is no Streamshade server. Disclosures must match the final code and hosted privacy policy.

## Test instructions

1. Install and complete the automatic setup. Choose Smart quality and Hide Turbo promotions.
2. Disable any other Twitch-specific blocker, then open/reload a live Twitch channel.
3. Use the popup to select each ad mode independently. Real ad occurrence varies by account and region. There is no assertion that an ad appears on a fixed schedule.
4. The top-navigation “Try 1-Month Ad-Free” control should disappear with Hide Turbo enabled; disabling the option restores it.
5. All settings → About & setup → Run setup again opens the guide without resetting other preferences.
6. Logged-out Twitch browsing can verify layout controls. Bonus claiming requires your own logged-in Twitch session and an available bonus. No credentials are provided or required by Streamshade itself.

Code/test evidence: see the packaged `VALIDATION.md`. Real-ad validation remains necessary before advertising reliable blocking.
