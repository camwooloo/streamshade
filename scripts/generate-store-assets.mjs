import { chromium } from 'playwright';
import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DEFAULTS } from '../extension/shared.js';
import { installHomeFixture, favourites } from './store-home-fixture.mjs';

const output = path.resolve('Chrome Web Store Uploads');
await mkdir(output, { recursive: true });
const extensionPath = path.resolve('dist/streamshade');
const browser = await chromium.launchPersistentContext(path.resolve('artifacts/.store-capture-profile'), {
  executablePath: process.env.STREAMSHADE_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true, viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1,
  args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
});
const manifest = JSON.parse(await readFile('dist/streamshade/manifest.json', 'utf8'));
const exported = [];
async function save(page, filename, width, height) {
  await page.evaluate(() => document.fonts.ready);
  const buffer = await page.screenshot({ animations: 'disabled' });
  const destination = path.join(output, filename);
  await sharp(buffer).flatten({ background: '#101617' }).removeAlpha().toColourspace('srgb').png({ palette: false, compressionLevel: 9 }).toFile(destination);
  const metadata = await sharp(destination).metadata();
  if (metadata.width !== width || metadata.height !== height || metadata.channels !== 3 || metadata.hasAlpha || metadata.depth !== 'uchar') throw new Error(`Invalid upload format: ${filename}`);
  exported.push({ filename, width, height, channels: metadata.channels, format: '24-bit PNG, no alpha' });
}
try {
  let worker = browser.serviceWorkers().find(w => w.url().endsWith('/background.js'));
  worker ||= await browser.waitForEvent('serviceworker');
  for (let i = 0; i < 50; i++) {
    if (await worker.evaluate(() => Boolean(globalThis.chrome?.storage?.local))) {
      if (await worker.evaluate(async () => Boolean((await chrome.storage.local.get('settings')).settings))) break;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  await worker.evaluate(async defaults => chrome.storage.local.set({ settings: defaults, stats: { breaks: 0, claims: 0 }, onboarding: { startedAt: 1, completedAt: 1, version: 2 } }), DEFAULTS);
  const base = `chrome-extension://${new URL(worker.url()).host}`;
  const options = await browser.newPage();
  await options.goto(`${base}/ui/options.html`);
  await options.locator('#mode-adaptive').waitFor();
  await options.evaluate(async () => { await document.fonts.ready; scrollTo(0, 0); await new Promise(requestAnimationFrame); });

  // Section images for the composed feature screenshots. Opening the real
  // disclosure panels below gives the last sections room to align at the top.
  await options.locator('#about details').evaluateAll(details => details.forEach(item => { item.open = true; }));
  const sectionImage = async id => {
    await options.evaluate(id => { const element = document.getElementById(id); scrollTo(0, element.getBoundingClientRect().top + scrollY - 32); }, id);
    await options.waitForFunction(id => document.querySelector('.nav-link.active')?.hash === '#' + id, id);
    const element = options.locator('#' + id);
    const box = await element.boundingBox();
    return `data:image/png;base64,${(await options.screenshot({ animations: 'disabled', clip: { x: box.x, y: box.y, width: box.width, height: Math.min(box.height, 640) } })).toString('base64')}`;
  };
  const playerImage = await sectionImage('player');
  const chatImage = await sectionImage('chat-plus');
  await mkdir('artifacts', { recursive: true });
  await writeFile('artifacts/store-chat.png', Buffer.from(chatImage.split(',')[1], 'base64'));


  const popup = await browser.newPage();
  await popup.setViewportSize({ width: 400, height: 600 });
  await popup.goto(`${base}/ui/popup.html`);
  await popup.locator('#all-settings').waitFor();
  await popup.evaluate(() => document.fonts.ready);
  await mkdir('artifacts', { recursive: true });
  await writeFile('artifacts/store-popup.png', await popup.screenshot({ animations: 'disabled' }));
  await popup.evaluate(async () => { document.querySelector('#group-player').open = true; await document.fonts.ready; document.querySelector('.popup-main').scrollTo(0, document.querySelector('.popup-section-heading:nth-of-type(2)')?.offsetTop - 12 || 250); await new Promise(requestAnimationFrame); });
  const popupImage = `data:image/png;base64,${(await popup.screenshot({ animations: 'disabled' })).toString('base64')}`;
  // Popup's channel sidebar group, for the favourites screenshot.
  await popup.evaluate(async () => {
    document.querySelectorAll('.popup-main details').forEach(item => { item.open = false; });
    const group = document.querySelector('#favouriteChannels').closest('details, section');
    if (group.tagName === 'DETAILS') group.open = true;
    await new Promise(requestAnimationFrame);
    document.querySelector('.popup-main').scrollTo(0, group.offsetTop - 12);
    await new Promise(requestAnimationFrame);
  });
  const popupSidebarShot = await popup.screenshot({ animations: 'disabled' });
  await writeFile('artifacts/store-popup-sidebar.png', popupSidebarShot);
  const popupSidebarImage = `data:image/png;base64,${popupSidebarShot.toString('base64')}`;

  // The Watch wall home page on a mock Twitch front page with made-up channels.
  await worker.evaluate(async ({ defaults, favourites }) => chrome.storage.local.set({ settings: { ...defaults, experimentalHome: true }, favourites }), { defaults: DEFAULTS, favourites });
  await installHomeFixture(browser);
  const twitch = await browser.newPage();
  await twitch.setViewportSize({ width: 1440, height: 900 });
  await twitch.goto('https://www.twitch.tv/');
  await twitch.waitForFunction(() => document.querySelectorAll('#ss-home .ss-home-tile').length >= 4 && document.querySelector('.ss-fav-section') && [...document.images].every(img => img.complete), null, { timeout: 20000 });
  await twitch.evaluate(() => document.fonts.ready);
  await twitch.waitForTimeout(500);
  // Raw captures are also kept for the promo video (promo-video/render.mjs).
  await mkdir('artifacts', { recursive: true });
  const homeShot = await twitch.screenshot({ animations: 'disabled' });
  const favShot = await twitch.screenshot({ animations: 'disabled', clip: { x: 0, y: 51, width: 240, height: 380 } });
  await writeFile('artifacts/store-home.png', homeShot);
  await writeFile('artifacts/store-favourites.png', favShot);
  const homeImage = `data:image/png;base64,${homeShot.toString('base64')}`;
  const favImage = `data:image/png;base64,${favShot.toString('base64')}`;
  await worker.evaluate(async defaults => chrome.storage.local.set({ settings: defaults, favourites: [] }), DEFAULTS);
  const mark = `data:image/svg+xml;base64,${(await readFile('extension/icons/mark.svg')).toString('base64')}`;
  const sans = `data:font/woff2;base64,${(await readFile('extension/fonts/manrope-latin-600-normal.woff2')).toString('base64')}`;
  const mono = `data:font/woff2;base64,${(await readFile('extension/fonts/dm-mono-latin-400-normal.woff2')).toString('base64')}`;
  const style = `@font-face{font-family:Manrope;src:url('${sans}')}@font-face{font-family:Mono;src:url('${mono}')}*{box-sizing:border-box}body{margin:0;background:#101617;color:#edf3ee;font-family:Manrope,sans-serif;overflow:hidden}.canvas{position:relative;width:100vw;height:100vh;overflow:hidden}.brand{display:flex;gap:12px;align-items:center;font-size:25px;letter-spacing:-1px}.brand img{width:43px;height:43px}.brand b{font-weight:600}.brand b span{color:#b9f6cf}.eyebrow{font:10px Mono,monospace;letter-spacing:2px;color:#a1b8ad}.mint{color:#b9f6cf}h1{font-size:66px;line-height:1.08;letter-spacing:-3px;font-weight:600;margin:22px 0}p{font-size:16px;line-height:1.8;color:#a7b9b0}.rings{position:absolute;right:-35px;top:30px;width:660px;height:660px;border:1px solid #3a5243;border-radius:50%;opacity:.5}.rings:before,.rings:after{content:'';position:absolute;border:1px solid #3a5243;border-radius:50%;inset:65px}.rings:after{inset:130px}.spark{position:absolute;color:#95bfa1;font:32px Mono}.popup-frame{position:absolute;padding:8px;border:1px solid #57745e;border-radius:18px;background:#1e3026;box-shadow:0 30px 75px #0007}.popup-frame img{display:block;width:100%;height:auto;border-radius:11px}.rule{height:1px;background:#35483c}.foot{font:10px Mono;color:#89a391;letter-spacing:1px}.pill{display:inline-flex;padding:8px 11px;border:1px solid #45624e;border-radius:5px;color:#b9f6cf;font:10px Mono;letter-spacing:.3px}`;
  async function render(width, height, body, extra = '') {
    const page = await browser.newPage();
    await page.setViewportSize({ width, height });
    await page.setContent(`<html><head><style>${style}${extra}</style></head><body><main class="canvas">${body}</main></body></html>`);
    await page.evaluate(() => Promise.all([...document.images].map(img => img.decode())));
    return page;
  }
  const brand = `<div class="brand"><img src="${mark}" alt=""><b>streamshade<span>.</span></b></div>`;
  const quick = await render(1280, 800, `<div class="rings"></div><span class="spark" style="right:66px;top:73px">+</span><div style="position:absolute;left:76px;top:65px">${brand}</div><div style="position:absolute;left:76px;top:222px;width:540px"><div class="eyebrow">YOUR TWITCH COMPANION</div><h1>Every setting.<br><span class="mint">One click away.</span></h1><p>Change anything from the toolbar.<br>No new tabs, no digging through menus.</p><div style="display:flex;gap:9px;margin-top:27px"><span class="pill">PLAYER</span><span class="pill">CHAT</span><span class="pill">FAVOURITES</span><span class="pill">DROPS</span></div><div class="rule" style="margin:42px 0 18px;width:420px"></div><span class="foot">NO ACCOUNT. NO ANALYTICS.</span></div><div class="popup-frame" style="right:93px;top:72px;width:420px"><img src="${popupImage}" alt="Streamshade toolbar popup"></div><span class="foot" style="position:absolute;bottom:31px;left:76px">STREAMSHADE ${manifest.version} · ACTUAL EXTENSION INTERFACE</span>`);
  await save(quick, 'Screenshot-02-Quick-Controls-1280x800.png', 1280, 800);

  const home = await render(1280, 800, `<div style="position:absolute;left:62px;top:44px">${brand}</div><div style="position:absolute;right:62px;top:52px;text-align:right"><div class="eyebrow">OPTIONAL · EXPERIMENTAL</div></div><div style="position:absolute;left:62px;top:118px;width:420px"><h1 style="font-size:48px;margin:0">Your channels,<br><span class="mint">front and centre.</span></h1></div><p style="position:absolute;left:62px;top:250px;width:330px;margin:0">A Watch wall instead of Twitch's recommendations: live favourites first, then the channels you follow. Plus schedules, drops and your categories.</p><div style="position:absolute;left:62px;top:400px;width:340px;display:flex;gap:9px;flex-wrap:wrap"><span class="pill">WATCH TOGETHER</span><span class="pill">SCHEDULE</span><span class="pill">DROPS</span><span class="pill">FOLLOWED CATEGORIES</span><span class="pill">3 LAYOUTS</span></div><div class="popup-frame" style="left:430px;right:40px;top:118px;padding:6px"><img src="${homeImage}" alt="Streamshade Watch wall home page"></div><span class="foot" style="position:absolute;bottom:31px;left:62px">ACTUAL EXTENSION INTERFACE · DEMO CHANNELS</span>`);
  await save(home, 'Screenshot-01-Watch-Wall-Home-1280x800.png', 1280, 800);
  const fav = await render(1280, 800, `<div class="rings" style="left:-180px;right:auto;top:180px"></div><div style="position:absolute;left:62px;top:56px">${brand}</div><div style="position:absolute;left:62px;top:200px;width:430px"><div class="eyebrow">FAVOURITES</div><h1 style="font-size:53px">Favourites<br><span class="mint">first.</span></h1><p>Star a channel to pin it at the top of your sidebar. Get a desktop alert when a favourite goes live, and hide the clutter you never asked for.</p><div style="display:flex;gap:9px;margin-top:22px;flex-wrap:wrap"><span class="pill">GO-LIVE ALERTS</span><span class="pill">SHOW ALL FOLLOWED</span><span class="pill">NO SPONSORED</span></div></div><div class="popup-frame" style="left:520px;top:120px;width:300px;padding:6px"><img src="${favImage}" alt="Favourite Channels section in the Twitch sidebar"></div><div class="popup-frame" style="right:56px;top:72px;width:360px"><img src="${popupSidebarImage}" alt="Channel sidebar settings in the Streamshade popup"></div><span class="foot" style="position:absolute;bottom:31px;left:62px">ACTUAL EXTENSION INTERFACE · DEMO CHANNELS</span>`);
  await save(fav, 'Screenshot-03-Favourites-1280x800.png', 1280, 800);
  const feature = (eyebrow, title, copy, image, foot) => `<div style="position:absolute;left:62px;top:56px">${brand}</div><div style="position:absolute;left:62px;top:212px;width:400px"><div class="eyebrow">${eyebrow}</div><h1 style="font-size:53px">${title}</h1><p style="max-width:345px">${copy}</p><div class="rule" style="margin:35px 0 20px;width:320px"></div><span class="foot">${foot}</span></div><div class="popup-frame" style="left:503px;right:45px;top:70px;bottom:70px;padding:25px;background:#101617;overflow:hidden"><img src="${image}" alt="Actual Streamshade settings" style="border-radius:0"></div><span class="foot" style="position:absolute;bottom:35px;left:62px">ACTUAL STREAMSHADE SETTINGS</span>`;
  const player = await render(1280, 800, feature('PLAYER UPGRADES', 'Smoother<br><span class="mint">watching.</span>', 'Lock your quality. Catch up to live.<br>Rewind, screenshots, sleep timer<br>and picture-in-picture.', playerImage, 'LESS FIDDLING. MORE WATCHING.'));
  await save(player, 'Screenshot-04-Player-Upgrades-1280x800.png', 1280, 800);
  const chatShot = await render(1280, 800, feature('CHAT FILTERS', 'Only the chat<br><span class="mint">you want.</span>', 'Highlight your name and keywords.<br>Hide spoilers, bots and Bits prompts.<br>Bigger, easier-to-read text.', chatImage, 'YOUR CHAT. YOUR RULES.'));
  await save(chatShot, 'Screenshot-05-Chat-Filters-1280x800.png', 1280, 800);

  const small = await render(440, 280, `<div style="position:absolute;left:28px;top:25px">${brand}</div><div class="rings" style="width:250px;height:250px;right:-140px;top:80px"></div><h1 style="position:absolute;left:28px;top:76px;font-size:43px;letter-spacing:-2px;margin:0">Your Twitch.<br><span class="mint">Your way.</span></h1><div class="rule" style="position:absolute;left:28px;right:28px;bottom:51px"></div><span class="foot" style="position:absolute;left:28px;bottom:28px;font-size:9px;letter-spacing:.2px">PLAYER · CHAT · FAVOURITES</span><span class="spark" style="right:39px;top:109px">✦</span>`, '.brand{font-size:21px;gap:9px}.brand img{width:32px;height:32px}');
  await save(small, 'Small-Promo-Tile-440x280.png', 440, 280);

  const marquee = await render(1400, 560, `<div class="rings" style="right:0;top:-90px"></div><div style="position:absolute;left:68px;top:47px">${brand}</div><div style="position:absolute;left:68px;top:158px"><div class="eyebrow">MAKE YOURSELF AT HOME ON TWITCH</div><h1 style="font-size:66px">A little less noise.<br><span class="mint">A lot more live.</span></h1><p style="margin-top:25px">Favourites first. A calmer chat. A smarter player.</p></div><div class="popup-frame" style="width:320px;right:115px;top:31px;transform:rotate(4deg)"><img src="${popupImage}" alt="Streamshade popup"></div><span class="spark" style="right:48px;top:100px">+</span><span class="spark" style="right:485px;bottom:64px">✦</span><span class="foot" style="position:absolute;left:68px;bottom:39px">YOUR TWITCH COMPANION</span>`);
  await save(marquee, 'Marquee-Promo-Tile-1400x560.png', 1400, 560);
  await writeFile(path.join(output, 'UPLOAD-GUIDE.txt'), `STREAMSHADE — CHROME WEB STORE IMAGES\n\nScreenshots field: upload Screenshot-01 through Screenshot-05, in that order.\nSmall promo tile field: Small-Promo-Tile-440x280.png\nMarquee promo tile field: Marquee-Promo-Tile-1400x560.png\n\nAll seven files are 24-bit RGB PNGs with no transparency, at the exact requested sizes.\nScreenshots use the actual v${manifest.version} extension with default preferences and zero counters in a separate test profile. No Twitch account, chats, or private user data are shown. Screenshots 01 and 03 show the actual Watch wall home page and favourites sidebar on a mock Twitch page with made-up channels. Screenshot 02 combines the actual popup with explanatory artwork. Promo tiles use the original Streamshade artwork and actual popup.\n\nThe marquee tile is optional. The five screenshots fill the maximum allowed slots.\n`);
  await writeFile(path.join(output, 'image-validation.json'), JSON.stringify(exported, null, 2));
  console.log(JSON.stringify(exported, null, 2));
} finally { await browser.close(); }
