const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function rendererHarness({ hideShortcutsAvailable = true, clickThroughAvailable = true, failRequest = 0, failMessage = 'Simulated request failure', failSave = 0, storage = new Map() } = {}) {
  const elements = new Map();
  class Element {
    constructor(id) { this.id = id; this.value = ''; this.textContent = ''; this.hidden = false; this.disabled = false; this.children = []; this.events = {}; this.scrollCalls = []; this.firstChild = { textContent: '' }; }
    addEventListener(name, callback) { this.events[name] = callback; }
    click() { if (!this.disabled && this.events.click) return this.events.click(); }
    removeAttribute(name) { delete this[name]; }
    setAttribute(name, value) { this[name] = value; }
    replaceChildren() { this.children = []; }
    appendChild(child) { this.children.push(child); }
    scrollBy(options) { this.scrollCalls.push(options); }
  }
  const get = id => { if (!elements.has(id)) elements.set(id, new Element(id)); return elements.get(id); };
  get('capture-mode').value = 'area';
  get('programming-language').value = 'javascript';
  const captures = ['capture-a', 'capture-b', 'capture-c', 'capture-d', 'capture-e', 'capture-f'];
  const requests = [];
  const saves = [];
  let captureCalls = 0;
  const captureLanguages = [];
  const expandedCalls = [];
  const clipboardWrites = [];
  let minimizeCalls = 0;
  let shortcut;
  let clickThroughChanged;
  let clickThroughEnabled = clickThroughAvailable;
  const pocket = {
    copyAnswerCode: async text => { clipboardWrites.push(text); },
    capture: async (_mode, _display, language) => { captureCalls++; captureLanguages.push(language); return captures.shift(); },
    analyze: async request => { requests.push(JSON.parse(JSON.stringify(request))); if (requests.length === failRequest) throw new Error(failMessage); return `answer-${requests.length}`; },
    saveRecord: async record => { saves.push(JSON.parse(JSON.stringify(record))); if (saves.length === failSave) throw new Error('Simulated disk error'); return { id: record.id || `record-${saves.length}` }; },
    openRecords: async () => {},
    listDisplays: async () => [], configStatus: async () => true,
    shortcutStatus: async () => ({ 'CommandOrControl+B': hideShortcutsAvailable, 'CommandOrControl+Shift+Space': hideShortcutsAvailable, 'CommandOrControl+Shift+X': clickThroughAvailable }),
    clickThroughStatus: async () => clickThroughEnabled,
    toggleClickThrough: async () => { clickThroughEnabled = !clickThroughEnabled; clickThroughChanged(clickThroughEnabled); },
    setExpanded: async expanded => { expandedCalls.push(expanded); }, cancelAnalysis: async () => {}, hide: async () => {},
    minimize: async () => { minimizeCalls++; },
    onShortcut: callback => { shortcut = callback; },
    onClickThroughChange: callback => { clickThroughChanged = callback; }, onClickThroughError: () => {}
  };
  const source = fs.readFileSync(path.join(__dirname, '..', 'renderer.js'), 'utf8');
  const localStorage = { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) };
  const document = { documentElement: {}, getElementById: get, createElement: () => new Element('option') };
  let voiceOptions;
  const createVoiceController = options => { voiceOptions = options; return { languageChanged() {} }; };
  vm.runInNewContext(source, { window: { pocket, localStorage, createVoiceController }, document, console }, { filename: 'renderer.js' });
  return { get, document, requests, saves, captureLanguages, expandedCalls, clipboardWrites, voiceLanguage: () => voiceOptions.responseLanguage(), transcriptionLanguage: () => voiceOptions.transcriptionLanguage(), captureCalls: () => captureCalls, minimizeCalls: () => minimizeCalls, shortcut: action => shortcut(action), clickThroughChange: enabled => { clickThroughEnabled = enabled; clickThroughChanged(enabled); } };
}

