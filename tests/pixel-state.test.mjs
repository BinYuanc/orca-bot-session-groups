import assert from 'node:assert/strict';
import '../panel/source/domains/foundation/scene-and-mascot-state.js';
const {sceneAt,createTracker}=globalThis.PixelState;
const hour=h=>new Date(2026,11,30,h,0,0).getTime();
for(const [h,want] of [[0,'night'],[5,'night'],[6,'sunrise'],[8,'sunrise'],[9,'day'],[16,'day'],[17,'dusk'],[19,'dusk'],[20,'night'],[23,'night']])assert.equal(sceneAt(hour(h)),want);
const A='A',B='B',base=hour(12),src={working:'Orca 报告正在运行',done:'Orca 报告已完成',idle:'Orca 明确报告空闲',needs:'待办明确需要你',unknown:'未确认'};
const c=(id,state,extra={})=>({id,state,source:src[state],itemComplete:true,dismissed:false,...extra});
function s(at,chats,{partial=false,coverage={},failed=false,bots}={}) {return {at,bots:bots||[{bot:A,chats}],partial,failed,coverage:{chatsComplete:true,agentComplete:true,itemsComplete:true,...coverage}}}
const mk=()=>{const t=createTracker();return (snap,opts={})=>t.sample(snap,{activeBot:A,now:snap.at,visible:true,reduced:false,...opts})};
let f=mk();assert.equal(f(s(base,[c('1','done')])).mood,'sleep');assert.equal(f(s(base,[c('1','done')],{partial:true})).mood,'idle');assert.equal(f(s(base,[c('1','done'),c('2','unknown')])).mood,'idle');assert.equal(f(s(base,[])).mood,'idle');assert.equal(f(s(base,[c('1','working'),c('2','needs')])).mood,'waiting');assert.equal(f(s(base,[c('1','working'),c('2','needs',{dismissed:true})])).mood,'busy');assert.equal(f(s(base,[c('2','needs',{dismissed:true})])).mood,'idle');assert.equal(f(s(base,[c('1','done')]),{now:base+90001}).mood,'idle');
f=mk();assert.equal(f(s(base,[c('1','working')])).meteor,false);assert.equal(f(s(base+45000,[c('1','done')])).meteor,true);assert.equal(f(s(base+45000,[c('1','done')])).meteor,false);assert.equal(f(s(base+90000,[c('1','done')])).meteor,false);
f=mk();f(s(base,[c('1','unknown')]));assert.equal(f(s(base+10000,[c('1','done')])).meteor,false);
f=mk();f(s(base,[c('1','working')]));assert.equal(f(s(base+10000,[c('2','done')])).meteor,false);
f=mk();f(s(base,[c('1','working')]));assert.equal(f(s(base+10000,[],{bots:[{bot:B,chats:[c('1','done')]}]})).meteor,false);
for(const opt of [{visible:false},{reduced:true},{activeBot:B}]){f=mk();f(s(base,[c('1','working')]));assert.equal(f(s(base+10000,[c('1','done')]),opt).meteor,false);assert.equal(f(s(base+20000,[c('1','done')])).meteor,false)}
for(const opts of [{failed:true},{coverage:{agentComplete:false}},{coverage:{chatsComplete:false}}]){f=mk();f(s(base,[c('1','working')]));assert.equal(f(s(base+10000,[c('1','done')],opts)).meteor,false);assert.equal(f(s(base+20000,[c('1','done')])).meteor,false)}
f=mk();f(s(base,[c('1','working'),c('2','unknown')],{partial:true}));assert.equal(f(s(base+10000,[c('1','done'),c('2','unknown')],{partial:true})).meteor,true);
f=mk();f(s(base,[c('1','working',{itemComplete:false})]));assert.equal(f(s(base+10000,[c('1','done')])).meteor,false);
f=mk();f(s(base,[c('1','working')]));assert.equal(f(s(base+10000,[c('1','done',{itemComplete:false})])).meteor,false);
f=mk();f(s(base,[c('1','working')]));assert.equal(f(s(base-1,[c('1','done')])).meteor,false);assert.equal(f(s(base+10000,[c('1','done')])).meteor,false);
f=mk();f(s(base,[c('1','working')]));assert.equal(f(s(base+MAX(),[c('1','done')])).meteor,false);function MAX(){return 90001}
f=mk();f(s(base,[c('1','working'),c('2','working')]));assert.equal(f(s(base+1000,[c('1','done'),c('2','working')])).meteor,true);assert.equal(f(s(base+2000,[c('1','done'),c('2','done')])).meteor,false);assert.equal(f(s(base+8000,[c('1','done'),c('2','done')])).meteor,false);
f=mk();f(s(base,[c('1','working')]));assert.equal(f(s(base+1000,[c('1','done',{source:'未确认'})])).meteor,false);
console.log('PASS pixel-state: 10 time boundaries, mood priority and unknown, timestamp freshness / duplicate / stale / scope, verified completion with partial unknown, visibility/reduced-motion, and throttled non-replay');