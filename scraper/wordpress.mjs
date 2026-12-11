// One-off import of every WordPress post/page + media into Markdown.
// Usage: npm run import:wp   (WP_SITE=dancerprince.wordpress.com)
import { download } from './lib/media.mjs';
import { writePost, slugify, writeJson } from './lib/state.mjs';

const SITE = process.env.WP_SITE || 'dancerprince.wordpress.com';
// WordPress.com hosted sites expose wp/v2 through the public API proxy.
const BASES = [
  `https://public-api.wordpress.com/wp/v2/sites/${SITE}`,
  `https://${SITE}/wp-json/wp/v2`,
];

async function getAll(base, type) {
  const out = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`${base}/${type}?per_page=100&page=${page}&_embed=1`);
    if (res.status === 400 && page > 1) break; // past last page
    if (!res.ok) throw new Error(`${type} HTTP ${res.status}`);
    const items = await res.json();
    out.push(...items);
    const total = Number(res.headers.get('x-wp-totalpages') || 1);
    if (page >= total || items.length === 0) break;
  }
  return out;
}

async function pickBase() {
  for (const b of BASES) {
    try {
      const r = await fetch(`${b}/posts?per_page=1`);
      if (r.ok) return b;
    } catch {}
  }
  throw new Error('WordPress REST API not reachable for ' + SITE);
}

const decode = (s = '') =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&#8217;|&#039;/g, "'")
    .replace(/&#8220;|&#8221;|&quot;/g, '"')
    .replace(/&#8211;|&#8212;/g, '–')
    .replace(/&hellip;|&#8230;/g, '…')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .trim();

async function localiseImages(html, slug) {
  const urls = [...new Set([...html.matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1]))];
  const images = [];
  let i = 0;
  for (const url of urls) {
    const clean = url.split('?')[0];
    const local = await download(clean, `media/wp/${slug}/${i++}`);
    if (local) {
      html = html.split(url).join(local);
      images.push(local);
    }
  }
  // Drop responsive srcset pointing back at WordPress.
  html = html.replace(/\s(srcset|sizes)="[^"]*"/g, '');
  return { html, images };
}

async function run() {
  const base = await pickBase();
  console.log('[wp] using', base);
  const [posts, pages] = await Promise.all([getAll(base, 'posts'), getAll(base, 'pages').catch(() => [])]);
  console.log(`[wp] ${posts.length} posts, ${pages.length} pages`);

  for (const item of [...posts, ...pages]) {
    const slug = item.slug || slugify(decode(item.title?.rendered));
    const terms = (item._embedded?.['wp:term'] || []).flat().map((t) => t.name);
    const featured = item._embedded?.['wp:featuredmedia']?.[0]?.source_url;
    let { html, images } = await localiseImages(item.content?.rendered || '', slug);
    const videos = [];
    for (const [tag, url] of [...html.matchAll(/<video\b[^>]*\bsrc="([^"]+)"[^>]*>/g)]) {
      const local = await download(url.split('?')[0], `media/wp/${slug}/clip-${videos.length}`, 'video');
      if (local) {
        videos.push(local);
        html = html.replace(tag, tag.replace(url, local).replace('<video ', '<video playsinline preload="none" '));
      }
    }
    const cover = featured ? await download(featured.split('?')[0], `media/wp/${slug}/cover`) : images[0];

    await writePost(`wp-${slug}.md`, {
      title: decode(item.title?.rendered) || 'Untitled',
      date: item.date_gmt ? item.date_gmt + 'Z' : item.date,
      source: 'wordpress',
      summary: decode(item.excerpt?.rendered).slice(0, 280),
      cover: cover || undefined,
      images: [cover, ...images].filter((v, i, a) => v && a.indexOf(v) === i),
      videos,
      tags: [...new Set(terms)].filter((t) => t !== 'Uncategorized'),
      wpUrl: item.link,
    }, html);
    console.log('[wp] ✓', slug);
  }
  await writeJson('data/wp-import.json', { site: SITE, importedAt: new Date().toISOString(), count: posts.length + pages.length });
  console.log('[wp] done. Commit src/content/posts and public/media/wp.');
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
