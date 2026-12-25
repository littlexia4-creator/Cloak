const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createSpeechProcess } = require('../speech-process');

function harness() {
  const children = [];
  const launch = (_file, _args, options) => {
    assert.equal(options.env.ELECTRON_RUN_AS_NODE, '1');
    assert.equal(options.serialization, 'advanced');
    const child = new EventEmitter();
    child.requests = [];
    child.send = (message, callback) => { child.requests.push(message); callback?.(); };
    child.kill = () => { child.killed = true; };
    children.push(child);
    return child;
  };
  return { children, worker: createSpeechProcess('sensevoice-worker.js', 'runtime', launch) };
}

test('persistent speech process loads once and handles successive languages', async () => {
  const h = harness();
  const first = h.worker.request({ type: 'one', language: 'zh' });
  assert.equal(h.children.length, 1);
  const child = h.children[0];
  child.emit('message', { type: 'ready' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(child.requests[0].language, 'zh');
  child.emit('message', { id: child.requests[0].id, result: 'first' });
  assert.equal(await first, 'first');
  const second = h.worker.request({ type: 'two', language: 'en' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.children.length, 1);
  assert.equal(child.requests[1].language, 'en');
  child.emit('message', { id: child.requests[1].id, result: 'second' });
  assert.equal(await second, 'second');
  h.worker.shutdown();
  assert.equal(child.killed, true);
});

test('a crashed worker rejects its request and is restarted for the next one', async () => {
  const h = harness();
  const first = h.worker.request({ type: 'one', language: 'auto' });
  h.children[0].emit('exit', 1, null);
  await assert.rejects(first, /stopped unexpectedly/);
  const second = h.worker.request({ type: 'two', language: 'en' });
  const child = h.children[1];
  child.emit('message', { type: 'ready' });
  await new Promise(resolve => setImmediate(resolve));
  child.emit('message', { id: child.requests[0].id, result: 'recovered' });
  assert.equal(await second, 'recovered');
  h.worker.shutdown();
});

test('shutdown interrupts a pending transcription', async () => {
  const h = harness();
  const request = h.worker.request({ type: 'one', language: 'zh' });
  h.children[0].emit('message', { type: 'ready' });
  await new Promise(resolve => setImmediate(resolve));
  h.worker.shutdown();
  await assert.rejects(request, /transcription has stopped/);
  await assert.rejects(h.worker.request({ type: 'two', language: 'zh' }), /transcription has stopped/);
});
