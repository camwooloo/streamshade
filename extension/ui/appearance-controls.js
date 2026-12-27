// Background, accent colour and logo, shown in the popup and settings page.
// They are stored under the separate `appearance` key (and a custom logo image
// under `appearanceLogo`), so they don't use data-setting. The same choices
// are in the appearance menu that opens from Twitch's top bar.
import { APPEARANCE_ACCENTS, APPEARANCE_BACKGROUNDS, APPEARANCE_DEFAULTS, APPEARANCE_LOGO_LIMIT, sanitizeAppearance, sanitizeLogo } from '../shared.js';

const extension = typeof chrome !== 'undefined' && chrome.storage;
const logoNames = { twitch: 'Twitch', streamshade: 'Streamshade', custom: 'My own image' };

export function appearanceControls(icon) {
  const select = (id, key, title, description, options) => `<label class="setting-row select-row" for="${id}"><span class="setting-icon">${icon('spark')}</span><span class="setting-copy"><strong>${title}</strong><span>${description}</span></span><select id="${id}" data-appearance="${key}" aria-label="${title}">${options.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label>`;
  const colour = (id, key, title, description) => `<label class="setting-row select-row colour-row" for="${id}"><span class="setting-icon">${icon('sliders')}</span><span class="setting-copy"><strong>${title}</strong><span>${description}</span></span><input type="color" id="${id}" data-appearance="${key}" aria-label="${title}"></label>`;
  return select('look-background', 'background', 'Background', 'OLED pitch black or another dark colour across Twitch. Shows in Twitch’s dark mode.', Object.entries(APPEARANCE_BACKGROUNDS).map(([id, item]) => [id, id === 'twitch' ? 'Twitch default' : item.name]))
    + colour('look-custom-background', 'customBackground', 'Custom background colour', 'Used when Background is Custom. Light colours are darkened so text stays readable.')
    + select('look-accent', 'accent', 'Accent colour', 'Buttons, links, toggles and highlights.', Object.entries(APPEARANCE_ACCENTS).map(([id, item]) => [id, id === 'twitch' ? 'Twitch purple (default)' : item.name]))
    + colour('look-custom-accent', 'customAccent', 'Custom accent colour', 'Used when Accent colour is Custom.')
    + select('look-logo', 'logo', 'Logo', 'The logo in Twitch’s top-left corner.', Object.entries(logoNames))
    + `<div class="setting-row backup-row"><span class="setting-icon">${icon('screen')}</span><span class="setting-copy"><strong>Your logo image</strong><span id="look-logo-status">PNG, JPEG, WebP or SVG. It is shrunk to a small icon and kept in this browser.</span></span><span class="backup-actions"><img id="look-logo-preview" alt="" width="28" height="28" hidden><button type="button" class="text-button" id="look-logo-upload">Upload</button><button type="button" class="text-button" id="look-logo-remove" hidden>Remove</button><input type="file" id="look-logo-file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" hidden></span></div>`
    + `<div class="setting-row backup-row"><span class="setting-icon">${icon('reset')}</span><span class="setting-copy"><strong>Reset appearance</strong><span>Back to Twitch’s own colours and logo.</span></span><span class="backup-actions"><button type="button" class="text-button" id="look-reset">Reset</button></span></div>`;
}

// Shrink an uploaded image to a small icon so it fits comfortably in storage.
export async function shrinkLogo(blob) {
  if (blob.size > 5_000_000) throw new Error('too large');
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = url; });
    const size = 96, w = img.naturalWidth || size, h = img.naturalHeight || size, ratio = Math.min(1, size / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * ratio)); canvas.height = Math.max(1, Math.round(h * ratio));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    let data = canvas.toDataURL('image/png');
    if (data.length > APPEARANCE_LOGO_LIMIT) data = canvas.toDataURL('image/webp', 0.85);
    if (!sanitizeLogo(data)) throw new Error('too large');
    return data;
  } finally { URL.revokeObjectURL(url); }
}

