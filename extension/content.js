(() => {
  'use strict';
  const defaults = globalThis.StreamshadeDefaults;
  let settings = { ...defaults };
  let status = { state: 'connecting' };
  let lastStatusTime = 0;
  let wasAd = false;
  let channelPath = location.pathname;
  let indicator;
  let label;
  let mutedVideo = null;
  let userOverrodeMute = false;
  let pendingClaim = null;
  const attemptedButtons = new WeakSet();
  const adStates = ['searching', 'replacing', 'recording', 'muting', 'unavailable', 'waiting'];
  function sendSettings() { window.postMessage({ source: 'streamshade:content', type: 'settings', settings }, location.origin); }
  function metric(name) { chrome.runtime.sendMessage({ type: 'metric', metric: name }).catch(() => {}); }
  // Streamshade mutes only while an ad is audible, and undoes it without leaving a trace.
  // Twitch saves the element's mute to localStorage ('video-muted'), and the engine reads that
  // value as the viewer's own choice when it reloads the player, so a mute that leaked into it
  // stayed on after the break. While Streamshade holds the mute it keeps the saved value as it was.
  let holdingMute = false;
  let savedMutedSetting = null;
  let lastUserInput = 0;
  let ownMuteAt = 0;
  const playerSelector = '[data-a-target="video-player"], .video-player';
  function playerVideo() {
    return document.querySelector('[data-a-target="video-player"] video, .video-player video') || document.querySelector('video');
  }
  function readMutedSetting() { try { return localStorage.getItem('video-muted'); } catch { return null; } }
  function writeMutedSetting(value) {
    try {
      if (value === null) localStorage.removeItem('video-muted');
      else if (localStorage.getItem('video-muted') !== value) localStorage.setItem('video-muted', value);
    } catch {}
  }
  function markInput(event) {
    const target = event.target;
    const counts = event.type === 'keydown' ? !(target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName || '')) : !!target?.closest?.(playerSelector);
    if (counts) lastUserInput = Date.now();
  }
  for (const type of ['pointerdown', 'keydown', 'wheel']) document.addEventListener(type, markInput, { capture: true, passive: true });
  function onVolumeChange() {
    if (!holdingMute) return;
    // A change right after the viewer touched the player or pressed a key is theirs: hand control back.
    if (Date.now() - ownMuteAt > 250 && Date.now() - lastUserInput < 1500) { userOverrodeMute = true; return; }
    setTimeout(() => { if (holdingMute && !userOverrodeMute) writeMutedSetting(savedMutedSetting); }, 0);
  }
  function restoreMute() {
    if (!holdingMute) return;
    mutedVideo?.removeEventListener('volumechange', onVolumeChange);
    if (!userOverrodeMute) {
      writeMutedSetting(savedMutedSetting);
      for (const video of new Set([mutedVideo, playerVideo()])) if (video?.muted) video.muted = false;
    }
    holdingMute = false;
    mutedVideo = null;
    savedMutedSetting = null;
    userOverrodeMute = false;
  }
  function manageMute(active) {
    if (!active) return restoreMute();
    const video = playerVideo();
    if (!video) return;
    if (!holdingMute) {
      if (video.muted) return; // the viewer already has the sound off
      holdingMute = true;
      userOverrodeMute = false;
      savedMutedSetting = readMutedSetting();
    }
    if (userOverrodeMute) return;
    if (mutedVideo !== video) {
      // First mute, or the player was rebuilt mid-ad: follow the current element.
      mutedVideo?.removeEventListener('volumechange', onVolumeChange);
      mutedVideo = video;
      video.addEventListener('volumechange', onVolumeChange);
    }
    // Also re-mutes after a player reload turned the sound back on mid-ad.
    if (!video.muted) { ownMuteAt = Date.now(); video.muted = true; }
  }
  function visibleAd() {
    return [...document.querySelectorAll('[data-a-target="video-ad-label"], [data-a-target="video-ad-countdown"], [data-test-selector="ad-banner-default-text"]')]
      .some(node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden');
  }
  function updateView() {
    const fresh = Date.now() - lastStatusTime < 18000;
    const engineAd = fresh && adStates.includes(status.state);
    const domAd = visibleAd();
    const replacing = fresh && status.state === 'replacing';
    const recording = fresh && status.state === 'recording';
    const active = settings.enabled && (engineAd || domAd);
    if (active && !wasAd) metric('breaks');
    wasAd = active;
    // Mute only what can be heard: in mute mode every ad; otherwise an ad Twitch is visibly playing.
    // A break being searched, stripped, replaced or covered by the recording has no ad audio, so
    // muting it (as 0.3.0 did from the first poll) only cut the stream's own sound.
    const audibleAd = settings.mode === 'mute' ? active : settings.enabled && settings.muteFallback && domAd && !replacing && !recording;
    manageMute(audibleAd);
    if (!indicator && document.body) {
      indicator = document.createElement('div');
      indicator.id = 'streamshade-status';
      const shadow = indicator.attachShadow({ mode: 'closed' });
      const style = document.createElement('style');
      style.textContent = ':host{position:absolute;top:16px;left:16px;z-index:50;pointer-events:none}span{display:block;padding:8px 12px;border:1px solid #b9f6cf38;border-radius:8px;background:#111d20eb;color:#c5f6d7;font:500 12px/1.3 system-ui;box-shadow:0 3px 15px #0003}';
      label = document.createElement('span');
      label.setAttribute('role', 'status');
      shadow.append(style, label);
    }
    if (indicator) {
      const root = document.querySelector('[data-a-target="video-player"], .video-player');
      if (root && indicator.parentElement !== root) root.appendChild(indicator);
      indicator.style.display = active && settings.showIndicator ? '' : 'none';
      label.textContent = replacing ? `Streamshade · live at ${status.quality || 'backup quality'}`
        : recording ? 'Streamshade · playing the stream’s recording, a little behind live'
        : settings.mode === 'mute' ? 'Streamshade · ad muted'
        : audibleAd ? 'Streamshade · ad muted'
        : status.state === 'searching' ? 'Streamshade · finding a clean stream'
        : status.state === 'waiting' ? 'Streamshade · every stream has ads · waiting for the break to end'
        : 'Streamshade · ad playing';
    }
  }
  function claimBonus() {
    if (pendingClaim) {
      if (!pendingClaim.button.isConnected) { metric('claims'); pendingClaim = null; }
      else if (Date.now() - pendingClaim.time > 8000) pendingClaim = null;
      return;
    }
    if (!settings.enabled || !settings.autoClaim) return;
    const summary = document.querySelector('[data-test-selector="community-points-summary"]');
    const icon = summary?.querySelector('[data-test-selector="claimable-bonus__icon"], .claimable-bonus__icon') || document.querySelector('[data-test-selector="claimable-bonus__icon"]');
    const button = icon?.closest('button') || summary?.querySelector('button[aria-label="Claim Bonus" i], button[aria-label^="Claim Bonus" i]');
    if (!button || button.disabled || attemptedButtons.has(button) || !button.getClientRects().length) return;
    attemptedButtons.add(button);
    pendingClaim = { button, time: Date.now() };
    button.click();
  }
  let toast;
  let toastTimer;
  function showToast(text) {
    if (!document.body) return;
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'streamshade-toast';
      const shadow = toast.attachShadow({ mode: 'closed' });
      const style = document.createElement('style');
      style.textContent = ':host{position:fixed;right:20px;bottom:20px;z-index:9999;pointer-events:none}span{display:block;max-width:340px;padding:10px 14px;border:1px solid #b9f6cf38;border-radius:8px;background:#111d20f2;color:#c5f6d7;font:500 13px/1.35 system-ui;box-shadow:0 3px 15px #0004}';
      toast.label = document.createElement('span');
      toast.label.setAttribute('role', 'status');
      shadow.append(style, toast.label);
    }
    if (!toast.isConnected) document.body.appendChild(toast);
    toast.label.textContent = text;
    toast.style.display = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.style.display = 'none'; }, 7000);
  }
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'streamshade:rewards' || event.data.type !== 'claimed') return;
    if (!settings.enabled) return;
    metric('claims');
    if (event.data.kind === 'drop') {
      const name = typeof event.data.name === 'string' ? event.data.name.slice(0, 80) : 'a drop';
      const game = typeof event.data.game === 'string' && event.data.game ? ` for ${event.data.game.slice(0, 60)}` : '';
      showToast(`Streamshade · claimed ${name}${game}`);
    }
  });
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'streamshade:engine') return;
    if (event.data.type === 'hello') { sendSettings(); return; }
    const states = ['ready', 'watching', 'searching', 'replacing', 'recording', 'muting', 'unavailable', 'waiting', 'error', 'disabled', 'unsupported', 'conflict'];
    if (event.data.type !== 'playback' || !states.includes(event.data.state)) return;
    status = { state: event.data.state, quality: /^\d{2,4}p$/.test(event.data.quality) ? event.data.quality : null };
    lastStatusTime = Date.now();
    updateView();
  });
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.type === 'status') respond({ ...status, engineSeen: lastStatusTime > 0, fresh: Date.now() - lastStatusTime < 18000, settings });
  });
  chrome.storage.local.get('settings').then(result => {
    settings = { ...defaults, ...result.settings };
    sendSettings();
    window.postMessage({ source: 'streamshade:content', type: 'ping' }, location.origin);
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) {
      settings = { ...defaults, ...changes.settings.newValue };
      sendSettings();
      updateView();
    }
  });
  // A bounded poll survives Twitch's SPA navigation and replaced React roots.
  setInterval(() => {
    if (location.pathname !== channelPath) {
      channelPath = location.pathname;
      lastStatusTime = 0;
      status = { state: 'ready' };
      wasAd = false;
      pendingClaim = null;
      restoreMute();
    }
    updateView();
    claimBonus();
  }, 1000);
  window.addEventListener('pagehide', restoreMute);
})();