test('click-through controls show the current mode and follow shortcut changes', async () => {
  const h = rendererHarness();
  await Promise.resolve();
  assert.equal(h.get('click-through').disabled, false);
  assert.equal(h.get('click-through')['aria-pressed'], 'true');
  assert.equal(h.get('click-through-setting').textContent, 'Disable');
  h.clickThroughChange(false);
  assert.equal(h.get('click-through-setting').textContent, 'Enable');
  await h.get('click-through-setting').click();
  assert.equal(h.get('click-through')['aria-pressed'], 'true');
  assert.equal(h.get('click-through-setting').textContent, 'Disable');
  assert.match(h.get('message').textContent, /Ctrl\+Shift\+X/);
  h.clickThroughChange(false);
  assert.equal(h.get('click-through')['aria-pressed'], 'false');
  assert.equal(h.get('click-through-setting').textContent, 'Enable');
  h.get('interface-zh').click();
  assert.equal(h.get('click-through-setting').textContent, '开启');
});

test('click-through controls stay unavailable if the shortcut cannot register', async () => {
  const h = rendererHarness({ clickThroughAvailable: false });
  await Promise.resolve();
  assert.equal(h.get('click-through').disabled, true);
  assert.equal(h.get('click-through-setting').disabled, true);
  assert.match(h.get('click-through').title, /shortcut unavailable/i);
});

test('copy answer copies fenced code without explanations or example output', async () => {
  const h = rendererHarness();
  await Promise.resolve();
  await h.get('capture').click();
  await h.get('analyze').click();
  h.get('answer').textContent = 'Explanation\n```python\ndef solve():\n    return 42\n```\nOutput:\n```text\n42\n```\nMore code:\n~~~python\nprint(solve())\n~~~';
  await h.get('copy').click();
  assert.deepEqual(h.clipboardWrites, ['def solve():\n    return 42\n\nprint(solve())']);
  assert.equal(h.get('message').textContent, 'Code copied to clipboard.');
  h.get('answer').textContent = 'No code here.\n```output\n42\n```\n```python\nunfinished';
  await h.get('copy').click();
  assert.equal(h.clipboardWrites.length, 1);
  assert.equal(h.get('message').textContent, 'No code block found in the answer.');
});

test('copy shortcut excludes input and output examples inside and outside code fences', async () => {
  const h = rendererHarness();
  await Promise.resolve();
  const code = 'class Solution {\npublic:\n    vector<int> twoSum(vector<int>& nums, int target) {\n        return {};\n    }\n};';
  const examples = 'Input: nums = [2,7,11,15], target = 9\nOutput: [0,1]\n\nInput: nums = [3,2,4], target = 6\nOutput: [1,2]';
  h.get('answer').textContent = '```cpp\n' + code + '\n\n' + examples + '\n```';
  await h.shortcut('copy-answer');
  assert.equal(h.clipboardWrites[0], code);
  h.get('answer').textContent = '```cpp\n' + code + '\n```\n\nInput:\n```\nnums = [2,7,11,15]\n```\nOutput:\n```\n[0,1]\n```';
  await h.shortcut('copy-answer');
  assert.equal(h.clipboardWrites[1], code);
  h.get('answer').textContent = '```python\ninput: str = get_input()\nprint(input)\n```';
  await h.shortcut('copy-answer');
  assert.equal(h.clipboardWrites[2], 'input: str = get_input()\nprint(input)');
});

test('copy shortcut copies code while click-through is enabled without opening a panel', async () => {
  const h = rendererHarness();
  await Promise.resolve();
  h.get('answer').textContent = 'Solution:\n```javascript\nconsole.log(42);\n```';
  await h.shortcut('copy-answer');
  assert.deepEqual(h.clipboardWrites, ['console.log(42);']);
  assert.equal(h.get('click-through')['aria-pressed'], 'true');
  assert.deepEqual(h.expandedCalls, []);
  h.get('answer').textContent = 'No code.';
  await h.shortcut('copy-answer');
  assert.deepEqual(h.clipboardWrites, ['console.log(42);']);
  assert.equal(h.get('message').textContent, 'No code block found in the answer.');
});

test('each panel requests the expanded window', async () => {
  const h = rendererHarness();
  await Promise.resolve();
  h.get('toggle-panel').click();
  h.get('show-screenshots').click();
  h.get('settings').click();
  h.get('close-panel').click();
  assert.deepEqual(h.expandedCalls, [true, true, true, false]);
});

