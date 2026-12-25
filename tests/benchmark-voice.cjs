// Replay model fixtures through the actual voice controller without opening devices or invoking an answer API.
const assert = require('node:assert/strict');
const path = require('node:path');
const { readWave } = require('sherpa-onnx-node');
const { createVoiceEngine } = require('../sensevoice');
const { voiceHarness } = require('./voice-harness.cjs');

const root = path.resolve(__dirname, '..', '.local-sensevoice');
const engine = createVoiceEngine(root);

async function replay(clip, samples) {
  const h = voiceHarness({
    sampleRate: 16000, localVoiceReady: engine.prepare, transcribe: engine.stream
  });
  h.get('voice-system').click();
  const started = performance.now();
  await h.controller.toggle();
  const ready = performance.now();
  assert.equal(h.contexts.length, 1, h.get('voice-status').textContent);
  const size = 1024;
  for (let i = 0; i < samples.length; i += size) {
    const part = samples.slice(i, i + size);
    h.contexts[0].processor.onaudioprocess({ inputBuffer: { getChannelData: () => part } });
  }
  await h.controller.toggle();
  const done = performance.now();
  assert.equal(h.get('voice-status').textContent, 'Voice stopped.');
  const transcript = h.get('voice-transcript').textContent.replace(/Candidate: /g, '').replace(/\s+/g, ' ').trim();
  console.log({ clip, startupMs: Math.round(ready - started), replayMs: Math.round(done - ready), transcript });
  if (clip === 'silence') assert.equal(transcript, '');
  else assert.ok(transcript);
}

async function benchmark() {
  const clips = { silence: new Float32Array(32000) };
  for (const language of ['zh', 'en']) {
    const wave = readWave(path.join(root, 'test_wavs', language + '.wav'), false);
    assert.equal(wave.sampleRate, 16000);
    clips[language] = wave.samples;
  }
  for (const [clip, samples] of Object.entries(clips)) await replay(clip, samples);
}

benchmark().finally(() => engine.shutdown());
