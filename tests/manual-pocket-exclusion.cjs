// Run with Electron on an unlocked Windows desktop. No screen image is saved.
const { app, BrowserWindow, desktopCapturer, screen } = require('electron');
app.setAppPath(require('node:path').resolve(__dirname, '..'));
require('../main');

app.whenReady().then(async () => {
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const display = screen.getPrimaryDisplay();
  const { bounds, scaleFactor } = display;
  if (bounds.width < 1000 || bounds.height < 400) throw new Error('The primary display is too small for this test.');
  let pocket;
  for (let i = 0; i < 200 && !pocket; i++) {
    pocket = BrowserWindow.getAllWindows()[0];
    if (!pocket) await delay(100);
  }
  if (!pocket) throw new Error('Interview Pocket did not start.');
  for (let i = 0; i < 200 && pocket.webContents.isLoading(); i++) await delay(100);
  if (pocket.webContents.isLoading()) throw new Error('Interview Pocket did not finish loading.');
  const left = bounds.x + 40;
  const top = bounds.y + 40;
  const fixture = new BrowserWindow({ x: left, y: top, width: 900, height: 240, frame: false, show: false, skipTaskbar: true, backgroundColor: '#00ff00', webPreferences: { sandbox: true } });
  fixture.setAlwaysOnTop(true, 'screen-saver');
  await fixture.loadURL('data:text/html,<html style="background:%2300ff00"></html>');
  fixture.showInactive();
  pocket.setPosition(left + 50, top + 30);
  pocket.setAlwaysOnTop(true, 'screen-saver', 1);
  pocket.setContentProtection(false);
  pocket.show();
  pocket.moveTop();
  await delay(1500);
  const measure = async () => {
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(bounds.width * scaleFactor), height: Math.round(bounds.height * scaleFactor) } });
    const source = sources.find(item => item.display_id === String(display.id)) || (sources.length === 1 ? sources[0] : null);
    if (!source || source.thumbnail.isEmpty()) throw new Error('Primary display capture was unavailable.');
    const size = source.thumbnail.getSize();
    const pixels = source.thumbnail.toBitmap();
    const get = (x, y) => {
      const px = Math.floor((x - bounds.x) * size.width / bounds.width);
      const py = Math.floor((y - bounds.y) * size.height / bounds.height);
      const offset = (py * size.width + px) * 4;
      return { b: pixels[offset], g: pixels[offset + 1], r: pixels[offset + 2] };
    };
    const isGreen = p => p.g > 220 && p.r < 35 && p.b < 35;
    let nonGreen = 0;
    for (let y = top + 40; y < top + 90; y += 4)
      for (let x = left + 70; x < left + 490; x += 4)
        if (!isGreen(get(x, y))) nonGreen++;
    return { controlGreen: isGreen(get(left + 20, top + 180)), nonGreen };
  };
  const before = await measure();
  pocket.setContentProtection(true);
  await delay(1500);
  const after = await measure();
  const baselineValid = before.controlGreen && before.nonGreen > 100;
  const excluded = after.controlGreen && after.nonGreen === 0;
  const protectionRequested = pocket.isContentProtected();

  await pocket.webContents.executeJavaScript(`window.__testCapture = window.pocket.capture('area', ${JSON.stringify(String(display.id))}); void 0`);
  let overlay;
  for (let i = 0; i < 100 && !overlay; i++) {
    overlay = BrowserWindow.getAllWindows().find(win => win !== pocket && win !== fixture);
    if (!overlay) await delay(100);
  }
  if (!overlay) throw new Error('The area-selection overlay did not open.');
  for (let i = 0; i < 100 && (!overlay.isVisible() || overlay.webContents.isLoading()); i++) await delay(100);
  if (!overlay.isVisible() || overlay.webContents.isLoading()) throw new Error('The area-selection overlay did not become visible.');
  overlay.setContentProtection(false);
  overlay.moveTop();
  await delay(1500);
  const overlayBefore = await measure();
  overlay.setContentProtection(true);
  await delay(1500);
  const overlayAfter = await measure();
  const overlayBaselineValid = !overlayBefore.controlGreen && overlayBefore.nonGreen > 100;
  const overlayExcluded = overlayAfter.controlGreen && overlayAfter.nonGreen === 0;
  const overlayProtectionRequested = overlay.isContentProtected();
  overlay.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  console.log(JSON.stringify({ baselineValid, excluded, protectionRequested, overlayBaselineValid, overlayExcluded, overlayProtectionRequested }));
  fixture.destroy();
  app.exit(baselineValid && excluded && protectionRequested && overlayBaselineValid && overlayExcluded && overlayProtectionRequested ? 0 : 1);
}).catch(error => { console.error(error.message); app.exit(1); });
