import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const src=read('src/worker.ts');
const core=stripTypeScriptTypes(src.slice(src.indexOf('type Obj'),src.indexOf('async function cli'))+src.slice(src.indexOf('export function makeApi'),src.indexOf('export default function activate')).replace('export function makeApi','function makeApi'));
const fixtures=read('tests/fixture.mjs').replace('export function fixture','function fixture');
const injection='<script>\n'+core+'\n'+fixtures+`
const randomUUID=()=>crypto.randomUUID(); const demo=fixture(); const prefix='orca-grp-blind:'+encodeURIComponent(location.search)+':'; 
const isolated={get:async k=>JSON.parse(localStorage.getItem(prefix+k)||'null'),set:async(k,v)=>localStorage.setItem(prefix+k,JSON.stringify(v))};
const demoApi=makeApi(isolated,demo.run);
window.orca={plugin:{request:(n,p)=>demoApi[n.slice(7)](p)}};
\n</script>`;
const out=read('panel/index.html').replace('<script>',injection+'<script>');
mkdirSync(new URL('../evidence/',import.meta.url),{recursive:true});writeFileSync(new URL('../evidence/blind-panel.html',import.meta.url),out);console.log('evidence/blind-panel.html: real panel + worker grouping core, synthetic host, no real Orca CLI or network')
