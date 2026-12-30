import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtempSync,existsSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createConnection} from 'node:net'
import {makeBridge} from '../src/bridge-server.ts'
import {makeApi} from '../src/worker.ts'
import {fixture} from './fixture.mjs'
import transport from '../mcp/transport.cjs'

const wait=async(fn:any)=>{for(let i=0;i<200;i++){const x=await fn();if(x)return x;await new Promise(r=>setTimeout(r,15))}throw Error('timeout')}
const setup=()=>{const f=fixture(),directory=mkdtempSync(join(tmpdir(),'orca-bridge-fixture-')),descriptorFile=join(directory,'endpoint.json');let writes=0;const set=f.storage.set;f.storage.set=async(k:any,v:any)=>{writes++;return set(k,v)};const a=makeApi(f.storage,f.run);const b=makeBridge(a,{directory});const call=(method:string,args:any={})=>transport.callBridge({method,args},{descriptorFile,timeoutMs:4000});return {f,a,b,call,descriptorFile,writes:()=>writes}}
const done=(call:any,p:any)=>wait(async()=>{const r=await call('proposal_status',{proposalId:p.proposalId});const x=r.result;return x&&x.status!=='preparing'&&(x.status!=='pending'||!x.inFlight)?x:null})

test('real named pipe + worker manual proposal approval, undo, cancellation, token rotation and exact scope',async()=>{const {a,b,call,writes,descriptorFile}=setup();try{assert.equal((await b.info()).enabled,false);assert.equal(existsSync(descriptorFile),false);await b.configure({enabled:true,auto:false});assert.equal((await b.info()).connected,true);const d=JSON.parse(readFileSync(descriptorFile,'utf8'));assert.match(d.token,/^[a-f0-9]{64}$/);assert.equal((await call('read_groups')).ok,true);const s=(await call('read_groups',{bot:'A'})).result;assert.equal(s.bot.id,'A');assert.equal((await call('read_groups',{bot:'R'})).ok,false)
 const args={bot:'A',revision:s.revision,requestId:'once',operations:[{op:'createGroup',name:'New',ref:'new:a'},{op:'moveChats',chats:['x2'],group:'new:a'}]};const queued=(await call('propose_changes',args)).result;const p=await done(call,queued);assert.equal(p.status,'pending');assert.equal(writes(),0);assert.equal((await call('propose_changes',args)).result.id,p.id);assert.equal((await call('propose_changes',{...args,operations:[{op:'hideChats',chats:['x2']}]})).ok,false);await assert.rejects(b.approve({id:p.id,digest:'bad'}));assert.equal(writes(),0)
 const r=await b.approve({id:p.id,digest:p.digest});assert.equal(r.status,'applied');assert.equal(writes(),1);assert.equal((await call('proposal_status',{proposalId:p.id})).result.status,'applied');assert.equal((await call('propose_changes',args)).result.id,p.id);assert.equal(writes(),1)
 assert.equal((await b.undo({id:p.id,digest:p.digest})).status,'undone');assert.equal(writes(),2);const q=(await call('propose_changes',{...args,revision:(await a.bridgeSnapshot({bot:'A'})).revision,requestId:'cancel'})).result;const ready=await done(call,q);assert.equal((await call('cancel_proposal',{proposalId:ready.id})).result.status,'cancelled');await assert.rejects(b.approve({id:ready.id,digest:ready.digest}));assert.equal(writes(),2);
 await b.configure({enabled:false,auto:false});assert.equal(existsSync(descriptorFile),false);assert.equal((await call('read_groups')).ok,false);await b.configure({enabled:true,auto:false});const nd=JSON.parse(readFileSync(descriptorFile,'utf8'));assert.notEqual(d.token,nd.token);assert.notEqual(d.pipe,nd.pipe);
 const wrong=await new Promise<string>((res,rej)=>{const so=createConnection(nd.pipe);let buf='';so.on('connect',()=>so.write(JSON.stringify({v:1,token:d.token,method:'read_groups',args:{}})+'\n'));so.on('data',x=>buf+=x);so.on('end',()=>res(buf));so.on('error',rej)});assert.equal(JSON.parse(wrong).ok,false);assert.ok(!wrong.includes(d.token));assert.equal((await call('proposal_status',{proposalId:p.id})).ok,false)
 }finally{b.close()}})
