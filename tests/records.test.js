const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { saveRecord } = require('../records');

test('solution records save screenshots and update the same question safely', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'interview-pocket-record-test-'));
  t.after(async () => {
    if (path.dirname(path.resolve(root)) !== path.resolve(os.tmpdir())) throw new Error('Unexpected test directory');
    await fs.rm(root, { recursive: true, force: true });
  });
  const image = 'data:image/png;base64,AAAA';
  const original = { images: [image], prompt: 'First question', answer: 'First answer' };
  const saved = await saveRecord(root, { turns: [original] });
  let record = JSON.parse(await fs.readFile(path.join(root, `${saved.id}.json`), 'utf8'));
  assert.equal(record.turns[0].images[0], image);
  assert.equal(record.turns[0].answer, 'First answer');
  const followup = { images: [image], prompt: 'Fix the error', answer: 'Revised answer' };
  assert.deepEqual(await saveRecord(root, { id: saved.id, turns: [original, followup] }), saved);
  record = JSON.parse(await fs.readFile(path.join(root, `${saved.id}.json`), 'utf8'));
  assert.equal(record.turns.length, 2);
  assert.equal(record.turns[1].answer, 'Revised answer');
  assert.deepEqual(await fs.readdir(root), [`${saved.id}.json`]);
  await assert.rejects(saveRecord(root, { id: '../outside', turns: [original] }), /invalid record identifier/i);
  for (const invalid of [
    { ...original, images: ['not an image'] },
    { ...original, images: [] },
    { ...original, images: Array(6).fill(image) },
    { ...original, prompt: 'x'.repeat(10001) },
    { ...original, answer: '' },
    { ...original, answer: 'x'.repeat(100001) }
  ]) await assert.rejects(saveRecord(root, { turns: [invalid] }), /invalid solution record/i);
});
