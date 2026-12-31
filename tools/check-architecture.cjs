#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const acorn = require('acorn');
const eslintScope = require('eslint-scope');
const ts = require('typescript');
const rootArg = process.argv.indexOf('--root');
const root = rootArg < 0 ? path.resolve(__dirname, '..') : path.resolve(process.argv[rootArg + 1]);
const source = path.join(root, 'panel', 'source');
const rel = (base, file) => path.relative(base, file).split(path.sep).join('/');
const walk = dir => fs.readdirSync(dir, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(path.join(dir,e.name)) : [path.join(dir,e.name)]);
function frontendGraph() {
  const order = JSON.parse(fs.readFileSync(path.join(source,'script-order.json'),'utf8'));
  let offset = 0;
  const files = order.map(name=>{const text=fs.readFileSync(path.join(source,name),'utf8');const start=offset;offset+=text.length;return {name,start,end:offset,text}});
  const code=files.map(x=>x.text).join('');
  const ast=acorn.parse(code,{ecmaVersion:'latest',sourceType:'script',ranges:true,locations:true});
  const manager=eslintScope.analyze(ast,{ecmaVersion:2022,sourceType:'script',optimistic:true,ignoreEval:true});
  const owner=pos=>files.find(f=>pos>=f.start&&pos<f.end)?.name;
  const defs=new Map(), names=new Map(), declarations=[];
  for(const v of manager.globalScope.variables) if(v.defs.length){const file=owner(v.defs[0].name.start);defs.set(v,file);names.set(v.name,file);for(const d of v.defs)declarations.push({name:v.name,file:owner(d.name.start)});}
  const edges = new Map();
  for(const s of manager.scopes) for(const r of s.references){
    const to=r.resolved?defs.get(r.resolved):names.get(r.identifier.name),from=owner(r.identifier.start);
    if(!to||!from||from===to)continue;
    const k=from+' -> '+to;const entry=edges.get(k)||{from,to,symbols:new Set()};entry.symbols.add(r.identifier.name);edges.set(k,entry);
  }
  return {files:order,declarations,edges:[...edges.values()].map(e=>({...e,symbols:[...e.symbols].sort()}))};
}
const backendLayer = f => {
  if (['worker.ts','status.ts','bridge-server.ts'].includes(f)) return 6;
  const d=f.split('/')[0];
  const layers=[['shared'],['domain-model'],['storage','orca-client'],['configuration','groups','preferences','sessions','shortcuts','status'],['mcp-bridge'],['orca-runtime']];
  return layers.findIndex(x=>x.includes(d));
};
function backendGraph(){
  const base=path.join(root,'src'), all=walk(base).filter(f=>f.endsWith('.ts')&&!f.endsWith('.test.ts'));
  const files=all.map(f=>rel(base,f)),edges=[];
  for(const file of all){
    const from=rel(base,file),text=fs.readFileSync(file,'utf8');
    const ast=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true);
    const add=specifier=>{
      if(!specifier||!ts.isStringLiteralLike(specifier)||!specifier.text.startsWith('.'))return;
      const target=path.resolve(path.dirname(file),specifier.text);
      const resolved=[target,target+'.ts',path.join(target,'index.ts')].find(x=>fs.existsSync(x)&&fs.statSync(x).isFile())||target;
      const to=rel(base,resolved);edges.push({from,to});
    };
    function visit(n){
      if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n))add(n.moduleSpecifier);
      if(ts.isImportEqualsDeclaration(n)&&ts.isExternalModuleReference(n.moduleReference))add(n.moduleReference.expression);
      if(ts.isCallExpression(n)&&(n.expression.kind===ts.SyntaxKind.ImportKeyword||ts.isIdentifier(n.expression)&&n.expression.text==='require'))add(n.arguments[0]);
      if(ts.isImportTypeNode(n)&&ts.isLiteralTypeNode(n.argument))add(n.argument.literal);
      ts.forEachChild(n,visit);
    }
    visit(ast);
  }
  return {files,edges};
}
const front = frontendGraph(); const back=backendGraph();
if(process.argv.includes('--graph')) {console.log(JSON.stringify({front,back},null,2));process.exit(0);}
const errors=[];
for(const f of back.files)if(backendLayer(f)<0)errors.push('Unclassified backend module: '+f);
for(const {from,to} of back.edges){if(!back.files.includes(to))errors.push(`Missing backend dependency ${from} -> ${to}`);else if(backendLayer(to)>backendLayer(from)||(backendLayer(to)===backendLayer(from)&&from.split('/')[0]!==to.split('/')[0]))errors.push(`Reverse or cross-domain import: ${from} -> ${to}`);}
function checkCycles(files,edges,label){const g=new Map(files.map(f=>[f,[]]));for(const {from,to} of edges)g.get(from)?.push(to);const done=new Set(),active=new Set(),stack=[];function visit(n){if(active.has(n)){errors.push(label+' cycle: '+[...stack.slice(stack.indexOf(n)),n].join(' -> '));return;}if(done.has(n)||!g.has(n))return;active.add(n);stack.push(n);for(const x of g.get(n))visit(x);stack.pop();active.delete(n);done.add(n);}files.forEach(visit);}
checkCycles(back.files,back.edges,'Backend');
// Foundation < runtime < peer feature domains < application composition. App binds explicit runtime ports.
const frontendLayer = f => ({foundation:0,runtime:1,app:3}[f.split('/')[1]] ?? 2);
for(const {from,to,symbols} of front.edges)if(frontendLayer(to)>frontendLayer(from))errors.push(`Frontend reverse reference ${from} -> ${to}: ${symbols.join(', ')}`);
const publicBehaviors={
  tag:'domains/foundation/dom-element-factory.js',
  icon:'domains/foundation/icon-rendering-and-image-codec.js',
  localIconImage:'domains/foundation/icon-rendering-and-image-codec.js',
  startParticles:'domains/foundation/text-particle-engine.js',
  renderColorSwatches:'domains/foundation/color-swatches.js',
  btn:'domains/runtime/guarded-button-control.js',
  openMenuSurface:'domains/runtime/overflow-menu-coordinator.js',
  openOverflowMenu:'domains/runtime/overflow-menu-selection.js',
  stampStatus:'domains/status/session-status-indicators.js',
};
for(const [name,file] of Object.entries(publicBehaviors)){
  const found=front.declarations.filter(x=>x.name===name);
  if(found.length!==1||found[0].file!==file)errors.push(`Public behavior must have one owner: ${name} (${file}); got ${JSON.stringify(found)}`);
}

const editable=[...walk(path.join(source,'domains')),...walk(path.join(root,'src')),...walk(path.join(root,'mcp')),...walk(path.join(root,'tools')),...walk(path.join(root,'tests'))].filter(f=>/\.(?:js|cjs|mjs|ts|css|html|py)$/.test(f));
let max={file:'',lines:0};for(const f of editable){const lines=fs.readFileSync(f,'utf8').split(/\r?\n/).length;if(lines>max.lines)max={file:rel(root,f),lines};if(lines>2000)errors.push(`Source exceeds 2000 lines: ${rel(root,f)} (${lines})`);}
if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}else console.log(`PASS architecture: ${back.files.length} backend modules, ${back.edges.length} imports (including types), ${front.files.length} panel scripts, ${front.edges.length} real symbol dependencies; max ${max.lines} lines: ${max.file}`);
