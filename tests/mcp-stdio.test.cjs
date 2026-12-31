
'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net'),{randomBytes}=require('node:crypto'),{spawn}=require('node:child_process');
const script=path.resolve(__dirname,'../mcp/stdio.cjs');
const pipePrefix='\\\\.\\pipe\\orca-session-groups-';
const MAX=1024*1024;
async function fixture(t, handler){
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'orca-groups-stdio-test-'));
 const pipe=pipePrefix+randomBytes(16).toString('hex'),token=randomBytes(32).toString('hex');
 const file=path.join(home,'AppData','Local','OrcaSessionGroupsBridge','v1','endpoint.json');
 fs.mkdirSync(path.dirname(file),{recursive:true});
 const desc={v:1,pipe,token,expiresAt:Date.now()+120000};
 fs.writeFileSync(file,JSON.stringify(desc));
 let calls=[];
 const sockets=new Set();
 const server=net.createServer(s=>{sockets.add(s);s.on('close',()=>sockets.delete(s));s.on('error',()=>{});let buf='';s.on('data',ch=>{buf+=ch.toString('utf8');if(!buf.includes('\n'))return;let r=JSON.parse(buf.split('\n')[0]);calls.push(r);handler?.(s,r,token);if(!handler)s.end(JSON.stringify({ok:true,result:{method:r.method,revision:7}})+'\n')})});
 await new Promise((res,rej)=>{server.once('error',rej);server.listen(pipe,res)});
 t.after(async()=>{for(const s of sockets)s.destroy();await new Promise(res=>server.close(res));fs.rmSync(home,{recursive:true,force:true})});
 return {home,file,desc,calls};
}
function child(t,home){
 const c=spawn(process.execPath,[script],{env:{...process.env,USERPROFILE:home,HOME:home},stdio:['pipe','pipe','pipe'],windowsHide:true});
 let buf='',err='',messages=[],wake=[];
 c.stderr.on('data',x=>err+=x.toString());c.stdout.on('data',x=>{buf+=x.toString();let i;while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i);buf=buf.slice(i+1);try{messages.push(JSON.parse(line));}catch(e){messages.push({parseError:line})}for(const f of wake.splice(0))f()}});
 t.after(()=>{c.stdin.end();c.kill()});
 function send(o){c.stdin.write(typeof o==='string'?o+'\n':JSON.stringify(o)+'\n')}
 async function next(){const end=Date.now()+15000;while(!messages.length){const remaining=end-Date.now();if(remaining<=0||c.exitCode!==null)throw Error('no response; exit='+c.exitCode+' stderr='+err);await new Promise((resolve,reject)=>{let tm=setTimeout(()=>{const j=wake.indexOf(w);if(j>=0)wake.splice(j,1);reject(Error('timeout; stderr='+err))},remaining);let w=()=>{clearTimeout(tm);resolve()};wake.push(w)})}return messages.shift()}
 return {send,next,messages,get stderr(){return err}};
}
async function init(c){c.send({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'fixture',version:'1'}}});const r=await c.next();a.equal(r.id,1);a.equal(r.result.protocolVersion,'2025-06-18');c.send({jsonrpc:'2.0',method:'notifications/initialized'});return r}
test('real stdio initialize/list/call: bridge RPC, bounded schema, no credentials or approval features',async t=>{
 const f=await fixture(t),c=child(t,f.home);await init(c);
 c.send({jsonrpc:'2.0',id:2,method:'tools/list'});let l=await c.next();a.equal(l.id,2);a.deepEqual(l.result.tools.map(x=>x.name),['read_groups','propose_changes','proposal_status','cancel_proposal']);
 a.equal(l.result.tools[1].inputSchema.additionalProperties,false);
 c.send({jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'read_groups',arguments:{}}});const r=await c.next();a.equal(r.id,3);a.equal(r.result.isError,false);a.equal(JSON.parse(r.result.content[0].text).revision,7);
 a.equal(f.calls.length,1);a.deepEqual(f.calls[0],{v:1,token:f.desc.token,method:'read_groups',args:{}});a.ok(!JSON.stringify(r).includes(f.desc.token));a.equal(c.stderr,'');
 c.send({jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'read_groups',arguments:{approve:true}}});const bad=await c.next();a.equal(bad.result.isError,true);a.equal(f.calls.length,1);
 c.send({jsonrpc:'2.0',id:5,method:'tools/call',params:{name:'propose_changes',arguments:{bot:'bot-a',revision:7,requestId:'test-req',operations:[{op:'createGroup',name:'Group',ref:'new:g'},{op:'moveChats',group:'new:g',chats:['id1']},{op:'appearance',patch:{theme:'dark',scene:'night',avatar:{default:''}}}]}}});a.equal((await c.next()).result.isError,false);a.equal(f.calls[1].method,'propose_changes');
 c.send({jsonrpc:'2.0',id:6,method:'tools/call',params:{name:'propose_changes',arguments:{bot:'bot-a',revision:7,requestId:'bad',operations:[{op:'appearance',patch:{avatar:{default:'C:\\secret.png'}}}]}}});a.equal((await c.next()).result.isError,true);a.equal(f.calls.length,2);
});
test('real stdio rejects parse, unknown methods and overlong line then recovers ping',async t=>{
 const f=await fixture(t),c=child(t,f.home);await init(c);
 c.send('{');a.equal((await c.next()).error.code,-32700);
 c.send({jsonrpc:'2.0',id:2,method:'unknown_method'});a.equal((await c.next()).error.code,-32601);
 c.send('x'.repeat(MAX+32));a.equal((await c.next()).error.code,-32700);
 c.send({jsonrpc:'2.0',id:3,method:'ping'});a.deepEqual(await c.next(),{jsonrpc:'2.0',id:3,result:{}});a.equal(f.calls.length,0);
});
test('descriptor expired or bad pipe fails closed without sending',async t=>{
 const f=await fixture(t),c=child(t,f.home);await init(c);
 fs.writeFileSync(f.file,JSON.stringify({...f.desc,expiresAt:Date.now()-100}));
 c.send({jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'read_groups',arguments:{}}});let r=await c.next();a.equal(r.result.isError,true);a.equal(JSON.parse(r.result.content[0].text).error.code,'NOT_CONNECTED');
 fs.writeFileSync(f.file,JSON.stringify({...f.desc,pipe:'\\\\remote\\pipe\\other'}));
 c.send({jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'read_groups',arguments:{}}});a.equal(JSON.parse((await c.next()).result.content[0].text).error.code,'NOT_CONNECTED');a.equal(f.calls.length,0);
});
test('transport propagates denial safely, limits and timeout',async t=>{
 const {callBridge}=require('../mcp/transport.cjs');
 const f=await fixture(t,(s,r,token)=>{if(r.method==='read_groups')s.end(JSON.stringify({ok:false,error:{code:'UNAUTHORIZED',message:'denied '+token}})+'\n');else if(r.method==='proposal_status')s.end('a'.repeat(MAX+1)+'\n')});
 let r=await callBridge({method:'read_groups',args:{}},{descriptorFile:f.file,timeoutMs:500});a.equal(r.ok,false);a.equal(r.error.code,'UNAUTHORIZED');a.ok(!JSON.stringify(r).includes(f.desc.token));
 r=await callBridge({method:'proposal_status',args:{proposalId:'p'}},{descriptorFile:f.file,timeoutMs:500});a.equal(r.ok,false);
 r=await callBridge({method:'cancel_proposal',args:{proposalId:'p'}},{descriptorFile:f.file,timeoutMs:100});a.equal(r.ok,false);a.equal(f.calls.length,3);
});