export async function wireAppearanceControls(root = document) {
  if (!root.querySelector('[data-appearance]')) return;
  const read = async () => extension ? chrome.storage.local.get(['appearance', 'appearanceLogo']) : JSON.parse(localStorage.getItem('streamshade-appearance') || '{}');
  const stored = await read();
  let look = sanitizeAppearance(stored.appearance);
  let logo = sanitizeLogo(stored.appearanceLogo);
  const status = root.querySelector('#look-logo-status');
  const defaultStatus = status?.textContent || '';
  const render = () => {
    root.querySelectorAll('[data-appearance]').forEach(input => { if (document.activeElement !== input || input.tagName === 'SELECT') input.value = look[input.dataset.appearance]; });
    root.querySelector('#look-custom-background')?.closest('.setting-row').classList.toggle('muted-row', look.background !== 'custom');
    root.querySelector('#look-custom-accent')?.closest('.setting-row').classList.toggle('muted-row', look.accent !== 'custom');
    const preview = root.querySelector('#look-logo-preview');
    if (preview) { preview.hidden = !logo; if (logo) preview.src = logo; else preview.removeAttribute('src'); }
    const remove = root.querySelector('#look-logo-remove');
    if (remove) remove.hidden = !logo;
    const upload = root.querySelector('#look-logo-upload');
    if (upload) upload.textContent = logo ? 'Change' : 'Upload';
  };
  const write = async patch => {
    if (extension) await chrome.storage.local.set(patch);
    else localStorage.setItem('streamshade-appearance', JSON.stringify({ appearance: look, appearanceLogo: logo }));
  };
  const save = async patch => { look = sanitizeAppearance({ ...look, ...patch }); await write({ appearance: look }); render(); };
  root.querySelectorAll('select[data-appearance]').forEach(select => select.addEventListener('change', () => {
    // Picking "My own image" with no image yet asks for one first.
    if (select.dataset.appearance === 'logo' && select.value === 'custom' && !logo) { select.value = look.logo; root.querySelector('#look-logo-file')?.click(); return; }
    save({ [select.dataset.appearance]: select.value });
  }));
  root.querySelectorAll('input[data-appearance]').forEach(input => {
    const kind = input.dataset.appearance === 'customBackground' ? 'background' : 'accent';
    input.addEventListener('change', () => save({ [input.dataset.appearance]: input.value, [kind]: 'custom' }));
  });
  root.querySelector('#look-logo-upload')?.addEventListener('click', () => root.querySelector('#look-logo-file').click());
  root.querySelector('#look-logo-file')?.addEventListener('change', async event => {
    const [file] = event.target.files; event.target.value = '';
    if (!file) return;
    try {
      logo = await shrinkLogo(file);
      look = sanitizeAppearance({ ...look, logo: 'custom' });
      await write({ appearanceLogo: logo, appearance: look });
      if (status) status.textContent = defaultStatus;
      render();
    } catch { if (status) status.textContent = 'Couldn’t use that image. Try a PNG, JPEG or SVG under 5 MB.'; }
  });
  root.querySelector('#look-logo-remove')?.addEventListener('click', async () => {
    logo = '';
    look = sanitizeAppearance({ ...look, logo: look.logo === 'custom' ? 'twitch' : look.logo });
    if (extension) await chrome.storage.local.remove('appearanceLogo');
    await write({ appearance: look });
    render();
  });
  root.querySelector('#look-reset')?.addEventListener('click', () => save({ background: APPEARANCE_DEFAULTS.background, accent: APPEARANCE_DEFAULTS.accent, logo: APPEARANCE_DEFAULTS.logo }));
  if (extension) chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.appearance) look = sanitizeAppearance(changes.appearance.newValue);
    if (changes.appearanceLogo) logo = sanitizeLogo(changes.appearanceLogo.newValue);
    if (changes.appearance || changes.appearanceLogo) render();
  });
  render();
}
