const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const domain = path.join(__dirname, '..', 'panel', 'source', 'domains', 'pet');
const load = (context, name) =>
  vm.runInContext(fs.readFileSync(path.join(domain, name), 'utf8'), context, { filename: name });
const run = (context, expression) => vm.runInContext(expression, context);

function samplePack(id) {
  return {
    id,
    frames: { f: 'data:image/png;base64,AA' },
    gaze: { center: 'f' },
    animations: { idle: { frames: ['f'], frameMs: 100, loop: false } },
  };
}

test('selected custom pack cache deduplicates, evicts, and rejects late results; built-ins never fetch', async () => {
  const requests = [],
    pending = [];
  const context = vm.createContext({
    prefs: { selectedPetId: 'classic' },
    builtInPetPacks: [samplePack('white-goose')],
    document: { hidden: false, documentElement: { dataset: { secondary: 'false' } } },
    busy: false,
    pendingBot: null,
    settingsMode: '',
    draw() {},
    renderDecor() {},
    api(name, params) {
      requests.push([name, params]);
      return new Promise((resolve, reject) => pending.push({ resolve, reject }));
    },
  });
  load(context, 'pet-custom-store.js');
  for (const selectedPetId of ['classic', 'white-goose']) {
    context.prefs.selectedPetId = selectedPetId;
    for (let i = 0; i < 1000; i++) await run(context, 'requestSelectedCustomPet()');
  }
  assert.equal(requests.length, 0);
  context.prefs.selectedPetId = 'custom-a';
  const first = run(context, 'requestSelectedCustomPet()');
  for (let i = 0; i < 1000; i++) assert.equal(run(context, 'requestSelectedCustomPet()'), first);
  assert.equal(requests.length, 1);
  context.prefs.selectedPetId = 'custom-b';
  const second = run(context, 'requestSelectedCustomPet()');
  assert.equal(requests.length, 2);
  pending[1].resolve(samplePack('custom-b'));
  await second;
  pending[0].resolve(samplePack('custom-a'));
  assert.equal(await first, null);
  assert.equal(run(context, 'selectedCustomPetPack().id'), 'custom-b');
  for (let i = 0; i < 1000; i++) await run(context, 'requestSelectedCustomPet()');
  assert.equal(requests.length, 2);

  context.prefs.selectedPetId = 'classic';
  run(context, 'syncSelectedCustomPetId()');
  assert.equal(run(context, 'selectedCustomPet.pack'), null);
  context.prefs.selectedPetId = 'custom-c';
  context.previewPack = samplePack('custom-c');
  run(context, 'rememberSelectedCustomPet(previewPack)');
  assert.equal((await run(context, 'requestSelectedCustomPet()')).id, 'custom-c');
  assert.equal(requests.length, 2);

  const other = run(context, "getWorkshopPetPack('custom-d')");
  assert.equal(requests.length, 3);
  pending[2].resolve(samplePack('custom-d'));
  assert.equal((await other).id, 'custom-d');
  assert.equal(run(context, 'selectedCustomPetPack().id'), 'custom-c');
  context.prefs.selectedPetId = 'custom-failed';
  const failed = run(context, 'requestSelectedCustomPet()');
  pending[3].reject(Error('failed'));
  assert.equal(await failed, null);
  for (let i = 0; i < 1000; i++) await run(context, 'requestSelectedCustomPet()');
  assert.equal(requests.length, 4);
  const retry = run(context, 'requestSelectedCustomPet(true)');
  assert.equal(requests.length, 5);
  pending[4].resolve(samplePack('custom-failed'));
  await retry;
  assert.ok(requests.every(([name]) => name === 'petWorkshopGet'));
});