test('interface, screenshot and voice answer languages are independent and saved', async () => {
  const storage = new Map([['programmingLanguage', 'python3']]);
  const h = rendererHarness({ storage });
  await Promise.resolve();
  h.get('open-language-settings').click();
  assert.equal(h.get('settings-main').hidden, true);
  assert.equal(h.get('language-settings').hidden, false);
  h.get('interface-zh').click();
  assert.equal(h.document.documentElement.lang, 'zh-CN');
  assert.equal(h.get('language-pane-title').textContent, '语言设置');
  assert.equal(h.get('interface-zh')['aria-pressed'], 'true');
  assert.equal(h.get('response-en')['aria-pressed'], 'true');
  assert.equal(h.get('voice-response-en')['aria-pressed'], 'true');
  h.get('response-zh').click();
  assert.equal(h.voiceLanguage(), 'en');
  h.get('interface-en').click();
  assert.equal(h.document.documentElement.lang, 'en');
  assert.equal(h.get('response-zh')['aria-pressed'], 'true');
  h.get('interface-zh').click();
  assert.equal(storage.get('interfaceLanguage'), 'zh');
  assert.equal(storage.get('responseLanguage'), 'zh');
  assert.equal(storage.get('voiceResponseLanguage'), 'en');
  assert.equal(h.get('programming-language').value, 'python3');
  h.get('close-language-settings').click();
  assert.equal(h.get('settings-main').hidden, false);
  await h.get('capture').click();
  await h.get('analyze').click();
  assert.deepEqual(h.captureLanguages, ['zh']);
  assert.equal(h.requests[0].responseLanguage, 'zh');
  assert.equal(h.requests[0].programmingLanguage, 'python3');
  const restored = rendererHarness({ storage });
  assert.equal(restored.document.documentElement.lang, 'zh-CN');
  assert.equal(restored.get('response-zh')['aria-pressed'], 'true');
  assert.equal(restored.get('voice-response-en')['aria-pressed'], 'true');
  restored.get('voice-response-zh').click();
  assert.equal(restored.voiceLanguage(), 'zh');
  assert.equal(restored.get('response-zh')['aria-pressed'], 'true');
  assert.equal(storage.get('voiceResponseLanguage'), 'zh');
  assert.equal(restored.get('programming-language').value, 'python3');
});

test('voice transcription language is selectable independently and persists', async () => {
  const storage = new Map();
  const h = rendererHarness({ storage });
  await Promise.resolve();
  assert.equal(h.transcriptionLanguage(), 'auto');
  assert.equal(h.get('voice-transcription-auto')['aria-pressed'], 'true');
  h.get('voice-transcription-zh').click();
  assert.equal(h.transcriptionLanguage(), 'zh');
  assert.equal(h.voiceLanguage(), 'en');
  assert.equal(storage.get('voiceTranscriptionLanguage'), 'zh');
  const restored = rendererHarness({ storage });
  assert.equal(restored.get('voice-transcription-zh')['aria-pressed'], 'true');
  assert.equal(restored.transcriptionLanguage(), 'zh');
  restored.get('voice-transcription-en').click();
  assert.equal(restored.transcriptionLanguage(), 'en');
  assert.equal(restored.get('voice-response-en')['aria-pressed'], 'true');
});

test('existing response language is retained separately when the settings are split', async () => {
  const storage = new Map([['responseLanguage', 'zh']]);
  const h = rendererHarness({ storage });
  await Promise.resolve();
  assert.equal(h.get('response-zh')['aria-pressed'], 'true');
  assert.equal(h.get('voice-response-zh')['aria-pressed'], 'true');
  assert.equal(storage.get('voiceResponseLanguage'), 'zh');
  h.get('response-en').click();
  assert.equal(h.voiceLanguage(), 'zh');
  const restored = rendererHarness({ storage });
  assert.equal(restored.get('response-en')['aria-pressed'], 'true');
  assert.equal(restored.get('voice-response-zh')['aria-pressed'], 'true');
  assert.equal(restored.voiceLanguage(), 'zh');
});

