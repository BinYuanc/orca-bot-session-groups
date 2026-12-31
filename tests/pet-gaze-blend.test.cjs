const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
class Element {
  constructor() {
    this.children = [];
    this.style = {};
    this.dataset = {};
    this.isConnected = true;
    this.parent = null;
    this.attrs = {};
    const set = new Set();
    this.classList = { add: (x) => set.add(x), remove: (x) => set.delete(x), contains: (x) => set.has(x) };
  }
  setAttribute(k, v) {
    this.attrs[k] = v;
  }
  replaceChildren(...xs) {
    for (const x of this.children) x.parent = null;
    this.children = xs;
    for (const x of xs) {
      x.parent = this;
      x.isConnected = true;
    }
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((x) => x !== this);
    this.parent = null;
    this.isConnected = false;
  }
}
class Image extends Element {
  constructor() {
    super();
    this.naturalWidth = 320;
    this.naturalHeight = 320;
    this.complete = true;
  }
  decode() {
    return Promise.resolve();
  }
}
const context = vm.createContext({
  Math,
  Image,
  document: { hidden: false },
  tag: () => new Element(),
  packFrameSource: (p, f) => p.frames[f],
});
vm.runInContext(
  fs.readFileSync(path.join(__dirname, '../panel/source/domains/pet/pet-gaze-blend.js'), 'utf8'),
  context,
);
const pack = {
  gaze: { right: 'right', downRight: 'down-right', left: 'left' },
  frames: { right: 'right-src', 'down-right': 'diagonal-src', left: 'left-src' },
};
test('gaze uses one sharp decoded image at rest, at most one faint outgoing frame, and rapid retarget clears it', async () => {
  const fallback = new Element();
  const transition = context.createPetGazeBlend(pack, fallback);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(transition.update('right', 0), false);
  assert.equal(transition.layer.children.length, 1);
  assert.equal(transition.layer.children[0].src, 'right-src');
  assert.equal(fallback.classList.contains('pet-pack-gaze-hidden'), true);
  assert.equal(transition.update('downRight', 100), true);
  assert.equal(transition.layer.children.length, 2);
  assert.equal(transition.layer.children[0].src, 'diagonal-src');
  assert.ok(Number(transition.layer.children[1].style.opacity) <= 0.36);
  assert.equal(transition.update('downRight', 142), true);
  assert.ok(Number(transition.layer.children[1].style.opacity) < 0.36);
  assert.equal(transition.update('downRight', 185), false);
  assert.equal(transition.layer.children.length, 1);
  assert.equal(transition.layer.dataset.fading, 'false');
  transition.update('right', 300);
  assert.equal(transition.layer.children.length, 2);
  transition.update('left', 325);
  assert.equal(transition.layer.children.length, 1);
  assert.equal(transition.layer.children[0].src, 'left-src');
  transition.hide();
  assert.equal(transition.layer.children.length, 0);
  assert.equal(fallback.classList.contains('pet-pack-gaze-hidden'), false);
  assert.equal(transition.layer.dataset.active, 'false');
  transition.dispose();
});
