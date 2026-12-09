// Agentic-browser Instagram sync: posts, live stories and highlights.
// Uses a logged-in Playwright session and the same web endpoints the IG site calls itself.
import { openBrowser } from './lib/browser.mjs';
import fs from 'node:fs/promises';
import { download, UA } from './lib/media.mjs';
import { readJson, writeJson, exists, p, jitter } from './lib/state.mjs';
import { parseInstagramSession } from './lib/ig-session.mjs';
import { fetchInstagramJson, requireProfile, validateProfilePage } from './lib/ig-profile.mjs';
import { collectProfilePostLinks, queuePagePosts, readPagePost } from './lib/ig-page-posts.mjs';

const TARGET = process.env.IG_TARGET || 'dancelikeprince';
const MAX_PAGES = Number(process.env.IG_MAX_PAGES || 3);
const APP_ID = '936619743392459';

async function loadState() {
  if (process.env.IG_STORAGE_STATE) {
    return parseInstagramSession(process.env.IG_STORAGE_STATE, { base64: true });
  }
  if (await exists('data/ig-state.json')) return parseInstagramSession(await fs.readFile(p('data/ig-state.json'), 'utf8'));
  return undefined;
}

function bestImage(m) {
  return m.image_versions2?.candidates?.[0]?.url || m.display_url || null;
}
function bestVideo(m) {
  return m.video_versions?.[0]?.url || null;
}

async function saveMedia(m, dir, i) {
  const out = { image: null, video: null };
  out.image = await download(bestImage(m), `${dir}/${i}`);
  if (m.media_type === 2 || m.video_versions) out.video = await download(bestVideo(m), `${dir}/${i}`, 'video');
  return out;
}

async function main() {
  let storageState;
  try {
    storageState = await loadState();
  } catch (error) {
    console.error('::error::Could not load Instagram storage state:', error.message);
    process.exitCode = 1;
    return;
  }
  if (!storageState) console.warn('[ig] no session – public data only, likely to be limited');

  const browser = await openBrowser({ headless: true, args: ['--disable-blink-features=AutomationControlled'] });
  try {
    await sync(browser, storageState);
  } finally {
    await browser.close();
  }
}

