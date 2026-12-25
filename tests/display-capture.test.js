const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

async function createHarness({ sources, unavailableShortcuts = [], failClickThroughOnStartup = false, fetchImpl, now = () => Date.now() } = {}) {
  const displays = [
    { id: 11, size: { width: 1920, height: 1080 }, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 },
    { id: 22, size: { width: 1280, height: 720 }, bounds: { x: -1280, y: 0, width: 1280, height: 720 }, scaleFactor: 1.5 }
  ];
  const cropCalls = [];
  const thumbnail = {
    isEmpty: () => false,
    getSize: () => ({ width: 1920, height: 1080 }),
    crop: rect => { cropCalls.push(JSON.parse(JSON.stringify(rect))); return { toDataURL: () => 'secondary-crop' }; },
    toDataURL: () => 'secondary-full'
  };
  const primaryThumbnail = { ...thumbnail, crop: () => ({ toDataURL: () => 'wrong-display-crop' }), toDataURL: () => 'primary-full' };
  const defaultSources = [{ display_id: '11', thumbnail: primaryThumbnail }, { display_id: '22', thumbnail }];
  const handlers = new Map();
  const ipcMain = new EventEmitter();
  ipcMain.handle = (channel, callback) => handlers.set(channel, callback);
  const windows = [];
  const shortcuts = new Map();
  const clipboardWrites = [];
  const timerDelays = [];
  let displayMediaHandler;
  class FakeWindow extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.bounds = { x: options.x || 0, y: options.y || 0, width: options.width, height: options.height };
      this.destroyed = false;
      this.visible = options.show !== false;
      this.minimized = false;
      this.skipTaskbar = Boolean(options.skipTaskbar);
      this.sent = [];
      this.operations = [];
      this.webContents = new EventEmitter();
      this.webContents.mainFrame = {};
      this.webContents.session = { setDisplayMediaRequestHandler: handler => { displayMediaHandler = handler; } };
      this.webContents.setWindowOpenHandler = () => {};
      this.webContents.send = (...args) => this.sent.push(args);
      windows.push(this);
    }
    setAlwaysOnTop() {}
    setContentProtection(enabled) { this.operations.push(`protect:${enabled}`); }
    setIgnoreMouseEvents(enabled, options) { if (failClickThroughOnStartup && !this.mouseIgnore) throw new Error('simulated startup failure'); this.mouseIgnore = { enabled, forward: options?.forward }; }
    setSkipTaskbar(skip) { this.skipTaskbar = skip; }
    loadFile(file, options) { this.loadedFile = { file, options }; queueMicrotask(() => this.emit('ready-to-show')); return Promise.resolve(); }
    hide() { this.visible = false; }
    show() { this.operations.push('show'); this.visible = true; }
    focus() {}
    getBounds() { return { ...this.bounds }; }
    setBounds(bounds) { this.bounds = { ...bounds }; }
    setPosition(x, y) { this.bounds.x = x; this.bounds.y = y; }
    isMinimized() { return this.minimized; }
    minimize() { this.minimized = true; this.visible = false; }
    restore() { this.minimized = false; this.visible = true; this.emit('restore'); }
    isDestroyed() { return this.destroyed; }
    destroy() { this.destroyed = true; this.emit('closed'); }
  }
  const app = new EventEmitter();
  app.whenReady = () => Promise.resolve();
  app.quit = () => {};
  let requestedSources = null;
  const requests = [];
  const fakeFetch = async (url, options) => {
    requests.push({ url, body: options.body instanceof FormData ? options.body : JSON.parse(options.body) });
    if (fetchImpl) return fetchImpl(url, options, requests.length);
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'test answer' } }] }) };
  };
  const fakeFs = { ...fs, readFileSync: (file, ...args) => String(file).endsWith('config.local.json') ? '{"deepseekApiKey":"test-only"}' : fs.readFileSync(file, ...args) };
  const voiceEngine = {
    prepare: async () => 'sensevoice', shutdown() {},
    stream: async ({ samples, sampleRate, language, action, source }) => {
      assert.ok(samples instanceof Float32Array);
      assert.equal(sampleRate, 16000);
      assert.equal(language, 'zh');
      assert.equal(action, 'audio');
      assert.equal(source, 'microphone');
      return { segments: [{ text: 'hello', offsetMs: 0 }], silenceMs: 320 };
    }
  };
  const electron = {
    app, BrowserWindow: FakeWindow, ipcMain, clipboard: { writeText: text => clipboardWrites.push(text) },
    screen: { getPrimaryDisplay: () => displays[0], getAllDisplays: () => displays, getDisplayMatching: () => ({ workArea: displays[0].workArea || displays[0].bounds }) },
    globalShortcut: { register: (key, callback) => { shortcuts.set(key, callback); return !unavailableShortcuts.includes(key); }, unregisterAll: () => {} },
    desktopCapturer: { getSources: async options => { requestedSources = options; return sources || defaultSources; } }
  };
  const root = path.resolve(__dirname, '..');
  vm.runInNewContext(fs.readFileSync(path.join(root, 'main.js'), 'utf8'), {
    require: name => name === './sensevoice' ? { createVoiceEngine: () => voiceEngine } : name === 'electron' ? electron : (name === 'fs' ? fakeFs : (name === './records' ? require('../records') : (name === './build/solution-data' || name === './build/voice-data' ? require(`../${name.slice(2)}`) : require(name)))),
    __dirname: root, setTimeout: (callback, delay) => { timerDelays.push(delay); return setTimeout(callback, 0); },
    AbortController, AbortSignal, FormData, Blob, Date: { now }, fetch: fakeFetch, console
  }, { filename: 'main.js' });
  await new Promise(resolve => setImmediate(resolve));
  return { handlers, windows, ipcMain, cropCalls, displays, requests, shortcuts, clipboardWrites, timerDelays, displayMediaHandler, requestedSources: () => requestedSources };
}