test('screenshot and answer views preserve the queue and follow the capture and solve workflow', async () => {
  const h = rendererHarness();
  await Promise.resolve();
  await h.get('capture').click();
  assert.equal(h.get('screenshots-view').hidden, false);
  assert.equal(h.get('answer-view').hidden, true);
  assert.equal(h.get('show-screenshots')['aria-expanded'], 'true');
  h.get('toggle-panel').click();
  assert.equal(h.get('screenshots-view').hidden, true);
  assert.equal(h.get('answer-view').hidden, false);
  assert.equal(h.get('capture-count').textContent, 'SCREENSHOTS (1/5)');
  h.get('show-screenshots').click();
  await h.get('analyze').click();
  assert.equal(h.get('answer-view').hidden, false);
  assert.equal(h.get('screenshots-view').hidden, true);
  assert.equal(h.get('answer').textContent, 'answer-1');
  assert.deepEqual(h.requests[0].images, ['capture-a']);
  h.get('show-screenshots').click();
  await h.shortcut('page-down');
  assert.equal(h.get('answer-view').hidden, false);
  assert.equal(h.get('toggle-panel')['aria-expanded'], 'true');
});

test('toolbar Screenshots and Answer buttons open and close their respective views', async () => {
  const h = rendererHarness();
  await Promise.resolve();
  h.get('show-screenshots').click();
  assert.equal(h.get('panel').hidden, false);
  assert.equal(h.get('screenshots-view').hidden, false);
  assert.equal(h.get('answer-view').hidden, true);
  assert.equal(h.get('show-screenshots')['aria-expanded'], 'true');
  assert.equal(h.get('toggle-panel')['aria-expanded'], 'false');
  h.get('toggle-panel').click();
  assert.equal(h.get('panel').hidden, false);
  assert.equal(h.get('screenshots-view').hidden, true);
  assert.equal(h.get('answer-view').hidden, false);
  assert.equal(h.get('toggle-panel')['aria-expanded'], 'true');
  h.get('show-screenshots').click();
  assert.equal(h.get('screenshots-view').hidden, false);
  h.get('show-screenshots').click();
  assert.equal(h.get('panel').hidden, true);
  assert.equal(h.get('show-screenshots')['aria-expanded'], 'false');
});

test('capture queue, delete-last and continue preserve screenshot order', async () => {
  const h = rendererHarness();
  await Promise.resolve();
  await h.get('capture').click();
  await h.get('capture').click();
  assert.equal(h.get('capture-count').textContent, 'SCREENSHOTS (2/5)');
  assert.equal(h.get('image').src, 'capture-b');
  h.get('previous-capture').click();
  assert.equal(h.get('image').src, 'capture-a');
  h.get('next-capture').click();
  assert.equal(h.get('image').src, 'capture-b');
  await h.get('analyze').click();
  assert.deepEqual(h.requests[0].images, ['capture-a', 'capture-b']);
  assert.equal(h.get('capture-count').textContent, 'SCREENSHOTS (0/5)');
  assert.equal(h.saves[0].turns[0].answer, 'answer-1');
  await h.get('capture').click();
  await h.shortcut('continue');
  await Promise.resolve();
  assert.deepEqual(h.requests[1].images, ['capture-c']);
  assert.deepEqual(h.requests[1].history, [{ images: ['capture-a', 'capture-b'], prompt: '', answer: 'answer-1' }]);
  await h.get('capture').click();
  await h.shortcut('continue');
  await Promise.resolve();
  assert.deepEqual(h.requests[2].images, ['capture-d']);
  assert.deepEqual(h.requests[2].history, [
    { images: ['capture-a', 'capture-b'], prompt: '', answer: 'answer-1' },
    { images: ['capture-c'], prompt: '', answer: 'answer-2' }
  ]);
  await h.shortcut('delete');
  assert.equal(h.get('capture-count').textContent, 'SCREENSHOTS (0/5)');
  await h.get('capture').click();
  await h.shortcut('continue');
  await Promise.resolve();
  assert.deepEqual(h.requests[3].images, ['capture-e']);
  assert.deepEqual(h.requests[3].history[2], { images: ['capture-d'], prompt: '', answer: 'answer-3' });
  assert.equal(h.saves[3].id, 'record-1');
  await h.shortcut('reset');
  assert.equal(h.get('capture-count').textContent, 'SCREENSHOTS (0/5)');
  assert.equal(h.get('image').hidden, true);
});

