const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createVoiceEngine } = require('../sensevoice');
const { voiceHarness } = require('./voice-harness.cjs');

function fixture(t, request) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-engine-'));
  const engine = createVoiceEngine(root, () => ({
    request: async frame => ({ segments: await request(frame), silenceMs: 320 }), shutdown() {}
  }));
  t.after(() => { engine.shutdown(); fs.rmSync(root, { recursive: true, force: true }); });
  for (const file of ['model.int8.onnx', 'silero_vad.onnx', 'tokens.txt']) fs.writeFileSync(path.join(root, file), '');
  return engine;
}

test('SenseVoice serializes the two sources and normalizes automatic Chinese recognition', async t => {
  let busy = false;
  const engine = fixture(t, async frame => {
    assert.equal(busy, false);
    busy = true;
    await new Promise(resolve => setImmediate(resolve));
    busy = false;
    return frame.source === 'microphone' ? [{ text: '\u8072\u97f3', offsetMs: -200 }] : [];
  });
  assert.equal(await engine.prepare(), 'sensevoice');
  const frame = { action: 'audio', samples: new Float32Array(1024), sampleRate: 16000, language: 'auto', source: 'microphone' };
  const [mic, system] = await Promise.all([engine.stream(frame), engine.stream({ ...frame, source: 'system' })]);
  assert.deepEqual(mic.segments, [{ text: '\u58f0\u97f3', offsetMs: -200 }]);
  assert.deepEqual(system, { segments: [], silenceMs: 320 });
  for (const invalid of [{ samples: new Float32Array([NaN]) }, { source: 'unknown' }, { action: 'reset' }, { language: 'invalid' }]) {
    await assert.rejects(engine.stream({ ...frame, ...invalid }), /Invalid speech frame/);
  }
});

test('failed SenseVoice initialization reports the error and allows a new attempt', async t => {
  let attempts = 0;
  const engine = fixture(t, async () => {
    if (++attempts === 1) throw new Error('mock startup failure');
  });
  await assert.rejects(engine.prepare('en'), /mock startup failure/);
  assert.equal(await engine.prepare('en'), 'sensevoice');
});

test('missing model files leave capture unavailable without launching a worker', async t => {
  const engine = createVoiceEngine(path.join(os.tmpdir(), 'missing-model-' + process.pid), () => assert.fail('unexpected worker'));
  t.after(engine.shutdown);
  assert.equal(await engine.prepare(), false);
});

test('a failed stream can restart locally with a new SenseVoice worker', async t => {
  let failed = false;
  const engine = fixture(t, async frame => {
    if (frame.type === 'audio' && !failed) {
      failed = true;
      throw new Error('worker stopped');
    }
    return [];
  });
  const frame = { source: 'system', samples: new Float32Array(1024), sampleRate: 16000, action: 'audio', language: 'auto' };
  await engine.prepare();
  await assert.rejects(engine.stream(frame), /Restart recording to retry/);
  assert.equal(await engine.prepare(), 'sensevoice');
  assert.deepEqual((await engine.stream(frame)).segments, []);
});

test('streaming speech sends silent frames, preserves sample order and flushes both sources before answering', async () => {
  let count = 0;
  const h = voiceHarness({
    localVoiceReady: async () => 'sensevoice',
    sampleRate: 16000,
    transcribe: async frame => {
      if (frame.source === 'system') return frame.action === 'flush' ? [{ text: 'question', offsetMs: 0 }] : [];
      if (frame.action !== 'audio') return [];
      return [{ text: String(++count), offsetMs: count === 1 ? 0 : -32 }];
    }
  });
  await h.controller.toggle();
  const frame = { inputBuffer: { getChannelData: () => new Float32Array(1024) } };
  h.contexts[0].processor.onaudioprocess(frame);
  h.contexts[0].processor.onaudioprocess(frame);
  await h.controller.answer('interview');
  assert.equal(h.answers.length, 1);
  assert.match(h.get('voice-candidate').textContent, /1.*2/s);
  assert.match(h.get('voice-interviewer').textContent, /question/);
  assert.equal(h.requests.filter(x => x.action === 'flush').length, 2);
  h.get('voice-clear').click();
  h.get('voice-mic').click();
  h.contexts[0].processor.onaudioprocess(frame);
  await h.controller.toggle();
  assert.equal(h.requests.filter(x => x.action === 'reset').length, 2);
  assert.equal(h.requests.filter(x => x.action === 'audio').length, 2);
});
