// Reproducible integration of the pinned MIT-licensed upstream source.
// This script runs ONLY during development/build, never in the extension.
//
// Upstream: ryanbr/TwitchAdSolutions vaft/vaft-ublock-origin.js (VAFT v230 / 68.5.144),
// the maintained continuation of the archived pixeltris/TwitchAdSolutions.
// The engine is kept as close to upstream as possible; every change below is an
// anchored edit that fails the build if upstream moves, so a future re-pin shows
// exactly which integration points need attention.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
let code = (await readFile('reference/vaft.js', 'utf8')).replaceAll('\r\n', '\n');
function replace(from, to) {
  const first = code.indexOf(from);
  if (first < 0) throw new Error(`Upstream integration anchor missing: ${from.slice(0, 100)}`);
  if (code.indexOf(from, first + from.length) >= 0) throw new Error(`Upstream integration anchor is not unique: ${from.slice(0, 100)}`);
  code = code.slice(0, first) + to + code.slice(first + from.length);
}
function replaceSection(start, end, value) {
  const a = code.indexOf(start), b = code.indexOf(end, a);
  if (a < 0 || b < 0) throw new Error(`Upstream section missing: ${start}`);
  code = code.slice(0, a) + value + code.slice(b);
}

replace('twitch-videoad.js text/javascript\n', '// Adapted from TwitchAdSolutions VAFT v230 (ryanbr/TwitchAdSolutions). See THIRD_PARTY_NOTICES.md.\n');

// --- Settings and status bridge -------------------------------------------------------------
replace("    const ourTwitchAdSolutionsVersion = 230;", `    let streamshadeSettings = { enabled: false, mode: 'adaptive', muteFallback: true };
    let lastStreamshadeStatus = { state: 'ready' };
    function sendStatus(data) {
        lastStreamshadeStatus = data;
        window.postMessage({ source: 'streamshade:engine', type: 'playback', ...data }, location.origin);
    }
    // Serialized into the worker blob: no outer-scope references.
    function applyStreamshadeSettings(scope, value) {
        scope.StreamshadeEnabled = value.enabled === true;
        scope.StreamshadeMode = value.mode;
        scope.ForceAccessTokenPlayerType = value.enabled && value.mode !== 'mute' ? 'popout' : null;
        // Mute fallback on: a backup that still has ads plays (muted by the content script).
        // Mute fallback off: ad segments are stripped and playback waits for a clean stream.
        scope.IsAdStrippingEnabled = value.muteFallback === false;
    }
    // Serialized into the worker blob: no outer-scope references.
    function streamshadeVariantQuality(encodingsM3u8, variantUrl) {
        if (!encodingsM3u8 || !variantUrl) return null;
        const lines = encodingsM3u8.split(/\\r?\\n/);
        const index = lines.indexOf(variantUrl);
        const height = index > 0 ? parseAttributes(lines[index - 1])['RESOLUTION']?.split('x')[1] : null;
        return height ? height + 'p' : null;
    }
    const ourTwitchAdSolutionsVersion = 230;`);
replace("        console.log('[AD DEBUG] CONFLICT: vaft v'", "        sendStatus({ state: 'conflict' });\n        console.log('[AD DEBUG] CONFLICT: vaft v'");
replace("        scope.AdSignifiers = ['stitched-ad', 'EXT-X-CUE-OUT', 'twitch-stitched'];", "        scope.StreamshadeEnabled = false;\n        scope.StreamshadeMode = 'adaptive';\n        scope.AdSignifiers = ['stitched-ad', 'EXT-X-CUE-OUT', 'twitch-stitched'];");

