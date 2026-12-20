# Streamshade 0.3.0

## A maintained playback engine

Streamshade's ad-break engine moves from VAFT v24 to **VAFT v230**. v24 came from pixeltris/TwitchAdSolutions, which was archived in March 2026. v230 comes from [ryanbr/TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions), where VAFT is now maintained. This brings in nine months of fixes for Twitch changes:

- **Signed-out backup streams.** During a break, alternative streams are requested as a signed-out viewer by default. From about December 2, Twitch began putting the account's ad on backup streams for some viewers; signed-out requests often avoid it.
- **More backup sources.** Smart quality tries site, popout, mobile and embed streams at your current quality, with autoplay (360p) only as a last resort.
- **Quicker returns to live.** Breaks end sooner after Twitch marks the stream live again, with fewer end-of-break reloads and recovery for frozen video after a break.
- **Replay pages.** Client-side ads on replays (VODs) are blocked.

Low-bandwidth now asks each alternative for its ~360p stream. Mute mode and turning protection off behave as before.

## Install or update

**Chrome Web Store:** updates install automatically.

**Unpacked:** download **streamshade-0.3.0.zip** and replace the files in your existing Streamshade folder. Then reload Streamshade at `chrome://extensions` and reload Twitch. Your preferences are kept.

16 unit tests pass, and so does the unpacked browser suite against mocked Twitch pages. Ad avoidance depends on Twitch and isn't guaranteed. When every alternative also has an ad, Streamshade mutes the ad, or waits for a clean stream if you've turned the mute fallback off.
