// Experimental home page. Replaces Twitch's front page with the viewer's own
// channels: live favourites first, everyone else they follow in sidebar order,
// a schedule, drops with 24/7 channels first and the top categories. Layout,
// tile count and every section are the viewer's choice; Twitch's own
// recommendations stay hidden unless they turn them back on.
(() => {
  'use strict';
  if (window.top !== window || location.hostname !== 'www.twitch.tv') return;
  const defaults = globalThis.StreamshadeDefaults;
  const homeDefaults = globalThis.StreamshadeHomeDefaults;
  const LAYOUTS = { wall: 'Wall', shelves: 'Shelves', compact: 'Compact' };
  const TILES = [1, 2, 3, 4, 6, 8];
  const SECTIONS = {
    wall: ['Your wall', 'Big tiles: live favourites first, then followed channels'],
    alsoLive: ['Also live', 'Everyone else you follow who is live'],
    offline: ['Offline favourites', 'When each favourite was last live'],
    schedule: ['Schedule', 'Going live soon, with a Just started filter'],
    followedGames: ['Categories you follow', 'The games and categories you follow on Twitch'],
    drops: ['Drops', 'Campaigns, your progress and 24/7 channels'],
    categories: ['Top categories', 'The most watched games right now'],
    recommended: ['Twitch recommendations', 'Twitch’s own suggestions, below your channels']
  };
  const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9L12 3Z"/></svg>';
  const PAIR = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="8" height="14" rx="2"/><rect x="13" y="5" width="8" height="14" rx="2"/></svg>';
  let settings = { ...defaults };
  let home = sanitize({});
  let favourites = [];
  let data = null;
  let requested = 0;
  let host = null;
  let signature = '';
  let previewTimer;
  let preview = null;
  let customising = false;
  let scheduleView = 'soon';
  let together = [];
  let overlay = null;

  function sanitize(input) {
    const sections = input && typeof input.sections === 'object' ? input.sections : {};
    return {
      layout: LAYOUTS[input?.layout] ? input.layout : homeDefaults.layout,
      tiles: TILES.includes(input?.tiles) ? input.tiles : homeDefaults.tiles,
      together: typeof input?.together === 'boolean' ? input.together : homeDefaults.together,
      sections: Object.fromEntries(Object.entries(homeDefaults.sections).map(([key, value]) => [key, typeof sections[key] === 'boolean' ? sections[key] : value]))
    };
  }
  const validFavourites = value => Array.isArray(value) ? value.filter(item => item && /^[a-z0-9_]{1,25}$/.test(item.login)) : [];
  const active = () => settings.enabled && settings.experimentalHome && /^\/?$/.test(location.pathname);
  function el(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content != null) node.textContent = content;
    return node;
  }
  function since(time) {
    if (!time) return '';
    const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    return hours < 48 ? `${hours}h ${String(minutes % 60).padStart(2, '0')}m` : `${Math.floor(hours / 24)}d`;
  }
  function until(time) {
    const minutes = Math.round((time - Date.now()) / 60000);
    if (minutes <= 0) return 'starting now';
    if (minutes < 60) return `in ${minutes}m`;
    const hours = Math.floor(minutes / 60);
    const at = new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return hours < 20 ? `in ${hours}h ${String(minutes % 60).padStart(2, '0')}m · ${at}` : `${new Date(time).toLocaleDateString([], { weekday: 'short' })} ${at}`;
  }
  function ago(time) {
    if (!time) return 'Offline';
    const hours = Math.floor((Date.now() - time) / 3600000);
    return hours < 1 ? 'Offline · live recently' : hours < 48 ? `Offline · live ${hours}h ago` : `Offline · live ${Math.floor(hours / 24)}d ago`;
  }
  function count(value) {
    if (!Number.isFinite(value)) return '';
    return value >= 1000 ? `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}K` : String(value);
  }
  function sidebarOrder() {
    const logins = [];
    for (const link of document.querySelectorAll('[data-streamshade-section="followed"] a[href]')) {
      try {
        const login = new URL(link.getAttribute('href'), location.origin).pathname.match(/^\/([a-zA-Z0-9_]{1,25})\/?$/)?.[1]?.toLowerCase();
        if (login && !logins.includes(login)) logins.push(login);
      } catch {}
    }
    return logins;
  }
  // Same order as the sidebar: channels the sidebar shows keep its order, the
  // rest follow by viewer count (Twitch's own default sidebar sort).
  function sortLikeSidebar(list) {
    const order = sidebarOrder();
    const rank = login => { const i = order.indexOf(login); return i < 0 ? Infinity : i; };
    return [...list].sort((a, b) => (rank(a.login) - rank(b.login)) || ((b.viewers || 0) - (a.viewers || 0)));
  }
  function request() {
    if (!active() || Date.now() - requested < 15000) return;
    requested = Date.now();
    window.postMessage({ source: 'streamshade:content', type: 'home', favourites: favourites.map(item => item.login), followed: sidebarOrder(), sections: home.sections }, location.origin);
  }
  function go(path) {
    stopPreview();
    // Twitch is a single-page app; this keeps navigation in-app like its own links.
    history.pushState(history.state, '', path);
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
  }
  function onClick(event) {
    const add = event.target.closest?.('.ss-home-add');
    if (add) { event.preventDefault(); toggleTogether(add.dataset.login); return; }
    const link = event.target.closest?.('#ss-home a[data-nav]');
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(link.getAttribute('href'));
  }
  function mountPoint() {
    return document.querySelector('.root-scrollable__wrapper') || document.querySelector('main.twilight-main [data-a-target="root-scroller"] .simplebar-content') || document.querySelector('main.twilight-main');
  }
  async function saveHome(patch) {
    home = sanitize({ ...home, ...patch, sections: { ...home.sections, ...(patch.sections || {}) } });
    signature = ''; requested = 0;
    await chrome.storage.local.set({ home });
  }

  function stopPreview() {
    clearTimeout(previewTimer);
    preview?.remove(); preview = null;
  }
  function startPreview(tile) {
    clearTimeout(previewTimer);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    previewTimer = setTimeout(() => {
      if (!tile.isConnected || !tile.matches(':hover') || overlay) return;
      stopPreview();
      // A muted Twitch player on hover, one at a time, so the page stays light.
      preview = el('iframe', 'ss-home-preview');
      preview.src = `https://player.twitch.tv/?channel=${encodeURIComponent(tile.dataset.login)}&parent=www.twitch.tv&muted=true&autoplay=true&controls=false`;
      preview.title = `${tile.dataset.name} preview`;
      preview.setAttribute('allow', 'autoplay');
      preview.tabIndex = -1;
      tile.querySelector('.ss-home-thumb').append(preview);
    }, 600);
  }

  function avatar(item, size = '') {
    const node = el('span', `ss-home-avatar${size}`);
    if (item.avatar) { const img = el('img'); img.src = item.avatar; img.alt = ''; img.loading = 'lazy'; node.append(img); }
    else node.textContent = (item.name || item.login).slice(0, 1).toUpperCase();
    return node;
  }
  function liveMark(item) {
    if (settings.hideViewerCounts || !Number.isFinite(item.viewers)) return el('span', 'ss-home-dot');
    const node = el('span', 'ss-home-count'); node.append(el('span', 'ss-home-dot'), document.createTextNode(count(item.viewers)));
    return node;
  }
  function starMark() { const node = el('span', 'ss-home-star'); node.innerHTML = STAR; return node; }
  function addButton(item) {
    const on = together.includes(item.login);
    const button = el('button', `ss-home-add${on ? ' is-on' : ''}`);
    button.type = 'button'; button.dataset.login = item.login; button.innerHTML = PAIR;
    const label = on ? `Remove ${item.name} from watch together` : `Add ${item.name} to watch together`;
    button.setAttribute('aria-label', label); button.title = label;
    button.setAttribute('aria-pressed', String(on));
    return button;
  }
  function link(item, className) {
    const node = el('a', className);
    node.href = `/${item.login}`; node.dataset.nav = ''; node.dataset.login = item.login;
    return node;
  }
  function tile(item, favourite, small = false) {
    const wrap = el('div', `ss-home-tile${small ? ' ss-home-tile--small' : ''}`);
    wrap.dataset.login = item.login; wrap.dataset.name = item.name;
    const anchor = link(item, 'ss-home-tile-link');
    anchor.setAttribute('aria-label', `${item.name}${favourite ? ', favourite' : ''}, live${item.game ? ` in ${item.game}` : ''}: ${item.title || ''}`);
    const thumb = el('span', 'ss-home-thumb');
    if (item.preview) { const img = el('img'); img.alt = ''; img.loading = 'lazy'; img.src = `${item.preview}?t=${Math.floor(Date.now() / 60000)}`; thumb.append(img); }
    const live = el('span', 'ss-home-live'); live.append(el('span', 'ss-home-dot'), document.createTextNode('LIVE'));
    thumb.append(live);
    if (item.started) thumb.append(el('span', 'ss-home-uptime', since(item.started)));
    const label = el('span', 'ss-home-label');
    if (favourite) label.append(starMark());
    label.append(el('strong', '', item.name));
    if (item.game && !small) label.append(el('span', 'ss-home-game', item.game));
    if (!settings.hideViewerCounts && Number.isFinite(item.viewers)) label.append(el('span', 'ss-home-viewers', count(item.viewers)));
    thumb.append(label);
    anchor.append(thumb, el('span', 'ss-home-title', small ? item.game || item.title || '' : item.title || ''));
    wrap.append(anchor);
    if (home.together) wrap.append(addButton(item));
    if (!small) { wrap.addEventListener('pointerenter', () => startPreview(wrap)); wrap.addEventListener('pointerleave', stopPreview); }
    return wrap;
  }
  function row(item, favourite, detail) {
    const wrap = el('div', `ss-home-row${item.live === false ? ' ss-home-row--offline' : ''}`);
    const anchor = link(item, 'ss-home-row-link');
    const copy = el('span', 'ss-home-row-copy');
    copy.append(el('strong', '', item.name), el('span', '', detail ?? (item.live ? item.game || item.title : ago(item.lastLive))));
    anchor.append(avatar(item), copy);
    if (favourite) anchor.append(starMark());
    if (item.live) anchor.append(liveMark(item));
    if (item.live && item.title) anchor.title = item.title;
    wrap.append(anchor);
    if (home.together && item.live) wrap.append(addButton(item));
    return wrap;
  }
  function heading(text, note) {
    const node = el('div', 'ss-home-heading');
    node.append(el('h2', '', text));
    if (note) node.append(el('span', 'ss-home-mono', note));
    return node;
  }
  function section(name, ...children) {
    const node = el('section', `ss-home-section ss-home-section--${name}`);
    node.append(...children);
    return node;
  }
  function dropCard(drop) {
    const card = el('section', 'ss-home-drop');
    const top = el('div', 'ss-home-drop-top');
    top.append(el('strong', '', drop.game));
    const hours = Math.floor(Math.max(0, drop.endAt - Date.now()) / 3600000);
    top.append(el('span', 'ss-home-mono', hours >= 48 ? `ends in ${Math.round(hours / 24)} days` : hours >= 1 ? `ends in ${hours}h` : 'ends soon'));
    card.append(top, el('p', 'ss-home-drop-name', drop.name));
    if (drop.progress) {
      const bar = el('div', 'ss-home-bar'); const fill = el('span');
      const pct = Math.round(Math.min(1, drop.progress.watched / drop.progress.required) * 100);
      fill.style.width = `${Math.max(3, pct)}%`;
      bar.append(fill);
      for (const [key, value] of Object.entries({ role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': `${drop.game} drop progress` })) bar.setAttribute(key, value);
      card.append(bar, el('span', 'ss-home-mono', `${pct}% · ${drop.progress.watched} of ${drop.progress.required} minutes`));
    }
    const list = el('div', 'ss-home-drop-channels');
    for (const item of drop.channels) {
      const anchor = link(item, 'ss-home-drop-channel');
      if (item.title) anchor.title = item.title;
      anchor.append(avatar(item, ' ss-home-avatar--small'), el('strong', '', item.name));
      if (item.allDay) anchor.append(el('span', 'ss-home-badge', '24/7'));
      else if (item.followed) anchor.append(el('span', 'ss-home-badge ss-home-badge--quiet', 'Followed'));
      list.append(anchor);
    }
    if (!drop.channels.length) list.append(el('span', 'ss-home-empty-line', 'No drop-enabled channels live right now.'));
    card.append(list);
    return card;
  }
  function categoryCard(category, followed = false) {
    const anchor = el('a', 'ss-home-category');
    anchor.href = category.slug ? `/directory/category/${encodeURIComponent(category.slug)}` : `/directory/game/${encodeURIComponent(category.name)}`;
    anchor.dataset.nav = '';
    const art = el('span', 'ss-home-category-art');
    if (category.art) { const img = el('img'); img.src = category.art; img.alt = ''; img.loading = 'lazy'; art.append(img); }
    anchor.append(art, el('strong', '', category.name));
    if (followed && !category.viewers) { anchor.classList.add('ss-home-category--quiet'); anchor.append(el('span', 'ss-home-mono', 'Nobody live')); }
    else if (Number.isFinite(category.viewers)) anchor.append(el('span', 'ss-home-mono', `${count(category.viewers)} watching`));
    return anchor;
  }

  const SKETCH = {
    wall: '<i></i><i></i><i></i><i></i><b></b>',
    shelves: '<i></i><i></i><i></i><i></i><em></em><em></em><em></em><em></em><em></em>',
    compact: '<em></em><em></em><em></em><em></em><em></em><b></b>'
  };
  const LAYOUT_NOTES = { wall: 'Big tiles, list beside', shelves: 'Full-width rows', compact: 'No thumbnails' };
  function customisePanel() {
    const panel = el('form', 'ss-cz');
    panel.setAttribute('aria-label', 'Customise your home page');
    panel.addEventListener('submit', event => event.preventDefault());
    const head = el('div', 'ss-cz-head');
    const title = el('div'); title.append(el('h2', '', 'Customise your home page'), el('p', '', 'Changes save straight away and stay in this browser.'));
    const reset = el('button', 'ss-home-link', 'Reset to default'); reset.type = 'button';
    reset.addEventListener('click', () => saveHome(structuredClone(homeDefaults)));
    const done = el('button', 'ss-home-link ss-home-link--primary', 'Done'); done.type = 'button';
    done.addEventListener('click', () => { customising = false; signature = ''; render(); });
    const buttons = el('div', 'ss-cz-buttons'); buttons.append(reset, done);
    head.append(title, buttons);

    const layoutCard = el('fieldset', 'ss-cz-card'); layoutCard.append(el('legend', '', 'Layout'));
    const layouts = el('div', 'ss-cz-layouts');
    for (const [key, name] of Object.entries(LAYOUTS)) {
      const label = el('label', 'ss-cz-layout'); const input = el('input'); input.type = 'radio'; input.name = 'ss-home-layout'; input.value = key; input.checked = home.layout === key;
      input.addEventListener('change', () => saveHome({ layout: key }));
      const sketch = el('span', `ss-cz-sketch ss-cz-sketch--${key}`); sketch.setAttribute('aria-hidden', 'true'); sketch.innerHTML = SKETCH[key];
      label.append(input, sketch, el('strong', '', name), el('small', '', LAYOUT_NOTES[key]));
      layouts.append(label);
    }
    layoutCard.append(layouts);

    const tilesCard = el('fieldset', 'ss-cz-card'); tilesCard.append(el('legend', '', 'Tiles on the wall'));
    const segments = el('div', 'ss-cz-segments');
    for (const value of TILES) {
      const label = el('label', 'ss-cz-segment'); const input = el('input'); input.type = 'radio'; input.name = 'ss-home-tiles'; input.value = String(value); input.checked = home.tiles === value;
      input.setAttribute('aria-label', `${value} tile${value > 1 ? 's' : ''}`);
      input.addEventListener('change', () => saveHome({ tiles: value }));
      label.append(input, el('span', '', String(value))); segments.append(label);
    }
    tilesCard.append(segments, el('p', 'ss-cz-hint', 'Live favourites take the first tiles. Spare tiles go to followed channels.'));
    tilesCard.append(switchRow('Watch together buttons', 'Pick channels and watch them side by side', home.together, input => saveHome({ together: input.checked })));

    const sectionsCard = el('fieldset', 'ss-cz-card ss-cz-card--wide'); sectionsCard.append(el('legend', '', 'Sections'));
    const grid = el('div', 'ss-cz-sections');
    for (const [key, [name, note]] of Object.entries(SECTIONS)) grid.append(switchRow(name, key === 'recommended' ? `${note}. Off by default.` : note, home.sections[key], input => saveHome({ sections: { [key]: input.checked } })));
    sectionsCard.append(grid);

    const body = el('div', 'ss-cz-grid'); body.append(layoutCard, tilesCard, sectionsCard);
    panel.append(head, body);
    return panel;
  }
  function switchRow(name, note, checked, onChange) {
    const label = el('label', 'ss-cz-switch');
    const copy = el('span', 'ss-cz-switch-copy'); copy.append(el('strong', '', name), el('small', '', note));
    const input = el('input'); input.type = 'checkbox'; input.setAttribute('role', 'switch'); input.checked = checked;
    input.addEventListener('change', () => onChange(input));
    label.append(copy, input);
    return label;
  }
  function reasonLine(key) {
    const why = data?.errors?.[key];
    return why ? el('span', 'ss-home-why', `Twitch said: ${why}`) : null;
  }
  function followedGamesSection() {
    const head = heading('Categories you follow', data?.followedGames?.length ? String(data.followedGames.length) : '');
    if (!data?.followedGames) {
      const empty = el('p', 'ss-home-empty-line', data ? 'Your followed categories aren’t available right now.' : 'Loading…');
      const why = reasonLine('followedGames');
      return section('games', head, empty, ...(why ? [why] : []));
    }
    if (!data.followedGames.length) return section('games', head, el('p', 'ss-home-empty-line', 'You don’t follow any categories yet. Use the heart on a category page to follow one.'));
    const grid = el('div', 'ss-home-categories');
    for (const game of data.followedGames) {
      const card = categoryCard(game, true);
      grid.append(card);
    }
    return section('games', head, grid);
  }
  function scheduleSection(live) {
    const tabs = el('div', 'ss-home-tabs'); tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', 'Schedule filter');
    for (const [key, name] of [['soon', 'Going live soon'], ['started', 'Just started']]) {
      const button = el('button', 'ss-home-tab', name); button.type = 'button'; button.setAttribute('aria-pressed', String(scheduleView === key));
      button.addEventListener('click', () => { scheduleView = key; signature = ''; render(); });
      tabs.append(button);
    }
    const head = heading('Schedule'); head.append(tabs);
    const list = el('div', 'ss-home-list ss-home-list--grid');
    if (scheduleView === 'started') {
      const fresh = live.filter(([item]) => item.started && Date.now() - item.started < 30 * 60000).sort(([a], [b]) => b.started - a.started);
      for (const [item, fav] of fresh) list.append(row(item, fav, `Started ${since(item.started)} ago${item.game ? ` · ${item.game}` : ''}`));
      if (!fresh.length) list.append(el('span', 'ss-home-empty-line', 'Nobody you follow went live in the last 30 minutes.'));
    } else if (!data?.schedule) { list.append(el('span', 'ss-home-empty-line', data ? 'Schedules aren’t available right now.' : 'Loading…')); const why = reasonLine('schedule'); if (why) list.append(why); }
    else {
      const liveNow = new Set(live.map(([item]) => item.login));
      const upcoming = data.schedule.filter(item => !liveNow.has(item.login));
      for (const item of upcoming) list.append(row({ ...item, live: undefined }, favourites.some(fav => fav.login === item.login), `${until(item.start)}${item.game ? ` · ${item.game}` : item.title ? ` · ${item.title}` : ''}`));
      if (!upcoming.length) list.append(el('span', 'ss-home-empty-line', 'No scheduled streams in the next day and a half.'));
    }
    return section('schedule', head, list);
  }

  function render() {
    const main = mountPoint();
    if (!main) return;
    if (!host || !host.isConnected || host.parentElement !== main) {
      host?.remove();
      host = el('div'); host.id = 'ss-home';
      host.setAttribute('role', 'region'); host.setAttribute('aria-label', 'Your channels');
      host.addEventListener('click', onClick);
      main.prepend(host);
      signature = '';
    }
    const favLogins = favourites.map(item => item.login);
    const byLogin = new Map((data?.favourites || []).map(item => [item.login, item]));
    const favs = favLogins.map((login, order) => ({ ...(byLogin.get(login) || { login, name: favourites[order].name || login, avatar: favourites[order].avatar || '', live: false }), order }));
    const liveFavs = favs.filter(item => item.live);
    const offlineFavs = favs.filter(item => !item.live);
    const followed = sortLikeSidebar((data?.followed || []).filter(item => !favLogins.includes(item.login)));
    const live = [...liveFavs.map(item => [item, true]), ...followed.map(item => [item, false])];
    const s = home.sections;
    // Up to N live favourites; spare slots go to followed channels in sidebar order.
    const wall = s.wall ? live.slice(0, home.tiles) : [];
    const onWall = new Set(wall.map(([item]) => item.login));
    const also = live.filter(([item]) => !onWall.has(item.login));
    document.documentElement.classList.toggle('ss-home-recs', s.recommended);
    const next = JSON.stringify([home, customising, scheduleView, together, settings.hideViewerCounts, Math.floor(Date.now() / 60000), live.map(([item]) => item.login), offlineFavs.map(item => item.login), data && [data.drops?.map(drop => drop.id), data.categories?.length, data.schedule?.length, data.followedGames?.map(game => game.slug + game.viewers), JSON.stringify(data.errors || {}), data.signedIn, data.error]]);
    if (next === signature) return;
    signature = next;
    stopPreview();
    const focused = host.contains(document.activeElement) ? document.activeElement : null;
    const focusKey = focused && (focused.closest('label')?.textContent || focused.getAttribute('aria-label') || focused.textContent);

    const bar = el('header', 'ss-home-bar-top');
    bar.append(el('span', 'ss-home-brand', 'Home'), el('span', 'ss-home-tag', 'EXPERIMENTAL'));
    const actions = el('div', 'ss-home-actions');
    if (home.together && together.length) {
      const open = el('button', 'ss-home-link ss-home-link--primary', together.length > 1 ? `Watch together (${together.length})` : 'Pick one more to watch together');
      open.type = 'button'; open.disabled = together.length < 2;
      open.addEventListener('click', openTogether);
      const clear = el('button', 'ss-home-link', 'Clear'); clear.type = 'button';
      clear.addEventListener('click', () => { together = []; signature = ''; render(); });
      actions.append(open, clear);
    }
    const custom = el('button', 'ss-home-link', customising ? 'Done' : 'Customise'); custom.type = 'button';
    custom.setAttribute('aria-expanded', String(customising));
    custom.addEventListener('click', () => { customising = !customising; signature = ''; render(); });
    const guide = el('button', 'ss-home-link', 'Guide'); guide.type = 'button';
    guide.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'open-home-intro' }).catch(() => {}));
    actions.append(custom, guide);
    bar.append(actions);
    const parts = [bar];
    if (customising) parts.push(customisePanel());

    const empty = () => el('p', 'ss-home-empty', !data ? 'Loading your channels…' : data.error ? 'Twitch did not answer. Your channels will load on the next refresh.' : data.signedIn || favs.length ? 'Nobody you follow is live right now.' : 'Sign in to Twitch to see the channels you follow.');
    const wallSection = () => {
      const note = liveFavs.length ? `FAVOURITES FIRST${home.layout === 'compact' ? '' : ' · HOVER FOR A MUTED PREVIEW'}` : 'STAR CHANNELS IN THE SIDEBAR TO PIN THEM HERE';
      if (home.layout === 'compact') {
        const list = el('div', 'ss-home-list ss-home-list--grid');
        for (const [item, fav] of wall) list.append(row(item, fav));
        return section('wall', heading('Your wall', note), wall.length ? list : empty());
      }
      const cols = home.layout === 'shelves' ? Math.min(home.tiles, 4) : home.tiles === 1 ? 1 : home.tiles >= 6 ? 3 : 2;
      const grid = el('div', 'ss-home-wall'); grid.style.setProperty('--ss-cols', String(cols));
      for (const [item, fav] of wall) grid.append(tile(item, fav));
      return section('wall', heading('Your wall', note), wall.length ? grid : empty());
    };
    const alsoSection = asTiles => {
      const head = heading('Also live', also.length ? String(also.length) : '');
      if (asTiles && also.length) { const grid = el('div', 'ss-home-wall ss-home-wall--small'); for (const [item, fav] of also) grid.append(tile(item, fav, true)); return section('also', head, grid); }
      const list = el('div', 'ss-home-list');
      for (const [item, fav] of also) list.append(row(item, fav));
      if (!also.length && data) list.append(el('span', 'ss-home-empty-line', live.length ? 'Everyone live is on your wall.' : 'No one else is live.'));
      return section('also', head, list);
    };
    const offlineSection = () => { const list = el('div', 'ss-home-list'); for (const item of offlineFavs) list.append(row(item, true)); return section('offline', heading('Offline favourites'), list); };
    const dropsSection = () => {
      const progress = data.drops.filter(drop => drop.progress).length;
      const grid = el('div', 'ss-home-drops'); for (const drop of data.drops) grid.append(dropCard(drop));
      return section('drops', heading('Drops now', `24/7 CHANNELS FIRST${progress ? ` · ${progress} IN PROGRESS` : ''}`), grid);
    };
    const categoriesSection = () => { const grid = el('div', 'ss-home-categories'); for (const category of data.categories) grid.append(categoryCard(category)); return section('categories', heading('Top categories', 'MOST WATCHED RIGHT NOW'), grid); };

    const mainColumn = el('div', 'ss-home-main');
    const side = el('aside', 'ss-home-side'); side.setAttribute('aria-label', 'More channels');
    const shelves = home.layout === 'shelves';
    if (s.wall) mainColumn.append(wallSection());
    if (s.alsoLive) (shelves ? mainColumn : side).append(alsoSection(shelves));
    if (!s.wall && !s.alsoLive && !live.length && data) mainColumn.append(empty());
    if (s.schedule) (home.layout === 'compact' ? side : mainColumn).append(scheduleSection(live));
    if (s.followedGames) mainColumn.append(followedGamesSection());
    if (s.drops && data?.drops?.length) mainColumn.append(dropsSection());
    else if (s.drops && data?.errors?.drops) mainColumn.append(section('drops', heading('Drops now'), el('p', 'ss-home-empty-line', 'Drops aren’t available right now.'), reasonLine('drops')));
    if (s.categories && data?.categories?.length) mainColumn.append(categoriesSection());
    else if (s.categories && data?.errors?.categories) mainColumn.append(section('categories', heading('Top categories'), el('p', 'ss-home-empty-line', 'Top categories aren’t available right now.'), reasonLine('categories')));
    if (s.offline && offlineFavs.length) (shelves ? mainColumn : side).append(offlineSection());
    if (s.recommended) mainColumn.append(el('p', 'ss-home-recs-note', 'Twitch’s own recommendations are below.'));
    const body = el('div', `ss-home-body ss-home-body--${home.layout}${side.childElementCount ? '' : ' ss-home-body--single'}`);
    body.append(mainColumn);
    if (side.childElementCount) body.append(side);
    parts.push(body);
    host.replaceChildren(...parts);
    // Keep keyboard focus on the same control after a re-render.
    if (focusKey) [...host.querySelectorAll('button, input, select')].find(node => (node.closest('label')?.textContent || node.getAttribute('aria-label') || node.textContent) === focusKey)?.focus();
  }

  // Watch together: up to four channels side by side in an overlay on top of
  // Twitch, with one chat at a time. Only the first player starts with sound.
  function toggleTogether(login) {
    together = together.includes(login) ? together.filter(item => item !== login) : [...together, login].slice(-4);
    signature = ''; render();
  }
  function closeTogether() {
    overlay?.remove(); overlay = null;
    document.removeEventListener('keydown', onOverlayKey, true);
    document.documentElement.classList.remove('ss-together-open');
  }
  function onOverlayKey(event) { if (event.key === 'Escape') { event.stopPropagation(); closeTogether(); } }
  function openTogether() {
    if (together.length < 2) return;
    stopPreview(); closeTogether();
    const names = new Map([...(data?.followed || []), ...(data?.favourites || [])].map(item => [item.login, item.name]));
    overlay = el('div'); overlay.id = 'ss-together';
    overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', 'Watch together');
    const top = el('div', 'ss-together-top');
    top.append(el('strong', '', 'Watch together'));
    const layout = el('div', 'ss-home-tabs'); layout.setAttribute('role', 'group'); layout.setAttribute('aria-label', 'Layout');
    const chat = el('div', 'ss-home-tabs'); chat.setAttribute('role', 'group'); chat.setAttribute('aria-label', 'Chat');
    const grid = el('div', 'ss-together-grid');
    const chatFrame = el('iframe', 'ss-together-chat'); chatFrame.title = 'Chat';
    const setLayout = mode => { grid.dataset.mode = mode; for (const b of layout.children) b.setAttribute('aria-pressed', String(b.dataset.mode === mode)); };
    for (const [mode, name] of [['even', 'Side by side'], ['focus', 'Focus first']]) { const b = el('button', 'ss-home-tab', name); b.type = 'button'; b.dataset.mode = mode; b.addEventListener('click', () => setLayout(mode)); layout.append(b); }
    const setChat = login => {
      for (const b of chat.children) b.setAttribute('aria-pressed', String(b.dataset.login === login));
      overlay.classList.toggle('ss-together--nochat', !login);
      chatFrame.src = login ? `https://www.twitch.tv/embed/${encodeURIComponent(login)}/chat?parent=www.twitch.tv&darkpopout` : 'about:blank';
    };
    for (const login of [...together, '']) { const b = el('button', 'ss-home-tab', login ? `${names.get(login) || login} chat` : 'No chat'); b.type = 'button'; b.dataset.login = login; b.addEventListener('click', () => setChat(login)); chat.append(b); }
    const close = el('button', 'ss-home-link', 'Close'); close.type = 'button'; close.addEventListener('click', closeTogether);
    top.append(layout, chat, close);
    together.forEach((login, index) => {
      const frame = el('iframe', 'ss-together-player');
      frame.src = `https://player.twitch.tv/?channel=${encodeURIComponent(login)}&parent=www.twitch.tv&autoplay=true&muted=${index > 0}`;
      frame.title = `${names.get(login) || login} stream`;
      frame.setAttribute('allow', 'autoplay; fullscreen'); frame.allowFullscreen = true;
      grid.append(frame);
    });
    grid.dataset.count = String(together.length);
    const stage = el('div', 'ss-together-stage'); stage.append(grid, chatFrame);
    overlay.append(top, stage);
    document.body.append(overlay);
    document.documentElement.classList.add('ss-together-open');
    document.addEventListener('keydown', onOverlayKey, true);
    setLayout('even'); setChat(together[0]);
    close.focus();
  }

  function pauseHidden() {
    if (home.sections.recommended) return;
    for (const video of document.querySelectorAll('.root-scrollable__wrapper > :not(#ss-home) video')) if (!video.paused) video.pause();
  }
  function tick() {
    const on = active();
    document.documentElement?.classList.toggle('ss-home-active', on);
    if (!on) {
      document.documentElement?.classList.remove('ss-home-recs');
      if (host) { stopPreview(); host.remove(); host = null; signature = ''; }
      if (overlay && !/^\/?$/.test(location.pathname)) closeTogether();
      return;
    }
    if (Date.now() - requested > 60000 && document.visibilityState === 'visible') requested = 0;
    request();
    render();
    pauseHidden();
  }

  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'streamshade:home' || !event.data.data) return;
    data = event.data.data;
    signature = '';
    if (active()) render();
  });
  chrome.storage.local.get(['settings', 'favourites', 'home']).then(result => {
    settings = { ...defaults, ...result.settings };
    favourites = validFavourites(result.favourites);
    home = sanitize(result.home);
    tick();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.settings) settings = { ...defaults, ...changes.settings.newValue };
    if (changes.favourites) { favourites = validFavourites(changes.favourites.newValue); requested = 0; }
    if (changes.home) { const before = JSON.stringify(home.sections); home = sanitize(changes.home.newValue); if (JSON.stringify(home.sections) !== before) requested = 0; signature = ''; }
    tick();
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });
  setInterval(tick, 1000);
})();
