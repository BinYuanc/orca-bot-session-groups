import assert from 'node:assert/strict'
import { test } from 'node:test'
import activate,{ makeApi } from './worker.ts'
import { fixture } from '../tests/fixture.mjs'
async function fresh(){const f=fixture(),a=makeApi(f.storage,f.run);await a.bots();await a.view({bot:'A'});return {f,a}}
test('projects title, id, verified home, validated activity; never message fields',async()=>{const {a}=await fresh();const v=await a.view({bot:'A'});assert.deepEqual(v.chats.map(x=>x.id),['x1','x2','x3']);assert.deepEqual(Object.keys(v.chats[0]).sort(),['home','id','lastActivityAt','title']);assert.equal(v.chats[0].home,true);assert.ok(Number.isSafeInteger(v.chats[0].lastActivityAt));assert.equal('lastActivityAt' in v.chats[2],false);assert.ok(!JSON.stringify(v).includes('NEVER_SHOW'))})
test('create rename move fold reload remove preserve chats and hidden links only in plugin storage',async()=>{const {f,a}=await fresh();let s=await a.change({bot:'A',rev:0,op:'create',name:'待核'});const id=s.groups[0].id;s=await a.change({bot:'A',rev:s.rev,op:'rename',group:id,name:'工厂'});s=await a.change({bot:'A',rev:s.rev,op:'move',chat:'x2',group:id});s=await a.change({bot:'A',rev:s.rev,op:'fold',group:id});const b=makeApi(f.storage,f.run);await b.bots();const v=await b.view({bot:'A'});assert.equal(v.state.groups[0].name,'工厂');assert.ok(v.state.groups[0].fold);assert.equal(v.state.links[0].group,id);const w=await b.change({bot:'A',rev:s.rev,op:'remove',group:id});assert.deepEqual(w.links,[]);assert.equal((await b.view({bot:'A'})).chats.length,3);assert.ok(f.calls.every(x=>x[1]==='list'||x[1]==='chats'&&x[2]==='--bot'))})
test('per-bot isolation; cross-bot hide, restore, move and open denied',async()=>{const {a}=await fresh();const s=await a.change({bot:'A',rev:0,op:'create',name:'A组'});const v=await a.view({bot:'B'});assert.equal(v.state.groups.length,0);assert.deepEqual(v.state.hidden,[]);await assert.rejects(a.change({bot:'B',rev:0,op:'move',chat:'y1',group:s.groups[0].id}));for(const op of ['hide','restore','move'])await assert.rejects(a.change({bot:'A',rev:1,op,chat:'y1',group:s.groups[0].id}));await assert.rejects(a.open({bot:'A',chat:'y1'}))})
test('stale save, duplicate and reserved name rejected; no partial save',async()=>{const {a}=await fresh();await a.change({bot:'A',rev:0,op:'create',name:'业务'});for(const [rev,name] of [[0,'新组'],[1,' 业务 '],[1,'未分组']])await assert.rejects(a.change({bot:'A',op:'create',rev,name}));assert.equal((await a.view({bot:'A'})).state.rev,1)})
test('original chat opens by id with explicit Bot, no send or creation',async()=>{const {f,a}=await fresh();await a.open({bot:'A',chat:'x2'});assert.deepEqual(f.calls.at(-1),['bot','chats','open','x2','--bot','alpha','--focus']);await assert.rejects(a.open({bot:'A',chat:'--all'}))})
test('parallel updates cannot overwrite; only one matching revision commits',async()=>{const {a}=await fresh();const r=await Promise.allSettled(['one','two'].map(name=>a.change({bot:'A',op:'create',rev:0,name})));assert.deepEqual(r.map(x=>x.status),['fulfilled','rejected'])})
test('Orca worker registers exact existing and physical UI bridge handlers (no raw transaction RPC)',()=>{const h:string[]=[];activate({storage:{},panels:{handle:(k:string)=>h.push(k)}} as any);assert.deepEqual(h,['groups.bridgeInfo','groups.bridgeConfigure','groups.bridgeApprove','groups.bridgeReject','groups.bridgeUndo','groups.bots','groups.view','groups.change','groups.open','groups.settings','groups.saveSettings','groups.exportConfig','groups.previewImport','groups.applyImport','groups.readAnchor','groups.saveAnchor','groups.status','groups.dismissReminder','groups.restoreReminder','groups.listSlots','groups.assignSlot','groups.clearSlot','groups.openTarget','groups.openSlot','groups.takeJump','groups.petWorkshopList','groups.petWorkshopGet','groups.petWorkshopPreviewImport','groups.petWorkshopApplyImport','groups.petWorkshopRemove','groups.petWorkshopExport'])})
test('home cannot move, hide or restore even if a legacy link exists',async()=>{const {a}=await fresh();let s=await a.change({bot:'A',rev:0,op:'create',name:'x'});for(const op of ['move','hide','restore'])await assert.rejects(a.change({bot:'A',rev:s.rev,op,chat:'x1',group:s.groups[0].id}),/主聊天/)})
test('legacy storage migration and hidden persistence; restore preserves group; group deletion keeps hidden record',async()=>{const {f,a}=await fresh();const old={rev:4,groups:[{id:'old',name:'旧组',fold:false}],links:[{chat:'x2',group:'old'}],unfolded:true};await f.storage.set('local.groups.v1.A',old);let v=await a.view({bot:'A'});assert.deepEqual(v.state.groups,old.groups);assert.deepEqual(v.state.links,old.links);assert.deepEqual(v.state.hidden,[]);let s=await a.change({bot:'A',rev:4,op:'hide',chat:'x2'});assert.deepEqual(s.hidden,['x2']);assert.deepEqual(s.links,old.links);const b=makeApi(f.storage,f.run);await b.bots();v=await b.view({bot:'A'});assert.deepEqual(v.state.hidden,['x2']);s=await b.change({bot:'A',rev:v.state.rev,op:'restore',chat:'x2'});assert.deepEqual(s.hidden,[]);assert.deepEqual(s.links,old.links);s=await b.change({bot:'A',rev:s.rev,op:'hide',chat:'x2'});s=await b.change({bot:'A',rev:s.rev,op:'remove',group:'old'});assert.deepEqual(s.hidden,['x2']);assert.deepEqual(s.links,[]);s=await b.change({bot:'A',rev:s.rev,op:'restoreAll'});assert.deepEqual(s.hidden,[]);assert.equal((await b.view({bot:'A'})).chats.length,3);assert.ok(f.calls.every(x=>x[1]==='list'||x[1]==='chats'&&x[2]==='--bot'))})


test('preferences, group styles, session icons, manual order persist and isolate',async()=>{const {f,a}=await fresh();let s=await a.change({bot:'A',rev:0,op:'create',name:'G1'});const g=s.groups[0].id;s=await a.change({bot:'A',rev:s.rev,op:'create',name:'G2'});const h=s.groups[1].id;s=await a.change({bot:'A',rev:s.rev,op:'reorderGroup',group:h,direction:'up'});assert.deepEqual(s.groups.map(x=>x.id),[h,g]);s=await a.change({bot:'A',rev:s.rev,op:'style',group:g,color:'2',icon:'chart'});s=await a.change({bot:'A',rev:s.rev,op:'move',group:g,chat:'x2'});s=await a.change({bot:'A',rev:s.rev,op:'move',group:g,chat:'x3'});s=await a.change({bot:'A',rev:s.rev,op:'reorderChat',group:g,chat:'x3',direction:'up'});assert.deepEqual(s.order,['x3','x2']);s=await a.change({bot:'A',rev:s.rev,op:'chatIcon',chat:'x2',icon:'star'});assert.deepEqual(s.icons,[{chat:'x2',icon:'star'}]);await assert.rejects(a.change({bot:'A',rev:s.rev,op:'chatIcon',chat:'x1',icon:'star'}));await assert.rejects(a.change({bot:'A',rev:s.rev,op:'chatIcon',chat:'x2',icon:'https://bad'}));const d=await a.settings();await a.saveSettings({basePreferences:d,preferences:{...d,showTime:false,showCount:false,density:'comfortable',chatSort:'manual',rememberFold:false}});const b=makeApi(f.storage,f.run);await b.bots();const v=await b.view({bot:'A'});assert.equal(v.prefs.density,'comfortable');assert.deepEqual(v.state.order,['x3','x2']);assert.equal(v.state.groups.find(x=>x.id===g)?.icon,'chart');assert.deepEqual(v.state.icons,[{chat:'x2',icon:'star'}]);const bv=await b.view({bot:'B'});assert.deepEqual(bv.state.icons,[]);assert.deepEqual(bv.state.groups,[]);s=await b.change({bot:'A',rev:v.state.rev,op:'chatIcon',chat:'x2',icon:''});assert.deepEqual(s.icons,[])})
test('versioned export, preview and atomic import only own config; refuses bad JSON/orphans/duplicates/unknown IDs/stale token',async()=>{const {f,a}=await fresh();let s=await a.change({bot:'A',rev:0,op:'create',name:'初始'});const g=s.groups[0].id;s=await a.change({bot:'A',rev:s.rev,op:'move',group:g,chat:'x2'});s=await a.change({bot:'A',rev:s.rev,op:'chatIcon',chat:'x2',icon:'book'});s=await a.change({bot:'A',rev:s.rev,op:'hide',chat:'x2'});const original=await a.exportConfig();assert.equal(original.version,1);assert.ok(!JSON.stringify(original).includes('NEVER_SHOW'));const before=structuredClone(f.raw);await assert.rejects(a.previewImport({text:'{'}));for(const tweak of [(z:any)=>z.bots.push(z.bots[0]),(z:any)=>z.bots[0].state.links[0].group='missing',(z:any)=>z.bots[0].state.links[0].chat='foreign',(z:any)=>z.bots[0].bot='foreign',(z:any)=>z.bots[0].state.icons[0].icon='http://bad']){const z=structuredClone(original);tweak(z);await assert.rejects(a.previewImport({text:JSON.stringify(z)}));assert.deepEqual(f.raw,before)}const z=structuredClone(original);z.bots[0].state.groups[0].name='导入以后';z.preferences.showCount=false;const p=await a.previewImport({text:JSON.stringify(z)});assert.deepEqual(f.raw,before);await assert.rejects(a.applyImport({token:'wrong'}));await a.applyImport({token:p.token});const v=await a.view({bot:'A'});assert.equal(v.state.groups[0].name,'导入以后');assert.deepEqual(v.state.hidden,['x2']);assert.equal(v.state.icons[0].icon,'book');assert.equal(v.prefs.showCount,false);const p2=await a.previewImport({text:JSON.stringify(original)});await a.change({bot:'A',rev:v.state.rev,op:'rename',group:g,name:'另一次改动'});await assert.rejects(a.applyImport({token:p2.token}));assert.equal((await a.view({bot:'A'})).state.groups[0].name,'另一次改动');assert.ok(f.calls.every(x=>x[1]==='list'||x[1]==='chats'&&x[2]==='--bot'))})


