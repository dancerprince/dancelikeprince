import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const p = (...parts) => path.join(ROOT, ...parts);

export async function readJson(rel, fallback) {
  try {
    return JSON.parse(await fs.readFile(p(rel), 'utf8'));
  } catch {
    return fallback;
  }
}

export async function writeJson(rel, data) {
  await fs.mkdir(path.dirname(p(rel)), { recursive: true });
  await fs.writeFile(p(rel), JSON.stringify(data, null, 2) + '\n');
}

export async function exists(rel) {
  try {
    await fs.access(p(rel));
    return true;
  } catch {
    return false;
  }
}

export function slugify(s, max = 60) {
  return (
    String(s || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, max) || 'post'
  );
}

/** Writes a Markdown file whose frontmatter values are JSON (valid YAML). */
export async function writePost(file, frontmatter, body) {
  const fm = Object.entries(frontmatter)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join('\n');
  const abs = p('src/content/posts', file);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, `---\n${fm}\n---\n\n${body.trim()}\n`);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const jitter = (min = 1500, max = 4000) => sleep(min + Math.random() * (max - min));
