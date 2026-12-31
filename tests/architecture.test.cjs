const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const check = target => spawnSync(process.execPath, [path.join(root, 'tools/check-architecture.cjs'), '--root', target], { encoding: 'utf8' });

test('actual source respects layer directions, public behavior owners, and line budget', () => {
  const result = check(root);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /PASS architecture/);
});

test('architecture gate rejects reverse TS type import, classic JS globals, duplicate public behavior, and oversized files', t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'orca-layer-gate-'));
  t.after(() => {
    assert.equal(path.dirname(temp), path.resolve(os.tmpdir()));
    assert.ok(path.basename(temp).startsWith('orca-layer-gate-'));
    fs.rmSync(temp, { recursive: true, force: true });
  });
  for (const name of ['src', 'panel/source', 'mcp']) fs.cpSync(path.join(root, name), path.join(temp, name), {recursive:true});
  fs.mkdirSync(path.join(temp, 'tools'));
  fs.mkdirSync(path.join(temp, 'tests'));
  assert.equal(check(temp).status, 0);
  const appendTest = (file, text, expected) => {
    const target = path.join(temp, file), original = fs.readFileSync(target);
    fs.appendFileSync(target, '\n' + text + '\n');
    try {
      const result = check(temp);
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.match(result.stderr, expected);
    } finally { fs.writeFileSync(target, original); }
  };
  appendTest('src/shared/value-validation.ts', "import type { Group } from '../groups/session-group-commands.ts';", /Reverse or cross-domain import/);
  appendTest('panel/source/domains/foundation/dom-element-factory.js', 'const badFoundation = () => draw();', /Frontend reverse reference/);
  appendTest('panel/source/domains/runtime/panel-runtime-state.js', 'const badRuntime = () => renderPanel();', /Frontend reverse reference/);
  appendTest('panel/source/domains/groups/group-settings-menu.js', 'function renderColorSwatches() {}', /Public behavior must have one owner/);
  appendTest('panel/source/domains/pet/mini-orb-pointer-gaze.js', '\n'.repeat(2001), /Source exceeds 2000 lines/);
});
