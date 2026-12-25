const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeText } = require('../local-transcription');

test('transcript normalization removes placeholders and nested annotations, preserving speech', () => {
  assert.equal(normalizeText('[BLANK_AUDIO] [BLANK_AUDIO]', 'en'), '');
  assert.equal(normalizeText('Hello (noise [tap]) there', 'en'), 'Hello there');
  assert.equal(normalizeText('(noise (quiet))!', 'en'), '');
  assert.equal(normalizeText('Hello (unfinished', 'en'), 'Hello (unfinished');
  assert.equal(normalizeText('\u8072 (noise \uff08quiet\uff09) \u97f3', 'zh'), '\u58f0 \u97f3');
  assert.equal(normalizeText('\u8072\u97f3', 'en'), '\u8072\u97f3');
});
