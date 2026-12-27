import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { sanitizeSettings, DEFAULTS } from '../extension/shared.js';

const source = await readFile('extension/engine/vaft.js', 'utf8');
const masterUrl = 'https://usher.ttvnw.net/api/channel/hls/tester.m3u8?token=original';
const mediaUrl = 'https://video-edge.ttvnw.net/1080.m3u8';
const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1920x1080,FRAME-RATE=60.000,CODECS="avc1.64002A,mp4a.40.2",VIDEO="chunked"\nhttps://video-edge.ttvnw.net/1080.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=700000,RESOLUTION=640x360,FRAME-RATE=30.000,CODECS="avc1.4D401E,mp4a.40.2",VIDEO="360p30"\nhttps://video-edge.ttvnw.net/360.m3u8';
const at = seconds => new Date(Date.now() + seconds * 1000).toISOString();
const ad = `#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXT-X-MEDIA-SEQUENCE:100\n#EXT-X-DATERANGE:ID="stitched-ad-1",CLASS="twitch-stitched-ad",START-DATE="${at(0)}",DURATION=30,X-TV-TWITCH-AD-POD-LENGTH="1",X-TV-TWITCH-AD-POD-POSITION="0",X-TV-TWITCH-AD-ROLL-TYPE="MIDROLL"\n#EXT-X-PROGRAM-DATE-TIME:${at(0)}\n#EXTINF:2.000,Amazon\nhttps://video-edge.ttvnw.net/ad.ts`;
const clean = `#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXT-X-MEDIA-SEQUENCE:100\n#EXT-X-PROGRAM-DATE-TIME:${at(0)}\n#EXTINF:2.000,live\nhttps://video-edge.ttvnw.net/live.ts`;
const tokenOk = () => new Response(JSON.stringify({ data: { streamPlaybackAccessToken: { signature: 'test', value: 'token' } } }));