test('R01 own export excludes expired and legacy home references without writes; reimport works; illegal import rejected',async()=>{const {f,a}=await fresh();let s=await a.change({bot:'A',rev:0,op:'create',name:'g'});const id=s.groups[0].id;s=await a.change({bot:'A',rev:s.rev,op:'move',group:id,chat:'x2'});s=await a.change({bot:'A',rev:s.rev,op:'hide',chat:'x2'});s=await a.change({bot:'A',rev:s.rev,op:'chatIcon',chat:'x2',icon:'star'});f.rows.alpha.find(c=>c.id==='x2').closed=true;const base=structuredClone(f.raw),x=await a.exportConfig();assert.ok(x.skippedReferences>=4);assert.deepEqual(x.bots[0].state.links,[]);assert.deepEqual(x.bots[0].state.hidden,[]);assert.deepEqual(x.bots[0].state.icons,[]);assert.deepEqual(f.raw,base);assert.ok((await a.previewImport({text:JSON.stringify(x)})).token);const z=structuredClone(x);z.bots[0].state.links=[{chat:'x1',group:id}];await assert.rejects(a.previewImport({text:JSON.stringify(z)}));assert.deepEqual(f.raw,base);const e=fixture();await e.storage.set('local.groups.v1.A',{rev:1,groups:[{id:'old',name:'旧',fold:false}],links:[{chat:'x1',group:'old'}],unfolded:true});const b=makeApi(e.storage,e.run);await b.bots();const before=structuredClone(e.raw),y=await b.exportConfig();assert.equal(y.skippedReferences,1);assert.ok((await b.previewImport({text:JSON.stringify(y)})).token);assert.deepEqual(e.raw,before)})
test('R02 1001st group rejected before write; malformed isolated Bot does not poison others',async()=>{const {f,a}=await fresh();const root={rev:0,prefs:await a.settings(),states:[{bot:'A',state:{rev:0,groups:Array.from({length:1000},(_,i)=>({id:'g'+i,name:'组'+i,fold:false})),links:[],hidden:[],order:[],icons:[],unfolded:true}}]};await f.storage.set('local.groups.v2',root);const before=structuredClone(f.raw);await assert.rejects(a.change({bot:'A',rev:0,op:'create',name:'1001'}),/1000/);assert.deepEqual(f.raw,before);assert.equal((await a.view({bot:'B'})).state.groups.length,0);root.states[0].state.groups.push({id:'bad',name:'坏',fold:false});await f.storage.set('local.groups.v2',root);await assert.rejects(a.view({bot:'A'}));assert.equal((await a.view({bot:'B'})).state.groups.length,0);const x=await a.exportConfig();assert.equal(x.skippedBots,1);assert.equal(x.bots.length,1)})
test('R03 concurrent settings edits merge disjoint fields; no stale full overwrite',async()=>{const {a}=await fresh(),p1=await a.settings(),p2=await a.settings();await a.saveSettings({basePreferences:p1,preferences:{...p1,showTime:false}});await a.saveSettings({basePreferences:p2,preferences:{...p2,density:'comfortable'}});const p=await a.settings();assert.equal(p.showTime,false);assert.equal(p.density,'comfortable');await assert.rejects(a.saveSettings({preferences:{...p2,showTime:true}}));assert.equal((await a.settings()).showTime,false)})
test('batch eight atomic and undo restores only requested IDs; anchor independent per Bot; import same count has details',async()=>{const f=fixture();for(let i=0;i<8;i++)f.rows.alpha.push({id:'extra'+i,title:'额外'+i});const a=makeApi(f.storage,f.run);await a.bots();await a.view({bot:'A'});await a.view({bot:'B'});let s=await a.change({bot:'A',rev:0,op:'create',name:'一'});const g=s.groups[0].id;s=await a.change({bot:'A',rev:s.rev,op:'create',name:'二'});const h=s.groups[1].id,ids=Array.from({length:8},(_,i)=>'extra'+i);const base=structuredClone(f.raw);await assert.rejects(a.change({bot:'A',rev:s.rev,op:'batchMove',group:g,chats:[...ids,'y1']}));assert.deepEqual(f.raw,base);s=await a.change({bot:'A',rev:s.rev,op:'batchMove',group:g,chats:ids});assert.equal(s.links.length,8);s=await a.change({bot:'A',rev:s.rev,op:'hide',chat:'x2'});s=await a.change({bot:'A',rev:s.rev,op:'batchHide',chats:ids});assert.equal(s.hidden.length,9);s=await a.change({bot:'A',rev:s.rev,op:'batchRestore',chats:ids});assert.deepEqual(s.hidden,['x2']);const beforeRev=s.rev;await a.saveAnchor({bot:'A',chat:ids[5],offset:-7});await a.saveAnchor({bot:'B',chat:'y1',offset:33});assert.equal((await a.view({bot:'A'})).state.rev,beforeRev);const b=makeApi(f.storage,f.run);await b.bots();assert.deepEqual(await b.readAnchor({bot:'A'}),{chat:ids[5],offset:-7});assert.deepEqual(await b.readAnchor({bot:'B'}),{chat:'y1',offset:33});let x=await b.exportConfig();x.bots[0].state.links[0].group=h;const before=structuredClone(f.raw),p=await b.previewImport({text:JSON.stringify(x)});assert.equal(p.links,p.oldLinks);assert.ok(p.details.some(d=>d.kind==='会话归组'&&d.label==='额外0'&&d.before==='一'&&d.after==='二'));assert.deepEqual(f.raw,before)})

test('v033 group menu preferences, pin partitions and position are persisted atomically',async()=>{const {f,a}=await fresh();let s=await a.change({bot:'A',rev:0,op:'create',name:'One'});const g=s.groups[0].id;s=await a.change({bot:'A',rev:s.rev,op:'create',name:'Two'});const h=s.groups[1].id;s=await a.change({bot:'A',rev:s.rev,op:'create',name:'Three'});const j=s.groups[2].id;const update=async(op:string,group:string|null,other:any={})=>{s=await a.change({bot:'A',rev:s.rev,op,group,...other})};await update('setGroupPinned',h,{pinned:true});assert.deepEqual(s.groups.map(x=>x.id),[h,g,j]);await update('setGroupPinned',j,{pinned:true});assert.deepEqual(s.groups.map(x=>x.id),[h,j,g]);await update('moveGroupPosition',j,{index:0});assert.deepEqual(s.groups.map(x=>x.id),[j,h,g]);const base=structuredClone(f.raw);for(const req of [{op:'moveGroupPosition',group:g,index:1},{op:'setGroupPinned',group:g,pinned:1},{op:'setGroupSort',group:g,sort:'other'},{op:'reorderGroup',group:g,direction:'up'},{op:'reorderGroupsExact',group:null,groups:[g,j,h]}])await assert.rejects(a.change({bot:'A',rev:s.rev,...req}));await assert.rejects(a.change({bot:'B',rev:0,op:'setGroupPinned',group:g,pinned:true}));assert.deepEqual(f.raw,base);await update('reorderGroupsExact',null,{groups:[h,j,g]});await update('setGroupPinned',h,{pinned:false});assert.deepEqual(s.groups.map(x=>x.id),[j,g,h]);await update('move',g,{chat:'x2'});await update('move',g,{chat:'x3'});await update('setGroupSort',g,{sort:'manual'});await update('reorderChatsExact',g,{chats:['x3','x2']});await update('setGroupSort',g,{sort:'name'});await assert.rejects(a.change({bot:'A',rev:s.rev,op:'reorderChatsExact',group:g,chats:['x2','x3']}));await assert.rejects(a.change({bot:'A',rev:s.rev,op:'reorderChat',group:g,chat:'x2',direction:'up'}));assert.deepEqual(s.order,['x3','x2']);const exported=await a.exportConfig(),z=structuredClone(exported);z.bots[0].state.groups.find(x=>x.id===g).sort='recent';const preview=await a.previewImport({text:JSON.stringify(z)});assert.ok(preview.details.some(x=>x.before.includes('name')&&x.after.includes('recent')));await a.applyImport({token:preview.token});const b=makeApi(f.storage,f.run);await b.bots();let v=await b.view({bot:'A'});assert.deepEqual(v.state.groups.map(x=>x.id),[j,g,h]);assert.equal(v.state.groups[0].pinned,true);assert.equal(v.state.groups.find(x=>x.id===g)?.sort,'recent');assert.deepEqual(v.state.order,['x3','x2']);assert.deepEqual((await b.view({bot:'B'})).state.groups,[]);const p=await b.settings();await b.saveSettings({basePreferences:p,preferences:{...p,groupSort:'recent'}});await assert.rejects(b.change({bot:'A',rev:v.state.rev,op:'moveGroupPosition',group:g,index:1}));for(const [key,val] of [['pinned','yes'],['sort','x']]){const bad=structuredClone(exported);bad.bots[0].state.groups[0][key]=val;await assert.rejects(b.previewImport({text:JSON.stringify(bad)}))}})
test('v034 cold worker assigns first number after empty slot list without cached bots',async()=>{const {f}=await fresh();const a=makeApi(f.storage,f.run),slots=await a.listSlots();assert.equal(slots.slots.length,0);assert.deepEqual(await a.assignSlot({slot:1,bot:'A',chat:'x2',rev:slots.rev}),{ok:true});assert.equal((await a.listSlots()).slots[0].chat,'x2')})

