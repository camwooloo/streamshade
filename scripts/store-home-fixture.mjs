// Fictional Twitch data for the store screenshots of the Watch wall home page
// and favourite channels. Every channel, game and title here is made up; the
// interface around them is the real extension.
const now = Date.now();
const hoursAgo = hours => new Date(now - hours * 3600000).toISOString();
const palette = { nightowl: [262, 38], pixelpilot: [196, 70], cozybrew: [28, 64], ironvale: [148, 52], mapleminute: [8, 62], lunarloop: [228, 54], quietstorm: [176, 46], basslinebee: [318, 50], tidewatch: [205, 40] };

export function previewSvg(url) {
  const login = (url.match(/live_user_([a-z0-9_]+)/) || url.match(/user\/([a-z0-9_]+)/) || [])[1] || '';
  const [hue, light] = palette[login] || [[...url].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 360, 45];
  if (/user\//.test(url)) return `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 70% ${light + 8}%)"/><stop offset="1" stop-color="hsl(${hue + 40} 60% ${light - 18}%)"/></linearGradient></defs><rect width="120" height="120" fill="url(#g)"/><circle cx="60" cy="48" r="22" fill="hsl(${hue} 40% 92% / .85)"/><ellipse cx="60" cy="112" rx="40" ry="30" fill="hsl(${hue} 40% 92% / .85)"/></svg>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 55% ${light - 22}%)"/><stop offset="1" stop-color="hsl(${hue + 50} 60% ${Math.max(8, light - 38)}%)"/></linearGradient><radialGradient id="l" cx=".75" cy=".25" r=".6"><stop offset="0" stop-color="hsl(${hue + 20} 90% 75% / .55)"/><stop offset="1" stop-color="transparent"/></radialGradient></defs><rect width="640" height="360" fill="url(#g)"/><rect width="640" height="360" fill="url(#l)"/><path d="M0 290 C120 230 220 320 340 260 S560 210 640 250 V360 H0Z" fill="hsl(${hue} 50% 12% / .55)"/><rect x="430" y="196" width="170" height="130" rx="10" fill="hsl(${hue} 30% 10% / .6)"/><circle cx="515" cy="245" r="26" fill="hsl(${hue} 30% 85% / .8)"/><ellipse cx="515" cy="318" rx="52" ry="34" fill="hsl(${hue} 30% 85% / .8)"/></svg>`;
}

const user = (login, displayName, viewers, game, hours, title) => ({ login, displayName, profileImageURL: `https://static-cdn.jtvnw.net/user/${login}.png`, stream: { title, createdAt: hoursAgo(hours), viewersCount: viewers, previewImageURL: `https://static-cdn.jtvnw.net/previews-ttv/live_user_${login}-640x360.jpg`, game: { displayName: game, name: game } } });
const followed = [
  user('nightowl', 'NightOwl', 2840, 'Starfall Tactics', 2.4, 'Blind run, part 6: the frozen moon'),
  user('pixelpilot', 'PixelPilot', 1210, 'Neon Drift', 1.1, 'Time trials until I hit gold'),
  user('cozybrew', 'CozyBrew', 640, 'Cozy Acres', 3.6, 'Harvest day 41, coffee and chill'),
  user('ironvale', 'IronvaleRuns', 5200, 'Ironvale', 0.5, 'Any% attempts, new route'),
  user('lunarloop', 'LunarLoop', 320, 'Music', 0.2, 'Late night synth session'),
  user('quietstorm', 'QuietStorm', 95, 'Art', 4.2, 'Painting a lighthouse')
];
export const favourites = [
  { login: 'nightowl', name: 'NightOwl', avatar: 'https://static-cdn.jtvnw.net/user/nightowl.png' },
  { login: 'pixelpilot', name: 'PixelPilot', avatar: 'https://static-cdn.jtvnw.net/user/pixelpilot.png' },
  { login: 'cozybrew', name: 'CozyBrew', avatar: 'https://static-cdn.jtvnw.net/user/cozybrew.png' },
  { login: 'mapleminute', name: 'MapleMinute', avatar: 'https://static-cdn.jtvnw.net/user/mapleminute.png' }
];

function reply(op) {
  switch (op.operationName) {
    case 'StreamshadeHomeFollowed': return { data: { currentUser: { login: 'viewer', followedLiveUsers: { edges: followed.map(node => ({ node })) } } } };
    case 'StreamshadeHomeFavourites': return { data: { users: op.variables.logins.map(login => followed.find(item => item.login === login) || { login, displayName: 'MapleMinute', profileImageURL: `https://static-cdn.jtvnw.net/user/${login}.png`, stream: null, lastBroadcast: { startedAt: hoursAgo(20) } }) } };
    case 'StreamshadeHomeDrops': return { data: { currentUser: { dropCampaigns: [{ id: 'c1', name: 'Season 4 Ember Cloak', status: 'ACTIVE', endAt: new Date(now + 3 * 86400000).toISOString(), game: { displayName: 'Ironvale', name: 'Ironvale' } }, { id: 'c2', name: 'Drift Week Decals', status: 'ACTIVE', endAt: new Date(now + 6 * 86400000).toISOString(), game: { displayName: 'Neon Drift', name: 'Neon Drift' } }] } } };
    case 'StreamshadeHomeInventory': return { data: { currentUser: { inventory: { dropCampaignsInProgress: [{ id: 'c1', timeBasedDrops: [{ requiredMinutesWatched: 120, self: { currentMinutesWatched: 120 } }, { requiredMinutesWatched: 120, self: { currentMinutesWatched: 50 } }] }] } } } };
    case 'StreamshadeHomeDropStreams': return { data: { game: { streams: { edges: [
      { node: { title: 'Drops all day, every day', createdAt: hoursAgo(30), viewersCount: 410, previewImageURL: '', broadcaster: { login: 'tidewatch', displayName: 'TidewatchTV', profileImageURL: 'https://static-cdn.jtvnw.net/user/tidewatch.png' }, freeformTags: [{ name: '247' }] } },
      { node: { title: 'Any% attempts, new route', createdAt: hoursAgo(0.5), viewersCount: 5200, previewImageURL: '', broadcaster: { login: 'ironvale', displayName: 'IronvaleRuns', profileImageURL: 'https://static-cdn.jtvnw.net/user/ironvale.png' }, freeformTags: [] } },
      { node: { title: 'Ranked grind', createdAt: hoursAgo(2), viewersCount: 18000, previewImageURL: '', broadcaster: { login: 'basslinebee', displayName: 'BasslineBee', profileImageURL: 'https://static-cdn.jtvnw.net/user/basslinebee.png' }, freeformTags: [] } }
    ] } } } };
    case 'StreamshadeHomeCategories': return { data: { games: { edges: [['Just Chatting', 'just-chatting', 312000], ['Ironvale', 'ironvale', 121000], ['Neon Drift', 'neon-drift', 54000], ['Starfall Tactics', 'starfall-tactics', 31000], ['Cozy Acres', 'cozy-acres', 22000], ['Music', 'music', 18000]].map(([displayName, slug, viewersCount]) => ({ node: { name: displayName, slug, displayName, viewersCount, boxArtURL: `https://static-cdn.jtvnw.net/ttv-boxart/${slug}-144x192.jpg` } })) } } };
    case 'StreamshadeHomeSchedule': return { data: { currentUser: { follows: { edges: [
      { node: { login: 'mapleminute', displayName: 'MapleMinute', profileImageURL: 'https://static-cdn.jtvnw.net/user/mapleminute.png', channel: { schedule: { segments: [{ startAt: new Date(now + 50 * 60000).toISOString(), title: 'Speedrun Sunday', categories: [{ displayName: 'Ironvale' }] }] } } } },
      { node: { login: 'tidewatch', displayName: 'TidewatchTV', profileImageURL: 'https://static-cdn.jtvnw.net/user/tidewatch.png', channel: { schedule: { segments: [{ startAt: new Date(now + 3 * 3600000).toISOString(), title: 'Community night', categories: [{ displayName: 'Just Chatting' }] }] } } } }
    ] } } } };
    default: return { data: { user: { stream: { createdAt: hoursAgo(1) } } } };
  }
}

const sidebarCard = (item, live) => `<div><div class="side-nav-card"><a class="side-nav-card__link" href="/${item.login}"><div class="side-nav-card__avatar"><img src="https://static-cdn.jtvnw.net/user/${item.login}.png" alt=""></div><div data-a-target="side-nav-card-metadata"><div class="side-nav-card__title"><p data-a-target="side-nav-title" title="${item.displayName}">${item.displayName}</p></div><div class="side-nav-card__metadata"><p title="${item.stream?.game.displayName || ''}">${item.stream?.game.displayName || 'Offline'}</p></div></div><div class="side-nav-card__live-status" data-a-target="side-nav-live-status">${live ? `<div><div class="tw-channel-status-indicator"></div><p>Live</p><div><span aria-hidden="true">${(item.stream.viewersCount / 1000).toFixed(1)}K</span></div></div>` : '<span>Offline</span>'}</div></a></div></div>`;
const page = `<!doctype html><html class="tw-root--theme-dark"><head><style>
body{margin:0;background:#0e0e10;color:#efeff1;font-family:Inter,system-ui,sans-serif}
.top-nav{height:50px;background:#18181b;border-bottom:1px solid #000;display:flex;align-items:center;padding:0 16px;gap:18px;font-weight:600}
.top-nav i{display:inline-block;width:28px;height:28px;border-radius:6px;background:#3a3a3d}
.layout{display:flex;height:calc(100vh - 51px)}
.side-nav{width:240px;background:#1f1f23;padding:10px 0;overflow:hidden;flex-shrink:0}
.side-nav h2{font-size:13px;text-transform:uppercase;letter-spacing:.4px;margin:6px 10px 8px;color:#efeff1}
.side-nav-card__link{display:flex;align-items:center;gap:10px;padding:5px 10px;color:#efeff1;text-decoration:none}
.side-nav-card__avatar img{width:30px;height:30px;border-radius:50%;display:block}
[data-a-target="side-nav-card-metadata"]{flex:1;min-width:0}
.side-nav-card__title p{margin:0;font-size:14px;font-weight:600}.side-nav-card__metadata p{margin:0;font-size:13px;color:#adadb8}
.side-nav-card__live-status{font-size:13px;color:#adadb8}.side-nav-card__live-status>div{display:flex;align-items:center;gap:5px}.side-nav-card__live-status p{display:none}
.tw-channel-status-indicator{width:8px;height:8px;border-radius:50%;background:#eb0400}
.twilight-main{flex:1;overflow:auto}
</style></head><body><nav class="top-nav"><i></i><span>Following</span><span>Browse</span></nav><div class="layout"><nav class="side-nav"><div class="side-nav-section" id="followed"><h2>Followed Channels</h2><div>${followed.map(item => sidebarCard(item, true)).join('')}</div></div></nav><main class="twilight-main"><div class="root-scrollable__wrapper"><div class="front-page-carousel">Recommended</div></div></main></div></body></html>`;

export async function installHomeFixture(context) {
  await context.route('https://static-cdn.jtvnw.net/**', route => route.fulfill({ contentType: 'image/svg+xml', body: previewSvg(route.request().url()) }));
  await context.route('https://www.twitch.tv/', route => route.fulfill({ contentType: 'text/html', body: page }));
  await context.route('https://gql.twitch.tv/gql', route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } });
    const body = route.request().postDataJSON();
    return route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(Array.isArray(body) ? body.map(reply) : reply(body)) });
  });
}
