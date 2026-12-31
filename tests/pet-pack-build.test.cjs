const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildPetCatalog, renderRegistry } = require('../tools/build-pet-catalog.cjs');
const root = path.resolve(__dirname, '..');
const pack = 'design-assets/pets/white-goose';

test('built-in white goose has nine gaze directions, four moods, six click actions, and actual image frames', () => {
  const c = buildPetCatalog(root), g = c.packs.find(p => p.id === 'white-goose');
  assert.ok(g);
  assert.equal(Object.keys(g.frames).length, 16);
  assert.equal(new Set(Object.values(g.gaze)).size, 9);
  assert.equal(g.clickActions.length, 6);
  for (const f of Object.values(g.frames)) assert.match(f, /^data:image\/webp;base64,/);
  for (const m of ['idle','busy','waiting','sleep']) assert.ok(g.animations[m]);
  assert.match(renderRegistry(c).toString(), /white-goose/);
});

test('a second pet is registered by data and images only; malformed paths and missing poses are rejected', t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'orca-pet-catalog-'));
  t.after(() => { assert.equal(path.dirname(temp), path.resolve(os.tmpdir())); assert.ok(path.basename(temp).startsWith('orca-pet-catalog-')); fs.rmSync(temp, {recursive:true,force:true}); });
  const first = path.join(temp, pack), second = path.join(temp, 'design-assets/pets/demo-pet');
  fs.mkdirSync(path.dirname(first), {recursive:true});
  fs.cpSync(path.join(root, pack), first, {recursive:true});
  fs.cpSync(first, second, {recursive:true});
  const file=path.join(second,'pet.json'), good=JSON.parse(fs.readFileSync(file,'utf8'));
  good.id='demo-pet';good.displayName='测试形象';
  const write = x => fs.writeFileSync(file, JSON.stringify(x));write(good);
  const catalog=buildPetCatalog(temp);assert.deepEqual(catalog.ids, ['classic','demo-pet','white-goose']);
  const traversal=structuredClone(good);traversal.frames.neutral='../secret.webp';write(traversal);assert.throws(()=>buildPetCatalog(temp), /invalid image filename/);
  const missing=structuredClone(good);delete missing.gaze.right;write(missing);assert.throws(()=>buildPetCatalog(temp), /missing preview or gaze frame/);
  const action=structuredClone(good);action.animations.wave.loop=true;write(action);assert.throws(()=>buildPetCatalog(temp), /invalid click actions/);
});
