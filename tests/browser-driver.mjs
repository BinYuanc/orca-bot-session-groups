import {createInterface} from 'node:readline';import {makeApi} from '../src/worker.ts';import {fixture} from './fixture.mjs';
const f=fixture();let a=makeApi(f.storage,f.run);
for await(const line of createInterface({input:process.stdin})){try{let {name,p}=JSON.parse(line);if(name==='restart'){a=makeApi(f.storage,f.run);console.log('{"ok":true}');continue}let data=name==='last'?f.calls.at(-1):await a[name](p);console.log(JSON.stringify({ok:true,data}))}catch(e){console.log(JSON.stringify({ok:false,message:e.message}))}}
