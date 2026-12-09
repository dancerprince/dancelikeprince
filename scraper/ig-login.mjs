// Saves an Instagram session to data/ig-state.json + data/ig-state.b64.
//  • With a screen (Mac/Windows/Linux desktop): opens a visible browser, you log in by hand.
//  • Headless (no $DISPLAY, e.g. cloud workspace / SSH): logs in inside a hidden browser.
//    Asks for username/password in the terminal (or reads IG_USERNAME / IG_PASSWORD)
//    and asks for the 2FA / security code if Instagram requests one.
// Then copy data/ig-state.b64 into the GitHub secret IG_STORAGE_STATE.
import { openBrowser } from './lib/browser.mjs';
import fs from 'node:fs/promises';
import readline from 'node:readline/promises';
import { p } from './lib/state.mjs';
import { UA } from './lib/media.mjs';

const hasDisplay =
  process.platform !== 'linux' || !!process.env.DISPLAY || !!process.env.WAYLAND_DISPLAY;
const headless = process.env.IG_LOGIN_HEADLESS
  ? process.env.IG_LOGIN_HEADLESS === '1'
  : !hasDisplay;

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const browser = await openBrowser({ headless });
const context = await browser.newContext({ userAgent: UA, locale: 'en-US' });
const page = await context.newPage();
await page.goto('https://www.instagram.com/accounts/login/', { waitUntil: 'domcontentloaded' });

const hasSession = async () =>
  (await context.cookies()).some((c) => c.name === 'sessionid' && c.value);

try {
  if (!headless) {
    await rl.question('Log in (complete any 2FA), then press ENTER here… ');
  } else {
    console.log('[ig] no display found – logging in headlessly in this terminal.');
    const user = process.env.IG_USERNAME || (await rl.question('Instagram username: '));
    const pass = process.env.IG_PASSWORD || (await rl.question('Instagram password: '));

    // Dismiss cookie banner if shown
    const cookieBtn = page.getByRole('button', { name: /allow all cookies|accept all|only allow essential/i });
    if (await cookieBtn.first().isVisible({ timeout: 4000 }).catch(() => false)) {
      await cookieBtn.first().click().catch(() => {});
    }

    // Instagram has used both name="username"/"password" and name="email"/"pass"
    const userInput = page
      .locator('input[name="username"], input[name="email"], input[autocomplete="username"]')
      .first();
    const passInput = page
      .locator('input[name="password"], input[name="pass"], input[type="password"]')
      .first();
    try {
      await userInput.waitFor({ state: 'visible', timeout: 30000 });
    } catch {
      await page.screenshot({ path: p('data/ig-login-failed.png') }).catch(() => {});
      throw new Error(`login form not found at ${page.url()} (see data/ig-login-failed.png)`);
    }
    await userInput.fill(user);
    await passInput.fill(pass);
    const submit = page.locator('button[type="submit"], input[type="submit"]').first();
    if (await submit.isVisible().catch(() => false)) await submit.click();
    else await passInput.press('Enter');

    // Wait for: session cookie, 2FA / challenge, or error message
    for (let i = 0; i < 60 && !(await hasSession()); i++) {
      const url = page.url();
      const codeInput = page.locator(
        'input[name="verificationCode"], input[name="security_code"], input[autocomplete="one-time-code"]'
      );
      if (await codeInput.first().isVisible().catch(() => false)) {
        const code = await rl.question(`Instagram asks for a code (${url}). Enter it: `);
        await codeInput.first().fill(code.trim());
        await page.keyboard.press('Enter');
        await page.waitForTimeout(4000);
        continue;
      }
      const err = page.locator('#slfErrorAlert, [role="alert"]');
      if (await err.first().isVisible().catch(() => false)) {
        throw new Error(`Instagram: ${(await err.first().innerText()).trim()}`);
      }
      if (/challenge|checkpoint/.test(url)) {
        await page.screenshot({ path: p('data/ig-login-challenge.png') }).catch(() => {});
        await rl.question(
          'Instagram wants extra verification (see data/ig-login-challenge.png). ' +
            'Approve the login in the Instagram app / email, then press ENTER… '
        );
        await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
      }
      await page.waitForTimeout(1000);
    }
  }

  if (!(await hasSession())) {
    await page.screenshot({ path: p('data/ig-login-failed.png') }).catch(() => {});
    console.error('No sessionid cookie found – login did not complete (see data/ig-login-failed.png).');
    process.exitCode = 1;
  } else {
    const state = await context.storageState();
    await fs.mkdir(p('data'), { recursive: true });
    await fs.writeFile(p('data/ig-state.json'), JSON.stringify(state));
    await fs.writeFile(p('data/ig-state.b64'), Buffer.from(JSON.stringify(state)).toString('base64'));
    console.log('Saved data/ig-state.json and data/ig-state.b64 (both git-ignored).');
    console.log('Add the .b64 content as GitHub secret IG_STORAGE_STATE.');
  }
} catch (e) {
  console.error(`[ig] login failed: ${e.message}`);
  process.exitCode = 1;
} finally {
  rl.close();
  await browser.close();
}
