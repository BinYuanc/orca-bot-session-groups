import {createInterface} from 'node:readline';import {makeApi} from '../src/worker.ts';
const data=new Map(),calls=[],now=Date.now(),rows={alpha:[{id:'home',title:'Home',home:true,lastActivityAt:now-3600000},...Array.from({length:57},(_,i)=>({id:'c'+(i+1),title:'任务会话 '+String(i+1).padStart(2,'0'),lastActivityAt:now-(i+1)*60000}))],beta:[{id:'bhome',title:'Home',home:true},...Array.from({length:30},(_,i)=>({id:'b'+(i+1),title:'另一个 Bot '+(i+1),lastActivityAt:now-(i+1)*60000}))]};
const storage={get:async k=>structuredClone(data.get(k)??null),set:async(k,v)=>data.set(k,structuredClone(v))};
const run=async a=>{calls.push([...a]);if(a[1]==='list')return {bots:[{id:'A',name:'工作助手'},{id:'B',name:'测试助手'}]};if(a[2]==='open')return {opened:true};return {chats:structuredClone(rows[a.at(-1)==='工作助手'?'alpha':'beta'])}};
let api=makeApi(storage,run);await api.bots();await api.view({bot:'A'});
let s=await api.change({bot:'A',rev:0,op:'create',name:'日常工作'});const g=s.groups[0].id;s=await api.change({bot:'A',rev:s.rev,op:'create',name:'专项任务'});const h=s.groups[1].id;
s=await api.change({bot:'A',rev:s.rev,op:'batchMove',group:g,chats:Array.from({length:35},(_,i)=>'c'+(i+1))});
s=await api.change({bot:'A',rev:s.rev,op:'batchMove',group:h,chats:Array.from({length:15},(_,i)=>'c'+(i+36))});
for await(const line of createInterface({input:process.stdin})){try{let {name,p}=JSON.parse(line);if(name==='restart'){api=makeApi(storage,run);console.log('{"ok":true}');continue}if(name==='snapshot'){console.log(JSON.stringify({ok:true,data:[...data.entries()]}));continue}if(name==='closeForTest'){rows.alpha.find(c=>c.id===p.chat).closed=true;console.log('{"ok":true}');continue}let result=await api[name](p);console.log(JSON.stringify({ok:true,data:result}))}catch(e){console.log(JSON.stringify({ok:false,message:e.message}))}}

