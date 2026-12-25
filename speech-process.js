'use strict';

const path = require('node:path');
const { fork } = require('node:child_process');

// Each child owns its native model. Callers serialize jobs for that model.
function createSpeechProcess(script, runtimeDir, launch = fork) {
  let child;
  let starting;
  let pending;
  let sequence = 0;
  let closed = false;

  function fail(error, processToKill = child) {
    if (processToKill !== child) return;
    const request = pending;
    pending = undefined;
    child = undefined;
    starting = undefined;
    processToKill?.kill();
    if (request) { clearTimeout(request.timer); request.reject(error); }
  }
  function start() {
    if (closed) return Promise.reject(new Error('Local transcription has stopped.'));
    if (starting) return starting;
    const processToStart = launch(path.join(__dirname, script), [runtimeDir], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'], serialization: 'advanced'
    });
    child = processToStart;
    starting = new Promise((resolve, reject) => {
      const timer = setTimeout(() => fail(new Error('Local speech worker startup timed out.'), processToStart), 30000);
      pending = { reject, timer };
      processToStart.on('message', message => {
        if (processToStart !== child) return;
        if (message.type === 'ready' && pending && !pending.id) {
          clearTimeout(pending.timer); pending = undefined; resolve();
        } else if (pending && message.id === pending.id) {
          const request = pending; pending = undefined; clearTimeout(request.timer);
          if (message.error) request.reject(new Error(message.error)); else request.resolve(message.result);
        }
      });
      processToStart.on('error', error => fail(error, processToStart));
      processToStart.on('exit', (code, signal) => fail(new Error(`Local speech worker stopped unexpectedly (${signal || code}).`), processToStart));
    });
    return starting;
  }
  async function request(payload) {
    await start();
    if (closed || !child) throw new Error('Local transcription has stopped.');
    const processForRequest = child;
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => fail(new Error('Local transcription timed out.'), processForRequest), 120000);
      pending = { id, resolve, reject, timer };
      processForRequest.send({ id, ...payload }, error => { if (error) fail(error, processForRequest); });
    });
  }
  function shutdown() {
    closed = true;
    fail(new Error('Local transcription has stopped.'));
  }
  return { request, shutdown };
}
module.exports = { createSpeechProcess };
