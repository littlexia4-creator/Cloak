const { test } = require('node:test');
const assert = require('node:assert/strict');
const { voiceHarness } = require('./voice-harness.cjs');
const { voiceConversation } = require('../build/voice-data');

test('voice answers use the five most recent valid source-labeled messages', () => {
  const messages = Array.from({ length: 7 }, (_, index) => ({ source: index % 2 ? 'microphone' : 'system', text: `message ${index}`, timestamp: index }));
  const result = voiceConversation(messages);
  assert.doesNotMatch(result, /message 0|message 1/);
  assert.match(result, /Interviewer: message 2/);
  assert.match(result, /Candidate: message 3/);
  assert.throws(() => voiceConversation([{ source: 'other', text: 'hello', timestamp: 1 }]), /invalid message/i);
});

test('voice captures both sources, mutes a source, answers and stops all tracks', async () => {
  const h = voiceHarness();
  await h.controller.toggle();
  assert.equal(h.streams.length, 2);
  const samples = new Float32Array(1024).fill(0.1);
  h.contexts[0].processor.onaudioprocess({ inputBuffer: { getChannelData: () => samples } });
  h.contexts[1].processor.onaudioprocess({ inputBuffer: { getChannelData: () => samples } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.requests.filter(x => x.action === 'audio').length, 2);
  assert.match(h.get('voice-candidate').textContent, /speech/);
  assert.match(h.get('voice-interviewer').textContent, /speech/);
  h.get('voice-mic').click();
  assert.equal(h.streams[0].audio.enabled, false);
  h.contexts[0].processor.onaudioprocess({ inputBuffer: { getChannelData: () => samples } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.requests.filter(x => x.action === 'audio').length, 2);
  await h.controller.answer('interview');
  assert.equal(h.answers[0].messages.length, 2);
  assert.equal(h.get('voice-answer').textContent, 'suggestion');
  await h.controller.toggle();
  assert.ok(h.streams.every(item => item.audio.stopped));
  assert.ok(h.contexts.every(item => item.closed));
});

test('voice sends the selected language with each captured segment', async () => {
  let selectedLanguage = 'zh';
  const h = voiceHarness({ transcriptionLanguage: () => selectedLanguage });
  await h.controller.toggle();
  const samples = new Float32Array(1024).fill(0.1);
  h.contexts[0].processor.onaudioprocess({ inputBuffer: { getChannelData: () => samples } });
  selectedLanguage = 'en';
  h.contexts[1].processor.onaudioprocess({ inputBuffer: { getChannelData: () => samples } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.requests[0].language, 'zh');
  assert.equal(h.requests[1].language, 'en');
  await h.controller.toggle();
});

test('stopping voice transcribes the remaining candidate speech before releasing tracks', async () => {
  let finish;
  const h = voiceHarness({ transcribe: input => input.action === 'flush' ? [] : new Promise(resolve => { finish = resolve; }) });
  h.get('voice-system').click();
  await h.controller.toggle();
  h.contexts[0].processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(8000).fill(0.1) } });
  const stopped = h.controller.toggle();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].samples.length, 8000);
  assert.equal(h.streams[0].audio.stopped, true);
  finish([{ text: 'Final words', offsetMs: 0 }]);
  await stopped;
  assert.equal(h.get('voice-candidate').textContent, 'Final words');
  assert.equal(h.get('voice-status').textContent, 'Voice stopped.');
});

test('clearing conversation discards a pending candidate transcript and accepts later speech', async () => {
  let finish;
  const h = voiceHarness({ transcribe: (_input, count) => count === 1 ? new Promise(resolve => { finish = resolve; }) : (_input.action === 'audio' ? [{ text: 'New words', offsetMs: 0 }] : []) });
  h.get('voice-system').click();
  await h.controller.toggle();
  const audio = { inputBuffer: { getChannelData: () => new Float32Array(1024).fill(0.1) } };
  h.contexts[0].processor.onaudioprocess(audio);
  await new Promise(resolve => setImmediate(resolve));
  h.get('voice-clear').click();
  finish([{ text: 'Old words', offsetMs: 0 }]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.get('voice-candidate').textContent, '');
  h.contexts[0].processor.onaudioprocess(audio);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.get('voice-candidate').textContent, 'New words');
  await h.controller.toggle();
});

test('candidate transcription failures are visible and a new recording can succeed', async () => {
  const h = voiceHarness({ transcribe: async (_input, count) => { if (count === 1) throw new Error('local engine failed'); return [{ text: 'Recovered', offsetMs: 0 }]; } });
  h.get('voice-system').click();
  await h.controller.toggle();
  const audio = { inputBuffer: { getChannelData: () => new Float32Array(1024).fill(0.1) } };
  h.contexts[0].processor.onaudioprocess(audio);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(h.get('voice-status').textContent, /local engine failed/);
  assert.equal(h.get('voice-candidate').textContent, '');
  assert.equal(h.streams[0].audio.stopped, true);
  await h.controller.toggle();
  h.contexts[1].processor.onaudioprocess(audio);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.get('voice-candidate').textContent, 'Recovered');
  await h.controller.toggle();
});

