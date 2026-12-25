const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function voiceHarness({ sampleRate = 16000, localVoiceReady = async () => 'sensevoice', transcriptionLanguage = () => 'auto', transcribe, answerVoice, getMicrophone, getSystem } = {}) {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, { textContent: '', disabled: false, checked: false, scrollTop: 0, scrollHeight: 0, events: {}, addEventListener(name, callback) { this.events[name] = callback; }, setAttribute(name, value) { this[name] = value; }, click() { return this.events.click?.(); } });
    return elements.get(id);
  };
  get('voice-auto').checked = /id="voice-auto"[^>]*\bchecked\b/.test(fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'));
  const streams = [];
  const contexts = [];
  const track = () => ({ enabled: true, stopped: false, stop() { this.stopped = true; }, addEventListener() {} });
  const stream = kind => { const audio = track(); const item = { kind, audio, getAudioTracks: () => [audio], getTracks: () => [audio] }; streams.push(item); return item; };
  class FakeAudioContext {
    constructor() { this.sampleRate = sampleRate; this.destination = {}; contexts.push(this); }
    createMediaStreamSource(input) { this.input = input; return { connect() {}, disconnect() {} }; }
    createScriptProcessor() { this.processor = { connect() {}, disconnect() {}, onaudioprocess: null }; return this.processor; }
    createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} }; }
    async close() { this.closed = true; }
  }
  const requests = [];
  const answers = [];
  const pocket = {
    localVoiceReady, armSystemAudio: async () => {}, disarmSystemAudio: async () => {},
    transcribeVoice: async input => {
      requests.push(input);
      if (transcribe) {
        const result = await transcribe(input, requests.length);
        return Array.isArray(result) ? { segments: result, silenceMs: 0 } : result;
      }
      const segments = input.action === 'audio' ? [{ text: 'speech ' + requests.length, offsetMs: 0 }] : [];
      return { segments, silenceMs: 0 };
    },
    answerVoice: async input => { answers.push(input); return answerVoice ? answerVoice(input) : 'suggestion'; }
  };
  const window = {};
  const navigator = { mediaDevices: { getUserMedia: getMicrophone || (async () => stream('microphone')), getDisplayMedia: getSystem || (async () => stream('system')) } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'voice.js'), 'utf8'), { window, document: { getElementById: get }, navigator, AudioContext: FakeAudioContext, Float32Array, Date, Promise, Math, String, Error });
  const controller = window.createVoiceController({ pocket, showPanel: () => {}, language: () => 'en', responseLanguage: () => 'en', transcriptionLanguage, programmingLanguage: () => 'javascript' });
  return { get, controller, streams, contexts, requests, answers };
}

module.exports = { voiceHarness };
