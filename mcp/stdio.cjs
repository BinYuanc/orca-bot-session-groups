'use strict';
const {MAX_BYTES,callBridge}=require('./transport.cjs');
const supportedVersions=['2024-11-05','2025-03-26','2025-06-18','2025-11-25'];
const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const keys=(x,required=[],optional=[])=>object(x)&&required.every(k=>Object.prototype.hasOwnProperty.call(x,k))&&Object.keys(x).every(k=>required.includes(k)||optional.includes(k));
const id=x=>typeof x==='string'&&x.length>=1&&x.length<=512&&!/[\x00-\x1f\x7f]/.test(x)&&!x.startsWith('-');
const utf=(x,n)=>typeof x==='string'&&x.trim().length>0&&[...x.trim()].length<=n&&!/[\x00-\x1f\x7f]/.test(x);
const color=x=>typeof x==='string'&&(['auto','none','gray','0','1','2','3','4','5'].includes(x)||/^#[0-9a-fA-F]{6}$/.test(x));
const localRef=x=>id(x)&&/^new:[A-Za-z0-9_-]{1,60}$/.test(x);
const ids=x=>Array.isArray(x)&&x.length>=1&&x.length<=500&&x.every(id)&&new Set(x).size===x.length;
const png=x=>typeof x==='string'&&(x===''||(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(x)&&x.length<=22+Math.ceil(24*1024/3)*4+2));
const themes=['system','light','dark'],scenes=['auto','sunrise','day','dusk','night'],avatarKeys=['default','busy','waiting','sleep'];
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function validAppearance(x){
 return keys(x,[],['title','theme','scene','avatar'])&&Object.keys(x).length>0&&(!own(x,'title')||utf(x.title,18))&&(!own(x,'theme')||themes.includes(x.theme))&&(!own(x,'scene')||scenes.includes(x.scene))&&(!own(x,'avatar')||(keys(x.avatar,[],avatarKeys)&&Object.keys(x.avatar).length>0&&Object.values(x.avatar).every(png)));
}
function validOp(o){
 if(!object(o))return false;
 switch(o.op){
  case 'createGroup':return keys(o,['op','name'],['ref'])&&utf(o.name,60)&&(!own(o,'ref')||localRef(o.ref));
  case 'moveChats':return keys(o,['op','chats','group'])&&ids(o.chats)&&(o.group===null||id(o.group));
  case 'hideChats':case 'restoreChats':return keys(o,['op','chats'])&&ids(o.chats);
  case 'renameGroup':return keys(o,['op','group','name'])&&id(o.group)&&utf(o.name,60)&&o.name.trim().length<=60;
  case 'removeGroup':return keys(o,['op','group'])&&id(o.group);
  case 'setGroupColor':return keys(o,['op','group','color'])&&id(o.group)&&color(o.color);
  case 'setGroupPinned':return keys(o,['op','group','pinned'])&&id(o.group)&&typeof o.pinned==='boolean';
  case 'setChatAlias':return keys(o,['op','chat','alias'])&&id(o.chat)&&(o.alias===null||utf(o.alias,60)&&o.alias.trim().length<=60);
  case 'setChatColor':return keys(o,['op','chat','color'])&&id(o.chat)&&(o.color===null||color(o.color));
  case 'setChatPinned':return keys(o,['op','chat','pinned'])&&id(o.chat)&&typeof o.pinned==='boolean';
  case 'appearance':return keys(o,['op','patch'])&&validAppearance(o.patch);
  default:return false;
 }
}
function validOperations(ops){
 if(!Array.isArray(ops)||ops.length<1||ops.length>50)return false;
 const refs=new Set();
 for(const o of ops){
  if(!validOp(o))return false;
  if(o.op==='createGroup'&&own(o,'ref')){if(refs.has(o.ref))return false;refs.add(o.ref)}
  if(typeof o.group==='string'&&o.group.startsWith('new:')&&!refs.has(o.group))return false;
 }
 return true;
}
const str={type:'string',minLength:1,maxLength:512};
const idList={type:'array',minItems:1,maxItems:500,uniqueItems:true,items:str};
const obj=(required,properties,extra={})=>({type:'object',additionalProperties:false,required,properties,...extra});
const avatarValue={type:'string',maxLength:32800,description:'空字符串清除该表情；否则 64×64 PNG data URL（不是文件路径或外链）。插件验证实际 PNG 字节与容量。'};
const appearance=obj([],{
 title:{type:'string',minLength:1,maxLength:18},
 theme:{type:'string',enum:themes},
 scene:{type:'string',enum:scenes},
 avatar:obj([],Object.fromEntries(avatarKeys.map(k=>[k,avatarValue])),{minProperties:1})
},{minProperties:1});
const groupTarget={...str,description:'真实分组 ID 或同一提案中前面 createGroup 的 ref。'};
const colorValue={type:'string',anyOf:[{enum:['auto','none','gray','0','1','2','3','4','5']},{pattern:'^#[0-9a-fA-F]{6}$'}]};
const operations={type:'array',minItems:1,maxItems:50,items:{oneOf:[
 obj(['op','name'],{op:{const:'createGroup'},name:{type:'string',minLength:1,maxLength:60},ref:{type:'string',pattern:'^new:[A-Za-z0-9_-]{1,60}$'}}),
 obj(['op','chats','group'],{op:{const:'moveChats'},chats:idList,group:{anyOf:[str,{type:'null'}],description:'真实分组 ID、此前 createGroup 的 ref，或 null 表示未分组。'}}),
 obj(['op','chats'],{op:{enum:['hideChats','restoreChats']},chats:idList}),
 obj(['op','group','name'],{op:{const:'renameGroup'},group:groupTarget,name:{type:'string',minLength:1,maxLength:60}}),
 obj(['op','group'],{op:{const:'removeGroup'},group:groupTarget}, {description:'解散分组，保留所有会话及隐藏状态，移至未分组。'}),
 obj(['op','group','color'],{op:{const:'setGroupColor'},group:groupTarget,color:colorValue}),
 obj(['op','group','pinned'],{op:{const:'setGroupPinned'},group:groupTarget,pinned:{type:'boolean'}}),
 obj(['op','chat','alias'],{op:{const:'setChatAlias'},chat:str,alias:{anyOf:[{type:'string',minLength:1,maxLength:60},{type:'null'}],description:'只修改插件内显示名，不改变 Orca 原始会话标题；null 恢复原名。'}}),
 obj(['op','chat','color'],{op:{const:'setChatColor'},chat:str,color:{anyOf:[colorValue,{type:'null'}],description:'会话独立颜色；null 恢复继承分组颜色。'}}),
 obj(['op','chat','pinned'],{op:{const:'setChatPinned'},chat:str,pinned:{type:'boolean',description:'仅在所属分组内置顶；false 取消。'}}),
 obj(['op','patch'],{op:{const:'appearance'},patch:appearance})
]}};
const tools=[
 {name:'read_groups',description:'读取已授权的本机 Bot 最小分组和会话元数据（不含聊天正文）。不传 bot 仅列确认的 Bot 和全局外观；传真实 Bot ID 才读取该 Bot 分组、会话以及 revision。必须先读取，不猜测 ID。title 是原始标题；displayTitle 是插件显示名，alias/color/pinned 仅为插件配置。',inputSchema:obj([],{bot:str}),annotations:{readOnlyHint:true,openWorldHint:false}},
 {name:'propose_changes',description:'提出一个 Bot 的整理或全局外观修改。使用 read_groups 得到的精确 Bot ID、revision 和唯一 requestId；最多 50 条，失败不自动重试，禁止跨 Bot。返回 proposalId 与状态（preparing/pending 等不代表已修改）；用 proposal_status 查结果。插件端决定是否自动执行或请求用户确认；不要冒称成功。',inputSchema:obj(['bot','revision','requestId','operations'],{bot:str,revision:{type:'integer',minimum:0,maximum:Number.MAX_SAFE_INTEGER},requestId:str,operations}),annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false}},
 {name:'proposal_status',description:'查询同一已授权连接的提案状态；仅 applied 才是已应用，pending/preparing 还未确认。',inputSchema:obj(['proposalId'],{proposalId:str}),annotations:{readOnlyHint:true,openWorldHint:false}},
 {name:'cancel_proposal',description:'请求取消尚未完成的提案；若已经应用则不可撤销，需查看状态，不会自动回滚。',inputSchema:obj(['proposalId'],{proposalId:str}),annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false}}
];
function validArgs(name,a){
 switch(name){
  case 'read_groups':return keys(a,[],['bot'])&&(!own(a,'bot')||id(a.bot));
  case 'propose_changes':return keys(a,['bot','revision','requestId','operations'])&&id(a.bot)&&Number.isSafeInteger(a.revision)&&a.revision>=0&&id(a.requestId)&&validOperations(a.operations);
  case 'proposal_status':case 'cancel_proposal':return keys(a,['proposalId'])&&id(a.proposalId);
  default:return false;
 }
}
function start(input=process.stdin,output=process.stdout,bridge=callBridge){
 let initialized=false,chunks=[],nbytes=0,discarding=false,chain=Promise.resolve(),pending=0,pendingBytes=0;
 function emit(v){output.write(JSON.stringify(v)+'\n')}
 const rpcResult=(id,result)=>emit({jsonrpc:'2.0',id,result});
 const rpcError=(id,code,message)=>emit({jsonrpc:'2.0',id,error:{code,message}});
 const toolResult=(id,r)=>rpcResult(id,{isError:!r.ok,content:[{type:'text',text:JSON.stringify(r.ok?r.result:{error:r.error})}]});
 const toolError=(id,code,message)=>toolResult(id,{ok:false,error:{code,message}});
 const validRequestId=x=>typeof x==='string'&&x.length<=512||Number.isSafeInteger(x)||x===null;
 async function handle(raw){
  let q;try{q=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))}catch{rpcError(null,-32700,'Parse error');return}
  const rid=object(q)&&own(q,'id')&&validRequestId(q.id)?q.id:null;
  if(!keys(q,['jsonrpc','method'],['id','params'])||q.jsonrpc!=='2.0'||typeof q.method!=='string'||own(q,'id')&&!validRequestId(q.id)){
   rpcError(rid,-32600,'Invalid Request');return
  }
  // JSON-RPC notifications, including MCP initialized, must not be answered.
  if(!own(q,'id'))return;
  if(q.method==='ping'){rpcResult(rid,{});return}
  if(q.method==='initialize'){
   if(!object(q.params)||typeof q.params.protocolVersion!=='string'||!object(q.params.capabilities)||!object(q.params.clientInfo)){
    rpcError(rid,-32602,'Invalid initialize parameters');return
   }
   initialized=true;
   rpcResult(rid,{protocolVersion:supportedVersions.includes(q.params.protocolVersion)?q.params.protocolVersion:'2025-06-18',capabilities:{tools:{listChanged:false}},serverInfo:{name:'orca-session-groups',version:'0.5.0'}});
   return
  }
  if(!initialized){rpcError(rid,-32002,'Server not initialized');return}
  if(q.method==='tools/list'){
   if(q.params!==undefined&&!keys(q.params,[],['_meta'])){rpcError(rid,-32602,'Invalid tools/list parameters');return}
   rpcResult(rid,{tools});return
  }
  if(q.method==='tools/call'){
   if(!keys(q.params,['name'],['arguments','_meta'])||typeof q.params.name!=='string'){
    rpcError(rid,-32602,'Invalid tools/call parameters');return;
   }
   const name=q.params.name,args=q.params.arguments===undefined?{}:q.params.arguments;
   if(!tools.some(t=>t.name===name)){toolError(rid,'UNKNOWN_TOOL','该工具不存在。');return}
   if(!validArgs(name,args)){toolError(rid,'INVALID_ARGUMENTS','参数不符合工具要求。先读取真实 Bot/分组/会话 ID；不接受额外权限、任意路径或外链。');return}
   try{const r=await bridge({method:name,args});toolResult(rid,r)}catch{toolError(rid,'NOT_CONNECTED','插件没有及时响应；本次操作未确认。')}
   return
  }
  rpcError(rid,-32601,'Method not found');
 }
 function enqueue(line){
  if(pending>=16||pendingBytes+line.length>2*MAX_BYTES){
   let request;
   try{request=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(line));}catch{rpcError(null,-32700,'Parse error');return}
   if(object(request)&&!own(request,'id')&&request.jsonrpc==='2.0'&&typeof request.method==='string')return;
   const rid=object(request)&&own(request,'id')&&validRequestId(request.id)?request.id:null;
   rpcError(rid,-32000,'Server busy; no request accepted');return
  }
  pending++;pendingBytes+=line.length;
  chain=chain.then(()=>handle(line)).catch(()=>rpcError(null,-32603,'Internal error')).finally(()=>{pending--;pendingBytes-=line.length});
 }
 function add(slice){
  if(discarding)return;
  nbytes+=slice.length;
  if(nbytes>MAX_BYTES){chunks=[];nbytes=0;discarding=true;return}
  if(slice.length)chunks.push(slice);
 }
 input.on('data',chunk=>{
  if(typeof chunk==='string')chunk=Buffer.from(chunk,'utf8');
  let startAt=0;
  while(startAt<chunk.length){
   const nl=chunk.indexOf(10,startAt);
   if(nl===-1){add(chunk.subarray(startAt));break}
   add(chunk.subarray(startAt,nl));
   if(discarding)rpcError(null,-32700,'Input line too large');
   else if(nbytes){const line=Buffer.concat(chunks,nbytes);enqueue(line)}
   chunks=[];nbytes=0;discarding=false;startAt=nl+1;
  }
 });
 input.on('end',()=>{if(discarding)rpcError(null,-32700,'Input line too large');else if(nbytes)enqueue(Buffer.concat(chunks,nbytes));chunks=[]});
 input.on('error',()=>{});
 // An MCP client may close stdout on shutdown; do not print stack traces or data to stderr.
 output.on('error',()=>{});
}
module.exports={start,validArgs};
if(require.main===module)start();


