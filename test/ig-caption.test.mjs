import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanInstagramCaption } from '../scraper/lib/ig-caption.mjs';

test('unwraps Instagram metadata and preserves actual multiline captions', () => {
  assert.equal(cleanInstagramCaption('1,135 likes, 12 comments, 1 share - dancelikeprince on March 4, 2020: "The \"first\" dance\n#dance". '), 'The "first" dance\n#dance');
});

test('removes count-only lines without changing ordinary prose', () => {
  assert.equal(cleanInstagramCaption('34 likes\nA moment worth sharing\n1.2K views · 5 shares'), 'A moment worth sharing');
  assert.equal(cleanInstagramCaption('Sharing 2 comments with my dance team.'), 'Sharing 2 comments with my dance team.');
});
