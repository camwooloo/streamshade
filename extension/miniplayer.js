// Movable mini player. When you leave a stream, Twitch shrinks it into a small
// player in the corner. This lets you drag that player anywhere, resize it
// from any corner, and keeps it where you left it, in this browser only.
// Runs in the extension's isolated world in the top Twitch frame.
(() => {
  'use strict';
  if (window !== window.top || location.hostname !== 'www.twitch.tv') return;
  const defaults = globalThis.StreamshadeDefaults;
  const SIZES = { small: 280, medium: 400, large: 560 };
  const CORNERS = ['bottom-right', 'bottom-left', 'top-right', 'top-left'];
  const MARGIN = 16;
  const SNAP = 28;
  const MIN_WIDTH = 220;
  const RATIO = 9 / 16;
  const DRAG_THRESHOLD = 5;
  const STORAGE_KEY = 'miniPlayer';
  let settings = { ...defaults };
  let saved = {};
  let frame;
  let rect = null;
  let gesture = null;
  let swallowClick = false;

  const on = () => settings.enabled && settings.miniPlayerMove;
  const root = () => document.documentElement;
  const miniPlayer = () => document.querySelector('.persistent-player[data-a-player-state="mini"]');
  const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));
  function topLimit() {
    const nav = document.querySelector('nav.top-nav, .top-nav');
    const bottom = nav?.getBoundingClientRect().bottom;
    return (Number.isFinite(bottom) && bottom > 0 ? bottom : 50) + 8;
  }
  function maxWidth() {
    return Math.max(MIN_WIDTH, Math.min(innerWidth - 2 * MARGIN, (innerHeight - topLimit() - MARGIN) / RATIO, 1280));
  }

  // The saved place is a corner plus the distance from it, so the player stays
  // in the same corner when the window changes size.
  function placement() {
    const corner = CORNERS.includes(saved.corner) ? saved.corner : settings.miniPlayerCorner;
    const width = clamp(Number(saved.width) || SIZES[settings.miniPlayerSize] || SIZES.small, MIN_WIDTH, maxWidth());
    const height = Math.round(width * RATIO);
    const dx = Number.isFinite(saved.dx) ? saved.dx : MARGIN;
    const dy = Number.isFinite(saved.dy) ? saved.dy : MARGIN;
    const x = corner.endsWith('left') ? dx : innerWidth - dx - width;
    const y = corner.startsWith('top') ? topLimit() - 8 + dy : innerHeight - dy - height;
    return fit({ x, y, width: Math.round(width), height });
  }
  function fit(box) {
    const width = clamp(box.width, MIN_WIDTH, maxWidth());
    const height = Math.round(width * RATIO);
    return { width, height, x: Math.round(clamp(box.x, 0, innerWidth - width)), y: Math.round(clamp(box.y, topLimit(), innerHeight - height)) };
  }
  // Pull a player released near an edge flush to the usual margin.
  function snap(box) {
    const out = { ...box };
    if (out.x < MARGIN + SNAP) out.x = MARGIN;
    if (innerWidth - out.x - out.width < MARGIN + SNAP) out.x = innerWidth - out.width - MARGIN;
    if (out.y - topLimit() < SNAP) out.y = topLimit() + MARGIN - 8;
    if (innerHeight - out.y - out.height < MARGIN + SNAP) out.y = innerHeight - out.height - MARGIN;
    return fit(out);
  }
  function remember(box) {
    const left = box.x + box.width / 2 < innerWidth / 2;
    const upper = box.y + box.height / 2 < (innerHeight + topLimit()) / 2;
    saved = {
      corner: `${upper ? 'top' : 'bottom'}-${left ? 'left' : 'right'}`,
      dx: Math.round(left ? box.x : innerWidth - box.x - box.width),
      dy: Math.round(upper ? box.y - topLimit() + 8 : innerHeight - box.y - box.height),
      width: Math.round(box.width)
    };
    chrome.storage.local.set({ [STORAGE_KEY]: saved }).catch(() => {});
  }

  function paint(box) {
    rect = box;
    const style = root().style;
    style.setProperty('--ss-mini-x', `${box.x}px`);
    style.setProperty('--ss-mini-y', `${box.y}px`);
    style.setProperty('--ss-mini-w', `${box.width}px`);
    style.setProperty('--ss-mini-h', `${box.height}px`);
  }
  function buildFrame() {
    frame = document.createElement('div');
    frame.id = 'streamshade-mini-frame';
    frame.setAttribute('aria-hidden', 'true');
    for (const corner of CORNERS) {
      const grip = document.createElement('div');
      grip.className = 'ss-mini-grip';
      grip.dataset.corner = corner;
      grip.title = 'Drag to resize';
      grip.addEventListener('pointerdown', event => startResize(event, corner));
      frame.append(grip);
    }
  }
  function update() {
    const html = root();
    if (!html) return;
    const active = on();
    html.classList.toggle('ss-miniMove', active);
    const player = active ? miniPlayer() : null;
    html.classList.toggle('ss-mini-open', Boolean(player));
    if (!active) return;
    if (!gesture) paint(placement());
    if (player && document.body) {
      if (!frame) buildFrame();
      if (frame.parentElement !== document.body) document.body.append(frame);
    }
  }

  // ---- Dragging --------------------------------------------------------------
  // A press anywhere on the mini player becomes a drag once it moves a few
  // pixels; a plain click still reaches Twitch's own buttons.
  document.addEventListener('pointerdown', event => {
    if (!on() || event.button !== 0 || gesture) return;
    const player = event.target instanceof Element && event.target.closest('.persistent-player[data-a-player-state="mini"]');
    if (!player) return;
    update();
    gesture = { type: 'pending', id: event.pointerId, startX: event.clientX, startY: event.clientY, origin: { ...rect } };
  }, true);
  function startResize(event, corner) {
    if (!on() || event.button !== 0) return;
    event.preventDefault(); event.stopPropagation();
    update();
    gesture = { type: 'resize', corner, id: event.pointerId, startX: event.clientX, startY: event.clientY, origin: { ...rect } };
    root().classList.add('ss-mini-busy');
  }
  window.addEventListener('pointermove', event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const moveX = event.clientX - gesture.startX;
    const moveY = event.clientY - gesture.startY;
    if (gesture.type === 'pending') {
      if (Math.hypot(moveX, moveY) < DRAG_THRESHOLD) return;
      gesture.type = 'drag';
      root().classList.add('ss-mini-busy');
    }
    event.preventDefault();
    const { origin } = gesture;
    if (gesture.type === 'drag') { paint(fit({ ...origin, x: origin.x + moveX, y: origin.y + moveY })); return; }
    // Resize keeps the opposite corner still and the picture at 16:9.
    const left = gesture.corner.endsWith('left');
    const upper = gesture.corner.startsWith('top');
    const grow = Math.max((left ? -moveX : moveX), (upper ? -moveY : moveY) / RATIO);
    const width = clamp(origin.width + grow, MIN_WIDTH, maxWidth());
    const height = Math.round(width * RATIO);
    paint(fit({ width, x: left ? origin.x + origin.width - width : origin.x, y: upper ? origin.y + origin.height - height : origin.y }));
  }, { passive: false });
  function finish(event) {
    if (!gesture || event.pointerId !== gesture.id) return;
    const moved = gesture.type !== 'pending';
    gesture = null;
    root().classList.remove('ss-mini-busy');
    if (!moved || !rect) return;
    swallowClick = true;
    setTimeout(() => { swallowClick = false; }, 0);
    const box = snap(rect);
    root().classList.add('ss-mini-settle');
    paint(box);
    setTimeout(() => root().classList.remove('ss-mini-settle'), 200);
    remember(box);
  }
  window.addEventListener('pointerup', finish, true);
  window.addEventListener('pointercancel', finish, true);
  // The click that ends a drag must not pause or expand the player.
  window.addEventListener('click', event => {
    if (!swallowClick) return;
    swallowClick = false;
    event.preventDefault(); event.stopImmediatePropagation();
  }, true);
  window.addEventListener('resize', () => { if (on() && !gesture) paint(placement()); });

  // ---- Settings ----------------------------------------------------------------
  function start() {
    update();
    new MutationObserver(update).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-a-player-state'] });
    setInterval(update, 1000);
  }
  chrome.storage.local.get(['settings', STORAGE_KEY]).then(data => {
    settings = { ...defaults, ...data.settings };
    saved = data[STORAGE_KEY] && typeof data[STORAGE_KEY] === 'object' ? data[STORAGE_KEY] : {};
    if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
  }).catch(() => {});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[STORAGE_KEY]) saved = changes[STORAGE_KEY].newValue && typeof changes[STORAGE_KEY].newValue === 'object' ? changes[STORAGE_KEY].newValue : {};
    if (changes.settings) settings = { ...defaults, ...changes.settings.newValue };
    update();
  });
})();
