import { homeControls } from './home-controls.js';
export function personalization(toggle, icon) {
  const group = (id, label, title, content) => `<section class="extras-panel personalization-panel" id="${id}"><div class="section-heading"><div><span class="eyebrow">${label}</span><h2>${title}</h2></div></div><div class="settings-list">${content}</div></section>`;
  return group('chat', 'CHAT / THE WAY YOU LIKE IT', 'A nicer place to hang out.',
    toggle('alternatingChat', 'Alternating message backgrounds', 'Subtle stripes make busy conversations easier to follow.', 'wave') +
    toggle('hideChatScrollbar', 'Hide the chat scrollbar', 'A cleaner chat column. Scrolling still works normally.', 'sliders') +
    toggle('chatOnLeft', 'Move chat to the left', 'Put chat left of the player and the channel sidebar on the right.', 'screen') +
    `<label class="setting-row select-row" for="deletedStyle"><span class="setting-icon">${icon('sliders')}</span><span class="setting-copy"><strong>Deleted message style</strong><span>Style messages already received in this tab. Earlier deletions cannot be recovered.</span></span><select id="deletedStyle" data-setting="deletedStyle" aria-label="Deleted message style"><option value="native">Twitch default</option><option value="hidden">Hidden</option><option value="dimmed">Dimmed</option><option value="strikethrough">Strikethrough</option><option value="keep">Keep visible</option></select></label>`
  ) + group('sidebar', 'SIDEBAR / LESS DISTRACTION', 'Just your kind of channels.',
    toggle('sidebarHover', 'Expand channel list on hover', 'Temporarily open a collapsed sidebar. It closes when you leave.', 'arrow') +
    toggle('sidebarPreviews', 'Live previews', 'Hover a live channel in the sidebar to see a small muted preview, its title and how long it has been live.', 'screen') +
    toggle('favouriteChannels', 'Favourite channels', 'Hover a channel and click the star to pin it in a Favourite Channels section at the top.', 'spark') +
    `<label class="setting-row select-row" for="followedCategories"><span class="setting-icon">${icon('screen')}</span><span class="setting-copy"><strong>Followed categories</strong><span>List the games and categories you follow in the sidebar, with how many people are watching.</span></span><select id="followedCategories" data-setting="followedCategories" aria-label="Followed categories in the sidebar"><option value="bottom">Bottom of the sidebar</option><option value="top">Top of the sidebar</option><option value="off">Off</option></select></label>` +
    toggle('steadySidebar', 'Keep sidebar icons in place', 'Channel pictures stay in exactly the same spot when the sidebar opens and closes.', 'arrow') +
    toggle('showAllFollowed', 'Always show all followed channels', 'Open the full followed list without pressing Show More.', 'arrow') +
    toggle('hideViewerCounts', 'Hide sidebar viewer counts', 'Show just the red live dot next to each channel.', 'screen') +
    toggle('hideSidebarScrollbar', 'Hide the sidebar scrollbar', 'A cleaner channel list. Scrolling still works normally.', 'sliders') +
    toggle('hideSponsored', 'Hide sponsored channels', 'Remove channels marked Sponsored from the sidebar.', 'screen') +
    toggle('hideStories', 'Hide Stories', 'Remove Stories from the sidebar and Following page.', 'screen') +
    toggle('hideViewersAlsoWatch', 'Hide “Viewers Also Watch”', 'Clear the extra recommendations from the sidebar.', 'screen') +
    toggle('hideSuggestedChannels', 'Hide suggested live channels', 'Keep the sidebar focused on channels you follow.', 'screen') +
    toggle('hideRecommendedCategories', 'Hide recommended categories', 'Remove category suggestions from the sidebar.', 'screen')
  ) + group('home', 'EXPERIMENTAL / NEW HOME PAGE', 'Only your channels.',
    toggle('experimentalHome', 'Watch wall home page', 'Replace the Twitch front page with your favourites, followed channels in sidebar order, and drops. No recommendations.', 'screen') +
    `<a class="setting-row" href="home.html" target="_blank"><span class="setting-icon">${icon('info')}</span><span class="setting-copy"><strong>How the new home page works</strong><span>A short guide, with a preview of the layout.</span></span><span class="setting-icon">${icon('chevron')}</span></a>` + homeControls(icon)
  ) + group('browsing', 'BROWSING / A QUIETER TWITCH', 'Keep the good bits.',
    toggle('showUptime', 'Show uptime on stream preview cards', 'See how long a stream has been live. Uses Twitch start-time data when available.', 'wave') +
    toggle('pauseFeatured', 'Pause front-page featured streams', 'Stop carousel autoplay on the home page. You can still press play.', 'sound') +
    toggle('hideBits', 'Hide Bits buying', 'Remove Get Bits purchase buttons from the top navigation.', 'spark') +
    toggle('hidePrime', 'Hide the Prime crown', 'Remove Prime offers from the top navigation.', 'shield') +
    toggle('hideTurbo', 'Hide Turbo promotions', 'Remove the top-bar Turbo trial and the ad-free banner above chat.', 'bolt') +
    toggle('hideShoutouts', 'Hide Streamer Shouts', 'Remove the Shouts megaphone from the top bar and shoutout cards from chat.', 'sound') +
    toggle('hideHypeTrains', 'Hide hype trains and gift subs', 'Remove hype train, gift sub and Bonus Round banners from chat, gift sub notices, and hype train labels in the sidebar.', 'spark') +
    toggle('showFarmerLink', 'Twitch Farmer shortcut', 'Add a farm button to the top bar that opens Twitch Farmer.', 'link')
  );
}