// --- Worker wrapper -------------------------------------------------------------------------
// Keep other extensions' Worker prototypes intact; conflicts surface in the UI instead.
replace("        const reinsert = getWorkersForReinsert(window.Worker);\n        const cleanWorker = getCleanWorker(window.Worker) || window.Worker;", '        const cleanWorker = window.Worker;');
replaceSection('        let workerInstance = reinsertWorkers(newWorker, reinsert);', '    function getWasmWorkerJs(twitchBlobUrl) {', '        window.Worker = newWorker;\n    }\n');
// Only same-origin classic blob workers created by the Twitch page are wrapped.
replace("                    isTwitchWorker = new URL(twitchBlobUrl).origin.endsWith('.twitch.tv');", "                    const workerUrl = new URL(String(twitchBlobUrl), location.href);\n                    isTwitchWorker = workerUrl.protocol === 'blob:' && workerUrl.origin === location.origin && options?.type !== 'module';");
replace('                if (!isTwitchWorker) {\n                    super(twitchBlobUrl, options);', "                if (options?.type === 'module') sendStatus({ state: 'unsupported' });\n                if (!isTwitchWorker) {\n                    super(twitchBlobUrl, options);");
replace('                    ${getStreamUrlForResolution.toString()}', '                    ${getStreamUrlForResolution.toString()}\n                    ${applyStreamshadeSettings.toString()}\n                    ${streamshadeVariantQuality.toString()}');
// No runtime eval: the worker imports Twitch's own blob worker instead.
replace('                    const workerString = getWasmWorkerJs(${JSON.stringify(String(twitchBlobUrl))});\n', '');
replace('                    declareOptions(self);\n', '                    declareOptions(self);\n                    applyStreamshadeSettings(self, ${JSON.stringify(streamshadeSettings)});\n');
replace("                        if (e.data.key == 'UpdateClientVersion') {", "                        if (e.data?.key === 'StreamshadeSettings') {\n                            applyStreamshadeSettings(self, e.data.value);\n                        } else if (e.data?.key == 'UpdateClientVersion') {");
replace("                    try { eval(workerString); } catch (e) { console.error('[AD DEBUG] Worker eval failed — Twitch player logic not loaded:', e); }", "                    try { importScripts(${JSON.stringify(String(twitchBlobUrl))}); } catch (e) { console.error('[AD DEBUG] Worker import failed — Twitch player logic not loaded:', e); }");
replace('                    injectedBlobUrl = URL.createObjectURL(new Blob([newBlobStr]));', "                    injectedBlobUrl = URL.createObjectURL(new Blob([newBlobStr], { type: 'text/javascript' }));");
replace("                twitchWorkers.length = 0;\n                twitchWorkers.push(this);", "                twitchWorkers.length = 0;\n                twitchWorkers.push(this);\n                this.addEventListener('error', () => sendStatus({ state: 'error' }));");
code = code.replaceAll('e.data.key', 'e.data?.key');
// Header interpolation must stay JSON string literals, never quote concatenation.
for (const key of ['GQLDeviceID', 'AuthorizationHeader', 'ClientIntegrityHeader', 'ClientVersion', 'ClientSession']) {
  const pattern = new RegExp(`                    ${key} = \\$\\{${key} \\? JSON\\.stringify\\(${key}\\) : (null|undefined)\\};`);
  if (!pattern.test(code)) throw new Error(`Worker header ${key} is no longer JSON-encoded upstream`);
}

// --- Worker fetch hook ----------------------------------------------------------------------
replace('        fetch = async function(url, options) {\n            if (typeof url === \'string\') {\n                if (AdSegmentCache.has(url)) {', `        fetch = async function(url, options) {
            if (!StreamshadeEnabled) return realFetch.apply(this, arguments);
            if (typeof url === 'string') {
                let parsed;
                try { parsed = new URL(url); } catch { return realFetch.apply(this, arguments); }
                if (parsed.protocol !== 'https:' || !/(^|\\.)(ttvnw\\.net|twitch\\.tv)$/.test(parsed.hostname)) return realFetch.apply(this, arguments);
                if (AdSegmentCache.has(url)) {`);

// Signed-out pages have no Authorization header; never send the literal string "undefined".
replace("            'Authorization': AuthorizationHeader,", "            ...(AuthorizationHeader && { 'Authorization': AuthorizationHeader }),");

// --- Playlist processing --------------------------------------------------------------------
replace('    async function processM3U8(url, textStr, realFetch) {\n        const streamInfo = StreamInfosByUrl[url];\n        if (!streamInfo) {\n            return textStr;\n        }', `    async function processM3U8(url, textStr, realFetch) {
        const streamInfo = StreamInfosByUrl[url];
        if (!streamInfo) {
            return textStr;
        }
        if (!StreamshadeEnabled) return textStr;
        if (StreamshadeMode === 'mute') {
            postMessage({ key: 'UpdateAdBlockBanner', hasAds: hasAdTags(textStr) || SimulatedAdsDepth > 0, isMuteOnly: true });
            return textStr;
        }`);
// Low-bandwidth mode asks every backup for its ~360p rendition; record each backup's quality.
replace('                            const streamM3u8Url = getStreamUrlForResolution(encodingsM3u8, currentResolution, streamInfo, isEnhanced && !!streamInfo.ModifiedM3U8 && streamInfo.IsUsingModifiedM3U8);', `                            const streamshadeResolution = StreamshadeMode === 'swap' ? { ...currentResolution, Resolution: '640x360', FrameRate: '30.000', Video: '' } : currentResolution;
                            const streamM3u8Url = getStreamUrlForResolution(encodingsM3u8, streamshadeResolution, streamInfo, isEnhanced && !!streamInfo.ModifiedM3U8 && streamInfo.IsUsingModifiedM3U8);
                            (streamInfo.StreamshadeQualityByType ||= {})[realPlayerType] = streamshadeVariantQuality(encodingsM3u8, streamM3u8Url);`);
