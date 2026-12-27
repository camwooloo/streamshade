// The new home page's own standout section, shared by the settings page and
// the toolbar popup. Its layout choices live in the separate `home` key.
import { homeControls } from './home-controls.js';

const sketch = `<div class="home-feature-sketch" aria-hidden="true"><div class="home-feature-wall"><i class="fav"></i><i class="fav"></i><i></i><i></i></div><div class="home-feature-side"><b></b><b></b><b></b><b></b></div><div class="home-feature-strip"><span></span><span></span><span></span><span></span><span></span></div></div>`;

export function homeFeature(toggle, icon, { popup = false } = {}) {
  const guide = `<a class="setting-row" href="home.html" target="_blank"><span class="setting-icon">${icon('info')}</span><span class="setting-copy"><strong>How the new home page works</strong><span>A short guide, with a preview of the layout.</span></span><span class="setting-icon">${icon('chevron')}</span></a>`;
  const toggleRow = toggle('experimentalHome', 'Use the new home page', 'Your favourites and followed channels in sidebar order, schedules, drops and the categories you follow. No recommendations unless you add them back.', 'screen');
  if (popup) {
    return `<section class="home-feature home-feature--popup" id="home"><div class="home-feature-head"><span class="home-feature-badge">NEW</span><strong>Home page</strong><span class="home-feature-tag">EXPERIMENTAL</span></div><div class="settings-list">${toggleRow}</div><details class="home-feature-more" id="home-more"><summary><span>Layout, tiles and sections</span>${icon('chevron')}</summary><div class="settings-list">${homeControls(icon)}${guide}</div></details></section>`;
  }
  return `<section class="extras-panel home-feature" id="home"><div class="home-feature-hero"><div><span class="eyebrow"><span class="home-feature-badge">NEW</span> HOME PAGE / EXPERIMENTAL</span><h2>A home page that’s <em>all yours.</em></h2><p>Replace Twitch’s front page with the channels you chose. Pick a layout, how many tiles, and which sections to show.</p></div>${sketch}</div><div class="settings-list">${toggleRow}${guide}</div><h3 class="home-feature-sub">Make it yours</h3><div class="settings-list">${homeControls(icon)}</div></section>`;
}
