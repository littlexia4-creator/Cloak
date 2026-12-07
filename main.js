const { app, BrowserWindow, desktopCapturer, screen, ipcMain, globalShortcut, shell, clipboard } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { saveRecord } = require('./records');
const { MAX_COMBINED_IMAGE_LENGTH, MAX_PROMPT_LENGTH, isImageList, isSolutionTurn, totalImageLength } = require('./build/solution-data');
const { voiceConversation, pcmWav } = require('./build/voice-data');
const languages = { python3: 'Python 3', javascript: 'JavaScript', java: 'Java', typescript: 'TypeScript', cpp: 'C++', c: 'C', csharp: 'C#', golang: 'Go', rust: 'Rust', php: 'PHP', swift: 'Swift', kotlin: 'Kotlin', dart: 'Dart', bash: 'Bash', ruby: 'Ruby', sql: 'SQL', r: 'R', matlab: 'MATLAB', solidity: 'Solidity', cuda: 'CUDA', verilog: 'Verilog', systemverilog: 'SystemVerilog' };
let window;
const shortcuts = {};
let pendingRequest = null;
let zoomFactor = 1;
let opacity = 1;
let desiredWindowVisible = true;
let captureInProgress = false;
let clickThroughEnabled = false;
let systemAudioRequestExpires = 0;
const clickThroughShortcut = 'CommandOrControl+Shift+X';
const lastShortcutAction = { capture: -Infinity, analyze: -Infinity };
function sendGuardedShortcut(action) {
  const now = Date.now();
  if (now - lastShortcutAction[action] < 1000) return;
  lastShortcutAction[action] = now;
  sendAction(action);
}
function canRestoreWithShortcut() { return Boolean(shortcuts['CommandOrControl+B'] || shortcuts['CommandOrControl+Shift+Space']); }
function toggleClickThrough() {
  if (!window || window.isDestroyed()) return clickThroughEnabled;
  if (!clickThroughEnabled && !shortcuts[clickThroughShortcut]) throw new Error('The click-through shortcut is unavailable.');
  const next = !clickThroughEnabled;
  window.setIgnoreMouseEvents(next, next ? { forward: true } : undefined);
  clickThroughEnabled = next;
  window.webContents.send('click-through-changed', next);
  return next;
}
function toggleClickThroughFromShortcut() {
  try { toggleClickThrough(); }
  catch (error) {
    console.error('Could not change click-through mode:', error.message);
    if (window && !window.isDestroyed()) window.webContents.send('click-through-error');
  }
}
function configKey() {
  try { const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.local.json'), 'utf8')); return typeof data.deepseekApiKey === 'string' ? data.deepseekApiKey.trim() : ''; }
  catch { return ''; }
}
function toggleWindow() {
  if (!window || window.isDestroyed()) return;
  desiredWindowVisible = !desiredWindowVisible || (!captureInProgress && window.isMinimized());
  if (captureInProgress) return;
  if (!desiredWindowVisible) window.hide();
  else { if (window.isMinimized()) window.restore(); window.show(); window.focus(); }
}
function sendAction(action) {
  if (!window || window.isDestroyed()) return;
  window.webContents.send('shortcut-action', action);
}
function moveWindow(dx, dy) {
  if (!window || window.isDestroyed()) return;
  const bounds = window.getBounds();
  const target = { x: bounds.x + dx, y: bounds.y + dy };
  let nearest = null;
  for (const display of screen.getAllDisplays()) {
    const area = display.workArea || display.bounds;
    const visibleWidth = Math.min(80, bounds.width, area.width);
    const visibleHeight = Math.min(40, bounds.height, area.height);
    const x = Math.max(area.x - bounds.width + visibleWidth, Math.min(target.x, area.x + area.width - visibleWidth));
    const y = Math.max(area.y - visibleHeight, Math.min(target.y, area.y + area.height - visibleHeight));
    const distance = Math.abs(x - target.x) + Math.abs(y - target.y);
    if (!nearest || distance < nearest.distance) nearest = { x, y, distance };
  }
  if (nearest) window.setPosition(Math.round(nearest.x), Math.round(nearest.y));
}
function changeOpacity(delta) {
  opacity = Math.max(0.4, Math.min(1, Math.round((opacity + delta) * 10) / 10));
  window.setOpacity(opacity);
}
function changeZoom(delta) {
  zoomFactor = delta === 0 ? 1 : Math.max(0.7, Math.min(1.3, Math.round((zoomFactor + delta) * 10) / 10));
  window.webContents.setZoomFactor(zoomFactor);
}
function createWindow() {
  window = new BrowserWindow({ width: 660, height: 68, minWidth: 620, minHeight: 68, resizable: false, frame: false, transparent: true, alwaysOnTop: true, show: false, skipTaskbar: true, backgroundColor: '#00000000', autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  window.setAlwaysOnTop(true, 'screen-saver', 1);
  window.setContentProtection(true);
  window.once('ready-to-show', () => { if (desiredWindowVisible && !captureInProgress && window && !window.isDestroyed()) window.show(); });
  window.on('restore', () => { desiredWindowVisible = true; window.setSkipTaskbar(canRestoreWithShortcut()); });
  window.loadFile('index.html').catch(error => { console.error('Could not load Interview Pocket:', error.message); app.quit(); });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
}
app.whenReady().then(() => {
  createWindow();
  if (window.webContents.session?.setDisplayMediaRequestHandler) {
    window.webContents.session.setDisplayMediaRequestHandler(async (request, callback) => {
      if (!window || window.isDestroyed() || request.frame !== window.webContents.mainFrame || !systemAudioRequestExpires || Date.now() >= systemAudioRequestExpires) return callback(null);
      systemAudioRequestExpires = 0;
      try {
        const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
        callback(sources.length ? { video: sources[0], audio: 'loopback' } : null);
      } catch { callback(null); }
    });
  }
  for (const [accelerator, handler] of [
    ['CommandOrControl+B', toggleWindow],
    ['CommandOrControl+Shift+Space', toggleWindow],
    [clickThroughShortcut, toggleClickThroughFromShortcut],
    ['CommandOrControl+Shift+C', () => sendAction('copy-answer')],
    ['CommandOrControl+H', () => sendGuardedShortcut('capture')],
    ['CommandOrControl+M', () => sendAction('voice-toggle')],
    ['CommandOrControl+G', () => sendAction('voice-answer')],
    ['CommandOrControl+J', () => sendAction('voice-code')],
    ['CommandOrControl+Enter', () => sendGuardedShortcut('analyze')],
    ['CommandOrControl+L', () => sendAction('delete')],
    ['CommandOrControl+R', () => sendAction('reset')],
    ['CommandOrControl+D', () => sendAction('continue')],
    ['CommandOrControl+,', () => sendAction('page-up')],
    ['CommandOrControl+.', () => sendAction('page-down')],
    ['CommandOrControl+;', () => sendAction('scroll-up')],
    ["CommandOrControl+'", () => sendAction('scroll-down')],
    ['CommandOrControl+Left', () => moveWindow(-40, 0)],
    ['CommandOrControl+Right', () => moveWindow(40, 0)],
    ['CommandOrControl+Up', () => moveWindow(0, -40)],
    ['CommandOrControl+Down', () => moveWindow(0, 40)],
    ['CommandOrControl+[', () => changeOpacity(-0.1)],
    ['CommandOrControl+]', () => changeOpacity(0.1)],
    ['CommandOrControl+-', () => changeZoom(-0.1)],
    ['CommandOrControl+0', () => changeZoom(0)],
    ['CommandOrControl+=', () => changeZoom(0.1)],
    ['CommandOrControl+Q', () => app.quit()]
  ]) {
    try { shortcuts[accelerator] = globalShortcut.register(accelerator, handler); }
    catch { shortcuts[accelerator] = false; }
  }
  window.setSkipTaskbar(canRestoreWithShortcut());
  if (shortcuts[clickThroughShortcut]) {
    try { window.setIgnoreMouseEvents(true, { forward: true }); clickThroughEnabled = true; }
    catch (error) { console.error('Could not enable click-through on startup:', error.message); }
  }
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());
ipcMain.handle('copy-answer-code', (event, code) => {
  if (!window || event.sender !== window.webContents || typeof code !== 'string' || !code) throw new Error('Cannot copy answer code.');
  clipboard.writeText(code);
});
ipcMain.handle('shortcut-status', () => shortcuts);
ipcMain.handle('click-through-status', () => clickThroughEnabled);
ipcMain.handle('toggle-click-through', () => toggleClickThrough());
ipcMain.handle('config-status', () => Boolean(configKey()));
ipcMain.handle('voice-arm-system-audio', event => {
  if (!window || event.sender !== window.webContents) throw new Error('Cannot start system audio capture.');
  systemAudioRequestExpires = Date.now() + 10000;
});
ipcMain.handle('voice-disarm-system-audio', event => {
  if (window && event.sender === window.webContents) systemAudioRequestExpires = 0;
});
ipcMain.handle('voice-transcribe', async (event, { samples, sampleRate } = {}) => {
  if (!window || event.sender !== window.webContents) throw new Error('Cannot transcribe audio from this window.');
  const apiKey = configKey();
  if (!apiKey) throw new Error('Set deepseekApiKey in config.local.json first.');
  const wav = pcmWav(samples, sampleRate);
  const form = new FormData();
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'voice.wav');
  const response = await fetch('https://api.deepseek.com/v1/tools/asr', {
    method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, body: form, signal: AbortSignal.timeout(60000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Voice transcription failed (${response.status}): ${data.error?.message || 'Check your key, balance, and network connection.'}`);
  if (typeof data.text !== 'string') throw new Error('Voice transcription returned an invalid response.');
  return data.text.trim();
});
ipcMain.handle('voice-answer', async (event, { messages, programmingLanguage = 'javascript', responseLanguage = 'en', mode = 'interview' } = {}) => {
  if (!window || event.sender !== window.webContents) throw new Error('Cannot request a voice answer from this window.');
  const apiKey = configKey();
  if (!apiKey) throw new Error('Set deepseekApiKey in config.local.json first.');
  if (typeof programmingLanguage !== 'string' || !Object.hasOwn(languages, programmingLanguage)) throw new Error('Select a valid programming language in Settings.');
  if (!['en', 'zh'].includes(responseLanguage) || !['interview', 'code'].includes(mode)) throw new Error('Invalid voice answer settings.');
  const conversation = voiceConversation(messages);
  const task = mode === 'code' ? 'Solve the latest programming question and include runnable code.' : 'Suggest a concise answer to the latest interviewer question.';
  const response = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model: 'deepseek-flash', thinking: { type: 'disabled' }, max_tokens: 8192, messages: [
      { role: 'system', content: `You are an interview preparation assistant. ${task} Explain uncertainty and never invent the candidate's experience. Prefer ${languages[programmingLanguage]} for code unless the question requires another language. Write explanations in ${responseLanguage === 'zh' ? 'Simplified Chinese' : 'English'}.` },
      { role: 'user', content: conversation }
    ] }), signal: AbortSignal.timeout(120000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Voice answer failed (${response.status}): ${data.error?.message || 'Check your key, balance, and network connection.'}`);
  const choice = data.choices?.[0];
  if (choice?.finish_reason === 'content_filter' || choice?.message?.refusal) throw new Error('DeepSeek could not answer because the request was filtered.');
  const content = choice?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new Error('DeepSeek returned no voice answer. Please retry.');
  return choice.finish_reason === 'length' ? `${content}\n\n[The answer was cut off at the output limit.]` : content;
});
const recordsDirectory = () => path.join(app.getPath('userData'), 'solution-records');
ipcMain.handle('save-record', (_event, record) => saveRecord(recordsDirectory(), record));
ipcMain.handle('open-records', async () => {
  const directory = recordsDirectory();
  await fs.promises.mkdir(directory, { recursive: true });
  const error = await shell.openPath(directory);
  if (error) throw new Error(`Could not open saved records: ${error}`);
});
ipcMain.handle('list-displays', () => {
  const primaryId = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((display, index) => ({
    id: String(display.id),
    label: `Display ${index + 1}${display.id === primaryId ? ' (Primary)' : ''} · ${display.size.width} × ${display.size.height}`,
    primary: display.id === primaryId
  }));
});
ipcMain.handle('set-expanded', (_event, expanded) => {
  if (!window || window.isDestroyed()) return;
  const bounds = window.getBounds();
  const workArea = screen.getDisplayMatching(bounds).workArea;
  const height = Math.min(expanded ? 810 : 68, workArea.height);
  const y = Math.max(workArea.y, Math.min(bounds.y, workArea.y + workArea.height - height));
  window.setBounds({ x: bounds.x, y, width: bounds.width, height }, true);
});
ipcMain.handle('hide-window', () => {
  if (!canRestoreWithShortcut()) throw new Error('The global shortcuts are unavailable. Minimize the window instead.');
  desiredWindowVisible = false;
  window.hide();
});
ipcMain.handle('minimize-window', () => {
  if (!window || window.isDestroyed()) return;
  window.setSkipTaskbar(false);
  desiredWindowVisible = false;
  window.minimize();
});
function selectArea(display, interfaceLanguage) {
  return new Promise((resolve, reject) => {
    const bounds = display.bounds;
    const overlay = new BrowserWindow({
      x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height,
      frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: false, movable: false,
      skipTaskbar: true, alwaysOnTop: true, show: false, fullscreenable: false,
      webPreferences: { preload: path.join(__dirname, 'selection-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
    });
    overlay.setContentProtection(true);
    let settled = false;
    function finish(value, error) {
      if (settled) return;
      settled = true;
      ipcMain.removeListener('area-selection', onSelection);
      if (!overlay.isDestroyed()) overlay.destroy();
      if (error) reject(error); else resolve(value);
    }
    function onSelection(event, selection) {
      if (event.sender !== overlay.webContents) return;
      if (selection === null) return finish(null);
      const { x, y, width, height } = selection || {};
      if (![x, y, width, height].every(Number.isFinite) || x < 0 || y < 0 || width < 10 || height < 10 || x + width > bounds.width + 1 || y + height > bounds.height + 1) return finish(null);
      finish({ x, y, width, height });
    }
    ipcMain.on('area-selection', onSelection);
    overlay.on('closed', () => finish(null));
    overlay.webContents.on('did-fail-load', () => finish(null, new Error('Could not open area selection.')));
    overlay.once('ready-to-show', () => { overlay.setAlwaysOnTop(true, 'screen-saver'); overlay.show(); overlay.focus(); });
    overlay.loadFile('selection.html', { query: { lang: interfaceLanguage } }).catch(() => finish(null, new Error('Could not open area selection.')));
  });
}
ipcMain.handle('capture-screen', async (_event, mode, displayId, interfaceLanguage = 'en') => {
  if (!['en', 'zh'].includes(interfaceLanguage)) throw new Error('Select a valid interface language in Settings.');
  if (captureInProgress) throw new Error('A screenshot capture is already in progress.');
  const display = displayId ? screen.getAllDisplays().find(item => String(item.id) === displayId) : screen.getPrimaryDisplay();
  if (!display) throw new Error('The selected display is no longer available. Select a display in Settings.');
  const size = display.size;
  const scale = display.scaleFactor;
  if (window.isMinimized()) desiredWindowVisible = false;
  captureInProgress = true;
  try {
    window.hide();
    const selection = mode === 'full' ? null : await selectArea(display, interfaceLanguage);
    if (mode !== 'full' && !selection) return null;
    await new Promise(resolve => setTimeout(resolve, mode === 'full' ? 200 : 100));
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(size.width * scale), height: Math.round(size.height * scale) }, fetchWindowIcons: false });
    const source = sources.find(item => item.display_id === String(display.id)) || (sources.length === 1 && screen.getAllDisplays().length === 1 ? sources[0] : null);
    if (!source || source.thumbnail.isEmpty()) throw new Error('Could not capture the selected display. Check screen capture permissions.');
    if (!selection) return source.thumbnail.toDataURL();
    const actual = source.thumbnail.getSize();
    const factorX = actual.width / display.bounds.width;
    const factorY = actual.height / display.bounds.height;
    const x = Math.max(0, Math.floor(selection.x * factorX));
    const y = Math.max(0, Math.floor(selection.y * factorY));
    const right = Math.min(actual.width, Math.ceil((selection.x + selection.width) * factorX));
    const bottom = Math.min(actual.height, Math.ceil((selection.y + selection.height) * factorY));
    return source.thumbnail.crop({ x, y, width: right - x, height: bottom - y }).toDataURL();
  } finally {
    captureInProgress = false;
    if (desiredWindowVisible && window && !window.isDestroyed()) { window.show(); window.focus(); }
  }
});
ipcMain.handle('cancel-analysis', async () => {
  const request = pendingRequest;
  if (!request) return;
  request.controller.abort();
  await request.finished;
});
ipcMain.handle('analyze', async (_event, { images, image, prompt, programmingLanguage = 'javascript', responseLanguage = 'en', history = [] }) => {
  const apiKey = configKey();
  if (!apiKey) throw new Error('Set deepseekApiKey in config.local.json first.');
  if (typeof programmingLanguage !== 'string' || !Object.hasOwn(languages, programmingLanguage)) throw new Error('Select a valid programming language in Settings.');
  if (!['en', 'zh'].includes(responseLanguage)) throw new Error('Select a valid response language in Settings.');
  if (typeof prompt !== 'string' || prompt.length > MAX_PROMPT_LENGTH) throw new Error('The prompt is too long.');
  const current = Array.isArray(images) ? images : [image];
  if (!isImageList(current)) throw new Error('Capture up to five screenshots, or use a smaller display resolution.');
  if (!Array.isArray(history) || history.length > 20 || !history.every(isSolutionTurn)) throw new Error('The previous question is unavailable. Start a new solution.');
  const previous = history.flatMap(turn => turn.images);
  if (previous.length > 20) throw new Error('This question has more than 20 previous screenshots. Start a new solution.');
  if (totalImageLength([...previous, ...current]) > MAX_COMBINED_IMAGE_LENGTH) throw new Error('Screenshots are too large to send together.');
  if (pendingRequest) throw new Error('An analysis is already in progress.');
  const controller = new AbortController();
  let finishRequest;
  const request = { controller, finished: new Promise(resolve => { finishRequest = resolve; }) };
  pendingRequest = request;
  const messages = [{ role: 'system', content: `You are a concise interview preparation assistant. Read the screenshot carefully, answer the user’s question, and explain uncertainty. Never invent the user’s experience. For programming solutions, prefer ${languages[programmingLanguage]} unless the question explicitly requires another language. Put runnable solution code in fenced code blocks labelled with the programming language. Keep example input and output outside fenced code blocks. For non-programming questions, answer in the appropriate format. Write the answer and explanations in ${responseLanguage === 'zh' ? 'Simplified Chinese' : 'English'}, keeping code syntax intact.` }];
  const imageParts = items => items.map(url => ({ type: 'image_url', image_url: { url } }));
  const userMessage = (items, text, isContinuation) => ({ role: 'user', content: [{ type: 'text', text: isContinuation ? `Continue the previous question using these additional screenshots, in order. ${text.trim()}` : (text.trim() || 'Read the question in these screenshots, in order, and suggest a clear, concise answer. Explain your reasoning briefly.') }, ...imageParts(items)] });
  for (const [index, turn] of history.entries()) {
    messages.push(userMessage(turn.images, turn.prompt, index > 0));
    messages.push({ role: 'assistant', content: turn.answer });
  }
  messages.push(userMessage(current, prompt, history.length > 0));
  try {
  const response = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model: 'deepseek-flash', messages, thinking: { type: 'disabled' }, max_tokens: 8192 }), signal: AbortSignal.any([controller.signal, AbortSignal.timeout(120000)])
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`DeepSeek request failed (${response.status}): ${data.error?.message || 'Please check your key, balance, and network connection.'}`);
  const choice = data.choices?.[0];
  const content = choice?.message?.content;
  const finishReason = choice?.finish_reason;
  if (finishReason === 'content_filter' || choice?.message?.refusal) throw new Error('DeepSeek could not answer this request because it was filtered. Try a different screenshot or prompt.');
  if (typeof content !== 'string' || !content.trim()) {
    if (finishReason === 'length') throw new Error('DeepSeek reached its output limit before producing an answer. Try a smaller screenshot or a shorter question.');
    if (finishReason === 'insufficient_system_resource') throw new Error('DeepSeek could not complete the request because its service was busy. Please retry.');
    if (finishReason === 'aborted') throw new Error('DeepSeek stopped generating the answer. Please retry.');
    throw new Error('DeepSeek returned no answer. Please retry with a clearer screenshot or a shorter prompt.');
  }
  return finishReason === 'length' ? `${content}\n\n[The answer was cut off at the output limit.]` : content;
  } finally { if (pendingRequest === request) pendingRequest = null; finishRequest(); }
});
