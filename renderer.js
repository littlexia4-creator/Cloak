const $ = id => document.getElementById(id);
let screenshots = [];
let previewIndex = -1;
let nextCaptureId = 0;
let busy = false;
let hasConfigKey = false;
let activePanel = null;
let workspaceView = 'screenshots';
let operation = null;
let canHideGlobally = false;
let clickThroughEnabled = false;
let canToggleClickThrough = false;
let clickThroughRevision = 0;
let requestSerial = 0;
let conversationTurns = [];
let recordId = null;
let pendingSave = null;
let displayRefresh = 0;
let interfaceLanguage = 'en';
let responseLanguage = 'en';
let voiceResponseLanguage = 'en';
let voiceTranscriptionLanguage = 'auto';
let configChecked = false;
let lastMessage = { text: '', error: false };
let voiceController = null;
const uiLabels = {
  en: {
    'capture-label': 'capture', 'show-screenshots': 'Screenshots', 'answer-button-label': 'Answer', 'show-voice': 'Voice',
    'previous-capture': 'Previous', 'next-capture': 'Next', 'clear': 'Delete last',
    'empty-message': 'Your screenshots will appear here.', 'empty-help': 'Press Ctrl+H, then drag or click two corners.',
    'answer-heading': 'ANSWER', 'answer-previous': 'Previous page', 'answer-next': 'Next page', 'copy': 'Copy answer',
    'continue-question': 'Continue this question (Ctrl+D)', 'retry-save': 'Retry saving', 'discard-unsaved': 'Discard unsaved record', 'open-records': 'Open records folder',
    'programming-label': 'Programming language', 'programming-help': 'Preferred language for code in screenshot answers',
    'language-settings-label': 'Language settings', 'language-pane-title': 'Language settings', 'interface-language-label': 'Interface language', 'response-language-label': 'Screenshot answer language', 'voice-response-language-label': 'Voice answer language', 'voice-transcription-language-label': 'Voice transcription language',
    'capture-mode-label': 'Screenshot mode', 'capture-mode-help': 'Choose an area or the whole display', 'mode-area': 'Area capture', 'mode-full': 'Full screen',
    'display-label': 'Display', 'display-help': 'Select the screen containing the question', 'click-through-label': 'Click-through', 'click-through-help': 'Use Ctrl+Shift+X to restore mouse interaction', 'protection-label': 'Screen-sharing protection', 'protection-help': 'Capture exclusion is enabled. Test with your sharing app before relying on it.',
    'shortcuts-label': 'Keyboard shortcuts', 'shortcuts-one': 'Ctrl+H capture · Ctrl+Enter solve · Ctrl+D continue', 'shortcuts-two': 'Ctrl+B hide/show · Ctrl+L delete last · Ctrl+R reset · Ctrl+Q quit',
    'shortcuts-three': "Ctrl+, / . page · Ctrl+; / ' scroll · Ctrl+arrows move", 'shortcuts-four': 'Ctrl+[ / ] opacity · Ctrl+- / 0 / = zoom', 'shortcuts-five': 'Ctrl+M voice · Ctrl+G answer · Ctrl+J code · Ctrl+Shift+C copy answer',
    'config-disclosure': 'The API key is read from config.local.json. Keep this file private.', 'response-zh': 'Chinese', 'response-en': 'English', 'voice-response-zh': 'Chinese', 'voice-response-en': 'English', 'voice-transcription-auto': 'Automatic', 'voice-transcription-zh': 'Chinese', 'voice-transcription-en': 'English'
  },
  zh: {
    'capture-label': '截图', 'show-screenshots': '截图列表', 'answer-button-label': '答案', 'show-voice': '语音',
    'previous-capture': '上一张', 'next-capture': '下一张', 'clear': '删除最后一张',
    'empty-message': '截图将显示在这里。', 'empty-help': '按 Ctrl+H，然后拖动或点击两个角。',
    'answer-heading': '答案', 'answer-previous': '上一页', 'answer-next': '下一页', 'copy': '复制答案',
    'continue-question': '继续当前问题 (Ctrl+D)', 'retry-save': '重试保存', 'discard-unsaved': '放弃未保存的记录', 'open-records': '打开记录文件夹',
    'programming-label': '编程语言', 'programming-help': '截图答案中代码使用的首选语言',
    'language-settings-label': '语言设置', 'language-pane-title': '语言设置', 'interface-language-label': '界面语言', 'response-language-label': '截图回答语言', 'voice-response-language-label': '语音回答语言', 'voice-transcription-language-label': '语音识别语言',
    'capture-mode-label': '截图模式', 'capture-mode-help': '选择区域截图或全屏截图', 'mode-area': '区域截图', 'mode-full': '全屏截图',
    'display-label': '显示器', 'display-help': '选择显示题目的屏幕', 'click-through-label': '鼠标穿透', 'click-through-help': '按 Ctrl+Shift+X 恢复鼠标操作', 'protection-label': '屏幕共享保护', 'protection-help': '已请求排除窗口。请先在共享应用中测试。',
    'shortcuts-label': '键盘快捷键', 'shortcuts-one': 'Ctrl+H 截图 · Ctrl+Enter 解答 · Ctrl+D 继续', 'shortcuts-two': 'Ctrl+B 显示/隐藏 · Ctrl+L 删除 · Ctrl+R 重置 · Ctrl+Q 退出',
    'shortcuts-three': "Ctrl+, / . 翻页 · Ctrl+; / ' 滚动 · Ctrl+方向键 移动", 'shortcuts-four': 'Ctrl+[ / ] 透明度 · Ctrl+- / 0 / = 缩放', 'shortcuts-five': 'Ctrl+M 语音 · Ctrl+G 回答 · Ctrl+J 代码 · Ctrl+Shift+C 复制答案',
    'config-disclosure': 'API 密钥从 config.local.json 读取，请妥善保管。', 'response-zh': '中文', 'response-en': '英语', 'voice-response-zh': '中文', 'voice-response-en': '英语', 'voice-transcription-auto': '自动检测', 'voice-transcription-zh': '中文', 'voice-transcription-en': '英语'
  }
};
const chineseMessages = {
  'Could not save the programming language; it may reset when the app restarts.': '无法保存编程语言；重启后可能会重置。',
  'Could not list displays.': '无法获取显示器列表。',
  'Up to five screenshots can be queued. Delete one or reset before capturing more.': '最多可添加五张截图。请先删除截图或重置。',
  'Capture canceled.': '已取消截图。', 'Screenshot added. Review the queue before solving.': '截图已添加，请在解答前检查。',
  'Capture your screen first.': '请先截图。', 'Set deepseekApiKey in config.local.json first.': '请先在 config.local.json 中设置 deepseekApiKey。',
  'Retry saving or discard the unsaved record before solving another question.': '请先重试保存或放弃未保存的记录。',
  'Solve a question, then capture a new screenshot before continuing.': '请先解答问题，再截取新图片继续。',
  'Sending screenshots to DeepSeek…': '正在将截图发送至 DeepSeek…', 'Suggestion ready. Saved locally.': '答案已生成并保存在本地。',
  'Unsaved record discarded. The displayed answer remains available.': '已放弃未保存的记录，答案仍可查看。',
  'Code copied to clipboard.': '代码已复制到剪贴板。', 'No code block found in the answer.': '答案中没有找到代码块。', 'Could not copy; select and copy the text instead.': '无法复制，请手动选择并复制。',
  'Could not check shortcuts. Use the minimize button to keep the window accessible.': '无法检查快捷键。请使用最小化按钮。',
  'Please wait for the current operation to finish.': '请等待当前操作完成。', 'Retry saving or discard the unsaved record before resetting.': '重置前请先重试保存或放弃未保存的记录。',
  'Workspace reset.': '工作区已重置。', 'Last screenshot deleted.': '已删除最后一张截图。', 'No screenshots to delete.': '没有可删除的截图。',
  'Click-through enabled. Press Ctrl+Shift+X to restore mouse interaction.': '已开启鼠标穿透。按 Ctrl+Shift+X 恢复鼠标操作。',
  'Click-through disabled.': '已关闭鼠标穿透。', 'The click-through shortcut is unavailable.': '鼠标穿透快捷键不可用。',
  'Could not change click-through mode.': '无法更改鼠标穿透模式。',
  'Could not open area selection.': '无法打开区域截图。',
  'A screenshot capture is already in progress.': '正在截图，请稍候。',
  'The selected display is no longer available. Select a display in Settings.': '所选显示器已不可用，请在设置中重新选择。',
  'Could not capture the selected display. Check screen capture permissions.': '无法截取所选显示器，请检查屏幕截图权限。',
  'DeepSeek could not answer this request because it was filtered. Try a different screenshot or prompt.': 'DeepSeek 过滤了此请求，无法回答。请尝试其他截图或问题。',
  'DeepSeek reached its output limit before producing an answer. Try a smaller screenshot or a shorter question.': 'DeepSeek 在生成答案前已达到输出上限，请尝试较小的截图或较短的问题。',
  'DeepSeek could not complete the request because its service was busy. Please retry.': 'DeepSeek 服务繁忙，无法完成请求，请重试。',
  'DeepSeek stopped generating the answer. Please retry.': 'DeepSeek 已停止生成答案，请重试。',
  'DeepSeek returned no answer. Please retry with a clearer screenshot or a shorter prompt.': 'DeepSeek 未返回答案，请使用更清晰的截图或更短的问题重试。',
  'Screenshots are too large to send together.': '截图过大，无法一起发送。',
  'An analysis is already in progress.': '正在分析，请稍候。'
};
function message(text, error = false) {
  lastMessage = { text, error };
  $('message').textContent = interfaceLanguage === 'zh' ? (chineseMessages[text] || text) : text;
  $('message').className = error ? 'error' : '';
}
function errorMessage(error) { return String(error?.message || error).replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, ''); }
try {
  const savedTranscriptionLanguage = window.localStorage.getItem('voiceTranscriptionLanguage');
  if (['auto', 'en', 'zh'].includes(savedTranscriptionLanguage)) voiceTranscriptionLanguage = savedTranscriptionLanguage;
  if (window.localStorage.getItem('interfaceLanguage') === 'zh') interfaceLanguage = 'zh';
  if (window.localStorage.getItem('responseLanguage') === 'zh') responseLanguage = 'zh';
  const savedVoiceLanguage = window.localStorage.getItem('voiceResponseLanguage');
  voiceResponseLanguage = ['en', 'zh'].includes(savedVoiceLanguage) ? savedVoiceLanguage : responseLanguage;
  if (savedVoiceLanguage === null) window.localStorage.setItem('voiceResponseLanguage', voiceResponseLanguage);
} catch { /* Use English when local settings are unavailable. */ }
function updateLanguageControls() {
  for (const lang of ['auto', 'en', 'zh']) $(`voice-transcription-${lang}`).setAttribute('aria-pressed', String(voiceTranscriptionLanguage === lang));
  for (const lang of ['en', 'zh']) {
    $(`interface-${lang}`).setAttribute('aria-pressed', String(interfaceLanguage === lang));
    $(`response-${lang}`).setAttribute('aria-pressed', String(responseLanguage === lang));
    $(`voice-response-${lang}`).setAttribute('aria-pressed', String(voiceResponseLanguage === lang));
  }
}
function updateHideControl() {
  const zh = interfaceLanguage === 'zh';
  $('hide').title = canHideGlobally ? (zh ? '隐藏窗口 (Ctrl+B)' : 'Hide window (Ctrl+B)') : (zh ? '最小化到任务栏' : 'Minimize to the taskbar');
  $('hide').setAttribute('aria-label', canHideGlobally ? (zh ? '隐藏窗口' : 'Hide window') : (zh ? '最小化窗口' : 'Minimize window'));
}
function updateClickThroughControls() {
  const zh = interfaceLanguage === 'zh';
  const label = !canToggleClickThrough ? (zh ? '鼠标穿透快捷键不可用' : 'Click-through shortcut unavailable') :
    clickThroughEnabled ? (zh ? '关闭鼠标穿透 (Ctrl+Shift+X)' : 'Disable click-through (Ctrl+Shift+X)') :
    (zh ? '开启鼠标穿透 (Ctrl+Shift+X)' : 'Enable click-through (Ctrl+Shift+X)');
  for (const id of ['click-through', 'click-through-setting']) {
    $(id).disabled = !canToggleClickThrough;
    $(id).setAttribute('aria-pressed', String(clickThroughEnabled));
    $(id).setAttribute('aria-label', label);
    $(id).title = label;
  }
  $('click-through-setting').textContent = clickThroughEnabled ? (zh ? '关闭' : 'Disable') : (zh ? '开启' : 'Enable');
}
function updateKeyStatus() {
  const zh = interfaceLanguage === 'zh';
  $('key-status').textContent = !configChecked ? (zh ? '正在检查配置…' : 'Checking configuration…') :
    hasConfigKey ? (zh ? '已在本地配置 API 密钥' : 'API key configured locally') :
    (zh ? '请在 config.local.json 中添加密钥' : 'Add your key to config.local.json');
}
function applyInterfaceLanguage() {
  document.documentElement.lang = interfaceLanguage === 'zh' ? 'zh-CN' : 'en';
  for (const [id, text] of Object.entries(uiLabels[interfaceLanguage])) $(id).textContent = text;
  $('programming-language').setAttribute('aria-label', uiLabels[interfaceLanguage]['programming-label']);
  $('capture-mode').setAttribute('aria-label', uiLabels[interfaceLanguage]['capture-mode-label']);
  $('capture-display').setAttribute('aria-label', uiLabels[interfaceLanguage]['display-label']);
  $('close-panel').setAttribute('aria-label', interfaceLanguage === 'zh' ? '关闭面板' : 'Close panel');
  $('close-panel').title = interfaceLanguage === 'zh' ? '关闭面板' : 'Close panel';
  $('settings').setAttribute('aria-label', interfaceLanguage === 'zh' ? '设置' : 'Settings');
  $('settings').title = interfaceLanguage === 'zh' ? '设置' : 'Settings';
  $('close-language-settings').setAttribute('aria-label', interfaceLanguage === 'zh' ? '返回设置' : 'Back to settings');
  $('close-language-settings').title = interfaceLanguage === 'zh' ? '返回设置' : 'Back to settings';
  $('drag-handle').title = interfaceLanguage === 'zh' ? '拖动以移动' : 'Drag to move';
  $('drag-handle').setAttribute('aria-label', $('drag-handle').title);
  $('open-records').title = interfaceLanguage === 'zh' ? '将打开文件资源管理器，屏幕共享时可能可见' : 'Opens File Explorer, which may be visible during screen sharing';
  updateHideControl();
  updateClickThroughControls();
  $('image').setAttribute('alt', interfaceLanguage === 'zh' ? '屏幕截图' : 'Captured screen');
  updateKeyStatus();
  updateLanguageControls();
  renderCaptures();
  message(lastMessage.text, lastMessage.error);
  voiceController?.languageChanged();
}
function setLanguage(kind, lang) {
  if (!['en', 'zh'].includes(lang)) return;
  if (kind === 'interface') interfaceLanguage = lang;
  else if (kind === 'voice-response') voiceResponseLanguage = lang;
  else responseLanguage = lang;
  const key = kind === 'interface' ? 'interfaceLanguage' : kind === 'voice-response' ? 'voiceResponseLanguage' : 'responseLanguage';
  try { window.localStorage.setItem(key, lang); }
  catch { message(interfaceLanguage === 'zh' ? '无法保存语言设置。' : 'Could not save language settings.', true); }
  if (kind === 'interface') { applyInterfaceLanguage(); refreshDisplays().catch(() => message('Could not list displays.', true)); }
  else updateLanguageControls();
}
for (const kind of ['interface', 'response', 'voice-response']) {
  for (const lang of ['en', 'zh']) $(`${kind}-${lang}`).addEventListener('click', () => setLanguage(kind, lang));
}
for (const lang of ['auto', 'en', 'zh']) $(`voice-transcription-${lang}`).addEventListener('click', () => {
  voiceTranscriptionLanguage = lang;
  try { window.localStorage.setItem('voiceTranscriptionLanguage', lang); }
  catch { message(interfaceLanguage === 'zh' ? '\u65e0\u6cd5\u4fdd\u5b58\u8bed\u8a00\u8bbe\u7f6e\u3002' : 'Could not save language settings.', true); }
  updateLanguageControls();
});
$('open-language-settings').addEventListener('click', () => { $('settings-main').hidden = true; $('language-settings').hidden = false; $('open-language-settings').setAttribute('aria-expanded', 'true'); });
$('close-language-settings').addEventListener('click', () => { $('settings-main').hidden = false; $('language-settings').hidden = true; $('open-language-settings').setAttribute('aria-expanded', 'false'); });
try {
  const saved = window.localStorage.getItem('programmingLanguage');
  if (saved) $('programming-language').value = saved;
  if (!$('programming-language').value) $('programming-language').value = 'javascript';
} catch { $('programming-language').value = 'javascript'; }
$('programming-language').addEventListener('change', () => {
  try { window.localStorage.setItem('programmingLanguage', $('programming-language').value); }
  catch { message('Could not save the programming language; it may reset when the app restarts.', true); }
});
async function refreshDisplays() {
  const revision = ++displayRefresh;
  const previous = $('capture-display').value;
  const displays = await window.pocket.listDisplays();
  if (revision !== displayRefresh) return;
  const select = $('capture-display');
  select.replaceChildren();
  for (const display of displays) {
    const option = document.createElement('option');
    option.value = display.id;
    option.textContent = interfaceLanguage === 'zh' ? display.label.replace(/^Display /, '显示器 ').replace(' (Primary)', '（主显示器）') : display.label;
    select.appendChild(option);
  }
  if (!displays.length) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = interfaceLanguage === 'zh' ? '主显示器' : 'Primary display';
    select.appendChild(option);
  } else {
    select.value = displays.some(display => display.id === previous) ? previous : (displays.find(display => display.primary) || displays[0]).id;
  }
}
function selectWorkspaceView(view) {
  workspaceView = view;
  for (const name of ['screenshots', 'answer', 'voice']) {
    const selected = name === view;
    $(`${name}-view`).hidden = !selected;
  }
  if (view === 'answer' && activePanel === 'workspace') $('dot').hidden = true;
}
function showPanel(name, view) {
  activePanel = name;
  if (view) selectWorkspaceView(view);
  $('panel').hidden = !name;
  $('workspace').hidden = name !== 'workspace';
  $('settings-panel').hidden = name !== 'settings';
  $('show-screenshots').setAttribute('aria-expanded', String(name === 'workspace' && workspaceView === 'screenshots'));
  $('toggle-panel').setAttribute('aria-expanded', String(name === 'workspace' && workspaceView === 'answer'));
  $('show-voice').setAttribute('aria-expanded', String(name === 'workspace' && workspaceView === 'voice'));
  if (name === 'workspace' && workspaceView === 'answer') $('dot').hidden = true;
  if (name === 'settings') refreshDisplays().catch(() => message('Could not list displays.', true));
  window.pocket.setExpanded(Boolean(name));
}
function setBusy(value) {
  busy = value;
  $('capture').disabled = value;
  $('analyze').disabled = value || !screenshots.length;
  $('analyze').disabled ||= Boolean(pendingSave);
  $('continue-question').disabled = value || !screenshots.length || !conversationTurns.length || Boolean(pendingSave);
  $('retry-save').hidden = !pendingSave;
  $('retry-save').disabled = value;
  $('discard-unsaved').hidden = !pendingSave;
  $('discard-unsaved').disabled = value;
  $('clear').disabled = value || !screenshots.length;
  $('previous-capture').disabled = value || previewIndex <= 0;
  $('next-capture').disabled = value || previewIndex < 0 || previewIndex >= screenshots.length - 1;
  $('solve-label').textContent = interfaceLanguage === 'zh' ? (value ? '处理中…' : '解答') : (value ? 'Working…' : 'Solve');
}
function renderCaptures() {
  $('capture-count').textContent = `${interfaceLanguage === 'zh' ? '截图' : 'SCREENSHOTS'} (${screenshots.length}/5)`;
  $('capture-position').textContent = screenshots.length ? `${previewIndex + 1} / ${screenshots.length}` : '';
  if (screenshots.length) {
    $('image').src = screenshots[previewIndex].image;
    $('image').hidden = false;
    $('empty').hidden = true;
  } else {
    $('image').removeAttribute('src');
    $('image').hidden = true;
    $('empty').hidden = false;
  }
  setBusy(busy);
}
function deleteLastCapture() {
  if (!screenshots.length) return false;
  screenshots.pop();
  previewIndex = Math.min(previewIndex, screenshots.length - 1);
  renderCaptures();
  return true;
}
$('capture').addEventListener('click', async () => {
  if (busy) return;
  if (screenshots.length >= 5) { showPanel('workspace', 'screenshots'); message('Up to five screenshots can be queued. Delete one or reset before capturing more.', true); return; }
  operation = 'capture'; setBusy(true); message('');
  try { const captured = await window.pocket.capture($('capture-mode').value, $('capture-display').value, interfaceLanguage); if (!captured) { showPanel('workspace', 'screenshots'); message('Capture canceled.'); return; } screenshots.push({ id: ++nextCaptureId, image: captured }); previewIndex = screenshots.length - 1; renderCaptures(); showPanel('workspace', 'screenshots'); message('Screenshot added. Review the queue before solving.'); }
  catch (error) { showPanel('workspace', 'screenshots'); message(errorMessage(error), true); }
  finally { operation = null; setBusy(false); }
});
async function analyze(continuing = false) {
  if (!screenshots.length) { showPanel('workspace', 'screenshots'); return message('Capture your screen first.', true); }
  if (!hasConfigKey) { showPanel('settings'); return message('Set deepseekApiKey in config.local.json first.', true); }
  if (pendingSave) { showPanel('workspace', 'answer'); return message('Retry saving or discard the unsaved record before solving another question.', true); }
  const current = screenshots.slice();
  if (continuing && (!conversationTurns.length || !current.length)) { showPanel('workspace', 'answer'); return message('Solve a question, then capture a new screenshot before continuing.', true); }
  const serial = ++requestSerial;
  const images = current.map(item => item.image);
  const prompt = '';
  operation = 'analyze'; setBusy(true); showPanel('workspace', 'answer'); message('Sending screenshots to DeepSeek…');
  try {
    const result = await window.pocket.analyze({ images, prompt, programmingLanguage: $('programming-language').value, responseLanguage, history: continuing ? conversationTurns : [] });
    if (serial !== requestSerial) return;
    const turn = { images, prompt, answer: result };
    if (continuing) conversationTurns = [...conversationTurns, turn];
    else { conversationTurns = [turn]; recordId = null; }
    screenshots = []; previewIndex = -1; renderCaptures();
    $('answer').textContent = result; $('copy').disabled = false; if (activePanel !== 'workspace' || workspaceView !== 'answer') $('dot').hidden = false;
    pendingSave = { id: recordId, turns: conversationTurns };
    await savePendingRecord();
  } catch (error) { if (serial === requestSerial) { showPanel('workspace'); message(errorMessage(error), true); } }
  finally { if (serial === requestSerial) { operation = null; setBusy(false); } }
}
$('analyze').addEventListener('click', () => analyze());
$('continue-question').addEventListener('click', () => analyze(true));
async function savePendingRecord() {
  if (!pendingSave) return;
  try { const saved = await window.pocket.saveRecord(pendingSave); recordId = saved.id; pendingSave = null; message('Suggestion ready. Saved locally.'); }
  catch (error) { message(`Answer ready, but saving failed: ${errorMessage(error)}. Retry saving before continuing.`, true); }
  setBusy(busy);
}
$('retry-save').addEventListener('click', async () => { if (!pendingSave || busy) return; setBusy(true); await savePendingRecord(); setBusy(false); });
$('discard-unsaved').addEventListener('click', () => { if (busy || !pendingSave) return; pendingSave = null; recordId = null; setBusy(false); message('Unsaved record discarded. The displayed answer remains available.'); });
$('open-records').addEventListener('click', async () => { try { await window.pocket.openRecords(); } catch (error) { message(errorMessage(error), true); } });
$('answer-previous').addEventListener('click', () => scrollAnswer('page-up'));
$('answer-next').addEventListener('click', () => scrollAnswer('page-down'));
function scrollAnswer(action) {
  showPanel('workspace', 'answer');
  const answer = $('answer');
  const direction = action.endsWith('up') ? -1 : 1;
  const distance = action.startsWith('page') ? Math.max(answer.clientHeight * 0.85, 100) : 80;
  answer.scrollBy({ top: direction * distance, behavior: 'smooth' });
}
$('hide').addEventListener('click', async () => { try { if (canHideGlobally) await window.pocket.hide(); else await window.pocket.minimize(); } catch (error) { showPanel('settings'); message(error.message, true); } });
async function toggleClickThrough() { try { await window.pocket.toggleClickThrough(); } catch (error) { message(errorMessage(error), true); } }
$('click-through').addEventListener('click', toggleClickThrough);
$('click-through-setting').addEventListener('click', toggleClickThrough);
$('show-screenshots').addEventListener('click', () => activePanel === 'workspace' && workspaceView === 'screenshots' ? showPanel(null) : showPanel('workspace', 'screenshots'));
$('toggle-panel').addEventListener('click', () => activePanel === 'workspace' && workspaceView === 'answer' ? showPanel(null) : showPanel('workspace', 'answer'));
$('show-voice').addEventListener('click', () => activePanel === 'workspace' && workspaceView === 'voice' ? showPanel(null) : showPanel('workspace', 'voice'));
$('settings').addEventListener('click', () => showPanel(activePanel === 'settings' ? null : 'settings'));
$('close-panel').addEventListener('click', () => showPanel(null));
$('clear').addEventListener('click', () => { if (busy) return; if (deleteLastCapture()) message('Last screenshot deleted.'); });
$('previous-capture').addEventListener('click', () => { if (!busy && previewIndex > 0) { previewIndex--; renderCaptures(); } });
$('next-capture').addEventListener('click', () => { if (!busy && previewIndex < screenshots.length - 1) { previewIndex++; renderCaptures(); } });
function extractAnswerCode(answer) {
  const nonCodeLanguages = new Set(['text', 'txt', 'plaintext', 'output', 'input', 'example', 'examples', 'console', 'terminal', 'log', 'logs', 'stdout', 'stderr', 'diff', 'pseudocode']);
  const lines = answer.split(/\r?\n/);
  const exampleLabel = /^(?:\*\*)?(?:(?:Example|Sample)\s+)?(?:Input|Output)(?:\*\*)?\s*:/i;
  const blocks = [];
  for (let index = 0; index < lines.length; index++) {
    const opening = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)$/.exec(lines[index]);
    if (!opening) continue;
    const previousLine = lines.slice(0, index).findLast(line => line.trim())?.trim() || '';
    const fence = opening[1];
    const language = opening[2].trim().split(/\s+/)[0].replace(/^\{\./, '').replace(/\}$/, '').toLowerCase();
    const closing = new RegExp(`^ {0,3}${fence[0]}{${fence.length},}\\s*$`);
    const code = [];
    while (++index < lines.length && !closing.test(lines[index])) code.push(lines[index]);
    if (index === lines.length || nonCodeLanguages.has(language) || (!language && exampleLabel.test(previousLine))) continue;
    const exampleStart = code.findIndex((line, position) => exampleLabel.test(line) && (position === 0 || !code[position - 1].trim()) && code.slice(position + 1).some(next => exampleLabel.test(next)));
    if (exampleStart >= 0) code.length = exampleStart;
    while (code.length && !code[0].trim()) code.shift();
    while (code.length && !code[code.length - 1].trim()) code.pop();
    if (code.length) blocks.push(code.join('\n'));
  }
  return blocks.join('\n\n');
}
async function copyAnswer() {
  const code = extractAnswerCode($('answer').textContent);
  if (!code) return message('No code block found in the answer.', true);
  try { await window.pocket.copyAnswerCode(code); message('Code copied to clipboard.'); }
  catch { message('Could not copy; select and copy the text instead.', true); }
}
$('copy').addEventListener('click', copyAnswer);
voiceController = window.createVoiceController?.({ pocket: window.pocket, showPanel: () => showPanel('workspace', 'voice'), language: () => interfaceLanguage, responseLanguage: () => voiceResponseLanguage, transcriptionLanguage: () => voiceTranscriptionLanguage, programmingLanguage: () => $('programming-language').value });
applyInterfaceLanguage();
window.pocket.onClickThroughChange(enabled => {
  clickThroughRevision++;
  clickThroughEnabled = enabled;
  updateClickThroughControls();
  message(enabled ? 'Click-through enabled. Press Ctrl+Shift+X to restore mouse interaction.' : 'Click-through disabled.');
});
window.pocket.onClickThroughError(() => message('Could not change click-through mode.', true));
const initialClickThroughRevision = clickThroughRevision;
window.pocket.clickThroughStatus().then(enabled => {
  if (clickThroughRevision !== initialClickThroughRevision) return;
  clickThroughEnabled = enabled;
  updateClickThroughControls();
});
window.pocket.configStatus().then(ok => { hasConfigKey = ok; configChecked = true; updateKeyStatus(); });
refreshDisplays().catch(() => message('Could not list displays.', true));
window.pocket.shortcutStatus().then(status => {
  const failed = Object.entries(status).filter(([, ok]) => !ok).map(([key]) => key.replace('CommandOrControl+', 'Ctrl+'));
  canHideGlobally = Boolean(status['CommandOrControl+B'] || status['CommandOrControl+Shift+Space']);
  canToggleClickThrough = Boolean(status['CommandOrControl+Shift+X']);
  updateClickThroughControls();
  $('hide').disabled = false;
  updateHideControl();
  if (failed.length) { showPanel('settings'); message(`Shortcut unavailable: ${failed.join(', ')}. Another app may be using it.`, true); }
}).catch(() => { $('hide').disabled = false; updateHideControl(); showPanel('settings'); message('Could not check shortcuts. Use the minimize button to keep the window accessible.', true); });
window.pocket.onShortcut(async action => {
  if (action === 'copy-answer') return copyAnswer();
  if (action === 'voice-toggle') { voiceController?.toggle(); return; }
  if (action === 'voice-answer') { voiceController?.answer('interview'); return; }
  if (action === 'voice-code') { voiceController?.answer('code'); return; }
  if (action === 'reset' && operation === 'analyze') {
    ++requestSerial;
    await window.pocket.cancelAnalysis();
    operation = null; setBusy(false);
  } else if (busy) { showPanel('workspace'); message('Please wait for the current operation to finish.', true); return; }
  if (action === 'capture') { $('capture').click(); return; }
  if (action === 'analyze') { if (!screenshots.length) { showPanel('workspace', 'screenshots'); message('Capture your screen first.', true); } else $('analyze').click(); return; }
  if (action === 'continue') return analyze(true);
  if (['page-up', 'page-down', 'scroll-up', 'scroll-down'].includes(action)) {
    scrollAnswer(action);
    return;
  }
  if (action === 'delete' || action === 'reset') {
    if (action === 'reset') {
      if (pendingSave) { showPanel('workspace', 'answer'); message('Retry saving or discard the unsaved record before resetting.', true); return; }
      screenshots = []; previewIndex = -1; conversationTurns = []; recordId = null; $('answer').textContent = ''; $('copy').disabled = true; renderCaptures();
      showPanel('workspace', 'screenshots'); message('Workspace reset.');
    } else {
      const deleted = deleteLastCapture();
      showPanel('workspace', 'screenshots'); message(deleted ? 'Last screenshot deleted.' : 'No screenshots to delete.');
    }
  }
});
