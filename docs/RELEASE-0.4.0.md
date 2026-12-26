# Streamshade 0.4.0

## Fewer pauses, and the sound stays on

In 0.3.0 the stream often froze during ad breaks, and sometimes came back muted even when a clean backup stream had replaced the ad. Both came from how Streamshade wrapped the engine:

- **Ad stripping is always on.** The "mute when no backup is available" setting also turned off the engine's ad stripping. The engine's tested path depends on stripping: ending breaks early once Twitch marks the stream live, refusing backups that run behind live, and skipping the player reload at the end of a break. Without it, most breaks ended in a reload, and a stale backup could leave the player paused.
- **Muting only while an ad can be heard.** Streamshade used to mute as soon as a break started, before the engine had looked for a clean backup. Now it mutes only an ad Twitch is visibly playing, or every ad in Mute ads mode.
- **A mute that doesn't stick.** Twitch saves the player's mute setting, and the engine treats that saved setting as your choice when it reloads the player. Streamshade now keeps the saved setting as it was while it holds the mute, follows the player if Twitch rebuilds it mid-ad, and turns the sound back on at the end of the break. If you mute or unmute during an ad yourself, Streamshade leaves the sound to you.

## A new engine base

The engine moves from ryanbr/TwitchAdSolutions (VAFT v230, unchanged since December 18) to [Helli24/TwitchAdSolutions](https://github.com/Helli24/TwitchAdSolutions) 68.24.2, a fork of it that is still being updated. It finds clean backups sooner on midrolls, keeps the player's segment numbering when the backup changes mid-ad, and adds a recording fallback.

**Play the recording when every stream has ads** (new setting, on by default): many channels save their broadcasts, and Twitch writes that recording without the ads while the channel is live. When every backup stream has ads, Streamshade plays the recording, a little behind live, instead of freezing, then returns to live when the break ends. Channels that don't save broadcasts, or only for subscribers, fall back to waiting. Upstream added this on December 21 and it is still opt-in there, so turn it off in Little upgrades if it misbehaves.

**Mute ads that slip through** replaces "Mute when no backup is available". It now only covers ads that still get played.

The upstream update check is removed, so Streamshade still makes no requests outside Twitch.

## Install or update

**Unpacked:** download **streamshade-0.4.0.zip** and replace the files in your existing Streamshade folder. Then reload Streamshade at `chrome://extensions` and reload Twitch. Your preferences are kept.

17 unit tests pass, and so does the unpacked browser suite against mocked Twitch pages. Real Twitch ad breaks have not been tested yet. Ad avoidance depends on Twitch and isn't guaranteed.
