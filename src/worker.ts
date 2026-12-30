import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { OrcaWorkerApi } from 'orca/worker'

type Obj = Record<string, any>
const bad=(s:string):never=>{throw new Error(s)}
const arg=(v:any)=>typeof v==='string' && v.length>0 && v.length<=512 && !v.startsWith('-') && !/[\x00-\x1f]/.test(v)
const groupName=(v:any)=>{if(typeof v!=='string'||!v.trim()||v.trim().length>60||/[\x00-\x1f]/.test(v))bad('组名须为 1 至 60 个字符');return v.trim()}
const sk=(id:string)=>'local.groups.v1.'+encodeURIComponent(id)
const blank=()=>({rev:0,groups:[] as {id:string,name:string,fold:boolean}[],links:[] as {chat:string,group:string}[],unfolded:true})
async function cli(args:string[]):Promise<Obj>{
  if(process.platform!=='win32'||!process.env.LOCALAPPDATA)bad('此版本仅支持本机 Windows')
  const bin=join(process.env.LOCALAPPDATA!,'Programs','orca','resources','bin','orca.exe')
  // Absolute executable + argument array only; no shell, remote environment, arbitrary commands or logging.
  return new Promise((resolve,reject)=>execFile(bin,[...args,'--environment','local','--json'],{encoding:'utf8',windowsHide:true,shell:false,timeout:15000,maxBuffer:32*1024*1024},(e,out)=>{
    if(e)return reject(new Error('无法访问本机 Orca，请确认客户端已运行后点刷新。'))
    try{const x=JSON.parse(out);if(x.ok!==true||!x.result)throw Error();resolve(x.result)}catch{reject(new Error('Orca 未返回预期的列表或操作回执。'))}
  }))
}
export function makeApi(storage:any,run:(a:string[])=>Promise<Obj>=cli){
  let bots=new Map<string,string>()
  const members=new Map<string,Set<string>>()
  let pending:Promise<any>=Promise.resolve()
  const serialize=<T>(f:()=>Promise<T>)=>{const p=pending.then(f);pending=p.catch(()=>{});return p}
  const state=async(bot:string)=>{const s=await storage.get(sk(bot));if(s==null)return blank();if(!Number.isSafeInteger(s.rev)||!Array.isArray(s.groups)||!Array.isArray(s.links)||typeof s.unfolded!=='boolean')bad('分组记录异常，未覆盖原记录');return structuredClone(s) as ReturnType<typeof blank>}
  const owner=(id:any)=>{if(!arg(id)||!bots.has(id))bad('请选择当前列表中的本机 Bot');return bots.get(id)!}
  const known=(bot:string,chat:any)=>{if(!arg(chat)||!members.get(bot)?.has(chat))bad('会话不属于所选 Bot 或已从列表移除，请刷新')}
  return {
    async bots(){const a=await run(['bot','list']);if(!Array.isArray(a.bots))bad('Bot 列表格式异常');const local=a.bots.filter((b:Obj)=>b&&!b.on&&!b.onClient&&!b.environmentId&&arg(b.id)&&arg(b.name));const names=local.map((b:Obj)=>b.name);bots=new Map(local.filter((b:Obj)=>names.indexOf(b.name)===names.lastIndexOf(b.name)).map((b:Obj)=>[b.id,b.name]));return [...bots].map(([id,name])=>({id,name}))},
    async view(p:Obj){const n=owner(p.bot);const a=await run(['bot','chats','--bot',n]);if(!Array.isArray(a.chats))bad('会话列表格式异常');const chats=a.chats.filter((c:Obj)=>c&&!c.closed&&arg(c.id)).map((c:Obj)=>({id:c.id,title:typeof c.title==='string'&&c.title?c.title:'未命名会话',home:c.home===true}));members.set(p.bot,new Set(chats.map((c:Obj)=>c.id)));return {chats,state:await state(p.bot)}},
    async open(p:Obj){const n=owner(p.bot);known(p.bot,p.chat);await run(['bot','chats','open',p.chat,'--bot',n,'--focus']);return {ok:true}},
    async change(p:Obj){return serialize(async()=>{
      owner(p.bot);const s=await state(p.bot);if(s.rev!==p.rev)bad('分组已在别处更新，请刷新后重试');
      const g=s.groups.find(v=>v.id===p.group);
      const unique=(v:string)=>!s.groups.some(x=>x.id!==(p.op==='rename'?p.group:null)&&x.name.toLocaleLowerCase()===v.toLocaleLowerCase())&&v!=='未分组'
      if(p.op==='create'||p.op==='rename'){const name=groupName(p.name);if(!unique(name))bad('该组名已存在');if(p.op==='create')s.groups.push({id:randomUUID(),name,fold:false});else if(g)g.name=name;else bad('分组不存在')}
      else if(p.op==='remove'&&g){s.groups=s.groups.filter(x=>x!==g);s.links=s.links.filter(x=>x.group!==g.id);s.unfolded=true}
      else if(p.op==='fold'&&p.group===null)s.unfolded=!s.unfolded
      else if(p.op==='fold'&&g)g.fold=!g.fold
      else if(p.op==='move'&&(p.group===null||g)){known(p.bot,p.chat);s.links=s.links.filter(x=>x.chat!==p.chat);if(g)s.links.push({chat:p.chat,group:g.id})}
      else bad('分组不存在或操作无效');
      s.rev++;await storage.set(sk(p.bot),s);return s
    })}
  }
}
export default function activate(orca:OrcaWorkerApi){
  const api=makeApi(orca.storage)
  orca.panels.handle('groups.bots',()=>api.bots())
  orca.panels.handle('groups.view',p=>api.view(p as Obj))
  orca.panels.handle('groups.change',p=>api.change(p as Obj))
  orca.panels.handle('groups.open',p=>api.open(p as Obj))
}
