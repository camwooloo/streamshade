# Streamshade 1.1

Make Twitch look the way you want, a sidebar that stays put, a mini player you can move, and pages that load without jumping.

## Make it yours

- **Appearance menu** (new): a palette button in Twitch's top bar opens a menu with a live preview. Pick OLED pitch black, Graphite, Midnight, Plum, Forest, Espresso or your own dark background; an accent colour for buttons, links and highlights (nine presets or any colour); and Twitch's logo, Streamshade's or your own image in the corner. The same choices are in the toolbar popup and in setup. You can hide the button in Appearance settings.

## A better home page (experimental, off by default)

- Centred, and it now fills wide screens.
- A redesigned **Customise** panel.
- **Categories you follow**, with how many are live in each.
- The home page has its own standout section in settings, in the popup and in setup.
- If a section can't load, it now shows Twitch's own reason instead of a generic message.

## A steadier sidebar

- **Icons stay in place:** channel pictures sit in exactly the same spot when the sidebar opens and closes.
- **No player shift on hover:** opening the sidebar on hover no longer leaves the player narrower after it closes.
- **Followed categories** in the sidebar, at the top, the bottom or switched off.
- **Live previews:** hover a live channel to see a small muted preview with its title, category and how long it has been live.
- "Hide sidebar viewer counts" also covers followed categories.

## Player and browsing

- **Movable mini player:** drag it to any corner (it snaps into place), resize it from a corner, and it opens where you left it. Choose a default corner and size, or give it back to Twitch.
- **More sort orders:** Just Chatting and other categories that only offer a couple of sorts get Viewers (Low to High) and Recently Started back.
- **Smoother loading:** switched-off parts never flash up, Streamshade's buttons appear with the page, and the stream title no longer jumps down as the player loads.

## Setup covers everything

First-run setup now walks through every feature, including the home page, appearance, player, chat, sidebar, browsing, channels, alerts and sync. Run it again any time from All settings → About & setup.

## Permissions

No new permissions. Sidebar previews and followed categories talk only to Twitch. A custom logo is shrunk to a small icon and kept in this browser, never synced.

## Install or update

**Unpacked:** download **streamshade-1.1.0.zip** below (not GitHub's automatic Source code download) and replace the files in your existing Streamshade folder. Reload Streamshade at `chrome://extensions`, then reload Twitch. Your preferences are kept; new options start with their defaults.

## Known gaps

Tested with 19 unit tests and the full browser suite against mocked Twitch pages. Checked on real Twitch while being built: the appearance menu, the sidebar changes, the mini player position, the loading fixes, the extra sort orders and the home page's data. Not yet seen on real Twitch: the redesigned home page layout as a whole, and the palette and Twitch Farmer buttons side by side.
