export function fixture(){
 const now=Date.now();const rows={alpha:[{id:'x1',title:'Home',home:true,lastActivityAt:now-3*3600000,lastAsked:'NEVER_SHOW',lastSaid:'NEVER_SHOW'},{id:'x2',title:'工具验收',lastActivityAt:now-24*3600000},{id:'x3',title:'核对货量',lastActivityAt:'invalid'},{id:'closed',title:'已结束',closed:true}],beta:[{id:'y1',title:'日历检查'}]};
 const raw=new Map(),calls=[];
 const storage={async get(k){return raw.has(k)?structuredClone(raw.get(k)):null},async set(k,v){raw.set(k,structuredClone(v))}};
 const run=async args=>{calls.push([...args]);if(args[1]==='list')return {bots:[{id:'A',name:'alpha'},{id:'B',name:'beta'}]};if(args[2]==='open')return {opened:true};if(args[1]==='chats')return {chats:rows[args[args.indexOf('--bot')+1]]};throw Error('unexpected call')};
 return {rows,raw,calls,run,storage}
}

