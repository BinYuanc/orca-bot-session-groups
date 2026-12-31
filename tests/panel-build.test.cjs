const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const script = 'tools/build-panel.cjs';
const run = (cwd, ...args) => spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });

test('tracked Orca HTML is reproducible from every domain source', () => {
  const result = run(root, '--check');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /PASS generated panel matches source/);
});

test('domain build detects stale generated file and unlisted files; regeneration is exact', t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'orca-domain-build-'));
  t.after(() => fs.rmSync(temp, {recursive: true, force: true}));
  for (const name of ['panel', 'design-assets', 'src/domain-model']) fs.cpSync(path.join(root, name), path.join(temp, name), {recursive: true});
  fs.mkdirSync(path.join(temp, 'tools'));
  fs.copyFileSync(path.join(root, script), path.join(temp, script));
  fs.copyFileSync(path.join(root, 'orca-plugin.json'), path.join(temp, 'orca-plugin.json'));
  fs.copyFileSync(path.join(root, 'tools/build-pet-catalog.cjs'), path.join(temp, 'tools/build-pet-catalog.cjs'));
  const html = path.join(temp, 'panel/index.html');
  const original = fs.readFileSync(html);
  fs.appendFileSync(html, '<!-- stale -->');
  let result = run(temp, '--check');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /STALE panel/);
  assert.ok(fs.readFileSync(html).includes('<!-- stale -->'));
  result = run(temp);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(fs.readFileSync(html), original);
  fs.writeFileSync(path.join(temp, 'panel/source/domains/pet/unlisted.js'), 'const unused = true;');
  result = run(temp, '--check');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /unlisted=domains\/pet\/unlisted.js/);
});
