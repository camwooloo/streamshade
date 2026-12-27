// Narrow MAIN-world bridge for stream-card start times. No account data leaves
// this page and the extension never stores channel or message history.
(() => {
  let enabled = false;
  let tagging = false;
  const highlightTypes = new Set(['shoutout', 'hype_train', 'community_sub_gift', 'community_gift', 'promotion', 'community_challenge', 'raid', 'target_raid', 'poll', 'prediction', 'pinned_chat', 'creator_goal', 'community_boost', 'rocket_boost_opportunity', 'shared_chat', 'pinata', 'simmer', 'simmer_rain', 'fireworks']);
  let fetching = false;
  let homeEnabled = false;
  let homeBusy = false;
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
  // Tag highlight cards as Twitch adds them, before they are painted, so a
  // hidden hype train or shoutout never flashes up or nudges chat down.
  let tagQueued = false;
  new MutationObserver(records => {
    if (!tagging || tagQueued) return;
    for (const record of records) for (const node of record.type === 'attributes' ? [record.target] : record.addedNodes) {
      if (node.nodeType === 1 && (node.hasAttribute('data-streamshade-hype') || node.matches('.community-highlight-stack__card, .community-highlight, .side-nav-card__metadata') || node.querySelector('.community-highlight-stack__card, .community-highlight'))) {
        tagQueued = true;
        queueMicrotask(() => { tagQueued = false; try { tagPage(); } catch {} });
        return;
      }
    }
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-streamshade-hype'] });
  window.addEventListener('message', async event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'streamshade:content') return;
    if (event.data.type === 'settings') {
      const value = event.data.settings || {};
      enabled = value.enabled === true && value.showUptime === true;
      tagging = value.enabled === true && (value.hideShoutouts === true || value.hideHypeTrains === true);
      homeEnabled = value.enabled === true && value.experimentalHome === true;
      if (tagging) tagPage();
      return;
    }
    if (event.data.type === 'home') { if (homeEnabled) loadHome(event.data); return; }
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
  // Experimental home page: one batched read of the signed-in viewer's own
  // followed live channels, favourites and active drop campaigns, using the
  // session headers Twitch's own page already sent. Nothing is stored.
  const image = value => typeof value === 'string' && /^https:\/\/static-cdn\.jtvnw\.net\//.test(value) ? value : '';
  const text = (value, max = 140) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
  const loginOk = value => typeof value === 'string' && /^[a-zA-Z0-9_]{1,25}$/.test(value);
  const STREAM = 'title createdAt viewersCount previewImageURL(width: 640, height: 360) game { displayName name }';
  const USER = `login displayName profileImageURL(width: 70) stream { ${STREAM} }`;
  function channel(user, extra = {}) {
    if (!user || !loginOk(user.login)) return null;
    const stream = user.stream;
    const started = Date.parse(stream?.createdAt || '');
    return {
      login: user.login.toLowerCase(), name: text(user.displayName, 25) || user.login, avatar: image(user.profileImageURL),
      live: Boolean(stream), title: text(stream?.title), game: text(stream?.game?.displayName, 80), gameKey: text(stream?.game?.name, 80).toLowerCase(),
      viewers: Number.isFinite(stream?.viewersCount) ? stream.viewersCount : null, started: Number.isFinite(started) && started <= Date.now() ? started : null,
      preview: image(stream?.previewImageURL), ...extra
    };
  }
  async function gql(ops) {
    const response = await pageFetch('https://gql.twitch.tv/gql', { method: 'POST', headers, signal: AbortSignal.timeout(8000), body: JSON.stringify(ops) });
    if (!response.ok) throw new Error(`gql ${response.status}`);
    const data = await response.json();
    return Array.isArray(data) ? data : [data];
  }
  function roundTheClock(stream) {
    const tags = Array.isArray(stream.freeformTags) ? stream.freeformTags.map(tag => tag?.name || '').join(' ') : '';
    const started = Date.parse(stream.createdAt || '');
    return /\b24\s*\/\s*7\b|\b24-7\b|\b247\b|24 ?hours?|nonstop|non-stop/i.test(`${stream.title || ''} ${tags}`) || (Number.isFinite(started) && Date.now() - started > 20 * 3600000);
  }
  async function dropStreams(game) {
    const fields = 'edges { node { title createdAt viewersCount previewImageURL(width: 440, height: 248) broadcaster { login displayName profileImageURL(width: 70) } freeformTags { name } } }';
    const query = options => ({ operationName: 'StreamshadeHomeDropStreams', query: `query StreamshadeHomeDropStreams($name: String!) { game(name: $name) { streams(first: 30${options}) { ${fields} } } }`, variables: { name: game } });
    let [result] = await gql([query(', options: { systemFilters: [DROPS_ENABLED] }')]);
    // Older schemas lack the drops filter; fall back to the game's top streams.
    if (!result?.data?.game?.streams) [result] = await gql([query('')]);
    return (result?.data?.game?.streams?.edges || []).map(edge => edge?.node).filter(node => node?.broadcaster && loginOk(node.broadcaster.login));
  }
  // Twitch's schema is undocumented, so each optional read tries a few query
  // shapes in turn and keeps Twitch's error text for the section's empty state.
  const reason = result => text(result?.errors?.[0]?.message || '', 160);
  async function firstWorking(queries, pick) {
    const errors = [];
    for (const op of queries) {
      try {
        const [result] = await gql([op]);
        const value = pick(result?.data);
        if (value) return { value, error: '' };
        errors.push(reason(result) || 'empty answer');
      } catch (error) { errors.push(text(String(error?.message || error), 160)); }
    }
    return { value: null, error: errors[errors.length - 1] || '' };
  }
  // Upcoming segments from the stream schedules of channels the viewer follows.
  async function schedule(logins) {
    const user = shape => `login displayName profileImageURL(width: 70) channel { schedule { ${shape} } }`;
    const next = 'nextSegment { startAt endAt title categories { displayName } }';
    const segments = 'segments(first: 1, startingAt: $now) { startAt endAt title categories { displayName } }';
    const viaFollows = (shape, vars) => ({ operationName: 'StreamshadeHomeSchedule', query: `query StreamshadeHomeSchedule${vars} { currentUser { follows(first: 100) { edges { node { ${user(shape)} } } } } }`, variables: vars ? { now: new Date().toISOString() } : {} });
    const viaLogins = (shape, vars, chunk) => ({ operationName: 'StreamshadeHomeSchedule', query: `query StreamshadeHomeSchedule($logins: [String!]${vars ? ', $now: Time' : ''}) { users(logins: $logins) { ${user(shape)} } }`, variables: vars ? { logins: chunk, now: new Date().toISOString() } : { logins: chunk } });
    const hasSchedules = nodes => Array.isArray(nodes) && nodes.some(node => node?.channel?.schedule !== undefined) ? nodes : null;
    let found = await firstWorking([viaFollows(next, ''), viaFollows(segments, '($now: Time)')], data => hasSchedules(data?.currentUser?.follows?.edges?.map(edge => edge?.node)));
    // Twitch limits how costly one query may be, so ask for schedules a few channels at a time.
    if (!found.value) {
      try {
        const [list] = await gql([{ operationName: 'StreamshadeHomeFollows', query: 'query StreamshadeHomeFollows { currentUser { follows(first: 100) { edges { node { login } } } } }' }]);
        const all = (list?.data?.currentUser?.follows?.edges || []).map(edge => edge?.node?.login).filter(loginOk).map(login => login.toLowerCase());
        logins = [...new Set([...logins, ...all])].slice(0, 100);
      } catch { /* keep the channels we already know */ }
    }
    for (const [shape, vars] of [[next, false], [segments, true]]) {
      if (found.value || !logins.length) break;
      const chunks = [];
      for (let i = 0; i < logins.length; i += 20) chunks.push(logins.slice(i, i + 20));
      try {
        const results = await gql(chunks.map(chunk => viaLogins(shape, vars, chunk)));
        const nodes = hasSchedules(results.flatMap(result => result?.data?.users || []));
        found = nodes ? { value: nodes, error: '' } : { value: null, error: reason(results.find(result => result?.errors)) || found.error };
      } catch (error) { found = { value: null, error: text(String(error?.message || error), 160) }; }
    }
    if (!found.value) return { schedule: null, error: found.error };
    const soon = Date.now() + 36 * 3600000;
    const items = found.value.filter(node => node && loginOk(node.login)).flatMap(node => {
      const plan = node.channel?.schedule;
      const segment = Array.isArray(plan?.segments) ? plan.segments[0] : plan?.nextSegment;
      const start = Date.parse(segment?.startAt || '');
      if (!Number.isFinite(start) || start < Date.now() - 600000 || start > soon) return [];
      return [{ login: node.login.toLowerCase(), name: text(node.displayName, 25) || node.login, avatar: image(node.profileImageURL), start, title: text(segment.title), game: text(segment.categories?.[0]?.displayName, 80) }];
    }).sort((a, b) => a.start - b.start).slice(0, 12);
    return { schedule: items, error: '' };
  }
  // Categories the viewer follows. Shared by the home page and the sidebar:
  // ask with { source: 'streamshade:content', type: 'followed-games' }.
  let followedGames = { at: 0, games: null, error: '' };
  let followedBusy = null;
  async function loadFollowedGames() {
    if (Date.now() - followedGames.at < 300000) return followedGames;
    if (followedBusy) return followedBusy;
    const fields = 'name slug displayName viewersCount boxArtURL(width: 144, height: 192)';
    const op = body => ({ operationName: 'StreamshadeFollowedGames', query: `query StreamshadeFollowedGames { currentUser { ${body} } }` });
    followedBusy = firstWorking([
      op(`followedGames(first: 100, type: ALL) { nodes { ${fields} } }`),
      op(`followedGames(first: 100, type: ALL) { edges { node { ${fields} } } }`),
      op(`followedGames(first: 100) { nodes { ${fields} } }`)
    ], data => {
      const list = data?.currentUser?.followedGames;
      const nodes = list?.nodes || list?.edges?.map(edge => edge?.node);
      return Array.isArray(nodes) ? nodes : null;
    }).then(found => {
      const games = found.value ? found.value.filter(node => node?.name).map(node => ({ name: text(node.displayName, 80) || text(node.name, 80), slug: text(node.slug, 80), viewers: Number.isFinite(node.viewersCount) ? node.viewersCount : 0, art: image(node.boxArtURL) }))
        .sort((a, b) => b.viewers - a.viewers || a.name.localeCompare(b.name)) : null;
      // A failed read is retried after a minute rather than five.
      followedGames = { at: games ? Date.now() : Date.now() - 240000, games, error: found.error };
      return followedGames;
    }).finally(() => { followedBusy = null; });
    return followedBusy;
  }
  window.addEventListener('message', async event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'streamshade:content' || event.data.type !== 'followed-games') return;
    const result = await loadFollowedGames();
    window.postMessage({ source: 'streamshade:followed-games', games: result.games }, location.origin);
  });
  async function loadHome(request) {
    if (homeBusy) return;
    homeBusy = true;
    const favourites = (Array.isArray(request.favourites) ? request.favourites : []).filter(loginOk).slice(0, 100);
    const sections = request.sections && typeof request.sections === 'object' ? request.sections : {};
    const logins = (Array.isArray(request.followed) ? request.followed : []).filter(loginOk).slice(0, 100);
    const out = { signedIn: false, followed: [], favourites: [], drops: [], categories: [], schedule: null, followedGames: null, errors: {}, error: false };
    try {
      const ops = [
        { operationName: 'StreamshadeHomeFollowed', query: `query StreamshadeHomeFollowed { currentUser { login followedLiveUsers(first: 100) { edges { node { ${USER} } } } } }` },
        { operationName: 'StreamshadeHomeDrops', query: 'query StreamshadeHomeDrops { currentUser { dropCampaigns { id name status endAt game { displayName name } } } }' },
        { operationName: 'StreamshadeHomeInventory', query: 'query StreamshadeHomeInventory { currentUser { inventory { dropCampaignsInProgress { id timeBasedDrops { requiredMinutesWatched self { currentMinutesWatched } } } } } }' }
      ];
      if (favourites.length) ops.push({ operationName: 'StreamshadeHomeFavourites', query: `query StreamshadeHomeFavourites($logins: [String!]) { users(logins: $logins) { ${USER} lastBroadcast { startedAt } } }`, variables: { logins: favourites } });
      if (sections.categories) ops.push({ operationName: 'StreamshadeHomeCategories', query: 'query StreamshadeHomeCategories { games(first: 12, options: { sort: VIEWER_COUNT }) { edges { node { name slug displayName viewersCount boxArtURL(width: 144, height: 192) } } } }' });
      const results = await gql(ops);
      const result = name => results[ops.findIndex(op => op.operationName === name)];
      const [followed, drops, inventory] = results;
      const favs = result('StreamshadeHomeFavourites');
      const toCategory = node => ({ name: text(node.displayName, 80) || text(node.name, 80), slug: text(node.slug, 80), viewers: Number.isFinite(node.viewersCount) ? node.viewersCount : null, art: image(node.boxArtURL || node.avatarURL) });
      const pickGames = data => { const nodes = (data?.games || data?.directoriesWithTags)?.edges?.map(edge => edge?.node).filter(node => node?.name); return nodes?.length ? nodes : null; };
      let topGames = pickGames(result('StreamshadeHomeCategories')?.data);
      if (sections.categories && !topGames) {
        // Fall back to the shape Twitch's own Browse page uses, then to the plain list.
        const browse = (args, art) => ({ operationName: 'StreamshadeHomeCategories', query: `query StreamshadeHomeCategories { ${args} { edges { node { name slug displayName viewersCount ${art} } } } }` });
        const found = await firstWorking([browse('directoriesWithTags(first: 12, options: { sort: VIEWER_COUNT })', 'avatarURL(width: 144, height: 192)'), browse('games(first: 12)', 'boxArtURL(width: 144, height: 192)')], pickGames);
        topGames = found.value;
        if (!topGames) out.errors.categories = reason(result('StreamshadeHomeCategories')) || found.error || 'empty answer';
      }
      out.categories = (topGames || []).map(toCategory).sort((a, b) => (b.viewers || 0) - (a.viewers || 0)).slice(0, 12);
      if (sections.schedule) { const found = await schedule([...new Set([...logins, ...favourites])].slice(0, 100)); out.schedule = found.schedule; out.errors.schedule = found.error; }
      if (sections.followedGames) { const found = await loadFollowedGames(); out.followedGames = found.games; out.errors.followedGames = found.error; }
      out.signedIn = Boolean(followed?.data?.currentUser);
      out.followed = (followed?.data?.currentUser?.followedLiveUsers?.edges || []).map(edge => channel(edge?.node)).filter(item => item?.live);
      out.favourites = (favs?.data?.users || []).map(user => channel(user, { lastLive: Date.parse(user?.lastBroadcast?.startedAt || '') || null })).filter(Boolean);
      const progress = new Map();
      for (const campaign of inventory?.data?.currentUser?.inventory?.dropCampaignsInProgress || []) {
        const drops = (campaign?.timeBasedDrops || []).filter(drop => Number.isFinite(drop?.requiredMinutesWatched) && drop.requiredMinutesWatched > 0);
        if (!campaign?.id || !drops.length) continue;
        const required = drops.reduce((sum, drop) => sum + drop.requiredMinutesWatched, 0);
        const watched = drops.reduce((sum, drop) => sum + Math.min(drop.requiredMinutesWatched, Math.max(0, drop.self?.currentMinutesWatched || 0)), 0);
        progress.set(campaign.id, { watched, required });
      }
      const followedGames = new Set(out.followed.map(item => item.gameKey).filter(Boolean));
      const seen = new Set();
      const campaigns = (drops?.data?.currentUser?.dropCampaigns || [])
        .filter(campaign => campaign?.status === 'ACTIVE' && campaign.game?.name && Date.parse(campaign.endAt || '') > Date.now())
        .map(campaign => ({ id: text(campaign.id, 64), name: text(campaign.name, 90), game: text(campaign.game.displayName, 80) || text(campaign.game.name, 80), gameKey: text(campaign.game.name, 80), endAt: Date.parse(campaign.endAt), progress: progress.get(campaign.id) || null }))
        // Campaigns already under way first, then games people you follow are playing, then whatever ends soonest.
        .sort((a, b) => (Boolean(b.progress) - Boolean(a.progress)) || (followedGames.has(b.gameKey.toLowerCase()) - followedGames.has(a.gameKey.toLowerCase())) || (a.endAt - b.endAt))
        .filter(campaign => !seen.has(campaign.gameKey) && seen.add(campaign.gameKey))
        .slice(0, 3);
      const followedLogins = new Set(out.followed.map(item => item.login));
      if (sections.drops && !drops?.data?.currentUser?.dropCampaigns) out.errors.drops = reason(drops) || 'empty answer';
      if (!sections.drops) campaigns.length = 0;
      out.drops = await Promise.all(campaigns.map(async campaign => {
        let streams = [];
        try { streams = await dropStreams(campaign.gameKey); } catch {}
        const channels = streams.map(node => ({ ...channel({ ...node.broadcaster, stream: { ...node, game: { displayName: campaign.game, name: campaign.gameKey } } }), allDay: roundTheClock(node), followed: followedLogins.has(node.broadcaster.login.toLowerCase()) }))
          .filter(Boolean)
          // 24/7 channels first so drop progress never stalls, then channels you follow, then the biggest.
          .sort((a, b) => (b.allDay - a.allDay) || (b.followed - a.followed) || ((b.viewers || 0) - (a.viewers || 0)))
          .slice(0, 3);
        return { ...campaign, channels };
      }));
    } catch { out.error = true; }
    finally { homeBusy = false; }
    if (homeEnabled) window.postMessage({ source: 'streamshade:home', data: out }, location.origin);
  }
})();
