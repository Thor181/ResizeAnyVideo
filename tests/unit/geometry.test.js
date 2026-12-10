const test = require('node:test');
const assert = require('node:assert/strict');
const g = require('../../src/geometry.js');

const start = { width: 400, height: 200, dx: 0, dy: 0 };

test('правый край с пропорциями меняет и высоту', () => {
  assert.deepEqual(g.resizeByHandle(start, 'e', 200, 0, true), { width: 600, height: 300, dx: 0, dy: 0 });
});
test('нижний край с пропорциями меняет и ширину', () => {
  assert.deepEqual(g.resizeByHandle(start, 's', 0, 100, true), { width: 600, height: 300, dx: 0, dy: 0 });
});
test('без пропорций стороны независимы', () => {
  assert.deepEqual(g.resizeByHandle(start, 'se', 50, 10, false), { width: 450, height: 210, dx: 0, dy: 0 });
  assert.deepEqual(g.resizeByHandle(start, 'e', 50, 99, false), { width: 450, height: 200, dx: 0, dy: 0 });
});
test('левый верхний угол оставляет правый нижний на месте', () => {
  const b = g.resizeByHandle(start, 'nw', -200, -100, true);
  assert.deepEqual(b, { width: 600, height: 300, dx: -200, dy: -100 });
  assert.equal(b.dx + b.width, 400);
  assert.equal(b.dy + b.height, 200);
});
test('минимальный размер соблюдается вместе с пропорциями и неподвижным углом', () => {
  const b = g.resizeByHandle(start, 'nw', 5000, 5000, true);
  assert.deepEqual(b, { width: 160, height: 80, dx: 240, dy: 120 });
});
test('setSize: второе измерение считается по пропорции', () => {
  assert.deepEqual(g.setSize(start, { width: 800 }, true), { width: 800, height: 400, dx: 0, dy: 0 });
  assert.deepEqual(g.setSize(start, { height: 100 }, true), { width: 200, height: 100, dx: 0, dy: 0 });
  assert.deepEqual(g.setSize(start, { width: 800 }, false), { width: 800, height: 200, dx: 0, dy: 0 });
});
test('moveBox сдвигает, не меняя размер', () => {
  assert.deepEqual(g.moveBox({ ...start, dx: 10, dy: -5 }, 30.4, -20), { width: 400, height: 200, dx: 40, dy: -25 });
});
test('fitToViewport не выпускает за верх страницы', () => {
  const fit = (dy, top) => g.fitToViewport({ ...start, dy }, 0, 1000, top).dy;
  assert.equal(fit(-300, 100), -100);
  assert.equal(fit(-50, 100), -50);
  assert.equal(fit(900, 100), 900);
  assert.equal(fit(0, -40), 0);
});
test('fitToViewport уменьшает пропорционально и не выпускает за края', () => {
  assert.deepEqual(g.fitToViewport({ width: 2000, height: 1000, dx: 0, dy: 0 }, 100, 1000), { width: 1000, height: 500, dx: -100, dy: 0 });
  assert.deepEqual(g.fitToViewport({ width: 600, height: 300, dx: 0, dy: 5 }, 700, 1000), { width: 600, height: 300, dx: -300, dy: 5 });
  assert.deepEqual(g.fitToViewport({ width: 600, height: 300, dx: -50, dy: 0 }, 100, 1000), { width: 600, height: 300, dx: -50, dy: 0 });
});
