const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context = vm.createContext({ Math });
vm.runInContext(
  fs.readFileSync(path.join(__dirname, '../panel/source/domains/pet/pet-gaze-blend.js'), 'utf8'),
  context,
);
const weights = (x, y) =>
  Object.fromEntries(context.petGazeWeights(x, y).map(({ direction, weight }) => [direction, weight]));
const total = (x) => Object.values(x).reduce((a, b) => a + b, 0);
test('gaze interpolation is continuous between neighboring angles and neutral', () => {
  assert.deepEqual(weights(0, 0), { center: 1 });
  assert.deepEqual(weights(1, 0), { right: 1 });
  const halfway = weights(Math.cos(Math.PI / 8), Math.sin(Math.PI / 8));
  assert.ok(Math.abs(halfway.right - 0.5) < 0.001 && Math.abs(halfway.downRight - 0.5) < 0.001);
  const near = weights(0.4, 0);
  assert.ok(near.center > 0 && near.right > 0 && Math.abs(total(near) - 1) < 0.003);
  for (const angle of [Math.PI / 4, Math.PI / 2, Math.PI, -Math.PI, 0]) {
    const a = weights(Math.cos(angle - 0.001), Math.sin(angle - 0.001));
    const b = weights(Math.cos(angle + 0.001), Math.sin(angle + 0.001));
    const delta = [...new Set([...Object.keys(a), ...Object.keys(b)])].reduce(
      (sum, k) => sum + Math.abs((a[k] || 0) - (b[k] || 0)),
      0,
    );
    assert.ok(delta < 0.02, `gaze boundary jumped: ${angle} / ${delta}`);
  }
});
