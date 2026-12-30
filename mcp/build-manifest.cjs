// Generates reviewed executable arguments, avoiding an unstable plugin cwd or mutable external script.
const fs=require('node:fs'), path=require('node:path'), cp=require('node:child_process');
const base=path.join(__dirname,'..'), file=path.join(base,'orca-plugin.json');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8').replace(/^\uFEFF/,'');
function commandArgs(){
 const t=read('transport.cjs'),s=read('stdio.cjs');
 const embedded='const nativeRequire=require;const trModule={exports:{}};const stdModule={exports:{}};((module,require)=>{\n'+t+'\n})(trModule,nativeRequire);((module,require)=>{\n'+s+'\n})(stdModule,id=>id==="./transport.cjs"?trModule.exports:nativeRequire(id));stdModule.exports.start();';
 return ['-e',"eval(Buffer.from(process.argv.slice(1).join(''),'base64').toString('utf8'))",...Buffer.from(embedded).toString('base64').match(/.{1,3000}/g)]
}
if(require.main===module){const mf=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));const args=commandArgs();
 if(process.argv.includes('--check')){if(JSON.stringify(mf.contributes.mcpServers[0].args)!==JSON.stringify(args))throw Error('The MCP manifest executable is stale.');const m=mf.contributes.mcpServers[0],q=cp.spawnSync(m.command,m.args,{input:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'fixture',version:'1'}}})+'\n',encoding:'utf8',timeout:8000,windowsHide:true});if(q.status!==0||!JSON.parse(q.stdout.trim()).result)throw Error('MCP initialize failed');console.log('Exact reviewed manifest command: initialization passed; argv characters =',args.reduce((n,a)=>n+a.length,0))}
 else{mf.contributes.mcpServers=[{name:'orca-session-groups',command:'C:\\Program Files\\nodejs\\node.exe',args}];fs.writeFileSync(file,JSON.stringify(mf,null,2)+'\n');console.log('MCP manifest updated.')}
}
module.exports={commandArgs};

