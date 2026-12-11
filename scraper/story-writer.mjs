// Turns pending Instagram posts into narrative blog posts using Gemini (free tier),
// falling back to a template when the API is missing, failing or rate limited.
import fs from 'node:fs/promises';
import { cleanInstagramCaption } from './lib/ig-caption.mjs';
import { readJson, writeJson, writePost, slugify, p, sleep } from './lib/state.mjs';

const KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const BATCH = Number(process.env.STORY_BATCH || 8);

const hashtags = (s) => [...new Set((s.match(/#[\p{L}\p{N}_]+/gu) || []).map((t) => t.slice(1).toLowerCase()))];
const stripTags = (s) => s.replace(/#[\p{L}\p{N}_]+/gu, '').replace(/\s+/g, ' ').trim();

async function imagePart(publicPath) {
  if (!publicPath) return null;
  try {
    const buf = await fs.readFile(p('public', publicPath));
    const mime = publicPath.endsWith('.webp') ? 'image/webp' : publicPath.endsWith('.png') ? 'image/png' : 'image/jpeg';
    return { inline_data: { mime_type: mime, data: buf.toString('base64') } };
  } catch {
    return null;
  }
}

async function gemini(post) {
  const prompt = `You are the voice of Prasanth Prince, a dancer and choreographer from Chennai, writing his personal blog.
Turn this Instagram post into a warm first-person blog entry with two parts:
1. What the picture shows: describe what is actually visible (setting, mood, light, movement, expressions) and connect it to the caption.
2. "## What it taught me": a meaningful, grounded reflection about life (growth, discipline, love, friendship, gratitude, art) that this moment suggests. Avoid clichés and preaching.
Rules: 200-350 words of Markdown body, no H1, exactly that one ## subheading,
do not invent specific facts (names, places, events) that are not in the caption or visible in the image,
never mention likes, comments, shares or follower counts,
title max 70 chars, summary max 160 chars, 3-6 lowercase tags.
Date: ${post.takenAt}
Location: ${post.location || 'unknown'}
Caption: """${post.caption || '(no caption)'}"""`;

  const parts = [{ text: prompt }];
  const img = await imagePart(post.images[0]);
  if (img) parts.push(img);

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.8,
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              summary: { type: 'STRING' },
              body: { type: 'STRING' },
              tags: { type: 'ARRAY', items: { type: 'STRING' } },
            },
            required: ['title', 'summary', 'body', 'tags'],
          },
        },
      }),
    },
  );
  if (res.status === 429) throw Object.assign(new Error('rate limited'), { rateLimited: true });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = await res.json();
  const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('empty Gemini response');
  return JSON.parse(text);
}

function template(post) {
  const clean = stripTags(post.caption);
  const d = new Date(post.takenAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  const first = clean.split(/[.!?\n]/)[0]?.trim();
  return {
    title: (first && first.length > 3 ? first : `Moments from ${d}`).slice(0, 70),
    summary: (clean || `A new moment shared on ${d}.`).slice(0, 160),
    body: `${clean || 'Some moments speak louder through movement than words.'}\n\n` +
      `Shared on ${d}${post.location ? ` from ${post.location}` : ''}. ` +
      `Swipe through the frames above and feel the rhythm of the day.`,
    tags: hashtags(post.caption).slice(0, 6),
  };
}

// Existing Instagram posts that only have a template story, rebuilt as queue items.
async function templatePosts() {
  const dir = p('src/content/posts');
  const out = [];
  for (const file of (await fs.readdir(dir).catch(() => [])).filter((f) => f.startsWith('ig-'))) {
    const head = (await fs.readFile(`${dir}/${file}`, 'utf8')).split(/^---\s*$/m)[1] || '';
    const d = Object.fromEntries(head.trim().split('\n').map((l) => {
      const i = l.indexOf(':');
      try { return [l.slice(0, i), JSON.parse(l.slice(i + 1))]; } catch { return [l.slice(0, i), undefined]; }
    }));
    if (d.ai || !d.igId) continue;
    out.push({ id: d.igId, url: d.igUrl, takenAt: new Date(d.date).toISOString(), caption: d.caption || '',
      images: d.images || [], videos: d.videos || [], media: d.media, location: '', file, rewrite: true });
  }
  return out;
}

async function run() {
  const pending = await readJson('data/new-posts.json', []);
  if (!KEY) console.warn('[story] GEMINI_API_KEY missing – using templates');
  // New posts first, then upgrade older template-only posts with Gemini.
  const upgrades = KEY ? (await templatePosts()).filter((x) => !pending.some((q) => q.id === x.id)) : [];
  if (!pending.length && !upgrades.length) return console.log('[story] nothing pending');

  // Oldest first so dates flow naturally
  pending.sort((a, b) => a.takenAt.localeCompare(b.takenAt));
  const batch = [...pending, ...upgrades].slice(0, BATCH);
  const done = new Set();
  let useAI = Boolean(KEY);

  for (const item of batch) {
    const post = { ...item, caption: cleanInstagramCaption(item.caption) };
    let story;
    if (useAI) {
      try {
        story = await gemini(post);
        await sleep(4500); // stay under free-tier RPM
      } catch (e) {
        console.warn('[story] Gemini failed:', e.message);
        if (e.rateLimited) {
          // keep remaining posts pending for the next run instead of templating them
          break;
        }
      }
    }
    const ai = Boolean(story);
    if (!ai && post.rewrite) continue; // keep the existing post until Gemini succeeds
    story ||= template(post);
    const tags = [...new Set([...(story.tags || []), ...hashtags(post.caption)])].map((t) => t.toLowerCase()).slice(0, 8);

    const title = cleanInstagramCaption(story.title) || template(post).title;
    // Rewrites keep their file name so published URLs don't change.
    await writePost(post.file || `ig-${post.id}-${slugify(title, 40)}.md`, {
      title,
      date: post.takenAt,
      source: 'instagram',
      summary: cleanInstagramCaption(story.summary) || template(post).summary,
      cover: post.images[0],
      images: post.images,
      videos: post.videos,
      media: post.media,
      tags,
      igId: post.id,
      igUrl: post.url,
      caption: post.caption,
      ai: ai || undefined,
    }, cleanInstagramCaption(story.body) || template(post).body);
    done.add(post.id);
    console.log('[story] ✓', post.id, '-', story.title);
  }

  await writeJson('data/new-posts.json', pending.filter((x) => !done.has(x.id)));
  console.log(`[story] wrote ${done.size}, ${pending.length - done.size} still pending`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