test('global copy shortcut works without changing window visibility or click-through', async () => {
  const h = await createHarness();
  const main = h.windows[0];
  assert.equal(main.mouseIgnore.enabled, true);
  h.shortcuts.get('CommandOrControl+B')();
  h.shortcuts.get('CommandOrControl+Shift+C')();
  assert.equal(main.visible, false);
  assert.equal(main.mouseIgnore.enabled, true);
  assert.deepEqual(main.sent.at(-1), ['shortcut-action', 'copy-answer']);
  const copy = h.handlers.get('copy-answer-code');
  copy({ sender: main.webContents }, 'print(42)');
  assert.deepEqual(h.clipboardWrites, ['print(42)']);
  assert.throws(() => copy({ sender: {} }, 'untrusted'), /cannot copy/i);
  assert.throws(() => copy({ sender: main.webContents }, ''), /cannot copy/i);
  assert.deepEqual(h.clipboardWrites, ['print(42)']);
});

test('system audio is granted once only to the armed application frame', async () => {
  const h = await createHarness();
  const main = h.windows[0];
  let result;
  await h.displayMediaHandler({ frame: main.webContents.mainFrame }, value => { result = value; });
  assert.equal(result, null);
  assert.throws(() => h.handlers.get('voice-arm-system-audio')({ sender: {} }), /cannot start/i);
  h.handlers.get('voice-arm-system-audio')({ sender: main.webContents });
  await h.displayMediaHandler({ frame: {} }, value => { result = value; });
  assert.equal(result, null);
  await h.displayMediaHandler({ frame: main.webContents.mainFrame }, value => { result = value; });
  assert.equal(result.audio, 'loopback');
  await h.displayMediaHandler({ frame: main.webContents.mainFrame }, value => { result = value; });
  assert.equal(result, null);
});

