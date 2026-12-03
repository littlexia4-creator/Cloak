// Run with Electron on a Windows desktop. Input is sent only to this test window.
const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const path = require('node:path');

app.whenReady().then(async () => {
  const root = path.resolve(__dirname, '..');
  const win = new BrowserWindow({
    width: 400, height: 240, frame: false, transparent: true,
    backgroundColor: '#00000000', hasShadow: false, show: false,
    skipTaskbar: true, webPreferences: {
      preload: path.join(root, 'selection-preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true
    }
  });
  await win.loadFile(path.join(root, 'selection.html'));
  win.showInactive();
  const appearance = await win.webContents.executeJavaScript(`({
    background: getComputedStyle(document.body).backgroundColor,
    cursor: getComputedStyle(document.body).cursor,
    indicatorVisible: getComputedStyle(document.getElementById('indicator')).display !== 'none',
    pointerEvents: getComputedStyle(document.getElementById('indicator')).pointerEvents,
    label: document.getElementById('step-label').textContent
  })`);
  assert.deepEqual(appearance, { background: 'rgba(0, 0, 0, 0)', cursor: 'default', indicatorVisible: true, pointerEvents: 'none', label: 'Click the first corner' });
  const selection = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Selection timed out')), 3000);
    ipcMain.once('area-selection', (_event, value) => { clearTimeout(timeout); resolve(value); });
  });
  win.webContents.sendInputEvent({ type: 'mouseDown', x: 20, y: 130, button: 'left', clickCount: 1 });
  win.webContents.sendInputEvent({ type: 'mouseUp', x: 20, y: 130, button: 'left', clickCount: 1 });
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(await win.webContents.executeJavaScript("document.getElementById('step-label').textContent"), 'Click the second corner');
  win.webContents.sendInputEvent({ type: 'mouseDown', x: 100, y: 200, button: 'left', clickCount: 1 });
  win.webContents.sendInputEvent({ type: 'mouseUp', x: 100, y: 200, button: 'left', clickCount: 1 });
  assert.deepEqual(await selection, { x: 20, y: 130, width: 80, height: 70 });
  console.log('Transparent selection page, indicator, and synthetic two-click input passed.');
  win.destroy();
  app.exit(0);
}).catch(error => { console.error(error.message); app.exit(1); });