test('v034 strict custom icon roundtrip empty group, unicode emoji, PNG and quota',async()=>{const {deflateSync}=await import('node:zlib');const crc=(b:Buffer)=>{let c=0xffffffff;for(const x of b){c^=x;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1}return (c^0xffffffff)>>>0};const chunk=(type:string,x:Buffer)=>{const k=Buffer.alloc(12+x.length);k.writeUInt32BE(x.length);k.write(type,4,'ascii');x.copy(k,8);k.writeUInt32BE(crc(k.subarray(4,8+x.length)),8+x.length);return k};const png=(w=64,h=64,anim=false)=>{const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=6;const raw=Buffer.alloc(h*(4*w+1));for(let y=0;y<h;y++)for(let i=1;i<4*w+1;i++)raw[y*(4*w+1)+i]=(i*17+y*31)%256;return 'data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),...(anim?[chunk('acTL',Buffer.alloc(8))]:[]),chunk('IDAT',deflateSync(raw,{level:0})),chunk('IEND',Buffer.alloc(0))]).toString('base64')};const image=png(),{f,a}=await fresh();let s=await a.change({bot:'A',rev:0,op:'create',name:'Custom'}),g=s.groups[0].id;const change=async(op:string,extra:any)=>{s=await a.change({bot:'A',rev:s.rev,op,...extra})};await change('style',{group:g,color:'0',icon:''});assert.equal((await a.view({bot:'A'})).state.groups[0].icon,'');for(const e of ['emoji:👩‍🚀','emoji:🇨🇳','emoji:1️⃣']){await change('style',{group:g,color:'0',icon:e});assert.equal(s.groups[0].icon,e)}await change('style',{group:g,color:'0',icon:image});await change('chatIcon',{chat:'x2',icon:'emoji:📦'});let before=structuredClone(f.raw);for(const icon of ['emoji:hello','emoji:😀😀','emoji:1','https://x/a.png','C:\\foo.png','data:image/svg+xml;base64,PHN2Zy8+','data:image/png;base64,iVBORw0KGgo=','data:image/png;base64,'+'A'.repeat(33000),png(63,64),png(64,64,true),image.slice(0,-4)+'AAAA']){await assert.rejects(a.change({bot:'A',rev:s.rev,op:'style',group:g,color:'0',icon}));await assert.rejects(a.change({bot:'A',rev:s.rev,op:'chatIcon',chat:'x2',icon}));assert.deepEqual(f.raw,before)}const x=await a.exportConfig();assert.equal(x.bots[0].state.groups[0].icon,image);const preview=await a.previewImport({text:JSON.stringify(x)});await a.applyImport({token:preview.token});s=(await a.view({bot:'A'})).state;assert.equal(s.groups[0].icon,image);assert.equal(s.icons[0].icon,'emoji:📦');for(let i=1;i<=10;i++){await change('create',{name:'image '+i});await change('style',{group:s.groups.at(-1).id,color:'0',icon:image})}await change('create',{name:'over quota'});before=structuredClone(f.raw);await assert.rejects(a.change({bot:'A',rev:s.rev,op:'style',group:s.groups.at(-1).id,color:'0',icon:image}),/256 KiB/);assert.deepEqual(f.raw,before);const over=await a.exportConfig();over.bots[0].state.groups.at(-1).icon=image;await assert.rejects(a.previewImport({text:JSON.stringify(over)}),/256 KiB/);assert.deepEqual(f.raw,before)})
test('v034 full pretty export budget blocks valid image addition near limit and preserves roundtrip',async()=>{const {deflateSync}=await import('node:zlib');const crc=(b:Buffer)=>{let c=0xffffffff;for(const x of b){c^=x;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1}return (c^0xffffffff)>>>0};const chunk=(type:string,x:Buffer)=>{const k=Buffer.alloc(12+x.length);k.writeUInt32BE(x.length);k.write(type,4,'ascii');x.copy(k,8);k.writeUInt32BE(crc(k.subarray(4,8+x.length)),8+x.length);return k};const png=(w=64,h=64,anim=false)=>{const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=6;const raw=Buffer.alloc(h*(4*w+1));for(let y=0;y<h;y++)for(let i=1;i<4*w+1;i++)raw[y*(4*w+1)+i]=(i*17+y*31)%256;return 'data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),...(anim?[chunk('acTL',Buffer.alloc(8))]:[]),chunk('IDAT',deflateSync(raw,{level:0})),chunk('IEND',Buffer.alloc(0))]).toString('base64')};const f=fixture(),a=makeApi(f.storage,f.run);await a.bots();const pref=await a.settings(),all=Array.from({length:600},(_,i)=>String(i).padStart(4,'0')+'z'.repeat(470));const group={id:'large',name:'Large',fold:false};const make=(n:number)=>({rev:0,groups:[group],links:all.slice(0,n).map(chat=>({chat,group:'large'})),unfolded:true,hidden:[],order:all.slice(0,n),icons:[]});const estimate=(n:number)=>JSON.stringify({format:'orca-session-groups',version:1,preferences:pref,bots:[{bot:'A',state:make(n)}],slots:[],skippedReferences:0,skippedBots:0},null,2).length;let count=1;while(estimate(count)<490000)count++;const state=make(count);for(const id of all.slice(0,count))f.rows.alpha.push({id,title:'fixture'});await f.storage.set('local.groups.v2',{rev:0,prefs:pref,states:[{bot:'A',state}],slots:[]});await a.view({bot:'A'});const backup=await a.exportConfig(),text=JSON.stringify(backup,null,2);assert.ok(text.length>490000&&text.length<500000);const before=structuredClone(f.raw);await assert.rejects(a.change({bot:'A',rev:0,op:'style',group:'large',color:'0',icon:png()}),/容量限制/);assert.deepEqual(f.raw,before);await assert.rejects(a.saveSettings({basePreferences:pref,preferences:{...pref,avatar:{...pref.avatar,default:png()}}}),/容量限制/);assert.deepEqual(f.raw,before);const p=await a.previewImport({text});await a.applyImport({token:p.token});assert.ok(JSON.stringify(await a.exportConfig(),null,2).length<500000);const v=await a.view({bot:'A'});assert.equal(v.state.groups[0].icon,undefined);const z=structuredClone(await a.exportConfig());z.bots[0].state.groups[0].icon='emoji:📦';assert.ok(JSON.stringify(z,null,2).length<500000);const ok=await a.previewImport({text:JSON.stringify(z,null,2)});await a.applyImport({token:ok.token});const exported=JSON.stringify(await a.exportConfig(),null,2);assert.ok(exported.length<500000);assert.ok((await a.previewImport({text:exported})).token)})
test('v035 theme strict persistence, legacy root/backup and stale settings merge',async()=>{const {f,a}=await fresh();const initial=await a.settings();assert.equal(initial.theme,'system');const legacy=structuredClone(initial);delete (legacy as any).theme;await f.storage.set('local.groups.v2',{rev:0,prefs:legacy,states:[],slots:[]});assert.equal((await a.settings()).theme,'system');const p=await a.settings(),dark=await a.saveSettings({basePreferences:p,preferences:{...p,theme:'dark'}});assert.equal(dark.theme,'dark');const b=makeApi(f.storage,f.run);await b.bots();assert.equal((await b.settings()).theme,'dark');let before=structuredClone(f.raw);for(const v of ['auto','DARK','',null,true,{}]){await assert.rejects(b.saveSettings({basePreferences:dark,preferences:{...dark,theme:v}}));assert.deepEqual(f.raw,before)}const stale={...p,showTime:false};const merged=await b.saveSettings({basePreferences:p,preferences:stale});assert.equal(merged.theme,'dark');assert.equal(merged.showTime,false);await assert.rejects(b.saveSettings({basePreferences:p,preferences:{...p,theme:'light'}}));await b.saveSettings({basePreferences:legacy,preferences:{...legacy,showCount:false}});assert.equal((await b.settings()).theme,'dark');const prev=await b.exportConfig();assert.equal(prev.preferences.theme,'dark');const old=structuredClone(prev);delete (old.preferences as any).theme;const preview=await b.previewImport({text:JSON.stringify(old)});await b.applyImport({token:preview.token});assert.equal((await b.settings()).theme,'dark');const bad=structuredClone(prev);bad.preferences.theme='invalid';before=structuredClone(f.raw);await assert.rejects(b.previewImport({text:JSON.stringify(bad)}));assert.deepEqual(f.raw,before);const light=structuredClone(prev);light.preferences.theme='light';const change=await b.previewImport({text:JSON.stringify(light)});assert.ok(change.details.some(d=>d.label==='theme'&&d.before==='dark'&&d.after==='light'));await b.applyImport({token:change.token});assert.equal((await b.settings()).theme,'light');assert.equal((await b.saveSettings({basePreferences:await b.settings(),preferences:{...(await b.settings()),theme:'system'}})).theme,'system')})
test('v036 nine builtin icons share group and chat validation and roundtrip',async()=>{const {f,a}=await fresh();let s=await a.change({bot:'A',rev:0,op:'create',name:'Builtin'});const g=s.groups[0].id;for(const icon of ['folder','chat','briefcase','chart','book','star','cube','code','layers']){s=await a.change({bot:'A',rev:s.rev,op:'style',group:g,color:'#123ABC',icon});s=await a.change({bot:'A',rev:s.rev,op:'chatIcon',chat:'x2',icon});assert.equal(s.groups[0].icon,icon);assert.equal(s.groups[0].color,'#123ABC');assert.equal(s.icons[0].icon,icon);const z=await a.exportConfig();const p=await a.previewImport({text:JSON.stringify(z,null,2)});await a.applyImport({token:p.token});s=(await a.view({bot:'A'})).state;assert.equal(s.groups[0].icon,icon);assert.equal(s.icons[0].icon,icon)}const before=structuredClone(f.raw);for(const icon of ['CUBE','cube-extra','code<script>','layer','unknown']){await assert.rejects(a.change({bot:'A',rev:s.rev,op:'style',group:g,color:'0',icon}));await assert.rejects(a.change({bot:'A',rev:s.rev,op:'chatIcon',chat:'x2',icon}));assert.deepEqual(f.raw,before)}s=await a.change({bot:'A',rev:s.rev,op:'style',group:g,color:'#123ABC',icon:''});assert.equal(s.groups[0].icon,'');s=await a.change({bot:'A',rev:s.rev,op:'style',group:g,color:'#123ABC',icon:'emoji:📦'});assert.equal(s.groups[0].icon,'emoji:📦')})
test('v036 independent scene setting validates five choices and preserves old/import/concurrent fields',async()=>{const {f,a}=await fresh(),initial=await a.settings();assert.equal(initial.scene,'auto');const legacy=structuredClone(initial);delete (legacy as any).scene;await f.storage.set('local.groups.v2',{rev:0,prefs:legacy,states:[],slots:[]});assert.equal((await a.settings()).scene,'auto');let p=await a.settings();for(const scene of ['sunrise','day','dusk','night','auto']){p=await a.saveSettings({basePreferences:p,preferences:{...p,scene}});assert.equal(p.scene,scene);assert.equal(p.theme,'system')}const old=p;p=await a.saveSettings({basePreferences:p,preferences:{...p,scene:'night'}});const b=makeApi(f.storage,f.run);await b.bots();assert.equal((await b.settings()).scene,'night');let before=structuredClone(f.raw);for(const scene of ['system','DAY','',null,true,{}]){await assert.rejects(b.saveSettings({basePreferences:p,preferences:{...p,scene}}));assert.deepEqual(f.raw,before)}const merged=await b.saveSettings({basePreferences:old,preferences:{...old,theme:'dark'}});assert.equal(merged.scene,'night');assert.equal(merged.theme,'dark');await assert.rejects(b.saveSettings({basePreferences:old,preferences:{...old,scene:'dusk'}}));const older={...merged};delete (older as any).scene;await b.saveSettings({basePreferences:older,preferences:{...older,showTime:false}});assert.equal((await b.settings()).scene,'night');const backup=await b.exportConfig();const prior=structuredClone(backup);delete (prior.preferences as any).scene;const oldp=await b.previewImport({text:JSON.stringify(prior)});await b.applyImport({token:oldp.token});assert.equal((await b.settings()).scene,'night');const bad=structuredClone(backup);bad.preferences.scene='invalid';before=structuredClone(f.raw);await assert.rejects(b.previewImport({text:JSON.stringify(bad)}));assert.deepEqual(f.raw,before);const next=structuredClone(backup);next.preferences.scene='sunrise';const change=await b.previewImport({text:JSON.stringify(next)});assert.ok(change.details.some(d=>d.label==='scene'&&d.before==='night'&&d.after==='sunrise'));await b.applyImport({token:change.token});const again=makeApi(f.storage,f.run);await again.bots();assert.equal((await again.settings()).scene,'sunrise');assert.equal((await again.settings()).theme,'dark')})
test('v036 avatar four states PNG roundtrip, legacy and optimistic equality, combined quota',async()=>{const {deflateSync}=await import('node:zlib');const crc=(b:Buffer)=>{let c=0xffffffff;for(const x of b){c^=x;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1}return (c^0xffffffff)>>>0};const chunk=(type:string,x:Buffer)=>{const k=Buffer.alloc(12+x.length);k.writeUInt32BE(x.length);k.write(type,4,'ascii');x.copy(k,8);k.writeUInt32BE(crc(k.subarray(4,8+x.length)),8+x.length);return k};const png=(w=64,h=64,anim=false)=>{const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=6;const raw=Buffer.alloc(h*(4*w+1));for(let y=0;y<h;y++)for(let i=1;i<4*w+1;i++)raw[y*(4*w+1)+i]=(i*17+y*31)%256;return 'data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),...(anim?[chunk('acTL',Buffer.alloc(8))]:[]),chunk('IDAT',deflateSync(raw,{level:0})),chunk('IEND',Buffer.alloc(0))]).toString('base64')};const f=fixture(),a=makeApi(f.storage,f.run);await a.bots();await a.view({bot:'A'});const img=png(),initial=await a.settings(),empty={default:'',busy:'',waiting:'',sleep:''};assert.deepEqual(initial.avatar,empty);const legacy=structuredClone(initial);delete (legacy as any).avatar;await f.storage.set('local.groups.v2',{rev:0,prefs:legacy,states:[],slots:[]});assert.deepEqual((await a.settings()).avatar,empty);const p=await a.settings(),avatar={...empty,default:img,busy:img};let chosen=await a.saveSettings({basePreferences:p,preferences:{...p,avatar}});assert.deepEqual(chosen.avatar,avatar);const b=makeApi(f.storage,f.run);await b.bots();assert.deepEqual((await b.settings()).avatar,avatar);let before=structuredClone(f.raw);for(const av of [null,[],{}, {default:'',busy:'',waiting:''},{...empty,extra:''},{...empty,default:'emoji:📦'},{...empty,default:'https://x/a.png'},{...empty,default:'data:image/png;base64,iVBORw0KGgo='},{...empty,sleep:png(63,64)},{...empty,busy:png(64,64,true)}]){await assert.rejects(b.saveSettings({basePreferences:chosen,preferences:{...chosen,avatar:av}}));assert.deepEqual(f.raw,before)}chosen=await b.saveSettings({basePreferences:p,preferences:{...p,theme:'dark'}});assert.deepEqual(chosen.avatar,avatar);assert.equal(chosen.theme,'dark');await assert.rejects(b.saveSettings({basePreferences:p,preferences:{...p,avatar:{...empty,sleep:img}}}));const older={...chosen};delete (older as any).avatar;chosen=await b.saveSettings({basePreferences:older,preferences:{...older,scene:'night'}});assert.deepEqual(chosen.avatar,avatar);const backup=await b.exportConfig();assert.deepEqual(backup.preferences.avatar,avatar);const old=structuredClone(backup);delete (old.preferences as any).avatar;const oldPreview=await b.previewImport({text:JSON.stringify(old)});await b.applyImport({token:oldPreview.token});assert.deepEqual((await b.settings()).avatar,avatar);const next=structuredClone(backup);next.preferences.avatar={...avatar,sleep:img};const preview=await b.previewImport({text:JSON.stringify(next,null,2)});assert.ok(preview.details.some(d=>d.label==='avatar.sleep'&&d.before==='默认形象'&&d.after==='新自定义图片'));assert.ok(!JSON.stringify(preview).includes('data:image/'));await b.applyImport({token:preview.token});chosen=await b.settings();assert.equal(chosen.avatar.sleep,img);assert.equal(chosen.theme,'dark');assert.equal(chosen.scene,'night');let s=(await b.view({bot:'A'})).state;for(let i=0;i<8;i++){s=await b.change({bot:'A',rev:s.rev,op:'create',name:'Icon '+i});s=await b.change({bot:'A',rev:s.rev,op:'style',group:s.groups.at(-1).id,color:'0',icon:img})}before=structuredClone(f.raw);await assert.rejects(b.saveSettings({basePreferences:chosen,preferences:{...chosen,avatar:{...chosen.avatar,waiting:img}}}),/256 KiB/);assert.deepEqual(f.raw,before);const tooBig=structuredClone(await b.exportConfig());tooBig.preferences.avatar.waiting=img;await assert.rejects(b.previewImport({text:JSON.stringify(tooBig,null,2)}),/256 KiB/);assert.deepEqual(f.raw,before);const reset=await b.saveSettings({basePreferences:chosen,preferences:{...chosen,avatar:empty}});assert.deepEqual(reset.avatar,empty)})

test('pet selection is one validated preference: legacy, restart, export and import', async () => {
  const { f, a } = await fresh()
  const defaults = await a.settings()
  assert.equal(defaults.selectedPetId, 'classic')
  const legacy = { ...defaults } as any
  delete legacy.selectedPetId
  await f.storage.set('local.groups.v2', { rev: 0, prefs: legacy, states: [], slots: [] })
  assert.equal((await a.settings()).selectedPetId, 'classic')
  const saved = await a.saveSettings({ basePreferences: legacy, preferences: { ...legacy, selectedPetId: 'white-goose' } })
  assert.equal(saved.selectedPetId, 'white-goose')
  assert.deepEqual(saved.avatar, defaults.avatar)
  const b = makeApi(f.storage, f.run)
  await b.bots()
  assert.equal((await b.settings()).selectedPetId, 'white-goose')
  assert.equal((await b.view({ bot: 'B' })).prefs.selectedPetId, 'white-goose')
  const backup = await b.exportConfig()
  assert.equal(backup.preferences.selectedPetId, 'white-goose')
  const oldBackup = structuredClone(backup)
  delete (oldBackup.preferences as any).selectedPetId
  const oldPreview = await b.previewImport({ text: JSON.stringify(oldBackup) })
  assert.ok(!oldPreview.details.some((d) => d.label === 'selectedPetId'))
  await b.applyImport({ token: oldPreview.token })
  assert.equal((await b.settings()).selectedPetId, 'white-goose')
  const classicBackup = structuredClone(backup)
  classicBackup.preferences.selectedPetId = 'classic'
  const preview = await b.previewImport({ text: JSON.stringify(classicBackup) })
  assert.ok(preview.details.some((d) => d.label === 'selectedPetId' && d.before === 'white-goose' && d.after === 'classic'))
  await b.applyImport({ token: preview.token })
  assert.equal((await b.settings()).selectedPetId, 'classic')
})

test('unregistered pet IDs, arbitrary paths, URLs and invalid field types fail without writes', async () => {
  const { f, a } = await fresh()
  const initial = await a.settings()
  const backup = await a.exportConfig()
  const unchanged = structuredClone(f.raw)
  for (const id of ['missing', '../goose', 'C:/goose', 'https://example.test/goose', 'CLASSIC', 'white-goose ', '', null, true, {}]) {
    const invalid = { ...initial, selectedPetId: id }
    await assert.rejects(a.saveSettings({ basePreferences: initial, preferences: invalid }))
    await assert.rejects(a.saveSettings({ basePreferences: invalid, preferences: initial }))
    await assert.rejects(a.previewImport({ text: JSON.stringify({ ...backup, preferences: invalid }) }))
    assert.deepEqual(f.raw, unchanged)
  }
  await assert.rejects(a.saveSettings({ basePreferences: initial, preferences: { ...initial, selectedPetId: undefined } }))
  assert.deepEqual(f.raw, unchanged)
})

test('pet selection merges with concurrent unrelated settings, old clients and existing MCP appearance', async () => {
  const { f, a } = await fresh()
  const initial = await a.settings()
  const [pet, combined] = await Promise.all([
    a.saveSettings({ basePreferences: initial, preferences: { ...initial, selectedPetId: 'white-goose' } }),
    a.saveSettings({ basePreferences: initial, preferences: { ...initial, theme: 'dark' } })
  ])
  assert.equal(pet.selectedPetId, 'white-goose')
  assert.equal(combined.selectedPetId, 'white-goose')
  assert.equal(combined.theme, 'dark')
  const old = { ...combined } as any
  delete old.selectedPetId
  const merged = await a.saveSettings({ basePreferences: old, preferences: { ...old, showCount: false } })
  assert.equal(merged.selectedPetId, 'white-goose')
  assert.equal(merged.showCount, false)
  assert.deepEqual(merged.avatar, initial.avatar)
  const snap = await a.bridgeSnapshot({ bot: 'A' })
  const request = { bot: 'A', revision: snap.revision, operations: [{ op: 'appearance', patch: { title: 'Agent' } }] }
  const result = await a.bridgeApply(request)
  assert.equal((await a.settings()).selectedPetId, 'white-goose')
  await a.bridgeUndo({ receipt: result.receipt, expectedRevision: result.revision })
  assert.equal((await a.settings()).selectedPetId, 'white-goose')
  const before = structuredClone(f.raw)
  const next = await a.bridgeSnapshot({ bot: 'A' })
  await assert.rejects(a.bridgePlan({ bot: 'A', revision: next.revision, operations: [{ op: 'appearance', patch: { selectedPetId: 'classic' } }] }))
  assert.deepEqual(f.raw, before)
})

test('cold worker wake recovers bots and members cache for open/change/anchor while rejecting foreign chats', async () => {
  const f = fixture(), first = makeApi(f.storage, f.run)
  await first.bots()
  let s = (await first.view({ bot: 'A' })).state
  s = await first.change({ bot: 'A', rev: s.rev, op: 'create', name: 'Work' })
  const cold = makeApi(f.storage, f.run)
  await cold.open({ bot: 'A', chat: 'x2' })
  await cold.saveAnchor({ bot: 'A', chat: 'x2', offset: 40 })
  const moved = await cold.change({ bot: 'A', rev: s.rev, op: 'move', group: s.groups[0].id, chat: 'x2' })
  assert.equal(moved.links.find((l) => l.chat === 'x2')?.group, s.groups[0].id)
  const halfWarm = makeApi(f.storage, f.run)
  await halfWarm.bots()
  await halfWarm.open({ bot: 'A', chat: 'x2' })
  await assert.rejects(halfWarm.open({ bot: 'A', chat: 'y1' }), /不属于所选 Bot/)
  await assert.rejects(halfWarm.open({ bot: 'A', chat: 123 }), /不属于所选 Bot/)
})

test('cold independent account operations reload exact membership and never touch a foreign chat', async () => {
  const { f, a } = await fresh()
  const s = await a.change({ bot: 'A', rev: 0, op: 'create', name: 'Work' })
  const independentAnchor = makeApi(f.storage, f.run)
  await independentAnchor.saveAnchor({ bot: 'A', chat: 'x3', offset: 15 })
  const independentRead = makeApi(f.storage, f.run)
  assert.deepEqual(await independentRead.readAnchor({ bot: 'A' }), { chat: 'x3', offset: 15 })
  const coldChange = makeApi(f.storage, f.run)
  const next = await coldChange.change({ bot: 'A', rev: s.rev, op: 'move', group: s.groups[0].id, chat: 'x3' })
  assert.equal(next.links.find((l) => l.chat === 'x3')?.group, s.groups[0].id)
  f.rows.alpha.push({ id: 'new', title: 'New chat' })
  await coldChange.open({ bot: 'A', chat: 'new' })
  const before = structuredClone(f.raw)
  await assert.rejects(coldChange.change({ bot: 'A', rev: next.rev, op: 'hide', chat: 'y1' }))
  await assert.rejects(coldChange.saveAnchor({ bot: 'A', chat: 'y1', offset: 0 }))
  assert.deepEqual(f.raw, before)
})

async function workshopPackage(id='goose') {
  const {readFileSync}=await import('node:fs')
  const dir=new URL('../design-assets/pets/white-goose/',import.meta.url)
  const m=JSON.parse(readFileSync(new URL('pet.json',dir),'utf8'))
  m.id=id
  for(const [key,file] of Object.entries(m.frames))m.frames[key]='data:image/webp;base64,'+readFileSync(new URL(file as string,dir)).toString('base64')
  return m
}
test('workshop previews zero writes; commit once; metadata-only list; restart/select/export/old backup',async()=>{
  const f=fixture(), reads:string[]=[],writes:string[]=[]
  const get=f.storage.get,set=f.storage.set
  f.storage.get=async key=>{reads.push(key);return get(key)}
  f.storage.set=async (key,value)=>{writes.push(key);await set(key,value)}
  const a=makeApi(f.storage,f.run),before=await a.settings()
  await a.bots();await a.view({bot:'A'})
  assert.equal(before.selectedPetId,'classic')
  assert.ok(!reads.includes('local.groups.pets.v1'))
  const incoming=await workshopPackage('goose'),text=JSON.stringify(incoming)
  const draft=await a.petWorkshopPreviewImport({text})
  assert.equal(draft.pack.id,'custom-goose');assert.equal(draft.meta.preview,draft.pack.frames[draft.pack.preview]);assert.equal(writes.length,0)
  assert.deepEqual((await a.petWorkshopList()).items,[])
  const result=await a.petWorkshopApplyImport({token:draft.token})
  assert.equal(result.id,'custom-goose');assert.deepEqual(writes,['local.groups.pets.v1'])
  await assert.rejects(a.petWorkshopApplyImport({token:draft.token}));assert.equal(writes.length,1)
  const item=(await a.petWorkshopList()).items[0]
  assert.equal(item.frameCount,16);assert.equal('frames' in item,false);assert.deepEqual(item,draft.meta)
  const view=await a.petWorkshopGet({id:'custom-goose'});assert.deepEqual(view,draft.pack)
  const p=await a.saveSettings({basePreferences:before,preferences:{...before,selectedPetId:'custom-goose'}})
  assert.equal(p.selectedPetId,'custom-goose')
  const backup=await a.exportConfig();assert.equal(backup.preferences.selectedPetId,'custom-goose');assert.ok(!JSON.stringify(backup).includes('data:image/webp;'))
  const cold=makeApi(f.storage,f.run);await cold.bots();assert.equal((await cold.settings()).selectedPetId,'custom-goose')
  assert.deepEqual(await cold.petWorkshopGet({id:'custom-goose'}),view)
  const exported=JSON.parse((await cold.petWorkshopExport({id:'custom-goose'})).text)
  assert.equal(exported.schemaVersion,1);assert.equal(exported.id,'custom-goose');assert.deepEqual(exported.frames,incoming.frames)
  const oldBackup=structuredClone(backup);delete (oldBackup.preferences as any).selectedPetId
  const old=await cold.previewImport({text:JSON.stringify(oldBackup)});await cold.applyImport({token:old.token})
  assert.equal((await cold.settings()).selectedPetId,'custom-goose')
  const other=makeApi(fixture().storage,f.run);await assert.rejects(other.previewImport({text:JSON.stringify(backup)}),/import it first/)
  const unchanged=structuredClone(f.raw);await assert.rejects(cold.petWorkshopRemove({id:'custom-goose'}),/Switch to another pet/);assert.deepEqual(f.raw,unchanged)
  const now=await cold.settings();await cold.saveSettings({basePreferences:now,preferences:{...now,selectedPetId:'classic'}})
  assert.deepEqual(await cold.petWorkshopRemove({id:'custom-goose'}),{ok:true,id:'custom-goose'})
  await assert.rejects(cold.petWorkshopGet({id:'custom-goose'}));await assert.rejects(cold.previewImport({text:JSON.stringify(backup)}))
  const round=await cold.petWorkshopPreviewImport({text:JSON.stringify(exported)});await cold.petWorkshopApplyImport({token:round.token});assert.deepEqual(await cold.petWorkshopGet({id:'custom-goose'}),view)
})
test('workshop malformed packs, paths, animations, invalid bytes and quotas never write',async()=>{
  const {f,a}=await fresh(),good=await workshopPackage(),original=structuredClone(f.raw)
  const cases=[{...good,id:'../bad'},{...good,id:'classic'},{...good,id:'https://x'},{...good,scripts:['x']},{...good,frames:{...good.frames,neutral:'https://example.test/x.webp'}},{...good,frames:{...good.frames,neutral:'../secret.webp'}},{...good,frames:{...good.frames,neutral:'data:image/svg+xml;base64,AAAA'}},{...good,frames:{...good.frames,neutral:'data:image/webp;base64,AAAA'}},{...good,gaze:{...good.gaze,right:'bad'}},{...good,clickActions:['idle']},{...good,animations:{...good.animations,wave:{...good.animations.wave,loop:true}}}]
  for(const m of cases){await assert.rejects(a.petWorkshopPreviewImport({text:JSON.stringify(m)}));assert.deepEqual(f.raw,original)}
  const huge=structuredClone(good);for(let i=0;i<45;i++)huge.frames['extra'+i]=good.frames.neutral
  await assert.rejects(a.petWorkshopPreviewImport({text:JSON.stringify(huge)}),/budget/)
  assert.deepEqual(f.raw,original)
  const first=await a.petWorkshopPreviewImport({text:JSON.stringify(good)});const second=await a.petWorkshopPreviewImport({text:JSON.stringify({...good,id:'second'})})
  await assert.rejects(a.petWorkshopApplyImport({token:first.token}));await a.petWorkshopApplyImport({token:second.token})
  await assert.rejects(a.petWorkshopPreviewImport({text:JSON.stringify({...good,id:'second'})}),/already exists/)
  for(const id of ['third','fourth']){const d=await a.petWorkshopPreviewImport({text:JSON.stringify({...good,id})});await a.petWorkshopApplyImport({token:d.token})}
  assert.equal((await a.petWorkshopList()).items.length,3)
  await assert.rejects(a.petWorkshopPreviewImport({text:JSON.stringify({...good,id:'fifth'})}),/full/)
})
test('workshop selection and removal serialize; config preview fails if required pet is removed',async()=>{
  const {f,a}=await fresh(),d=await a.petWorkshopPreviewImport({text:JSON.stringify(await workshopPackage())})
  await a.petWorkshopApplyImport({token:d.token});const baseline=await a.settings()
  const selecting=a.saveSettings({basePreferences:baseline,preferences:{...baseline,selectedPetId:'custom-goose'}})
  const removing=a.petWorkshopRemove({id:'custom-goose'});await selecting;await assert.rejects(removing)
  const chosen=await a.settings(),backup=await a.exportConfig();await a.saveSettings({basePreferences:chosen,preferences:{...chosen,selectedPetId:'classic'}})
  const importDraft=await a.previewImport({text:JSON.stringify(backup)})
  await a.petWorkshopRemove({id:'custom-goose'});await assert.rejects(a.applyImport({token:importDraft.token}))
  assert.equal((await a.settings()).selectedPetId,'classic')
  const before=structuredClone(f.raw);await assert.rejects(a.saveSettings({basePreferences:await a.settings(),preferences:{...(await a.settings()),selectedPetId:'custom-goose'}}));assert.deepEqual(f.raw,before)
})

test('workshop near-limit load: 3 large packs, cold built-in zero asset reads, hot metadata and selected frames stay separate',async t=>{
  const f=fixture(),reads:string[]=[],writes:string[]=[]
  const oldGet=f.storage.get,oldSet=f.storage.set
  f.storage.get=async key=>{reads.push(key);return oldGet(key)}
  f.storage.set=async(key,v)=>{writes.push(key);await oldSet(key,v)}
  const a=makeApi(f.storage,f.run), specimen=await workshopPackage('stress')
  const bytes=(p:any)=>Object.values(p.frames).reduce((s:number,x:any)=>s+Buffer.from(x.split(',')[1],'base64').byteLength,0)
  const repeated=specimen.frames.sleep
  const frameBytes=Buffer.from(repeated.split(',')[1],'base64').length
  for(let i=0;bytes(specimen)+frameBytes<=512*1024;i++)specimen.frames['load'+i]=repeated
  const size=bytes(specimen);assert.ok(size>512*1024-frameBytes);assert.ok(size<=512*1024)
  const start=performance.now()
  for(let i=0;i<3;i++){
    const preview=await a.petWorkshopPreviewImport({text:JSON.stringify({...specimen,id:'stress'+i})})
    assert.equal(preview.meta.bytes,size)
    await a.petWorkshopApplyImport({token:preview.token})
  }
  const installMs=performance.now()-start
  assert.equal(writes.filter(x=>x==='local.groups.pets.v1').length,3)
  const snapshot=await a.petWorkshopList(),cold=makeApi(f.storage,f.run)
  const startCold=reads.length;await cold.settings();assert.ok(!reads.slice(startCold).includes('local.groups.pets.v1'))
  const begin=performance.now(), coldList=await cold.petWorkshopList(),coldMs=performance.now()-begin
  assert.equal(coldList.items.length,3);assert.equal(reads.slice(startCold).filter(x=>x==='local.groups.pets.v1').length,1)
  const startHot=reads.length,hotStart=performance.now()
  const lists=await Promise.all(Array.from({length:100},()=>cold.petWorkshopList()))
  const hotMs=performance.now()-hotStart
  assert.ok(!reads.slice(startHot).includes('local.groups.pets.v1'));assert.ok(lists.every(x=>x.items.length===3))
  assert.deepEqual(coldList,snapshot)
  const metaBytes=Buffer.byteLength(JSON.stringify(coldList)),packBytes=Buffer.byteLength(JSON.stringify(await cold.petWorkshopGet({id:'custom-stress0'})))
  assert.ok(metaBytes<packBytes);assert.equal(writes.filter(x=>x==='local.groups.pets.v1').length,3)
  t.diagnostic(JSON.stringify({packBytesCompressed:size,totalBytesCompressed:size*3,assetStorageJsonBytes:Buffer.byteLength(JSON.stringify(f.raw.get('local.groups.pets.v1'))),metadataResponseBytes:metaBytes,selectedPackResponseBytes:packBytes,installMs:+installMs.toFixed(1),coldListMs:+coldMs.toFixed(1),hot100ListMs:+hotMs.toFixed(1),assetWrites:3,hotAssetReads:0}))
})

test('indexed native membership retains first duplicate, home rejection, cache-miss refresh and fresh openTarget', async () => {
  const {f,a}=await fresh()
  f.rows.alpha.unshift({id:'dup',title:'First',home:true},{id:'dup',title:'Second',home:false})
  const view=await a.view({bot:'A'})
  assert.deepEqual(view.chats.filter(c=>c.id==='dup').map(c=>[c.title,c.home]),[['First',true],['Second',false]])
  const before=structuredClone(f.raw)
  await assert.rejects(a.change({bot:'A',rev:0,op:'hide',chat:'dup'}),/\u4e3b\u804a\u5929/)
  await assert.rejects(a.change({bot:'A',rev:0,op:'batchHide',chats:['x2','dup']}),/\u4e3b\u804a\u5929/)
  assert.deepEqual(f.raw,before)
  f.rows.alpha.push({id:'newly-added',title:'Newly added'})
  const after=await a.change({bot:'A',rev:0,op:'batchHide',chats:['newly-added','x3','x2']})
  assert.deepEqual(after.hidden,['newly-added','x3','x2'])
  const restored=await a.change({bot:'A',rev:after.rev,op:'batchRestore',chats:['x3','newly-added']})
  assert.deepEqual(restored.hidden,['x2'])
  f.rows.alpha=f.rows.alpha.filter(c=>c.id!=='newly-added')
  const opens=f.calls.filter(c=>c[2]==='open').length
  await assert.rejects(a.openTarget({bot:'A',chat:'newly-added'}))
  assert.equal(f.calls.filter(c=>c[2]==='open').length,opens)
})

test('10k-chat indexed operations preserve exact permutation, ordered batch mutation and 18k import details', async t => {
  const {defaults}=await import('./worker.ts')
  const f=fixture(),ids=Array.from({length:10000},(_,i)=>'c'+String(i).padStart(5,'0'))
  f.rows.alpha=[{id:'home',title:'Home',home:true},...ids.map(id=>({id,title:id}))]
  const state={rev:0,groups:[],links:[],unfolded:true,hidden:[],order:ids,icons:[]}
  const prefs={...defaults,chatSort:'manual'}
  const load=async(s:any)=>{await f.storage.set('local.groups.v2',{rev:0,prefs,states:[{bot:'A',state:s}],slots:[]});const a=makeApi(f.storage,f.run);await a.bots();await a.view({bot:'A'});return a}
  let a=await load(state),begin=performance.now()
  const reversed=[...ids].reverse()
  const order=await a.change({bot:'A',rev:0,op:'reorderChatsExact',group:null,chats:reversed}),reorderMs=performance.now()-begin
  assert.deepEqual(order.order,reversed)
  assert.equal((await a.change({bot:'A',rev:order.rev,op:'reorderChatsExact',group:null,chats:reversed})).rev,order.rev)
  const unchanged=structuredClone(f.raw)
  await assert.rejects(a.change({bot:'A',rev:order.rev,op:'reorderChatsExact',group:null,chats:[...reversed.slice(1),'external']}))
  assert.deepEqual(f.raw,unchanged)
  a=await load(state);begin=performance.now()
  const hidden=await a.change({bot:'A',rev:0,op:'batchHide',chats:ids.slice(-500)}),hideMs=performance.now()-begin
  assert.deepEqual(hidden.hidden,ids.slice(-500))
  const old={...state,hidden:ids.slice(0,5000),icons:ids.slice(0,8000).map(chat=>({chat,icon:'chat'}))}
  const next={...old,hidden:ids.slice(5000),icons:ids.slice(0,8000).map(chat=>({chat,icon:'folder'}))}
  a=await load(old); const raw=structuredClone(f.raw)
  const text=JSON.stringify({format:'orca-session-groups',version:1,preferences:prefs,bots:[{bot:'A',state:next}]})
  assert.ok(text.length<500000);begin=performance.now()
  const preview=await a.previewImport({text}),importMs=performance.now()-begin
  assert.equal(preview.detailCount,18000);assert.equal(preview.details.length,300);assert.equal(preview.changedBots,1)
  assert.deepEqual(preview.details.slice(0,2).map(d=>[d.label,d.kind]),[['c00000','\u4f1a\u8bdd\u663e\u793a'],['c00000','\u4f1a\u8bdd\u56fe\u6807']])
  assert.deepEqual(f.raw,raw)
  await a.applyImport({token:preview.token})
  const applied=(await a.view({bot:'A'})).state
  assert.deepEqual(applied.hidden,next.hidden);assert.deepEqual(applied.icons,next.icons)
  t.diagnostic(JSON.stringify({reorderMs:+reorderMs.toFixed(1),hideMs:+hideMs.toFixed(1),importMs:+importMs.toFixed(1),detailCount:preview.detailCount,jsonChars:text.length}))
})

test('flow settings migrate only on explicit save; normalize exact colors and persist across restart',async()=>{
  const {f,a}=await fresh(),initial=await a.settings()
  assert.equal(initial.flow,null)
  const old={...initial} as any;delete old.flow
  await f.storage.set('local.groups.v2',{rev:0,prefs:old,states:[],slots:[]})
  const raw=structuredClone(f.raw)
  assert.equal((await a.settings()).flow,null);assert.deepEqual(f.raw,raw)
  const flow={enabled:true,durationMs:2000,colorMode:'session',color:'#aBc123'}
  const chosen=await a.saveSettings({basePreferences:old,preferences:{...old,flow}})
  assert.deepEqual(chosen.flow,{...flow,color:'#ABC123'})
  const b=makeApi(f.storage,f.run);await b.bots()
  assert.deepEqual((await b.settings()).flow,chosen.flow)
  const normalizedBefore=structuredClone(f.raw)
  await b.saveSettings({basePreferences:chosen,preferences:{...chosen,flow:{color:'#abc123',colorMode:'session',durationMs:2000,enabled:true}}})
  assert.deepEqual(f.raw,normalizedBefore)
  for(const colorMode of ['group','session','custom']){
    const base=await b.settings();const next=await b.saveSettings({basePreferences:base,preferences:{...base,flow:{enabled:false,durationMs:8000,colorMode,color:'#00ff00'}}})
    assert.deepEqual(next.flow,{enabled:false,durationMs:8000,colorMode,color:'#00FF00'})
  }
})

test('flow validation rejects malformed values without writes and preserves old API, backups and MCP',async()=>{
  const {f,a}=await fresh(),initial=await a.settings()
  const flow={enabled:true,durationMs:4500,colorMode:'group',color:'#123456'}
  const chosen=await a.saveSettings({basePreferences:initial,preferences:{...initial,flow}})
  const raw=structuredClone(f.raw),backup=await a.exportConfig()
  for(const invalid of [undefined,{},[],{...flow,enabled:1},{...flow,durationMs:1999},{...flow,durationMs:8001},{...flow,durationMs:2000.5},{...flow,durationMs:'4500'},{...flow,colorMode:'random'},{...flow,color:'#fff'},{...flow,color:'auto'},{...flow,color:'#12345678'},{...flow,extra:true}]){
    await assert.rejects(a.saveSettings({basePreferences:chosen,preferences:{...chosen,flow:invalid}}))
    if(invalid!==undefined)await assert.rejects(a.previewImport({text:JSON.stringify({...backup,preferences:{...backup.preferences,flow:invalid}})}))
    assert.deepEqual(f.raw,raw)
  }
  const old={...chosen} as any;delete old.flow
  const merged=await a.saveSettings({basePreferences:old,preferences:{...old,showCount:false}})
  assert.deepEqual(merged.flow,flow)
  const legacy=await a.exportConfig();delete (legacy.preferences as any).flow
  const legacyPreview=await a.previewImport({text:JSON.stringify(legacy)})
  assert.ok(!legacyPreview.details.some(d=>d.label==='flow'))
  await a.applyImport({token:legacyPreview.token});assert.deepEqual((await a.settings()).flow,flow)
  const snap=await a.bridgeSnapshot({bot:'A'});const committed=await a.bridgeApply({bot:'A',revision:snap.revision,operations:[{op:'appearance',patch:{title:'Agent'}}]})
  assert.deepEqual((await a.settings()).flow,flow)
  await a.bridgeUndo({receipt:committed.receipt,expectedRevision:committed.revision})
  assert.deepEqual((await a.settings()).flow,flow)
})

test('running icon motion is independent, legacy-safe, validated and round-trips',async()=>{
  const {f,a}=await fresh(),initial=await a.settings()
  assert.equal(initial.runningIconMotion,true)
  const old={...initial} as any;delete old.runningIconMotion
  await f.storage.set('local.groups.v2',{rev:0,prefs:old,states:[],slots:[]})
  const legacyRaw=structuredClone(f.raw)
  assert.equal((await a.settings()).runningIconMotion,true);assert.deepEqual(f.raw,legacyRaw)
  const chosen=await a.saveSettings({basePreferences:old,preferences:{...old,runningIconMotion:false}})
  assert.equal(chosen.runningIconMotion,false)
  const flow={enabled:false,durationMs:4500,colorMode:'group',color:'#123456'}
  const [motion,merged]=await Promise.all([
    a.saveSettings({basePreferences:chosen,preferences:{...chosen,runningIconMotion:true}}),
    a.saveSettings({basePreferences:chosen,preferences:{...chosen,flow}})
  ])
  assert.equal(motion.runningIconMotion,true);assert.equal(merged.runningIconMotion,true);assert.deepEqual(merged.flow,flow)
  const off=await a.saveSettings({basePreferences:merged,preferences:{...merged,runningIconMotion:false}})
  const raw=structuredClone(f.raw),backup=await a.exportConfig()
  assert.equal(backup.preferences.runningIconMotion,false)
  await assert.rejects(a.saveSettings({basePreferences:off,preferences:{...off,runningIconMotion:'false'}}))
  assert.deepEqual(f.raw,raw)
  const legacy=structuredClone(backup);delete (legacy.preferences as any).runningIconMotion
  const preview=await a.previewImport({text:JSON.stringify(legacy)})
  assert.ok(!preview.details.some(d=>d.label==='runningIconMotion'))
  await a.applyImport({token:preview.token});assert.equal((await a.settings()).runningIconMotion,false)
  const cold=makeApi(f.storage,f.run);assert.equal((await cold.settings()).runningIconMotion,false);assert.deepEqual((await cold.settings()).flow,flow)
})

test('flow remains atomic under concurrent edits and full backup round trip',async()=>{
  const {f,a}=await fresh(),initial=await a.settings(),baseFlow={enabled:true,durationMs:4500,colorMode:'group',color:'#123456'}
  const chosen=await a.saveSettings({basePreferences:initial,preferences:{...initial,flow:baseFlow}})
  const [changed,merged]=await Promise.all([
    a.saveSettings({basePreferences:chosen,preferences:{...chosen,flow:{...baseFlow,durationMs:5500,colorMode:'session'}}}),
    a.saveSettings({basePreferences:chosen,preferences:{...chosen,theme:'dark'}})
  ])
  assert.deepEqual(merged.flow,changed.flow);assert.equal(merged.theme,'dark')
  const before=structuredClone(f.raw)
  await assert.rejects(a.saveSettings({basePreferences:chosen,preferences:{...chosen,flow:{...baseFlow,colorMode:'custom'}}}))
  assert.deepEqual(f.raw,before)
  const backup=await a.exportConfig(),altered=structuredClone(backup)
  altered.preferences.flow={...baseFlow,colorMode:'custom',color:'#abcdef'}
  const preview=await a.previewImport({text:JSON.stringify(altered)})
  assert.ok(preview.details.some(d=>d.label==='flow'&&d.before.durationMs===5500&&d.after.color==='#ABCDEF'))
  await a.applyImport({token:preview.token})
  assert.deepEqual((await a.settings()).flow,{...baseFlow,colorMode:'custom',color:'#ABCDEF'})
  const cold=makeApi(f.storage,f.run);assert.deepEqual((await cold.settings()).flow,(await a.settings()).flow)
})

test('chat personalization and group color use one local state; native title, move, hide and restart are preserved', async () => {
  const {f,a}=await fresh()
  const original=(await a.view({bot:'A'})).chats.find(c=>c.id==='x2')!.title
  let s=await a.change({bot:'A',rev:0,op:'create',name:'Work'}),group=s.groups[0].id
  s=await a.change({bot:'A',rev:s.rev,op:'style',group,icon:'star',color:'gray'})
  s=await a.change({bot:'A',rev:s.rev,op:'setGroupColor',group,color:'#a0b1c2'})
  assert.equal(s.groups[0].color,'#A0B1C2');assert.equal(s.groups[0].icon,'star')
  s=await a.change({bot:'A',rev:s.rev,op:'setChatAlias',chat:'x2',alias:'  Focus  '})
  s=await a.change({bot:'A',rev:s.rev,op:'setChatColor',chat:'x2',color:'#abcdef'})
  s=await a.change({bot:'A',rev:s.rev,op:'setChatPinned',chat:'x2',pinned:true})
  assert.deepEqual(s.chatMeta,[{chat:'x2',alias:'Focus',color:'#ABCDEF',pinned:true}])
  const before=structuredClone(f.raw);const same=await a.change({bot:'A',rev:s.rev,op:'setChatColor',chat:'x2',color:'#abcdef'})
  assert.equal(same.rev,s.rev);assert.deepEqual(f.raw,before)
  s=await a.change({bot:'A',rev:s.rev,op:'move',chat:'x2',group})
  s=await a.change({bot:'A',rev:s.rev,op:'hide',chat:'x2'})
  s=await a.change({bot:'A',rev:s.rev,op:'restore',chat:'x2'})
  s=await a.change({bot:'A',rev:s.rev,op:'remove',group})
  assert.deepEqual(s.chatMeta,[{chat:'x2',alias:'Focus',color:'#ABCDEF',pinned:true}])
  const b=makeApi(f.storage,f.run);await b.bots();const restarted=await b.view({bot:'A'})
  assert.equal(restarted.chats.find(c=>c.id==='x2')?.title,original);assert.deepEqual(restarted.state.chatMeta,s.chatMeta)
  assert.deepEqual((await b.view({bot:'B'})).state.chatMeta,[])
  s=await b.change({bot:'A',rev:s.rev,op:'setChatAlias',chat:'x2',alias:null})
  s=await b.change({bot:'A',rev:s.rev,op:'setChatColor',chat:'x2',color:null})
  assert.deepEqual(s.chatMeta,[{chat:'x2',pinned:true}])
  s=await b.change({bot:'A',rev:s.rev,op:'setChatPinned',chat:'x2',pinned:false})
  assert.deepEqual(s.chatMeta,[])
  assert.ok(f.calls.every(c=>c[1]==='list'||c[1]==='chats'&&c[2]==='--bot'))
})

test('pinned chat segments are enforced in both manual ordering paths and survive regrouping',async()=>{
  const {f,a}=await fresh();f.rows.alpha.push({id:'x4',title:'Fourth'},{id:'x5',title:'Fifth'})
  const p=await a.settings();await a.saveSettings({basePreferences:p,preferences:{...p,chatSort:'manual'}})
  let s=await a.change({bot:'A',rev:0,op:'setChatPinned',chat:'x3',pinned:true})
  s=await a.change({bot:'A',rev:s.rev,op:'setChatPinned',chat:'x4',pinned:true})
  const raw=structuredClone(f.raw)
  await assert.rejects(a.change({bot:'A',rev:s.rev,op:'reorderChatsExact',group:null,chats:['x2','x3','x4','x5']}))
  await assert.rejects(a.change({bot:'A',rev:s.rev,op:'reorderChat',group:null,chat:'x2',direction:'up'}))
  assert.deepEqual(f.raw,raw)
  s=await a.change({bot:'A',rev:s.rev,op:'reorderChatsExact',group:null,chats:['x4','x3','x5','x2']})
  assert.deepEqual(s.order,['x4','x3','x5','x2'])
  s=await a.change({bot:'A',rev:s.rev,op:'reorderChat',group:null,chat:'x3',direction:'up'})
  assert.deepEqual(s.order,['x3','x4','x5','x2'])
  s=await a.change({bot:'A',rev:s.rev,op:'create',name:'Second group'})
  s=await a.change({bot:'A',rev:s.rev,op:'batchMove',group:s.groups[0].id,chats:['x3','x5']})
  assert.ok(s.chatMeta.find(m=>m.chat==='x3')?.pinned)
  await assert.rejects(a.change({bot:'A',rev:s.rev,op:'reorderChatsExact',group:s.groups[0].id,chats:['x5','x3']}))
})

test('chat metadata backups distinguish missing field from explicit clear and reject unauthorized or malformed records',async()=>{
  const {f,a}=await fresh();let s=await a.change({bot:'A',rev:0,op:'setChatAlias',chat:'x2',alias:'Focus'})
  s=await a.change({bot:'A',rev:s.rev,op:'setChatPinned',chat:'x2',pinned:true})
  const before=structuredClone(f.raw)
  for(const chat of ['x1','y1','closed','unknown'])for(const op of [{op:'setChatAlias',alias:'bad'},{op:'setChatColor',color:'#ABCDEF'},{op:'setChatPinned',pinned:true}])await assert.rejects(a.change({bot:'A',rev:s.rev,chat,...op}))
  for(const invalid of [{op:'setChatAlias',alias:'  '},{op:'setChatAlias',alias:'a'.repeat(61)},{op:'setChatAlias',alias:'a\u0000b'},{op:'setChatColor',color:'#fff'},{op:'setChatColor',color:'https://x'},{op:'setChatPinned',pinned:'true'}])await assert.rejects(a.change({bot:'A',rev:s.rev,chat:'x2',...invalid}))
  assert.deepEqual(f.raw,before)
  const backup=await a.exportConfig();const old=structuredClone(backup);delete (old.bots.find(b=>b.bot==='A')!.state as any).chatMeta
  const legacyPreview=await a.previewImport({text:JSON.stringify(old)})
  await a.applyImport({token:legacyPreview.token});assert.deepEqual((await a.view({bot:'A'})).state.chatMeta,s.chatMeta)
  const malicious=[null,[{chat:'x1',alias:'bad'}],[{chat:'y1',color:'none'}],[{chat:'closed',pinned:true}],[{chat:'x2',pinned:false}],[{chat:'x2'}],[{chat:'x2',alias:'good'},{chat:'x2',alias:'duplicate'}],[{chat:'x2',alias:'bad',extra:true}]]
  for(const value of malicious){const bad=structuredClone(backup);(bad.bots.find(b=>b.bot==='A')!.state as any).chatMeta=value;const raw=structuredClone(f.raw);await assert.rejects(a.previewImport({text:JSON.stringify(bad)}));assert.deepEqual(f.raw,raw)}
  const blank=structuredClone(backup);blank.bots.find(b=>b.bot==='A')!.state.chatMeta=[]
  const clear=await a.previewImport({text:JSON.stringify(blank)});assert.ok(clear.details.some(d=>d.kind==='\u4f1a\u8bdd\u522b\u540d'));assert.ok(clear.details.some(d=>d.kind==='\u4f1a\u8bdd\u7f6e\u9876'))
  await a.applyImport({token:clear.token});assert.deepEqual((await a.view({bot:'A'})).state.chatMeta,[])
  const next=await a.previewImport({text:JSON.stringify(backup)});f.rows.alpha.find(c=>c.id==='x2')!.closed=true
  const raw=structuredClone(f.raw);await assert.rejects(a.applyImport({token:next.token}));assert.deepEqual(f.raw,raw)
})
