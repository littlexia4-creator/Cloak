// Run manually with Electron on an unlocked Windows desktop. No image is saved.
const { app, BrowserWindow, desktopCapturer, screen } = require('electron');

app.whenReady().then(async () => {
  const display = screen.getPrimaryDisplay();
  const { bounds, scaleFactor } = display;
  const side = Math.min(160, Math.floor(bounds.width / 4), Math.floor(bounds.height / 3));
  if (side < 50) throw new Error('The primary display is too small for the capture test.');
  const top = bounds.y + Math.floor((bounds.height - side) / 2);
  const left = bounds.x + Math.floor((bounds.width - side * 2 - 20) / 2);
  const createTestWindow = async (x, color, protect) => {
    const win = new BrowserWindow({ x, y: top, width: side, height: side, frame: false, show: false, skipTaskbar: true, backgroundColor: color, webPreferences: { sandbox: true } });
    win.setContentProtection(protect);
    win.setAlwaysOnTop(true, 'screen-saver');
    await win.loadURL(`data:text/html,<html style="background:${encodeURIComponent(color)}"></html>`);
    win.showInactive();
    return win;
  };
  const control = await createTestWindow(left, '#00ff00', false);
  const protectedWindow = await createTestWindow(left + side + 20, '#ff0000', false);
  await new Promise(resolve => setTimeout(resolve, 1500));
  const capturePixels = async () => {
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(bounds.width * scaleFactor), height: Math.round(bounds.height * scaleFactor) } });
    const source = sources.find(item => item.display_id === String(display.id)) || (sources.length === 1 ? sources[0] : null);
    if (!source || source.thumbnail.isEmpty()) throw new Error('Primary display capture was unavailable.');
    const size = source.thumbnail.getSize();
    const pixels = source.thumbnail.toBitmap();
    return [left, left + side + 20].map(x => {
      const px = Math.floor((x - bounds.x + side / 2) * size.width / bounds.width);
      const py = Math.floor((top - bounds.y + side / 2) * size.height / bounds.height);
      const offset = (py * size.width + px) * 4;
      return { r: pixels[offset + 2], g: pixels[offset + 1], b: pixels[offset] };
    });
  };
  const isGreen = p => p.g > 220 && p.r < 35 && p.b < 35;
  const isRed = p => p.r > 220 && p.g < 35 && p.b < 35;
  const before = await capturePixels();
  protectedWindow.setContentProtection(true);
  await new Promise(resolve => setTimeout(resolve, 1500));
  const after = await capturePixels();
  const baselineValid = isGreen(before[0]) && isRed(before[1]);
  const controlSeen = isGreen(after[0]);
  const protectedSeen = isRed(after[1]);
  const success = baselineValid && controlSeen && !protectedSeen && protectedWindow.isContentProtected();
  console.log(JSON.stringify({ baselineValid, controlSeen, protectedSeen, protectionRequested: protectedWindow.isContentProtected(), result: !baselineValid || !controlSeen ? 'inconclusive-control-not-visible' : protectedSeen ? 'failed-protected-window-visible' : 'excluded-in-electron-desktop-capture' }));
  protectedWindow.destroy();
  control.destroy();
  app.exit(success ? 0 : 1);
}).catch(error => { console.error(error.message); app.exit(1); });