test('voice transcription uses the local engine and voice answers use the recent conversation', async () => {
  const h = await createHarness({ fetchImpl: async url => ({ ok: true, json: async () => url.includes('/tools/asr') ? { text: 'hello' } : { choices: [{ message: { content: 'voice answer' } }] } }) });
  const event = { sender: h.windows[0].webContents };
  assert.deepEqual(await h.handlers.get('voice-transcribe')(event, { source: 'microphone', action: 'audio', samples: new Float32Array(1024), sampleRate: 16000, language: 'zh' }), { segments: [{ text: 'hello', offsetMs: 0 }], silenceMs: 320 });
  assert.equal(await h.handlers.get('voice-local-status')(event, 'zh'), 'sensevoice');
  assert.equal(h.requests.length, 0);
  const messages = [{ source: 'system', text: 'How does a queue work?', timestamp: 1 }];
  assert.equal(await h.handlers.get('voice-answer')(event, { messages, programmingLanguage: 'python3', responseLanguage: 'zh', mode: 'code' }), 'voice answer');
  assert.match(h.requests[0].body.messages[0].content, /Python 3/);
  assert.match(h.requests[0].body.messages[0].content, /Simplified Chinese/);
  assert.match(h.requests[0].body.messages[1].content, /Interviewer: How does a queue work/);
  await assert.rejects(h.handlers.get('voice-transcribe')({ sender: {} }, { samples: new Float32Array(10), sampleRate: 8000 }), /cannot transcribe/i);
});

test('click-through can be enabled and disabled by the button and global shortcut', async () => {
  const h = await createHarness();
  const main = h.windows[0];
  assert.equal(h.handlers.get('click-through-status')(), true);
  assert.equal(main.mouseIgnore.enabled, true);
  assert.equal(main.mouseIgnore.forward, true);
  h.shortcuts.get('CommandOrControl+Shift+X')();
  assert.equal(main.mouseIgnore.enabled, false);
  assert.equal(h.handlers.get('click-through-status')(), false);
  assert.deepEqual(main.sent.at(-1), ['click-through-changed', false]);
  assert.equal(h.handlers.get('toggle-click-through')(), true);
  assert.equal(main.mouseIgnore.enabled, true);
  assert.deepEqual(main.sent.at(-1), ['click-through-changed', true]);
});

test('click-through remains disabled when its recovery shortcut cannot register', async () => {
  const h = await createHarness({ unavailableShortcuts: ['CommandOrControl+Shift+X'] });
  assert.throws(() => h.handlers.get('toggle-click-through')(), /shortcut is unavailable/i);
  assert.equal(h.handlers.get('click-through-status')(), false);
  assert.equal(h.windows[0].mouseIgnore, undefined);
});

test('a startup failure leaves click-through disabled', async () => {
  const h = await createHarness({ failClickThroughOnStartup: true });
  assert.equal(h.handlers.get('click-through-status')(), false);
  assert.equal(h.windows[0].mouseIgnore, undefined);
});

test('a native click-through failure keeps the mode unchanged and reports the error', async () => {
  const h = await createHarness();
  h.windows[0].setIgnoreMouseEvents = () => { throw new Error('simulated native failure'); };
  h.shortcuts.get('CommandOrControl+Shift+X')();
  assert.equal(h.handlers.get('click-through-status')(), true);
  assert.deepEqual(h.windows[0].sent.at(-1), ['click-through-error']);
});

test('the area-selection overlay remains interactive while click-through is enabled', async () => {
  const h = await createHarness();
  const pending = h.handlers.get('capture-screen')(null, 'area', '22');
  const overlay = h.windows[1];
  assert.equal(overlay.mouseIgnore, undefined);
  h.ipcMain.emit('area-selection', { sender: overlay.webContents }, { x: 10, y: 20, width: 100, height: 80 });
  assert.equal(await pending, 'secondary-crop');
  assert.equal(h.handlers.get('click-through-status')(), true);
});

