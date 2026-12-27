# Streamshade 1.0

The biggest update yet: a home page built around your channels, favourites, automatic Drops claiming, a smarter player, a calmer chat, and every setting in the toolbar popup. It also brings the ad-break fixes that were planned for 0.4.0.

## Fewer pauses during ads, and the sound stays on

- **Ad stripping is always on.** In 0.3.0 the "mute when no backup is available" setting also turned off the engine's ad stripping, so most breaks ended in a player reload and the stream could freeze.
- **Muting only while an ad can be heard.** Streamshade now mutes only an ad Twitch is visibly playing (or every ad in Mute ads mode), and turns the sound back on when the break ends, even if Twitch rebuilds the player mid-break. A break replaced by a clean stream never touches the sound.
- **Play the recording when every stream has ads** (new, on by default): Streamshade plays the channel's own recording, a little behind live, instead of freezing, then returns to live.
- **New engine base:** [Helli24/TwitchAdSolutions](https://github.com/Helli24/TwitchAdSolutions) VAFT 68.24.2, a maintained fork that finds clean backups sooner on midrolls.

## A home page for your channels (experimental, off by default)

Switch on **Watch wall home page** to replace Twitch's front page with your own channels: live favourites on a wall, then followed channels in your sidebar order, offline favourites, a schedule of who's going live soon (with a Just started filter), drops with your progress and 24/7 channels first, and top categories. Choose Wall, Shelves or Compact, the number of big tiles and which sections to show, from the page itself or the popup. **Watch together** opens up to four channels side by side with one chat. Twitch's recommendations come back only if you switch them on.

## Favourites and a quieter sidebar

- **Favourite channels:** hover a channel and click the star to pin it in a Favourite Channels section at the top. Optional go-live desktop alerts and a live count on the toolbar icon.
- Always show all followed channels, hide viewer counts, the sidebar scrollbar and sponsored channels.
- Hide Streamer Shouts, hype trains, gift subs and Bonus Round banners. A Twitch Farmer shortcut in the top bar.

## Rewards on autopilot

- **Claim Twitch Drops** (new, on by default): earned drops are claimed from any open Twitch tab. Some games need their account linked to Twitch before a drop can be claimed.
- Bonus-point claiming is sturdier. Neither ever spends points or redeems rewards.

## A smarter player and a calmer chat

- Preferred quality, catch up to live, recovery from player errors, rewind a minute, screenshots, sleep timer, picture-in-picture, a stats overlay, per-channel volume, volume levelling, scroll volume and extra hotkeys.
- Don't follow raids, stop offline autoplay, channel name in the tab title, and keep earning drops by switching to another stream in the same category.
- Highlight mentions and words; hide words, users, bots, badges, pins, predictions, Bits and cheering; timestamps, text size, readable names and private notes.
- Resume past broadcasts, play them up to 4×, or hide their lengths. Hide channels and categories you never watch from browse pages.

## Every setting in the popup

The toolbar popup now lists every option in collapsible groups. Sync settings through your Chrome profile, or export and import them as a file.

## Permissions

`alarms` is new and shows no install warning. Go-live alerts ask for `notifications` and `gql.twitch.tv` access only when you switch them on. Streamshade still makes no requests outside Twitch.

## Install or update

**Unpacked:** download **streamshade-1.0.0.zip** below (not GitHub's automatic Source code download) and replace the files in your existing Streamshade folder. Reload Streamshade at `chrome://extensions`, then reload Twitch. Your preferences are kept; new options start with their defaults.

## Known gaps

Tested with 18 unit tests and a browser suite against mocked Twitch pages. Not yet verified on real Twitch: ad breaks with the new engine, a real Drops claim, the home page (schedule, drops and categories data may need adjusting), raids, Twitch's player error screen and prediction banners. Ad avoidance depends on Twitch and isn't guaranteed.