test('a new question sends only newly queued screenshots without previous history', async () => {
  const h = rendererHarness();
  await Promise.resolve();
  await h.get('capture').click();
  await h.get('analyze').click();
  await h.get('capture').click();
  assert.equal(h.get('answer').textContent, 'answer-1');
  await h.get('analyze').click();
  assert.deepEqual(h.requests[1].images, ['capture-b']);
  assert.deepEqual(h.requests[1].history, []);
  assert.equal(h.saves[1].id, null);
});

test('answer paging only scrolls and continuation is available after new feedback', async () => {
  const h = rendererHarness();
  await Promise.resolve();
  await h.get('capture').click();
  await h.get('analyze').click();
  assert.equal(h.get('continue-question').disabled, true);
  h.get('answer').clientHeight = 200;
  h.get('answer-next').click();
  h.get('answer-previous').click();
  assert.equal(h.requests.length, 1);
  assert.deepEqual(h.get('answer').scrollCalls.map(call => call.top), [170, -170]);
  await h.get('capture').click();
  assert.equal(h.get('continue-question').disabled, false);
  await h.get('continue-question').click();
  assert.equal(h.requests.length, 2);
  assert.deepEqual(h.requests[1].images, ['capture-b']);
});

test('a failed save retains the answer and retries without another AI request', async () => {
  const h = rendererHarness({ failSave: 1 });
  await Promise.resolve();
  await h.get('capture').click();
  await h.get('analyze').click();
  assert.equal(h.get('answer').textContent, 'answer-1');
  assert.equal(h.get('retry-save').hidden, false);
  assert.match(h.get('message').textContent, /saving failed/i);
  await h.get('retry-save').click();
  assert.equal(h.requests.length, 1);
  assert.equal(h.saves.length, 2);
  assert.equal(h.get('retry-save').hidden, true);
});
test('the programming language is saved, restored, and sent with a solution', async () => {
  const storage = new Map();
  const first = rendererHarness({ storage });
  first.get('programming-language').value = 'cpp';
  first.get('programming-language').events.change();
  assert.equal(storage.get('programmingLanguage'), 'cpp');
  const restored = rendererHarness({ storage });
  await Promise.resolve();
  assert.equal(restored.get('programming-language').value, 'cpp');
  await restored.get('capture').click();
  await restored.get('analyze').click();
  assert.equal(restored.requests[0].programmingLanguage, 'cpp');
});

test('a failed continuation can be retried without adding a failed turn to history', async () => {
  const h = rendererHarness({ failRequest: 2 });
  await Promise.resolve();
  await h.get('capture').click();
  await h.get('analyze').click();
  await h.get('capture').click();
  await h.shortcut('continue');
  await Promise.resolve();
  assert.match(h.get('message').textContent, /simulated request failure/i);
  await h.shortcut('continue');
  await Promise.resolve();
  assert.deepEqual(h.requests[2].images, ['capture-b']);
  assert.deepEqual(h.requests[2].history, [{ images: ['capture-a'], prompt: '', answer: 'answer-1' }]);
});

test('analysis errors omit Electron remote-method boilerplate', async () => {
  const h = rendererHarness({ failRequest: 1, failMessage: "Error invoking remote method 'analyze': Error: DeepSeek was busy." });
  await Promise.resolve();
  await h.get('capture').click();
  await h.get('analyze').click();
  assert.equal(h.get('message').textContent, 'DeepSeek was busy.');
});

test('a full queue blocks another capture without silently removing screenshots', async () => {
  const h = rendererHarness();
  await Promise.resolve();
  for (let i = 0; i < 5; i++) await h.get('capture').click();
  await h.get('capture').click();
  assert.equal(h.captureCalls(), 5);
  assert.equal(h.get('capture-count').textContent, 'SCREENSHOTS (5/5)');
  assert.match(h.get('message').textContent, /up to five screenshots/i);
  await h.shortcut('delete');
  await h.get('capture').click();
  assert.equal(h.captureCalls(), 6);
  assert.equal(h.get('image').src, 'capture-f');
});

test('the toolbar offers minimize when both hide shortcuts are unavailable', async () => {
  const h = rendererHarness({ hideShortcutsAvailable: false });
  await Promise.resolve();
  assert.equal(h.get('hide').disabled, false);
  assert.equal(h.get('hide').title, 'Minimize to the taskbar');
  await h.get('hide').click();
  assert.equal(h.minimizeCalls(), 1);
});