// Runs the adapted engine's page scope in a VM, stopping before its hooks are installed.
function engine(mode = 'adaptive', recordingFallback = false) {
  const events = [];
  const noop = () => {};
  const document = { location: { hostname: 'www.twitch.tv', pathname: '/tester', href: 'https://www.twitch.tv/tester' }, readyState: 'loading', addEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
  const ctx = vm.createContext({ console: { log: noop, error: noop }, URL, Headers, Request, Response, AbortController, AbortSignal, Blob, atob, setTimeout, clearTimeout, setInterval: noop, clearInterval: noop, navigator: { userAgent: 'node' }, document, location: { origin: 'https://www.twitch.tv', href: 'https://www.twitch.tv/tester', hostname: 'www.twitch.tv' }, localStorage: { getItem: () => null, setItem: noop }, postMessage: event => events.push(event), frameElement: null, pendingFetchRequests: new Map() });
  ctx.window = ctx;
  ctx.self = ctx;
  const cut = source.indexOf('    declareOptions(window);');
  assert.ok(cut > 0);
  vm.runInContext(source.slice(0, cut) + `
    declareOptions(window);
    applyStreamshadeSettings(window, { enabled: true, mode: '${mode}', recordingFallback: ${recordingFallback} });
    globalThis.api = { getStreamUrlForResolution, parseAttributes, getServerTimeFromM3u8, processM3U8, hookWorkerFetch, applyStreamshadeSettings, updateAdblockBanner, gqlRequest, setToken(fn) { getAccessToken = fn; } };
  })();`, ctx);
  const state = { ads: true };
  const network = async input => {
    const url = String(input instanceof Request ? input.url : input);
    // Backup masters point at their own variant URLs, as Twitch's do.
    if (url.includes('usher.')) return new Response(url.includes('sig=') ? master.replaceAll('video-edge', 'backup-edge') : master);
    return new Response(state.ads && url === mediaUrl ? ad : clean);
  };
  ctx.fetch = network;
  const start = async () => {
    ctx.api.hookWorkerFetch();
    await (await ctx.fetch(masterUrl)).text();
  };
  const poll = async () => (await ctx.fetch(mediaUrl)).text();
  return { ctx, events, api: ctx.api, state, start, poll, network };
}

test('settings accept known values and reject malformed or extra input', () => {
  assert.deepEqual(sanitizeSettings({ enabled: 'yes', mode: 'proxy', autoClaim: true, endpoint: 'https://example.com' }), { ...DEFAULTS, autoClaim: true });
  assert.equal(DEFAULTS.mode, 'adaptive');
});
test('VAFT parser preserves quoted codec commas and chooses requested 1080p', () => {
  const { api } = engine();
  assert.equal(api.parseAttributes('CODECS="avc1.64002A,mp4a.40.2",RESOLUTION=1920x1080').CODECS, 'avc1.64002A,mp4a.40.2');
  assert.match(api.getStreamUrlForResolution(master, { Resolution: '1920x1080', FrameRate: '60.000', Codecs: 'avc1.64002A,mp4a.40.2' }), /1080/);
});
test('missing server-time tags do not crash either Twitch API parser', () => {
  const { api, ctx } = engine();
  assert.equal(api.getServerTimeFromM3u8('#EXTM3U'), null);
  ctx.V2API = true;
  assert.equal(api.getServerTimeFromM3u8('#EXTM3U'), null);
});
for (const [mode, quality, variant] of [['adaptive', '1080p', '1080'], ['swap', '360p', '360']]) test(`${mode}: a clean backup replaces the ad playlist at ${quality}, then returns to normal`, async () => {
  const { api, events, ctx, state, start, poll } = engine(mode);
  const requests = [];
  const fetched = [];
  api.setToken(async (_, playerType) => { requests.push(playerType); return tokenOk(); });
  const network = ctx.fetch;
  ctx.fetch = async url => { fetched.push(String(url)); return network(url); };
  await start();
  assert.doesNotMatch(await poll(), /stitched-ad/);
  // Helli24 tries 'site' on platform ps4 first near a session's start, then plain 'site'.
  assert.match(requests[0], /^site(-PS4)?$/);
  assert.ok(fetched.includes(`https://backup-edge.ttvnw.net/${variant}.m3u8`));
  const status = events.at(-1);
  assert.equal(status.isReplacing, true);
  assert.equal(status.quality, quality);
  state.ads = false;
  for (let i = 0; i < 5 && events.at(-1).hasAds; i++) await poll();
  assert.equal(events.at(-1).hasAds, false);
});
test('when no clean backup exists, the ad is stripped rather than played', async () => {
  const { api, ctx, events, start, poll } = engine();
  const requests = [];
  api.setToken(async (_, type) => { requests.push(type); return new Response('', { status: 403 }); });
  await start();
  const served = await poll();
  const adSegment = served.split('\n').find(line => line.includes('ad.ts'));
  assert.match(requests[0], /^site(-PS4)?$/);
  assert.ok(requests.includes('popout'));
  assert.notEqual(events.at(-1).isReplacing, true);
  assert.equal(events.at(-1).hasAds, true);
  assert.equal(events.at(-1).isStrippingAdSegments, true);
  // A stripped segment is still listed, but the hooked fetch answers it with a blank clip.
  assert.ok(adSegment);
  assert.equal((await ctx.fetch(adSegment)).headers.get('content-type'), 'video/mp4');
});
test('ad stripping stays on whatever the mute setting, and the recording fallback follows its setting', () => {
  const { api, ctx } = engine();
  for (const muteFallback of [true, false]) {
    api.applyStreamshadeSettings(ctx, { enabled: true, mode: 'adaptive', muteFallback, recordingFallback: false });
    assert.equal(ctx.IsAdStrippingEnabled, true);
    assert.equal(ctx.LiveRecordingBackup, false);
  }
  api.applyStreamshadeSettings(ctx, { enabled: true, mode: 'adaptive', recordingFallback: true });
  assert.equal(ctx.LiveRecordingBackup, true);
  api.applyStreamshadeSettings(ctx, { enabled: true, mode: 'mute', recordingFallback: true });
  assert.equal(ctx.LiveRecordingBackup, false);
  api.applyStreamshadeSettings(ctx, { enabled: false, mode: 'adaptive', recordingFallback: true });
  assert.equal(ctx.LiveRecordingBackup, false);
});
test('mute mode emits detection but never requests fallback streams', async () => {
  const { api, events, start, poll } = engine('mute');
  api.setToken(() => { throw new Error('Unexpected fallback'); });
  await start();
  assert.equal(await poll(), ad);
  assert.equal(events.at(-1).isMuteOnly, true);
  assert.equal(events.at(-1).hasAds, true);
});
test('disabling protection returns ads unmodified without probing', async () => {
  const { api, ctx, start, poll } = engine();
  api.setToken(() => { throw new Error('Unexpected fallback'); });
  await start();
  api.applyStreamshadeSettings(ctx, { enabled: false, mode: 'adaptive' });
  assert.equal(await poll(), ad);
});
test('disabled hook preserves the exact Request object and response', async () => {
  const { api, ctx } = engine();
  const request = new Request(mediaUrl, { headers: { 'X-Test': 'preserved' } });
  const response = new Response(clean);
  ctx.fetch = async input => { assert.equal(input, request); return response; };
  api.applyStreamshadeSettings(ctx, { enabled: false, mode: 'adaptive' });
  api.hookWorkerFetch();
  assert.equal(await ctx.fetch(request), response);
});
test('worker fetch hook leaves non-Twitch hosts untouched', async () => {
  const { api, ctx } = engine();
  const response = new Response(ad);
  ctx.fetch = async () => response;
  api.hookWorkerFetch();
  assert.equal(await ctx.fetch('https://example.com/list.m3u8'), response);
});
test('engine status maps to the states the content script understands', () => {
  const { api, events } = engine();
  const state = data => { api.updateAdblockBanner(data); return events.at(-1); };
  assert.equal(state({ hasAds: false }).state, 'watching');
  assert.equal(state({ hasAds: true, isStrippingAdSegments: false }).state, 'searching');
  assert.deepEqual([state({ hasAds: true, isReplacing: true, quality: '720p', activeBackupPlayerType: 'site' })].map(e => [e.state, e.quality])[0], ['replacing', '720p']);
  assert.equal(state({ hasAds: true, isReplacing: false, activeBackupPlayerType: null, allBackupsAdLaden: true }).state, 'waiting');
  assert.equal(state({ hasAds: true, allBackupsAdLaden: true, liveRecording: true }).state, 'recording');
  assert.equal(state({ hasAds: true, isStrippingAdSegments: true, allBackupsAdLaden: true }).state, 'waiting');
  assert.equal(state({ hasAds: true, isMuteOnly: true }).state, 'muting');
  assert.ok(events.every(e => e.source === 'streamshade:engine' && e.type === 'playback'));
});
test('signed-out GQL requests never send an Authorization header', () => {
  const { api, events } = engine();
  api.gqlRequest({ operationName: 'PlaybackAccessToken' }, false)?.catch?.(() => {});
  const request = events.at(-1);
  assert.equal(request.key, 'FetchRequest');
  assert.equal(request.value.url, 'https://gql.twitch.tv/gql');
  assert.ok(!('Authorization' in request.value.options.headers));
});
test('manifest uses MV3, Twitch-only content scripts, and no broad API permissions', async () => {
  const manifest = JSON.parse(await readFile('extension/manifest.json', 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  // alarms carries no install warning; notifications and gql.twitch.tv are only
  // requested at runtime when go-live notifications or the live badge are switched on.
  assert.deepEqual(manifest.permissions, ['storage', 'alarms']);
  assert.deepEqual(manifest.optional_permissions, ['notifications']);
  assert.deepEqual(manifest.optional_host_permissions, ['https://gql.twitch.tv/*']);
  assert.equal(manifest.host_permissions, undefined);
  assert.ok(manifest.content_scripts.every(script => script.matches.every(match => /^https:\/\/(www|m|player)\.twitch\.tv\//.test(match))));
  assert.equal(manifest.content_scripts[0].world, 'MAIN');
  assert.doesNotMatch(source, /\beval\s*\(|new Function\s*\(/);
  assert.doesNotMatch(source, /localStorage\.(setItem|getItem)\s*=/);
  // No request outside Twitch: the upstream update check is never called.
  assert.doesNotMatch(source, /^\s*checkForUpdate\(\);/m);
  // Worker headers are interpolated as JSON literals, never quote concatenation.
  assert.doesNotMatch(source, /"'" \+ (GQLDeviceID|AuthorizationHeader|ClientIntegrityHeader|ClientVersion|ClientSession)/);
});
test('settings sanitizer keeps choices and capped text, and rejects anything else', async () => {
  const { sanitizeSettings: clean, parseList, ADVANCED_KEYS } = await import('../extension/shared.js');
  const value = clean({ preferredQuality: '720', chatFontSize: '99', chatHideWords: 'spoiler,\u0007 ping', hiddenChannels: 'x'.repeat(5000), catchUpLive: 'yes' });
  assert.equal(value.preferredQuality, '720');
  assert.equal(value.chatFontSize, 'default');
  assert.equal(value.chatHideWords, 'spoiler, ping');
  assert.equal(value.hiddenChannels.length, 1200);
  assert.equal(value.catchUpLive, true);
  assert.deepEqual(parseList(' Foo, bar\nfoo,, '), ['foo', 'bar']);
  assert.ok(ADVANCED_KEYS.includes('liveNotifications') && !ADVANCED_KEYS.includes('sidebarHover'));
});

test('appearance choices are sanitised', async () => {
  const { sanitizeAppearance, sanitizeLogo, APPEARANCE_DEFAULTS } = await import('../extension/shared.js');
  assert.deepEqual(sanitizeAppearance({ background: 'neon', accent: 'mint', customAccent: 'red', customBackground: '#ABCDEF', logo: 'clippy' }), { ...APPEARANCE_DEFAULTS, accent: 'mint', customBackground: '#abcdef' });
  assert.equal(sanitizeLogo('data:image/png;base64,iVBORw0KGgo='), 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(sanitizeLogo('data:image/svg+xml;base64,PHN2Zz4='), '');
  assert.equal(sanitizeLogo('https://example.com/logo.png'), '');
});
