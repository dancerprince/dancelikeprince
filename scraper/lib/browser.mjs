// Browser launcher: drives the Ego Lite agentic browser (Chromium-based) via Playwright.
//   EGO_CDP_URL      – attach to an already running Ego Lite started with --remote-debugging-port
//                      e.g. http://127.0.0.1:9222
//   EGO_BROWSER_PATH – path to the Ego Lite executable; Playwright launches it directly
// If neither is set, falls back to Playwright's bundled Chromium (needed on GitHub Actions,
// where Ego Lite is not installed) and prints a warning.
import { chromium } from 'playwright';
import fs from 'node:fs';

const CANDIDATES = [
  '/usr/bin/ego-lite',
  '/usr/bin/egolite',
  '/opt/ego-lite/ego-lite',
  '/opt/Ego Lite/ego-lite',
  `${process.env.HOME}/.local/bin/ego-lite`,
  '/Applications/Ego Lite.app/Contents/MacOS/Ego Lite',
  `${process.env.LOCALAPPDATA}\\Ego Lite\\Application\\ego-lite.exe`,
  'C:\\Program Files\\Ego Lite\\Application\\ego-lite.exe',
];

function findEgo() {
  if (process.env.EGO_BROWSER_PATH) return process.env.EGO_BROWSER_PATH;
  return CANDIDATES.find((c) => c && fs.existsSync(c)) || null;
}

/** Returns { browser, newContext(opts), close() } */
export async function openBrowser({ headless = true, args = [] } = {}) {
  if (process.env.EGO_CDP_URL) {
    console.log(`[browser] attaching to Ego Lite at ${process.env.EGO_CDP_URL}`);
    try {
      const browser = await chromium.connectOverCDP(process.env.EGO_CDP_URL, { timeout: 5000 });
      return { browser, newContext: (o) => browser.newContext(o), close: () => browser.close() };
    } catch (err) {
      if (process.env.REQUIRE_EGO === '1') throw err;
      console.warn(
        `[browser] could not reach Ego Lite at ${process.env.EGO_CDP_URL} (${err.message.split('\n')[0]}). ` +
          'Is it running with --remote-debugging-port=9222? Falling back to local launch.'
      );
    }
  }
  const executablePath = findEgo();
  if (executablePath) {
    console.log(`[browser] launching Ego Lite: ${executablePath}`);
  } else if (process.env.REQUIRE_EGO === '1') {
    throw new Error('Ego Lite not found. Set EGO_BROWSER_PATH or EGO_CDP_URL.');
  } else {
    console.warn('[browser] Ego Lite not found – falling back to Playwright Chromium (set EGO_BROWSER_PATH)');
  }
  const browser = await chromium.launch({ headless, args, ...(executablePath ? { executablePath } : {}) });
  return { browser, newContext: (o) => browser.newContext(o), close: () => browser.close() };
}
