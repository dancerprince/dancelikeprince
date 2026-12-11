import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { collectProfilePostLinks, findPostLinks, queuePagePosts, readPagePost } from '../scraper/lib/ig-page-posts.mjs';
import { fetchInstagramJson } from '../scraper/lib/ig-profile.mjs';

const origin = 'https://www.instagram.com';

test('accepts and deduplicates only Instagram post, reel, and TV links', () => {
  assert.deepEqual(findPostLinks([
    '/p/Photo/?igsh=x', '/p/Photo/', '/dancelikeprince/reel/Dance-2/', '/tv/Clip/',
    '/p/Photo/embed/', 'https://example.com/p/No/', '/dancelikeprince/',
  ]), [
    { id: 'Photo', url: `${origin}/p/Photo/` },
    { id: 'Dance-2', url: `${origin}/dancelikeprince/reel/Dance-2/` },
    { id: 'Clip', url: `${origin}/tv/Clip/` },
  ]);
});

test('the rendered-profile fallback creates one blog post after the profile endpoint returns 404', async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route(`${origin}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/dancelikeprince/') return route.fulfill({ contentType: 'text/html', body: '<main><a href="/p/Known/">Old</a><a href="/reel/Dance/">New</a></main>' });
    if (path === '/reel/Dance/') return route.fulfill({ contentType: 'text/html', body: '<meta property="og:image" content="https://cdn.example.com/dance.jpg"><main><article><time datetime="2026-04-05T10:00:00Z"></time><h1>First dance</h1></article></main>' });
    return route.fulfill({ status: 404, body: 'not found' });
  });
  await page.goto(`${origin}/dancelikeprince/`);
  const result = await page.evaluate(fetchInstagramJson, { path: '/api/v1/users/web_profile_info/?username=dancelikeprince', appId: 'test' });
  assert.deepEqual(result, { __error: 404, __reason: 'http' });
  const links = await collectProfilePostLinks(page, 1);
  const seen = new Set(['Known']);
  const pending = [];
  const read = (link) => readPagePost(page, link, async (url, dest) => url ? `/${dest}.webp` : null);
  assert.equal(await queuePagePosts(links, seen, pending, read, (_, error) => { throw error; }), 1);
  assert.deepEqual(pending.map(({ id, caption, takenAt, images }) => ({ id, caption, takenAt, images })), [
    { id: 'Dance', caption: 'First dance', takenAt: '2026-04-05T10:00:00.000Z', images: ['/media/ig/Dance/0.webp'] },
  ]);
  assert.equal(await queuePagePosts(links, seen, pending, read, (_, error) => { throw error; }), 0);

  // Run the real writer against an isolated queue without API credentials.
  const root = await mkdtemp(join(tmpdir(), 'instagram-story-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'scraper', 'lib'), { recursive: true });
  await mkdir(join(root, 'data'));
  await Promise.all([
    cp(new URL('../scraper/story-writer.mjs', import.meta.url), join(root, 'scraper', 'story-writer.mjs')),
    cp(new URL('../scraper/lib/state.mjs', import.meta.url), join(root, 'scraper', 'lib', 'state.mjs')),
    cp(new URL('../scraper/lib/ig-caption.mjs', import.meta.url), join(root, 'scraper', 'lib', 'ig-caption.mjs')),
    writeFile(join(root, 'data', 'new-posts.json'), JSON.stringify(pending)),
  ]);
  const { stdout } = await promisify(execFile)(process.execPath, [join(root, 'scraper', 'story-writer.mjs')], {
    env: { GEMINI_API_KEY: '', STORY_BATCH: '1' },
  });
  assert.match(stdout, /wrote 1, 0 still pending/);
  const postDir = join(root, 'src', 'content', 'posts');
  assert.deepEqual(await readdir(postDir), ['ig-Dance-first-dance.md']);
  assert.match(await readFile(join(postDir, 'ig-Dance-first-dance.md'), 'utf8'), /title: "First dance"[\s\S]*igId: "Dance"/);
  assert.deepEqual(JSON.parse(await readFile(join(root, 'data', 'new-posts.json'), 'utf8')), []);
});

test('unreadable posts stay eligible for retry and existing pending posts are preserved', async () => {
  const seen = new Set();
  const pending = [{ id: 'Queued' }];
  const attempts = [];
  const errors = [];
  const links = findPostLinks(['/p/Queued/', '/p/Unreadable/']);
  assert.equal(await queuePagePosts(links, seen, pending, async ({ id }) => {
    attempts.push(id);
    return null;
  }, (link) => errors.push(link.id)), 0);
  assert.deepEqual(attempts, ['Unreadable']);
  assert.deepEqual(errors, attempts);
  assert.equal(seen.size, 0);
  assert.deepEqual(pending, [{ id: 'Queued' }]);
});
