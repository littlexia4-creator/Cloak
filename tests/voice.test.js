const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pcmWav, voiceConversation } = require('../build/voice-data');

test('voice audio produces valid mono 16 kHz PCM WAV and rejects oversized input', () => {
  const wav = pcmWav(new Float32Array(48000).fill(0.5), 48000);
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  assert.equal(Buffer.from(wav.subarray(0, 4)).toString(), 'RIFF');
  assert.equal(view.getUint32(24, true), 16000);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(view.getUint32(40, true), 32000);
  assert.equal(view.getInt16(44, true), 16383);
  assert.throws(() => pcmWav(new Float32Array(80001), 8000), /invalid audio/i);
});

test('voice answers use the five most recent valid source-labeled messages', () => {
  const messages = Array.from({ length: 7 }, (_, index) => ({ source: index % 2 ? 'microphone' : 'system', text: `message ${index}`, timestamp: index }));
  const result = voiceConversation(messages);
  assert.doesNotMatch(result, /message 0|message 1/);
  assert.match(result, /Interviewer: message 2/);
  assert.match(result, /Candidate: message 3/);
  assert.throws(() => voiceConversation([{ source: 'other', text: 'hello', timestamp: 1 }]), /invalid message/i);
});

function voiceHarness({ configStatus = async () => true, getMicrophone, getSystem } = {}) {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, { textContent: '', disabled: false, checked: false, scrollTop: 0, scrollHeight: 0, events: {}, addEventListener(name, callback) { this.events[name] = callback; }, setAttribute(name, value) { this[name] = value; }, click() { return this.events.click?.(); } });
    return elements.get(id);
  };
  const streams = [];
  const contexts = [];
  const track = () => ({ enabled: true, stopped: false, stop() { this.stopped = true; }, addEventListener() {} });
  const stream = kind => { const audio = track(); const item = { kind, audio, getAudioTracks: () => [audio], getTracks: () => [audio] }; streams.push(item); return item; };
  class FakeAudioContext {
    constructor() { this.sampleRate = 8000; this.destination = {}; contexts.push(this); }
    createMediaStreamSource(input) { this.input = input; return { connect() {}, disconnect() {} }; }
    createScriptProcessor() { this.processor = { connect() {}, disconnect() {}, onaudioprocess: null }; return this.processor; }
    createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} }; }
    async close() { this.closed = true; }
  }
  const requests = [];
  const answers = [];
  const pocket = {
    configStatus, armSystemAudio: async () => {}, disarmSystemAudio: async () => {},
    transcribeVoice: async input => { requests.push(input); return `speech ${requests.length}`; },
    answerVoice: async input => { answers.push(input); return 'suggestion'; }
  };
  const window = {};
  const navigator = { mediaDevices: { getUserMedia: getMicrophone || (async () => stream('microphone')), getDisplayMedia: getSystem || (async () => stream('system')) } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'voice.js'), 'utf8'), { window, document: { getElementById: get }, navigator, AudioContext: FakeAudioContext, Float32Array, Date, Promise, Math, String, Error });
  const controller = window.createVoiceController({ pocket, showPanel: () => {}, language: () => 'en', responseLanguage: () => 'en', programmingLanguage: () => 'javascript' });
  return { get, controller, streams, contexts, requests, answers };
}

test('voice captures both sources, mutes a source, answers and stops all tracks', async () => {
  const h = voiceHarness();
  await h.controller.toggle();
  assert.equal(h.streams.length, 2);
  const samples = new Float32Array(32000).fill(0.1);
  h.contexts[0].processor.onaudioprocess({ inputBuffer: { getChannelData: () => samples } });
  h.contexts[1].processor.onaudioprocess({ inputBuffer: { getChannelData: () => samples } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.requests.length, 2);
  assert.match(h.get('voice-transcript').textContent, /Candidate: speech/);
  assert.match(h.get('voice-transcript').textContent, /Interviewer: speech/);
  h.get('voice-mic').click();
  assert.equal(h.streams[0].audio.enabled, false);
  h.contexts[0].processor.onaudioprocess({ inputBuffer: { getChannelData: () => samples } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.requests.length, 2);
  await h.controller.answer('interview');
  assert.equal(h.answers[0].messages.length, 2);
  assert.equal(h.get('voice-answer').textContent, 'suggestion');
  await h.controller.toggle();
  assert.ok(h.streams.every(item => item.audio.stopped));
  assert.ok(h.contexts.every(item => item.closed));
});

test('stopping during startup prevents a delayed configuration check from opening audio', async () => {
  let resolveStatus;
  const statusPromise = new Promise(resolve => { resolveStatus = resolve; });
  const h = voiceHarness({ configStatus: () => statusPromise });
  const pending = h.controller.toggle();
  await h.controller.toggle();
  resolveStatus(true);
  await pending;
  assert.equal(h.streams.length, 0);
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

test('muting flushes audio recorded before the mute and skips silent segments', async () => {
  const h = voiceHarness();
  await h.controller.toggle();
  h.contexts[0].processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(8000).fill(0.1) } });
  h.get('voice-mic').click();
  h.contexts[1].processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(32000) } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].samples.length, 8000);
  await h.controller.toggle();
});

test('a manual voice answer first transcribes audio still in the current segment', async () => {
  const h = voiceHarness();
  await h.controller.toggle();
  assert.equal(h.get('voice-general').disabled, false);
  h.contexts[1].processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(8000).fill(0.1) } });
  await h.controller.answer('interview');
  assert.equal(h.requests.length, 1);
  assert.equal(h.answers.length, 1);
  assert.equal(h.answers[0].messages[0].source, 'system');
  assert.equal(h.answers[0].messages[0].text, 'speech 1');
  await h.controller.toggle();
});