replace(`            activeBackupPlayerType: streamInfo.ActiveBackupPlayerType,
            allBackupsAdLaden: streamInfo.AllBackupsAdLadenAt > 0 || streamInfo.MainHeldForAdsAt > 0
        });
        return textStr;
    }`, `            activeBackupPlayerType: streamInfo.ActiveBackupPlayerType,
            allBackupsAdLaden: streamInfo.AllBackupsAdLadenAt > 0 || streamInfo.MainHeldForAdsAt > 0,
            isReplacing: !!(streamInfo.IsShowingAd && streamInfo.ActiveBackupPlayerType && !(streamInfo.AllBackupsAdLadenAt > 0 || streamInfo.MainHeldForAdsAt > 0)),
            quality: streamInfo.ActiveBackupPlayerType ? (streamInfo.StreamshadeQualityByType || {})[String(streamInfo.ActiveBackupPlayerType).replace('-CACHED', '')] || null : null
        });
        return textStr;
    }`);

// --- Page-side player handling --------------------------------------------------------------
replace('    function monitorPlayerBuffering() {', `    function monitorPlayerBuffering() {
        if (!StreamshadeEnabled || StreamshadeMode === 'mute') { monitorPlayerBuffering.timer = setTimeout(monitorPlayerBuffering, 1000); return; }`);
replace('    function doTwitchPlayerTask(isPausePlay, isReload, reloadKind, forceReload, stoppedPlayer) {', "    function doTwitchPlayerTask(isPausePlay, isReload, reloadKind, forceReload, stoppedPlayer) {\n        if (!StreamshadeEnabled || StreamshadeMode === 'mute') return;");
// Streamshade draws its own player notice; report status to the content script instead.
replaceSection('    function updateAdblockBanner(data) {', '    // Traverse React\'s fiber tree', `    function updateAdblockBanner(data) {
        isActivelyStrippingAds = !!data.isStrippingAdSegments;
        const allLaden = !!data.allBackupsAdLaden;
        sendStatus({
            state: !StreamshadeEnabled ? 'disabled'
                : !data.hasAds ? 'watching'
                : data.isMuteOnly ? 'muting'
                : data.isReplacing ? 'replacing'
                : data.isStrippingAdSegments ? 'waiting'
                : allLaden || data.isReplacing === false && data.activeBackupPlayerType ? 'unavailable'
                : 'searching',
            quality: data.isReplacing ? data.quality || null : null
        });
        if (data.hasAds && StreamshadeEnabled && StreamshadeMode !== 'mute') {
            hideTwitchAdOverlays();
        }
    }
`);
// Worker-relayed requests may only be Twitch GQL token requests.
replace('            const response = await window.realFetch(fetchRequest.url, {', "            if (fetchRequest.url !== 'https://gql.twitch.tv/gql' || fetchRequest.options?.method !== 'POST') throw new Error('Unexpected worker request');\n            const response = await window.realFetch(fetchRequest.url, {");
// Page fetch hook: header capture stays on; request rewriting and replay ad blocking follow the settings.
replace("                    if (init && typeof init.body === 'string' && init.body.includes('PlaybackAccessToken') && init.body.includes('picture-by-picture')) {", "                    if (StreamshadeEnabled && StreamshadeMode !== 'mute' && init && typeof init.body === 'string' && init.body.includes('PlaybackAccessToken') && init.body.includes('picture-by-picture')) {");
replace("            if (shouldBlockVodAdRequest(requestUrl, 'fetch')) {", "            if (StreamshadeEnabled && StreamshadeMode !== 'mute' && shouldBlockVodAdRequest(requestUrl, 'fetch')) {");
replace("        if (shouldBlockVodAdRequest(url, 'xhr')) {", "        if (StreamshadeEnabled && StreamshadeMode !== 'mute' && shouldBlockVodAdRequest(url, 'xhr')) {");
// Do not override Twitch's localStorage methods. Upstream's no-hook path (as on Firefox) is used.
replaceSection('        // Hooks for preserving volume / resolution\n        try {', '    declareOptions(window);', '        localStorageHookFailed = true;\n    }\n');
// Page-exposed debugging helpers are not part of the extension.
replaceSection('    window.simulateAds = (depth) => {', '})();', `    window.addEventListener('message', event => {
        if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'streamshade:content') return;
        if (event.data.type === 'settings') {
            const value = event.data.settings;
            if (!value || typeof value.enabled !== 'boolean' || !['adaptive', 'swap', 'mute'].includes(value.mode)) return;
            const nextSettings = { enabled: value.enabled, mode: value.mode, muteFallback: value.muteFallback === true };
            if (JSON.stringify(nextSettings) === JSON.stringify(streamshadeSettings)) return;
            streamshadeSettings = nextSettings;
            applyStreamshadeSettings(window, streamshadeSettings);
            postTwitchWorkerMessage('StreamshadeSettings', streamshadeSettings);
            sendStatus({ state: value.enabled ? 'ready' : 'disabled' });
        }
        if (event.data.type === 'ping') sendStatus(lastStreamshadeStatus);
    });
    window.postMessage({ source: 'streamshade:engine', type: 'hello' }, location.origin);
`);
if (/\beval\s*\(|new Function\s*\(/.test(code)) throw new Error('Adapted engine must not contain eval or new Function');
await mkdir('extension/engine', { recursive: true });
await writeFile('extension/engine/vaft.js', code);
console.log('Adapted pinned VAFT source.');
