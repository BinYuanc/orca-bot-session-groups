'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),net=require('node:net');
const MAX_BYTES=1024*1024, MAX_DESCRIPTOR=1024, methods=Object.freeze(['read_groups','propose_changes','proposal_status','cancel_proposal']);
const pipePrefix='\\\\.\\pipe\\orca-session-groups-';
const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(x,k));
const error=(code,message)=>({ok:false,error:{code,message}});
const unavailable=()=>error('NOT_CONNECTED','打开 Orca 会话分组面板并启用授权连接后再试；本次操作未确认。');
const descriptorPath=(baseHome=os.homedir())=>path.join(baseHome,'AppData','Local','OrcaSessionGroupsBridge','v1','endpoint.json');
function descValid(d){
 return exact(d,['v','pipe','token','expiresAt'])&&d.v===1&&typeof d.pipe==='string'&&d.pipe.startsWith(pipePrefix)&&/^[a-f0-9]{32}$/.test(d.pipe.slice(pipePrefix.length))&&typeof d.token==='string'&&/^[a-f0-9]{64}$/.test(d.token)&&Number.isSafeInteger(d.expiresAt)&&d.expiresAt>Date.now();
}
async function readDescriptor(file){
 let fd;
 try{
  // Check the actual file and its resolved path, reject link/junction indirection.
  const original=await fs.lstat(file);
  if(!original.isFile()||original.isSymbolicLink()||original.size>MAX_DESCRIPTOR)return null;
  const actual=require('node:fs').realpathSync(file),simplify=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
  if(simplify(actual)!==simplify(file))return null;
  fd=await fs.open(file,'r');
  const stat=await fd.stat();
  if(!stat.isFile()||stat.size>MAX_DESCRIPTOR||stat.dev!==original.dev||stat.ino!==original.ino)return null;
  const bytes=Buffer.alloc(MAX_DESCRIPTOR+1),{bytesRead}=await fd.read(bytes,0,bytes.length,0);
  if(bytesRead>MAX_DESCRIPTOR)return null;
  const d=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,bytesRead)));
  return descValid(d)?d:null;
 }catch{return null}finally{if(fd)await fd.close().catch(()=>{})}
}
function scrub(s,token){return s.split(token).join('[redacted]')}
function decodeResponse(line,token){
 try{
  const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(line));
  if(exact(value,['ok','result'])&&value.ok===true&&object(value.result))
   return {ok:true,result:JSON.parse(scrub(JSON.stringify(value.result),token))};
  if(exact(value,['ok','error'])&&value.ok===false&&exact(value.error,['code','message'])&&typeof value.error.code==='string'&&typeof value.error.message==='string')
   return error(/^[A-Z_a-z0-9-]{1,60}$/.test(value.error.code)&&value.error.code!==token?value.error.code:'BRIDGE_ERROR',scrub(value.error.message,token).slice(0,500));
 }catch{}
 return error('INVALID_RESPONSE','插件返回了无效响应；本次操作未确认。');
}
function connectAndRequest(d,req,remaining){
 return new Promise(resolve=>{
  let sock,timer,settled=false,chunks=[],size=0;
  const finish=response=>{if(settled)return;settled=true;clearTimeout(timer);if(sock)sock.destroy();resolve(response)};
  try{
   sock=net.createConnection(d.pipe);
   timer=setTimeout(()=>finish(error('TIMEOUT','插件没有及时响应，操作结果未确认；请查看面板或请求状态，不要自动重复提交。')),remaining);
   sock.on('error',()=>finish(unavailable()));
   sock.on('end',()=>finish(error('INVALID_RESPONSE','插件连接已结束，未收到完整响应；本次操作未确认。')));
   sock.on('close',()=>finish(error('INVALID_RESPONSE','插件连接已关闭，未收到完整响应；本次操作未确认。')));
   sock.on('connect',()=>{
    if(d.expiresAt<=Date.now()){finish(unavailable());return}
    sock.write(JSON.stringify({v:1,token:d.token,method:req.method,args:req.args})+'\n');
   });
   sock.on('data',chunk=>{
    if(settled)return;
    const newline=chunk.indexOf(10),part=newline<0?chunk:chunk.subarray(0,newline);
    size+=part.length;
    if(size>MAX_BYTES){finish(error('RESPONSE_TOO_LARGE','插件回复过大，未接受；本次操作未确认。'));return}
    chunks.push(part);
    if(newline>=0){
     if(chunk.subarray(newline+1).some(byte=>byte!==10&&byte!==13&&byte!==32&&byte!==9)){
      finish(error('INVALID_RESPONSE','插件返回多条响应；本次操作未确认。'));return;
     }
     finish(decodeResponse(Buffer.concat(chunks,size),d.token))
    }
   });
  }catch{finish(unavailable())}
 });
}
// descriptorFile and timeoutMs are internal/test-only overrides, never arguments of MCP tools/CLI.
async function callBridge(req,{descriptorFile=descriptorPath(),timeoutMs=20000}={}){
 if(!exact(req,['method','args'])||!methods.includes(req.method)||!object(req.args))return error('INVALID_ARGUMENTS','请求不符合允许的插件工具。');
 let timer;const timeout=Number.isFinite(timeoutMs)?Math.max(1,Math.min(20000,timeoutMs)):20000,end=Date.now()+timeout;
 try{
  const d=await Promise.race([readDescriptor(descriptorFile),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),timeout)})]);
  clearTimeout(timer);
  if(!d)return unavailable();
  if(Buffer.byteLength(JSON.stringify({v:1,token:d.token,method:req.method,args:req.args}))+1>MAX_BYTES)return error('INVALID_ARGUMENTS','请求超出大小限制。');
  const remaining=end-Date.now();if(remaining<=0)return unavailable();
  return await connectAndRequest(d,req,remaining);
 }catch{return unavailable()}finally{clearTimeout(timer)}
}
module.exports={MAX_BYTES,MAX_DESCRIPTOR,METHODS:methods,descriptorPath,callBridge};



