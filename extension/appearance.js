// Appearance: backgrounds (OLED black and other dark colours), an accent colour
// and the logo in the top-left corner, with a menu behind a button in Twitch's
// top bar. Twitch styles everything through --color-* custom properties, so the
// theme is a style sheet that re-points those properties. Which property holds
// which shade is read from Twitch's own computed values, not hard-coded, so the
// accent follows Twitch into light mode and survives renamed properties.
(() => {
  'use strict';
  const { defaults: appearanceDefaults, backgrounds, accents } = globalThis.StreamshadeAppearance;
  const settingsDefaults = globalThis.StreamshadeDefaults;
  const root = document.documentElement;
  let settings = { ...settingsDefaults };
  let look = { ...appearanceDefaults };
  let customLogo = '';
  let ready = false;

  // ---- Colour helpers ------------------------------------------------------
  const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
  function parseColour(text) {
    const value = String(text || '').trim().toLowerCase();
    let match = value.match(/^#([0-9a-f]{3})$/);
    if (match) return match[1].split('').map(c => parseInt(c + c, 16));
    match = value.match(/^#([0-9a-f]{6})(?:ff)?$/);
    if (match) return [0, 2, 4].map(i => parseInt(match[1].slice(i, i + 2), 16));
    match = value.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+(1|1\.0+))?\s*\)$/);
    if (match) return match.slice(1, 4).map(Number);
    return null;
  }
  const toHex = rgb => '#' + rgb.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  const key = text => { const rgb = parseColour(text); return rgb ? toHex(rgb) : null; };
  function toHsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h / 6, s, l];
  }
  function fromHsl([h, s, l]) {
    if (!s) return [l * 255, l * 255, l * 255];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const hue = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return [hue(h + 1 / 3) * 255, hue(h) * 255, hue(h - 1 / 3) * 255];
  }
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const luminance = rgb => { const [r, g, b] = rgb.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

  // ---- What the theme should be -------------------------------------------
  // Backgrounds stay dark, so Twitch's light text stays readable.
  function backgroundColour() {
    if (!settings.enabled || look.background === 'twitch') return null;
    const hex = look.background === 'custom' ? look.customBackground : backgrounds[look.background]?.color;
    const rgb = parseColour(hex);
    if (!rgb) return null;
    const [h, s, l] = toHsl(rgb);
    return fromHsl([h, s, Math.min(l, 0.16)]);
  }
  function accentColour() {
    if (!settings.enabled || look.accent === 'twitch') return null;
    return parseColour(look.accent === 'custom' ? look.customAccent : accents[look.accent]?.color);
  }
  const logoChoice = () => (!settings.enabled || look.logo === 'twitch' || (look.logo === 'custom' && !customLogo)) ? 'twitch' : look.logo;

  // Twitch's dark greys, from the page background up to raised controls, and how
  // far each one is lifted from the chosen colour. OLED keeps the big surfaces black.
  const greys = { '#0e0e10': [0, 0], '#18181b': [0.035, 0], '#1f1f23': [0.065, 0.05], '#26262c': [0.1, 0.08], '#2f2f35': [0.135, 0.11], '#323239': [0.15, 0.12], '#3b3b44': [0.19, 0.16], '#53535f': [0.3, 0.28] };

  // ---- Reading Twitch's palette -------------------------------------------
  const coreNames = ['--color-background-body', '--color-background-base', '--color-background-alt', '--color-background-alt-2', '--color-background-float', '--color-background-input', '--color-background-input-focus', '--color-background-social-column', '--color-data-background-chart', '--color-data-background-gauge', '--color-background-snackbar-info', '--color-background-ftue-tooltip', '--color-background-pill', '--color-background-placeholder-walk', '--color-accent', '--color-twitch-purple', '--color-text-link', '--color-text-link-hover', '--color-text-brand', '--color-background-button-primary-default', '--color-background-button-primary-hover', '--color-background-button-primary-active', '--color-background-interactable-selected', '--color-border-brand', '--color-fill-brand', '--color-background-accent', '--color-text-button-primary', '--color-text-button-brand', '--color-text-interactable-selected', '--color-text-button-focus', ...Array.from({ length: 15 }, (_, i) => `--color-twitch-purple-${i + 1}`)];
  const names = new Set(coreNames);
  const scannedSheets = new WeakSet();
  function collectNames() {
    let added = false;
    const visit = rules => {
      for (const rule of rules) {
        if (rule.cssRules) visit(rule.cssRules);
        if (!rule.style) continue;
        for (let i = 0; i < rule.style.length; i++) { const name = rule.style[i]; if (name.startsWith('--color-') && !names.has(name)) { names.add(name); added = true; } }
      }
    };
    for (const sheet of document.styleSheets) {
      if (scannedSheets.has(sheet) || sheet.ownerNode?.id === 'ss-appearance-theme') continue;
      try { visit(sheet.cssRules); scannedSheets.add(sheet); } catch { scannedSheets.add(sheet); }
    }
    return added;
  }
  let palette = null;
  function readPalette() {
    const style = themeStyle();
    style.disabled = true;
    const computed = getComputedStyle(root);
    const values = new Map();
    for (const name of names) { const value = key(computed.getPropertyValue(name)); if (value) values.set(name, value); }
    style.disabled = false;
    const purples = Array.from({ length: 15 }, (_, i) => values.get(`--color-twitch-purple-${i + 1}`));
    palette = { values, purples, dark: root.classList.contains('tw-root--theme-dark'), signature: [...values.values()].length + (values.get('--color-background-base') || '') };
    return palette;
  }

  // ---- Building the theme sheet -------------------------------------------
  function themeStyle() {
    let style = document.getElementById('ss-appearance-theme');
    if (!style) { style = document.createElement('style'); style.id = 'ss-appearance-theme'; (document.head || root).append(style); }
    else if (document.head && style.parentNode !== document.head) document.head.append(style);
    return style;
  }
  function accentScale(rgb, purples) {
    const [h, s, l] = toHsl(rgb);
    const anchor = toHsl(parseColour(purples[8] || '#9147ff'))[2];
    return purples.map((hex, i) => i === 8 ? toHex(rgb) : toHex(fromHsl([h, s, clamp(l + (toHsl(parseColour(hex || '#9147ff'))[2] - anchor), 0.02, 0.97)])));
  }
  function buildTheme() {
    if (!palette) readPalette();
    const background = backgroundColour();
    const accent = accentColour();
    const lines = [];
    let accentSoft = '';
    if (accent && palette.purples.every(Boolean)) {
      const scale = accentScale(accent, palette.purples);
      const map = new Map(palette.purples.map((hex, i) => [hex, scale[i]]));
      map.set('#9147ff', scale[8]);
      for (const [name, value] of palette.values) if (map.has(value)) lines.push(`${name}:${map.get(value)}!important`);
      if (luminance(accent) > 0.45) for (const name of ['--color-text-button-primary', '--color-text-button-brand', '--color-text-interactable-selected', '--color-text-button-focus']) lines.push(`${name}:#0e0e10!important`);
      accentSoft = scale[palette.dark ? 10 : 7];
      lines.push(`--ss-accent:${toHex(accent)}`, `--ss-accent-soft:${accentSoft}`, `--ss-accent-text:${luminance(accent) > 0.45 ? '#0e0e10' : '#ffffff'}`);
    }
    const bgLines = [];
    if (background && palette.dark) {
      const oled = look.background === 'oled';
      const [h, s] = toHsl(background);
      const light = fromHsl([h, Math.min(s, 0.3), 0.82]);
      for (const [name, value] of palette.values) {
        if (!greys[value] || !/background|fill-button|chart|gauge/.test(name) || /hover|active|focus-visible/.test(name) && !/input-focus/.test(name)) continue;
        bgLines.push(`${name}:${toHex(mix(background, light, greys[value][oled ? 1 : 0]))}!important`);
      }
      bgLines.push(`--ss-bg:${toHex(background)}`);
    }
    const scope = 'html.ss-look, html.ss-look [class*="tw-root--theme"]';
    const darkScope = 'html.ss-look-bg.tw-root--theme-dark, html.ss-look-bg.tw-root--theme-dark .tw-root--theme-dark';
    return (lines.length ? `${scope}{${lines.join(';')}}\n` : '') + (bgLines.length ? `${darkScope}{${bgLines.join(';')}}\n` : '');
  }
  let lastCss = null;
  function applyTheme(render = true) {
    if (!ready) return;
    const css = buildTheme();
    const style = themeStyle();
    if (css !== lastCss) { style.textContent = css; lastCss = css; }
    root.classList.toggle('ss-look', Boolean(accentColour()));
    root.classList.toggle('ss-look-bg', Boolean(backgroundColour()));
    root.classList.toggle('ss-look-oled', Boolean(backgroundColour()) && look.background === 'oled');
    root.classList.toggle('ss-look-logo', logoChoice() !== 'twitch');
    placeLogo(); placeButton(); if (render && menu?.isConnected) renderMenu();
  }

  // Twitch adds style sheets as you move around, and switches theme by class.
  let refreshTimer = 0;
  function refreshSoon() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      const added = collectNames();
      const before = palette && palette.signature + palette.dark;
      readPalette();
      if (added || before !== palette.signature + palette.dark) applyTheme();
    }, 120);
  }
  new MutationObserver(refreshSoon).observe(root, { attributes: true, attributeFilter: ['class'] });
  const headWatch = new MutationObserver(records => { if (records.some(record => [...record.addedNodes].some(node => node.nodeName === 'STYLE' || node.nodeName === 'LINK') && ![...record.addedNodes].every(node => node.id === 'ss-appearance-theme'))) refreshSoon(); });
  const watchHead = () => { if (document.head) headWatch.observe(document.head, { childList: true }); };
  if (document.head) watchHead(); else document.addEventListener('DOMContentLoaded', watchHead, { once: true });
  window.addEventListener('load', refreshSoon, { once: true });

  // ---- Logo ---------------------------------------------------------------
  const markSvg = '<svg viewBox="0 0 128 128" aria-hidden="true"><rect width="128" height="128" rx="34" fill="#111d20"/><path d="M29 34h52c10 0 18 8 18 18v30H77V57H29z" fill="#b9f6cf"/><path d="M29 58h22v15h48v22H47c-10 0-18-8-18-18z" fill="#69c9a4"/><path d="m58 55 19 10-19 10z" fill="#111d20"/></svg>';
  const glitchSvg = '<svg viewBox="0 0 40 40" aria-hidden="true"><polygon points="13 8 8 13 8 31 14 31 14 36 19 31 23 31 32 22 32 8" fill="#fff"/><polygon points="26 25 30 21 30 10 14 10 14 25 18 25 18 29 22 25" fill="#9147ff"/><path d="M20 14h2v6h-2zM25 14h2v6h-2z" fill="#fff"/></svg>';
  function logoNode(choice) {
    const node = document.createElement('span');
    node.className = 'ss-logo'; node.dataset.logo = choice;
    if (choice === 'custom') { const img = document.createElement('img'); img.alt = ''; img.src = customLogo; node.append(img); }
    else node.innerHTML = markSvg;
    return node;
  }
  function placeLogo() {
    const choice = logoChoice();
    for (const link of document.querySelectorAll('[data-a-target="home-link"]')) {
      const current = link.querySelector(':scope > .ss-logo');
      if (choice === 'twitch') { current?.remove(); continue; }
      if (current && current.dataset.logo === choice && (choice !== 'custom' || current.firstElementChild?.getAttribute('src') === customLogo)) continue;
      current?.remove();
      link.append(logoNode(choice));
    }
  }

  // ---- Top-bar button -----------------------------------------------------
  const paletteIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.2 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4A4.6 4.6 0 0 0 21 9.8C20.6 5.9 16.7 3 12 3Z"/><circle cx="7.5" cy="11.5" r="1.2" fill="currentColor"/><circle cx="10.5" cy="7.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="7.5" r="1.2" fill="currentColor"/></svg>';
  let button = null;
  function placeButton() {
    const menuRoot = document.querySelector('.top-nav__menu');
    if (!settings.enabled || !settings.showAppearanceButton || !menuRoot) { button?.remove(); closeMenu(); return; }
    const user = menuRoot.querySelector('[data-a-target="user-menu-toggle"]') || menuRoot.querySelector('[data-a-target="login-button"]');
    let item = user;
    while (item && item.parentElement && item.parentElement.childElementCount < 2 && item.parentElement !== menuRoot) item = item.parentElement;
    const row = item?.parentElement && item.parentElement !== menuRoot ? item.parentElement : menuRoot.lastElementChild;
    if (!row) return;
    if (!button) {
      button = document.createElement('button');
      button.type = 'button'; button.className = 'ss-look-button';
      button.setAttribute('aria-label', 'Appearance'); button.title = 'Appearance';
      button.setAttribute('aria-haspopup', 'dialog'); button.setAttribute('aria-expanded', 'false');
      button.innerHTML = paletteIcon;
      button.addEventListener('click', event => { event.stopPropagation(); if (menu?.isConnected) closeMenu(); else openMenu(); });
    }
    // Sit just after the farm button when it is there, otherwise first in the row.
    const farmer = row.querySelector(':scope > .ss-farmer-link');
    if (farmer) { if (farmer.nextElementSibling !== button) farmer.after(button); }
    else if (row.firstElementChild !== button) row.prepend(button);
  }

  // ---- The menu -----------------------------------------------------------
  let menu = null;
  let saveTimer = 0;
  function save(patch, now = false, render = true) {
    look = { ...look, ...patch };
    applyTheme(render);
    clearTimeout(saveTimer);
    const write = () => chrome.storage.local.set({ appearance: look }).catch(() => {});
    if (now) write(); else saveTimer = setTimeout(write, 200);
  }
  const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text) node.textContent = text; return node; };
  function swatchPreview(colour) {
    const preview = el('span', 'ss-look-preview');
    const rgb = parseColour(colour);
    if (rgb) {
      const [h, s] = toHsl(rgb), light = fromHsl([h, Math.min(s, 0.3), 0.82]);
      preview.style.setProperty('--p0', toHex(rgb)); preview.style.setProperty('--p1', toHex(mix(rgb, light, 0.06))); preview.style.setProperty('--p2', toHex(mix(rgb, light, 0.14)));
    }
    preview.append(el('i'), el('b'), el('b'));
    return preview;
  }
  function section(title, note) {
    const wrap = el('section', 'ss-look-section');
    const head = el('div', 'ss-look-section-head');
    head.append(el('h3', '', title));
    if (note) head.append(el('span', 'ss-look-note', note));
    wrap.append(head);
    return wrap;
  }
  // A native colour picker inside a label: the menu is not rebuilt while it is
  // open, or the picker would close under the pointer.
  function colourInput(value, label, onInput, onOpen) {
    const input = el('input', 'ss-look-colour');
    input.type = 'color'; input.value = value; input.setAttribute('aria-label', label);
    input.addEventListener('input', () => onInput(input.value, false));
    input.addEventListener('change', () => onInput(input.value, true));
    input.addEventListener('click', () => onOpen());
    return input;
  }
  function renderMenu() {
    const scroll = menu.querySelector('.ss-look-body');
    const keepScroll = scroll?.scrollTop || 0;
    const focusedId = document.activeElement && menu.contains(document.activeElement) ? document.activeElement.dataset.focusId : null;
    menu.replaceChildren();
    const head = el('header', 'ss-look-head');
    const titles = el('div');
    titles.append(el('strong', '', 'Appearance'), el('span', '', 'Changes show straight away and are saved in this browser.'));
    const close = el('button', 'ss-look-close'); close.type = 'button'; close.setAttribute('aria-label', 'Close'); close.dataset.focusId = 'close';
    close.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    close.addEventListener('click', closeMenu);
    head.append(titles, close);
    const body = el('div', 'ss-look-body');

    // Background
    const bg = section('Background', palette && !palette.dark ? 'Shows when Twitch is in dark mode' : '');
    const bgGrid = el('div', 'ss-look-grid');
    for (const [id, item] of Object.entries(backgrounds)) {
      const custom = id === 'custom';
      const tile = el(custom ? 'label' : 'button', 'ss-look-tile');
      if (!custom) { tile.type = 'button'; tile.dataset.focusId = `bg-${id}`; tile.setAttribute('aria-pressed', String(look.background === id)); }
      else tile.classList.toggle('is-on', look.background === 'custom');
      const colour = id === 'twitch' ? '#18181b' : custom ? look.customBackground : item.color;
      tile.append(swatchPreview(colour), el('span', 'ss-look-label', item.name));
      if (custom) {
        const input = colourInput(look.customBackground, 'Custom background colour', (value, done) => {
          save({ background: 'custom', customBackground: value }, done, done);
          if (!done) tile.querySelector('.ss-look-preview')?.replaceWith(swatchPreview(value));
        }, () => { if (look.background !== 'custom') save({ background: 'custom' }, true, false); });
        input.dataset.focusId = 'bg-custom';
        input.setAttribute('aria-pressed', String(look.background === 'custom'));
        tile.append(input);
      } else tile.addEventListener('click', () => save({ background: id }, true));
      bgGrid.append(tile);
    }
    bg.append(bgGrid);
    if (look.background === 'custom') bg.append(el('p', 'ss-look-hint', 'Very light colours are darkened a little so text stays readable.'));

    // Accent
    const ac = section('Accent colour', 'Buttons, links and highlights');
    const dots = el('div', 'ss-look-dots');
    for (const [id, item] of Object.entries(accents)) {
      const custom = id === 'custom';
      const dot = el(custom ? 'label' : 'button', 'ss-look-dot');
      dot.title = item.name;
      if (!custom) { dot.type = 'button'; dot.dataset.focusId = `accent-${id}`; dot.setAttribute('aria-label', item.name); dot.setAttribute('aria-pressed', String(look.accent === id)); }
      if (custom) {
        dot.classList.add('ss-look-dot--custom');
        dot.classList.toggle('is-on', look.accent === 'custom');
        dot.style.setProperty('--dot', look.customAccent);
        const input = colourInput(look.customAccent, 'Custom accent colour', (value, done) => { save({ accent: 'custom', customAccent: value }, done, done); dot.style.setProperty('--dot', value); },
          () => { if (look.accent !== 'custom') save({ accent: 'custom' }, true, false); });
        input.dataset.focusId = 'accent-custom';
        input.setAttribute('aria-pressed', String(look.accent === 'custom'));
        dot.append(input);
      } else { dot.style.setProperty('--dot', item.color); dot.addEventListener('click', () => save({ accent: id }, true)); }
      dots.append(dot);
    }
    ac.append(dots);

    // Logo
    const lg = section('Logo', 'Top-left corner');
    const logos = el('div', 'ss-look-logos');
    const file = el('input'); file.type = 'file'; file.accept = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml'; file.hidden = true;
    file.addEventListener('change', () => { if (file.files?.[0]) uploadLogo(file.files[0]); });
    for (const [id, label] of [['twitch', 'Twitch'], ['streamshade', 'Streamshade'], ['custom', customLogo ? 'Your logo' : 'Upload your own']]) {
      const tile = el('button', 'ss-look-logo-tile'); tile.type = 'button'; tile.dataset.focusId = `logo-${id}`;
      tile.setAttribute('aria-pressed', String(look.logo === id && (id !== 'custom' || Boolean(customLogo))));
      const art = el('span', 'ss-look-logo-art');
      if (id === 'twitch') art.innerHTML = glitchSvg;
      else if (id === 'streamshade') art.innerHTML = markSvg;
      else if (customLogo) { const img = el('img'); img.alt = ''; img.src = customLogo; art.append(img); }
      else art.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m-5 5 5-5 5 5M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2"/></svg>';
      tile.append(art, el('span', 'ss-look-label', label));
      tile.addEventListener('click', () => { if (id === 'custom' && !customLogo) file.click(); else save({ logo: id }, true); });
      logos.append(tile);
    }
    lg.append(logos, file);
    if (customLogo) {
      const actions = el('div', 'ss-look-logo-actions');
      const change = el('button', 'ss-look-text', 'Change image'); change.type = 'button'; change.addEventListener('click', () => file.click());
      const remove = el('button', 'ss-look-text', 'Remove'); remove.type = 'button';
      remove.addEventListener('click', () => { chrome.storage.local.remove('appearanceLogo').catch(() => {}); customLogo = ''; save({ logo: look.logo === 'custom' ? 'twitch' : look.logo }, true); });
      actions.append(change, remove);
      lg.append(actions);
    }
    const status = el('p', 'ss-look-hint ss-look-status'); status.setAttribute('role', 'status');
    lg.append(status);

    body.append(bg, ac, lg);
    const foot = el('footer', 'ss-look-foot');
    const reset = el('button', 'ss-look-text', 'Reset to Twitch'); reset.type = 'button';
    reset.addEventListener('click', () => save({ background: 'twitch', accent: 'twitch', logo: 'twitch' }, true));
    const more = el('button', 'ss-look-text ss-look-more', 'All Streamshade settings'); more.type = 'button';
    more.addEventListener('click', () => { chrome.runtime.sendMessage({ type: 'open-options' }).catch(() => {}); closeMenu(); });
    foot.append(reset, more);
    menu.append(head, body, foot);
    body.scrollTop = keepScroll;
    if (focusedId) menu.querySelector(`[data-focus-id="${focusedId}"]`)?.focus();
  }
  function positionMenu() {
    if (!menu || !button) return;
    const rect = button.getBoundingClientRect();
    menu.style.top = `${Math.round(rect.bottom + 8)}px`;
    menu.style.right = `${Math.max(8, Math.round(window.innerWidth - rect.right - 8))}px`;
  }
  function openMenu() {
    if (!palette) readPalette();
    menu = el('div', 'ss-look-menu');
    menu.id = 'ss-appearance-menu';
    menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Appearance');
    menu.addEventListener('click', event => event.stopPropagation());
    document.body.append(menu);
    renderMenu(); positionMenu();
    button?.setAttribute('aria-expanded', 'true');
    menu.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    document.addEventListener('click', closeMenu);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', positionMenu);
  }
  function closeMenu() {
    if (!menu) return;
    menu.remove(); menu = null;
    button?.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', closeMenu);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', positionMenu);
  }
  function onKey(event) {
    if (event.key === 'Escape' && menu) { event.stopPropagation(); closeMenu(); button?.focus(); }
  }

  // Uploads are shrunk to a small image so they load instantly and fit in storage.
  async function uploadLogo(blob) {
    const status = () => menu?.querySelector('.ss-look-status');
    if (blob.size > 5_000_000) { if (status()) status().textContent = 'That image is over 5 MB. Try a smaller one.'; return; }
    try {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = url; });
      const size = 96, ratio = Math.min(1, size / Math.max(img.naturalWidth || size, img.naturalHeight || size));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((img.naturalWidth || size) * ratio)); canvas.height = Math.max(1, Math.round((img.naturalHeight || size) * ratio));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      let data = canvas.toDataURL('image/png');
      if (data.length > 200000) data = canvas.toDataURL('image/webp', 0.85);
      if (data.length > 200000) throw new Error('too big');
      customLogo = data;
      await chrome.storage.local.set({ appearanceLogo: data });
      save({ logo: 'custom' }, true);
    } catch { if (status()) status().textContent = 'Couldn’t read that image. Try a PNG, JPEG or SVG.'; }
  }

  // ---- Start --------------------------------------------------------------
  const validLogo = value => typeof value === 'string' && value.length <= 200000 && /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(value) ? value : '';
  const cleanLook = value => {
    const input = value && typeof value === 'object' ? value : {};
    const hex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null;
    return {
      background: Object.hasOwn(backgrounds, input.background) ? input.background : appearanceDefaults.background,
      customBackground: hex(input.customBackground) || appearanceDefaults.customBackground,
      accent: Object.hasOwn(accents, input.accent) ? input.accent : appearanceDefaults.accent,
      customAccent: hex(input.customAccent) || appearanceDefaults.customAccent,
      logo: ['twitch', 'streamshade', 'custom'].includes(input.logo) ? input.logo : appearanceDefaults.logo
    };
  };
  chrome.storage.local.get(['settings', 'appearance', 'appearanceLogo']).then(stored => {
    settings = { ...settingsDefaults, ...stored.settings };
    look = cleanLook(stored.appearance);
    customLogo = validLogo(stored.appearanceLogo);
    ready = true;
    collectNames(); readPalette(); applyTheme();
  }).catch(() => {});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.settings) settings = { ...settingsDefaults, ...changes.settings.newValue };
    let changed = Boolean(changes.settings);
    if (changes.appearance) { const next = cleanLook(changes.appearance.newValue); if (JSON.stringify(next) !== JSON.stringify(look)) { look = next; changed = true; } }
    if (changes.appearanceLogo) { const next = validLogo(changes.appearanceLogo.newValue); if (next !== customLogo) { customLogo = next; changed = true; } }
    // Our own saves are already on screen; don't rebuild an open colour picker.
    if (changed) applyTheme();
  });
  // Twitch re-renders the top bar as you move around; put the button and logo back.
  setInterval(() => { if (ready) { placeLogo(); placeButton(); } }, 1000);
})();
