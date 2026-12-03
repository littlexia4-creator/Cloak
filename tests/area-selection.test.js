const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function selectionHarness(language = 'en') {
  const listeners = new Map();
  const completed = [];
  const capturedPointers = [];
  const label = { textContent: 'Click the first corner' };
  const count = { textContent: '1/2' };
  const classes = new Set();
  const title = { textContent: 'Area capture' };
  const elements = { 'indicator-title': title, 'step-label': label, 'step-count': count, 'step-two': { classList: { toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name) } } };
  const window = {
    innerWidth: 100, innerHeight: 80, location: { search: `?lang=${language}` },
    addEventListener: (type, callback) => listeners.set(type, callback),
    areaSelection: { finish: value => completed.push(value === null ? null : JSON.parse(JSON.stringify(value))) }
  };
  const document = { getElementById: id => elements[id], documentElement: { setPointerCapture: id => capturedPointers.push(id) } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'selection.js'), 'utf8'), { window, document }, { filename: 'selection.js' });
  const emit = (type, props = {}) => listeners.get(type)?.({ button: 0, pointerId: 1, ...props });
  return { emit, completed, capturedPointers, title, label, count, classes };
}

test('area capture instructions follow the interface language', () => {
  const h = selectionHarness('zh');
  assert.equal(h.title.textContent, '区域截图');
  assert.equal(h.label.textContent, '点击第一个角');
  h.emit('pointerdown', { clientX: 5, clientY: 5 });
  h.emit('pointerup', { clientX: 5, clientY: 5 });
  assert.equal(h.label.textContent, '点击第二个角');
});

test('left-drag selection clamps to the selected display and captures the pointer', () => {
  const h = selectionHarness();
  h.emit('pointerdown', { clientX: 20, clientY: 10 });
  h.emit('pointermove', { clientX: 140, clientY: 120 });
  h.emit('pointerup', { clientX: 140, clientY: 120 });
  assert.deepEqual(h.capturedPointers, [1]);
  assert.deepEqual(h.completed, [{ x: 20, y: 10, width: 80, height: 70 }]);
});

test('right clicks and unrelated pointers do not complete the selection', () => {
  const h = selectionHarness();
  h.emit('pointerdown', { button: 2, clientX: 10, clientY: 10 });
  h.emit('pointerup', { button: 2, clientX: 50, clientY: 50 });
  assert.deepEqual(h.completed, []);
  h.emit('pointerdown', { clientX: 70, clientY: 60 });
  h.emit('pointerup', { pointerId: 2, clientX: 20, clientY: 10 });
  assert.deepEqual(h.completed, []);
  h.emit('pointerup', { clientX: -10, clientY: -10 });
  assert.deepEqual(h.completed, [{ x: 0, y: 0, width: 70, height: 60 }]);
});

test('two corner clicks complete a clamped rectangle', () => {
  const h = selectionHarness();
  h.emit('pointerdown', { clientX: 70, clientY: 60 });
  h.emit('pointerup', { clientX: 70, clientY: 60 });
  assert.equal(h.label.textContent, 'Click the second corner');
  assert.equal(h.count.textContent, '2/2');
  assert.ok(h.classes.has('current'));
  h.emit('lostpointercapture');
  h.emit('pointermove', { clientX: -10, clientY: -10 });
  h.emit('pointerdown', { clientX: -10, clientY: -10 });
  h.emit('pointerup', { clientX: -10, clientY: -10 });
  assert.deepEqual(h.completed, [{ x: 0, y: 0, width: 70, height: 60 }]);
});

test('canceled drags reset and an undersized second selection cancels', () => {
  const h = selectionHarness();
  h.emit('pointerdown', { clientX: 10, clientY: 10 });
  h.emit('pointercancel');
  assert.equal(h.label.textContent, 'Click the first corner');
  assert.equal(h.count.textContent, '1/2');
  h.emit('pointerdown', { clientX: 20, clientY: 20 });
  h.emit('pointerup', { clientX: 22, clientY: 22 });
  h.emit('pointerdown', { clientX: 21, clientY: 21 });
  h.emit('pointerup', { clientX: 21, clientY: 21 });
  assert.deepEqual(h.completed, [null]);
});

test('a selection requires at least 10 pixels in both dimensions', () => {
  for (const [width, height] of [[9, 10], [10, 9]]) {
    const h = selectionHarness();
    h.emit('pointerdown', { clientX: 20, clientY: 20 });
    h.emit('pointerup', { clientX: 20 + width, clientY: 20 + height });
    assert.deepEqual(h.completed, [null]);
  }
  const h = selectionHarness();
  h.emit('pointerdown', { clientX: 20, clientY: 20 });
  h.emit('pointerup', { clientX: 30, clientY: 30 });
  assert.deepEqual(h.completed, [{ x: 20, y: 20, width: 10, height: 10 }]);
});

test('Escape cancels a two-corner selection once', () => {
  const h = selectionHarness();
  h.emit('pointerdown', { clientX: 5, clientY: 5 });
  h.emit('pointerup', { clientX: 5, clientY: 5 });
  h.emit('keydown', { key: 'Escape' });
  h.emit('pointerup', { clientX: 50, clientY: 50 });
  assert.deepEqual(h.completed, [null]);
});
