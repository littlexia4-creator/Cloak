const label = document.getElementById('step-label');
const count = document.getElementById('step-count');
const stepTwo = document.getElementById('step-two');
const chineseInterface = window.location?.search === '?lang=zh';
if (chineseInterface) { document.documentElement.lang = 'zh-CN'; document.getElementById('indicator-title').textContent = '区域截图'; }
let start = null;
let activePointerId = null;
let awaitingSecondCorner = false;
let done = false;
function finish(value) { if (done) return; done = true; window.areaSelection.finish(value); }
function point(x, y) { return { x: Math.max(0, Math.min(window.innerWidth, x)), y: Math.max(0, Math.min(window.innerHeight, y)) }; }
function rectangle(x, y) { const end = point(x, y); return { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y) }; }
function setStep(second) {
  label.textContent = chineseInterface ? (second ? '点击第二个角' : '点击第一个角') : (second ? 'Click the second corner' : 'Click the first corner');
  count.textContent = second ? '2/2' : '1/2';
  stepTwo.classList.toggle('current', second);
}
function resetSelection() { start = null; activePointerId = null; awaitingSecondCorner = false; setStep(false); }
setStep(false);
window.addEventListener('pointerdown', event => {
  if (event.button !== 0 || activePointerId !== null || done) return;
  if (!start) start = point(event.clientX, event.clientY);
  activePointerId = event.pointerId;
  try { document.documentElement.setPointerCapture(activePointerId); } catch { /* The pointer may have already been released. */ }
});
window.addEventListener('pointerup', event => {
  if (!start || event.pointerId !== activePointerId || event.button !== 0 || done) return;
  const r = rectangle(event.clientX, event.clientY);
  activePointerId = null;
  if (r.width >= 10 && r.height >= 10) { finish(r); return; }
  if (awaitingSecondCorner || r.width >= 4 || r.height >= 4) { finish(null); return; }
  awaitingSecondCorner = true;
  setStep(true);
});
window.addEventListener('pointercancel', event => { if (start && event.pointerId === activePointerId) resetSelection(); });
window.addEventListener('lostpointercapture', event => { if (start && !done && event.pointerId === activePointerId) resetSelection(); });
window.addEventListener('keydown', event => { if (event.key === 'Escape') finish(null); });
