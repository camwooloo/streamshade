import { DEFAULTS, sanitizeSettings, HOME_DEFAULTS, HOME_TILES, sanitizeHome } from '../shared.js';
const extension = Boolean(globalThis.chrome?.storage?.local);
let settings = { ...DEFAULTS };
let home = sanitizeHome({});
const sectionNames = { wall: ['Your wall', 'Live favourites first, then followed channels'], alsoLive: ['Also live', 'Everyone else you follow who is live'], offline: ['Offline favourites', 'When each favourite was last live'], schedule: ['Schedule', 'Who is going live soon, with a Just started filter'], followedGames: ['Categories you follow', 'The games and categories you follow on Twitch'], drops: ['Drops', 'Campaigns, your progress and 24/7 channels'], categories: ['Top categories', 'The most watched games right now'], recommended: ['Twitch recommendations', 'Twitch’s own suggestions, shown below your channels'] };
const $ = id => document.getElementById(id);
async function read() {
  if (extension) return (await chrome.storage.local.get('settings')).settings;
  try { return JSON.parse(localStorage.getItem('streamshade-preview') || '{}').settings; } catch { return {}; }
}
function render() {
  const on = settings.enabled && settings.experimentalHome;
  $('status-title').textContent = on ? 'The new home page is on' : settings.experimentalHome ? 'Streamshade is paused' : 'The new home page is off';
  $('status-detail').textContent = on ? 'Open or reload twitch.tv to see your wall.' : settings.experimentalHome ? 'Turn Streamshade back on in settings to see your wall.' : 'Twitch shows its normal front page.';
  $('intro-status').classList.toggle('is-on', on);
  $('turn-on').hidden = settings.experimentalHome;
  $('turn-off').hidden = !settings.experimentalHome;
  $('open-twitch').hidden = !settings.experimentalHome;
  $('fav-note').hidden = settings.favouriteChannels;
}
function toast(message) {
  const node = $('toast'); node.textContent = message; node.classList.add('visible');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => node.classList.remove('visible'), 2600);
}
async function save(patch, message) {
  try {
    settings = sanitizeSettings({ ...sanitizeSettings(await read()), ...patch });
    if (extension) await chrome.storage.local.set({ settings });
    else localStorage.setItem('streamshade-preview', JSON.stringify({ settings }));
    render(); toast(message);
  } catch { toast('Could not save. Please try again.'); }
}
$('turn-on').addEventListener('click', () => save({ experimentalHome: true }, 'New home page on. Open twitch.tv to see it.'));
$('turn-off').addEventListener('click', () => save({ experimentalHome: false }, 'Back to the normal Twitch home page.'));
$('fav-on').addEventListener('click', () => save({ favouriteChannels: true }, 'Favourite channels on.'));
settings = sanitizeSettings(await read());
home = sanitizeHome(extension ? (await chrome.storage.local.get('home')).home : JSON.parse(localStorage.getItem('streamshade-home') || '{}'));
async function saveHome(patch) {
  home = sanitizeHome({ ...home, ...patch, sections: { ...home.sections, ...(patch.sections || {}) } });
  if (extension) await chrome.storage.local.set({ home }); else localStorage.setItem('streamshade-home', JSON.stringify(home));
  renderHome(); toast('Saved. Open twitch.tv to see it.');
}
const tiles = document.getElementById('tiles');
tiles.innerHTML = HOME_TILES.map(value => `<option value="${value}">${value}</option>`).join('');
tiles.addEventListener('change', () => saveHome({ tiles: Number(tiles.value) }));
const sectionBox = document.getElementById('pick-sections');
for (const key of Object.keys(HOME_DEFAULTS.sections)) {
  const label = document.createElement('label'); label.className = 'pick-section';
  const input = document.createElement('input'); input.type = 'checkbox'; input.dataset.section = key;
  input.addEventListener('change', () => saveHome({ sections: { [key]: input.checked } }));
  const copy = document.createElement('span'); const strong = document.createElement('strong'); strong.textContent = sectionNames[key][0];
  const small = document.createElement('small'); small.textContent = sectionNames[key][1] + (key === 'recommended' ? ' · off by default' : '');
  copy.append(strong, small); label.append(input, copy); sectionBox.append(label);
}
document.querySelectorAll('input[name="layout"]').forEach(input => input.addEventListener('change', () => saveHome({ layout: input.value })));
function renderHome() {
  document.querySelectorAll('input[name="layout"]').forEach(input => { input.checked = input.value === home.layout; });
  tiles.value = String(home.tiles);
  sectionBox.querySelectorAll('input').forEach(input => { input.checked = home.sections[input.dataset.section]; });
}
renderHome();
render();
if (extension) chrome.storage.local.set({ homeIntroSeen: Date.now() });
if (extension) chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.settings) { settings = sanitizeSettings(changes.settings.newValue); render(); }
  if (changes.home) { home = sanitizeHome(changes.home.newValue); renderHome(); }
});
