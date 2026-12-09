import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchInstagramJson, requireProfile, validateProfilePage } from '../scraper/lib/ig-profile.mjs';

const path = '/api/v1/users/web_profile_info/?username=dancelikeprince';
const url = `https://www.instagram.com${path}`;

async function mockRequest(t, status, body, finalUrl = url) {
  const response = {
    status,
    ok: status >= 200 && status < 300,
    url: finalUrl,
    json: async () => JSON.parse(body),
  };
  const fetch = t.mock.method(globalThis, 'fetch', async () => response);
  const result = await fetchInstagramJson({ path, appId: 'test-id' });
  assert.equal(fetch.mock.calls[0].arguments[0], path);
  assert.equal(fetch.mock.calls[0].arguments[1].credentials, 'include');
  return result;
}

test('a valid profile response is usable', async (t) => {
  const user = { id: '123', username: 'dancelikeprince' };
  assert.deepEqual(requireProfile(await mockRequest(t, 200, JSON.stringify({ data: { user } })), 200), user);
});

test('the recorded endpoint 404 fails without guessing that the session expired', async (t) => {
  const result = await mockRequest(t, 404, 'not found');
  assert.throws(() => requireProfile(result, 200), /profile page HTTP 200.*HTTP 404.*does not confirm session expiry/);
});

test('a login redirect is recognized even when the final response is HTTP 200', async (t) => {
  const result = await mockRequest(t, 200, '<html>', 'https://www.instagram.com/accounts/login/?next=/profile/');
  assert.throws(() => requireProfile(result, 200), /requires login or verification/);
});

test('an HTML response is diagnosed without logging its body', async (t) => {
  const result = await mockRequest(t, 200, '<html>private content</html>');
  assert.throws(() => requireProfile(result, 200), (error) => {
    assert.match(error.message, /non-JSON response/);
    assert.doesNotMatch(error.message, /private content/);
    return true;
  });
});

test('profile navigation distinguishes verification from a page-level 404', () => {
  assert.throws(() => validateProfilePage('https://www.instagram.com/challenge/', 200), /redirected.*verification/);
  assert.throws(() => validateProfilePage('https://www.instagram.com/dancelikeprince/', 404), /profile page returned HTTP 404/);
  assert.doesNotThrow(() => validateProfilePage('https://www.instagram.com/dancelikeprince/', 200));
});
