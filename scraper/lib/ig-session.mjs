import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { p } from './state.mjs';

export function hasInstagramSession(cookies) {
  return Array.isArray(cookies) && cookies.some((cookie) => {
    if (!cookie || typeof cookie.domain !== 'string') return false;
    const domain = cookie.domain.toLowerCase().replace(/^\./, '');
    return (domain === 'instagram.com' || domain.endsWith('.instagram.com')) &&
      cookie.name === 'sessionid' && typeof cookie.value === 'string' && Boolean(cookie.value) &&
      (cookie.expires === -1 || cookie.expires > Date.now() / 1000);
  });
}

export function parseInstagramSession(input, { base64 = false } = {}) {
  let state;
  try {
    state = JSON.parse(base64 ? Buffer.from(input.trim(), 'base64').toString('utf8') : input);
  } catch {
    throw new Error('Invalid Instagram storage state. Run npm run ig:login and use data/ig-state.b64 for IG_STORAGE_STATE.');
  }
  if (!Array.isArray(state?.origins) || !hasInstagramSession(state?.cookies)) {
    throw new Error('Instagram storage state has no unexpired Instagram session. Run npm run ig:login again.');
  }
  return state;
}

export async function saveInstagramSession(state, directory = p('data')) {
  const json = JSON.stringify(state);
  parseInstagramSession(json);
  await mkdir(directory, { recursive: true });
  for (const [extension, content] of [['json', json], ['b64', Buffer.from(json).toString('base64')]]) {
    const file = `${directory}/ig-state.${extension}`;
    const temporary = `${file}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, content, { mode: 0o600, flag: 'wx' });
      await rename(temporary, file);
    } finally {
      await rm(temporary, { force: true });
    }
  }
}
