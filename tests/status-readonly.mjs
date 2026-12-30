import {makeApi} from '../src/worker.ts';
let writes=0;const a=makeApi({get:async()=>null,set:async()=>{writes++}});const r=await a.status({force:true});console.log(JSON.stringify({summary:r.summary,coverage:r.coverage,partial:r.partial,failed:!!r.failed,writes,status:'read-only local CLI; no titles, IDs or body emitted'}));
