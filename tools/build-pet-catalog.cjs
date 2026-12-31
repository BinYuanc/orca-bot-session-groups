// Data-only built-in pet packs. No runtime file/URL/script loading.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const MAX_PACK_BYTES = 1024 * 1024;
const MAX_CATALOG_BYTES = 3 * 1024 * 1024;
const MAX_FRAME_BYTES = 150 * 1024;
const MAX_FRAME_DIMENSION = 512;
const DIRECTIONS = ['center','up','upRight','right','downRight','down','downLeft','left','upLeft'];
const MOODS = ['idle','busy','waiting','sleep'];
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) => object(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x,k));
const name = x => typeof x === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(x);
const fail = message => { throw Error('Pet pack: ' + message); };
function frameFile(dir, file) {
  if(typeof file!=='string'||!/^[a-z0-9][a-z0-9-]{0,60}\.(webp|png)$/.test(file))fail('invalid image filename '+file);
  const target=path.join(dir,file);
  if(!fs.lstatSync(target).isFile() || fs.lstatSync(target).isSymbolicLink())fail('image must be a regular local file');
  const data=fs.readFileSync(target); if(data.length<24||data.length>MAX_FRAME_BYTES)fail('image size invalid '+file);
  let mime,w,h;
  if(file.endsWith('.png')){
    if(!data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||data.toString('ascii',12,16)!=='IHDR')fail('invalid PNG '+file);
    w=data.readUInt32BE(16);h=data.readUInt32BE(20);mime='image/png';
    if(data[25]!==4&&data[25]!==6)fail('PNG must have alpha channel '+file);
  }else{
    mime='image/webp';if(data.toString('ascii',0,4)!=='RIFF'||data.toString('ascii',8,12)!=='WEBP'||data.readUInt32LE(4)+8!==data.length)fail('invalid WebP '+file);
    const kind=data.toString('ascii',12,16);
    if(kind==='VP8X'){
      if(data[20]&2||!(data[20]&16))fail('WebP must be static with alpha '+file);
      w=1+data.readUIntLE(24,3);h=1+data.readUIntLE(27,3);
    }else if(kind==='VP8L'&&data[20]===0x2f){const bits=data.readUInt32LE(21);w=(bits&0x3fff)+1;h=((bits>>>14)&0x3fff)+1;if(!(bits&(1<<28)))fail('WebP must have alpha '+file);}
    else fail('WebP frame must be static with alpha '+file);
  }
  if(!w||!h||w>MAX_FRAME_DIMENSION||h>MAX_FRAME_DIMENSION)fail('image dimensions invalid '+file);
  return {uri:`data:${mime};base64,${data.toString('base64')}`,bytes:data.length,w,h};
}
function buildPetCatalog(root){
  const parent=path.join(root,'design-assets','pets');
  if(!fs.existsSync(parent))return {packs:[],ids:['classic']};
  const packs=[]; let catalogBytes=0;
  for(const entry of fs.readdirSync(parent,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
    if(!entry.isDirectory()||!name(entry.name)||entry.name==='classic')fail('invalid pet directory '+entry.name);
    const dir=path.join(parent,entry.name);const manifestFile=path.join(dir,'pet.json');
    if(!fs.lstatSync(manifestFile).isFile()||fs.lstatSync(manifestFile).isSymbolicLink())fail('invalid manifest');
    const raw=fs.readFileSync(manifestFile,'utf8');if(raw.length>32000)fail('manifest too large');
    const m=JSON.parse(raw);
    if(!exact(m,['schemaVersion','id','displayName','preview','frames','gaze','animations','clickActions'])||m.schemaVersion!==1||m.id!==entry.name||typeof m.displayName!=='string'||![...m.displayName].length||[...m.displayName].length>32||/[<>\u0000-\u001f\u007f]/.test(m.displayName))fail('invalid manifest '+entry.name);
    if(!object(m.frames)||!Object.keys(m.frames).length||Object.keys(m.frames).length>96||Object.keys(m.frames).some(k=>!name(k)))fail('invalid frames');
    const frames={};let bytes=0,dimension=null;for(const [id,file] of Object.entries(m.frames)){const image=frameFile(dir,file);bytes+=image.bytes;if(bytes>MAX_PACK_BYTES)fail('pack image budget exceeded');if(dimension&&dimension!==`${image.w}x${image.h}`)fail('frames must share dimensions');dimension=`${image.w}x${image.h}`;frames[id]=image.uri;}
    catalogBytes+=bytes;if(catalogBytes>MAX_CATALOG_BYTES)fail('catalog image budget exceeded');
    const hasFrame=k=>typeof k==='string'&&Object.hasOwn(frames,k);
    if(!hasFrame(m.preview)||!exact(m.gaze,DIRECTIONS)||DIRECTIONS.some(k=>!hasFrame(m.gaze[k])))fail('missing preview or gaze frame');
    if(!object(m.animations)||Object.keys(m.animations).length>32||MOODS.some(k=>!Object.hasOwn(m.animations,k)))fail('missing mood animations');
    for(const [key,a] of Object.entries(m.animations))if(!name(key)||!exact(a,['frames','frameMs','loop'])||!Array.isArray(a.frames)||!a.frames.length||a.frames.length>64||a.frames.some(x=>!hasFrame(x))||!Number.isInteger(a.frameMs)||a.frameMs<80||a.frameMs>5000||typeof a.loop!=='boolean')fail('invalid animation '+key);
    if(!Array.isArray(m.clickActions)||!m.clickActions.length||m.clickActions.length>16||new Set(m.clickActions).size!==m.clickActions.length||m.clickActions.some(k=>MOODS.includes(k)||!Object.hasOwn(m.animations,k)||m.animations[k].loop||m.animations[k].frameMs*m.animations[k].frames.length>15000))fail('invalid click actions');
    packs.push({id:m.id,displayName:m.displayName,preview:m.preview,frames,gaze:m.gaze,animations:m.animations,clickActions:m.clickActions});
  }
  if(packs.length>12)fail('too many built-in packs');
  return {packs,ids:['classic',...packs.map(p=>p.id)]};
}
function renderRegistry(catalog){return Buffer.from('// Generated from design-assets/pets by tools/build-panel.cjs. Do not hand edit.\nexport const builtInPetIds: readonly string[] = Object.freeze('+JSON.stringify(catalog.ids)+');\n','utf8');}
module.exports={buildPetCatalog,renderRegistry};