test('single shared frame scheduler caps preview loops and keeps one timer under 10,000 rapid switches', () => {
  let now = 0,
    next = 1,
    peak = 0,
    shown = [],
    finishes = 0,
    visible = true;
  const timers = new Map();
  const setTimeout = (fn, delay) => {
    const id = next++;
    timers.set(id, { fn, due: now + delay });
    peak = Math.max(peak, timers.size);
    return id;
  };
  const clearTimeout = (id) => timers.delete(id);
  const advance = (ms) => {
    const end = now + ms;
    while (true) {
      const entry = [...timers].filter(([, x]) => x.due <= end).sort((a, b) => a[1].due - b[1].due)[0];
      if (!entry) break;
      const [id, task] = entry;
      timers.delete(id);
      now = task.due;
      task.fn();
    }
    now = end;
  };
  const frames = ['a', 'b', 'c'];
  const pack = {
    frames: Object.fromEntries(frames.map((id) => [id, id])),
    animations: {
      busy: { frames, frameMs: 40, loop: true },
      wave: { frames, frameMs: 40, loop: true },
    },
  };
  const state = { timer: null, generation: 0, playing: false, reduced: false };
  const opts = {
    pack,
    name: 'busy',
    maxLoops: 2,
    isLive: () => visible,
    showFrame: (id) => shown.push(id),
    onFinish: () => finishes++,
  };
  const context = vm.createContext({
    state,
    opts,
    setTimeout,
    clearTimeout,
    packFrameSource: (p, id) => p.frames[id],
  });
  load(context, 'pet-frame-player.js');
  run(context, 'playPetSequence(state, opts)');
  advance(240);
  assert.deepEqual(shown, ['a', 'b', 'c', 'a', 'b', 'c']);
  assert.equal(finishes, 1);
  assert.equal(timers.size, 0);

  shown = [];
  finishes = 0;
  for (let i = 0; i < 10000; i++) run(context, "playPetSequence(state, {...opts, name:'wave', oneShot:true})");
  assert.equal(timers.size, 1);
  advance(120);
  assert.equal(timers.size, 0);
  assert.equal(finishes, 1);
  assert.equal(peak, 1);

  shown = [];
  state.reduced = true;
  run(context, 'playPetSequence(state, {...opts, oneShot:true})');
  advance(349);
  assert.deepEqual(shown, ['a']);
  advance(1);
  assert.equal(timers.size, 0);
  state.reduced = false;
  shown = [];
  run(context, 'playPetSequence(state, opts)');
  visible = false;
  advance(1000);
  assert.deepEqual(shown, ['a']);
  assert.equal(timers.size, 0);
  visible = true;
  run(context, 'playPetSequence(state, opts)');
  run(context, 'stopPetSequence(state)');
  advance(1000);
  assert.equal(timers.size, 0);
});

test('import image validation decodes one frame at a time; bad, mismatched, and cancelled frames never pass', async () => {
  let active = 0,
    peak = 0,
    started = 0,
    released = 0,
    failAt = -1,
    mismatchAt = -1,
    cancelAt = -1;
  class FakeImage {
    set src(value) {
      this.value = value;
      this.id = ++started;
      this.naturalWidth = this.id === mismatchAt ? 128 : 256;
      this.naturalHeight = 256;
    }
    decode() {
      active++;
      peak = Math.max(peak, active);
      return Promise.resolve().then(() => {
        active--;
        if (this.id === failAt) throw Error('bad frame');
      });
    }
    removeAttribute(name) {
      assert.equal(name, 'src');
      released++;
    }
  }
  const context = vm.createContext({
    Image: FakeImage,
    MutationObserver: class {
      observe() {}
    },
    list: {},
    document: { documentElement: {}, addEventListener() {} },
    motionMedia: { addEventListener() {} },
    setTimeout,
    clearTimeout,
    packFrameSource: (p, id) => p.frames[id],
    active: () => cancelAt < 0 || started < cancelAt,
    progress() {},
  });
  load(context, 'pet-workshop-page.js');
  const validate = () => run(context, 'validateWorkshopImages(pack,{maxDimension:512},active,progress)');
  const pack = (count) => ({
    frames: Object.fromEntries(Array.from({ length: count }, (_, i) => ['f' + i, 'data:image/png;base64,f' + i])),
  });
  context.pack = pack(96);
  await validate();
  assert.equal(started, 96);
  assert.equal(released, 96);
  assert.equal(peak, 1);

  context.pack = pack(12);
  failAt = started + 2;
  const before = started;
  await assert.rejects(validate(), /bad frame/);
  assert.equal(started, before + 2);
  assert.equal(released, started);
  failAt = -1;
  mismatchAt = started + 2;
  await assert.rejects(validate(), /尺寸/);
  assert.equal(released, started);
  mismatchAt = -1;
  cancelAt = started + 1;
  await assert.rejects(validate(), /取消/);
  assert.equal(released, started);
});