test('expanded panels grow while respecting the display work area', async () => {
  const h = await createHarness();
  const setExpanded = h.handlers.get('set-expanded');
  const main = h.windows[0];
  setExpanded(null, true);
  assert.equal(main.getBounds().height, 810);
  h.displays[0].workArea = { x: 0, y: 0, width: 1280, height: 600 };
  setExpanded(null, true);
  assert.equal(main.getBounds().height, 600);
  setExpanded(null, false);
  assert.equal(main.getBounds().height, 68);
});

test('area capture uses the selected display and scales its rectangle', async () => {
  const h = await createHarness();
  const pending = h.handlers.get('capture-screen')(null, 'area', '22');
  const overlay = h.windows[1];
  assert.equal(overlay.options.x, -1280);
  assert.equal(overlay.options.width, 1280);
  assert.equal(overlay.options.transparent, true);
  assert.equal(overlay.options.backgroundColor, '#00000000');
  assert.equal(overlay.options.hasShadow, false);
  h.ipcMain.emit('area-selection', { sender: overlay.webContents }, { x: 10, y: 20, width: 100, height: 80 });
  assert.equal(await pending, 'secondary-crop');
  assert.deepEqual(h.cropCalls, [{ x: 15, y: 30, width: 150, height: 120 }]);
  assert.equal(h.requestedSources().thumbnailSize.width, 1920);
  assert.equal(h.requestedSources().thumbnailSize.height, 1080);
  assert.deepEqual(h.timerDelays, [100]);
});

test('area capture passes the selected interface language to its overlay', async () => {
  const h = await createHarness();
  const pending = h.handlers.get('capture-screen')(null, 'area', '22', 'zh');
  const overlay = h.windows[1];
  assert.equal(overlay.loadedFile.options.query.lang, 'zh');
  h.ipcMain.emit('area-selection', { sender: overlay.webContents }, null);
  assert.equal(await pending, null);
  await assert.rejects(h.handlers.get('capture-screen')(null, 'area', '22', 'invalid'), /valid interface language/);
});

test('the AI request uses the chosen response language independently of code language', async () => {
  const h = await createHarness();
  const input = { images: ['data:image/png;base64,AAAA'], prompt: '', programmingLanguage: 'python3', responseLanguage: 'zh' };
  await h.handlers.get('analyze')(null, input);
  assert.match(h.requests[0].body.messages[0].content, /prefer Python 3/);
  assert.match(h.requests[0].body.messages[0].content, /in Simplified Chinese/);
  await h.handlers.get('analyze')(null, { ...input, responseLanguage: 'en' });
  assert.match(h.requests[1].body.messages[0].content, /in English/);
  await assert.rejects(h.handlers.get('analyze')(null, { ...input, responseLanguage: 'invalid' }), /valid response language/);
});

test('area capture rejects an undersized rectangle at the main-process boundary', async () => {
  const h = await createHarness();
  const pending = h.handlers.get('capture-screen')(null, 'area', '22');
  const overlay = h.windows[1];
  h.ipcMain.emit('area-selection', { sender: overlay.webContents }, { x: 10, y: 20, width: 9, height: 10 });
  assert.equal(await pending, null);
  assert.equal(h.requestedSources(), null);
});

test('capture and solve shortcuts have independent one-second guards', async () => {
  let time = 10000;
  const h = await createHarness({ now: () => time });
  const capture = h.shortcuts.get('CommandOrControl+H');
  const solve = h.shortcuts.get('CommandOrControl+Enter');
  capture();
  capture();
  solve();
  solve();
  time += 999;
  capture();
  solve();
  time += 1;
  capture();
  solve();
  assert.deepEqual(h.windows[0].sent, [
    ['shortcut-action', 'capture'], ['shortcut-action', 'analyze'],
    ['shortcut-action', 'capture'], ['shortcut-action', 'analyze']
  ]);
});

