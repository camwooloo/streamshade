// Narrow MAIN-world bridge for stream-card start times. No account data leaves
// this page and the extension never stores channel or message history.
(() => {
  let enabled = false;
  let tagging = false;
  const highlightTypes = new Set(['shoutout', 'hype_train', 'community_sub_gift', 'community_gift', 'promotion', 'community_challenge', 'raid', 'target_raid', 'poll', 'prediction', 'pinned_chat', 'creator_goal', 'community_boost', 'rocket_boost_opportunity', 'shared_chat', 'pinata', 'simmer', 'simmer_rain', 'fireworks']);
  let fetching = false;
  const cache = new Map();
  const pageFetch = window.fetch.bind(window);
  const headers = { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko' };
  window.fetch = function(input, init) {
    try {
      const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url, location.href);
      if (url.origin === 'https://gql.twitch.tv') {
        const source = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
        for (const key of ['Client-ID', 'Client-Version', 'Client-Session-Id', 'Client-Integrity', 'X-Device-Id', 'Authorization']) if (source.has(key)) headers[key] = source.get(key);
      }
    } catch {}
    return pageFetch(input, init);
  };
  function reactStart(card) {
    const key = Object.keys(card).find(key => key.startsWith('__reactFiber$') || key.startsWith('__reactInternalInstance$'));
    let fiber = key ? card[key] : null;
    for (let i = 0; fiber && i < 15; i++, fiber = fiber.return) {
      const props = fiber.memoizedProps;
      const stream = props?.stream || props?.channel?.stream || props?.data?.stream || props?.user?.stream;
      const time = Date.parse(stream?.createdAt || stream?.startedAt || '');
      if (Number.isFinite(time) && time <= Date.now()) return time;
    }
    return null;
  }
  function fiberOf(node) {
    const key = Object.keys(node).find(key => key.startsWith('__reactFiber$') || key.startsWith('__reactInternalInstance$'));
    return key ? node[key] : null;
  }
  function highlightType(card) {
    let fiber = fiberOf(card);
    for (let i = 0; fiber && i < 30; i++, fiber = fiber.return) {
      const props = fiber.memoizedProps;
      if (!props || typeof props !== 'object') continue;
      for (const value of [props.highlight?.event?.type, props.event?.type, props.highlight?.type, props.item?.event?.type]) if (typeof value === 'string' && highlightTypes.has(value)) return value;
    }
    return null;
  }
  function gameName(node) {
    let fiber = fiberOf(node);
    for (let i = 0; fiber && i < 25; i++, fiber = fiber.return) {
      const props = fiber.memoizedProps;
      if (!props || typeof props !== 'object') continue;
      const name = props.gameName ?? props.content?.game?.displayName ?? props.stream?.game?.displayName ?? props.channel?.stream?.game?.displayName ?? props.game?.displayName;
      if (typeof name === 'string' && name.trim()) return name.trim().slice(0, 80);
    }
    return null;
  }
  // Tag Twitch's highlight cards with their own event type and give hype-train
  // sidebar rows their category back, so the isolated content script and CSS
  // can hide exactly what the person switched off.
  function tagPage() {
    for (const card of document.querySelectorAll('.community-highlight-stack__card, .community-highlight')) {
      const type = highlightType(card);
      if (type && card.dataset.streamshadeHighlight !== type) card.dataset.streamshadeHighlight = type;
      else if (!type && card.hasAttribute('data-streamshade-highlight')) card.removeAttribute('data-streamshade-highlight');
    }
    for (const meta of document.querySelectorAll('[data-streamshade-hype]:not([data-streamshade-game])')) {
      const name = gameName(meta);
      if (name) meta.dataset.streamshadeGame = name;
    }
  }
  setInterval(() => { if (tagging) tagPage(); }, 1000);
  window.addEventListener('message', async event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'streamshade:content') return;
    if (event.data.type === 'settings') {
      const value = event.data.settings || {};
      enabled = value.enabled === true && value.showUptime === true;
      tagging = value.enabled === true && (value.hideShoutouts === true || value.hideHypeTrains === true);
      if (tagging) tagPage();
      return;
    }
    if (!enabled || event.data.type !== 'uptime' || !Array.isArray(event.data.items) || fetching) return;
    fetching = true;
    try {
      const items = event.data.items.slice(0, 8).filter(item => /^ss-card-\d+$/.test(item.id) && /^[a-zA-Z0-9_]{1,25}$/.test(item.login));
      const missing = [];
      for (const item of items) {
        const card = document.querySelector(`[data-streamshade-card="${item.id}"]`);
        const time = card && reactStart(card);
        if (time) cache.set(item.login, { time, until: Date.now() + 60000 });
        if (!cache.has(item.login) || cache.get(item.login).until < Date.now()) missing.push(item);
      }
      if (missing.length) {
        try {
          const response = await pageFetch('https://gql.twitch.tv/gql', {
            method: 'POST', headers, signal: AbortSignal.timeout(6000),
            body: JSON.stringify(missing.map(item => ({ operationName: 'StreamshadeUptime', query: 'query StreamshadeUptime($login: String!) { user(login: $login) { stream { createdAt } } }', variables: { login: item.login } })))
          });
          const data = response.ok ? await response.json() : [];
          missing.forEach((item, i) => {
            const value = Date.parse(data[i]?.data?.user?.stream?.createdAt || '');
            const time = Number.isFinite(value) && value <= Date.now() ? value : null;
            cache.set(item.login, { time, until: Date.now() + (time ? 60000 : 300000) });
          });
        } catch { missing.forEach(item => cache.set(item.login, { time: null, until: Date.now() + 300000 })); }
      }
      if (cache.size > 250) for (const key of [...cache.keys()].slice(0, 125)) cache.delete(key);
      if (enabled) window.postMessage({ source: 'streamshade:cards', items: items.map(item => ({ id: item.id, time: cache.get(item.login)?.time || null })) }, location.origin);
    } finally { fetching = false; }
  });
})();