test('muting the microphone blocks candidate audio without stopping interviewer capture', async () => {
  const h = voiceHarness();
  await h.controller.toggle();
  h.get('voice-mic').click();
  assert.equal(h.streams[0].audio.enabled, false);
  assert.equal(h.streams[1].audio.enabled, true);
  const audio = { inputBuffer: { getChannelData: () => new Float32Array(1024).fill(0.1) } };
  h.contexts[0].processor.onaudioprocess(audio);
  h.contexts[1].processor.onaudioprocess(audio);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(h.requests.map(x => x.action), ['flush', 'audio']);
  assert.equal(h.get('voice-interviewer').textContent, 'speech 2');
  h.get('voice-mic').click();
  h.contexts[0].processor.onaudioprocess(audio);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.requests.filter(x => x.action === 'audio').length, 2);
  assert.match(h.get('voice-candidate').textContent, /speech 3/);
  await h.controller.toggle();
});

test('empty candidate transcription does not create a conversation entry or automatic answer', async () => {
  const h = voiceHarness({ transcribe: async () => [] });
  h.get('voice-auto').checked = true;
  await h.controller.toggle();
  h.contexts[0].processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(1024).fill(0.1) } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.requests.length, 1);
  assert.equal(h.get('voice-candidate').textContent, '');
  assert.equal(h.answers.length, 0);
  await h.controller.toggle();
});

test('stopping during startup prevents a delayed local model check from opening audio', async () => {
  let resolveStatus;
  const statusPromise = new Promise(resolve => { resolveStatus = resolve; });
  const h = voiceHarness({ localVoiceReady: () => statusPromise });
  const pending = h.controller.toggle();
  await h.controller.toggle();
  resolveStatus(true);
  await pending;
  assert.equal(h.streams.length, 0);
});

test('voice does not capture audio when the local model is missing', async () => {
  const h = voiceHarness({ localVoiceReady: async () => false });
  await h.controller.toggle();
  assert.equal(h.streams.length, 0);
  assert.match(h.get('voice-status').textContent, /setup-sensevoice/);
});

test('voice can continue with system audio when microphone access is denied', async () => {
  const h = voiceHarness({ getMicrophone: async () => { throw new Error('permission denied'); } });
  await h.controller.toggle();
  assert.equal(h.streams.length, 1);
  assert.equal(h.streams[0].kind, 'system');
  assert.match(h.get('voice-status').textContent, /permission denied/);
  await h.controller.toggle();
  assert.equal(h.streams[0].audio.stopped, true);
});

test('muting flushes the microphone without interrupting system frames', async () => {
  const h = voiceHarness();
  await h.controller.toggle();
  h.contexts[0].processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(8000).fill(0.1) } });
  h.get('voice-mic').click();
  h.contexts[1].processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(1024) } });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(h.requests.map(x => x.source + '/' + x.action), ['microphone/audio', 'system/audio', 'microphone/flush']);
  await h.controller.toggle();
});

test('a manual voice answer first transcribes audio still in the current segment', async () => {
  const h = voiceHarness();
  await h.controller.toggle();
  assert.equal(h.get('voice-general').disabled, false);
  h.contexts[1].processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(8000).fill(0.1) } });
  await h.controller.answer('interview');
  assert.equal(h.requests.filter(x => x.action === 'flush').length, 2);
  assert.equal(h.answers.length, 1);
  assert.equal(h.answers[0].messages[0].source, 'system');
  assert.equal(h.answers[0].messages[0].text, 'speech 1');
  await h.controller.toggle();
});

test('speaker panels scroll independently and share one chronological answer history', async () => {
  const h = voiceHarness({ transcribe: async ({ action, source }) => {
    if (action !== 'audio') return [];
    return source === 'system' ? [{ text: 'Question', offsetMs: -1000 }] : [{ text: 'Reply', offsetMs: 0 }];
  } });
  await h.controller.toggle();
  const interviewer = h.get('voice-interviewer');
  const candidate = h.get('voice-candidate');
  const frame = { inputBuffer: { getChannelData: () => new Float32Array(1024) } };
  h.contexts[0].processor.onaudioprocess(frame);
  await new Promise(resolve => setImmediate(resolve));
  Object.assign(candidate, { scrollHeight: 450, clientHeight: 100, scrollTop: 30 });
  h.contexts[1].processor.onaudioprocess(frame);
  await h.controller.answer('interview');
  assert.equal(interviewer.textContent, 'Question');
  assert.equal(candidate.textContent, 'Reply');
  assert.equal(candidate.scrollTop, 30);
  assert.deepEqual(Array.from(h.answers[0].messages, m => m.source), ['system', 'microphone']);
  h.get('voice-clear').click();
  assert.equal(interviewer.textContent, '');
  assert.equal(candidate.textContent, '');
  assert.equal(h.get('voice-answer').textContent, '');
  await h.controller.toggle();
});
