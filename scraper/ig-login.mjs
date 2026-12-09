// Complete Instagram login in a visible browser, then save the verified session locally.
import { setTimeout as delay } from 'node:timers/promises';
import { loadEnvFile } from 'node:process';
import { openBrowser } from './lib/browser.mjs';
import { hasInstagramSession, saveInstagramSession } from './lib/ig-session.mjs';

const INSTAGRAM_URL = 'https://www.instagram.com/';
const LOGIN_URL = `${INSTAGRAM_URL}accounts/login/`;
const SESSION_TIMEOUT_MS = 10 * 60 * 1000;

async function login() {
  try {
    loadEnvFile(new URL('../.env', import.meta.url));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const hasDisplay = process.platform !== 'linux' || process.env.DISPLAY || process.env.WAYLAND_DISPLAY;
  if (!hasDisplay || process.env.IG_LOGIN_HEADLESS === '1') {
    throw new Error('Instagram login requires a visible browser. Run npm run ig:login from a desktop terminal, without IG_LOGIN_HEADLESS=1. This headless workspace can run sync after you provide the saved session.');
  }

  const browser = await openBrowser({ headless: false });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded' });
    console.log('[ig] Log in in the browser and complete any Instagram verification. The session is saved automatically; keep the window open.');

    const deadline = Date.now() + SESSION_TIMEOUT_MS;
    while (Date.now() < deadline && !page.isClosed()) {
      const { origin, pathname } = new URL(page.url());
      const awaitingVerification = /^\/(?:accounts\/(?:login|two_factor)|challenge|checkpoint)(?:\/|$)/i.test(pathname);
      if (origin === new URL(INSTAGRAM_URL).origin && !awaitingVerification &&
          hasInstagramSession(await context.cookies(INSTAGRAM_URL))) {
        await saveInstagramSession(await context.storageState());
        console.log('[ig] Saved data/ig-state.json and data/ig-state.b64 (both git-ignored).');
        return;
      }
      await delay(1000);
    }

    throw new Error(page.isClosed()
      ? 'Browser closed before Instagram issued a session. Run npm run ig:login again and keep it open until the session is saved.'
      : 'Instagram did not issue a session within 10 minutes. Check the message in the browser and make sure you can sign in to instagram.com before retrying. No new session was saved.');
  } finally {
    await browser.close().catch(() => {});
  }
}

login().catch((error) => {
  console.error(`[ig] login failed: ${error.message.split('\n')[0]}`);
  process.exitCode = 1;
});
