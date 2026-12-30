import {createInterface} from 'node:readline';import {makeApi} from '../src/worker.ts';import {fixture} from './fixture.mjs';
const f=fixture(),now=Date.now(),ago=(m)=>now-m*60000;
const rows=[
{id:'h',title:'Home',home:true,lastActivityAt:ago(180)},
{id:'d1',title:'货量指标口径',lastActivityAt:ago(1440)},
{id:'d2',title:'营运区货量数据',lastActivityAt:ago(1440)},
{id:'d3',title:'时效统计口径',lastActivityAt:ago(1020)},
{id:'m1',title:'网关参数校验',lastActivityAt:ago(14)},
{id:'m2',title:'SQL 工具回归',lastActivityAt:ago(240)},
{id:'m3',title:'同步任务检查',lastActivityAt:ago(540)},
{id:'u1',title:'新需求梳理',lastActivityAt:ago(6)},
{id:'u2',title:'报告工作台',lastActivityAt:ago(24)},
{id:'u3',title:'边界问题测试',lastActivityAt:ago(180)},
{id:'u4',title:'已隐藏演示条目',lastActivityAt:ago(360)}
];
const call=f.run;f.run=async args=>{if(args[1]==='list')return {bots:[{id:'A',name:'衡'},{id:'B',name:'操作'},{id:'C',name:'文档维护'},{id:'D',name:'本体'}]};if(args[1]==='chats'&&args[2]!=='open')return {chats:args[args.indexOf('--bot')+1]==='衡'?rows:[]};return call(args)};
let a=makeApi(f.storage,f.run);await a.bots();let {state:s}=await a.view({bot:'A'});
for(const [name,ids] of [['货量数据',['d1','d2','d3']],['MCP 工程',['m1','m2','m3']]]){s=await a.change({bot:'A',rev:s.rev,op:'create',name});const group=s.groups.at(-1).id;for(const chat of ids)s=await a.change({bot:'A',rev:s.rev,op:'move',chat,group});if(name==='MCP 工程')s=await a.change({bot:'A',rev:s.rev,op:'fold',group})}
s=await a.change({bot:'A',rev:s.rev,op:'hide',chat:'u4'});s=await a.change({bot:'A',rev:s.rev,op:'fold',group:null});
const slot=id=>{let h=2166136261;for(const ch of id){h^=ch.charCodeAt(0);h=Math.imul(h,16777619)}return (h>>>0)%6};
for(const [key,root] of f.raw){const value=root?.states?.find(x=>x.bot==='A')?.state||root;if(!value?.groups)continue;const remap=new Map();for(const [i,g] of value.groups.entries()){const target=[0,2][i%2];let n=0,id;do{id='00000000-0000-4000-8000-'+String(++n).padStart(12,'0')}while(slot(id)!==target);remap.set(g.id,id);g.id=id}for(const link of value.links)link.group=remap.get(link.group)||link.group;f.raw.set(key,root)}
for await(const line of createInterface({input:process.stdin})){try{let {name,p}=JSON.parse(line);let data=await a[name](p);console.log(JSON.stringify({ok:true,data}))}catch(e){console.log(JSON.stringify({ok:false,message:e.message}))}}

