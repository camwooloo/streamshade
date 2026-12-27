// Quality-of-life helpers for the player, chat, browse pages and VODs.
// Runs in the extension's isolated world next to content.js and features.js.
// Each helper checks its own setting on every pass, so switching one off in
// the popup takes effect in open tabs without a reload.
(() => {
  'use strict';
  const defaults = globalThis.StreamshadeDefaults;
  let settings = { ...defaults };
  const top = window === window.top;
  const qualityValues = { source: 'chunked', 1080: '1080p60', 720: '720p60', 480: '480p30', 360: '360p30', 160: '160p30' };
  const reserved = new Set(['directory', 'videos', 'settings', 'search', 'p', 'downloads', 'jobs', 'turbo', 'subscriptions', 'wallet', 'drops', 'inventory', 'friends', 'messages', 'payments', 'prime', 'store', 'u', 'moderator', 'popout', 'following', 'clip', 'clips', 'collections', 'team', 'bits', 'login', 'signup', 'privacy', 'legal']);
  const bots = new Set(['nightbot', 'streamelements', 'streamlabs', 'moobot', 'fossabot', 'wizebot', 'sery_bot', 'soundalerts', 'botisimo', 'coebot', 'deepbot', 'phantombot', 'stay_hydrated_bot', 'kofistreambot', 'pokemoncommunitygame', 'streamcaptainbot', 'blerp', 'own3d', 'commanderroot', 'frostytoolsdotcom', 'creatisbot', 'lumiastream', 'tangiabot', 'songlistbot', 'ankhbot', 'vivbot', 'supibot', 'pretzelrocks']);
  const speeds = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
  const adStates = ['searching', 'replacing', 'muting', 'unavailable', 'waiting'];
  let engine = { state: 'ready', time: 0 };
  let path = '';
  let pathStart = 0;
  let toastNode;
  let toastTimer;

  // ---- Shared helpers -------------------------------------------------------
  const on = key => settings.enabled && settings[key];
  const list = (text, limit = 100) => [...new Set(String(text || '').split(/[,\n]/).map(item => item.trim().toLowerCase().replace(/^@/, '')).filter(Boolean))].slice(0, limit);
  const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function wordMatcher(words) {
    if (!words.length) return null;
    try { return new RegExp(`(?:^|[^\\p{L}\\p{N}_])(?:${words.map(escape).join('|')})(?=$|[^\\p{L}\\p{N}_])`, 'iu'); } catch { return null; }
  }
  function adActive() {
    if (Date.now() - engine.time < 18000 && adStates.includes(engine.state)) return true;
    return [...document.querySelectorAll('[data-a-target="video-ad-label"], [data-a-target="video-ad-countdown"]')].some(node => node.getClientRects().length);
  }
  function playerRoot() { return document.querySelector('[data-a-target="video-player"], .video-player'); }
  function video() { return playerRoot()?.querySelector('video') || (location.hostname === 'player.twitch.tv' ? document.querySelector('video') : null); }
  function channel() {
    if (location.hostname === 'player.twitch.tv') return (new URLSearchParams(location.search).get('channel') || '').toLowerCase() || null;
    const name = location.pathname.match(/^\/([a-zA-Z0-9_]{1,25})(?:\/|$)/)?.[1]?.toLowerCase();
    return name && !reserved.has(name) ? name : null;
  }
  function vodId() {
    if (location.hostname === 'player.twitch.tv') return new URLSearchParams(location.search).get('video')?.replace(/^v/, '').match(/^\d+$/)?.[0] || null;
    return location.pathname.match(/^\/videos\/(\d+)/)?.[1] || null;
  }
  function isLive() {
    if (vodId()) return false;
    if (location.hostname === 'player.twitch.tv') return Boolean(channel());
    // An offline channel page autoplays an old broadcast in the same player.
    return Boolean(channel()) && /^\/[a-zA-Z0-9_]{1,25}\/?$/.test(location.pathname) && !offlinePage();
  }
  function offlinePage() { return Boolean(document.querySelector('.channel-status-info--offline, .channel-root__player--offline')); }
  function liveEdge(media) { return media.buffered.length ? media.buffered.end(media.buffered.length - 1) : NaN; }
  function toast(text) {
    const root = playerRoot();
    if (!root) return;
    if (!toastNode) {
      toastNode = document.createElement('div');
      toastNode.id = 'streamshade-qol-toast';
      toastNode.setAttribute('role', 'status');
    }
    if (toastNode.parentElement !== root) root.appendChild(toastNode);
    toastNode.textContent = text;
    toastNode.classList.add('ss-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastNode.classList.remove('ss-visible'), 1600);
  }
  function store(key) { return chrome.storage.local.get(key).then(result => result[key] || {}).catch(() => ({})); }
  function clock(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    return `${s >= 3600 ? Math.floor(s / 3600) + ':' : ''}${String(Math.floor(s / 60) % 60).padStart(s >= 3600 ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  // ---- Preferred quality ----------------------------------------------------
  // Twitch reads its saved quality when the player starts, so write it before
  // that happens. A local mirror lets this run synchronously at document_start.
  function applyQuality(value) {
    try {
      const target = qualityValues[value];
      if (!target) return;
      localStorage.setItem('video-quality', JSON.stringify({ default: target }));
    } catch {}
  }
  try { if (localStorage.getItem('streamshade:enabled') !== 'false') applyQuality(localStorage.getItem('streamshade:quality')); } catch {}
  function rememberQuality() {
    try {
      localStorage.setItem('streamshade:quality', settings.preferredQuality);
      localStorage.setItem('streamshade:enabled', String(settings.enabled));
    } catch {}
    if (settings.enabled) applyQuality(settings.preferredQuality);
  }

  // ---- Catch up to live -----------------------------------------------------
  let catchingUp = null;
  function catchUp() {
    const media = video();
    if (catchingUp && catchingUp !== media) catchingUp = null;
    const stop = () => { if (catchingUp) { if (catchingUp.playbackRate === 1.1) catchingUp.playbackRate = 1; catchingUp = null; } };
    if (!media || !on('catchUpLive') || !isLive() || media.paused || adActive()) return stop();
    const lag = liveEdge(media) - media.currentTime;
    if (!Number.isFinite(lag)) return stop();
    if (!catchingUp && lag > 5 && media.playbackRate === 1) { media.playbackRate = 1.1; catchingUp = media; }
    else if (catchingUp && lag < 1.5) stop();
  }

  // ---- Recover from player errors and prompts ------------------------------
  let stall = { media: null, time: 0, since: 0, nudged: false };
  function reloadOnce(reason) {
    // At most three reloads in ten minutes, so a broken stream cannot loop.
    let history = [];
    try { history = JSON.parse(sessionStorage.getItem('streamshade:reloads') || '[]').filter(time => Date.now() - time < 600000); } catch {}
    if (history.length >= 3 || document.visibilityState !== 'visible') return;
    history.push(Date.now());
    try { sessionStorage.setItem('streamshade:reloads', JSON.stringify(history)); } catch {}
    console.info(`[Streamshade] Reloading the player after ${reason}.`);
    location.reload();
  }
  function recover() {
    if (!on('autoRecover')) return;
    const gate = document.querySelector('[data-a-target="content-classification-gate-overlay-start-watching-button"], [data-a-target="player-overlay-mature-accept"]');
    if (gate?.getClientRects().length) gate.click();
    for (const button of document.querySelectorAll('[data-a-target^="player-overlay"] button, .content-overlay-gate button')) {
      if (/^(continue watching|i'?m still watching|start watching|keep watching)$/i.test(button.textContent.trim())) button.click();
    }
    const overlay = document.querySelector('[data-a-target="player-overlay-content-gate"], .content-overlay-gate');
    if (overlay?.getClientRects().length && /error\s*#?\s*(1000|2000|3000|4000|5000)/i.test(overlay.textContent)) {
      const retry = [...overlay.querySelectorAll('button')].find(button => /retry|try again|reload/i.test(button.textContent));
      if (retry) retry.click(); else reloadOnce('a player error');
      return;
    }
    const media = video();
    if (!media || !isLive() || media.paused || media.ended || adActive() || Date.now() - pathStart < 15000) { stall = { media, time: media?.currentTime || 0, since: Date.now(), nudged: false }; return; }
    if (stall.media !== media || Math.abs(media.currentTime - stall.time) > 0.25) { stall = { media, time: media.currentTime, since: Date.now(), nudged: false }; return; }
    const stuck = Date.now() - stall.since;
    if (stuck > 20000 && !stall.nudged) {
      stall.nudged = true;
      const edge = liveEdge(media);
      if (Number.isFinite(edge) && edge - media.currentTime > 1) media.currentTime = edge - 1;
      media.play?.().catch(() => {});
    } else if (stuck > 40000) reloadOnce('a stalled stream');
  }

  // ---- Theatre mode ---------------------------------------------------------
  let theatreDone = '';
  function theatre() {
    if (!top || !on('autoTheatre') || theatreDone === path || !(isLive() || vodId())) return;
    const button = document.querySelector('[data-a-target="player-theatre-mode-button"]');
    if (!button) return;
    theatreDone = path;
    if (!/exit/i.test(button.getAttribute('aria-label') || '')) button.click();
  }

  // ---- Per-channel volume ---------------------------------------------------
  let volumeApplied = '';
  let volumeQuietUntil = 0;
  let volumeTimer;
  async function applyVolume() {
    const name = channel();
    const media = video();
    if (!on('channelVolume') || !name || vodId() || volumeApplied === path || !media || media.readyState < 1) return;
    volumeApplied = path;
    const saved = (await store('channelVolumes'))[name];
    if (typeof saved?.v !== 'number' || video() !== media) return;
    volumeQuietUntil = Date.now() + 1500;
    media.volume = Math.min(1, Math.max(0, saved.v));
    try { localStorage.setItem('volume', String(media.volume)); } catch {}
  }
  document.addEventListener('volumechange', event => {
    const name = channel();
    if (!on('channelVolume') || !name || event.target !== video() || Date.now() < volumeQuietUntil || adActive()) return;
    const level = event.target.volume;
    clearTimeout(volumeTimer);
    volumeTimer = setTimeout(async () => {
      const volumes = await store('channelVolumes');
      volumes[name] = { v: Math.round(level * 100) / 100, at: Date.now() };
      const entries = Object.entries(volumes).sort((a, b) => b[1].at - a[1].at).slice(0, 200);
      chrome.storage.local.set({ channelVolumes: Object.fromEntries(entries) }).catch(() => {});
    }, 800);
  }, true);

  // ---- Scroll for volume ----------------------------------------------------
  window.addEventListener('wheel', event => {
    if (!on('scrollVolume') || event.ctrlKey || !event.deltaY) return;
    const root = playerRoot();
    if (!root?.contains(event.target) || event.target.closest('[data-a-target="player-settings-menu"], [role="menu"], [role="dialog"]')) return;
    const media = video();
    if (!media) return;
    event.preventDefault();
    const step = event.deltaY < 0 ? 0.05 : -0.05;
    media.volume = Math.min(1, Math.max(0, Math.round((media.volume + step) * 100) / 100));
    if (step > 0 && media.muted) media.muted = false;
    try { localStorage.setItem('volume', String(media.volume)); } catch {}
    toast(media.muted || media.volume === 0 ? 'Muted' : `Volume ${Math.round(media.volume * 100)}%`);
  }, { capture: true, passive: false });

  // ---- Screenshot -----------------------------------------------------------
  function screenshot() {
    const media = video();
    if (!media?.videoWidth) { toast('Nothing to capture yet'); return; }
    const canvas = document.createElement('canvas');
    canvas.width = media.videoWidth; canvas.height = media.videoHeight;
    try { canvas.getContext('2d').drawImage(media, 0, 0); } catch { toast('This video cannot be captured'); return; }
    canvas.toBlob(blob => {
      if (!blob) { toast('This video cannot be captured'); return; }
      const now = new Date();
      const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `${channel() || (vodId() ? 'vod-' + vodId() : 'twitch')}_${stamp}.png`;
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      toast('Screenshot saved');
    }, 'image/png');
  }
  const svg = path => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  const buttonIcons = {
    shot: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
    pip: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="11" width="7" height="6" rx="1"/>'),
    sleep: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z"/>'),
    rewind: svg('<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 8v4l3 2"/>')
  };
  // Each player button: [class, setting, when shown, label, icon or text, click]
  function playerButtons() {
    return [
      ['ss-shot-button', 'screenshotButton', true, 'Save a screenshot (Alt+S)', buttonIcons.shot, screenshot],
      ['ss-pip-button', 'pipButton', true, 'Picture-in-picture (Alt+P)', buttonIcons.pip, pip],
      ['ss-sleep-button', 'sleepTimer', true, sleepMinutes ? `Sleep timer: pausing in ${Math.max(1, Math.ceil((sleepUntil - Date.now()) / 60000))} min. Click to change.` : 'Sleep timer', sleepMinutes ? `<span class="ss-button-text">${Math.max(1, Math.ceil((sleepUntil - Date.now()) / 60000))}m</span>` : buttonIcons.sleep, cycleSleep],
      ['ss-rewind-button', 'liveRewind', isLive(), 'Rewind 1 minute (Alt+R)', buttonIcons.rewind, () => rewind()],
      ['ss-speed-button', 'vodSpeedControl', Boolean(vodId()), 'Playback speed. Click for faster, Shift+click for slower (Shift+> and Shift+<)', `<span class="ss-button-text">${video()?.playbackRate || 1}×</span>`, event => changeSpeed(event.shiftKey ? -1 : 1)]
    ];
  }
  function controls() {
    const group = document.querySelector('.player-controls__right-control-group');
    for (const [cls, key, shown, label, content, action] of playerButtons().reverse()) {
      let button = document.querySelector('.' + cls);
      if (!on(key) || !shown || !group) { button?.remove(); continue; }
      if (!button || button.parentElement !== group) {
        button?.remove();
        button = document.createElement('button');
        button.type = 'button'; button.className = `ss-player-button ${cls}`;
        button.addEventListener('click', event => playerButtons().find(item => item[0] === cls)?.[5](event));
        group.prepend(button);
      }
      if (button.title !== label) { button.title = label; button.setAttribute('aria-label', label); }
      if (button.dataset.content !== content) { button.innerHTML = content; button.dataset.content = content; }
    }
  }

  // ---- VOD speed and resume -------------------------------------------------
  function changeSpeed(direction) {
    const media = video();
    if (!media || !vodId()) return;
    const index = speeds.findIndex(value => value >= media.playbackRate - 0.01);
    const next = speeds[Math.min(speeds.length - 1, Math.max(0, (index < 0 ? speeds.indexOf(1) : index) + direction))];
    media.playbackRate = next;
    toast(`Speed ${next}×`);
    controls();
  }
  let resumeDone = '';
  let lastSave = 0;
  async function vod() {
    const id = vodId();
    const media = video();
    if (!id || !media || !Number.isFinite(media.duration) || media.duration < 120) return;
    if (on('vodResume') && resumeDone !== path) {
      resumeDone = path;
      const saved = (await store('vodPositions'))[id];
      const hasTime = new URLSearchParams(location.search).has('t');
      if (!hasTime && saved && saved.t > 30 && saved.t < media.duration - 60 && media.currentTime < 10 && video() === media) {
        media.currentTime = saved.t;
        toast(`Resumed at ${clock(saved.t)}`);
      }
      return;
    }
    if (on('vodResume') && !media.paused && Date.now() - lastSave > 10000) saveVod(id, media);
  }
  async function saveVod(id, media) {
    lastSave = Date.now();
    if (media.currentTime < 30) return;
    const positions = await store('vodPositions');
    if (media.currentTime > media.duration - 60) delete positions[id];
    else positions[id] = { t: Math.floor(media.currentTime), at: Date.now() };
    const entries = Object.entries(positions).filter(([, item]) => Date.now() - item.at < 90 * 86400000).sort((a, b) => b[1].at - a[1].at).slice(0, 300);
    chrome.storage.local.set({ vodPositions: Object.fromEntries(entries) }).catch(() => {});
  }
  window.addEventListener('pagehide', () => { const id = vodId(); const media = video(); if (id && media && on('vodResume')) saveVod(id, media); });

  // ---- Hotkeys --------------------------------------------------------------
  window.addEventListener('keydown', event => {
    if (!settings.enabled || event.defaultPrevented || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (target?.closest?.('input, textarea, select, [contenteditable="true"], [role="textbox"]')) return;
    const key = event.key.toLowerCase();
    if (settings.vodSpeedControl && vodId() && event.shiftKey && !event.altKey && (key === '>' || key === '<')) {
      event.preventDefault(); changeSpeed(key === '>' ? 1 : -1); return;
    }
    if (!settings.playerHotkeys || !event.altKey || event.shiftKey) return;
    const code = event.code;
    if (code === 'KeyS') { event.preventDefault(); screenshot(); }
    else if (code === 'KeyC') {
      const toggle = document.querySelector('[data-a-target="right-column__toggle-collapse-btn"]');
      if (toggle) { event.preventDefault(); toggle.click(); }
    } else if (code === 'KeyR' && settings.liveRewind && isLive()) { event.preventDefault(); rewind(); }
    else if (code === 'KeyP' && settings.pipButton) { event.preventDefault(); pip(); }
    else if (code === 'KeyL' && vodId() && backToLive()) event.preventDefault();
    else if (code === 'KeyL' && isLive()) {
      const media = video();
      const edge = media && liveEdge(media);
      if (Number.isFinite(edge)) { event.preventDefault(); media.currentTime = Math.max(0, edge - 1); toast('Back to live'); }
    }
  }, true);

  // ---- Chat filters, highlights and timestamps ------------------------------
  let chat = { hideUsers: new Set(), hideWords: null, highlight: null, mention: null };
  const seen = new WeakSet();
  function ownLogin() {
    const match = document.cookie.match(/(?:^|;\s*)login=([a-z0-9_]{1,25})(?:;|$)/i);
    return match ? match[1].toLowerCase() : null;
  }
  function buildChat() {
    const me = ownLogin();
    chat = {
      hideUsers: new Set(list(settings.chatHideUsers)),
      hideWords: wordMatcher(list(settings.chatHideWords, 50)),
      highlight: wordMatcher(list(settings.chatHighlightWords, 50)),
      mention: me ? wordMatcher([me, '@' + me]) : null
    };
  }
  function chatLine(line, fresh) {
    const userNode = line.querySelector('[data-a-user]');
    const login = (userNode?.getAttribute('data-a-user') || line.querySelector('.chat-author__display-name')?.textContent || '').trim().toLowerCase();
    const text = [...line.querySelectorAll('[data-a-target="chat-message-text"], .text-fragment, .mention-fragment')].filter(node => !node.parentElement.closest('[data-a-target="chat-message-text"]')).map(node => node.textContent).join(' ');
    const hide = settings.enabled && login && (chat.hideUsers.has(login) || (settings.hideBotMessages && bots.has(login)) || (chat.hideWords && chat.hideWords.test(text)));
    line.classList.toggle('ss-chat-hidden', Boolean(hide));
    const highlight = settings.enabled && !hide && ((settings.highlightMentions && chat.mention && chat.mention.test(text)) || (chat.highlight && chat.highlight.test(text)));
    line.classList.toggle('ss-chat-highlight', Boolean(highlight));
    const stamp = line.querySelector(':scope > .ss-chat-time, .ss-chat-time');
    if (on('chatTimestamps') && !line.querySelector('.chat-line__timestamp')) {
      if (!stamp) {
        const node = document.createElement('span');
        node.className = 'ss-chat-time';
        const now = fresh ? new Date() : null;
        node.textContent = now ? `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` : '';
        if (node.textContent) line.prepend(node);
      }
    } else stamp?.remove();
    line.querySelectorAll('.chat-author__display-name[style*="color"], .chat-author__display-name[data-ss-color]').forEach(readable);
    noteTag(line, login);
  }
  function scanChat(all) {
    for (const line of document.querySelectorAll('.chat-line__message')) {
      if (all || !seen.has(line)) { const fresh = !seen.has(line); seen.add(line); chatLine(line, fresh && !all); }
    }
  }
  let pageParsed = document.readyState !== 'loading';
  // Chat lines already in the page when it finished parsing are history, even
  // if the observer only hears about them afterwards.
  const parsedLines = new WeakSet();
  if (!pageParsed) document.addEventListener('DOMContentLoaded', () => { pageParsed = true; document.querySelectorAll('.chat-line__message').forEach(line => parsedLines.add(line)); }, { once: true });
  let controlsReady = false;
  let controlsBusy = false;
  const chatObserver = new MutationObserver(records => {
    let playerChanged = false;
    for (const record of records) for (const node of record.addedNodes) {
      if (node.nodeType !== 1) continue;
      if (!playerChanged && !node.classList.contains('ss-player-button') && ((record.target.nodeType === 1 && record.target.closest?.('[data-a-target="video-player"], .video-player, [data-a-target="player-controls"]')) || node.getElementsByClassName('player-controls__right-control-group').length)) playerChanged = true;
      const lines = node.matches('.chat-line__message') ? [node] : node.querySelectorAll('.chat-line__message');
      // Lines parsed with the page itself are history, not new arrivals.
      const fresh = pageParsed;
      for (const line of lines) if (!seen.has(line)) { seen.add(line); chatLine(line, fresh && !parsedLines.has(line)); }
    }
    // Add the player buttons in the same frame Twitch draws its controls, so
    // its own buttons do not slide left a second later.
    if (playerChanged && controlsReady && !controlsBusy) {
      controlsBusy = true;
      try { controls(); } catch {} finally { controlsBusy = false; }
    }
  });

  // ---- Hide channels and categories on browse pages ------------------------
  function browse() {
    const channels = settings.enabled ? new Set(list(settings.hiddenChannels, 300)) : new Set();
    // Some category names contain commas, so whole lines count as names too.
    const categories = settings.enabled ? new Set([...list(settings.hiddenCategories, 100), ...String(settings.hiddenCategories || '').split('\n').map(item => item.trim().toLowerCase()).filter(Boolean)]) : new Set();
    const onChannelPage = Boolean(channel()) && !/^\/[a-zA-Z0-9_]{1,25}\/(videos|clips|schedule|about)/.test(location.pathname) && isLive();
    for (const link of document.querySelectorAll('a[data-a-target="preview-card-image-link"]')) {
      const card = link.closest('[data-target]') || link.closest('article') || link.parentElement;
      let login = null;
      try { login = new URL(link.href, location.href).pathname.match(/^\/([a-zA-Z0-9_]{1,25})\/?$/)?.[1]?.toLowerCase(); } catch {}
      const game = card.querySelector('[data-a-target="preview-card-game-link"]')?.textContent.trim().toLowerCase();
      const hide = !onChannelPage && ((login && channels.has(login)) || (game && categories.has(game)));
      if (hide) card.setAttribute('data-streamshade-hidden', ''); else card.removeAttribute('data-streamshade-hidden');
    }
    for (const link of document.querySelectorAll('a[data-a-target="tw-box-art-card-link"]')) {
      const card = link.closest('[data-target]') || link.parentElement;
      const name = (link.getAttribute('aria-label') || card.querySelector('h2, h3')?.textContent || '').trim().toLowerCase();
      if (name && categories.has(name)) card.setAttribute('data-streamshade-hidden', ''); else card.removeAttribute('data-streamshade-hidden');
    }
  }

  // ---- Twitch data (for rewind and drops) -----------------------------------
  async function gql(query, variables) {
    const response = await fetch('https://gql.twitch.tv/gql', {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko', 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ query, variables })
    });
    if (!response.ok) throw new Error(`Twitch returned ${response.status}`);
    const data = await response.json();
    if (data.errors?.length && !data.data) throw new Error(data.errors[0].message);
    return data.data;
  }

  // ---- Rewind a live stream -------------------------------------------------
  // Twitch's live player cannot seek backwards, but most broadcasts are saved
  // as a VOD while they happen. Rewind opens that VOD a minute behind live.
  async function rewind(seconds = 60) {
    const name = channel();
    if (!isLive() || !name) return;
    toast('Rewinding…');
    try {
      const data = await gql('query StreamshadeRewind($login: String!) { user(login: $login) { stream { createdAt archiveVideo { id } } } }', { login: name });
      const stream = data?.user?.stream;
      const id = stream?.archiveVideo?.id;
      if (!id) { toast('This stream is not being saved, so it cannot be rewound'); return; }
      const offset = Math.max(0, Math.floor((Date.now() - Date.parse(stream.createdAt)) / 1000) - seconds);
      try { sessionStorage.setItem('streamshade:rewindFrom', name); } catch {}
      location.assign(`/videos/${id}?t=${Math.floor(offset / 3600)}h${Math.floor(offset / 60) % 60}m${offset % 60}s`);
    } catch { toast('Rewind is unavailable right now'); }
  }
  function backToLive() {
    let from = null;
    try { from = sessionStorage.getItem('streamshade:rewindFrom'); } catch {}
    if (vodId() && from && /^[a-z0-9_]{1,25}$/.test(from)) { try { sessionStorage.removeItem('streamshade:rewindFrom'); } catch {} location.assign(`/${from}`); return true; }
    return false;
  }

  // ---- Sleep timer ----------------------------------------------------------
  const sleepSteps = [0, 30, 60, 90, 120];
  let sleepUntil = 0;
  let sleepMinutes = 0;
  function cycleSleep() {
    sleepMinutes = sleepSteps[(sleepSteps.indexOf(sleepMinutes) + 1) % sleepSteps.length];
    sleepUntil = sleepMinutes ? Date.now() + sleepMinutes * 60000 : 0;
    toast(sleepMinutes ? `Sleep timer: pausing in ${sleepMinutes} min` : 'Sleep timer off');
    controls();
  }
  function sleepCheck() {
    if (!sleepUntil || Date.now() < sleepUntil) return;
    sleepUntil = 0; sleepMinutes = 0;
    const media = video();
    if (media && !media.paused) { media.pause(); toast('Sleep timer: paused'); }
    controls();
  }

  // ---- Picture-in-picture ---------------------------------------------------
  async function pip() {
    const media = video();
    if (!media) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else { media.disablePictureInPicture = false; await media.requestPictureInPicture(); }
    } catch { toast('Picture-in-picture is not available here'); }
  }
  let autoPipBound = false;
  function autoPip() {
    // Chrome can enter picture-in-picture by itself on tab switch when a page
    // registers this media-session action and the user has interacted with it.
    if (!navigator.mediaSession?.setActionHandler) return;
    const want = on('autoPip') && Boolean(video());
    if (want === autoPipBound) return;
    try {
      navigator.mediaSession.setActionHandler('enterpictureinpicture', want ? () => { const media = video(); if (media) { media.disablePictureInPicture = false; media.requestPictureInPicture().catch(() => {}); } } : null);
      autoPipBound = want;
    } catch { autoPipBound = want; }
  }

  // ---- Volume levelling -----------------------------------------------------
  // Web Audio only starts after a click or key press, and once a video is
  // routed through it there is no way back, so only connect when it is running.
  let audio = null;
  const levelled = new WeakMap();
  function levelVolume() {
    const media = video();
    if (!media || !audio || audio.state !== 'running') return;
    let chain = levelled.get(media);
    if (!chain && on('volumeLevelling')) {
      try {
        const source = audio.createMediaElementSource(media);
        const compressor = audio.createDynamicsCompressor();
        compressor.threshold.value = -28; compressor.knee.value = 24; compressor.ratio.value = 6;
        compressor.attack.value = 0.005; compressor.release.value = 0.25;
        const gain = audio.createGain(); gain.gain.value = 1.4;
        compressor.connect(gain); gain.connect(audio.destination);
        chain = { source, compressor, active: null };
        levelled.set(media, chain);
      } catch { return; }
    }
    if (!chain) return;
    const want = on('volumeLevelling');
    if (chain.active === want) return;
    chain.source.disconnect();
    chain.source.connect(want ? chain.compressor : audio.destination);
    chain.active = want;
  }
  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => {
    if (!on('volumeLevelling') || !video()) return;
    try {
      audio ||= new AudioContext();
      if (audio.state === 'suspended') audio.resume().then(levelVolume).catch(() => {}); else levelVolume();
    } catch {}
  }, true);

  // ---- Stats overlay --------------------------------------------------------
  let statsNode;
  function stats() {
    const media = video();
    const root = playerRoot();
    if (!on('statsOverlay') || !media || !root) { statsNode?.remove(); statsNode = null; return; }
    if (!statsNode) { statsNode = document.createElement('div'); statsNode.id = 'streamshade-stats'; }
    if (statsNode.parentElement !== root) root.appendChild(statsNode);
    const quality = media.getVideoPlaybackQuality?.();
    const edge = liveEdge(media);
    const parts = [media.videoHeight ? `${media.videoHeight}p` : '…'];
    if (isLive() && Number.isFinite(edge)) parts.push(`${Math.max(0, edge - media.currentTime).toFixed(1)}s behind live`);
    else if (Number.isFinite(edge)) parts.push(`${Math.max(0, edge - media.currentTime).toFixed(0)}s buffered`);
    if (quality) parts.push(`${quality.droppedVideoFrames} dropped`);
    if (media.playbackRate !== 1) parts.push(`${media.playbackRate}×`);
    statsNode.textContent = parts.join(' · ');
  }

  // ---- Raids, offline autoplay and tab titles -------------------------------
  let lastChannelPath = '';
  function raids() {
    const params = new URLSearchParams(location.search);
    if (on('blockRaids') && params.get('referrer') === 'raid' && lastChannelPath && lastChannelPath !== location.pathname) {
      const back = lastChannelPath;
      lastChannelPath = '';
      location.replace(back);
      return;
    }
    if (isLive()) lastChannelPath = location.pathname;
  }
  function offlineAutoplay() {
    if (!top || !on('stopOfflineAutoplay') || !channel() || vodId()) return;
    for (const button of document.querySelectorAll('[data-a-target^="player-overlay"] button, [class*="up-next"] button, [class*="upnext"] button')) {
      if (/^cancel$/i.test(button.textContent.trim())) button.click();
    }
    const offline = offlinePage();
    const media = video();
    if (offline && media && !media.paused && !media.dataset.streamshadeOffline) { media.pause(); media.dataset.streamshadeOffline = '1'; }
  }
  let originalTitle = null;
  function tabTitle() {
    if (!top) return;
    if (!on('tabTitle') || !isLive()) {
      if (originalTitle !== null && document.title.startsWith('● ')) document.title = originalTitle;
      originalTitle = null;
      return;
    }
    const name = document.querySelector('.channel-info-content h1, [data-a-target="stream-title"] ~ h1, h1.tw-title')?.textContent.trim() || channel();
    const game = document.querySelector('[data-a-target="stream-game-link"]')?.textContent.trim();
    const title = `● ${name}${game ? ' · ' + game : ''}`;
    if (originalTitle === null) originalTitle = document.title;
    if (document.title !== title) document.title = title;
  }

  // ---- Drops: keep watching the same category -------------------------------
  let drops = { channel: null, game: null, checked: 0, busy: false };
  // The drops claimer (drops.js) shares which games still have drops to earn.
  let dropInventory = null;
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'streamshade:drops' || event.data.type !== 'inventory' || !Array.isArray(event.data.campaigns)) return;
    dropInventory = { at: Date.now(), campaigns: event.data.campaigns.slice(0, 100).map(item => ({ game: String(item?.game || '').toLowerCase(), remaining: Number(item?.remainingMinutes) || 0 })) };
  });
  function dropsLeft(game) {
    if (!dropInventory || Date.now() - dropInventory.at > 900000) return true;
    return dropInventory.campaigns.some(item => item.game === game.displayName.toLowerCase() && item.remaining > 0);
  }
  async function dropsHop() {
    const name = channel();
    if (!top || !on('dropsAutoSwitch') || !name || !isLive() || drops.busy) return;
    if (drops.channel !== name) drops = { channel: name, game: null, checked: 0, busy: false };
    if (Date.now() - drops.checked < 60000) return;
    drops.checked = Date.now(); drops.busy = true;
    try {
      const data = await gql('query StreamshadeDropsCheck($login: String!) { user(login: $login) { stream { id game { slug displayName } } } }', { login: name });
      const stream = data?.user?.stream;
      if (stream?.game?.slug && (!drops.game || drops.game.slug === stream.game.slug)) { drops.game = stream.game; return; }
      // The stream ended, or moved to another category.
      const game = drops.game || stream?.game;
      if (!game?.slug) return;
      if (!dropsLeft(game)) { toast(`All ${game.displayName} drops are earned, so Streamshade is staying here`); return; }
      const hidden = new Set(list(settings.hiddenChannels, 300));
      let next = null;
      for (const filters of [['DROPS_ENABLED'], []]) {
        try {
          const found = await gql('query StreamshadeDropsNext($slug: String!, $filters: [SystemFilter!]) { game(slug: $slug) { streams(first: 30, options: { sort: VIEWER_COUNT, systemFilters: $filters }) { edges { node { broadcaster { login } } } } } }', { slug: game.slug, filters });
          next = found?.game?.streams?.edges?.map(edge => edge.node?.broadcaster?.login?.toLowerCase()).find(login => login && login !== name && !hidden.has(login));
          if (next) break;
        } catch {}
      }
      if (!next) { toast(`No other ${game.displayName} streams are live`); return; }
      toast(`Drops: switching to ${next} in ${game.displayName}`);
      setTimeout(() => location.assign(`/${next}`), 1500);
    } catch {} finally { drops.busy = false; }
  }

  // ---- Readable names and private notes ------------------------------------
  function readable(node) {
    const original = node.dataset.ssColor || node.style.color;
    if (!original) return;
    if (!on('readableNames') || !document.documentElement.classList.contains('tw-root--theme-dark')) {
      if (node.dataset.ssColor) { node.style.color = node.dataset.ssColor; delete node.dataset.ssColor; }
      return;
    }
    const match = original.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/) || null;
    let [r, g, b] = match ? match.slice(1).map(Number) : [];
    if (!match) { const hex = original.match(/^#([0-9a-f]{6})$/i)?.[1]; if (!hex) return; [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16)); }
    const lum = [r, g, b].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    const luminance = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
    if (luminance >= 0.12) return;
    const mix = Math.min(0.7, (0.12 - luminance) * 6 + 0.25);
    node.dataset.ssColor = original;
    node.style.color = `rgb(${[r, g, b].map(v => Math.round(v + (255 - v) * mix)).join(',')})`;
  }
  let notes = {};
  chrome.storage.local.get('chatNotes').then(result => { notes = result.chatNotes || {}; }).catch(() => {});
  function noteTag(line, login) {
    let tag = line.querySelector('.ss-chat-note');
    const text = on('chatNotes') && login ? notes[login]?.text : '';
    if (!text) { tag?.remove(); return; }
    if (!tag) {
      tag = document.createElement('span'); tag.className = 'ss-chat-note';
      const author = line.querySelector('.chat-line__username-container, .chat-author__display-name');
      if (!author) return;
      author.after(tag);
    }
    if (tag.textContent !== text) { tag.textContent = text; tag.title = `Your note: ${text}`; }
  }
  window.addEventListener('click', event => {
    if (!on('chatNotes') || !event.altKey) return;
    const name = event.target.closest?.('.chat-author__display-name, [data-a-target="chat-message-username"]');
    const line = name?.closest('.chat-line__message');
    const login = (line?.querySelector('[data-a-user]')?.getAttribute('data-a-user') || name?.textContent || '').trim().toLowerCase();
    if (!/^[a-z0-9_]{1,25}$/.test(login)) return;
    event.preventDefault(); event.stopPropagation();
    const text = prompt(`Private note for ${login} (only you can see it). Leave empty to remove.`, notes[login]?.text || '');
    if (text === null) return;
    if (text.trim()) notes[login] = { text: text.trim().slice(0, 60), at: Date.now() }; else delete notes[login];
    const entries = Object.entries(notes).sort((a, b) => b[1].at - a[1].at).slice(0, 500);
    notes = Object.fromEntries(entries);
    chrome.storage.local.set({ chatNotes: notes }).catch(() => {});
    scanChat(true);
  }, true);
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.chatNotes) { notes = changes.chatNotes.newValue || {}; scanChat(true); } });

  // ---- Spoiler-free video lengths -------------------------------------------
  function vodLengths() {
    if (!on('hideVodLengths')) { document.querySelectorAll('[data-streamshade-length]').forEach(node => node.removeAttribute('data-streamshade-length')); return; }
    for (const stat of document.querySelectorAll('a[href*="/videos/"] .tw-media-card-stat:not([data-streamshade-length])')) {
      if (/^\d{1,2}(:\d\d){1,2}$/.test(stat.textContent.trim())) stat.setAttribute('data-streamshade-length', '');
    }
  }

  // ---- Extra sort orders on category pages ----------------------------------
  // Twitch's sort menu leaves out "Viewers (Low to High)" and "Recently Started"
  // on some big categories such as Just Chatting, and ignores ?sort= there, but
  // its data still serves both orders. Add the options back and, when Twitch's
  // own list doesn't follow the choice, show the streams Twitch returns for it.
  const extraSorts = [['VIEWER_COUNT_ASC', 'Viewers (Low to High)'], ['RECENT', 'Recently Started']];
  let sortView = null;
  const categorySlug = () => location.pathname.match(/^\/directory\/category\/([a-z0-9-]{1,80})\/?$/i)?.[1]?.toLowerCase() || null;
  const urlSort = () => new URLSearchParams(location.search).get('sort');
  function setUrlSort(value) {
    const url = new URL(location.href);
    if (value) url.searchParams.set('sort', value); else url.searchParams.delete('sort');
    history.replaceState(history.state, '', url);
    path = location.pathname + location.search;
  }
  function sortMenu() {
    const button = document.getElementById('browse-sort-drop-down');
    if (!on('categorySorts') || !categorySlug() || !button) return;
    const options = [...document.querySelectorAll('li[id^="browse-sort-drop-down-opt"]')];
    if (!options.length) return;
    const menu = options[0].parentElement;
    const native = options.filter(option => !option.hasAttribute('data-streamshade-sort'));
    for (const [value, label] of extraSorts) {
      if (native.some(option => option.textContent.trim() === label) || menu.querySelector(`[data-streamshade-sort="${value}"]`)) continue;
      const option = native[native.length - 1].cloneNode(true);
      option.id = `streamshade-sort-${value}`;
      option.setAttribute('data-streamshade-sort', value);
      const text = [...option.querySelectorAll('div')].find(node => node.children.length === 0 && node.textContent.trim());
      if (text) text.textContent = label;
      menu.appendChild(option);
    }
    for (const option of menu.querySelectorAll('[data-streamshade-sort]')) {
      const selected = sortView?.sort === option.dataset.streamshadeSort;
      option.setAttribute('aria-selected', String(selected));
      option.classList.toggle('ss-sort-selected', selected);
    }
    if (!menu.dataset.streamshadeBound) {
      menu.dataset.streamshadeBound = '1';
      menu.addEventListener('click', event => {
        const option = event.target.closest('li[id^="browse-sort-drop-down-opt"], li[data-streamshade-sort]');
        if (!option) return;
        const value = option.getAttribute('data-streamshade-sort');
        if (value) {
          event.preventDefault(); event.stopPropagation();
          setUrlSort(value);
          button.click();
          openSortView(value);
        } else if (sortView) {
          const label = document.querySelector('#browse-sort-drop-down [data-streamshade-label]');
          if (label) label.dataset.streamshadeLabel = option.textContent.trim();
          closeSortView(); setUrlSort(null);
        }
      }, true);
    }
  }
  function sortLabelMatches(value) {
    const label = extraSorts.find(item => item[0] === value)?.[1];
    const node = document.querySelector('#browse-sort-drop-down > div:first-child');
    // Our own label on the button doesn't count as Twitch following the choice.
    return Boolean(node) && !node.hasAttribute('data-streamshade-label') && node.textContent.trim() === label;
  }
  function closeSortView() {
    sortView?.node.remove();
    sortView?.tower?.removeAttribute('data-streamshade-replaced');
    const label = document.querySelector('#browse-sort-drop-down [data-streamshade-label]');
    if (label) {
      // Put Twitch's own choice back on the button, from its menu if it changed.
      const chosen = [...document.querySelectorAll('li[id^="browse-sort-drop-down-opt"][aria-selected="true"]')].find(option => !option.hasAttribute('data-streamshade-sort'));
      label.textContent = label.dataset.streamshadeLabel || chosen?.textContent.trim() || label.textContent;
      label.removeAttribute('data-streamshade-label');
    }
    sortView = null;
  }
  function openSortView(value) {
    const slug = categorySlug();
    const tower = document.querySelector('a[data-a-target="preview-card-image-link"]')?.closest('.tw-tower');
    if (!slug || !tower) return false;
    closeSortView();
    const node = document.createElement('div');
    node.className = 'ss-sort-view';
    node.innerHTML = '<div class="ss-sort-grid" role="list"></div><button type="button" class="ss-sort-more">Load more</button><p class="ss-sort-note"></p>';
    tower.setAttribute('data-streamshade-replaced', '');
    tower.after(node);
    sortView = { sort: value, slug, tower, node, cursor: null, done: false, busy: false, seen: new Set() };
    node.querySelector('.ss-sort-more').addEventListener('click', () => loadSorted());
    new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) loadSorted(); }, { rootMargin: '600px' }).observe(node.querySelector('.ss-sort-more'));
    loadSorted();
    return true;
  }
  async function loadSorted() {
    const view = sortView;
    if (!view || view.busy || view.done) return;
    view.busy = true;
    const more = view.node.querySelector('.ss-sort-more');
    more.textContent = 'Loading…'; more.disabled = true;
    try {
      const data = await gql('query StreamshadeSort($slug: String!, $sort: StreamSort, $after: Cursor) { game(slug: $slug) { streams(first: 30, after: $after, options: { sort: $sort }) { edges { cursor node { id title viewersCount createdAt previewImageURL(width: 440, height: 248) broadcaster { login displayName profileImageURL(width: 50) } } } pageInfo { hasNextPage } } } }', { slug: view.slug, sort: view.sort, after: view.cursor });
      if (sortView !== view) return;
      const streams = data?.game?.streams;
      const edges = streams?.edges || [];
      const hidden = new Set(list(settings.hiddenChannels, 300));
      const grid = view.node.querySelector('.ss-sort-grid');
      for (const edge of edges) {
        const stream = edge?.node; const user = stream?.broadcaster;
        const login = String(user?.login || '').toLowerCase();
        if (!/^[a-z0-9_]{1,25}$/.test(login) || view.seen.has(login) || hidden.has(login)) continue;
        view.seen.add(login);
        grid.appendChild(sortCard(stream, user, login));
      }
      view.cursor = edges.at(-1)?.cursor || null;
      view.done = !streams?.pageInfo?.hasNextPage || !view.cursor;
      view.node.querySelector('.ss-sort-note').textContent = grid.children.length ? '' : 'No live streams found for this order.';
    } catch {
      view.node.querySelector('.ss-sort-note').textContent = 'Twitch did not return streams for this order. Try again in a moment.';
    } finally {
      view.busy = false;
      more.disabled = false;
      more.textContent = 'Load more';
      more.hidden = view.done;
    }
  }
  const safeImage = url => (/^https:\/\/static-cdn\.jtvnw\.net\//.test(url || '') ? url : '');
  function sortCard(stream, user, login) {
    const card = document.createElement('a');
    card.className = 'ss-sort-card'; card.href = `/${login}`; card.setAttribute('role', 'listitem');
    const thumb = document.createElement('div'); thumb.className = 'ss-sort-thumb';
    const image = safeImage(stream.previewImageURL);
    if (image) { const img = document.createElement('img'); img.src = `${image}${image.includes('?') ? '&' : '?'}t=${Math.floor(Date.now() / 60000)}`; img.alt = ''; img.loading = 'lazy'; thumb.appendChild(img); }
    const badge = document.createElement('span'); badge.className = 'ss-sort-badge';
    const started = Date.parse(stream.createdAt || '');
    const minutes = Number.isFinite(started) ? Math.max(0, Math.floor((Date.now() - started) / 60000)) : null;
    const uptime = minutes === null ? '' : minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
    badge.textContent = settings.hideViewerCounts ? (uptime ? `LIVE · ${uptime}` : 'LIVE') : `${Number(stream.viewersCount || 0).toLocaleString()} viewer${stream.viewersCount === 1 ? '' : 's'}${uptime ? ' · ' + uptime : ''}`;
    thumb.appendChild(badge);
    const meta = document.createElement('div'); meta.className = 'ss-sort-meta';
    const avatar = safeImage(user.profileImageURL);
    if (avatar) { const img = document.createElement('img'); img.className = 'ss-sort-avatar'; img.src = avatar; img.alt = ''; img.loading = 'lazy'; meta.appendChild(img); }
    const text = document.createElement('div'); text.className = 'ss-sort-text';
    const title = document.createElement('strong'); title.textContent = String(stream.title || '').slice(0, 140); title.title = title.textContent;
    const name = document.createElement('span'); name.textContent = String(user.displayName || login).slice(0, 25);
    text.append(title, name); meta.appendChild(text);
    card.append(thumb, meta);
    return card;
  }
  function categorySorts() {
    sortMenu();
    const value = urlSort();
    const wanted = on('categorySorts') && categorySlug() && extraSorts.some(item => item[0] === value) && !sortLabelMatches(value) ? value : null;
    if (!wanted) { if (sortView) closeSortView(); return; }
    if (sortView && (sortView.sort !== wanted || sortView.slug !== categorySlug() || !sortView.node.isConnected)) closeSortView();
    if (!sortView && !openSortView(wanted)) return;
    // Twitch's button still shows its own choice, so show ours on it.
    const label = document.querySelector('#browse-sort-drop-down > div:first-child');
    const text = extraSorts.find(item => item[0] === wanted)[1];
    if (label && label.textContent !== text) {
      if (!label.hasAttribute('data-streamshade-label')) label.setAttribute('data-streamshade-label', label.textContent);
      label.textContent = text;
    }
  }

  // ---- Settings and the main loop -------------------------------------------
  function applySettings() {
    const root = document.documentElement;
    if (root) {
      const size = settings.enabled && settings.chatFontSize !== 'default' ? `${settings.chatFontSize}px` : '';
      root.classList.toggle('ss-chatFont', Boolean(size));
      if (size) root.style.setProperty('--ss-chat-font', size); else root.style.removeProperty('--ss-chat-font');
    }
    rememberQuality();
    buildChat();
    scanChat(true);
    browse();
    controls();
  }
  function tick() {
    if (location.pathname + location.search !== path) {
      path = location.pathname + location.search;
      pathStart = Date.now();
      stall = { media: null, time: 0, since: Date.now(), nudged: false };
      catchingUp = null;
      if (settings.enabled) applyQuality(settings.preferredQuality);
    }
    raids();
    catchUp(); recover(); theatre(); applyVolume(); controls(); vod();
    sleepCheck(); autoPip(); levelVolume(); stats(); offlineAutoplay(); tabTitle(); dropsHop();
    if (top) { browse(); vodLengths(); categorySorts(); }
  }
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'streamshade:engine' || event.data.type !== 'playback') return;
    engine = { state: String(event.data.state), time: Date.now() };
  });
  function start() {
    controlsReady = true;
    applySettings();
    chatObserver.observe(document.documentElement, { childList: true, subtree: true });
    setInterval(tick, 1000);
  }
  chrome.storage.local.get('settings').then(({ settings: value }) => {
    settings = { ...defaults, ...value };
    if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) { settings = { ...defaults, ...changes.settings.newValue }; applySettings(); }
  });
})();
