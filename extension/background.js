import { sanitizeSettings } from './shared.js';

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  const stored = await chrome.storage.local.get(['settings', 'stats', 'onboarding']);
  await chrome.storage.local.set({ settings: sanitizeSettings(stored.settings), stats: stored.stats || { breaks: 0, claims: 0 } });
  // Offer setup once on install, including one migration for pre-onboarding builds.
  // Routine updates never reset preferences or reopen a completed setup.
  if ((reason === 'install' || reason === 'update') && !stored.onboarding?.startedAt && !stored.onboarding?.completedAt) {
    await chrome.storage.local.set({ onboarding: { startedAt: Date.now() } });
    await chrome.tabs.create({ url: chrome.runtime.getURL('ui/welcome.html') });
  }
});

// Serialize counter writes across frames and tabs; no browsing history is kept.
let writeQueue = Promise.resolve();
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!sender.tab || !/^https:\/\/(www|player|m)\.twitch\.tv\//.test(sender.url || '')) return;
  if (message?.type === 'open-options') { chrome.runtime.openOptionsPage(); return; }
  if (message?.type === 'open-home-intro') { chrome.tabs.create({ url: chrome.runtime.getURL('ui/home.html'), index: sender.tab.index + 1 }); return; }
  if (message?.type !== 'metric' || !['breaks', 'claims'].includes(message.metric)) return;
  writeQueue = writeQueue.catch(() => {}).then(async () => {
    const { stats = { breaks: 0, claims: 0 } } = await chrome.storage.local.get('stats');
    stats[message.metric] = Math.max(0, Number(stats[message.metric]) || 0) + 1;
    await chrome.storage.local.set({ stats });
    respond({ ok: true });
  }).catch(() => respond({ ok: false }));
  return true;
});

// ---- Go-live notifications and the live badge ------------------------------
// Both need the optional notifications/gql.twitch.tv permissions, which the
// settings page requests when either toggle is switched on. Only the logins of
// favourite channels are sent to Twitch; nothing is sent anywhere else.
const LIVE_ALARM = 'streamshade-live';
async function liveSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return sanitizeSettings(settings);
}
async function canCheckLive() {
  try { return await chrome.permissions.contains({ origins: ['https://gql.twitch.tv/*'] }); } catch { return false; }
}
async function scheduleLive() {
  if (!chrome.alarms) return;
  const settings = await liveSettings();
  const wanted = settings.enabled && (settings.liveNotifications || settings.liveBadge);
  const existing = await chrome.alarms.get(LIVE_ALARM);
  if (wanted && !existing) { chrome.alarms.create(LIVE_ALARM, { periodInMinutes: 2, delayInMinutes: 0.1 }); }
  else if (!wanted && existing) await chrome.alarms.clear(LIVE_ALARM);
  if (!wanted || !settings.liveBadge) chrome.action?.setBadgeText({ text: '' });
}
async function checkLive() {
  const settings = await liveSettings();
  if (!settings.enabled || !(settings.liveNotifications || settings.liveBadge) || !await canCheckLive()) return;
  const { favourites = [] } = await chrome.storage.local.get('favourites');
  const logins = [...new Set((Array.isArray(favourites) ? favourites : []).map(item => String(item?.login || '').toLowerCase()).filter(login => /^[a-z0-9_]{1,25}$/.test(login)))].slice(0, 100);
  if (!logins.length || settings.favouriteChannels === false) { chrome.action?.setBadgeText({ text: '' }); return; }
  const response = await fetch('https://gql.twitch.tv/gql', {
    method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko', 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify({ query: 'query StreamshadeLive($logins: [String!]) { users(logins: $logins) { login displayName stream { id title game { displayName } } } }', variables: { logins } })
  });
  if (!response.ok) return;
  const users = (await response.json())?.data?.users || [];
  const area = chrome.storage.session || chrome.storage.local;
  const { liveState } = await area.get('liveState');
  const previous = liveState?.streams || {};
  const streams = {};
  let live = 0;
  for (const user of users) {
    if (!user?.login) continue;
    const id = user.stream?.id || null;
    streams[user.login] = id;
    if (id) live++;
    // A channel seen for the first time is recorded silently, so starring a
    // channel that is already live, or starting the browser, never notifies.
    if (settings.liveNotifications && id && liveState && user.login in previous && previous[user.login] !== id && chrome.notifications) {
      chrome.notifications.create(`live:${user.login}:${id}`, {
        type: 'basic', iconUrl: 'icons/icon128.png', title: `${user.displayName || user.login} is live`,
        message: String(user.stream.title || 'Started streaming').slice(0, 200),
        contextMessage: user.stream.game?.displayName ? `Playing ${user.stream.game.displayName}` : 'Streamshade · favourites'
      });
    }
  }
  await area.set({ liveState: { streams, at: Date.now() } });
  if (settings.liveBadge) {
    chrome.action?.setBadgeBackgroundColor?.({ color: '#2f7a52' });
    chrome.action?.setBadgeText({ text: live ? String(live) : '' });
    chrome.action?.setTitle?.({ title: live ? `Streamshade · ${live} favourite${live === 1 ? '' : 's'} live` : 'Streamshade' });
  }
}
chrome.alarms?.onAlarm.addListener(alarm => { if (alarm.name === LIVE_ALARM) checkLive().catch(() => {}); });
chrome.notifications?.onClicked.addListener(id => {
  const login = id.match(/^live:([a-z0-9_]{1,25}):/)?.[1];
  if (login) chrome.tabs.create({ url: `https://www.twitch.tv/${login}` });
  chrome.notifications.clear(id);
});
chrome.permissions?.onAdded.addListener(() => { scheduleLive().then(() => checkLive()).catch(() => {}); });

// ---- Settings sync across computers ----------------------------------------
// When "Sync settings" is on, preferences are mirrored to chrome.storage.sync.
// The first computer to switch it on uploads; others adopt what is there.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function pushSync(settings) {
  if (!chrome.storage.sync) return;
  const { settings: remote } = await chrome.storage.sync.get('settings');
  if (!same(sanitizeSettings(remote), settings)) await chrome.storage.sync.set({ settings, syncedAt: Date.now() });
}
chrome.storage.onChanged?.addListener(async (changes, area) => {
  try {
    if (area === 'local' && changes.settings) {
      await scheduleLive();
      const before = sanitizeSettings(changes.settings.oldValue);
      const after = sanitizeSettings(changes.settings.newValue);
      if (!after.syncSettings || !chrome.storage.sync) return;
      if (!before.syncSettings) {
        const { settings: remote } = await chrome.storage.sync.get('settings');
        if (remote?.syncSettings) { await chrome.storage.local.set({ settings: { ...sanitizeSettings(remote), syncSettings: true } }); return; }
      }
      await pushSync(after);
    }
    if (area === 'local' && changes.favourites) checkLive().catch(() => {});
    if (area === 'sync' && changes.settings?.newValue) {
      const { settings: local } = await chrome.storage.local.get('settings');
      const current = sanitizeSettings(local);
      const incoming = { ...sanitizeSettings(changes.settings.newValue), syncSettings: true };
      if (current.syncSettings && !same(current, incoming)) await chrome.storage.local.set({ settings: incoming });
    }
  } catch {}
});
chrome.runtime.onStartup?.addListener(() => { scheduleLive().catch(() => {}); });
scheduleLive().catch(() => {});
