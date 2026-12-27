export const DEFAULTS = Object.freeze({
  enabled: true, mode: 'adaptive', autoClaim: false, autoClaimDrops: true, showIndicator: true, muteFallback: true, recordingFallback: true,
  alternatingChat: true, hideChatScrollbar: true, showUptime: false,
  hideStories: true, hideViewersAlsoWatch: true, hideSuggestedChannels: true, hideRecommendedCategories: true,
  chatOnLeft: false, deletedStyle: 'dimmed', pauseFeatured: true,
  hideBits: false, hidePrime: false, hideTurbo: true, sidebarHover: false,
  showAllFollowed: false, hideViewerCounts: false, favouriteChannels: true, hideSponsored: true,
  hideShoutouts: false, hideHypeTrains: false, showFarmerLink: true, hideSidebarScrollbar: true,
  experimentalHome: false,
  // Player
  catchUpLive: true, preferredQuality: 'off', autoRecover: true, autoTheatre: false, channelVolume: false,
  scrollVolume: false, playerHotkeys: true, screenshotButton: true,
  volumeLevelling: false, liveRewind: true, sleepTimer: true, pipButton: true, autoPip: false, statsOverlay: false,
  miniPlayerMove: true, miniPlayerCorner: 'bottom-right', miniPlayerSize: 'small',
  blockRaids: false, stopOfflineAutoplay: true, tabTitle: false, dropsAutoSwitch: false,
  // Chat filters and tidying
  highlightMentions: true, chatHighlightWords: '', chatHideWords: '', chatHideUsers: '', hideBotMessages: false,
  chatTimestamps: false, chatFontSize: 'default', hideChatBadges: false, hideChatHighlights: false,
  readableNames: true, chatNotes: false, hideChatExtras: false, hideChatBits: false,
  // Browse, VODs, alerts and sync
  hiddenChannels: '', hiddenCategories: '',
  vodResume: false, vodSpeedControl: true, hideVodLengths: false,
  liveNotifications: false, liveBadge: false, syncSettings: false
});
export const MODES = ['swap', 'adaptive', 'mute'];
// Settings that are not plain booleans: a fixed list of choices, or free text with a length cap.
export const CHOICES = Object.freeze({
  mode: MODES,
  deletedStyle: ['native', 'hidden', 'dimmed', 'strikethrough', 'keep'],
  preferredQuality: ['off', 'source', '1080', '720', '480', '360', '160'],
  chatFontSize: ['default', '12', '13', '14', '15', '16', '18', '20'],
  miniPlayerCorner: ['bottom-right', 'bottom-left', 'top-right', 'top-left'],
  miniPlayerSize: ['small', 'medium', 'large']
});
export const TEXT_LIMITS = Object.freeze({ chatHighlightWords: 600, chatHideWords: 600, chatHideUsers: 600, hiddenChannels: 1200, hiddenCategories: 600 });
// The first-run setup covers the essentials; these extras live in the popup and settings page.
export const ADVANCED_KEYS = Object.freeze([
  'catchUpLive', 'preferredQuality', 'autoRecover', 'autoTheatre', 'channelVolume', 'scrollVolume', 'playerHotkeys', 'screenshotButton',
  'volumeLevelling', 'liveRewind', 'sleepTimer', 'pipButton', 'autoPip', 'statsOverlay', 'miniPlayerMove', 'miniPlayerCorner', 'miniPlayerSize', 'blockRaids', 'stopOfflineAutoplay', 'tabTitle', 'dropsAutoSwitch',
  'highlightMentions', 'chatHighlightWords', 'chatHideWords', 'chatHideUsers', 'hideBotMessages', 'chatTimestamps', 'chatFontSize', 'hideChatBadges', 'hideChatHighlights',
  'readableNames', 'chatNotes', 'hideChatExtras', 'hideChatBits', 'hiddenChannels', 'hiddenCategories', 'vodResume', 'vodSpeedControl', 'hideVodLengths',
  'liveNotifications', 'liveBadge', 'syncSettings', 'experimentalHome'
]);
export function sanitizeSettings(input = {}) {
  return Object.fromEntries(Object.entries(DEFAULTS).map(([key, value]) => {
    const raw = input?.[key];
    if (CHOICES[key]) return [key, CHOICES[key].includes(raw) ? raw : value];
    if (key in TEXT_LIMITS) return [key, typeof raw === 'string' ? raw.replace(/[\u0000-\u0009\u000b-\u001f]/g, '').slice(0, TEXT_LIMITS[key]) : value];
    return [key, typeof raw === 'boolean' ? raw : value];
  }));
}
// Split a comma- or line-separated list into trimmed, lower-case, de-duplicated entries.
export function parseList(text, limit = 100) {
  return [...new Set(String(text || '').split(/[,\n]/).map(item => item.trim().toLowerCase()).filter(Boolean))].slice(0, limit);
}

// Experimental home page layout, kept apart from the flat settings because it
// holds a choice of layout, a tile count and per-section switches.
export const HOME_LAYOUTS = ['wall', 'shelves', 'compact'];
export const HOME_TILES = [1, 2, 3, 4, 6, 8];
export const HOME_DEFAULTS = Object.freeze({
  layout: 'wall', tiles: 4, together: true,
  sections: Object.freeze({ wall: true, alsoLive: true, offline: true, schedule: true, drops: true, categories: true, recommended: false })
});
export function sanitizeHome(input = {}) {
  const sections = input && typeof input.sections === 'object' ? input.sections : {};
  return {
    layout: HOME_LAYOUTS.includes(input?.layout) ? input.layout : HOME_DEFAULTS.layout,
    tiles: HOME_TILES.includes(input?.tiles) ? input.tiles : HOME_DEFAULTS.tiles,
    together: typeof input?.together === 'boolean' ? input.together : HOME_DEFAULTS.together,
    sections: Object.fromEntries(Object.entries(HOME_DEFAULTS.sections).map(([key, value]) => [key, typeof sections[key] === 'boolean' ? sections[key] : value]))
  };
}
