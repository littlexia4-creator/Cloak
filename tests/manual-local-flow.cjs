// Run with Electron and a debugging port on an unlocked desktop. All requests
// are intercepted locally; this test never contacts the DeepSeek service.
const { app, BrowserWindow, nativeImage, screen } = require('electron');
app.setAppPath(require('node:path').resolve(__dirname, '..'));

global.fetch = async (url, options) => {
  if (url !== 'https://api.deepseek.com/chat/completions') throw new Error('Unexpected request URL');
  const body = JSON.parse(options.body);
  const parts = body.messages.at(-1).content;
  const images = parts.filter(part => part.type === 'image_url');
  if (body.model !== 'deepseek-flash' || images.length !== 1) throw new Error('Unexpected request structure');
  const image = nativeImage.createFromDataURL(images[0].image_url.url);
  if (image.isEmpty()) throw new Error('Request image is empty');
  const pixels = image.toBitmap();
  let green = 0, dark = 0, foreign = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const [b, g, r] = [pixels[i], pixels[i + 1], pixels[i + 2]];
    if (r > 15 || b > 15 || g + 5 < r || g + 5 < b) foreign++;
    else if (g < 70) dark++;
    else green++;
  }
  if (foreign || green / (pixels.length / 4) <= 0.8 || dark <= 100) throw new Error('Request does not contain the expected synthetic fixture');
  console.log(JSON.stringify({ interceptedLocally: true, verifiedFixtureImage: true, model: body.model, imageCount: images.length }));
  return { ok: true, json: async () => ({ choices: [{ message: { content: '4' } }] }) };
};

app.whenReady().then(async () => {
  const display = screen.getPrimaryDisplay();
  const fixture = new BrowserWindow({ x: display.bounds.x + 100, y: display.bounds.y + 100, width: 360, height: 260, frame: false, show: false, backgroundColor: '#00ff00', webPreferences: { sandbox: true } });
  fixture.setAlwaysOnTop(true, 'screen-saver');
  const html = '<html><head><title>Arithmetic fixture</title></head><body style="margin:0;background:#00ff00;color:#000;font:700 55px Arial;padding:45px 25px">2 + 2 = ?</body></html>';
  await fixture.loadURL('data:text/html,' + encodeURIComponent(html));
  fixture.showInactive();
});
require('../main');
