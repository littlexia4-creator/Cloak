const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pocket', {
  capture: (mode, displayId, interfaceLanguage) => ipcRenderer.invoke('capture-screen', mode, displayId, interfaceLanguage),
  listDisplays: () => ipcRenderer.invoke('list-displays'),
  analyze: input => ipcRenderer.invoke('analyze', input),
  cancelAnalysis: () => ipcRenderer.invoke('cancel-analysis'),
  saveRecord: record => ipcRenderer.invoke('save-record', record),
  openRecords: () => ipcRenderer.invoke('open-records'),
  hide: () => ipcRenderer.invoke('hide-window'),
  minimize: () => ipcRenderer.invoke('minimize-window'),
  copyAnswerCode: code => ipcRenderer.invoke('copy-answer-code', code),
  shortcutStatus: () => ipcRenderer.invoke('shortcut-status'),
  clickThroughStatus: () => ipcRenderer.invoke('click-through-status'),
  toggleClickThrough: () => ipcRenderer.invoke('toggle-click-through'),
  configStatus: () => ipcRenderer.invoke('config-status'),
  armSystemAudio: () => ipcRenderer.invoke('voice-arm-system-audio'),
  disarmSystemAudio: () => ipcRenderer.invoke('voice-disarm-system-audio'),
  transcribeVoice: payload => ipcRenderer.invoke('voice-transcribe', payload),
  answerVoice: payload => ipcRenderer.invoke('voice-answer', payload),
  setExpanded: value => ipcRenderer.invoke('set-expanded', value),
  onShortcut: callback => ipcRenderer.on('shortcut-action', (_event, action) => callback(action)),
  onClickThroughChange: callback => ipcRenderer.on('click-through-changed', (_event, enabled) => callback(enabled)),
  onClickThroughError: callback => ipcRenderer.on('click-through-error', () => callback())
});
