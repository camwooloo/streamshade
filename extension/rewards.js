// MAIN-world reward claimer: Twitch Drops and channel-point bonuses.
// It reuses the headers Twitch's own page sends to gql.twitch.tv, keeps them in
// page memory only, and talks to no host but Twitch. It never spends points.
(() => {
  'use strict';
  if (window !== window.top || location.hostname !== 'www.twitch.tv') return;
  const GQL = 'https://gql.twitch.tv/gql';
  const DROP_CHECK_MS = 5 * 60000;
  const POINTS_CHECK_MS = 60000;
  const LOCK_PREFIX = 'streamshade:claiming:';
  // Persisted query hashes Twitch's web client uses (Dec 2026). If Twitch sends its
  // own, newer hash for the same operation, that one replaces these.
  const hashes = {
    DropsPage_ClaimDropRewards: 'a455deea71bdc9015b78eb49f4acfbce8baa7ccbedd28e549bb025bd0f751930',
    ChannelPointsContext: '374314de591e69925fce3ddc2bcf085796f56ebb8cad67a0daa3165c03adc345',
    ClaimCommunityPoints: '46aaeebe02c99afdf4fc97c7c0cba964124bf6b0af229395f1f6d1feed05b3d0'
  };
  const INVENTORY = 'query StreamshadeDrops { currentUser { id inventory { dropCampaignsInProgress { id name endAt game { id displayName } timeBasedDrops { id name startAt endAt requiredMinutesWatched benefitEdges { benefit { name } } self { dropInstanceID isClaimed currentMinutesWatched hasPreconditionsMet } } } } } }';
  const CLAIM_DROP = 'mutation StreamshadeClaimDrop($input: ClaimDropRewardsInput!) { claimDropRewards(input: $input) { status } }';
  const DROP_OK = ['ELIGIBLE_FOR_ALL', 'DROP_INSTANCE_ALREADY_CLAIMED'];

  let settings = {};
  let dropTimer = null;
  let checkingDrops = false;
  let checkingPoints = false;
  let lastPointsCheck = 0;
  const headers = { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko' };
  const retryAfter = new Map(); // claim id -> time it may be tried again
  const pageFetch = window.fetch.bind(window);

  window.fetch = function(input, init) {
    try {
      const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url, location.href);
      if (url.origin === 'https://gql.twitch.tv' && url.pathname === '/gql') {
        const source = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
        for (const key of ['Client-ID', 'Client-Version', 'Client-Session-Id', 'Client-Integrity', 'X-Device-Id', 'Authorization']) if (source.has(key)) headers[key] = source.get(key);
        if (typeof init?.body === 'string' && init.body.length < 200000) {
          const body = JSON.parse(init.body);
          for (const op of Array.isArray(body) ? body : [body]) {
            const hash = op?.extensions?.persistedQuery?.sha256Hash;
            if (op && Object.hasOwn(hashes, op.operationName) && /^[a-f0-9]{64}$/.test(hash || '')) hashes[op.operationName] = hash;
          }
        }
      }
    } catch {}
    return pageFetch(input, init);
  };

  const enabled = key => settings.enabled === true && settings[key] === true;
  const signedIn = () => /^OAuth \S+$/.test(headers.Authorization || '');
  const tell = (type, data) => window.postMessage({ source: 'streamshade:rewards', type, ...data }, location.origin);

  async function gql(body) {
    const response = await pageFetch(GQL, { method: 'POST', headers: { ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`gql ${response.status}`);
    return response.json();
  }
  async function persisted(operationName, variables, fallbackQuery) {
    const result = await gql({ operationName, variables, extensions: { persistedQuery: { version: 1, sha256Hash: hashes[operationName] } } });
    if (fallbackQuery && result?.errors?.some(error => /PersistedQueryNotFound/i.test(error.message))) return gql({ query: fallbackQuery, variables });
    return result;
  }
  const integrityFailed = result => result?.errors?.some(error => /integrity/i.test(error.message) || error.extensions?.code === 'IntegrityCheckFailed');

  // ---- Twitch Drops ----
  function readyDrops(user) {
    const now = Date.now();
    const ready = [];
    const campaigns = [];
    for (const campaign of user?.inventory?.dropCampaignsInProgress || []) {
      const end = Date.parse(campaign.endAt);
      // Twitch keeps an earned drop claimable for 24 hours after its campaign ends.
      if (!Number.isFinite(end) || now > end + 24 * 3600000) continue;
      let remaining = 0;
      let nextDone = Infinity;
      let earning = false;
      for (const drop of campaign.timeBasedDrops || []) {
        const self = drop.self;
        if (!self || self.isClaimed) continue;
        const need = Number(drop.requiredMinutesWatched) || 0;
        const have = Number(self.currentMinutesWatched) || 0;
        if (self.hasPreconditionsMet !== false && have >= need) {
          const id = self.dropInstanceID || (user.id && `${user.id}#${campaign.id}#${drop.id}`);
          if (id) ready.push({ id, name: drop.benefitEdges?.map(edge => edge.benefit?.name).filter(Boolean).join(', ') || drop.name || 'a drop', game: campaign.game?.displayName || '' });
        } else if (now < Date.parse(drop.endAt || campaign.endAt)) {
          remaining = Math.max(remaining, need - have);
          nextDone = Math.min(nextDone, need - have);
          if (have > 0) earning = true;
        }
      }
      campaigns.push({ id: campaign.id, name: campaign.name, gameId: campaign.game?.id || null, game: campaign.game?.displayName || '', endAt: campaign.endAt, remainingMinutes: remaining, earning, nextDone });
    }
    return { ready, campaigns };
  }

  async function claimDrop(drop) {
    const result = await persisted('DropsPage_ClaimDropRewards', { input: { dropInstanceID: drop.id } }, CLAIM_DROP);
    if (integrityFailed(result)) { delete headers['Client-Integrity']; return 'retry'; }
    const status = result?.data?.claimDropRewards?.status;
    if (status === 'ELIGIBLE_FOR_ALL') return 'claimed';
    if (DROP_OK.includes(status)) return 'done';
    // Unknown status or an error (for example a game account that must be linked
    // first): leave it and try again later rather than every round.
    retryAfter.set(drop.id, Date.now() + 3600000);
    return 'skipped';
  }

  // One claim per drop across Twitch tabs: the first tab to write the key wins for two minutes.
  function takeClaim(id) {
    try {
      const key = LOCK_PREFIX + id;
      const stamp = Number(localStorage.getItem(key)) || 0;
      if (Date.now() - stamp < 120000) return false;
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const other = localStorage.key(i);
        if (other?.startsWith(LOCK_PREFIX) && Date.now() - (Number(localStorage.getItem(other)) || 0) > 120000) localStorage.removeItem(other);
      }
      localStorage.setItem(key, String(Date.now()));
    } catch {}
    return true;
  }

  function scheduleDrops(delay) {
    clearTimeout(dropTimer);
    dropTimer = setTimeout(checkDrops, Math.max(15000, delay));
  }

  async function checkDrops() {
    if (checkingDrops) return;
    if (!enabled('autoClaimDrops')) { scheduleDrops(DROP_CHECK_MS); return; }
    if (!signedIn()) { scheduleDrops(30000); return; }
    checkingDrops = true;
    let next = DROP_CHECK_MS;
    try {
      const result = await gql({ operationName: 'StreamshadeDrops', query: INVENTORY });
      const { ready, campaigns } = readyDrops(result?.data?.currentUser);
      // Read by the drops category hop in qol.js.
      window.postMessage({ source: 'streamshade:drops', type: 'inventory', campaigns: campaigns.map(({ nextDone, ...campaign }) => campaign) }, location.origin);
      const soonest = campaigns.filter(c => c.earning).reduce((min, c) => Math.min(min, c.nextDone), Infinity);
      if (Number.isFinite(soonest)) next = Math.min(next, soonest * 60000 + 30000);
      for (const drop of ready) {
        if ((retryAfter.get(drop.id) || 0) > Date.now()) continue;
        if (!headers['Client-Integrity']) { next = 30000; break; } // Twitch sends one with its next request.
        if (!takeClaim(drop.id)) continue; // another Twitch tab is claiming it
        const outcome = await claimDrop(drop);
        if (outcome === 'claimed') tell('claimed', { kind: 'drop', name: String(drop.name).slice(0, 80), game: String(drop.game).slice(0, 60) });
        if (outcome === 'retry') { next = 30000; break; }
      }
    } catch {
      next = 60000;
    } finally {
      checkingDrops = false;
      scheduleDrops(next);
    }
  }

  // ---- Channel-point bonus (backs up the click in content.js) ----
  const reserved = new Set(['directory', 'drops', 'settings', 'search', 'videos', 'inventory', 'subscriptions', 'wallet', 'friends', 'messages', 'downloads', 'jobs', 'p', 'turbo', 'prime', 'store', 'following', 'u', 'moderator', 'popout', 'embed']);
  function channelLogin() {
    const match = location.pathname.match(/^\/([a-zA-Z0-9_]{1,25})(?:\/|$)/);
    return match && !reserved.has(match[1].toLowerCase()) ? match[1].toLowerCase() : null;
  }
  async function checkPoints() {
    if (checkingPoints || !enabled('autoClaim') || !signedIn() || !headers['Client-Integrity'] || Date.now() - lastPointsCheck < POINTS_CHECK_MS) return;
    const login = channelLogin();
    if (!login || !document.querySelector('[data-test-selector="community-points-summary"]')) return;
    checkingPoints = true;
    lastPointsCheck = Date.now();
    try {
      const context = await persisted('ChannelPointsContext', { channelLogin: login });
      const community = context?.data?.community;
      const claimID = community?.channel?.self?.communityPoints?.availableClaim?.id;
      const channelID = community?.id || community?.channel?.id;
      if (!claimID || !channelID || (retryAfter.get(claimID) || 0) > Date.now()) return;
      // Give the on-page click in content.js the first chance; it is what Twitch expects.
      await new Promise(resolve => setTimeout(resolve, 4000));
      const again = await persisted('ChannelPointsContext', { channelLogin: login });
      if (again?.data?.community?.channel?.self?.communityPoints?.availableClaim?.id !== claimID) return;
      const result = await persisted('ClaimCommunityPoints', { input: { claimID, channelID } });
      if (integrityFailed(result)) { delete headers['Client-Integrity']; return; }
      retryAfter.set(claimID, Date.now() + 15 * 60000);
      if (!result?.errors?.length && result?.data?.claimCommunityPoints) tell('claimed', { kind: 'points' });
    } catch {} finally { checkingPoints = false; }
  }

  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'streamshade:content' || event.data.type !== 'settings') return;
    const wasOn = enabled('autoClaimDrops');
    settings = event.data.settings || {};
    if (!wasOn && enabled('autoClaimDrops')) scheduleDrops(15000);
  });
  scheduleDrops(15000);
  setInterval(checkPoints, 10000);
})();
