import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
const argv=process.argv.slice(2)
if(argv.includes('--help')){console.log('node tests/performance/chat-controls-bridge.mjs [--root <checkout>] [--out <temp-json>] [--inspect]');process.exit(0)}
const option=(n)=>{const i=argv.indexOf(n);return i>=0?argv[i+1]:undefined}
const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..')
const root=path.resolve(option('--root')||base)
const temp=path.resolve(os.tmpdir())
const out=path.resolve(option('--out')||path.join(fs.mkdtempSync(path.join(temp,'orca-controls-bridge-')),'bridge.json'))
const relative=path.relative(temp,out)
if(relative.startsWith('..')||path.isAbsolute(relative))throw Error('Evidence must be in system temporary directory')
fs.mkdirSync(path.dirname(out),{recursive:true})
console.log('Evidence: '+out)
const {makeApi}=await import(pathToFileURL(path.join(root,'src/worker.ts')))
const {makeBridge}=await import(pathToFileURL(path.join(root,'src/bridge-server.ts')))
const {fixture}=await import(pathToFileURL(path.join(root,'tests/fixture.mjs')))
const f=fixture()
f.rows.alpha.push({id:'x4',title:'Native four',lastActivityAt:Date.now()-10000},{id:'x5',title:'Native five',lastActivityAt:Date.now()-20000})
const nativeBefore=structuredClone(f.rows)
let writes=0
const set=f.storage.set
f.storage.set=async(k,v)=>{writes++;return set(k,v)}
const api=makeApi(f.storage,f.run)
await api.bots();let v=await api.view({bot:'A'})
let state=await api.change({bot:'A',rev:v.state.rev,op:'create',name:'Keep group'})
const keep=state.groups[0].id
state=await api.change({bot:'A',rev:state.rev,op:'create',name:'Dissolve group'})
const dissolve=state.groups[1].id
state=await api.change({bot:'A',rev:state.rev,op:'batchMove',group:keep,chats:['x2','x3']})
state=await api.change({bot:'A',rev:state.rev,op:'batchMove',group:dissolve,chats:['x4','x5']})
const home=fs.mkdtempSync(path.join(os.tmpdir(),'orca-controls-e2e-'))
const directory=path.join(home,'AppData','Local','OrcaSessionGroupsBridge','v1')
const bridge=makeBridge(api,{directory})
const manifest=JSON.parse(fs.readFileSync(path.join(root,'orca-plugin.json'),'utf8'))
const spec=manifest.contributes.mcpServers[0]
let proc=null,serial=0,buffer='',messages=[],err=''
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const wait=async(fn,ms=12000)=>{const end=Date.now()+ms;while(Date.now()<end){const v=await fn();if(v)return v;await sleep(20)}throw Error('Timed out: '+err.slice(-300))}
const start=async()=>{
 proc=spawn(spec.command,spec.args,{env:{...process.env,HOME:home,USERPROFILE:home},windowsHide:true,stdio:['pipe','pipe','pipe']})
 proc.stdout.on('data',x=>{buffer+=x.toString();let i;while((i=buffer.indexOf('\n'))>=0){const l=buffer.slice(0,i);buffer=buffer.slice(i+1);if(l)messages.push(JSON.parse(l))}})
 proc.stderr.on('data',x=>err+=x.toString())
 await ask('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'controls-fixture',version:'1'}})
 proc.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n')
}
async function ask(method,params){const id=++serial;proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,...(params?{params}:{})})+'\n');return wait(()=>{const i=messages.findIndex(v=>v.id===id);return i<0?null:messages.splice(i,1)[0]})}
async function tool(name,args={}){const r=await ask('tools/call',{name,arguments:args});assert.ok(r.result,r);return {error:!!r.result.isError,data:JSON.parse(r.result.content[0].text)}}
async function read(bot='A'){const r=await tool('read_groups',{bot});assert.equal(r.error,false,r);return r.data}
const proposal=async(ops,id,revision,bot='A')=>tool('propose_changes',{bot,revision,requestId:id,operations:ops})
const done=async(q)=>wait(async()=>{const r=await tool('proposal_status',{proposalId:q.proposalId??q.id});if(r.error)throw Error(JSON.stringify(r));return r.data.status!=='preparing'&&!r.data.inFlight?r.data:null})
const receipt={build:root,tools:[],tested:[],initialWrites:writes}
const save=()=>fs.writeFileSync(out,JSON.stringify(receipt,null,2))
try {
 await bridge.configure({enabled:true,auto:false});assert.equal((await bridge.info()).connected,true)
 await start();const list=await ask('tools/list');const tools=list.result.tools;assert.deepEqual(tools.map(x=>x.name),['read_groups','propose_changes','proposal_status','cancel_proposal']);receipt.tools=tools
 const snap=await read();receipt.initial=snap;save();
 if(process.argv.includes('--inspect')){console.log(JSON.stringify({tools,snapshot:snap},null,2));process.exitCode=0}
 else {
  // Actual advertised schemas determine the concrete field names; these
  // semantic families are checked independently rather than guessing API.
  const opSchema=tools.find(t=>t.name==='propose_changes').inputSchema.properties.operations.items.oneOf
  const definitions=new Map(opSchema.flatMap(x=>(x.properties.op.const?[x.properties.op.const]:x.properties.op.enum||[]).map(n=>[n,x])))
  const pick=(family,names)=>{const n=names.find(name=>definitions.has(name));assert.ok(n,'Advertised operation missing for '+family+': '+[...definitions.keys()].join(','));return n}
  const rename=pick('group rename',['renameGroup','setGroupName']),remove=pick('group dissolve',['removeGroup','dissolveGroup','ungroupGroup']),groupColor=pick('group color',['setGroupColor','colorGroup']),groupPin=pick('group pin',['setGroupPinned','pinGroup']),alias=pick('chat alias',['renameChat','setChatAlias','setChatName']),chatColor=pick('chat color',['setChatColor','colorChat']),chatPin=pick('chat pin',['setChatPinned','pinChat'])
  const make=(name,values)=>{const d=definitions.get(name),props=d.properties,ret={op:name};for(const k of Object.keys(props)){if(k!=='op'&&k in values)ret[k]=values[k]}for(const k of d.required)assert.ok(k in ret,'Need fixture value for '+name+'.'+k);return ret}
  const groupValues={group:keep,groupId:keep,name:'Renamed keep',color:'#224466',pinned:true,pin:true}
  const chatValues={chat:'x2',chatId:'x2',chats:['x2'],alias:'Plugin alias',name:'Plugin alias',title:'Plugin alias',color:'#A123BC',pinned:true,pin:true}
  const ops=[make(rename,groupValues),make(groupColor,groupValues),make(groupPin,groupValues),make(alias,chatValues),make(chatColor,chatValues),make(chatPin,chatValues),make(remove,{group:dissolve,groupId:dissolve})]
  receipt.operations=ops
  const baseline=structuredClone(f.raw),initialWrites=writes
  const q=await proposal(ops,'seven-actions',snap.revision);assert.equal(q.error,false,q)
  const pending=await done(q.data);assert.equal(pending.status,'pending',pending)
  assert.equal(writes,initialWrites);assert.deepEqual(f.raw,baseline);assert.deepEqual(f.rows,nativeBefore)
  receipt.tested.push('pending seven operations: zero writes')
  await assert.rejects(bridge.approve({id:pending.id,digest:'bad'}));assert.equal(writes,initialWrites)
  const applied=await bridge.approve({id:pending.id,digest:pending.digest});assert.equal(applied.status,'applied');assert.equal(writes,initialWrites+1)
  assert.equal((await tool('proposal_status',{proposalId:pending.id})).data.status,'applied')
  const post=await read();receipt.applied=post;receipt.nativeAfter=structuredClone(f.rows);assert.deepEqual(f.rows,nativeBefore)
  assert.equal(post.groups.find(g=>g.id===keep)?.name,'Renamed keep');assert.equal(post.groups.find(g=>g.id===keep)?.color,'#224466')
  assert.equal(post.groups.find(g=>g.id===keep)?.pinned,true);assert.ok(!post.groups.some(g=>g.id===dissolve))
  assert.equal(post.chats.find(c=>c.id==='x4')?.group,null);assert.equal(post.chats.find(c=>c.id==='x5')?.group,null)
  const x=post.chats.find(c=>c.id==='x2');assert.equal(x.alias??x.displayName??x.displayTitle,'Plugin alias')
  assert.equal(x.color??x.chatColor,'#A123BC');assert.equal(x.pinned??x.chatPinned,true)
  assert.equal(x.originalTitle??x.nativeTitle??x.title,nativeBefore.alpha.find(c=>c.id==='x2').title)
  assert.equal((await read('B')).groups.length,0);receipt.tested.push('seven applied: one write, native records identical, scope B intact')
  assert.equal((await proposal(ops,'seven-actions',snap.revision)).data.id,pending.id);assert.equal(writes,initialWrites+1)
  const undone=await bridge.undo({id:pending.id,digest:pending.digest});assert.equal(undone.status,'undone');assert.equal(writes,initialWrites+2)
  const reverted=await read();assert.equal(reverted.groups.find(g=>g.id===keep)?.name,'Keep group');assert.ok(reverted.groups.find(g=>g.id===dissolve));assert.equal(reverted.chats.find(c=>c.id==='x4')?.group,dissolve);assert.deepEqual(f.rows,nativeBefore)
  receipt.tested.push('undo restores all local group and chat metadata')
  const cancel=await done((await proposal([make(alias,chatValues)],'cancel',reverted.revision)).data)
  assert.equal((await tool('cancel_proposal',{proposalId:cancel.id})).data.status,'cancelled')
  await assert.rejects(bridge.approve({id:cancel.id,digest:cancel.digest}));assert.equal(writes,initialWrites+2)
  receipt.tested.push('cancel pending zero writes')
  const invalids=[
    [make(rename,groupValues),make(alias,{...chatValues,chat:'y1',chatId:'y1',chats:['y1']})],
    [make(groupColor,groupValues),make(chatPin,{...chatValues,chat:'x1',chatId:'x1',chats:['x1']})],
    [make(rename,groupValues),make(chatColor,{...chatValues,color:'not-a-color'})],
    [make(remove,{group:'bogus',groupId:'bogus'})],
  ]
  for(const [i,invalid] of invalids.entries()){
   const before=writes,rev=(await read()).revision,raw=structuredClone(f.raw)
   const result=await proposal(invalid,'invalid-'+i,rev)
   if(!result.error){const q=await done(result.data);assert.ok(['failed','conflict','rejected'].includes(q.status),q)}
   assert.equal(writes,before);assert.deepEqual(f.raw,raw);assert.deepEqual(f.rows,nativeBefore)
  }
  receipt.tested.push('cross-Bot/home/invalid mixed proposal: zero writes')
  const stale=await done((await proposal([make(alias,chatValues)],'stale',(await read()).revision)).data)
  v=await api.view({bot:'A'});await api.change({bot:'A',rev:v.state.rev,op:'rename',group:keep,name:'Manual newer'})
  const beforeStale=writes,rawStale=structuredClone(f.raw)
  await bridge.approve({id:stale.id,digest:stale.digest}).catch(()=>null);const staleStatus=(await tool('proposal_status',{proposalId:stale.id})).data;assert.ok(['failed','conflict','cancelled','rejected'].includes(staleStatus.status),staleStatus);assert.equal(writes,beforeStale);assert.deepEqual(f.raw,rawStale)
  receipt.tested.push('stale approval cannot overwrite newer manual edit')
  await bridge.configure({enabled:true,auto:true});const a=await read();const beforeAuto=writes;const auto=await done((await proposal([make(alias,chatValues)],'auto',a.revision)).data)
  assert.equal(auto.status,'applied');assert.equal(writes,beforeAuto+1);assert.deepEqual(f.rows,nativeBefore)
  assert.equal((await read()).chats.find(c=>c.id==='x2')?.alias??(await read()).chats.find(c=>c.id==='x2')?.displayName,'Plugin alias')
  receipt.tested.push('automatic authorization applies exactly one write')
  receipt.finalWrites=writes;save();console.log(JSON.stringify(receipt.tested))
 }
} catch(e){receipt.failure=String(e.stack||e);save();throw e} finally{if(proc){proc.stdin.end();proc.kill()}bridge.close()}
