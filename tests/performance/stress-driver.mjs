import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
const [root,botsArg,rowsArg]=process.argv.slice(2),N=Number(botsArg),M=Number(rowsArg)
const {makeApi}=await import(pathToFileURL(path.join(root,'src/worker.ts')))
const now=Date.now(),bots=Array.from({length:N},(_,i)=>({id:'bot'+i,name:'Bot '+String(i+1).padStart(2,'0')}))
const rows=Object.fromEntries(bots.map((b,i)=>[b.name,[{id:'b'+i+'-home',title:'Home',home:true,lastActivityAt:now},...Array.from({length:M},(_,j)=>({id:'b'+i+'-c'+String(j).padStart(4,'0'),title:'Session '+String(j+1).padStart(4,'0')+' / '+b.name,lastActivityAt:now-j*60000}))]]))
const agents=bots.flatMap((b,i)=>[0,1,2].map((j)=>({kind:'chat',orcaSessionId:rows[b.name][j+1].id,state:j===0?'working':'done',mainAgentState:j===0?'working':'done',updatedAt:now})))
const items=Object.fromEntries(bots.map((b,i)=>[b.name,[{uid:'wait-'+i,status:'needs_you',chat:{id:rows[b.name][2].id},snoozedUntil:null,closedAt:null}]]))
const data=new Map(),calls={},rpcCalls={},events=[],opens=[]
let slow=false,active=0,maxActive=0
const count=(o,k)=>o[k]=(o[k]||0)+1
const store={get:async k=>structuredClone(data.get(k)??null),set:async(k,v)=>{data.set(k,structuredClone(v))}}
const run=async a=>{const k=a.slice(0,2).join(' ');count(calls,k);active++;maxActive=Math.max(maxActive,active);try{
 await new Promise(r=>setTimeout(r,slow&&a[0]==='agent'?750:slow&&a[1]==='item'?100:8))
 if(a[0]==='agent')return {agents,truncated:false}
 if(a[0]==='plugin')return {opened:true}
 if(a[1]==='list')return {bots}
 if(a[2]==='open'){opens.push([...a]);return {opened:true}}
 if(a[1]==='chats')return {chats:structuredClone(rows[a.at(-1)]||[])}
 if(a[1]==='item'){const n=a[a.indexOf('--bot')+1];return {botId:bots.find(b=>b.name===n).id,items:items[n],counts:{needs_you:items[n].length}}}
 throw Error('Unexpected synthetic CLI: '+a.join(' '))
 }finally{active--}}
const api=makeApi(store,run)
await api.bots()
const v=await api.view({bot:'bot0'})
let s=await api.change({bot:'bot0',rev:v.state.rev,op:'create',name:'Large group'})
const g=s.groups[0].id
for(let offset=0;offset<M;offset+=500)s=await api.change({bot:'bot0',rev:s.rev,op:'batchMove',group:g,chats:rows[bots[0].name].slice(1+offset,1+Math.min(M,offset+500)).map(c=>c.id)})
await api.saveSettings({basePreferences:v.prefs,preferences:{...v.prefs,chatSort:'manual',groupSort:'manual',selectedPetId:'white-goose'}})
for(const k of Object.keys(calls))delete calls[k]
const html=readFileSync(path.join(root,'panel/index.html'),'utf8').replace('<script>',`<script>window.orca={plugin:{request:async(n,p={})=>{const r=await fetch('/rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:n.slice(7),p})});const j=await r.json();if(!j.ok)throw Error(j.error);return j.data}}};</script><script>`)
const server=createServer(async(req,res)=>{
 const send=(data,code=200)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
 if(req.headers.host!=='127.0.0.1:'+server.address().port){send({ok:false,error:'loopback required'},403);return}
 if(req.method==='GET'&&req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(html);return}
 if(req.method==='GET'&&req.url==='/stats'){send({calls,rpcCalls,active,maxActive,opens,events:events.slice(-50),stateBytes:Buffer.byteLength(JSON.stringify([...data])),heap:process.memoryUsage()});return}
 if(req.method!=='POST'||req.url!=='/rpc'){send({ok:false,error:'invalid endpoint'},404);return}
 try{let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>2e6)throw Error('fixture request too large')}const {name,p}=JSON.parse(raw)
 if(name==='fixtureSlow'){slow=!!p.active;send({ok:true});return}
 if(name==='fixtureCycle'){const i=Number(p.bot),bot=bots[i];if(!bot||!Number.isInteger(i))throw Error('invalid fixture bot');items[bot.name]=p.clear?[]:[{uid:'wait-'+i+'-'+String(p.episode),status:'needs_you',chat:{id:rows[bot.name][2].id},snoozedUntil:null,closedAt:null}];send({ok:true});return}

 if(name==='fixtureNativeChange'){
  const bot=bots[Number(p.bot||0)];if(!bot)throw Error('invalid fixture bot');
  if(p.add)rows[bot.name].push({id:p.add,title:'New native session',lastActivityAt:Date.now()});
  if(p.remove)rows[bot.name]=rows[bot.name].filter(c=>c.id!==p.remove);
  if(p.touch){const c=rows[bot.name].find(c=>c.id===p.touch);if(c)c.lastActivityAt=Date.now()}
  if(p.finish){for(const a of agents){a.state='done';a.mainAgentState='done';a.updatedAt=Date.now()}for(const b of bots)items[b.name]=[]}
  if(p.working){const a=agents.find(a=>a.orcaSessionId===p.working);if(a){a.state='working';a.mainAgentState='working';a.updatedAt=Date.now()}}
  send({ok:true});return
 }
 if(name==='fixtureState'){send({ok:true,data:{group:g,rows:M,bots:N}});return}
 if(!Object.hasOwn(api,name)||typeof api[name]!=='function')throw Error('Unknown worker API '+name)
 count(rpcCalls,name);const start=performance.now();const result=await api[name](p);events.push({name,ms:performance.now()-start,bot:p?.bot});send({ok:true,data:result})
 }catch(error){send({ok:false,error:String(error.message||error)})}
})
server.listen(0,'127.0.0.1',()=>console.log('READY '+server.address().port))
