'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { createSpeechProcess } = require('./speech-process');
const { normalizeText } = require('./local-transcription');

function createVoiceEngine(runtimeDir, launch = createSpeechProcess) {
  let worker;
  let queue = Promise.resolve();

  function send(payload) {
    const request = queue.then(() => worker.request(payload));
    queue = request.catch(() => {});
    return request;
  }

  function disable() {
    worker?.shutdown();
    worker = undefined;
  }

  async function prepare(language = 'auto') {
    if (!['auto', 'zh', 'en'].includes(language)) throw new Error('Invalid speech language.');
    const available = ['model.int8.onnx', 'tokens.txt', 'silero_vad.onnx']
      .every(file => fs.existsSync(path.join(runtimeDir, file)));
    if (!available) return false;
    try {
      worker ||= launch('sensevoice-worker.js', runtimeDir);
      await send({ type: 'prepare', language });
      return 'sensevoice';
    } catch (error) {
      disable();
      throw new Error('SenseVoice could not start. Run npm run setup-sensevoice to repair the installation. ' + error.message);
    }
  }

  async function stream({ source, samples, sampleRate, language, action }) {
    if (!worker || !['microphone', 'system'].includes(source) ||
        !['auto', 'zh', 'en'].includes(language) || !['audio', 'flush', 'reset'].includes(action) ||
        !Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 192000 ||
        !(samples instanceof Float32Array) || samples.length > 8192 ||
        (action === 'audio') !== (samples.length > 0) || !samples.every(Number.isFinite)) {
      throw new Error('Invalid speech frame.');
    }
    try {
      const { segments, silenceMs } = await send({ type: action, source, samples, sampleRate, language });
      const normalized = segments.map(({ text, offsetMs }) => ({
        text: normalizeText(text, language === 'auto' ? 'zh' : language), offsetMs
      })).filter(segment => segment.text);
      return { segments: normalized, silenceMs };
    } catch (error) {
      disable();
      throw new Error('SenseVoice stopped. Restart recording to retry. ' + error.message);
    }
  }

  return { prepare, stream, shutdown: disable };
}

module.exports = { createVoiceEngine };
