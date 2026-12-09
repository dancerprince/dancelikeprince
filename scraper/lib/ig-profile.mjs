const SESSION_HELP = 'Open Instagram on your desktop and complete any verification, then run npm run ig:login and replace IG_STORAGE_STATE if needed.';

export function validateProfilePage(url, status, { label = 'profile page' } = {}) {
  const path = new URL(url).pathname;
  if (/^\/(?:accounts\/(?:login|suspended)|challenge|checkpoint|suspended)(?:\/|$)/i.test(path)) {
    throw new Error(`Instagram redirected the ${label} to login or verification. ${SESSION_HELP}`);
  }
  if (status && status >= 400) {
    throw new Error(`Instagram ${label} returned HTTP ${status}. Check that the URL is correct and visible in your desktop browser.`);
  }
}

// Runs in the browser via page.evaluate; do not reference module-scoped helpers here.
export async function fetchInstagramJson({ path, appId }) {
  const response = await fetch(path, {
    credentials: 'include',
    headers: { 'x-ig-app-id': appId, 'x-requested-with': 'XMLHttpRequest' },
  });
  if (response.url && /^\/(?:accounts\/(?:login|suspended)|challenge|checkpoint|suspended)(?:\/|$)/i.test(new URL(response.url).pathname)) {
    return { __error: response.status, __reason: 'login' };
  }
  if (!response.ok) return { __error: response.status, __reason: 'http' };
  try {
    return await response.json();
  } catch {
    return { __error: response.status, __reason: 'non-json' };
  }
}

export function requireProfile(result, pageStatus) {
  const status = result?.__error;
  const context = `Instagram profile endpoint (profile page HTTP ${pageStatus ?? 'unknown'})`;
  if (result?.__reason === 'login' || status === 401) {
    throw new Error(`${context} requires login or verification. ${SESSION_HELP}`);
  }
  if (status === 404) {
    throw new Error(`${context} returned HTTP 404. This does not confirm session expiry. Run npm run sync on the desktop where login worked to compare.`);
  }
  if (result?.__reason === 'non-json') {
    throw new Error(`${context} returned a non-JSON response (HTTP ${status}). Check the profile in your desktop browser.`);
  }
  if (status) throw new Error(`${context} returned HTTP ${status}.`);
  if (!result?.data?.user?.id) throw new Error(`${context} returned no usable profile data.`);
  return result.data.user;
}
