// Layout, tile count and section switches for the experimental home page,
// shown in the popup and settings page next to its on/off switch. They are
// stored under the separate `home` key, so they don't use data-setting.
import { HOME_DEFAULTS, HOME_LAYOUTS, HOME_TILES, sanitizeHome } from '../shared.js';

const extension = typeof chrome !== 'undefined' && chrome.storage;
const layoutNames = { wall: 'Wall', shelves: 'Shelves', compact: 'Compact' };
export const homeSectionNames = { wall: 'Your wall', alsoLive: 'Also live', offline: 'Offline favourites', schedule: 'Schedule', followedGames: 'Categories you follow', drops: 'Drops', categories: 'Top categories', recommended: 'Twitch recommendations' };

const sectionNotes = { wall: 'Big tiles: live favourites first, then followed channels.', alsoLive: 'Everyone else you follow who is live.', offline: 'When each favourite was last live.', schedule: 'Who is going live soon, with a Just started filter.', followedGames: 'The games and categories you follow on Twitch.', drops: 'Campaigns, your progress and 24/7 channels.', categories: 'The most watched games right now.', recommended: 'Twitch’s own suggestions, below your channels. Off by default.' };

export function homeControls(icon) {
  const row = (id, title, description, control) => `<label class="setting-row select-row" for="${id}"><span class="setting-icon">${icon('screen')}</span><span class="setting-copy"><strong>${title}</strong><span>${description}</span></span>${control}</label>`;
  const sections = Object.keys(HOME_DEFAULTS.sections).map(key => `<label class="setting-row" for="home-section-${key}"><span class="setting-icon">${icon('sliders')}</span><span class="setting-copy"><strong>Show ${homeSectionNames[key]}</strong><span>${sectionNotes[key] || 'A section of the new home page.'}</span></span><input class="switch" type="checkbox" id="home-section-${key}" data-home-section="${key}"><span class="switch-track" aria-hidden="true"></span></label>`).join('');
  return row('home-layout', 'Home page layout', 'Wall, Shelves or Compact.', `<select id="home-layout" data-home="layout" aria-label="Home page layout">${HOME_LAYOUTS.map(value => `<option value="${value}">${layoutNames[value]}</option>`).join('')}</select>`)
    + row('home-tiles', 'Channels on the wall', 'How many live channels get a big tile.', `<select id="home-tiles" data-home="tiles" aria-label="Channels on the wall">${HOME_TILES.map(value => `<option value="${value}">${value}</option>`).join('')}</select>`)
    + `<label class="setting-row" for="home-together"><span class="setting-icon">${icon('screen')}</span><span class="setting-copy"><strong>Watch together button</strong><span>Pick channels on the wall and watch them side by side.</span></span><input class="switch" type="checkbox" id="home-together" data-home="together"><span class="switch-track" aria-hidden="true"></span></label>`
    + sections;
}

export async function wireHomeControls(root = document) {
  if (!root.querySelector('[data-home], [data-home-section]')) return;
  let home = sanitizeHome(extension ? (await chrome.storage.local.get('home')).home : JSON.parse(localStorage.getItem('streamshade-home') || '{}'));
  const render = () => {
    root.querySelectorAll('select[data-home]').forEach(select => { select.value = String(home[select.dataset.home]); });
    root.querySelectorAll('input[data-home]').forEach(input => { input.checked = Boolean(home[input.dataset.home]); });
    root.querySelectorAll('input[data-home-section]').forEach(input => { input.checked = Boolean(home.sections[input.dataset.homeSection]); });
  };
  const save = async patch => {
    home = sanitizeHome({ ...home, ...patch, sections: { ...home.sections, ...(patch.sections || {}) } });
    if (extension) await chrome.storage.local.set({ home }); else localStorage.setItem('streamshade-home', JSON.stringify(home));
    render();
  };
  root.querySelectorAll('select[data-home]').forEach(select => select.addEventListener('change', () => save({ [select.dataset.home]: select.dataset.home === 'tiles' ? Number(select.value) : select.value })));
  root.querySelectorAll('input[data-home]').forEach(input => input.addEventListener('change', () => save({ [input.dataset.home]: input.checked })));
  root.querySelectorAll('input[data-home-section]').forEach(input => input.addEventListener('change', () => save({ sections: { [input.dataset.homeSection]: input.checked } })));
  if (extension) chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.home) { home = sanitizeHome(changes.home.newValue); render(); } });
  render();
}