test('missing displays and ambiguous sources do not fall back to another monitor', async () => {
  const missing = await createHarness();
  await assert.rejects(missing.handlers.get('capture-screen')(null, 'full', '33'), /selected display is no longer available/i);
  assert.equal(missing.requestedSources(), null);

  const ambiguous = await createHarness({ sources: [{ display_id: '', thumbnail: { isEmpty: () => false } }] });
  await assert.rejects(ambiguous.handlers.get('capture-screen')(null, 'full', '22'), /could not capture the selected display/i);
});

test('full-screen capture uses the requested monitor and identifies the primary in the selector', async () => {
  const h = await createHarness();
  const list = h.handlers.get('list-displays')();
  assert.equal(list[0].id, '11');
  assert.equal(list[0].primary, true);
  assert.equal(list[1].id, '22');
  assert.equal(list[1].primary, false);
  assert.equal(await h.handlers.get('capture-screen')(null, 'full', '22'), 'secondary-full');
  assert.deepEqual(h.timerDelays, [200]);
});

test('solve and continue send screenshots in order with the previous answer', async () => {
  const h = await createHarness();
  const a = 'data:image/png;base64,AAAA';
  const b = 'data:image/png;base64,BBBB';
  const c = 'data:image/png;base64,CCCC';
  const analyze = h.handlers.get('analyze');
  assert.equal(await analyze(null, { images: [a, b], prompt: '' }), 'test answer');
  const first = h.requests[0].body.messages;
  assert.deepEqual(h.requests[0].body.thinking, { type: 'disabled' });
  assert.equal(h.requests[0].body.max_tokens, 8192);
  assert.deepEqual(first[1].content.filter(part => part.type === 'image_url').map(part => part.image_url.url), [a, b]);
  const firstTurn = { images: [a, b], prompt: 'Original context', answer: 'previous answer' };
  assert.equal(await analyze(null, { images: [c], prompt: 'Continue', history: [firstTurn] }), 'test answer');
  const continuation = h.requests[1].body.messages;
  assert.deepEqual(continuation[1].content.filter(part => part.type === 'image_url').map(part => part.image_url.url), [a, b]);
  assert.equal(continuation[1].content[0].text, 'Original context');
  assert.equal(continuation[2].content, 'previous answer');
  assert.deepEqual(continuation[3].content.filter(part => part.type === 'image_url').map(part => part.image_url.url), [c]);
  const nextTurn = { images: [c], prompt: 'Continue', answer: 'next answer' };
  assert.equal(await analyze(null, { images: [a], prompt: 'Continue again', history: [firstTurn, nextTurn] }), 'test answer');
  const repeated = h.requests[2].body.messages;
  assert.deepEqual(repeated.map(message => message.role), ['system', 'user', 'assistant', 'user', 'assistant', 'user']);
  assert.match(repeated[3].content[0].text, /Continue$/);
  assert.deepEqual(repeated[3].content.filter(part => part.type === 'image_url').map(part => part.image_url.url), [c]);
  assert.equal(repeated[4].content, 'next answer');
  assert.deepEqual(repeated[5].content.filter(part => part.type === 'image_url').map(part => part.image_url.url), [a]);
  const fullHistory = Array(5).fill({ images: Array(5).fill(a), prompt: '', answer: 'answer' });
  await assert.rejects(analyze(null, { images: [a], prompt: '', history: fullHistory }), /more than 20 previous screenshots/i);
  await assert.rejects(analyze(null, { images: [a, a, a, a, a, a], prompt: '' }), /up to five screenshots/i);
  for (const invalid of [
    { ...firstTurn, images: ['not an image'] },
    { ...firstTurn, images: [] },
    { ...firstTurn, images: Array(6).fill(a) },
    { ...firstTurn, prompt: 'x'.repeat(10001) },
    { ...firstTurn, answer: '' },
    { ...firstTurn, answer: 'x'.repeat(100001) }
  ]) await assert.rejects(analyze(null, { images: [a], prompt: '', history: [invalid] }), /previous question is unavailable/i);
  assert.equal(h.requests.length, 3);
});

