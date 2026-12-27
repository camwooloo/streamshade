import { chromium } from 'playwright';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { DEFAULTS, ADVANCED_KEYS } from '../extension/shared.js';
const SETUP_KEYS = Object.keys(DEFAULTS).filter(key => !ADVANCED_KEYS.includes(key));

const extensionPath = path.resolve('dist/streamshade');
await mkdir('artifacts', { recursive: true });
// Start from a clean profile so favourites and home page choices from an earlier run can't leak in.
await rm(path.resolve('.test-profile'), { recursive: true, force: true });
const context = await chromium.launchPersistentContext(path.resolve('.test-profile'), {
  ...(process.env.STREAMSHADE_BROWSER ? { executablePath: process.env.STREAMSHADE_BROWSER } : { channel: 'chromium' }), headless: true, viewport: { width: 1440, height: 1100 },
  args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
});
const results = [];
const errors = [];
try {
  let worker = context.serviceWorkers().find(item => item.url().startsWith('chrome-extension://') && item.url().endsWith('/background.js'));
  if (!worker) worker = await context.waitForEvent('serviceworker', { predicate: item => item.url().startsWith('chrome-extension://') && item.url().endsWith('/background.js'), timeout: 15000 });
  const id = new URL(worker.url()).host;
  for (let i = 0; i < 30 && !await worker.evaluate(() => Boolean(globalThis.chrome?.storage?.local)); i++) await new Promise(resolve => setTimeout(resolve, 100));
  for (let i = 0; i < 30 && !await worker.evaluate(async () => Boolean((await chrome.storage.local.get('stats')).stats)); i++) await new Promise(resolve => setTimeout(resolve, 100));
  await worker.evaluate(async () => chrome.storage.local.set({ settings: { enabled: true, mode: 'adaptive', autoClaim: false, showIndicator: true, muteFallback: true, recordingFallback: true }, stats: { breaks: 0, claims: 0 } }));
  const options = await context.newPage();
  options.on('pageerror', error => errors.push(error.message));
  await options.goto(`chrome-extension://${id}/ui/options.html`);
  await options.locator('#mode-adaptive').waitFor();
  assert.ok(await options.locator('#mode-adaptive').isChecked());
  await options.evaluate(() => document.fonts.ready);
  await options.screenshot({ path: 'artifacts/settings-desktop.png', fullPage: true, animations: 'disabled' });
  await options.screenshot({ path: 'artifacts/settings-overview.png', animations: 'disabled' });
  assert.ok(await options.locator('.topbar .github-link .lucide-github').isVisible());
  assert.equal(await options.locator('.topbar .github-link').getAttribute('href'), 'https://github.com/camwooloo/streamshade');
  await options.setViewportSize({width:1440,height:700});
  for (const section of ['extras', 'chat', 'sidebar', 'browsing', 'about', 'chat', 'protection']) {
    await options.evaluate(id => window.scrollTo(0, document.getElementById(id).getBoundingClientRect().top + scrollY - 32), section);
    await options.waitForFunction(id => document.querySelector('.nav-link[aria-current="location"]')?.hash === '#' + id, section);
    assert.equal(await options.locator('.nav-link.active').count(), 1);
    assert.ok(await options.evaluate(() => document.querySelector('.sidebar-bottom').getBoundingClientRect().top >= document.querySelector('.sidebar nav').getBoundingClientRect().bottom + 20), 'Sidebar navigation must not overlap its supporting text');
  }
  await options.locator('.nav-link[href="#sidebar"]').click();
  await options.waitForFunction(() => document.querySelector('.nav-link.active').hash === '#sidebar');
  await options.screenshot({path:'artifacts/settings-scrolled.png', animations:'disabled'});
  await options.setViewportSize({width:1000,height:600});
  assert.ok(await options.evaluate(() => document.querySelector('.sidebar-content').getBoundingClientRect().height <= innerHeight - 48));
  await options.setViewportSize({width:1440,height:1100});
  await options.evaluate(()=>scrollTo(0,0));
  await options.waitForFunction(() => document.querySelector('.nav-link.active').hash === '#protection');
  results.push('Settings navigation tracks manual scrolling in both directions and clicks; sticky sidebar content never overlaps, including at short viewport heights.');
  await options.locator('#autoClaim').check();
  await options.waitForFunction(() => document.querySelector('#toast').textContent.startsWith('Saved'));
  assert.equal((await worker.evaluate(async () => (await chrome.storage.local.get('settings')).settings)).autoClaim, true);
  results.push('Real unpacked MV3 extension loads; settings persist through Chrome storage.');
  await options.setViewportSize({ width: 390, height: 844 });
  await options.screenshot({ path: 'artifacts/settings-mobile.png', fullPage: true, animations: 'disabled' });
  assert.equal(await options.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

  const popup = await context.newPage();
  popup.on('pageerror', error => errors.push(error.message));
  await popup.setViewportSize({ width: 400, height: 640 });
  await popup.goto(`chrome-extension://${id}/ui/popup.html`);
  await popup.locator('#autoClaim').waitFor({ state: 'attached' });
  assert.ok(await popup.locator('#autoClaim').isChecked());
  // Every preference can be changed from the popup itself.
  const popupKeys = await popup.locator('[data-setting]').evaluateAll(inputs => inputs.map(input => input.dataset.setting));
  assert.deepEqual([...new Set([...popupKeys, 'mode'])].sort(), Object.keys(DEFAULTS).sort(), 'Popup must expose every preference');
  // The experimental home page's layout, tile count and sections are in the popup too.
  const { HOME_DEFAULTS } = await import('../extension/shared.js');
  assert.deepEqual(await popup.locator('[data-home-section]').evaluateAll(inputs => inputs.map(input => input.dataset.homeSection)), Object.keys(HOME_DEFAULTS.sections), 'Popup must expose every home page section');
  assert.deepEqual(await popup.locator('[data-home]').evaluateAll(inputs => inputs.map(input => input.dataset.home).sort()), ['layout', 'tiles', 'together']);
  await popup.locator('#home-tiles').evaluate(select => { select.value = select.value === '6' ? '8' : '6'; window.__tiles = Number(select.value); select.dispatchEvent(new Event('change')); });
  await popup.locator('#home-section-drops').evaluate(input => { if (!input.checked) input.click(); input.click(); });
  await popup.waitForFunction(async () => { const { home } = await chrome.storage.local.get('home'); return home?.tiles === window.__tiles && home.sections.drops === false; });
  await worker.evaluate(() => chrome.storage.local.remove('home'));
  // Background, accent and logo are in the popup too, as well as in the top-bar menu on Twitch.
  const { APPEARANCE_DEFAULTS } = await import('../extension/shared.js');
  assert.deepEqual(await popup.locator('[data-appearance]').evaluateAll(inputs => inputs.map(input => input.dataset.appearance).sort()), Object.keys(APPEARANCE_DEFAULTS).sort(), 'Popup must expose every appearance choice');
  await popup.locator('#group-appearance').evaluate(group => { group.open = true; });
  await popup.selectOption('#look-background', 'oled');
  await popup.selectOption('#look-accent', 'mint');
  await popup.waitForFunction(async () => { const { appearance } = await chrome.storage.local.get('appearance'); return appearance?.background === 'oled' && appearance.accent === 'mint'; });
  await popup.locator('#look-reset').click();
  await popup.waitForFunction(async () => { const { appearance } = await chrome.storage.local.get('appearance'); return appearance?.background === 'twitch' && appearance.accent === 'twitch'; });
  await worker.evaluate(() => chrome.storage.local.remove('appearance'));
  await popup.locator('#group-player > summary').click();
  await popup.locator('#preferredQuality').selectOption('720');
  await popup.waitForFunction(() => document.querySelector('#toast').textContent.startsWith('Saved'));
  assert.equal((await worker.evaluate(async () => (await chrome.storage.local.get('settings')).settings)).preferredQuality, '720');
  await popup.locator('#group-chat-plus > summary').click();
  await popup.locator('#chatHideWords').fill('spoiler, ending');
  await popup.locator('#chatHideWords').blur();
  await popup.waitForFunction(async () => (await chrome.storage.local.get('settings')).settings.chatHideWords === 'spoiler, ending');
  await popup.screenshot({ path: 'artifacts/popup-groups.png', animations: 'disabled' });
  await popup.locator('#collapse-groups').click();
  await popup.evaluate(() => document.fonts.ready);
  await popup.screenshot({ path: 'artifacts/popup.png', fullPage: true, animations: 'disabled' });
  assert.ok(await popup.locator('.topbar .github-link .lucide-github').isVisible());
  assert.ok(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.ok(await popup.evaluate(() => document.body.scrollHeight <= 600 && document.documentElement.scrollHeight <= 640), 'Popup must fit Chrome’s 600px maximum height');
  results.push('Popup shares settings; desktop and narrow layouts render without horizontal overflow.');

  const welcome = await context.newPage();
  welcome.on('pageerror', error => errors.push(error.message));
  await welcome.setViewportSize({ width: 1280, height: 800 });
  await welcome.goto(`chrome-extension://${id}/ui/welcome.html`);
  await welcome.locator('#setup-next:not([disabled])').waitFor();
  await welcome.evaluate(() => document.fonts.ready);
  await welcome.screenshot({ path: 'artifacts/onboarding-welcome.png', animations: 'disabled' });
  assert.ok(await welcome.locator('.topbar .github-link .lucide-github').isVisible());
  const exposed = await welcome.locator('[data-choice]').evaluateAll(inputs => inputs.map(input => input.dataset.choice));
  assert.deepEqual([...exposed, 'mode'].sort(), SETUP_KEYS.sort(), 'Onboarding must include every essential preference');
  await welcome.locator('#setup-next').click(); // Playback
  await welcome.locator('input[name="mode"][value="swap"]').check();
  await welcome.locator('#setup-next').click(); // Extras
  await welcome.locator('#autoClaim').uncheck();
  await welcome.locator('#showIndicator').uncheck();
  await welcome.locator('#setup-next').click(); // Home page
  assert.ok(await welcome.locator('#setup-home-options').isHidden(), 'home page choices wait until it is switched on');
  await welcome.locator('#experimentalHome').check();
  await welcome.locator('#home-tiles').selectOption('6');
  await welcome.locator('#home-section-drops').uncheck();
  await welcome.screenshot({path:'artifacts/onboarding-home.png',fullPage:true,animations:'disabled'});
  await welcome.locator('#setup-next').click(); // Appearance
  assert.ok(await welcome.locator('#look-background').isVisible(), 'setup offers the appearance choices');
  await welcome.locator('#look-background').selectOption('oled');
  assert.equal((await worker.evaluate(async () => (await chrome.storage.local.get('appearance')).appearance))?.background, 'oled', 'appearance choices in setup are saved');
  await worker.evaluate(async () => { await chrome.storage.local.remove('appearance'); });
  await welcome.locator('#setup-next').click(); // Player
  await welcome.locator('#autoTheatre').check();
  await welcome.locator('#preferredQuality').selectOption('720');
  await welcome.locator('#setup-next').click(); // Chat
  await welcome.locator('#chatOnLeft').check();
  await welcome.locator('#deletedStyle').selectOption('strikethrough');
  await welcome.locator('#chatHideWords').fill('spoiler');
  await welcome.locator('#chatHideWords').dispatchEvent('change');
  await welcome.screenshot({path:'artifacts/onboarding-chat.png',fullPage:true,animations:'disabled'});
  await welcome.locator('#setup-next').click(); // Sidebar
  await welcome.locator('#sidebarHover').check();
  await welcome.locator('#hideStories').uncheck();
  await welcome.locator('#setup-next').click(); // Browsing
  await welcome.locator('#showUptime').check();
  await welcome.locator('#hideTurbo').check();
  await welcome.locator('#hidePrime').check();
  await welcome.screenshot({path:'artifacts/onboarding-preferences.png',fullPage:true,animations:'disabled'});
  await welcome.locator('#setup-next').click(); // Channels
  await welcome.locator('#blockRaids').check();
  await welcome.locator('#setup-next').click(); // Alerts & sync
  assert.equal(await welcome.locator('#export-settings').count(), 0, 'setup leaves export and import to settings');
  await welcome.setViewportSize({ width: 390, height: 844 });
  for (let i=0;i<9;i++) {
    assert.equal(await welcome.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `setup step ${9 - i} fits a phone`);
    await welcome.locator('#setup-back').click();
  }
  for (let i=0;i<10;i++) await welcome.locator('#setup-next').click(); // Review
  await welcome.screenshot({path:'artifacts/onboarding-review-mobile.png',fullPage:true,animations:'disabled'});
  assert.equal(await welcome.locator('#setup-review dt').count(), SETUP_KEYS.length);
  assert.ok((await welcome.locator('#setup-review').innerText()).includes('Strikethrough'));
  assert.equal(await worker.evaluate(async () => (await chrome.storage.local.get('settings')).settings.mode), 'adaptive', 'Draft must not save before Finish');
  await welcome.locator('#setup-back').click();
  assert.ok(await welcome.locator('#hidePrime').isChecked());
  await welcome.locator('#setup-next').click();
  await welcome.locator('#setup-next').click();
  await welcome.locator('#setup-done').waitFor();
  const completed = await worker.evaluate(async () => chrome.storage.local.get(['settings', 'onboarding']));
  assert.ok(completed.onboarding.completedAt); assert.equal(completed.onboarding.version, 2);
  for (const [key,value] of Object.entries({mode:'swap',autoClaim:false,showIndicator:false,experimentalHome:true,autoTheatre:true,preferredQuality:'720',chatOnLeft:true,deletedStyle:'strikethrough',chatHideWords:'spoiler',sidebarHover:true,hideStories:false,showUptime:true,hideTurbo:true,hidePrime:true,blockRaids:true})) assert.equal(completed.settings[key], value, key);
  const setupHome = await worker.evaluate(async () => (await chrome.storage.local.get('home')).home);
  assert.equal(setupHome.tiles, 6); assert.equal(setupHome.sections.drops, false);
  await worker.evaluate(async () => chrome.storage.local.remove('home'));
  await welcome.close();
  await worker.evaluate(async defaults => chrome.storage.local.set({settings:{...defaults,autoClaim:true}}), DEFAULTS);
  results.push('Seven-step onboarding exposes every preference, preserves drafts across Back, reviews and saves every section, and fits narrow screens.');

  const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1920x1080,FRAME-RATE=60,CODECS="avc1.64002A,mp4a.40.2"\nhttps://video-edge.ttvnw.net/1080.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=700000,RESOLUTION=640x360,FRAME-RATE=30,CODECS="avc1.64001f,mp4a.40.2"\nhttps://video-edge.ttvnw.net/360.m3u8';
  const ad = '#EXTM3U\n#EXT-X-DATERANGE:ID="stitched-ad",X-TV-TWITCH-AD-POD-POSITION="MIDROLL"\n#EXTINF:2.0,ad\nhttps://video-edge.ttvnw.net/ad.ts';
  const clean = '#EXTM3U\n#EXTINF:2.0,live\nhttps://video-edge.ttvnw.net/live.ts';
  const hoursAgo = hours => new Date(Date.now() - hours * 3600000).toISOString();
  const homeUser = (login, viewers, game, hours, title) => ({ login, displayName: login[0].toUpperCase() + login.slice(1), profileImageURL: `https://static-cdn.jtvnw.net/user/${login}.png`, stream: { title, createdAt: hoursAgo(hours), viewersCount: viewers, previewImageURL: `https://static-cdn.jtvnw.net/previews-ttv/live_user_${login}-640x360.jpg`, game: { displayName: game, name: game } } });
  const homeFixture = op => {
    if (op.operationName === 'StreamshadeHomeFollowed') return { data: { currentUser: { login: 'viewer', followedLiveUsers: { edges: [homeUser('alpha', 5200, 'Ironvale', 2, 'Any% attempts'), homeUser('beta', 300, 'Neon Drift', 1, 'Time trials'), homeUser('gamma', 80, 'Starfall Tactics', 3, 'Blind run, part 6'), homeUser('delta', 900, 'Music', 0.2, 'Late night jazz'), homeUser('epsilon', 50, 'Cozy Acres', 4, 'Harvest day 41'), homeUser('eta', 20, 'Ironvale', 6, 'Hardcore run')].map(node => ({ node })) } } } };
    if (op.operationName === 'StreamshadeHomeFavourites') return { data: { users: op.variables.logins.map(login => login === 'gamma' ? homeUser('gamma', 80, 'Starfall Tactics', 3, 'Blind run, part 6') : { login, displayName: 'Zed', profileImageURL: '', stream: null, lastBroadcast: { startedAt: hoursAgo(9) } }) } };
    if (op.operationName === 'StreamshadeHomeDrops') return { data: { currentUser: { dropCampaigns: [{ id: 'c1', name: 'Season 4 Ember Cloak', status: 'ACTIVE', endAt: new Date(Date.now() + 3 * 86400000).toISOString(), game: { displayName: 'Ironvale', name: 'Ironvale' } }, { id: 'old', name: 'Expired', status: 'EXPIRED', endAt: hoursAgo(5), game: { displayName: 'Old', name: 'Old' } }] } } };
    if (op.operationName === 'StreamshadeHomeInventory') return { data: { currentUser: { inventory: { dropCampaignsInProgress: [{ id: 'c1', timeBasedDrops: [{ requiredMinutesWatched: 120, self: { currentMinutesWatched: 60 } }, { requiredMinutesWatched: 120, self: { currentMinutesWatched: 0 } }] }] } } } };
    if (op.operationName === 'StreamshadeHomeDropStreams') return { data: { game: { streams: { edges: [
      { node: { title: 'Biggest stream', createdAt: hoursAgo(2), viewersCount: 40000, previewImageURL: '', broadcaster: { login: 'bigshow', displayName: 'BigShow', profileImageURL: '' }, freeformTags: [] } },
      { node: { title: 'Any% attempts', createdAt: hoursAgo(2), viewersCount: 5200, previewImageURL: '', broadcaster: { login: 'alpha', displayName: 'Alpha', profileImageURL: '' }, freeformTags: [] } },
      { node: { title: 'Drops all day', createdAt: hoursAgo(3), viewersCount: 10, previewImageURL: '', broadcaster: { login: 'ironvaleradio', displayName: 'IronvaleRadio', profileImageURL: '' }, freeformTags: [{ name: '247' }] } }
    ] } } } };
    if (op.operationName === 'StreamshadeHomeCategories') return { data: { games: { edges: [['Just Chatting', 'just-chatting', 300000], ['Ironvale', 'ironvale', 120000], ['Neon Drift', 'neon-drift', 50000]].map(([displayName, slug, viewersCount]) => ({ node: { name: displayName, slug, displayName, viewersCount, boxArtURL: `https://static-cdn.jtvnw.net/ttv-boxart/${slug}-144x192.jpg` } })) } } };
    // Like real Twitch, follows has no schedule field; reading schedules by login works.
    if (op.operationName === 'StreamshadeHomeSchedule' && /follows/.test(op.query)) return { errors: [{ message: 'Cannot query field "channel" on type "User".' }] };
    if (op.operationName === 'StreamshadeHomeSchedule' && !/nextSegment/.test(op.query)) return { errors: [{ message: 'Unknown argument "startingAt".' }] };
    if (op.operationName === 'StreamshadeHomeFollows') return { data: { currentUser: { follows: { edges: ['zed', 'theta', 'iota', 'kappa'].map(login => ({ node: { login } })) } } } };
    if (op.operationName === 'StreamshadeFollowedGames' && /nodes/.test(op.query) && /type: ALL/.test(op.query)) return { data: { currentUser: { followedGames: { nodes: [['Cozy Acres', 'cozy-acres', 0], ['Ironvale', 'ironvale', 120000], ['Neon Drift', 'neon-drift', 50000]].map(([displayName, slug, viewersCount]) => ({ name: displayName, slug, displayName, viewersCount, boxArtURL: `https://static-cdn.jtvnw.net/ttv-boxart/${slug}-144x192.jpg` })) } } } };
    if (op.operationName === 'StreamshadeHomeSchedule') return { data: { users: op.variables.logins && [
      { login: 'zed', displayName: 'Zed', profileImageURL: '', channel: { schedule: { nextSegment: { startAt: new Date(Date.now() + 2 * 3600000).toISOString(), title: 'Morning run', categories: [{ displayName: 'Ironvale' }] } } } },
      { login: 'theta', displayName: 'Theta', profileImageURL: '', channel: { schedule: { nextSegment: { startAt: new Date(Date.now() + 40 * 60000).toISOString(), title: 'Ranked', categories: [] } } } },
      { login: 'iota', displayName: 'Iota', profileImageURL: '', channel: { schedule: { nextSegment: { startAt: new Date(Date.now() + 5 * 86400000).toISOString(), title: 'Too far', categories: [] } } } },
      { login: 'alpha', displayName: 'Alpha', profileImageURL: '', channel: { schedule: { nextSegment: { startAt: new Date(Date.now() + 3600000).toISOString(), title: 'Already live', categories: [] } } } },
      { login: 'kappa', displayName: 'Kappa', profileImageURL: '', channel: { schedule: null } }
    ].filter(user => op.variables.logins.includes(user.login)) } };
    return { errors: [{ message: 'unknown' }] };
  };
  let isAd = true;
  let tokenTypes = [];
  const sortRequests = [];
  let otherGql = 0;
  let playlistCounts = new Map();
  const dropRequests = [];
  const dropDone = Date.now() - 3600000, dropEnd = new Date(Date.now() + 86400000).toISOString();
  function dropsRoute(route, body) {
    const request = route.request();
    dropRequests.push({ op: body.operationName, auth: request.headers()['authorization'] || null, integrity: request.headers()['client-integrity'] || null, id: body.variables?.input?.dropInstanceID || null });
    const reply = data => route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(data) });
    if (body.operationName === 'PageWarmup') return reply({ data: {} });
    if (body.operationName === 'DropsPage_ClaimDropRewards') return reply({ data: { claimDropRewards: { status: 'ELIGIBLE_FOR_ALL' } } });
    const drop = (id, need, have, extra = {}) => ({ id, name: id, startAt: new Date(dropDone).toISOString(), endAt: dropEnd, requiredMinutesWatched: need, benefitEdges: [{ benefit: { name: `Reward ${id}` } }], self: { dropInstanceID: have >= need ? `42#camp#${id}` : null, isClaimed: false, currentMinutesWatched: have, hasPreconditionsMet: true, ...extra } });
    return reply({ data: { currentUser: { id: '42', inventory: { dropCampaignsInProgress: [{ id: 'camp', name: 'Fixture campaign', endAt: dropEnd, game: { id: '1', displayName: 'Fixture Game' }, timeBasedDrops: [drop('earned', 15, 15), drop('claimed', 15, 15, { isClaimed: true }), drop('watching', 60, 20), drop('locked', 15, 15, { hasPreconditionsMet: false })] }] } } } });
  }
  await context.route('https://gql.twitch.tv/gql', async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } });
    const body = route.request().postDataJSON();
    if (Array.isArray(body) && /^Streamshade(Home|FollowedGames)/.test(body[0]?.operationName || '')) return route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body.map(homeFixture)) });
    if (Array.isArray(body)) return route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body.map(() => ({ data: { user: { stream: { createdAt: new Date(Date.now() - 3661000).toISOString() } } } }))) });
    if (typeof body.query === 'string' && body.query.startsWith('query StreamshadeSort')) {
      sortRequests.push(body.variables);
      const edges = Array.from({ length: 3 }, (_, i) => ({ cursor: `c${i}`, node: { id: String(i), title: `Small stream ${i}`, viewersCount: i, createdAt: new Date(Date.now() - 600000).toISOString(), previewImageURL: 'https://static-cdn.jtvnw.net/previews-ttv/fixture.jpg', broadcaster: { login: i === 1 ? 'hidden_one' : `small_${i}`, displayName: `Small${i}`, profileImageURL: '' } } }));
      return route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ data: { game: { streams: { edges, pageInfo: { hasNextPage: false } } } } }) });
    }
    if (body.operationName === 'StreamshadeDrops' || body.operationName === 'DropsPage_ClaimDropRewards' || body.operationName === 'PageWarmup') return dropsRoute(route, body);
    if (body.query?.includes('StreamshadePreview')) return route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ data: { user: { displayName: 'Alpha', stream: { title: 'Fixture title', createdAt: new Date(Date.now() - 3720000).toISOString(), viewersCount: 1200, game: { displayName: 'Chess' } } } } }) });
    // Token requests carry a player type; the recording fallback's video lookup (by login) does not.
    if (body.variables?.playerType) tokenTypes.push(body.variables.playerType); else otherGql++;
    await route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ data: { streamPlaybackAccessToken: { signature: 'fixture', value: 'fixture' } } }) });
  });
  // Backup masters (requested with a token signature) point at their own variant URLs, as Twitch's do.
  await context.route('https://usher.ttvnw.net/**', route => route.fulfill({ contentType: 'application/vnd.apple.mpegurl', headers: { 'Access-Control-Allow-Origin': '*' }, body: route.request().url().includes('sig=') ? master.replaceAll('video-edge', 'backup-edge') : master }));
  await context.route('https://backup-edge.ttvnw.net/**', route => route.fulfill({ contentType: 'application/vnd.apple.mpegurl', headers: { 'Access-Control-Allow-Origin': '*' }, body: clean }));
  await context.route('https://video-edge.ttvnw.net/**', route => {
    const url = route.request().url();
    playlistCounts.set(url, (playlistCounts.get(url) || 0) + 1);
    // Twitch's primary 1080 stream carries the ad; backups are always clean.
    return route.fulfill({ contentType: 'application/vnd.apple.mpegurl', headers: { 'Access-Control-Allow-Origin': '*' }, body: isAd && url.endsWith('/1080.m3u8') ? ad : clean });
  });
  await context.route('https://www.twitch.tv/streamshade_fixture', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><div class="video-player" style="position:relative;width:800px;height:450px"><video></video></div><div data-test-selector="community-points-summary"><button id="bonus"><span data-test-selector="claimable-bonus__icon">Claim bonus</span></button></div><button id="reward">Spend points</button></body></html>' }));
  const twitch = await context.newPage();
  twitch.on('pageerror', error => errors.push(error.message));
  await twitch.goto('https://www.twitch.tv/streamshade_fixture');
  await twitch.evaluate(() => {
    window.rewardClicks = 0;
    document.querySelector('#reward').addEventListener('click', () => window.rewardClicks++);
    document.querySelector('#bonus').addEventListener('click', event => event.currentTarget.remove());
  });
  await twitch.waitForFunction(() => window.StreamshadeEnabled === true);
  assert.equal(await twitch.evaluate(() => window.StreamshadeMode), 'adaptive');
  await twitch.waitForFunction(() => !document.querySelector('#bonus'));
  await new Promise(resolve => setTimeout(resolve, 1200));
  assert.equal((await worker.evaluate(async () => (await chrome.storage.local.get('stats')).stats)).claims, 1);
  assert.equal(await twitch.evaluate(() => window.rewardClicks), 0);
  results.push('Bonus claiming clicks the bonus once, records removal, and never clicks a reward.');

  async function runPlayer() {
    return twitch.evaluate(() => new Promise((resolve, reject) => {
      const blob = new Blob([`self.addEventListener('message', async event => {
        if (event.data !== 'play') return;
        try {
          await fetch('https://usher.ttvnw.net/api/channel/hls/tester.m3u8?original=1');
          const response = await fetch('https://video-edge.ttvnw.net/1080.m3u8');
          self.postMessage({fixture: true, text: await response.text()});
        } catch (error) { self.postMessage({fixture: true, error: error.message}); }
      });`], { type: 'text/javascript' });
      const original = URL.createObjectURL(blob);
      const player = new Worker(original);
      const timeout = setTimeout(() => { player.terminate(); reject(new Error('Worker fixture timed out')); }, 25000);
      player.addEventListener('message', event => {
        if (!event.data?.fixture) return;
        clearTimeout(timeout); player.terminate(); URL.revokeObjectURL(original);
        event.data.error ? reject(new Error(event.data.error)) : resolve(event.data.text);
      });
      player.addEventListener('error', error => { clearTimeout(timeout); reject(new Error(error.message)); });
      player.postMessage('play');
    }));
  }
  // Stand in for Twitch, which saves the element's mute to localStorage on every change.
  await twitch.evaluate(() => {
    localStorage.setItem('video-muted', '{"default":false}');
    window.muteChanges = 0;
    document.addEventListener('volumechange', event => { window.muteChanges++; localStorage.setItem('video-muted', JSON.stringify({ default: event.target.muted })); }, true);
  });
  assert.equal(await runPlayer(), clean);
  await new Promise(resolve => setTimeout(resolve, 1500));
  assert.deepEqual(await twitch.evaluate(() => [document.querySelector('video').muted, window.muteChanges, localStorage.getItem('video-muted')]), [false, 0, '{"default":false}']);
  assert.match(tokenTypes[0], /^site(-PS4)?$/, `Observed token attempts: ${JSON.stringify(tokenTypes)}`);
  results.push('Actual MAIN-world hook wraps a classic blob Worker; an ad fixture becomes clean HLS through mocked Twitch token/CDN requests.');
  results.push('A break that a clean backup replaces never touches the sound.');

  await worker.evaluate(async () => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, mode: 'mute' } }); });
  await twitch.waitForFunction(() => window.StreamshadeMode === 'mute');
  playlistCounts.clear(); tokenTypes = []; otherGql = 0;
  assert.equal(await runPlayer(), ad);
  assert.equal(tokenTypes.length + otherGql, 0);
  await twitch.waitForFunction(() => document.querySelector('video').muted);
  // Twitch's saved mute is put back while Streamshade holds the mute, so a player reload can't adopt it.
  await twitch.waitForFunction(() => localStorage.getItem('video-muted') === '{"default":false}');
  // The player is rebuilt mid-ad with a fresh, unmuted element: the mute follows it.
  await twitch.evaluate(() => { const old = document.querySelector('.video-player video'); window.oldVideo = old; old.replaceWith(document.createElement('video')); });
  await twitch.waitForFunction(() => document.querySelector('.video-player video').muted);
  isAd = false; playlistCounts.clear();
  assert.equal(await runPlayer(), clean);
  await twitch.waitForFunction(() => !document.querySelector('.video-player video').muted);
  assert.equal(await twitch.evaluate(() => localStorage.getItem('video-muted')), '{"default":false}');
  results.push('Mute mode preserves ad playback, skips backup tokens, follows a rebuilt player, and restores audio and Twitch\'s saved mute when the break ends.');

  // Appearance fixtures use representative Twitch targets, without relying on
  // live accounts or modifying a real channel's chat.
  await twitch.evaluate(() => {
    const host = document.createElement('div'); host.id = 'appearance-fixture';
    host.innerHTML = `<a href="/tester" data-a-target="preview-card-image-link" style="display:block;position:relative;width:250px;height:140px">Stream card</a><nav class="top-nav"><div class="top-nav__menu"><div></div><div></div><div><div id="nav-row"><div id="shouts-wrap"><div><button aria-label="Shouts" id="shouts"><svg><path d="m13 17 9 5V2l-9 5H4a2 2 0 0 0-2 2v6"/></svg></button></div></div><div id="user-item"><button data-a-target="user-menu-toggle">Me</button></div></div></div></div><button data-a-target="top-nav-get-bits-button">Get Bits</button><div class="top-nav__prime">Prime crown</div><a href="/turbo">Try Turbo 1 month</a><button id="turbo-trial"><span>Try 1-Month Ad-Free</span></button><button id="inbox">Inbox</button></nav><p id="chat-turbo-mention">Try 1-Month Ad-Free</p>
    <div class="side-nav side-nav--collapsed" style="width:50px;position:relative;z-index:10;background:#fff"><button data-a-target="side-nav-expand-button">Expand</button><div class="side-nav-section" id="followed"><h3>Followed Channels</h3><div id="followed-list"><div><div class="side-nav-card"><a class="side-nav-card__link" href="/alpha"><div class="side-nav-card__avatar"><img src="https://static-cdn.jtvnw.net/jtv_user_pictures/alpha.png" alt=""></div><div data-a-target="side-nav-card-metadata"><div class="side-nav-card__title"><p data-a-target="side-nav-title" title="Alpha">Alpha</p></div><div class="side-nav-card__metadata"><p title="Chess">Chess</p></div></div><div class="side-nav-card__live-status" data-a-target="side-nav-live-status"><div><div class="tw-channel-status-indicator" style="width:8px;height:8px;background:red;border-radius:50%"></div><p>Live</p><div><span aria-hidden="true">1.2K</span><p>1.2K viewers</p></div></div></div></a></div></div><div><div class="side-nav-card"><a class="side-nav-card__link" href="/vegas"><div class="side-nav-card__avatar"><img src="https://static-cdn.jtvnw.net/jtv_user_pictures/vegas.png" alt=""></div><div data-a-target="side-nav-card-metadata"><div class="side-nav-card__title"><p data-a-target="side-nav-title" title="vegas">vegas</p></div><div class="side-nav-card__metadata"><p title="Marvel Rivals">Marvel Rivals</p></div><div class="side-nav-card-promoted-bottom"><p>Sponsored</p></div></div><div class="side-nav-card__live-status" data-a-target="side-nav-live-status"><div><div class="tw-channel-status-indicator" style="width:8px;height:8px;background:red;border-radius:50%"></div><p>Live</p><div><span aria-hidden="true">1.2K</span><p>1.2K viewers</p></div></div></div></a></div></div><div><div class="side-nav-card"><a class="side-nav-card__link" href="/valk"><div class="side-nav-card__avatar"><img src="https://static-cdn.jtvnw.net/jtv_user_pictures/valk.png" alt=""></div><div data-a-target="side-nav-card-metadata"><div class="side-nav-card__title"><p data-a-target="side-nav-title" title="Valkyrae">Valkyrae</p></div><div class="side-nav-card__metadata"><p title="Hype Train • Level 8">Hype Train • Level 8</p></div></div><div class="side-nav-card__live-status" data-a-target="side-nav-live-status"><div><div class="tw-channel-status-indicator" style="width:8px;height:8px;background:red;border-radius:50%"></div><p>Live</p><div><span aria-hidden="true">1.2K</span><p>1.2K viewers</p></div></div></div></a></div></div></div><div class="side-nav-show-more-toggle__button"><button data-a-target="side-nav-show-more-button">Show More</button></div></div><div class="side-nav-section" id="suggested"><h3>Suggested Channels</h3></div><div class="side-nav-section" id="viewers"><h3>Viewers Also Watch</h3></div><div class="side-nav-section" id="categories"><h3>Recommended Categories</h3></div><div data-a-target="stories-section" id="stories">Stories</div></div>
    <div class="chat-scrollable-area"><div class="chat-scrollable-area__message-container"><div class="chat-line__message" data-id="msg-one"><span class="text-fragment">Before moderation</span></div><div class="chat-line__message"><span class="text-fragment">Second message</span></div></div></div>
    <div class="channel-root__right-column" style="position:fixed;right:0;width:340px;height:200px"><div class="chat-shell"><div id="turbo-chat-banner"><div><button><div style="background-image:url(https://static.twitchcdn.net/assets/turbo-ads-upsell-background.svg)"><p>Go Ad-Free on Every Stream with Turbo</p></div></button></div></div><div class="stream-chat"><div class="stream-chat-header" id="chat-header">Stream Chat</div><section class="chat-room"><div class="community-highlight-stack__card" id="bonus-card">Bonus Round - Level 9 4 rewards unlocked</div><div class="community-highlight-stack__card" id="poll-card">Poll: best map?</div><div class="community-highlight-stack__card" id="shoutout-card">Shoutout Follow Tester to be notified when they are live!</div><div class="user-notice-line" id="gift-notice">Someone is gifting 5 Tier 1 Subs</div><div class="user-notice-line" id="sub-notice">Someone subscribed for 3 months</div></section></div></div></div><div class="channel-root__main">Player column</div><div class="twilight-main"></div>`;
    document.body.append(host);
    host.querySelector('.side-nav').addEventListener('click', event => {
      const button = event.target.closest('[data-a-target="side-nav-expand-button"], [data-a-target="side-nav-collapse-button"]'); if (!button) return;
      const nav = host.querySelector('.side-nav');
      const collapsed = nav.classList.toggle('side-nav--collapsed');
      nav.classList.toggle('side-nav--expanded', !collapsed);
      button.dataset.aTarget = collapsed ? 'side-nav-expand-button' : 'side-nav-collapse-button';
      nav.style.width = collapsed ? '50px' : '240px';
    });
    let more = 0;
    host.querySelector('[data-a-target="side-nav-show-more-button"]').addEventListener('click', () => {
      more++;
      host.querySelector('#followed-list').insertAdjacentHTML('beforeend', `<div><div class="side-nav-card"><a class="side-nav-card__link" href="/extra${more}"><div data-a-target="side-nav-card-metadata"><p data-a-target="side-nav-title" title="Extra ${more}">Extra ${more}</p></div><div data-a-target="side-nav-live-status"><div class="tw-channel-status-indicator" style="width:8px;height:8px;background:red;border-radius:50%"></div><div><span aria-hidden="true">10</span></div></div></a></div></div>`);
      if (more === 3) host.querySelector('.side-nav-show-more-toggle__button').remove();
    });
  });
  await worker.evaluate(async () => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, hideBits: true, hidePrime: true, hideTurbo: true, sidebarHover: true, showUptime: true, chatOnLeft: true, deletedStyle: 'dimmed' } }); });
  await twitch.waitForFunction(() => document.documentElement.classList.contains('ss-hideBits'));
  for (const selector of ['[data-a-target="top-nav-get-bits-button"]', '.top-nav__prime', '.top-nav a[href="/turbo"]', '#suggested', '#viewers', '#categories', '#stories']) assert.ok(await twitch.locator(selector).isHidden(), `${selector} should be hidden`);
  assert.ok(await twitch.locator('#followed').isVisible());
  await twitch.waitForFunction(() => getComputedStyle(document.querySelector('#turbo-trial')).display === 'none');
  assert.ok(await twitch.locator('#inbox').isVisible()); assert.ok(await twitch.locator('#chat-turbo-mention').isVisible());
  await twitch.evaluate(() => { const button=document.createElement('button'); button.id='turbo-trial-dynamic'; button.setAttribute('aria-label','Turbo'); button.textContent='Try 1-Month Ad-Free'; document.querySelector('.top-nav').append(button); });
  await twitch.waitForFunction(() => getComputedStyle(document.querySelector('#turbo-trial-dynamic')).display === 'none');
  results.push('Screenshot-style and dynamically added Turbo trial buttons hide without hiding inbox controls or chat text.');
  await twitch.locator('.side-nav').dispatchEvent('pointerenter');
  await twitch.waitForFunction(() => document.querySelector('.side-nav').classList.contains('side-nav--expanded'));
  await twitch.locator('.side-nav').dispatchEvent('pointerleave');
  await twitch.waitForFunction(() => document.querySelector('.side-nav').classList.contains('side-nav--collapsed'));
  assert.equal(await twitch.locator('.channel-root__right-column').evaluate(node => getComputedStyle(node).left), '0px');
  await twitch.waitForFunction(() => document.querySelector('.ss-uptime')?.textContent.startsWith('LIVE 1:01:'), { timeout: 15000 });
  results.push('Bits, Prime, Turbo and selected recommendation sections hide while followed channels remain; hover opens/closes the sidebar; chat moves left; uptime uses a mocked Twitch start time.');
  // Turbo banner above chat, Shouts, hype/gift cards and notices, sponsored channels.
  await twitch.waitForFunction(() => getComputedStyle(document.querySelector('#turbo-chat-banner')).display === 'none');
  assert.ok(await twitch.locator('#chat-header').isVisible());
  assert.ok(await twitch.locator('#poll-card').isVisible());
  assert.ok(await twitch.locator('#bonus-card').isVisible(), 'hype cards stay until the option is on');
  assert.ok(await twitch.locator('#shouts').isVisible());
  await twitch.waitForFunction(() => getComputedStyle(document.querySelector('[href="/vegas"]').closest('.side-nav-card').parentElement).display === 'none');
  await twitch.waitForFunction(() => document.querySelector('.top-nav__menu .ss-farmer-link')?.href === 'https://camwooloo.com/projects/twitch-farmer');
  assert.equal(await twitch.evaluate(() => document.querySelector('#nav-row').firstElementChild.className), 'ss-farmer-link');
  await worker.evaluate(async () => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, chatOnLeft: false, hideShoutouts: true, hideHypeTrains: true, hideViewerCounts: true, showAllFollowed: true, sidebarHover: false } }); });
  await twitch.waitForFunction(() => document.documentElement.classList.contains('ss-hideHypeTrains'));
  for (const selector of ['#bonus-card', '#shoutout-card', '#gift-notice', '#shouts-wrap']) await twitch.waitForFunction(selector => getComputedStyle(document.querySelector(selector)).display === 'none', selector);
  for (const selector of ['#poll-card', '#sub-notice', '#user-item', '#chat-header']) assert.ok(await twitch.locator(selector).isVisible(), `${selector} should stay visible`);
  const hypeMeta = twitch.locator('[href="/valk"] .side-nav-card__metadata');
  await twitch.waitForFunction(() => document.querySelector('[href="/valk"] .side-nav-card__metadata').hasAttribute('data-streamshade-hype'));
  assert.ok(await hypeMeta.locator('p').isHidden());
  results.push('Turbo banner above chat, Shouts, hype/gift/Bonus Round cards, gift notices and sponsored sidebar channels hide; polls, sub notices and chat stay; farm button opens Twitch Farmer.');
  // Expand the sidebar for followed-channel features.
  await twitch.locator('[data-a-target="side-nav-expand-button"]').click();
  await twitch.waitForFunction(() => document.querySelectorAll('#followed-list .side-nav-card').length === 6, null, { timeout: 8000 });
  assert.ok(await twitch.locator('.side-nav-show-more-toggle__button').count() === 0);
  assert.ok(await twitch.locator('[href="/alpha"] .tw-channel-status-indicator').isVisible());
  assert.ok(await twitch.locator('[href="/alpha"] [data-a-target="side-nav-live-status"] span[aria-hidden]').isHidden());
  results.push('Show all keeps pressing Show More until every followed channel is loaded; viewer counts collapse to the live dot.');
  await twitch.locator('[href="/alpha"]').hover();
  const star = twitch.locator('[href="/alpha"] .ss-fav-star');
  await star.waitFor({ state: 'visible' });
  assert.ok(await twitch.locator('[href="/alpha"] .tw-channel-status-indicator').isHidden(), 'star replaces the live dot on hover');
  const urlBefore = twitch.url();
  await star.click();
  await twitch.waitForFunction(() => document.querySelector('.ss-fav-section .ss-fav-card[data-login="alpha"]'));
  assert.equal(twitch.url(), urlBefore, 'clicking the star must not follow the channel link');
  assert.equal(await twitch.evaluate(() => document.querySelector('.ss-fav-section').nextElementSibling.id), 'followed');
  assert.equal(await twitch.locator('.ss-fav-section .ss-fav-name').textContent(), 'Alpha');
  assert.ok(await twitch.locator('[href="/alpha"].side-nav-card__link').isHidden(), 'favourite leaves the followed list');
  assert.deepEqual(await worker.evaluate(async () => (await chrome.storage.local.get('favourites')).favourites.map(item => item.login)), ['alpha']);
  await twitch.locator('.ss-fav-card[data-login="alpha"]').hover();
  await twitch.locator('.ss-fav-card[data-login="alpha"] .ss-fav-star').click();
  await twitch.waitForFunction(() => !document.querySelector('.ss-fav-section'));
  assert.ok(await twitch.locator('[href="/alpha"].side-nav-card__link').isVisible());
  results.push('Hovering a channel swaps its live dot for a star; starring pins it in a Favourite Channels section at the top without opening the channel, and unstarring returns it.');
  // Followed categories arrive from page-data.js; post its reply directly.
  await twitch.evaluate(() => window.postMessage({ source: 'streamshade:followed-games', games: [{ name: 'Chess', slug: 'chess', viewers: 52000, art: 'https://static-cdn.jtvnw.net/ttv-boxart/chess.jpg' }, { name: 'Quiet Game', slug: 'quiet-game', viewers: 0, art: '' }, { name: 'Bad', slug: '../x', viewers: 1, art: '' }] }, location.origin));
  await twitch.waitForFunction(() => document.querySelectorAll('.ss-cat-section .ss-cat-card').length === 2);
  assert.equal(await twitch.evaluate(() => document.querySelector('.ss-cat-section').parentElement.lastElementChild.classList.contains('ss-cat-section')), true, 'categories default to the bottom');
  assert.equal(await twitch.locator('.ss-cat-card').first().getAttribute('href'), '/directory/category/chess');
  assert.equal(await twitch.locator('.ss-cat-card').first().locator('.ss-fav-meta').textContent(), 'Live', 'Hide viewer counts covers followed categories');
  await worker.evaluate(async () => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, hideViewerCounts: false } }); });
  await twitch.waitForFunction(() => document.querySelector('.ss-cat-card .ss-fav-meta')?.textContent === '52K watching');
  await worker.evaluate(async () => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, hideViewerCounts: true } }); });
  await worker.evaluate(async () => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, followedCategories: 'top' } }); });
  await twitch.waitForFunction(() => document.querySelector('.ss-cat-section')?.nextElementSibling?.id === 'followed');
  await worker.evaluate(async () => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, followedCategories: 'off' } }); });
  await twitch.waitForFunction(() => !document.querySelector('.ss-cat-section'));
  results.push('Followed categories list in the sidebar at the bottom, the top or not at all, linking to each category and skipping malformed entries.');
  await twitch.mouse.move(600, 600);
  await twitch.locator('[href="/alpha"].side-nav-card__link').hover();
  await twitch.waitForFunction(() => document.querySelector('.ss-preview .ss-preview-meta')?.textContent === 'Alpha · Chess · Live for 1h 02m', null, { timeout: 5000 });
  assert.equal(await twitch.locator('.ss-preview .ss-preview-title').textContent(), 'Fixture title');
  assert.match(await twitch.locator('.ss-preview iframe').getAttribute('src'), /channel=alpha&.*muted=true/);
  await twitch.mouse.move(600, 600);
  await twitch.waitForFunction(() => !document.querySelector('.ss-preview'));
  results.push('Hovering a live sidebar channel shows a muted preview with its title, category and time live, and it goes away when the pointer leaves.');
  await twitch.evaluate(() => {
    const line = document.querySelector('[data-id="msg-one"]');
    line.innerHTML = '<span data-a-target="chat-deleted-message-placeholder">Message deleted</span>';
  });
  await twitch.waitForFunction(() => document.querySelector('.ss-deleted-copy')?.textContent === 'Before moderation');
  assert.equal(await twitch.locator('[data-id="msg-one"]').evaluate(node => getComputedStyle(node).opacity), '0.45');
  await worker.evaluate(async () => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, deletedStyle: 'strikethrough' } }); });
  await twitch.waitForFunction(() => getComputedStyle(document.querySelector('[data-id="msg-one"]')).textDecorationLine === 'line-through');
  results.push('Deleted text already received in the tab is retained and switches between dimmed and strikethrough styling.');

  await context.route('https://www.twitch.tv/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><div class="front-page-carousel"><video id="featured"></video></div><video id="ordinary"></video>' }));
  const home = await context.newPage();
  home.on('pageerror', error => errors.push(error.message));
  await home.goto('https://www.twitch.tv/');
  await home.waitForFunction(() => document.documentElement.classList.contains('ss-pauseFeatured'));
  const paused = await home.evaluate(async () => {
    let count = 0;
    const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 32;
    canvas.getContext('2d').fillRect(0, 0, 32, 32);
    const paint = setInterval(() => { canvas.getContext('2d').fillStyle = Math.random() > .5 ? 'red' : 'blue'; canvas.getContext('2d').fillRect(0, 0, 32, 32); }, 40);
    for (const video of document.querySelectorAll('video')) {
      video.muted = true;
      video.srcObject = canvas.captureStream(1);
      video.addEventListener('pause', () => { if (video.id === 'featured') count++; else count += 100; });
      await Promise.race([video.play().catch(() => {}), new Promise(resolve => setTimeout(resolve, 1500))]);
    }
    await new Promise(resolve => setTimeout(resolve, 50));
    await Promise.race([document.querySelector('#featured').play().catch(() => {}), new Promise(resolve => setTimeout(resolve, 1500))]);
    await new Promise(resolve => setTimeout(resolve, 100));
    clearInterval(paint);
    return count;
  });
  assert.equal(paused, 1, JSON.stringify(errors));
  await home.close();
  results.push('Front-page carousel autoplay is paused once per source; manual replay and ordinary videos are left alone.');

  // Experimental Watch wall home page.
  await context.route('https://static-cdn.jtvnw.net/**', route => { const hue = [...route.request().url()].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 360; route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="hsl(${hue} 45% 30%)"/><circle cx="200" cy="360" r="120" fill="hsl(${hue} 45% 45%)"/></svg>` }); });
  await context.unroute('https://www.twitch.tv/');
  await context.route('https://www.twitch.tv/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body style="margin:0;background:#0e0e10;color:#efeff1;font-family:system-ui"><div style="display:flex"><nav class="side-nav" style="width:240px"><div class="side-nav-section" id="followed"><h2>Followed Channels</h2><a class="side-nav-card__link" href="/beta">Beta</a><a class="side-nav-card__link" href="/alpha">Alpha</a><a class="side-nav-card__link" href="/eta">Eta</a></div></nav><main class="twilight-main" style="flex:1"><div class="root-scrollable__wrapper"><div class="front-page-carousel" id="carousel">Recommended carousel</div><div id="shelf">Live channels we think you’ll like</div></div></main></div></body></html>' }));
  await worker.evaluate(async defaults => chrome.storage.local.set({ settings: { ...defaults, experimentalHome: true, hideViewerCounts: true }, favourites: [{ login: 'gamma', name: 'Gamma', avatar: '' }, { login: 'zed', name: 'Zed', avatar: '' }] }), DEFAULTS);
  const wall = await context.newPage();
  wall.on('pageerror', error => errors.push(error.message));
  await wall.setViewportSize({ width: 1440, height: 1000 });
  await wall.goto('https://www.twitch.tv/');
  await wall.waitForFunction(() => document.querySelectorAll('#ss-home .ss-home-tile').length === 4 && document.querySelector('#ss-home .ss-home-drop'));
  assert.ok(await wall.locator('#carousel').isHidden(), 'recommended carousel is hidden');
  assert.ok(await wall.locator('#shelf').isHidden(), 'recommended shelves are hidden');
  // Favourites first, then sidebar order (re-sorts as soon as the sidebar section is recognised).
  await wall.waitForFunction(() => [...document.querySelectorAll('#ss-home .ss-home-tile')].map(tile => tile.dataset.login).join() === 'gamma,beta,alpha,eta');
  assert.equal(await wall.locator('#ss-home .ss-home-tile').first().locator('.ss-home-star').count(), 1);
  assert.deepEqual(await wall.$$eval('#ss-home .ss-home-section--also .ss-home-row a', rows => rows.map(row => row.dataset.login)), ['delta', 'epsilon'], 'channels outside the sidebar follow by viewers');
  assert.equal(await wall.locator('#ss-home .ss-home-count').count(), 0, 'viewer counts hidden when the sidebar hides them');
  assert.ok((await wall.locator('#ss-home .ss-home-row--offline').innerText()).includes('Zed'));
  assert.deepEqual(await wall.$$eval('#ss-home .ss-home-drop-channel', links => links.map(link => link.dataset.login)), ['ironvaleradio', 'alpha', 'bigshow'], '24/7 first, then followed');
  assert.equal(await wall.locator('#ss-home .ss-home-drop-channel').first().locator('.ss-home-badge').innerText(), '24/7');
  assert.equal(await wall.locator('#ss-home .ss-home-bar').getAttribute('aria-valuenow'), '25');
  assert.equal(await wall.locator('#ss-home .ss-home-drop').count(), 1, 'expired campaigns are left out');
  await wall.evaluate(() => document.fonts.ready);
  await wall.screenshot({ path: 'artifacts/home-wall.png', animations: 'disabled' });
  // A wide monitor: the home page is centred and fills the space.
  await wall.setViewportSize({ width: 2552, height: 1300 });
  const wide = await wall.evaluate(() => { const box = document.querySelector('#ss-home').getBoundingClientRect(); const outer = document.querySelector('#ss-home').parentElement.getBoundingClientRect(); return { left: box.left - outer.left, right: outer.right - box.right, width: box.width, outer: outer.width }; });
  assert.ok(Math.abs(wide.left - wide.right) <= 2 && wide.width >= wide.outer - 2, `home page fills the wide screen: ${JSON.stringify(wide)}`);
  await wall.screenshot({ path: 'artifacts/home-wide.png', animations: 'disabled' });
  await wall.setViewportSize({ width: 1440, height: 1000 });
  assert.deepEqual(await wall.$$eval('#ss-home .ss-home-section--categories .ss-home-category strong', nodes => nodes.map(node => node.textContent)), ['Just Chatting', 'Ironvale', 'Neon Drift']);
  assert.deepEqual(await wall.$$eval('#ss-home .ss-home-section--games .ss-home-category', nodes => nodes.map(node => node.querySelector('strong').textContent + ':' + node.querySelector('.ss-home-mono').textContent)), ['Ironvale:120K watching', 'Neon Drift:50K watching', 'Cozy Acres:Nobody live'], 'followed categories, most watched first, including ones nobody is streaming');
  results.push('Followed categories show on the home page, and the schedule falls back to reading schedules by channel when Twitch refuses the follows query.');
  assert.equal(await wall.locator('#ss-home .ss-home-section--categories .ss-home-category').first().getAttribute('href'), '/directory/category/just-chatting');
  assert.deepEqual(await wall.$$eval('#ss-home .ss-home-section--schedule .ss-home-row', rows => rows.map(row => row.querySelector('a').dataset.login)), ['theta', 'zed'], 'schedule: soonest first, within 36h, not already live');
  await wall.locator('#ss-home .ss-home-tab', { hasText: 'Just started' }).click();
  await wall.waitForFunction(() => [...document.querySelectorAll('#ss-home .ss-home-section--schedule .ss-home-row a')].map(a => a.dataset.login).join() === 'delta');
  results.push('Home page shows top categories by viewers, a schedule of followed channels going live soon, and a Just started filter.');
  // Watch together.
  await context.route(/^https:\/\/(player\.twitch\.tv\/|www\.twitch\.tv\/embed\/)/, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="background:#222"></body>' }));
  await wall.locator('#ss-home .ss-home-tile[data-login="gamma"]').hover();
  await wall.locator('#ss-home .ss-home-tile[data-login="gamma"] .ss-home-add').click();
  await wall.locator('#ss-home .ss-home-tile[data-login="beta"]').hover();
  await wall.locator('#ss-home .ss-home-tile[data-login="beta"] .ss-home-add').click();
  await wall.locator('#ss-home .ss-home-link--primary', { hasText: 'Watch together (2)' }).click();
  await wall.locator('#ss-together').waitFor();
  assert.deepEqual(await wall.$$eval('#ss-together .ss-together-player', frames => frames.map(frame => new URL(frame.src).searchParams.get('channel') + ':' + new URL(frame.src).searchParams.get('muted'))), ['gamma:false', 'beta:true'], 'only the first stream starts with sound');
  assert.match(await wall.locator('#ss-together .ss-together-chat').getAttribute('src'), /\/embed\/gamma\/chat/);
  await wall.screenshot({ path: 'artifacts/home-together.png', animations: 'disabled' });
  await wall.keyboard.press('Escape');
  await wall.waitForFunction(() => !document.querySelector('#ss-together'));
  results.push('Watch together opens picked channels side by side with one chat, only the first unmuted, and closes with Escape.');
  // Customise: tile count, layout and sections, saved per browser.
  await wall.locator('#ss-home .ss-home-link', { hasText: 'Customise' }).click();
  await wall.locator('.ss-cz-segment', { hasText: '2' }).click();
  await wall.waitForFunction(() => document.querySelectorAll('#ss-home .ss-home-section--wall .ss-home-tile').length === 2);
  await wall.locator('.ss-cz-layout', { hasText: 'Shelves' }).click();
  await wall.waitForFunction(() => document.querySelector('#ss-home .ss-home-body--shelves .ss-home-wall--small'));
  await wall.locator('.ss-cz-switch', { hasText: 'Top categories' }).click();
  await wall.waitForFunction(() => !document.querySelector('#ss-home .ss-home-section--categories'));
  assert.ok(await wall.locator('#carousel').isHidden());
  await wall.locator('.ss-cz-switch', { hasText: 'Twitch recommendations' }).click();
  await wall.waitForFunction(() => document.documentElement.classList.contains('ss-home-recs'));
  assert.ok(await wall.locator('#carousel').isVisible(), 'recommendations come back below when switched on');
  assert.ok(await wall.locator('#ss-home').isVisible());
  const savedHome = await worker.evaluate(async () => (await chrome.storage.local.get('home')).home);
  assert.equal(savedHome.tiles, 2); assert.equal(savedHome.layout, 'shelves'); assert.equal(savedHome.sections.categories, false); assert.equal(savedHome.sections.recommended, true);
  await wall.screenshot({ path: 'artifacts/home-customise.png', animations: 'disabled' });
  await wall.locator('.ss-cz button', { hasText: 'Reset to default' }).click();
  await wall.waitForFunction(() => document.querySelectorAll('#ss-home .ss-home-section--wall .ss-home-tile').length === 4 && !document.documentElement.classList.contains('ss-home-recs'));
  await wall.locator('.ss-cz-buttons .ss-home-link', { hasText: 'Done' }).click();
  await wall.waitForFunction(() => !document.querySelector('.ss-cz'));
  results.push('Customise switches layout and tile count, hides sections, brings Twitch recommendations back only when asked, saves the choice and resets to default.');
  await wall.locator('#ss-home .ss-home-tile[data-login="beta"] .ss-home-title').click();
  await wall.waitForFunction(() => location.pathname === '/beta');
  await wall.waitForFunction(() => !document.querySelector('#ss-home'));
  await wall.goBack();
  await wall.waitForFunction(() => document.querySelector('#ss-home .ss-home-tile'));
  await worker.evaluate(async () => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, experimentalHome: false } }); });
  await wall.waitForFunction(() => !document.querySelector('#ss-home') && !document.documentElement.classList.contains('ss-home-active'));
  assert.ok(await wall.locator('#carousel').isVisible());
  await wall.close();
  results.push('Experimental home page hides the recommended front page, puts live favourites on the wall then followed channels in sidebar order, lists offline favourites, ranks 24/7 drop channels first, navigates in-app, and restores Twitch when switched off.');
  const intro = await context.newPage();
  intro.on('pageerror', error => errors.push(error.message));
  await intro.goto(`chrome-extension://${id}/ui/home.html`);
  await intro.locator('.layout-cards label', { hasText: 'Compact' }).click();
  await intro.locator('#tiles').selectOption('6');
  await intro.locator('.pick-section', { hasText: 'Drops' }).locator('input').uncheck();
  assert.ok(!await intro.locator('.pick-section', { hasText: 'Twitch recommendations' }).locator('input').isChecked(), 'recommendations off by default');
  await intro.waitForFunction(() => document.querySelector('#toast').textContent.startsWith('Saved'));
  const pickedHome = await worker.evaluate(async () => (await chrome.storage.local.get('home')).home);
  assert.equal(pickedHome.layout, 'compact'); assert.equal(pickedHome.tiles, 6); assert.equal(pickedHome.sections.drops, false);
  await intro.locator('#turn-on').click();
  await intro.waitForFunction(() => document.querySelector('#status-title').textContent === 'The new home page is on');
  assert.equal(await worker.evaluate(async () => (await chrome.storage.local.get('settings')).settings.experimentalHome), true);
  await intro.evaluate(() => document.fonts.ready);
  await intro.screenshot({ path: 'artifacts/home-intro.png', fullPage: true, animations: 'disabled' });
  await intro.locator('#turn-off').click();
  await intro.waitForFunction(() => document.querySelector('#status-title').textContent === 'The new home page is off');
  await intro.close();
  results.push('New home page onboarding lets you pick a layout, tile count and sections, and turns the experimental home page on and off.');
  // Quality-of-life helpers: chat filters, player buttons, hidden browse cards and preferred quality.
  await worker.evaluate(async () => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, preferredQuality: 'source', chatHideWords: 'spoiler', chatHideUsers: 'pest', hideBotMessages: true, chatHighlightWords: 'giveaway', chatTimestamps: true, hiddenChannels: 'hidden_one', hiddenCategories: 'Slots', screenshotButton: true, pipButton: true, sleepTimer: true, liveRewind: true } }); });
  await context.route('https://www.twitch.tv/qol_fixture', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html class="tw-root--theme-dark"><body><div data-a-target="video-player" style="position:relative;width:640px;height:360px"><video id="v" muted></video><div class="player-controls__right-control-group"><button data-a-target="player-theatre-mode-button" aria-label="Theatre Mode (alt+t)">T</button></div></div>
    <div class="chat-scrollable-area__message-container">
      <div class="chat-line__message" id="c1"><span data-a-user="friend"><span class="chat-author__display-name" style="color: rgb(20, 20, 60)">friend</span></span><span class="text-fragment">hello there</span></div>
      <div class="chat-line__message" id="c2"><span data-a-user="friend"></span><span class="text-fragment">big SPOILER ahead</span></div>
      <div class="chat-line__message" id="c3"><span data-a-user="pest"></span><span class="text-fragment">hi</span></div>
      <div class="chat-line__message" id="c4"><span data-a-user="nightbot"></span><span class="text-fragment">!commands</span></div>
      <div class="chat-line__message" id="c5"><span data-a-user="friend"></span><span class="text-fragment">giveaway soon</span></div>
    </div></body></html>` }));
  const qol = await context.newPage();
  qol.on('pageerror', error => errors.push(error.message));
  await qol.goto('https://www.twitch.tv/qol_fixture');
  await qol.waitForFunction(() => document.querySelector('#c2').classList.contains('ss-chat-hidden'));
  assert.deepEqual(await qol.evaluate(() => ['c1', 'c2', 'c3', 'c4', 'c5'].map(id => document.getElementById(id).classList.contains('ss-chat-hidden'))), [false, true, true, true, false]);
  assert.ok(await qol.locator('#c5').evaluate(node => node.classList.contains('ss-chat-highlight')));
  assert.notEqual(await qol.locator('#c1 .chat-author__display-name').evaluate(node => node.style.color), 'rgb(20, 20, 60)', 'Dark username colours are brightened');
  assert.equal(await qol.evaluate(() => JSON.parse(localStorage.getItem('video-quality')).default), 'chunked');
  await qol.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 36;
    const draw = canvas.getContext('2d'); setInterval(() => { draw.fillStyle = Math.random() > .5 ? '#3a7' : '#a37'; draw.fillRect(0, 0, 64, 36); }, 40);
    const video = document.querySelector('#v'); video.srcObject = canvas.captureStream(10); await video.play().catch(() => {});
  });
  await qol.locator('.ss-shot-button').waitFor();
  for (const cls of ['ss-pip-button', 'ss-sleep-button', 'ss-rewind-button']) assert.equal(await qol.locator('.' + cls).count(), 1, cls);
  assert.equal(await qol.locator('.ss-speed-button').count(), 0, 'Speed control only appears on videos');
  const download = qol.waitForEvent('download');
  await qol.locator('.ss-shot-button').click();
  assert.match((await download).suggestedFilename(), /^qol_fixture_\d{4}-\d\d-\d\d_\d{6}\.png$/);
  await qol.locator('.ss-sleep-button').click();
  await qol.waitForFunction(() => document.querySelector('.ss-sleep-button').textContent === '30m');
  await qol.evaluate(() => document.querySelector('.chat-scrollable-area__message-container').insertAdjacentHTML('beforeend', '<div class="chat-line__message" id="c6"><span data-a-user="streamelements"></span><span class="text-fragment">ad</span></div>'));
  await qol.waitForFunction(() => document.querySelector('#c6').classList.contains('ss-chat-hidden'));
  assert.ok(await qol.locator('#c1 .ss-chat-time').count() === 0 && await qol.locator('#c6 .ss-chat-time').count() === 1, 'Only newly arrived messages get a timestamp ' + await qol.evaluate(() => [document.querySelector('#c1').outerHTML.slice(0,200), document.querySelector('#c6').outerHTML.slice(0,200)].join(' | ')));
  await qol.screenshot({ path: 'artifacts/qol-player.png', animations: 'disabled' });
  await qol.close();
  await context.route('https://www.twitch.tv/directory/all', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><div class="grid">
    <div data-target="" id="card1"><article><a data-a-target="preview-card-image-link" href="/visible_one">x</a><a data-a-target="preview-card-game-link" href="/directory/category/art">Art</a></article></div>
    <div data-target="" id="card2"><article><a data-a-target="preview-card-image-link" href="/hidden_one">x</a><a data-a-target="preview-card-game-link" href="/directory/category/art">Art</a></article></div>
    <div data-target="" id="card3"><article><a data-a-target="preview-card-image-link" href="/someone">x</a><a data-a-target="preview-card-game-link" href="/directory/category/slots">Slots</a></article></div></div>` }));
  const browse = await context.newPage();
  browse.on('pageerror', error => errors.push(error.message));
  await browse.goto('https://www.twitch.tv/directory/all');
  await browse.waitForFunction(() => document.querySelector('#card2').hasAttribute('data-streamshade-hidden'));
  assert.deepEqual(await browse.evaluate(() => ['card1', 'card2', 'card3'].map(id => getComputedStyle(document.getElementById(id)).display === 'none')), [false, true, true]);
  await browse.close();
  // Categories where Twitch's sort menu lacks low-to-high and recently started get them back.
  await context.route('https://www.twitch.tv/directory/category/just-chatting*', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><button id="browse-sort-drop-down" role="combobox"><div>Recommended For You</div></button>
    <ul id="browse-sort-drop-down-list"><li id="browse-sort-drop-down-opt0" role="option" aria-selected="true"><div><div>Recommended For You</div></div></li><li id="browse-sort-drop-down-opt1" role="option" aria-selected="false"><div><div>Viewers (High to Low)</div></div></li></ul>
    <div class="tw-tower" id="tower"><div data-target="directory-first-item"><article><a data-a-target="preview-card-image-link" href="/big_one">x</a></article></div></div>` }));
  const sortPage = await context.newPage();
  sortPage.on('pageerror', error => errors.push(error.message));
  await sortPage.goto('https://www.twitch.tv/directory/category/just-chatting');
  await sortPage.locator('li[data-streamshade-sort="VIEWER_COUNT_ASC"]').waitFor({ state: 'attached' });
  assert.deepEqual(await sortPage.locator('li[role="option"], li[data-streamshade-sort]').evaluateAll(items => items.map(item => item.textContent.trim())), ['Recommended For You', 'Viewers (High to Low)', 'Viewers (Low to High)', 'Recently Started']);
  await sortPage.locator('li[data-streamshade-sort="VIEWER_COUNT_ASC"]').click();
  await sortPage.locator('.ss-sort-card').first().waitFor();
  assert.equal(new URL(sortPage.url()).searchParams.get('sort'), 'VIEWER_COUNT_ASC');
  assert.equal(await sortPage.locator('#tower').isVisible(), false, "Twitch's own list is replaced");
  assert.deepEqual(await sortPage.locator('.ss-sort-card').evaluateAll(cards => cards.map(card => card.getAttribute('href'))), ['/small_0', '/small_2'], 'Hidden channels stay hidden');
  await sortPage.waitForFunction(() => document.querySelector('#browse-sort-drop-down > div').textContent === 'Viewers (Low to High)');
  assert.deepEqual(sortRequests.at(-1), { slug: 'just-chatting', sort: 'VIEWER_COUNT_ASC', after: null });
  await sortPage.locator('#browse-sort-drop-down-opt0').click();
  await sortPage.waitForFunction(() => !document.querySelector('.ss-sort-view'));
  assert.equal(await sortPage.locator('#tower').isVisible(), true);
  assert.equal(await sortPage.locator('#browse-sort-drop-down > div').textContent(), 'Recommended For You');
  await sortPage.close();
  results.push('Categories missing low-to-high and recently started sorting get both options back, with streams from Twitch, hidden channels respected and a clean switch back.');
  // Mini player: drag, snap, resize from a corner, remember the place, follow popup choices.
  await context.route('https://www.twitch.tv/directory/following', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><body style="margin:0;height:100vh;background:#0e0e10"><nav class="top-nav" style="height:50px"></nav><main class="twilight-main"><div class="persistent-player" data-a-player-state="mini" style="position:fixed;width:280px;height:157.5px;bottom:0;margin:10px 10px 70px;z-index:1000"><div data-a-target="video-player" class="video-player" style="width:100%;height:100%;background:#335"><video></video><button id="mini-pause" aria-label="Pause" style="position:absolute;left:120px;top:60px;width:36px;height:36px">P</button></div></div></main></body></html>` }));
  await worker.evaluate(async () => { await chrome.storage.local.remove('miniPlayer'); });
  const mini = await context.newPage();
  await mini.setViewportSize({ width: 1200, height: 800 });
  mini.on('pageerror', error => errors.push(error.message));
  await mini.goto('https://www.twitch.tv/directory/following');
  const box = () => mini.evaluate(() => { const r = document.querySelector('.persistent-player').getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; });
  await mini.waitForFunction(() => document.documentElement.classList.contains('ss-mini-open'));
  assert.deepEqual(await box(), { x: 1200 - 16 - 280, y: 800 - 16 - 158, w: 280, h: 158 }, 'Mini player starts in the bottom-right corner');
  let pauses = 0; await mini.exposeFunction('countPause', () => { pauses++; });
  await mini.evaluate(() => document.querySelector('#mini-pause').addEventListener('click', () => window.countPause()));
  await mini.mouse.click(904 + 138, 626 + 78);
  await mini.waitForTimeout(100);
  assert.equal(pauses, 1, 'A plain click still reaches Twitch buttons in the mini player');
  await mini.mouse.move(904 + 20, 626 + 20); await mini.mouse.down();
  await mini.mouse.move(600, 400, { steps: 8 }); await mini.mouse.move(60, 95, { steps: 8 }); await mini.mouse.up();
  await mini.waitForTimeout(300);
  assert.equal(pauses, 1, 'The click that ends a drag is swallowed');
  let moved = await box();
  assert.deepEqual([moved.x, moved.y], [16, 66], 'Dropped near the top-left, the player snaps to the corner below the top bar');
  assert.deepEqual(await worker.evaluate(async () => (await chrome.storage.local.get('miniPlayer')).miniPlayer), { corner: 'top-left', dx: 16, dy: 16, width: 280 });
  const grip = await mini.locator('.ss-mini-grip[data-corner="bottom-right"]').boundingBox();
  await mini.mouse.move(grip.x + 8, grip.y + 8); await mini.mouse.down();
  await mini.mouse.move(grip.x + 128, grip.y + 30, { steps: 6 }); await mini.mouse.up();
  await mini.waitForTimeout(300);
  moved = await box();
  assert.deepEqual([moved.x, moved.y, moved.w, moved.h], [16, 66, 400, 225], 'Resizing keeps the opposite corner still and the picture 16:9');
  await mini.reload();
  await mini.waitForFunction(() => document.documentElement.classList.contains('ss-mini-open'));
  assert.deepEqual(await box(), moved, 'The mini player opens where it was left');
  await mini.setViewportSize({ width: 900, height: 700 });
  await mini.waitForTimeout(200);
  assert.deepEqual(await box(), moved, 'A top-left player stays put when the window shrinks');
  await worker.evaluate(async defaults => { await chrome.storage.local.set({ settings: { ...defaults, miniPlayerMove: false } }); }, DEFAULTS);
  await mini.waitForFunction(() => !document.documentElement.classList.contains('ss-miniMove'));
  assert.equal((await box()).w, 280, 'Switching it off gives the player back to Twitch');
  await worker.evaluate(async defaults => { await chrome.storage.local.set({ settings: defaults }); }, DEFAULTS);
  await mini.close();
  results.push('Mini player starts bottom right, drags with a snap to corners, resizes at 16:9 from a corner, still passes clicks to Twitch buttons, remembers its place across reloads, and switches off cleanly.');
  results.push('Quality-of-life helpers filter and highlight chat, brighten dark names, add player buttons, save screenshots, run the sleep timer, set preferred quality and hide chosen channels and categories.');
  // Smoother loading: parts Twitch adds late are hidden, placed and given room
  // before the browser paints them, not on the next one-second pass.
  await worker.evaluate(async () => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, hideSuggestedChannels: true, hideTurbo: true, showFarmerLink: true, hideSponsored: true, screenshotButton: true } }); });
  await context.route('https://www.twitch.tv/smooth_fixture', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html class="tw-root--theme-dark"><body><div id="app"></div></body></html>' }));
  const smooth = await context.newPage();
  smooth.on('pageerror', error => errors.push(error.message));
  await smooth.goto('https://www.twitch.tv/smooth_fixture');
  await smooth.waitForFunction(() => document.documentElement.classList.contains('ss-hideSuggestedChannels'));
  // Settings classes are cached so the next load has them before storage is read.
  assert.ok(await smooth.evaluate(() => JSON.parse(localStorage.getItem('streamshade:classes')).includes('ss-hideSuggestedChannels')));
  const sameFrame = await smooth.evaluate(async () => {
    document.getElementById('app').innerHTML = `<nav class="top-nav" data-a-target="top-nav-container"><div class="top-nav__menu"><div><div><button data-a-target="user-menu-toggle">me</button></div><div><button id="turbo">Try Turbo</button></div></div></div></nav>
      <div class="side-nav"><div class="side-nav-section" id="rec"><h2>Recommended Channels</h2><a class="side-nav-card" href="/someone">x</a></div>
        <div class="side-nav-section" id="followed"><h2>Followed Channels</h2><div><div class="side-nav-card" id="sponsored"><a class="side-nav-card__link" href="/brand"><span class="side-nav-card-promoted-bottom">Sponsored</span></a></div></div></div></div>
      <div class="channel-root channel-root--live"><div class="channel-root__main--with-chat" style="position:relative;display:flow-root;width:640px"><div class="channel-root__player" style="position:absolute;top:0;width:640px;height:360px"><div data-a-target="video-player"><video></video><div class="player-controls__right-control-group"><button>T</button></div></div></div><div class="channel-root__info" id="info" style="min-height: 0px;">Title</div></div></div>`;
    // Mutation callbacks run in this microtask checkpoint, before any paint.
    await Promise.resolve(); await Promise.resolve();
    const hidden = id => getComputedStyle(document.getElementById(id)).display === 'none';
    return { rec: hidden('rec'), turbo: hidden('turbo'), sponsored: hidden('sponsored'), farmer: Boolean(document.querySelector('.ss-farmer-link')), buttons: document.querySelectorAll('.player-controls__right-control-group .ss-player-button').length, infoTop: Math.round(document.getElementById('info').getBoundingClientRect().top - document.querySelector('.channel-root__player').getBoundingClientRect().top) };
  });
  assert.deepEqual({ ...sameFrame, buttons: sameFrame.buttons > 0 }, { rec: true, turbo: true, sponsored: true, farmer: true, buttons: true, infoTop: 360 }, JSON.stringify(sameFrame));
  // Once Twitch sets its own margin, that value wins.
  assert.equal(await smooth.evaluate(() => { const info = document.getElementById('info'); info.style.marginTop = '300px'; return Math.round(info.getBoundingClientRect().top - document.querySelector('.channel-root__player').getBoundingClientRect().top); }), 300);
  await smooth.close();
  results.push('Smoother loading hides switched-off parts, adds Streamshade buttons and holds the player\'s space in the same frame Twitch adds them, and caches settings for the next load.');
  // Drops: claims only fully earned, unclaimed, unlocked drops, with the headers Twitch's page sent.
  await context.route('https://www.twitch.tv/drops/inventory', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><main>Drops</main></body></html>' }));
  const claimsBefore = (await worker.evaluate(async () => (await chrome.storage.local.get('stats')).stats)).claims;
  const drops = await context.newPage();
  drops.on('pageerror', error => errors.push(error.message));
  const inventoryMessages = [];
  await drops.exposeFunction('ssInventory', campaigns => inventoryMessages.push(campaigns));
  await drops.goto('https://www.twitch.tv/drops/inventory');
  await drops.evaluate(() => {
    window.addEventListener('message', event => { if (event.data?.source === 'streamshade:drops') window.ssInventory(event.data.campaigns); });
    return fetch('https://gql.twitch.tv/gql', { method: 'POST', headers: { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko', Authorization: 'OAuth fixture-token', 'Client-Integrity': 'fixture-integrity' }, body: JSON.stringify({ operationName: 'PageWarmup', variables: {} }) });
  });
  for (let i = 0; i < 40 && !dropRequests.some(item => item.op === 'DropsPage_ClaimDropRewards'); i++) await new Promise(resolve => setTimeout(resolve, 1000));
  await new Promise(resolve => setTimeout(resolve, 1500));
  const claimsSent = dropRequests.filter(item => item.op === 'DropsPage_ClaimDropRewards');
  assert.deepEqual(claimsSent.map(item => item.id), ['42#camp#earned']);
  assert.equal(claimsSent[0].auth, 'OAuth fixture-token');
  assert.equal(claimsSent[0].integrity, 'fixture-integrity');
  assert.equal(inventoryMessages.at(-1)?.[0]?.game, 'Fixture Game');
  assert.equal(inventoryMessages.at(-1)?.[0]?.remainingMinutes, 40);
  for (let i = 0; i < 20 && (await worker.evaluate(async () => (await chrome.storage.local.get('stats')).stats)).claims !== claimsBefore + 1; i++) await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal((await worker.evaluate(async () => (await chrome.storage.local.get('stats')).stats)).claims, claimsBefore + 1);
  assert.ok(await drops.locator('#streamshade-toast').isVisible());
  await drops.close();
  results.push('Drops claiming claims only fully earned, unclaimed and unlocked drops with Twitch\'s own session headers, counts the claim, shows a notice, and shares campaign progress.');

  await worker.evaluate(async () => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, enabled: false } }); });
  await twitch.waitForFunction(() => window.StreamshadeEnabled === false);
  isAd = true; playlistCounts.clear();
  assert.equal(await runPlayer(), ad);
  assert.equal(tokenTypes.length, 0);
  await twitch.waitForFunction(() => !document.documentElement.classList.contains('ss-hideBits'));
  assert.ok(await twitch.locator('[data-a-target="top-nav-get-bits-button"]').isVisible());
  assert.ok(await twitch.locator('#turbo-trial').isVisible());
  assert.equal(await twitch.locator('.ss-deleted-copy').count(), 0);
  results.push('Protection-off passes through the original playlist without requesting a backup.');
  assert.deepEqual(errors, []);
  results.push('No uncaught page errors in tested extension UI or fixture player.');
  await writeFile('artifacts/browser-results.json', JSON.stringify({ results, errors }, null, 2));
  console.log(results.join('\n'));
} finally { await context.close(); }
