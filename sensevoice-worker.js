'use strict';

const path = require('node:path');
const sherpa = require('sherpa-onnx-node');
const file = name => path.join(process.argv[2], name);
const rate = 16000;
const sources = new Map();
let recognizer;
let currentLanguage;

function selectLanguage(language) {
  if (currentLanguage === language) return;
  recognizer = new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: rate, featureDim: 80 },
    modelConfig: {
      senseVoice: {
        model: file('model.int8.onnx'), language, useInverseTextNormalization: 1
      },
      tokens: file('tokens.txt'), numThreads: 3, provider: 'cpu', debug: 0
    }
  });
  currentLanguage = language;
}

function detector() {
  return new sherpa.Vad({
    sileroVad: {
      model: file('silero_vad.onnx'), threshold: 0.5, windowSize: 512,
      minSpeechDuration: 0.16, minSilenceDuration: 0.32, maxSpeechDuration: 12
    },
    sampleRate: rate, numThreads: 1, provider: 'cpu', debug: 0
  }, 30);
}

function reset(state) {
  state.vad.reset();
  state.history.reset();
  state.resampler = null;
  state.length = 0;
  state.speechEnd = null;
}

function processFrame({ type, source, samples, sampleRate, language }) {
  if (type === 'prepare') {
    selectLanguage(language);
    for (const key of ['microphone', 'system']) {
      if (!sources.has(key)) sources.set(key, { vad: detector(), history: new sherpa.CircularBuffer(30 * rate) });
      reset(sources.get(key));
    }
    return [];
  }
  const state = sources.get(source);
  const { vad, history } = state;
  if (type === 'reset') {
    reset(state);
    return { segments: [], silenceMs: 0 };
  }
  const frameStart = state.length;
  if (sampleRate !== rate) {
    state.resampler ||= new sherpa.LinearResampler(sampleRate, rate);
    samples = type === 'flush' ? state.resampler.flush(samples) : state.resampler.resample(samples);
  }
  if (samples.length) {
    // Keep bounded context on both sides of speech, including quieter consonants.
    const excess = history.size() + samples.length - 30 * rate;
    if (excess > 0) history.pop(excess);
    history.push(samples);
    vad.acceptWaveform(samples);
    state.length += samples.length;
  }
  if (type === 'flush') {
    // Finish the last partial VAD window even when Stop arrives mid-word.
    vad.acceptWaveform(new Float32Array(6400));
    vad.flush();
  }
  const results = [];
  while (!vad.isEmpty()) {
    const segment = vad.front(false);
    vad.pop();
    state.speechEnd = segment.start + segment.samples.length;
    selectLanguage(language);
    const stream = recognizer.createStream();
    const padding = Math.round(0.2 * rate);
    const begin = Math.max(history.head(), segment.start - padding);
    const end = Math.min(state.length, segment.start + segment.samples.length + padding);
    const speech = begin <= segment.start && end > begin
      ? history.get(begin, end - begin, false) : segment.samples;
    stream.acceptWaveform({ sampleRate: rate, samples: speech });
    recognizer.decode(stream);
    const { text } = recognizer.getResult(stream);
    results.push({ text, offsetMs: Math.round((segment.start - frameStart) * 1000 / rate) });
  }
  if (type === 'flush') reset(state);
  // Use the audio clock, including the pause Silero already spent finalizing the segment.
  if (vad.isDetected()) state.speechEnd = null;
  const silenceMs = state.speechEnd === null ? 0 : (state.length - state.speechEnd) * 1000 / rate;
  return { segments: results, silenceMs };
}

process.on('message', message => {
  try {
    process.send({ id: message.id, result: processFrame(message) });
  } catch (error) {
    process.send({ id: message.id, error: error.message });
  }
});
process.send({ type: 'ready' });
