import { validateProfilePage } from './ig-profile.mjs';

const POST_LINKS = 'main a[href*="/p/"], main a[href*="/reel/"], main a[href*="/tv/"]';

function parseUrl(value, base) {
  try { return new URL(value, base); } catch { return null; }
}

export function findPostLinks(hrefs) {
  const posts = new Map();
  for (const href of hrefs) {
    const url = parseUrl(href, 'https://www.instagram.com');
    if (url?.origin !== 'https://www.instagram.com') continue;
    const match = url.pathname.match(/^\/(?:[\w.]+\/)?(?:p|reel|tv)\/([\w-]+)\/?$/);
    if (match && !posts.has(match[1])) {
      posts.set(match[1], { id: match[1], url: `${url.origin}${url.pathname.replace(/\/$/, '')}/` });
    }
  }
  return [...posts.values()];
}

export async function queuePagePosts(links, seen, pending, readPost, onError) {
  let added = 0;
  const queued = new Set(pending.map((post) => post.id));
  for (const link of links) {
    if (seen.has(link.id) || queued.has(link.id)) continue;
    try {
      const post = await readPost(link);
      if (!post) throw new Error('no usable post date or media');
      pending.push({ ...post, ...link });
      seen.add(link.id);
      queued.add(link.id);
      added++;
    } catch (error) {
      onError(link, error);
    }
  }
  return added;
}

export async function collectProfilePostLinks(page, maxPages) {
  const links = page.locator(POST_LINKS);
  try {
    await links.first().waitFor({ state: 'attached', timeout: 15000 });
  } catch (error) {
    if (error.name !== 'TimeoutError') throw error;
    validateProfilePage(page.url());
    return [];
  }
  const discovered = new Map();
  for (let batch = 0; batch < maxPages; batch++) {
    const current = findPostLinks(await links.evaluateAll((nodes) => nodes.map((node) => node.href)));
    for (const link of current) discovered.set(link.id, link);
    if (!current.length || batch + 1 >= maxPages) break;
    const previous = [...discovered.keys()];
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    try {
      await page.waitForFunction(({ selector, ids }) => [...document.querySelectorAll(selector)].some((node) => {
        const id = new URL(node.href).pathname.match(/\/(?:p|reel|tv)\/([\w-]+)\/?$/)?.[1];
        return id && !ids.includes(id);
      }), { selector: POST_LINKS, ids: previous }, { timeout: 5000 });
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error;
      validateProfilePage(page.url());
      break;
    }
  }
  return [...discovered.values()];
}

export async function readPagePost(page, link, download) {
  const navigation = await page.goto(link.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  validateProfilePage(page.url(), navigation?.status(), { label: 'post page' });
  const time = page.locator('main time[datetime], article time[datetime]').first();
  try {
    await time.waitFor({ state: 'attached', timeout: 8000 });
  } catch (error) {
    if (error.name !== 'TimeoutError') throw error;
    validateProfilePage(page.url(), undefined, { label: 'post page' });
  }
  const details = await page.evaluate(() => {
    const property = (name) => document.querySelector(`meta[property="${name}"]`)?.content;
    const time = document.querySelector('main time[datetime], article time[datetime]')?.dateTime;
    const article = document.querySelector('main article, article');
    const video = article?.querySelector('video');
    return {
      date: property('article:published_time') || time,
      caption: article?.querySelector('h1')?.textContent?.trim() || property('og:description') || '',
      image: property('og:image') || video?.poster || '',
      video: property('og:video:secure_url') || property('og:video') || video?.currentSrc || '',
    };
  });
  const timestamp = Date.parse(details.date);
  if (!Number.isFinite(timestamp)) return null;
  const https = (value) => {
    const url = parseUrl(value);
    return url?.protocol === 'https:' ? url.href : null;
  };
  const dir = `media/ig/${link.id}/0`;
  const image = await download(https(details.image), dir);
  const video = await download(https(details.video), dir, 'video');
  if (!image && !video) return null;
  return {
    takenAt: new Date(timestamp).toISOString(),
    caption: details.caption,
    location: '',
    images: image ? [image] : [],
    videos: video ? [video] : [],
    media: video ? [{ type: 'video', src: video, poster: image || undefined }] : [{ type: 'image', src: image }],
  };
}
