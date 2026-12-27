(() => {
  'use strict';
  const defaults = globalThis.StreamshadeDefaults;
  let settings = { ...defaults };
  let root;
  let sidebar = null;
  let hoverOpened = false;
  let hoverTimer;
  let path = location.pathname;
  let cardSequence = 0;
  let lastCards = 0;
  const messageCache = new Map();
  let nodeCache = new WeakMap();
  const pausedFeatured = new WeakMap();
  const uptime = new Map();
  const boolKeys = Object.keys(defaults).filter(key => typeof defaults[key] === 'boolean' && key !== 'enabled');
  const chatSelector = '.chat-line__message, .seventv-chat-message';
  const trainPattern = /\b(?:hype|treasure|golden kappa|mythic|community|shared(?: [\w-]+)?)\s+train\b/i;
  let favourites = [];
  let favouriteSignature = '';
  let expandClicks = 0;
  let expandTimer;
  const classCacheKey = 'streamshade:classes';
  // Put last visit's switches on the page before Twitch draws anything, so
  // hidden parts never flash up while the extension's storage is read.
  try {
    const cached = JSON.parse(localStorage.getItem(classCacheKey) || '[]');
    if (Array.isArray(cached)) document.documentElement?.classList.add(...cached.filter(name => /^ss-[\w-]+$/.test(name)));
  } catch {}
  let followedGames = null;
  let gamesAsked = 0;
  let gamesSignature = '';

  function applySettings() {
    root = document.documentElement;
    if (!root) return;
    for (const key of boolKeys) root.classList.toggle(`ss-${key}`, settings.enabled && settings[key]);
    for (const mode of ['hidden', 'dimmed', 'strikethrough', 'keep']) root.classList.toggle(`ss-deleted-${mode}`, settings.enabled && settings.deletedStyle === mode);
    try { localStorage.setItem(classCacheKey, JSON.stringify([...root.classList].filter(name => /^ss-(?:deleted-)?[a-zA-Z]+$/.test(name) && (boolKeys.includes(name.slice(3)) || name.startsWith('ss-deleted-'))))); } catch {}
    if (!settings.enabled) document.querySelectorAll('.ss-reserve-info').forEach(node => node.classList.remove('ss-reserve-info'));
    if (!settings.enabled || !settings.sidebarHover) closeHover(true);
    if (!settings.enabled || settings.deletedStyle === 'native') {
      document.querySelectorAll('.ss-deleted-copy, .ss-deleted-note').forEach(node => node.remove());
      document.querySelectorAll('.ss-has-copy').forEach(node => node.classList.remove('ss-has-copy'));
      messageCache.clear();
      nodeCache = new WeakMap();
    }
    if (!settings.enabled || !settings.showUptime) { document.querySelectorAll('.ss-uptime').forEach(node => node.remove()); document.querySelectorAll('.ss-card-position').forEach(node => node.classList.remove('ss-card-position')); uptime.clear(); }
    if (!settings.enabled || !settings.favouriteChannels) { document.querySelectorAll('.ss-fav-section, .ss-fav-star').forEach(node => node.remove()); favouriteSignature = ''; }
    // The existing bridge sends settings to both MAIN-world modules.
    window.postMessage({ source: 'streamshade:content', type: 'settings', settings }, location.origin);
    scan();
  }
  function markSections() {
    // Identify sections by their own title, never their index among followed
    // channels. Unknown/localized sections are left alone instead of guessing.
    for (const section of document.querySelectorAll('.side-nav-section, [data-a-target="side-nav-section"], [data-test-selector="stories-shelf"]')) {
      const heading = section.querySelector('h2,h3,[role="heading"],.side-nav-header');
      const title = (heading?.textContent || section.getAttribute('aria-label') || '').trim().toLowerCase();
      const type = /viewers also watch/.test(title) ? 'viewers' : /^(recommended|suggested|live) channels$/.test(title) ? 'suggested' : /recommended categories/.test(title) ? 'categories' : title === 'stories' ? 'stories' : null;
      if (type && section.dataset.streamshadeHide !== type) section.dataset.streamshadeHide = type;
      if (title === 'followed channels' && section.dataset.streamshadeSection !== 'followed') section.dataset.streamshadeSection = 'followed';
    }
  }
  function markPromotions() {
    // The trial in newer Twitch headers is a button, not a /turbo link.
    // Restrict text matching to navigation controls so chat mentions stay intact.
    for (const nav of document.querySelectorAll('.top-nav, [data-a-target="top-nav-container"]')) {
      for (const control of nav.querySelectorAll('button, a, [role="button"]')) {
        const text = (control.textContent || '').replace(/\s+/g, ' ').trim();
        const label = [control.getAttribute('aria-label'), control.getAttribute('title')].filter(Boolean);
        let turboLink = false;
        try { const url = new URL(control.getAttribute('href'), location.origin); turboLink = url.origin === location.origin && url.pathname === '/turbo'; } catch {}
        const turbo = turboLink || label.some(value => /^turbo(?:\s|$)/i.test(value)) || /^try\s+(?:(?:1|one)[-\s]?month\s+)?ad[-\s]?free$/i.test(text) || /^try\s+turbo\b/i.test(text);
        if (turbo && control.dataset.streamshadePromotion !== 'turbo') control.dataset.streamshadePromotion = 'turbo';
        else if (!turbo && control.dataset.streamshadePromotion === 'turbo') control.removeAttribute('data-streamshade-promotion');
      }
    }
  }
  function markChatPromotions() {
    // The Turbo upsell above chat has no stable class. Find it by its own
    // background asset or exact headline, then hide the wrapper above the chat
    // header so the header and messages stay untouched.
    const column = document.querySelector('.channel-root__right-column, .chat-shell');
    if (!column) return;
    const found = new Set(column.querySelectorAll('[style*="turbo-ads-upsell-background"]'));
    for (const control of column.querySelectorAll('button, [role="button"], a')) {
      if (/^go ad-free on every stream with turbo/i.test((control.textContent || '').replace(/\s+/g, ' ').trim())) found.add(control);
    }
    for (let node of found) {
      if (node.closest('.chat-scrollable-area__message-container, .chat-line__message')) continue;
      while (node.parentElement && node.parentElement !== column && !node.parentElement.querySelector('.stream-chat-header, .chat-room, [data-a-target="chat-scroller"]')) node = node.parentElement;
      if (node.querySelector('.stream-chat-header, .chat-room')) continue;
      if (node.dataset.streamshadePromotion !== 'turbo') node.dataset.streamshadePromotion = 'turbo';
    }
  }
  function markShouts() {
    // Streamer Shouts live behind a megaphone button in the top bar. Twitch
    // labels it "Shouts"; the icon path covers other languages.
    for (const nav of document.querySelectorAll('.top-nav, [data-a-target="top-nav-container"]')) {
      const buttons = new Set(nav.querySelectorAll('button[aria-label="Shouts"]'));
      for (const path of nav.querySelectorAll('path[d^="m13 17 9 5V2l-9 5H4"]')) { const button = path.closest('button'); if (button) buttons.add(button); }
      for (let node of buttons) {
        while (node.parentElement && node.parentElement.childElementCount === 1 && !node.parentElement.matches('.top-nav__menu, nav')) node = node.parentElement;
        if (node.dataset.streamshadePromotion !== 'shouts') node.dataset.streamshadePromotion = 'shouts';
      }
    }
  }
  const farmerUrl = 'https://camwooloo.com/projects/twitch-farmer';
  function placeFarmerLink() {
    const existing = document.querySelector('.ss-farmer-link');
    const menu = document.querySelector('.top-nav__menu');
    if (!settings.enabled || !settings.showFarmerLink || !menu) { existing?.remove(); return; }
    // Sit at the start of Twitch's right-hand icon group.
    const user = menu.querySelector('[data-a-target="user-menu-toggle"]');
    let item = user;
    while (item && item.parentElement && item.parentElement.childElementCount < 2 && item.parentElement !== menu) item = item.parentElement;
    const row = item?.parentElement && item.parentElement !== menu ? item.parentElement : menu.lastElementChild;
    if (!row || (existing && existing.parentElement === row && row.firstElementChild === existing)) return;
    const link = existing || document.createElement('a');
    if (!existing) {
      link.className = 'ss-farmer-link'; link.href = farmerUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
      link.setAttribute('aria-label', 'Twitch Farmer'); link.title = 'Twitch Farmer';
      link.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21V10l9-6 9 6v11"/><path d="M2 21h20"/><path d="M8 21v-7h8v7"/><path d="m8 14 8 7m0-7-8 7"/><path d="M10 9.5h4"/></svg>';
    }
    row.prepend(link);
  }
  function markHighlights() {
    // MAIN-world page-data.js tags cards with Twitch's own highlight type.
    // This text check is a fallback for cards it cannot read.
    for (const card of document.querySelectorAll('.community-highlight-stack__card, .community-highlight')) {
      const text = (card.textContent || '').replace(/\s+/g, ' ').trim();
      const kind = trainPattern.test(text) || /\bbonus round\b|\bgift(?:ed|ing)? \d* ?subs?\b|\bcommunity gift\b/i.test(text) ? 'hype' : /^shout-?out\b|to be notified when they are live/i.test(text) ? 'shoutout' : '';
      if (kind) { if (card.dataset.streamshadeHighlightText !== kind) card.dataset.streamshadeHighlightText = kind; }
      else if (card.hasAttribute('data-streamshade-highlight-text')) card.removeAttribute('data-streamshade-highlight-text');
    }
    // The header above chat rotates Top Gifters, the Bonus Round (promo
    // train) and a gift-sub ticker. Hide that whole header, never the chat
    // list, input or highlight stack.
    for (const content of document.querySelectorAll('.chat-room__content')) {
      for (const node of content.children) {
        if (node.querySelector('[data-a-target="chat-scroller"], .chat-scrollable-area__message-container, .chat-input, [data-a-target="chat-input"], .community-highlight-stack__card') || node.matches('.chat-input, [class*="chat-room__"]')) continue;
        const text = (node.textContent || '').replace(/\s+/g, ' ');
        const promo = Boolean(node.querySelector('button[aria-label="Previous leaderboard set"], [class*="channelLeaderboard"], [data-test-selector="leaderboard-item-name-test-selector"], [class*="ticker--"]')) || trainPattern.test(text) || /\bbonus round\b|\bgift subs\b|\btop gifters\b/i.test(text);
        if (promo && node.dataset.streamshadeHighlightText !== 'hype') node.dataset.streamshadeHighlightText = 'hype';
        else if (!promo && node.dataset.streamshadeHighlightText === 'hype') node.removeAttribute('data-streamshade-highlight-text');
      }
    }
  }
  const noticeSelector = '.user-notice-line, [data-test-selector="user-notice-line"]';
  function markChatNotice(line) {
    if (!line.matches?.(noticeSelector) || line.hasAttribute('data-streamshade-checked')) return;
    line.setAttribute('data-streamshade-checked', '');
    if (!/\bgift(?:ed|ing|s)?\b/i.test(line.textContent || '')) return;
    // Hide the whole chat row so no empty padding is left behind.
    let row = line;
    const log = line.closest('.chat-scrollable-area__message-container, [role="log"]');
    if (log) while (row.parentElement && row.parentElement !== log) row = row.parentElement;
    row.dataset.streamshadeNotice = 'gift';
  }
  function cardLogin(link) {
    try { return new URL(link.getAttribute('href'), location.origin).pathname.match(/^\/([a-zA-Z0-9_]{1,25})\/?$/)?.[1]?.toLowerCase() || null; } catch { return null; }
  }
  function markSidebarCards() {
    for (const link of document.querySelectorAll('.side-nav a.side-nav-card__link, .side-nav a.side-nav-card, .side-nav a.side-nav-card__collapsed')) {
      if (link.closest('.ss-fav-section')) continue;
      const card = link.parentElement?.closest('.side-nav-card') || link;
      // Hype train labels replace the category line; page-data.js supplies the
      // category so CSS can show it instead.
      for (const meta of link.querySelectorAll('.side-nav-card__metadata')) {
        const train = trainPattern.test(meta.textContent || '');
        if (train && !meta.hasAttribute('data-streamshade-hype')) meta.dataset.streamshadeHype = '';
        else if (!train && meta.hasAttribute('data-streamshade-hype')) { meta.removeAttribute('data-streamshade-hype'); meta.removeAttribute('data-streamshade-game'); }
      }
      const sponsored = Boolean(link.querySelector('.side-nav-card-promoted-bottom, .side-nav-promoted-followed-card__sponsorship, .side-nav-card--promoted-collapsed')) || [...link.querySelectorAll('p, span')].some(node => node.childElementCount === 0 && node.textContent.trim() === 'Sponsored');
      const wrapper = card.parentElement?.childElementCount === 1 ? card.parentElement : card;
      if (sponsored && !wrapper.hasAttribute('data-streamshade-sponsored')) wrapper.dataset.streamshadeSponsored = '';
      else if (!sponsored && wrapper.hasAttribute('data-streamshade-sponsored')) wrapper.removeAttribute('data-streamshade-sponsored');
      const login = cardLogin(link);
      const favourite = Boolean(login && favourites.some(item => item.login === login));
      const followed = Boolean(link.closest('[data-streamshade-section="followed"]'));
      const hideOriginal = favourite && followed && settings.enabled && settings.favouriteChannels;
      if (hideOriginal && !wrapper.hasAttribute('data-streamshade-favourite')) wrapper.dataset.streamshadeFavourite = '';
      else if (!hideOriginal && wrapper.hasAttribute('data-streamshade-favourite')) wrapper.removeAttribute('data-streamshade-favourite');
      if (settings.enabled && settings.favouriteChannels && login && !sidebarCollapsed()) addStar(link, login, favourite);
    }
  }
  function addStar(link, login, favourite) {
    let star = link.querySelector(':scope .ss-fav-star');
    if (!star) {
      star = document.createElement('span');
      star.className = 'ss-fav-star'; star.setAttribute('role', 'button'); star.tabIndex = 0;
      star.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9L12 3Z"/></svg>';
      const indicator = link.querySelector('.tw-channel-status-indicator');
      if (indicator) indicator.before(star); else { star.classList.add('ss-fav-star--floating'); link.append(star); }
    }
    star.dataset.login = login;
    star.classList.toggle('ss-fav-star--on', favourite);
    const label = favourite ? 'Remove from favourite channels' : 'Add to favourite channels';
    if (star.getAttribute('aria-label') !== label) { star.setAttribute('aria-label', label); star.title = label; }
  }
  function channelDetails(link) {
    const title = link.querySelector('[data-a-target="side-nav-title"]');
    const meta = link.querySelector('.side-nav-card__metadata');
    const status = link.querySelector('[data-a-target="side-nav-live-status"]');
    const viewers = status?.querySelector('span[aria-hidden="true"]')?.textContent.trim() || '';
    return {
      name: (title?.getAttribute('title') || title?.textContent || '').trim(),
      avatar: link.querySelector('.side-nav-card__avatar img, img.tw-image-avatar')?.src || '',
      meta: meta?.hasAttribute('data-streamshade-hype') && settings.hideHypeTrains ? meta.dataset.streamshadeGame || '' : (meta?.getAttribute('title') || meta?.textContent || '').trim(),
      hype: Boolean(meta?.hasAttribute('data-streamshade-hype')),
      // Collapsed cards have no dot, only screen-reader text such as "Live, Chess".
      live: Boolean(link.querySelector('.tw-channel-status-indicator')) || [...link.querySelectorAll('p')].some(node => /^live\b/i.test(node.textContent.trim())),
      viewers
    };
  }
  function originalLink(login) {
    return [...document.querySelectorAll('.side-nav a.side-nav-card__link, .side-nav a.side-nav-card, .side-nav a.side-nav-card__collapsed')].find(link => !link.closest('.ss-fav-section') && cardLogin(link) === login) || null;
  }
  async function toggleFavourite(login) {
    const { favourites: stored = [] } = await chrome.storage.local.get('favourites');
    const list = Array.isArray(stored) ? stored.filter(item => item && /^[a-z0-9_]{1,25}$/.test(item.login)) : [];
    if (list.some(item => item.login === login)) favourites = list.filter(item => item.login !== login);
    else {
      const link = originalLink(login);
      const details = link ? channelDetails(link) : {};
      favourites = [...list, { login, name: (details.name || login).slice(0, 25), avatar: /^https:\/\/static-cdn\.jtvnw\.net\//.test(details.avatar || '') ? details.avatar : '' }].slice(0, 100);
    }
    favouriteSignature = '';
    await chrome.storage.local.set({ favourites });
    scan();
  }
  function renderFavourites() {
    const nav = sidebar;
    const existing = document.querySelector('.ss-fav-section');
    if (!nav || !settings.enabled || !settings.favouriteChannels || !favourites.length) { existing?.remove(); favouriteSignature = ''; return; }
    const followedSection = nav.querySelector('[data-streamshade-section="followed"]') || nav.querySelector('.side-nav-section:not(.ss-fav-section):not(.ss-cat-section)');
    const categories = nav.querySelector('.ss-cat-section');
    // Favourites stay first when followed categories sit at the top too.
    const anchor = categories && categories.nextElementSibling === followedSection ? categories : followedSection;
    if (!anchor) return;
    const collapsed = Boolean(sidebarCollapsed());
    const items = favourites.map((item, order) => {
      const link = originalLink(item.login);
      const details = link ? channelDetails(link) : {};
      return { ...item, name: details.name || item.name || item.login, avatar: details.avatar || item.avatar, meta: details.live ? details.meta : 'Offline', live: Boolean(details.live), viewers: details.live ? details.viewers : '', order };
    }).sort((a, b) => (b.live - a.live) || (a.order - b.order));
    const signature = JSON.stringify([collapsed, items.map(item => [item.login, item.name, item.avatar, item.meta, item.live, item.viewers])]);
    if (existing && existing.nextElementSibling === anchor && signature === favouriteSignature) return;
    favouriteSignature = signature;
    const section = existing || document.createElement('div');
    section.className = 'ss-fav-section side-nav-section';
    section.setAttribute('role', 'group'); section.setAttribute('aria-label', 'Favourite Channels');
    const heading = document.createElement('h3'); heading.className = 'ss-fav-heading'; heading.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9L12 3Z"/></svg><span>Favourite Channels</span>';
    const cards = items.map(item => {
      const link = document.createElement('a');
      link.className = `ss-fav-card${item.live ? '' : ' ss-fav-card--offline'}`; link.href = `/${item.login}`; link.dataset.login = item.login;
      link.title = collapsed ? item.name : '';
      const avatar = document.createElement('span'); avatar.className = 'ss-fav-avatar';
      if (item.avatar) { const img = document.createElement('img'); img.src = item.avatar; img.alt = ''; avatar.append(img); }
      else avatar.textContent = item.name.slice(0, 1).toUpperCase();
      const copy = document.createElement('span'); copy.className = 'ss-fav-copy';
      const name = document.createElement('span'); name.className = 'ss-fav-name'; name.textContent = item.name;
      const meta = document.createElement('span'); meta.className = 'ss-fav-meta'; meta.textContent = item.meta;
      copy.append(name, meta);
      const status = document.createElement('span'); status.className = 'ss-fav-status';
      const star = document.createElement('span'); star.className = 'ss-fav-star ss-fav-star--on'; star.setAttribute('role', 'button'); star.tabIndex = 0; star.dataset.login = item.login;
      star.setAttribute('aria-label', 'Remove from favourite channels'); star.title = 'Remove from favourite channels';
      star.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9L12 3Z"/></svg>';
      status.append(star);
      if (item.live) {
        const dot = document.createElement('span'); dot.className = 'ss-fav-dot tw-channel-status-indicator';
        const count = document.createElement('span'); count.className = 'ss-fav-viewers'; count.textContent = item.viewers;
        status.append(dot, count);
      }
      link.append(avatar, copy, status);
      return link;
    });
    section.replaceChildren(heading, ...cards);
    if (section.nextElementSibling !== anchor) anchor.before(section);
  }
  // Followed categories come from page-data.js, which shares the request with
  // the home page and caches it for five minutes.
  function askFollowedGames() {
    if (!sidebar || !settings.enabled || settings.followedCategories === 'off' || Date.now() - gamesAsked < 300000) return;
    gamesAsked = Date.now();
    window.postMessage({ source: 'streamshade:content', type: 'followed-games' }, location.origin);
  }
  function compactCount(value) {
    if (value >= 1e6) return `${(value / 1e6).toFixed(value >= 1e7 ? 0 : 1).replace(/\.0$/, '')}M`;
    if (value >= 1e3) return `${(value / 1e3).toFixed(value >= 1e5 ? 0 : 1).replace(/\.0$/, '')}K`;
    return String(value);
  }
  function renderCategories() {
    const nav = sidebar;
    const existing = document.querySelector('.ss-cat-section');
    const place = settings.followedCategories;
    if (!nav || !settings.enabled || place === 'off' || !followedGames?.length) { existing?.remove(); gamesSignature = ''; return; }
    const followed = nav.querySelector('[data-streamshade-section="followed"]') || nav.querySelector('.side-nav-section:not(.ss-fav-section):not(.ss-cat-section)');
    if (!followed?.parentElement) return;
    const parent = followed.parentElement;
    const collapsed = Boolean(sidebarCollapsed());
    const signature = JSON.stringify([collapsed, place, settings.hideViewerCounts, followedGames]);
    const before = place === 'top' ? followed : null;
    const placed = existing && existing.parentElement === parent && (before ? existing.nextElementSibling === before : !existing.nextElementSibling);
    if (placed && signature === gamesSignature) return;
    const section = existing || document.createElement('div');
    if (signature !== gamesSignature) {
      gamesSignature = signature;
      section.className = 'ss-cat-section side-nav-section';
      section.setAttribute('role', 'group'); section.setAttribute('aria-label', 'Followed Categories');
      const heading = document.createElement('h3'); heading.className = 'ss-fav-heading ss-cat-heading';
      heading.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></svg><span>Followed Categories</span>';
      const cards = followedGames.map(game => {
        const link = document.createElement('a');
        link.className = `ss-fav-card ss-cat-card${game.viewers ? '' : ' ss-fav-card--offline'}`;
        link.href = `/directory/category/${encodeURIComponent(game.slug)}`;
        link.title = collapsed ? game.name : '';
        const art = document.createElement('span'); art.className = 'ss-cat-art';
        if (game.art) { const img = document.createElement('img'); img.src = game.art; img.alt = ''; img.loading = 'lazy'; art.append(img); }
        else art.textContent = game.name.slice(0, 1).toUpperCase();
        const copy = document.createElement('span'); copy.className = 'ss-fav-copy';
        const name = document.createElement('span'); name.className = 'ss-fav-name'; name.textContent = game.name;
        const meta = document.createElement('span'); meta.className = 'ss-fav-meta'; // "Hide viewer counts" covers these too: say Live instead of the number.
        meta.textContent = !game.viewers ? 'No one live' : settings.hideViewerCounts ? 'Live' : `${compactCount(game.viewers)} watching`;
        copy.append(name, meta);
        link.append(art, copy);
        return link;
      });
      section.replaceChildren(heading, ...cards);
    }
    if (before) parent.insertBefore(section, before); else parent.append(section);
  }
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'streamshade:followed-games') return;
    const games = event.data.games;
    // A refusal keeps what we had and asks again in a minute.
    if (!Array.isArray(games)) { gamesAsked = Date.now() - 240000; return; }
    followedGames = games.filter(game => game && typeof game.name === 'string' && typeof game.slug === 'string' && /^[\w-]{1,80}$/.test(game.slug)).slice(0, 50).map(game => ({
      name: game.name.slice(0, 80), slug: game.slug, viewers: Number.isFinite(game.viewers) && game.viewers > 0 ? Math.floor(game.viewers) : 0,
      art: typeof game.art === 'string' && /^https:\/\/static-cdn\.jtvnw\.net\//.test(game.art) ? game.art : ''
    }));
    renderCategories();
  });
  // ---- Live previews ------------------------------------------------------
  // Hovering a live channel in the sidebar shows a muted player beside the
  // list, one at a time, with its title and how long it has been live.
  const previewCards = '.side-nav a.side-nav-card__link, .side-nav a.side-nav-card, .side-nav a.side-nav-card__collapsed, .side-nav a.ss-fav-card:not(.ss-cat-card)';
  const streamInfo = new Map();
  let previewCard = null;
  let previewBox = null;
  let previewTimer;
  let previewClock;
  async function loadStream(login) {
    const known = streamInfo.get(login);
    if (known && Date.now() - known.at < 60000) return known;
    const response = await fetch('https://gql.twitch.tv/gql', {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko', 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ query: 'query StreamshadePreview($login: String!) { user(login: $login) { displayName stream { title createdAt viewersCount game { displayName } } } }', variables: { login } })
    });
    if (!response.ok) throw new Error(`Twitch returned ${response.status}`);
    const user = (await response.json())?.data?.user;
    const stream = user?.stream;
    const info = { at: Date.now(), live: Boolean(stream), name: typeof user?.displayName === 'string' ? user.displayName.slice(0, 25) : login, title: typeof stream?.title === 'string' ? stream.title.slice(0, 200) : '', game: typeof stream?.game?.displayName === 'string' ? stream.game.displayName.slice(0, 80) : '', start: Date.parse(stream?.createdAt || '') || 0, viewers: Number.isFinite(stream?.viewersCount) ? stream.viewersCount : 0 };
    streamInfo.set(login, info);
    if (streamInfo.size > 200) streamInfo.delete(streamInfo.keys().next().value);
    return info;
  }
  function liveFor(start) {
    const minutes = Math.max(0, Math.floor((Date.now() - start) / 60000));
    const hours = Math.floor(minutes / 60);
    return hours ? `${hours}h ${String(minutes % 60).padStart(2, '0')}m` : `${minutes}m`;
  }
  function hidePreview() {
    clearTimeout(previewTimer); clearInterval(previewClock);
    previewCard = null;
    previewBox?.remove(); previewBox = null;
    root?.classList.remove('ss-preview-showing');
  }
  function placePreview() {
    if (!previewBox || !previewCard?.isConnected) { hidePreview(); return; }
    const card = previewCard.getBoundingClientRect();
    const nav = (sidebar || previewCard).getBoundingClientRect();
    const height = previewBox.offsetHeight || 250;
    previewBox.style.left = `${Math.round(nav.right + 8)}px`;
    previewBox.style.top = `${Math.round(Math.min(Math.max(8, card.top + card.height / 2 - height / 2), innerHeight - height - 8))}px`;
  }
  function showPreview(card, login) {
    hidePreview();
    previewCard = card;
    const box = document.createElement('div'); box.className = 'ss-preview'; box.setAttribute('aria-hidden', 'true');
    const screen = document.createElement('div'); screen.className = 'ss-preview-screen';
    const still = document.createElement('img'); still.alt = ''; still.src = `https://static-cdn.jtvnw.net/previews-ttv/live_user_${login}-440x248.jpg?t=${Math.floor(Date.now() / 60000)}`;
    const frame = document.createElement('iframe'); frame.tabIndex = -1; frame.title = '';
    frame.setAttribute('allow', 'autoplay');
    frame.src = `https://player.twitch.tv/?channel=${encodeURIComponent(login)}&parent=${location.hostname}&muted=true&autoplay=true&controls=false`;
    const badge = document.createElement('span'); badge.className = 'ss-preview-badge'; badge.textContent = 'LIVE';
    screen.append(still, frame, badge);
    const copy = document.createElement('div'); copy.className = 'ss-preview-copy';
    const title = document.createElement('div'); title.className = 'ss-preview-title'; title.textContent = '';
    const meta = document.createElement('div'); meta.className = 'ss-preview-meta';
    copy.append(title, meta);
    box.append(screen, copy);
    document.body.append(box);
    previewBox = box;
    root.classList.add('ss-preview-showing');
    placePreview();
    loadStream(login).then(info => {
      if (previewBox !== box) return;
      if (!info.live) { hidePreview(); return; }
      title.textContent = info.title || info.name;
      const draw = () => { meta.textContent = [info.name, info.game, info.start ? `Live for ${liveFor(info.start)}` : ''].filter(Boolean).join(' · '); };
      draw(); previewClock = setInterval(draw, 30000);
      placePreview();
    }).catch(() => { if (previewBox === box) title.textContent = ''; });
  }
  function previewTarget(card) {
    if (card.classList.contains('ss-fav-card')) return card.classList.contains('ss-fav-card--offline') ? null : card.dataset.login;
    return channelDetails(card).live ? cardLogin(card) : null;
  }
  document.addEventListener('pointerover', event => {
    if (!settings.enabled || !settings.sidebarPreviews || event.pointerType === 'touch') return;
    const card = event.target.closest?.(previewCards);
    if (!card || card === previewCard) return;
    // Hovering the favourites star means "favourite this", not "preview it".
    if (event.target.closest('.ss-fav-star')) return;
    const login = previewTarget(card);
    clearTimeout(previewTimer);
    if (!login) { hidePreview(); return; }
    if (previewBox) { showPreview(card, login); return; }
    previewTimer = setTimeout(() => { if (card.matches(':hover')) showPreview(card, login); }, 450);
  }, true);
  document.addEventListener('pointerout', event => {
    const card = event.target.closest?.(previewCards);
    if (!card) return;
    if (event.relatedTarget && card.contains(event.relatedTarget)) return;
    clearTimeout(previewTimer);
    if (card === previewCard) hidePreview();
  }, true);
  document.addEventListener('pointerdown', () => hidePreview(), true);
  addEventListener('scroll', () => placePreview(), true);
  function expandFollowed() {
    if (!settings.enabled || !settings.showAllFollowed || !sidebar || sidebarCollapsed()) return;
    const button = sidebar.querySelector('[data-streamshade-section="followed"] [data-a-target="side-nav-show-more-button"]');
    if (!button) { expandClicks = 0; return; }
    // Twitch loads more followed channels per click; keep clicking until the
    // button disappears, with a ceiling so a broken page can never loop.
    if (expandClicks >= 60) return;
    expandClicks++;
    button.click();
    clearTimeout(expandTimer);
    expandTimer = setTimeout(expandFollowed, 350);
  }
  function sidebarCollapsed() {
    return sidebar?.classList.contains('side-nav--collapsed') || sidebar?.querySelector('[data-a-target="side-nav-expand-button"]');
  }
  function setPeek(state) {
    // ss-peek-open floats the expanded list over the page instead of pushing
    // the player across; ss-peek-closing plays the slide back before Twitch
    // collapses it.
    root.classList.toggle('ss-peek-open', state === 'open');
    root.classList.toggle('ss-peek-closing', state === 'closing');
    const column = sidebar && [...(document.querySelector('.twilight-main')?.parentElement?.children || [])].find(node => node.contains(sidebar));
    document.querySelectorAll('.ss-peek-column').forEach(node => { if (node !== column || !state) node.classList.remove('ss-peek-column'); });
    if (state && column) column.classList.add('ss-peek-column');
  }
  function closeHover(immediate = false) {
    clearTimeout(hoverTimer);
    if (!hoverOpened) { setPeek(null); return; }
    const collapse = () => {
      const nav = sidebar;
      if (hoverOpened && nav && !sidebarCollapsed()) {
        // Twitch sizes the player from the nav's width at the moment it
        // collapses. The peek nav floats at full width, so without this the
        // player shrinks by the expanded width after every hover. The nav is
        // already clipped out of sight, so narrowing it now shows nothing.
        nav.style.setProperty('width', '5rem', 'important');
        nav.querySelector('[data-a-target="side-nav-collapse-button"], [data-a-target="side-nav-arrow"]')?.click();
        setTimeout(() => nav.style.removeProperty('width'), 600);
      }
      hoverOpened = false; setPeek(null);
    };
    if (immediate || matchMedia('(prefers-reduced-motion: reduce)').matches) { collapse(); return; }
    setPeek('closing');
    hoverTimer = setTimeout(collapse, 140);
  }
  function bindSidebar() {
    const node = document.querySelector('.side-nav');
    if (node === sidebar) return;
    closeHover(true); sidebar = node;
    if (!node) return;
    node.addEventListener('pointerenter', () => {
      clearTimeout(hoverTimer);
      if (!settings.enabled || !settings.sidebarHover) return;
      if (hoverOpened) { setPeek('open'); return; }
      if (!sidebarCollapsed()) return;
      // A short dwell stops the list flying open when the pointer only
      // crosses the edge of the window.
      hoverTimer = setTimeout(() => {
        const button = node.querySelector('[data-a-target="side-nav-expand-button"], [data-a-target="side-nav-arrow"]');
        if (!button || !sidebarCollapsed()) return;
        hoverOpened = true; setPeek('open'); button.click();
      }, 90);
    });
    node.addEventListener('pointerleave', () => { clearTimeout(hoverTimer); if (hoverOpened) hoverTimer = setTimeout(closeHover, 200); });
    node.addEventListener('click', event => {
      if (event.isTrusted && event.target.closest('[data-a-target="side-nav-collapse-button"], [data-a-target="side-nav-expand-button"], [data-a-target="side-nav-arrow"]')) { clearTimeout(hoverTimer); hoverOpened = false; setPeek(null); }
    });
  }
  function onSidebarActivate(event) {
    if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
    const star = event.target.closest?.('.ss-fav-star');
    if (star) {
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
      if (event.type === 'click' || event.type === 'keydown') toggleFavourite(star.dataset.login);
      return;
    }
    const card = event.target.closest?.('.ss-fav-card');
    if (!card || event.type !== 'click' || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    // Use Twitch's own link when it is on the page so navigation stays in-app.
    const original = originalLink(card.dataset.login);
    if (original) original.click();
    else { history.pushState(history.state, '', `/${card.dataset.login}`); window.dispatchEvent(new PopStateEvent('popstate', { state: history.state })); }
  }
  for (const type of ['click', 'keydown']) document.addEventListener(type, onSidebarActivate, true);
  for (const type of ['pointerdown', 'mousedown', 'mouseup']) document.addEventListener(type, event => { if (event.target.closest?.('.ss-fav-star')) event.stopPropagation(); }, true);
  function moveChat() {
    if (!settings.enabled || !settings.chatOnLeft) return;
    const chat = document.querySelector('.channel-root__right-column');
    const nav = document.querySelector('.side-nav');
    const main = document.querySelector('.twilight-main');
    const row = main?.parentElement;
    if (chat && nav && row && getComputedStyle(row).display === 'flex') {
      const navColumn = [...row.children].find(node => node.contains(nav));
      const chatColumn = [...row.children].find(node => node !== main && node.contains(chat));
      if (navColumn && chatColumn && navColumn !== chatColumn) {
        row.classList.add('ss-layout-row'); main.classList.add('ss-main-column');
        navColumn.classList.add('ss-nav-column'); chatColumn.classList.add('ss-chat-column');
      }
    }
    const chatWidth = chat?.getBoundingClientRect().width || 0;
    const navWidth = nav?.getBoundingClientRect().width || 0;
    const width = chatWidth > 50 ? `${Math.round(chatWidth)}px` : '0px';
    if (root.style.getPropertyValue('--ss-chat-width') !== width) root.style.setProperty('--ss-chat-width', width);
    const sidebarWidth = `${Math.round(navWidth)}px`;
    if (root.style.getPropertyValue('--ss-sidebar-width') !== sidebarWidth) root.style.setProperty('--ss-sidebar-width', sidebarWidth);
  }
  function pauseFrontPage() {
    if (!settings.enabled || !settings.pauseFeatured || !/^\/?$/.test(location.pathname)) return;
    for (const video of document.querySelectorAll('.front-page-carousel video, [data-a-target="front-page-carousel"] video, .featured-content-carousel video')) {
      const source = video.currentSrc || video.src;
      if (pausedFeatured.get(video) !== source && !video.paused) { video.pause(); pausedFeatured.set(video, source); }
    }
  }
  function processMessage(line) {
    if (!settings.enabled || settings.deletedStyle === 'native') return;
    const id = line.getAttribute('data-id') || line.getAttribute('data-message-id') || line.getAttribute('msg-id');
    const deleted = line.classList.contains('chat-line__message--deleted') || line.getAttribute('data-deleted') === 'true' || line.querySelector('[data-a-target="chat-deleted-message-placeholder"], .chat-line__message--deleted-notice');
    if (!deleted) {
      if (line.classList.contains('ss-deleted')) line.classList.remove('ss-deleted');
      const fragments = [...line.querySelectorAll('[data-a-target="chat-message-text"], .text-fragment')].filter(node => !node.parentElement.closest('[data-a-target="chat-message-text"]'));
      const text = fragments.map(node => node.textContent).join('');
      if (text && text.length <= 5000) { nodeCache.set(line, text); if (id) messageCache.set(id, text); }
      if (messageCache.size > 500) messageCache.delete(messageCache.keys().next().value);
      return;
    }
    if (!line.classList.contains('ss-deleted')) line.classList.add('ss-deleted');
    const cached = id ? messageCache.get(id) || nodeCache.get(line) : nodeCache.get(line);
    if (cached && !line.querySelector('.ss-deleted-copy') && !line.querySelector('.text-fragment')) {
      const copy = document.createElement('span');
      copy.className = 'ss-deleted-copy'; copy.textContent = cached;
      const note = document.createElement('span'); note.className = 'ss-deleted-note'; note.textContent = '(deleted)';
      line.append(copy, note); line.classList.add('ss-has-copy');
    }
  }
  function cards() {
    if (!settings.enabled || !settings.showUptime || Date.now() - lastCards < 10000) return;
    lastCards = Date.now();
    const items = [];
    for (const card of document.querySelectorAll('[data-a-target="preview-card-image-link"], [data-a-target="preview-card-thumbnail-link"]')) {
      if (!card.getClientRects().length) continue;
      const rect = card.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > innerHeight) continue;
      const login = new URL(card.href, location.href).pathname.match(/^\/([\w]{1,25})\/?$/)?.[1];
      if (!login) continue;
      if (!card.dataset.streamshadeCard) card.dataset.streamshadeCard = `ss-card-${++cardSequence}`;
      card.classList.add('ss-card-position');
      items.push({ id: card.dataset.streamshadeCard, login });
      if (items.length === 8) break;
    }
    if (items.length) window.postMessage({ source: 'streamshade:content', type: 'uptime', items }, location.origin);
  }
  function drawUptime() {
    if (!settings.enabled || !settings.showUptime) return;
    for (const [id, time] of uptime) {
      const card = document.querySelector(`[data-streamshade-card="${id}"]`);
      if (!card) { uptime.delete(id); continue; }
      let badge = card.querySelector('.ss-uptime');
      if (!badge) { badge = document.createElement('span'); badge.className = 'ss-uptime'; card.appendChild(badge); }
      const seconds = Math.max(0, Math.floor((Date.now() - time) / 1000));
      badge.textContent = `LIVE ${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
      badge.title = 'Stream uptime';
    }
  }
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'streamshade:cards' || !Array.isArray(event.data.items)) return;
    for (const item of event.data.items.slice(0, 8)) if (/^ss-card-\d+$/.test(item.id) && Number.isFinite(item.time) && item.time > 0 && item.time <= Date.now()) uptime.set(item.id, item.time);
    drawUptime();
  });
  function reservePlayer() {
    // Twitch draws the stream title and About panels at the top of the page,
    // then pushes them below the player a moment later by setting margin-top.
    // Hold the player's space until it does. CSS stops applying the moment
    // Twitch sets its own margin, so its value always wins.
    if (!settings.enabled) return;
    for (const info of document.querySelectorAll('.channel-root__info:not([style*="margin-top"])')) {
      const main = info.parentElement;
      const player = main?.querySelector(':scope > .channel-root__player');
      if (!player || player.matches('.channel-root__player--offline') || info.closest('.channel-root--theatre, .channel-root--watch-theatre')) continue;
      const height = Math.round(player.getBoundingClientRect().height);
      if (height < 100) continue;
      if (main.style.getPropertyValue('--ss-player-height') !== `${height}px`) main.style.setProperty('--ss-player-height', `${height}px`);
      if (!info.classList.contains('ss-reserve-info')) info.classList.add('ss-reserve-info');
    }
  }
  // The parts of a scan that change what is on screen. They also run the
  // moment Twitch adds something, before the browser paints it, so hidden
  // parts never flash and inserted parts never push things along a second
  // later.
  function layoutPass() {
    markSections(); markPromotions(); markShouts(); placeFarmerLink(); markChatPromotions(); markHighlights(); bindSidebar(); markSidebarCards(); renderFavourites(); askFollowedGames(); renderCategories(); reservePlayer(); moveChat();
  }
  function scan() {
    if (!document.documentElement) return;
    if (path !== location.pathname) { path = location.pathname; messageCache.clear(); uptime.clear(); lastCards = 0; closeHover(true); hidePreview(); }
    layoutPass(); expandFollowed(); pauseFrontPage(); cards();
    for (const line of document.querySelectorAll(chatSelector)) processMessage(line);
    for (const line of document.querySelectorAll('.user-notice-line:not([data-streamshade-checked]), [data-test-selector="user-notice-line"]:not([data-streamshade-checked])')) markChatNotice(line);
  }
  const chatLog = '.chat-scrollable-area__message-container, [role="log"]';
  let layoutBusy = false;
  let started = false;
  const observer = new MutationObserver(records => {
    // Cache newly arrived chat text before a future moderation mutation can
    // replace it. No chat messages are saved to extension storage.
    let pageChanged = false;
    for (const record of records) {
      // New page parts, but not chat traffic or Streamshade's own elements.
      if (!pageChanged && record.type === 'childList' && record.addedNodes.length) {
        const target = record.target.nodeType === 1 ? record.target : null;
        if (target && !target.closest(chatLog) && !target.closest('.ss-fav-section, .ss-cat-section, .ss-farmer-link, .ss-fav-star, .ss-preview')) {
          for (const node of record.addedNodes) if (node.nodeType === 1 && !(node.classList.contains('ss-fav-section') || node.classList.contains('ss-cat-section') || node.classList.contains('ss-preview') || node.classList.contains('ss-fav-star') || node.classList.contains('ss-farmer-link') || node.classList.contains('ss-uptime'))) { pageChanged = true; break; }
        }
      }
      const parent = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      const line = parent?.closest(chatSelector);
      if (line) processMessage(line);
      for (const node of record.addedNodes) if (node.nodeType === 1) {
        if (node.matches(chatSelector)) processMessage(node);
        if (node.matches(noticeSelector)) markChatNotice(node);
        for (const child of node.querySelectorAll(noticeSelector)) markChatNotice(child);
        for (const child of node.querySelectorAll(chatSelector)) processMessage(child);
      }
    }
    // Mutation callbacks run before the next paint, so marking here hides or
    // places things in the same frame Twitch adds them.
    if (pageChanged && started && settings.enabled && !layoutBusy) {
      layoutBusy = true;
      try { layoutPass(); } catch (error) { console.debug('[Streamshade] layout pass failed', error); } finally { layoutBusy = false; }
    }
  });
  function start() {
    started = true;
    applySettings();
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-deleted'] });
    setInterval(() => { scan(); drawUptime(); }, 1000);
    document.addEventListener('play', pauseFrontPage, true);
  }
  const validFavourites = value => Array.isArray(value) ? value.filter(item => item && typeof item.login === 'string' && /^[a-z0-9_]{1,25}$/.test(item.login)).map(item => ({ login: item.login, name: typeof item.name === 'string' ? item.name.slice(0, 25) : item.login, avatar: typeof item.avatar === 'string' && /^https:\/\/static-cdn\.jtvnw\.net\//.test(item.avatar) ? item.avatar : '' })) : [];
  chrome.storage.local.get(['settings', 'favourites']).then(({ settings: value, favourites: stored }) => { settings = { ...defaults, ...value }; favourites = validFavourites(stored); if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start, { once: true }); });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.favourites) { favourites = validFavourites(changes.favourites.newValue); favouriteSignature = ''; if (!changes.settings) scan(); }
    if (area === 'local' && changes.settings) { settings = { ...defaults, ...changes.settings.newValue }; lastCards = 0; expandClicks = 0; gamesSignature = ''; if (!settings.enabled || !settings.sidebarPreviews) hidePreview(); applySettings(); }
  });
})();