test('automatic commit is one write; clear authority during a blocked final native lookup prevents write',async()=>{const f=fixture(),directory=mkdtempSync(join(tmpdir(),'orca-bridge-race-')),descriptorFile=join(directory,'endpoint.json');let writes=0,block=false,blocked=false,release=()=>{};const set=f.storage.set;f.storage.set=async(k:any,v:any)=>{writes++;return set(k,v)};let count=0;const run=async(args:any)=>{if(block&&args[1]==='chats'&&++count===2){blocked=true;await new Promise<void>(r=>release=r)}return f.run(args)};const a=makeApi(f.storage,run),b=makeBridge(a,{directory});const call=(method:string,args:any={})=>transport.callBridge({method,args},{descriptorFile,timeoutMs:4000});try{
 await b.configure({enabled:true,auto:true});const s=(await call('read_groups',{bot:'A'})).result;const args={bot:'A',revision:s.revision,requestId:'auto',operations:[{op:'hideChats',chats:['x2']}]};const q=(await call('propose_changes',args)).result;const p=await wait(async()=>{const v=(await call('proposal_status',{proposalId:q.id})).result;return v?.status==='applied'?v:null});assert.equal(p.status,'applied');assert.equal(writes,1);assert.equal((await call('propose_changes',args)).result.status,'applied');assert.equal(writes,1)
 const s2=(await call('read_groups',{bot:'A'})).result;block=true;count=0;const q2=(await call('propose_changes',{...args,revision:s2.revision,requestId:'race',operations:[{op:'hideChats',chats:['x3']}]})).result;await wait(()=>blocked);await b.configure({enabled:true,auto:false});release();await new Promise(r=>setTimeout(r,100));assert.equal(writes,1);const view=await a.bridgeSnapshot({bot:'A'});assert.equal(view.chats.find(c=>c.id==='x3')!.hidden,false);assert.equal((await b.info()).proposals.find(p=>p.id===q2.id)?.status,'cancelled');assert.equal((await call('proposal_status',{proposalId:q2.id})).ok,false)
 }finally{release();b.close()}})


test('exact approved manifest stdio → real pipe → real worker transaction',async()=>{
 const f=fixture(),home=mkdtempSync(join(tmpdir(),'orca-mcp-e2e-')),directory=join(home,'AppData','Local','OrcaSessionGroupsBridge','v1'),a=makeApi(f.storage,f.run),b=makeBridge(a,{directory});try{
 await b.configure({enabled:true,auto:false});assert.equal((await b.info()).connected,true)
 const {spawn}=await import('node:child_process'),mf=JSON.parse(readFileSync(new URL('../orca-plugin.json',import.meta.url),'utf8')),m=mf.contributes.mcpServers[0],p=spawn(m.command,m.args,{env:{...process.env,USERPROFILE:home,HOME:home},windowsHide:true});let buf='',messages:any[]=[];p.stdout.on('data',c=>{buf+=c.toString();let i;while((i=buf.indexOf('\n'))>=0){messages.push(JSON.parse(buf.slice(0,i)));buf=buf.slice(i+1)}});const ask=async(id:number,method:string,params?:any)=>{p.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,...(params?{params}:{})})+'\n');return wait(()=>{const i=messages.findIndex(m=>m.id===id);return i<0?null:messages.splice(i,1)[0]})};try{
 assert.ok((await ask(1,'initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'fixture',version:'1'}})).result);p.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');assert.equal((await ask(2,'tools/list')).result.tools.length,4)
 const tool=async(i:number,name:string,args:any)=>{const v=await ask(i,'tools/call',{name,arguments:args});return JSON.parse(v.result.content[0].text)}
 const s=await tool(3,'read_groups',{bot:'A'});assert.equal(s.bot.id,'A');const q=await tool(4,'propose_changes',{bot:'A',requestId:'exact-manifest',revision:s.revision,operations:[{op:'hideChats',chats:['x2']}]});assert.ok(q.proposalId)
 const r=await wait(async()=>{const x=(await b.info()).proposals.find(x=>x.id===q.proposalId);return x?.status==='pending'?x:null});assert.equal((await a.bridgeSnapshot({bot:'A'})).chats.find(c=>c.id==='x2')!.hidden,false)
 assert.equal((await b.approve({id:r.id,digest:r.digest})).status,'applied');assert.equal((await tool(5,'proposal_status',{proposalId:r.id})).status,'applied');assert.equal((await a.bridgeSnapshot({bot:'A'})).chats.find(c=>c.id==='x2')!.hidden,true)
 }finally{p.stdin.end();p.kill()}
 }finally{b.close()}
})

