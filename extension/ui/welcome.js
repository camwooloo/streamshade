import { sanitizeSettings } from '../shared.js';
import { personalization } from './personalization.js';
import { githubLink } from './github-link.js';
import { qolSections } from './qol-settings.js';
import { homeControls, wireHomeControls } from './home-controls.js';
import { wireAppearanceControls } from './appearance-controls.js';
const extension = Boolean(globalThis.chrome?.storage?.local);
const stepNames = ['Welcome', 'Playback', 'Extras', 'Home page', 'Appearance', 'Player', 'Chat', 'Sidebar', 'Browsing', 'Channels', 'Alerts & sync', 'Review'];
const lastStep = stepNames.length - 1;
let step = 0;
let draft;
let saving = false;
const dirty = new Set();
const next = document.querySelector('#setup-next');
const back = document.querySelector('#setup-back');
document.querySelector('.topbar').insertAdjacentHTML('beforeend', githubLink);
document.querySelector('.setup-progress').innerHTML = stepNames.map((name, index) => `<span data-step="${index}" aria-label="${index + 1}: ${name}">${String(index + 1).padStart(2, '0')} <b>${name}</b></span>`).join('');
function toggle(key, title, description) {
  return `<label class="setting-row" for="${key}"><span class="setting-copy"><strong>${title}</strong><span>${description}</span></span><input id="${key}" class="switch" type="checkbox" data-choice="${key}"><span class="switch-track" aria-hidden="true"></span></label>`;
}
function select(key, title, description, symbol, options) {
  return `<label class="setting-row select-row" for="${key}"><span class="setting-copy"><strong>${title}</strong><span>${description}</span></span><select id="${key}" data-choice="${key}" aria-label="${title}">${options.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label>`;
}
function text(key, title, description, symbol, placeholder) {
  return `<label class="setting-row text-row" for="${key}"><span class="setting-copy"><strong>${title}</strong><span>${description}</span></span><textarea id="${key}" data-choice="${key}" rows="2" spellcheck="false" placeholder="${placeholder}" aria-label="${title}"></textarea></label>`;
}
document.querySelector('#setup-toggles').innerHTML = toggle('enabled', 'Enable Streamshade', 'Apply stream protection and your selected Twitch improvements.');
const extras = document.createElement('section');
extras.className = 'setup-step'; extras.dataset.panel = '2'; extras.hidden = true;
extras.innerHTML = `<span class="eyebrow">LITTLE UPGRADES</span><h1 tabindex="-1">The little <em>extras.</em></h1><p class="setup-lead">Choose the helpers you want alongside your stream.</p><div class="settings-list">${toggle('autoClaimDrops', 'Claim Twitch Drops', 'Claim Drops as soon as you have earned them. Some games need a linked account first.')}${toggle('autoClaim', 'Claim bonus points', 'Automatically collect available channel-point bonuses. Never spend points.')}${toggle('showIndicator', 'Show player status', 'A quiet heads-up when Streamshade steps in.')}${toggle('recordingFallback', 'Play the recording when every stream has ads', 'Keeps the picture moving, a little behind live, instead of pausing.')}${toggle('muteFallback', 'Mute ads that slip through', 'If Twitch plays an ad anyway, keep it silent.')}</div>`;
const review = document.querySelector('[data-panel="6"]');
review.dataset.panel = String(lastStep);
review.before(extras);
// Reuse the settings-page controls so onboarding offers every feature.
const container = document.createElement('div');
container.innerHTML = personalization(toggle, () => '') + qolSections({ toggle, icon: () => '', select, text });
const group = id => container.querySelector(`#${id}`);
// The home page gets a step of its own, with a preview and its layout choices.
const homeStep = document.createElement('section');
homeStep.className = 'setup-step setup-home'; homeStep.hidden = true;
homeStep.innerHTML = `<span class="eyebrow">NEW · EXPERIMENTAL</span><h1 tabindex="-1">A home page that’s <em>all yours.</em></h1><p class="setup-lead">Swap Twitch’s front page for your favourites and the channels you follow, in your sidebar order, with drops, schedules and the categories you follow. No recommendations unless you add them back.</p>
<div class="setup-home-sketch" aria-hidden="true"><div class="setup-home-wall"><i class="fav"></i><i class="fav"></i><i></i><i></i></div><div class="setup-home-side"><b></b><b></b><b></b><b></b><b></b></div><div class="setup-home-strip"><span></span><span></span><span></span><span></span><span></span><span></span></div></div>
<div class="settings-list">${toggle('experimentalHome', 'Use the new home page', 'You can switch back at any time from the toolbar button or settings.')}</div>
<div class="setup-home-options" id="setup-home-options"><h2 class="setup-subhead">Make it yours</h2><div class="settings-list">${homeControls(() => '')}</div><p class="setup-home-more"><a href="home.html" target="_blank">See how the new home page works ↗</a></p></div>`;
homeStep.querySelectorAll('[data-home], [data-home-section]').forEach(node => node.closest('label')?.querySelector('.setting-icon')?.remove());
const steps = [
  [homeStep],
  [group('appearance')],
  [group('player'), group('vods')],
  [group('chat'), group('chat-plus')],
  [group('sidebar')],
  [group('browsing'), group('filters')],
  [group('channel')],
  [group('alerts'), group('backup')]
];
group('backup')?.querySelector('.backup-row')?.remove();
steps.forEach(([panel, ...more], index) => {
  panel.className = panel === homeStep ? 'setup-step setup-home' : 'setup-step'; panel.dataset.panel = String(index + 3); panel.hidden = true;
  panel.removeAttribute('id');
  const title = panel.querySelector('h2:not(.setup-subhead)');
  if (title) { const heading = document.createElement('h1'); heading.tabIndex = -1; heading.textContent = title.textContent; title.replaceWith(heading); }
  for (const extra of more) {
    if (!extra) continue;
    const label = extra.querySelector('.eyebrow')?.textContent.split('/')[0].trim();
    const sub = document.createElement('h2'); sub.className = 'setup-subhead'; sub.textContent = label ? label.charAt(0) + label.slice(1).toLowerCase() : '';
    panel.append(sub, extra.querySelector('.settings-list'));
  }
  panel.querySelectorAll('.setting-icon').forEach(node => node.remove());
  panel.querySelectorAll('[data-setting]').forEach(input => { input.dataset.choice = input.dataset.setting; input.removeAttribute('data-setting'); });
  review.before(panel);
});
const homeToggle = homeStep.querySelector('#experimentalHome');
const showHomeOptions = () => { homeStep.querySelector('#setup-home-options').hidden = !homeToggle.checked; };
homeToggle.addEventListener('change', showHomeOptions);
wireHomeControls(homeStep);
// Background, accent and logo are saved straight away under their own key, like in the popup.
const appearanceStep = document.querySelector('#look-background')?.closest('.setup-step');
if (appearanceStep) wireAppearanceControls(appearanceStep);
const inputs = [...document.querySelectorAll('[data-choice]')];
const choices = inputs.map(input => [input.dataset.choice, input.closest('label').querySelector('strong').textContent, input]);
const shown = (key, input) => input.tagName === 'SELECT' ? input.selectedOptions[0]?.textContent || '' : input.tagName === 'TEXTAREA' ? (draft[key] || 'None') : draft[key] ? 'On' : 'Off';
async function read() {
  if (extension) return chrome.storage.local.get(['settings', 'onboarding']);
  try { return JSON.parse(localStorage.getItem('streamshade-preview') || '{}'); } catch { return {}; }
}
function render(focus = true) {
  document.querySelectorAll('[data-panel]').forEach(panel => { panel.hidden = Number(panel.dataset.panel) !== step; });
  document.querySelectorAll('[data-step]').forEach(item => { if (Number(item.dataset.step) === step) item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current'); });
  back.hidden = step === 0;
  next.textContent = step === 0 ? 'Make it mine →' : step === lastStep ? 'Finish setup ✓' : `Next: ${stepNames[step + 1]} →`;
  document.querySelector('#step-count').textContent = `${step + 1} / ${stepNames.length}`;
  if (step === lastStep) {
    const rows = [['Playback mode', { adaptive: 'Smart quality', swap: 'Low-bandwidth', mute: 'Mute ads' }[draft.mode]], ...choices.map(([key, title, input]) => [title, shown(key, input)])];
    document.querySelector('#setup-review').replaceChildren(...rows.flatMap(([title, value]) => { const dt = document.createElement('dt'); const dd = document.createElement('dd'); dt.textContent = title; dd.textContent = value; return [dt, dd]; }));
  }
  if (focus) { document.querySelector(`[data-panel="${step}"] h1`).focus(); window.scrollTo(0, 0); }
}
// Live alerts need optional Chrome permissions, asked for straight from the click.
const livePermissions = { permissions: ['notifications'], origins: ['https://gql.twitch.tv/*'] };
inputs.forEach(input => input.addEventListener('change', () => {
  const key = input.dataset.choice;
  if (extension && input.checked && (key === 'liveNotifications' || key === 'liveBadge') && chrome.permissions) {
    chrome.permissions.request(livePermissions).then(granted => {
      if (granted) { draft[key] = true; dirty.add(key); } else input.checked = false;
    }).catch(() => { input.checked = false; });
    return;
  }
  draft[key] = input.type === 'checkbox' ? input.checked : input.value;
  dirty.add(key);
}));
document.querySelectorAll('[name="mode"]').forEach(input => input.addEventListener('change', () => { draft.mode = input.value; dirty.add('mode'); }));
back.addEventListener('click', () => { if (!saving) { step--; render(); } });
next.addEventListener('click', async () => {
  if (saving || !draft) return;
  if (step < lastStep) { step++; render(); return; }
  saving = true; next.disabled = true; back.disabled = true;
  try {
    const latest = await read();
    // Preserve simultaneous changes from another settings tab unless edited here.
    const patch = Object.fromEntries([...dirty].map(key => [key, draft[key]]));
    const settings = sanitizeSettings({ ...latest.settings, ...patch });
    const onboarding = { ...latest.onboarding, completedAt: Date.now(), version: 2 };
    if (extension) await chrome.storage.local.set({ settings, onboarding });
    else localStorage.setItem('streamshade-preview', JSON.stringify({ ...latest, settings, onboarding }));
    review.hidden = true;
    document.querySelector('#setup-actions').hidden = true;
    document.querySelector('#setup-done').hidden = false;
    document.querySelector('#setup-done h1').focus(); window.scrollTo(0, 0);
    document.querySelector('#setup-error').hidden = true;
  } catch {
    const error = document.querySelector('#setup-error'); error.textContent = 'Your preferences could not be saved. Please try finishing setup again.'; error.hidden = false;
    saving = false; next.disabled = false; back.disabled = false;
  }
});
try {
  const stored = await read(); draft = sanitizeSettings(stored.settings);
  if (!stored.onboarding?.completedAt && !draft.hideTurbo) { draft.hideTurbo = true; dirty.add('hideTurbo'); }
  inputs.forEach(input => { if (input.type === 'checkbox') input.checked = draft[input.dataset.choice]; else input.value = draft[input.dataset.choice]; });
  document.querySelectorAll('[name="mode"]').forEach(input => { input.checked = draft.mode === input.value; });
  showHomeOptions();
  next.disabled = false; render(false);
} catch {
  const error = document.querySelector('#setup-error'); error.textContent = 'Could not load your preferences. Reload this page to retry.'; error.hidden = false;
}