test('backpressure is bounded: excess valid request gets busy promptly while prior request is pending',async t=>{
 const {PassThrough}=require('node:stream'),{start}=require('../mcp/stdio.cjs');const input=new PassThrough,output=new PassThrough;
 const replies=[];let buf='',resolveFirst,callCount=0;output.on('data',x=>{buf+=x;let i;while((i=buf.indexOf('\n'))>=0){replies.push(JSON.parse(buf.slice(0,i)));buf=buf.slice(i+1)}});t.after(()=>input.destroy());
 start(input,output,()=>{callCount++;return new Promise(resolve=>{if(!resolveFirst)resolveFirst=resolve})});
 input.write(JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2099-01-01',capabilities:{},clientInfo:{name:'fixture',version:'1'}}})+'\n');
 await new Promise(setImmediate);a.equal(replies[0].result.protocolVersion,'2025-06-18');
 for(let i=0;i<40;i++)input.write(JSON.stringify({jsonrpc:'2.0',id:100+i,method:'tools/call',params:{name:'read_groups',arguments:{}}})+'\n');
 await new Promise(setImmediate);a.equal(callCount,1);a.ok(replies.some(r=>r.id>=100&&r.error?.code===-32000),'later calls should receive explicit busy before first resolves');
 resolveFirst({ok:true,result:{revision:7}});
});



test('all seven scoped controls are advertised and validated before bridge RPC', async t => {
 const f=await fixture(t), c=child(t,f.home); const initReply=await init(c);
 a.equal(initReply.result.serverInfo.version,'0.5.0');
 c.send({jsonrpc:'2.0',id:2,method:'tools/list'}); const list=await c.next();
 const variants=list.result.tools.find(t=>t.name==='propose_changes').inputSchema.properties.operations.items.oneOf;
 const names=variants.flatMap(x=>x.properties.op.const?[x.properties.op.const]:x.properties.op.enum);
 const all=[
  {op:'renameGroup',group:'new:g',name:'Updated'},
  {op:'removeGroup',group:'new:g'},
  {op:'setGroupColor',group:'other',color:'#aAbBcC'},
  {op:'setGroupPinned',group:'other',pinned:true},
  {op:'setChatAlias',chat:'chat1',alias:null},
  {op:'setChatColor',chat:'chat1',color:null},
  {op:'setChatPinned',chat:'chat1',pinned:false}
 ];
 for(const op of all)a(names.includes(op.op));
 const send=(id,operations)=>c.send({jsonrpc:'2.0',id,method:'tools/call',params:{name:'propose_changes',arguments:{bot:'a',revision:7,requestId:'req'+id,operations}}});
 send(3,[{op:'createGroup',name:'Group',ref:'new:g'},...all]);
 a.equal((await c.next()).result.isError,false); a.equal(f.calls.length,1);
 const bad=[
  {op:'renameGroup',group:'new:forward',name:'bad'},
  {op:'setGroupPinned',group:'real',pinned:'true'},
  {op:'setGroupColor',group:'real',color:null},
  {op:'setChatAlias',chat:'chat1',alias:'x'.repeat(61)},
  {op:'setChatAlias',chat:'chat1',alias:'   '},
  {op:'setChatAlias',chat:'chat1',alias:'good',force:true},
  {op:'setChatColor',chat:'chat1',color:'#123'},
  {op:'setChatPinned',chat:'chat1',pinned:1},
  {op:'removeGroup',group:'real',bot:'other'},
  {op:'deleteChat',chat:'chat1'}
 ];
 for(let i=0;i<bad.length;i++){
  send(4+i,[{op:'createGroup',name:'ok',ref:'new:g'},bad[i]]);
  a.equal((await c.next()).result.isError,true);a.equal(f.calls.length,1);
 }
})
