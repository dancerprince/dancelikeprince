import fs from 'node:fs/promises';
import path from 'node:path';
import { p } from './state.mjs';

export const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

let sharp = null;
try {
  sharp = (await import('sharp')).default;
} catch {
  console.warn('[media] sharp not available, images saved unoptimised');
}

/**
 * Downloads a remote asset into /public.
 * @param {string} url remote URL
 * @param {string} dest path under public/ WITHOUT extension, e.g. "media/ig/ABC/0"
 * @param {'image'|'video'} kind
 * @returns {Promise<string|null>} public URL path (e.g. "/media/ig/ABC/0.webp")
 */
export async function download(url, dest, kind = 'image') {
  if (!url) return null;
  const ext = kind === 'video' ? '.mp4' : sharp ? '.webp' : guessExt(url);
  const rel = dest + ext;
  const abs = p('public', rel);
  try {
    await fs.access(abs);
    return '/' + rel;
  } catch {}
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    await fs.mkdir(path.dirname(abs), { recursive: true });
    if (kind === 'image' && sharp) {
      await sharp(buf)
        .rotate()
        .resize({ width: 1600, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toFile(abs);
    } else {
      await fs.writeFile(abs, buf);
    }
    return '/' + rel;
  } catch (e) {
    console.warn(`[media] failed ${url.slice(0, 90)}… ${e.message}`);
    return null;
  }
}

function guessExt(url) {
  const m = new URL(url).pathname.match(/\.(jpe?g|png|gif|webp)$/i);
  return m ? '.' + m[1].toLowerCase() : '.jpg';
}
