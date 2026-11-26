import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanDraftTags } from '../episode/codebuilt/draftAdapter.js';

// 2026-11-26: a title used as a tag was cut at 32 characters and went out as the hashtag #whatifyourbodyturnedtoglas.
test('a tag over 32 characters is dropped, not cut, and useless tags are dropped', () => {
  assert.deepEqual(
    cleanDraftTags(['what if', 'what if your whole body turned to glass', 'glass body', 'Shorts', '#fyp', 'Glass  Body', 42]),
    ['what if', 'glass body'],
  );
  assert.deepEqual(cleanDraftTags(undefined), []);
});
