export const DEFAULTS = Object.freeze({
  enabled: true, mode: 'adaptive', autoClaim: false, showIndicator: true, muteFallback: true, recordingFallback: true,
  alternatingChat: true, hideChatScrollbar: true, showUptime: false,
  hideStories: true, hideViewersAlsoWatch: true, hideSuggestedChannels: true, hideRecommendedCategories: true,
  chatOnLeft: false, deletedStyle: 'dimmed', pauseFeatured: true,
  hideBits: false, hidePrime: false, hideTurbo: true, sidebarHover: false,
  showAllFollowed: false, hideViewerCounts: false, favouriteChannels: true, hideSponsored: true,
  hideShoutouts: false, hideHypeTrains: false, showFarmerLink: true, hideSidebarScrollbar: true,
  experimentalHome: false
});
export const MODES = ['swap', 'adaptive', 'mute'];
export function sanitizeSettings(input = {}) {
  return Object.fromEntries(Object.entries(DEFAULTS).map(([key, value]) => [key,
    key === 'mode' ? (MODES.includes(input[key]) ? input[key] : value) : key === 'deletedStyle' ? (['native', 'hidden', 'dimmed', 'strikethrough', 'keep'].includes(input[key]) ? input[key] : value) : (typeof input[key] === 'boolean' ? input[key] : value)
  ]));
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
