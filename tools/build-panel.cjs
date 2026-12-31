#!/usr/bin/env node
'use strict';
// The editable source lives in panel/source/domains. Orca loads a single classic-script HTML file.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { buildPetCatalog, renderRegistry } = require('./build-pet-catalog.cjs');
const root = path.resolve(__dirname, '..');
const source = path.join(root, 'panel', 'source');
const output = path.join(root, 'panel', 'index.html');
const registryOutput = path.join(root,'src/domain-model/pet-pack-registry.generated.ts');
const pluginVersion = JSON.parse(fs.readFileSync(path.join(root, "orca-plugin.json"), "utf8")).version;
if (!/^\d+\.\d+\.\d+$/.test(pluginVersion)) throw Error("Invalid plugin version");
const petCatalog = buildPetCatalog(root);
const registryContent = renderRegistry(petCatalog);
const read = name => {
  const file = path.resolve(source, name);
  if (!file.startsWith(source + path.sep)) throw Error('Invalid source path: ' + name);
  return fs.readFileSync(file, 'utf8');
};
const replaceOnce = (text, token, value) => {
  if (text.split(token).length !== 2) throw Error('Expected exactly one token: ' + token);
  return text.replace(token, () => value);
};
function orderedFiles(manifest, suffix) {
  const entries = JSON.parse(read(manifest));
  if (!Array.isArray(entries) || new Set(entries).size !== entries.length ||
      entries.some(x => typeof x !== 'string' || !/^domains\/[a-z-]+\/[a-z0-9-]+\.(css|js)$/.test(x) || !x.endsWith(suffix)))
    throw Error('Invalid order manifest: ' + manifest);
  return entries;
}
function verifyCoverage(styles, scripts) {
  const standalone = ['domains/foundation/scene-and-mascot-state.js', 'domains/navigation/panel-header.html', 'domains/pet/mini-orb.html'];
  const listed = [...styles, ...scripts, ...standalone];
  const actual = [];
  const scan = dir => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      if (item.isDirectory()) scan(full);
      else if (/\.(css|js|html)$/.test(item.name)) actual.push(path.relative(source, full).split(path.sep).join('/'));
    }
  };
  scan(path.join(source, 'domains'));
  const extra = actual.filter(x => !listed.includes(x));
  const missing = listed.filter(x => !actual.includes(x));
  if (new Set(listed).size !== listed.length || extra.length || missing.length)
    throw Error(`Source coverage mismatch: unlisted=${extra.join(',')}; missing=${missing.join(',')}`);
}
function build() {
  const styleOrder = orderedFiles('style-order.json', '.css');
  const scriptOrder = orderedFiles('script-order.json', '.js');
  verifyCoverage(styleOrder, scriptOrder);
  const styles = styleOrder.map(name => {
    let css = read(name);
    if (name === 'domains/sky/scene-artwork.css') {
      for (const scene of ['sunrise', 'day', 'dusk', 'night']) {
        const data = fs.readFileSync(path.join(root, 'design-assets', `sky-${scene}.webp`));
        css = replaceOnce(css, `<!-- @sky-${scene} -->`, data.toString('base64'));
      }
    }
    return css;
  }).join('');
  const scripts = scriptOrder.map(name => {
    const content = read(name);
    if(name === 'domains/about/editable-about-page.js') return replaceOnce(content, "/* @plugin-version */ '0.0.0'", JSON.stringify(pluginVersion));
    if(name === 'domains/foundation/pet-pack-catalog.js') {
      const encoded = JSON.stringify(petCatalog.packs).replace(/</g, '\\u003c');
      return replaceOnce(content, '/* @pet-packs */ []', encoded);
    }
    return content;
  }).join('');
  const state = read('domains/foundation/scene-and-mascot-state.js').replace(/\r?\n/g, '\r\n');
  new vm.Script(state, {filename: 'scene-and-mascot-state.js'});
  new vm.Script(scripts, {filename: 'panel-domain-scripts.js'});
  const header = replaceOnce(read('domains/navigation/panel-header.html'), '<!-- @pet-markup -->', read('domains/pet/mini-orb.html'));
  let html = read('panel-shell.html');
  for (const [name, value] of [['panel-styles', styles], ['panel-header', header], ['scene-mascot-state', state], ['panel-scripts', scripts]]) {
    html = replaceOnce(html, `<!-- @${name} -->`, value);
  }
  if (/<!-- @[a-z-]+ -->/.test(html)) throw Error('Unresolved source token');
  return Buffer.from(html, 'utf8');
}
const content = build();
const hash = crypto.createHash('sha256').update(content).digest('hex');
if (process.argv.includes('--check')) {
  if (!fs.existsSync(output) || !fs.readFileSync(output).equals(content) || !fs.existsSync(registryOutput) || !fs.readFileSync(registryOutput).equals(registryContent)) {
    console.error('STALE panel/index.html or pet registry; run: node tools/build-panel.cjs');
    process.exitCode = 1;
  } else console.log(`PASS generated panel matches source (${content.length} bytes; SHA-256 ${hash})`);
} else {
  fs.writeFileSync(registryOutput, registryContent);
  fs.writeFileSync(output, content);
  console.log(`Built panel/index.html (${content.length} bytes; SHA-256 ${hash})`);
}
