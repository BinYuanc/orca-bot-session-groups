import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createServer} from 'node:http'
import {randomUUID} from 'node:crypto'
import {makeApi} from '../src/worker.ts'
import {fixture} from './fixture.mjs'

// Serve the real worker over a loopback-only synthetic adapter. No worker
// source is copied, no Orca CLI is invoked, and no real storage is touched.
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const injection=`<script>
window.orca={plugin:{request:async(name,p)=>{
  if(location.protocol==='file:')throw Error('Run node tests/make-blind-page.mjs --serve and open the printed localhost URL');
  const response=await fetch('/fixture-api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,p})});
  const result=await response.json();if(!response.ok||!result.ok)throw Error(result.message||'Fixture request failed');return result.data;
}}};
</script>`
const out=read('panel/index.html').replace('<script>',injection+'<script>')
mkdirSync(new URL('../evidence/',import.meta.url),{recursive:true})
writeFileSync(new URL('../evidence/blind-panel.html',import.meta.url),out)
console.log('Generated evidence/blind-panel.html; use --serve to connect to the real synthetic worker on localhost.')
if(process.argv.includes('--serve')){
    const instances=new Map()
    // Independent browser sessions are isolated in memory; only synthetic
    // rows are used. A full process restart discards all fixture changes.
    const getApi=req=>{
        const key=req.headers.cookie?.match(/(?:^|;\s*)orca-fixture=([a-f0-9-]{36})/)?.[1]
        return instances.get(key)
    }
    const server=createServer(async(req,res)=>{
        const send=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
        const origin='http://127.0.0.1:'+server.address().port
        if(req.headers.host!==origin.slice(7)){send(403,{ok:false,message:'Loopback host required'});return}
        if(req.method==='GET'&&req.url?.split('?')[0]==='/'){
            const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}
            if(!getApi(req)){
                const key=randomUUID(), instance=fixture()
                instances.set(key,makeApi(instance.storage,instance.run))
                headers['Set-Cookie']='orca-fixture='+key+'; Path=/; HttpOnly; SameSite=Strict'
            }
            res.writeHead(200,headers)
            res.end(out);return
        }
        if(req.method!=='POST'||req.url!=='/fixture-api'||req.headers.origin!==origin){send(404,{ok:false,message:'Synthetic fixture endpoint only'});return}
        const api=getApi(req)
        if(!api){send(403,{ok:false,message:'Open the fixture page first'});return}
        try{
            let text=''
            for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>1024*1024)throw Error('Fixture request too large')}
            const {name,p}=JSON.parse(text), method=typeof name==='string'&&name.startsWith('groups.')?name.slice(7):''
            if(!Object.hasOwn(api,method)||typeof api[method]!=='function')throw Error('Unknown fixture request')
            const data=await api[method](p)
            send(200,{ok:true,data})
        }catch(error){send(400,{ok:false,message:String(error.message||error)})}
    })
    server.listen(0,'127.0.0.1',()=>console.log('Open http://127.0.0.1:'+server.address().port+'/ (Ctrl+C to stop; no real Orca data)'))
    const shutdown=()=>{server.close();instances.clear()}
    process.once('SIGINT',shutdown)
    process.once('SIGTERM',shutdown)
}