test('DeepSeek empty and filtered responses report why an answer was unavailable', async () => {
  const cases = [
    [{ finish_reason: 'length', message: { content: '', reasoning_content: 'thinking' } }, /output limit before producing an answer/i],
    [{ finish_reason: 'content_filter', message: { content: '' } }, /filtered/i],
    [{ finish_reason: 'stop', message: { content: '', refusal: 'refused' } }, /filtered/i],
    [{ finish_reason: 'insufficient_system_resource', message: { content: '' } }, /service was busy/i],
    [{ finish_reason: 'aborted', message: { content: '' } }, /stopped generating/i],
    [{ finish_reason: 'stop', message: { content: '  ' } }, /returned no answer/i]
  ];
  for (const [choice, expected] of cases) {
    const h = await createHarness({ fetchImpl: async () => ({ ok: true, json: async () => ({ choices: [choice] }) }) });
    await assert.rejects(h.handlers.get('analyze')(null, { images: ['data:image/png;base64,AAAA'], prompt: '' }), expected);
  }
  const h = await createHarness({ fetchImpl: async () => ({ ok: true, json: async () => ({ choices: [{ finish_reason: 'length', message: { content: 'Partial answer' } }] }) }) });
  assert.match(await h.handlers.get('analyze')(null, { images: ['data:image/png;base64,AAAA'], prompt: '' }), /Partial answer[\s\S]*cut off/i);
});

test('the selected programming language reaches the AI request without forcing non-code answers', async () => {
  const h = await createHarness();
  const input = { images: ['data:image/png;base64,AAAA'], prompt: '', programmingLanguage: 'python3' };
  await h.handlers.get('analyze')(null, input);
  const instruction = h.requests[0].body.messages[0].content;
  assert.match(instruction, /prefer Python 3/);
  assert.match(instruction, /unless the question explicitly requires another language/);
  assert.match(instruction, /non-programming questions/);
  await assert.rejects(h.handlers.get('analyze')(null, { ...input, programmingLanguage: '__proto__' }), /valid programming language/i);
  assert.equal(h.requests.length, 1);
});

test('cancel waits for the old request to settle before allowing a new one', async () => {
  let finishCanceledRequest;
  const h = await createHarness({ fetchImpl: async (_url, options, count) => {
    if (count > 1) return { ok: true, json: async () => ({ choices: [{ message: { content: 'new answer' } }] }) };
    return new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => { finishCanceledRequest = () => reject(new Error('aborted')); }, { once: true });
    });
  } });
  const analyze = h.handlers.get('analyze');
  const input = { images: ['data:image/png;base64,AAAA'], prompt: '' };
  const first = assert.rejects(analyze(null, input), /aborted/);
  let cancelFinished = false;
  const cancel = h.handlers.get('cancel-analysis')().then(() => { cancelFinished = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(typeof finishCanceledRequest, 'function');
  assert.equal(cancelFinished, false);
  await assert.rejects(analyze(null, input), /already in progress/i);
  finishCanceledRequest();
  await first;
  await cancel;
  assert.equal(cancelFinished, true);
  assert.equal(await analyze(null, input), 'new answer');
});

test('other shortcuts and capture do not reveal a hidden window', async () => {
  const h = await createHarness();
  const main = h.windows[0];
  h.shortcuts.get('CommandOrControl+B')();
  assert.equal(main.visible, false);
  h.shortcuts.get('CommandOrControl+H')();
  assert.equal(main.visible, false);
  assert.deepEqual(main.sent[0], ['shortcut-action', 'capture']);
  await h.handlers.get('capture-screen')(null, 'full', '22');
  assert.equal(main.visible, false);
  h.shortcuts.get('CommandOrControl+B')();
  assert.equal(main.visible, true);
});