async function sync(browser, storageState) {
  const context = await browser.newContext({
    storageState,
    userAgent: UA,
    locale: 'en-US',
    viewport: { width: 1280, height: 900 },
  });
  await context.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => undefined }));
  const page = await context.newPage();

  const navigation = await page.goto(`https://www.instagram.com/${encodeURIComponent(TARGET)}/`, {
    waitUntil: 'domcontentloaded', timeout: 60000,
  });
  await jitter();
  const pageStatus = navigation?.status();
  validateProfilePage(page.url(), pageStatus);

  const api = async (path) => {
    await jitter(1200, 3500);
    return page.evaluate(fetchInstagramJson, { path, appId: APP_ID });
  };

  const seen = await readJson('data/seen.json', { posts: [], stories: [] });
  const seenPosts = new Set(seen.posts);
  const seenStories = new Set(seen.stories);
  const pending = await readJson('data/new-posts.json', []);

  // ---- Profile ----
  const profile = await api(`/api/v1/users/web_profile_info/?username=${encodeURIComponent(TARGET)}`);
  if (profile?.__error === 404 && profile.__reason === 'http' && pageStatus === 200) {
    validateProfilePage(page.url());
    console.warn('[ig] profile endpoint returned HTTP 404; trying the visible profile grid');
    const links = await collectProfilePostLinks(page, MAX_PAGES);
    if (!links.length) {
      throw new Error('Instagram profile endpoint returned HTTP 404 and the visible grid contained no post links. Check that you can see the posts in your desktop browser.');
    }
    let failures = 0;
    const added = await queuePagePosts(links, seenPosts, pending,
      (link) => readPagePost(page, link, download),
      (link, error) => {
        failures++;
        console.warn(`[ig] could not import post ${link.id}: ${error.message}`);
      });
    if (failures && !added) throw new Error('Instagram displayed post links, but none of the new posts could be imported. See the post warnings above.');
    await writeJson('data/new-posts.json', pending);
    await writeJson('data/seen.json', { ...seen, posts: [...seenPosts] });
    console.log(`[ig] grid fallback: ${links.length} discovered, ${added} new posts, ${pending.length} pending, ${failures} failed; live stories and highlights skipped`);
    return;
  }
  const user = requireProfile(profile, pageStatus);
  const avatar = await download(user.profile_pic_url_hd || user.profile_pic_url, 'media/ig/profile/avatar');
  await writeJson('src/data/profile.json', {
    username: user.username,
    fullName: user.full_name || user.username,
    biography: user.biography || '',
    avatar: avatar || '',
    followers: user.edge_followed_by?.count || 0,
    posts: user.edge_owner_to_timeline_media?.count || 0,
    externalUrl: user.external_url || '',
  });
  const userId = user.id;

  // ---- Posts ----
  let maxId = '';
  let added = 0;
  for (let pg = 0; pg < MAX_PAGES; pg++) {
    const feed = await api(`/api/v1/feed/user/${userId}/?count=12${maxId ? `&max_id=${maxId}` : ''}`);
    if (feed.__error) {
      console.warn('[ig] feed error', feed.__error);
      break;
    }
    const items = feed.items || [];
    let fresh = 0;
    for (const it of items) {
      const code = it.code;
      if (seenPosts.has(code)) continue;
      fresh++;
      const nodes = it.carousel_media?.length ? it.carousel_media : [it];
      const images = [];
      const videos = [];
      const media = [];
      for (let i = 0; i < nodes.length; i++) {
        const r = await saveMedia(nodes[i], `media/ig/${code}`, i);
        if (r.image) images.push(r.image);
        if (r.video) videos.push(r.video);
        if (r.video) media.push({ type: 'video', src: r.video, poster: r.image || undefined });
        else if (r.image) media.push({ type: 'image', src: r.image });
      }
      pending.push({
        id: code,
        url: `https://www.instagram.com/p/${code}/`,
        takenAt: new Date(it.taken_at * 1000).toISOString(),
        caption: it.caption?.text || '',
        location: it.location?.name || '',
        images,
        videos,
        media,
      });
      seenPosts.add(code);
      added++;
      console.log('[ig] post', code, `(${images.length} img, ${videos.length} vid)`);
    }
    // Incremental runs stop once a whole page is already known.
    if (!feed.more_available || (fresh === 0 && MAX_PAGES <= 3)) break;
    maxId = feed.next_max_id;
  }

  // ---- Stories + Highlights ----
  const stories = await readJson('src/data/stories.json', []);
  const groupFor = (id, title, cover) => {
    let g = stories.find((s) => s.id === id);
    if (!g) {
      g = { id, title, cover, items: [] };
      stories.push(g);
    }
    if (cover) g.cover = cover;
    return g;
  };
  const ingestReel = async (reel, group) => {
    for (const it of reel?.items || []) {
      const sid = String(it.pk || it.id);
      if (seenStories.has(sid) && group.items.some((x) => x.id === sid)) continue;
      const r = await saveMedia(it, `media/ig/stories/${sid}`, 0);
      if (!r.image && !r.video) continue;
      group.items.push({
        id: sid,
        type: r.video ? 'video' : 'image',
        src: r.video || r.image,
        poster: r.image,
        takenAt: new Date(it.taken_at * 1000).toISOString(),
      });
      seenStories.add(sid);
      console.log('[ig] story', sid, '→', group.title);
    }
    group.items.sort((a, b) => a.takenAt.localeCompare(b.takenAt));
  };

  const live = await api(`/api/v1/feed/reels_media/?reel_ids=${userId}`);
  const liveReel = live?.reels?.[userId] || live?.reels_media?.[0];
  if (liveReel?.items?.length) {
    const day = new Date(liveReel.items[0].taken_at * 1000).toISOString().slice(0, 10);
    const cover = await download(bestImage(liveReel.items[0]), `media/ig/stories/cover-${day}`);
    await ingestReel(liveReel, groupFor(`story-${day}`, `Story · ${day}`, cover));
  }

  const tray = await api(`/api/v1/highlights/${userId}/highlights_tray/`);
  for (const h of tray?.tray || []) {
    const hid = String(h.id); // "highlight:123"
    const cover = await download(
      h.cover_media?.cropped_image_version?.url || h.cover_media?.full_image_version?.url,
      `media/ig/highlights/${hid.replace(/\D/g, '')}`,
    );
    const res = await api(`/api/v1/feed/reels_media/?reel_ids=${encodeURIComponent(hid)}`);
    const reel = res?.reels?.[hid] || res?.reels_media?.[0];
    await ingestReel(reel, groupFor(hid, h.title || 'Highlight', cover));
  }

  // Newest groups first, drop empty ones
  const sorted = stories
    .filter((g) => g.items.length)
    .sort((a, b) => (b.items.at(-1)?.takenAt || '').localeCompare(a.items.at(-1)?.takenAt || ''));

  await writeJson('src/data/stories.json', sorted);
  await writeJson('data/new-posts.json', pending);
  await writeJson('data/seen.json', { posts: [...seenPosts], stories: [...seenStories] });
  console.log(`[ig] done: ${added} new posts, ${pending.length} pending stories to write`);
}

main().catch((e) => {
  console.error('::error::Instagram sync failed:', e.message);
  process.exitCode = 1;
});
