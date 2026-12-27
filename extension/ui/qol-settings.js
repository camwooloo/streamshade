// Controls for the quality-of-life settings, shared by the popup and the settings page.
export function qolSections({ toggle, icon, select, text }) {
  const group = (id, label, title, content) => `<section class="extras-panel personalization-panel" id="${id}"><div class="section-heading"><div><span class="eyebrow">${label}</span><h2>${title}</h2></div></div><div class="settings-list">${content}</div></section>`;
  return group('player', 'PLAYER / SMOOTHER WATCHING', 'Less fiddling, more watching.',
    select('preferredQuality', 'Preferred quality', 'Start every stream at this quality instead of Auto.', 'screen', [['off', 'Twitch default'], ['source', 'Source'], ['1080', '1080p'], ['720', '720p'], ['480', '480p'], ['360', '360p'], ['160', '160p']]) +
    toggle('catchUpLive', 'Catch up to live', 'If the stream falls behind, play slightly faster until it is live again.', 'wave') +
    toggle('autoRecover', 'Recover from player errors', 'Retry after errors like #2000 or a frozen stream, and skip the mature-content prompt.', 'reset') +
    toggle('autoTheatre', 'Open streams in theatre mode', 'Switch to theatre mode when a stream or video opens.', 'screen') +
    toggle('channelVolume', 'Remember volume per channel', 'Each channel opens at the volume you last used there. Saved in this browser only.', 'sound') +
    toggle('volumeLevelling', 'Volume levelling', 'Even out loud and quiet moments. Starts after your first click on the page.', 'sound') +
    toggle('scrollVolume', 'Scroll on the player to change volume', 'Scroll up or down over the video to adjust volume.', 'sliders') +
    toggle('playerHotkeys', 'Extra hotkeys', 'Alt+S screenshot, Alt+P picture-in-picture, Alt+R rewind, Alt+L back to live, Alt+C toggle chat.', 'bolt') +
    toggle('screenshotButton', 'Screenshot button', 'Save the current frame as a PNG from the player controls.', 'screen') +
    toggle('liveRewind', 'Rewind button', 'Jump back a minute by opening the saved broadcast. Needs the streamer to save VODs.', 'reset') +
    toggle('sleepTimer', 'Sleep timer button', 'Pause the stream after 30, 60, 90 or 120 minutes.', 'info') +
    toggle('pipButton', 'Picture-in-picture button', 'Pop the stream out into a floating window.', 'screen') +
    toggle('autoPip', 'Picture-in-picture when switching tabs', 'Where Chrome allows it, keep watching in a floating window when you leave the tab.', 'screen') +
    toggle('statsOverlay', 'Stats overlay', 'Show resolution, delay behind live and dropped frames in the corner of the player.', 'wave') +
    toggle('miniPlayerMove', 'Movable mini player', 'Drag the small player you get when you leave a stream anywhere, resize it from a corner, and it stays where you left it.', 'screen') +
    select('miniPlayerCorner', 'Mini player corner', 'Where the mini player sits until you move it. Picking one moves it there.', 'screen', [['bottom-right', 'Bottom right'], ['bottom-left', 'Bottom left (Twitch default)'], ['top-right', 'Top right'], ['top-left', 'Top left']]) +
    select('miniPlayerSize', 'Mini player size', 'Its size until you resize it. Picking one resizes it now.', 'sliders', [['small', 'Small (Twitch default)'], ['medium', 'Medium'], ['large', 'Large']]) +
    `<div class="setting-row backup-row"><span class="setting-icon">${icon('reset')}</span><span class="setting-copy"><strong>Put the mini player back</strong><span>Forget where you dragged it and how big you made it.</span></span><span class="backup-actions"><button type="button" class="text-button" id="reset-mini-player">Reset</button></span></div>`
  ) + group('channel', 'CHANNELS & DROPS / STAY WHERE YOU ARE', 'Your channel, your call.',
    toggle('blockRaids', 'Don’t follow raids', 'Stay on the channel you chose when it raids someone.', 'shield') +
    toggle('stopOfflineAutoplay', 'Stop autoplay when a stream ends', 'Cancel “up next” countdowns and pause videos that start on an offline channel.', 'sound') +
    toggle('tabTitle', 'Show the channel in the tab title', 'Rename the tab to “● channel · game” while watching.', 'info') +
    toggle('dropsAutoSwitch', 'Keep earning drops', 'When a stream ends or changes game, switch to another live channel in the same category, preferring drops-enabled streams.', 'spark')
  ) + group('chat-plus', 'CHAT FILTERS / TIDY IT UP', 'Only the chat you want.',
    toggle('highlightMentions', 'Highlight mentions of you', 'Make messages that mention your username stand out.', 'spark') +
    text('chatHighlightWords', 'Highlight words', 'Messages with these words stand out. Separate with commas.', 'spark', 'e.g. giveaway, poll') +
    text('chatHideWords', 'Hide words', 'Hide messages containing these words or phrases.', 'shield', 'e.g. spoiler, ending') +
    text('chatHideUsers', 'Hide users', 'Hide messages from these usernames.', 'shield', 'e.g. somebot, someone') +
    toggle('hideBotMessages', 'Hide bot messages', 'Hide common bots like Nightbot, StreamElements and Streamlabs.', 'shield') +
    toggle('chatTimestamps', 'Timestamps', 'Show the time each message arrived.', 'info') +
    select('chatFontSize', 'Chat text size', 'Make chat easier to read.', 'sliders', [['default', 'Twitch default'], ['12', '12 px'], ['13', '13 px'], ['14', '14 px'], ['15', '15 px'], ['16', '16 px'], ['18', '18 px'], ['20', '20 px']]) +
    toggle('readableNames', 'Readable username colours', 'Brighten names that are hard to read on dark backgrounds.', 'wave') +
    toggle('chatNotes', 'Private notes on chatters', 'Alt+click a username to add a note only you can see. Saved in this browser only.', 'info') +
    toggle('hideChatBadges', 'Hide badges', 'Remove subscriber and other badges next to names.', 'screen') +
    toggle('hideChatHighlights', 'Hide pinned messages and highlights', 'Collapse pinned messages, polls and community highlights above chat.', 'screen') +
    toggle('hideChatExtras', 'Hide predictions and Hype Chat pins', 'Remove prediction banners and paid pinned messages.', 'screen') +
    toggle('hideChatBits', 'Hide Bits and cheering in chat', 'Remove the Bits button from the chat box, plus Bits leaderboards and cheer banners.', 'spark')
  ) + group('filters', 'HIDDEN CHANNELS / NOT FOR YOU', 'Hide what you never watch.',
    text('hiddenChannels', 'Hidden channels', 'Never show these channels on browse and category pages.', 'shield', 'e.g. channelone, channeltwo') +
    text('hiddenCategories', 'Hidden categories', 'Hide these categories and their streams, using the names Twitch shows. Put a name that contains commas on its own line.', 'shield', 'e.g. Slots, Just Chatting') +
    toggle('categorySorts', 'More ways to sort categories', 'Add “Viewers (Low to High)” and “Recently Started” to categories where Twitch leaves them out, like Just Chatting.', 'sliders')
  ) + group('vods', 'VIDEOS / PICK UP WHERE YOU LEFT OFF', 'Better past broadcasts.',
    toggle('vodResume', 'Resume videos where you left off', 'Remember your place in past broadcasts. Saved in this browser only.', 'reset') +
    toggle('vodSpeedControl', 'Faster playback speeds', 'Add a speed button with up to 4× and Shift+> / Shift+< hotkeys.', 'bolt') +
    toggle('hideVodLengths', 'Hide video lengths', 'Avoid spoilers by hiding durations and the seek bar on videos.', 'shield')
  ) + group('alerts', 'FAVOURITES / NEVER MISS A STREAM', 'Know when they go live.',
    toggle('liveNotifications', 'Desktop notifications when a favourite goes live', 'Checks your favourites every 2 minutes. Chrome will ask for permission.', 'bolt') +
    toggle('liveBadge', 'Live count on the toolbar icon', 'Show how many favourites are live on the Streamshade icon.', 'spark')
  ) + group('backup', 'BACKUP / TAKE IT WITH YOU', 'Your settings, everywhere.',
    toggle('syncSettings', 'Sync settings across computers', 'Use your Chrome profile to keep Streamshade the same on every computer.', 'reset') +
    `<div class="setting-row backup-row"><span class="setting-icon">${icon('link')}</span><span class="setting-copy"><strong>Export or import</strong><span>Save your settings and favourites to a file, or load them back.</span></span><span class="backup-actions"><button type="button" class="text-button" id="export-settings">Export</button><button type="button" class="text-button" id="import-settings">Import</button><input type="file" id="import-file" accept="application/json,.json" hidden></span></div>`
  );
}
export const qolNav = [['player', 'screen', 'Player'], ['channel', 'shield', 'Channels & drops'], ['chat-plus', 'wave', 'Chat filters'], ['filters', 'sliders', 'Hidden channels'], ['vods', 'reset', 'Videos'], ['alerts', 'bolt', 'Notifications'], ['backup', 'link', 'Backup & sync']];