test('the floating window requests protection before it is first shown', async () => {
  const h = await createHarness();
  const main = h.windows[0];
  assert.equal(main.options.show, false);
  assert.equal(main.options.transparent, true);
  assert.equal(main.skipTaskbar, true);
  assert.ok(main.operations.indexOf('protect:true') >= 0);
  assert.ok(main.operations.indexOf('show') > main.operations.indexOf('protect:true'));
  assert.equal(main.visible, true);
});

test('when hide shortcuts are unavailable, minimize remains recoverable from the taskbar', async () => {
  const h = await createHarness({ unavailableShortcuts: ['CommandOrControl+B', 'CommandOrControl+Shift+Space'] });
  const main = h.windows[0];
  assert.equal(main.skipTaskbar, false);
  assert.throws(() => h.handlers.get('hide-window')(), /shortcuts are unavailable/i);
  h.handlers.get('minimize-window')();
  assert.equal(main.minimized, true);
  assert.equal(main.skipTaskbar, false);
  main.restore();
  assert.equal(main.visible, true);
  assert.equal(main.skipTaskbar, false);
});

test('the alternate hide shortcut keeps taskbar exclusion and can restore the window', async () => {
  const h = await createHarness({ unavailableShortcuts: ['CommandOrControl+B'] });
  const main = h.windows[0];
  assert.equal(main.skipTaskbar, true);
  h.handlers.get('hide-window')();
  assert.equal(main.visible, false);
  h.shortcuts.get('CommandOrControl+Shift+Space')();
  assert.equal(main.visible, true);
  h.handlers.get('minimize-window')();
  assert.equal(main.skipTaskbar, false);
  main.restore();
  assert.equal(main.skipTaskbar, true);
});

test('hiding during area selection is respected when capture ends', async () => {
  const h = await createHarness();
  const main = h.windows[0];
  const pending = h.handlers.get('capture-screen')(null, 'area', '22');
  const overlay = h.windows[1];
  h.shortcuts.get('CommandOrControl+B')();
  assert.equal(main.visible, false);
  await assert.rejects(h.handlers.get('capture-screen')(null, 'full', '22'), /already in progress/i);
  h.ipcMain.emit('area-selection', { sender: overlay.webContents }, null);
  assert.equal(await pending, null);
  assert.equal(main.visible, false);
  h.shortcuts.get('CommandOrControl+B')();
  assert.equal(main.visible, true);
});

test('movement shortcuts can cross to an adjacent monitor without losing the toolbar', async () => {
  const h = await createHarness();
  const main = h.windows[0];
  for (let i = 0; i < 20; i++) h.shortcuts.get('CommandOrControl+Left')();
  assert.equal(main.bounds.x, -800);
  assert.equal(main.bounds.y, 0);
  for (let i = 0; i < 20; i++) h.shortcuts.get('CommandOrControl+Right')();
  assert.equal(main.bounds.x, 0);

  h.displays[1].bounds = { x: 0, y: -720, width: 1280, height: 720 };
  for (let i = 0; i < 2; i++) h.shortcuts.get('CommandOrControl+Up')();
  assert.equal(main.bounds.y, -80);
  for (let i = 0; i < 2; i++) h.shortcuts.get('CommandOrControl+Down')();
  assert.equal(main.bounds.y, 0);
});

test('movement shortcuts leave a reachable portion on a single display', async () => {
  const h = await createHarness();
  h.displays.pop();
  const main = h.windows[0];
  for (let i = 0; i < 100; i++) h.shortcuts.get('CommandOrControl+Left')();
  for (let i = 0; i < 100; i++) h.shortcuts.get('CommandOrControl+Up')();
  assert.ok(main.bounds.x + main.bounds.width >= 80);
  assert.ok(main.bounds.y + 80 >= 40);
});
