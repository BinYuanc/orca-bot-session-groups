import assert from 'node:assert/strict'
import {test} from 'node:test'
import {makeApi} from '../src/worker.ts'
import {fixture} from './fixture.mjs'

test('bridge plans exact bot, one root write, same preview, rollback, no body',async()=>{const f=fixture();let writes=0;const oldSet=f.storage.set;f.storage.set=async(k,v)=>{writes++;await oldSet(k,v)};const a=makeApi(f.storage,f.run),snap=await a.bridgeSnapshot({bot:'A'});assert.deepEqual(snap.chats.map(c=>c.id),['x1','x2','x3']);assert.ok(snap.chats.every(c=>c.status==='unknown'));assert.equal(snap.bot.id,'A');assert.equal(Object.values(snap.appearance.avatar).filter(Boolean).length,0);assert.ok(!JSON.stringify(snap).includes('NEVER_SHOW'));const operations=[{op:'createGroup',name:'New group',ref:'new:g'},{op:'moveChats',chats:['x2','x3'],group:'new:g'},{op:'hideChats',chats:['x3']},{op:'appearance',patch:{title:'Agent',theme:'dark',scene:'night'}}];const p={bot:'A',revision:snap.revision,operations};const plan=await a.bridgePlan(p);assert.equal(writes,0);let guard=0;const res=await a.bridgeApply({...p,guard:()=>{guard++;assert.equal(writes,0)}});assert.equal(writes,1);assert.equal(guard,1);assert.deepEqual(res.preview,plan.preview);const now=await a.bridgeSnapshot({bot:'A'});assert.equal(now.revision,res.revision);assert.equal(now.groups.length,1);assert.equal(now.chats.find(c=>c.id==='x2')?.group,now.groups[0].id);assert.equal(now.chats.find(c=>c.id==='x3')?.hidden,true);assert.equal(now.appearance.title,'Agent');assert.equal((await a.bridgeSnapshot({bot:'B'})).groups.length,0);await assert.rejects(a.bridgeApply(p));assert.equal(writes,1);await a.bridgeUndo({receipt:res.receipt,expectedRevision:res.revision,guard:()=>{guard++}});assert.equal(writes,2);const undone=await a.bridgeSnapshot({bot:'A'});assert.equal(undone.revision,res.revision+1);assert.deepEqual(undone.groups,[]);assert.equal(undone.chats.find(c=>c.id==='x2')?.group,null);assert.equal(undone.appearance.theme,'system');assert.equal((await a.view({bot:'A'})).state.rev,2);await assert.rejects(a.bridgeUndo({receipt:res.receipt,expectedRevision:undone.revision}));assert.equal(writes,2);assert.ok(f.calls.every(c=>c[1]==='list'||c[1]==='chats'&&c[2]==='--bot'))})

test('bridge invalid mixed operations, scope, authoritative member changes and guard leave storage untouched',async()=>{const f=fixture(),a=makeApi(f.storage,f.run),snap=await a.bridgeSnapshot({bot:'A'}),base=structuredClone(f.raw);for(const operations of [[{op:'createGroup',name:'x'},{op:'hideChats',chats:['y1']}],[{op:'hideChats',chats:['x1']}],[{op:'hideChats',chats:['closed']}],[{op:'moveChats',group:'new:unknown',chats:['x2']}],[{op:'createGroup',name:'x',ref:'new:dup'},{op:'createGroup',name:'y',ref:'new:dup'}],[{op:'appearance',patch:{avatar:{sleep:'https://x/a.png'}}}],[{op:'appearance',patch:{theme:'invalid'}}],[{op:'removeGroup',group:'x'}],[{op:'hideChats',chats:['x2'],bot:'B'}]]){await assert.rejects(a.bridgePlan({bot:'A',revision:snap.revision,operations}));await assert.rejects(a.bridgeApply({bot:'A',revision:snap.revision,operations}));assert.deepEqual(f.raw,base)}const request={bot:'A',revision:snap.revision,operations:[{op:'hideChats',chats:['x2']}]};await a.bridgePlan(request);await assert.rejects(a.bridgeApply({...request,guard:()=>{throw Error('revoked')}}),/revoked/);assert.deepEqual(f.raw,base);f.rows.alpha.find(c=>c.id==='x2').closed=true;await assert.rejects(a.bridgeApply(request));assert.deepEqual(f.raw,base);await assert.rejects(a.bridgeSnapshot({bot:'remote'}));const run=async args=>args[1]==='list'?{bots:[{id:'A',name:'alpha'},{id:'B',name:'alpha'},{id:'R',name:'remote',environmentId:'other'}]}:f.run(args);const amb=makeApi(f.storage,run);await assert.rejects(amb.bridgeSnapshot({bot:'A'}));await assert.rejects(amb.bridgeSnapshot({bot:'R'}));assert.deepEqual(f.raw,base)})

test('bridge undo rejects later manual change or worker restart, plan shares uniqueness rule',async()=>{const f=fixture(),a=makeApi(f.storage,f.run);let s=await a.view({bot:'A'}).catch(async()=>{await a.bots();return a.view({bot:'A'})});await a.change({bot:'A',rev:s.state.rev,op:'create',name:'Existing'});const v=await a.bridgeSnapshot({bot:'A'});await assert.rejects(a.bridgePlan({bot:'A',revision:v.revision,operations:[{op:'createGroup',name:' existing '}]}));const x=await a.bridgeApply({bot:'A',revision:v.revision,operations:[{op:'hideChats',chats:['x2']}]});s=await a.view({bot:'A'});await a.change({bot:'A',rev:s.state.rev,op:'create',name:'Later'});await assert.rejects(a.bridgeUndo({receipt:x.receipt,expectedRevision:x.revision}));const snap=await a.bridgeSnapshot({bot:'A'});assert.equal(snap.groups.length,2);const b=makeApi(f.storage,f.run);await assert.rejects(b.bridgeUndo({receipt:x.receipt,expectedRevision:snap.revision}))})
test('bridge avatar quota includes existing custom icons and never previews base64',async()=>{const {deflateSync}=await import('node:zlib');const crc=(b:Buffer)=>{let c=0xffffffff;for(const x of b){c^=x;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1}return (c^0xffffffff)>>>0};const chunk=(type:string,x:Buffer)=>{const k=Buffer.alloc(12+x.length);k.writeUInt32BE(x.length);k.write(type,4,'ascii');x.copy(k,8);k.writeUInt32BE(crc(k.subarray(4,8+x.length)),8+x.length);return k};const png=(w=64,h=64,anim=false)=>{const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=6;const raw=Buffer.alloc(h*(4*w+1));for(let y=0;y<h;y++)for(let i=1;i<4*w+1;i++)raw[y*(4*w+1)+i]=(i*17+y*31)%256;return 'data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),...(anim?[chunk('acTL',Buffer.alloc(8))]:[]),chunk('IDAT',deflateSync(raw,{level:0})),chunk('IEND',Buffer.alloc(0))]).toString('base64')};const f=fixture(),a=makeApi(f.storage,f.run);await a.bots();const initial=await a.settings(),img=png();let s=(await a.view({bot:'A'})).state;for(let i=0;i<10;i++){s=await a.change({bot:'A',rev:s.rev,op:'create',name:'Icon '+i});s=await a.change({bot:'A',rev:s.rev,op:'style',group:s.groups.at(-1).id,color:'0',icon:img})}const snap=await a.bridgeSnapshot({bot:'A'}),base=structuredClone(f.raw),bad={bot:'A',revision:snap.revision,operations:[{op:'appearance',patch:{avatar:{default:img,busy:img}}}]};await assert.rejects(a.bridgePlan(bad),/256 KiB/);await assert.rejects(a.bridgeApply(bad),/256 KiB/);assert.deepEqual(f.raw,base);const good={bot:'A',revision:snap.revision,operations:[{op:'appearance',patch:{avatar:{default:img}}}]};const plan=await a.bridgePlan(good);assert.ok(!JSON.stringify(plan).includes('data:image/'));const result=await a.bridgeApply(good);assert.deepEqual(result.preview,plan.preview);const v=await a.bridgeSnapshot({bot:'A'});assert.equal(v.appearance.avatar.default,true);assert.ok(!JSON.stringify(v).includes('data:image/'));await a.bridgeUndo({receipt:result.receipt,expectedRevision:result.revision});assert.equal((await a.bridgeSnapshot({bot:'A'})).appearance.avatar.default,false)})
test('bridge apply rejects changed authoritative chat title even without config revision change',async()=>{const f=fixture(),a=makeApi(f.storage,f.run),snap=await a.bridgeSnapshot({bot:'A'}),req={bot:'A',revision:snap.revision,operations:[{op:'hideChats',chats:['x2']}]};const p=await a.bridgePlan(req),before=structuredClone(f.raw);f.rows.alpha.find(c=>c.id==='x2').title='更新后的真实会话名';assert.equal((await a.bridgeSnapshot({bot:'A'})).revision,snap.revision);await assert.rejects(a.bridgeApply({...req,expectedPreview:p.preview}),/实际预览已变化/);assert.deepEqual(f.raw,before);const fresh=await a.bridgePlan(req),res=await a.bridgeApply({...req,expectedPreview:fresh.preview});assert.deepEqual(res.preview,fresh.preview);assert.equal((await a.bridgeSnapshot({bot:'A'})).chats.find(c=>c.id==='x2')?.hidden,true)})

test('MCP group and session controls share mutation, exact previews, atomic commit and undo', async () => {
  const f = fixture(), a = makeApi(f.storage, f.run)
  await a.bots()
  let s = (await a.view({ bot: 'A' })).state
  s = await a.change({ bot: 'A', rev: s.rev, op: 'create', name: 'Existing' })
  const group = s.groups[0].id
  s = await a.change({ bot: 'A', rev: s.rev, op: 'style', group, color: '0', icon: 'cube' })
  s = await a.change({ bot: 'A', rev: s.rev, op: 'batchMove', group, chats: ['x2', 'x3'] })
  s = await a.change({ bot: 'A', rev: s.rev, op: 'hide', chat: 'x3' })
  const before = await a.bridgeSnapshot({ bot: 'A' })
  const originalTitle = before.chats.find(c => c.id === 'x2')!.title
  let writes = 0
  const set = f.storage.set
  f.storage.set = async (k, v) => { writes++; await set(k, v) }
  const p = { bot: 'A', revision: before.revision, operations: [
    { op: 'renameGroup', group, name: 'Renamed' },
    { op: 'setGroupColor', group, color: '#aabbcc' },
    { op: 'setGroupPinned', group, pinned: true },
    { op: 'setChatAlias', chat: 'x2', alias: ' Display alias ' },
    { op: 'setChatColor', chat: 'x2', color: '2' },
    { op: 'setChatPinned', chat: 'x2', pinned: true },
    { op: 'createGroup', name: 'Second', ref: 'new:second' },
    { op: 'renameGroup', group: 'new:second', name: 'New name' },
    { op: 'setGroupColor', group: 'new:second', color: 'none' },
    { op: 'removeGroup', group: 'new:second' }
  ] }
  const plan = await a.bridgePlan(p)
  assert.equal(writes, 0)
  assert.deepEqual(await a.bridgeSnapshot({ bot: 'A' }), before)
  assert(plan.preview.some(x => x.kind === 'setChatAlias' && x.label.includes(originalTitle) && x.after === 'Display alias'))
  assert(plan.preview.some(x => x.kind === 'removeGroup' && x.after.includes('会话保留')))
  await assert.rejects(a.bridgeApply({ ...p, guard: () => { throw Error('revoked') } }), /revoked/)
  assert.equal(writes, 0)
  const applied = await a.bridgeApply({ ...p, expectedPreview: plan.preview })
  assert.equal(writes, 1)
  const current = await a.bridgeSnapshot({ bot: 'A' })
  assert.deepEqual(current.groups, [{ id: group, name: 'Renamed', color: '#AABBCC', pinned: true }])
  assert.equal((await a.view({ bot: 'A' })).state.groups[0].icon, 'cube')
  assert.deepEqual(current.chats.find(c => c.id === 'x2'), {
    ...before.chats.find(c => c.id === 'x2'), title: originalTitle, displayTitle: 'Display alias',
    alias: 'Display alias', color: '2', pinned: true
  })
  assert.equal((await a.bridgeSnapshot({ bot: 'B' })).chats[0].alias, null)
  assert.equal(f.rows.alpha.find(c => c.id === 'x2')!.title, originalTitle)
  await assert.rejects(a.bridgeApply(p))
  assert.equal(writes, 1)

  const remove = { bot: 'A', revision: current.revision, operations: [{ op: 'removeGroup', group }] }
  const removalPlan = await a.bridgePlan(remove)
  assert.equal(removalPlan.preview.length, 1)
  assert.match(removalPlan.preview[0].before, /2/)
  assert.match(removalPlan.preview[0].after, /会话保留/)
  const removed = await a.bridgeApply({ ...remove, expectedPreview: removalPlan.preview })
  assert.equal(writes, 2)
  const afterRemove = await a.bridgeSnapshot({ bot: 'A' })
  assert.equal(afterRemove.groups.length, 0)
  assert.equal(afterRemove.chats.find(c => c.id === 'x2')?.group, null)
  assert.equal(afterRemove.chats.find(c => c.id === 'x2')?.pinned, true)
  assert.equal(afterRemove.chats.find(c => c.id === 'x3')?.hidden, true)
  await a.bridgeUndo({ receipt: removed.receipt, expectedRevision: removed.revision })
  assert.equal(writes, 3)
  const restored = await a.bridgeSnapshot({ bot: 'A' })
  assert.deepEqual(restored.groups, current.groups)
  assert.deepEqual(restored.chats, current.chats)
  await assert.rejects(a.bridgeUndo({ receipt: applied.receipt, expectedRevision: restored.revision }))
  assert.ok(f.calls.every(c => c[1] === 'list' || c[1] === 'chats' && c[2] === '--bot'))

  const reset = { bot: 'A', revision: restored.revision, operations: [
    { op: 'setChatAlias', chat: 'x2', alias: null },
    { op: 'setChatColor', chat: 'x2', color: null },
    { op: 'setChatPinned', chat: 'x2', pinned: false },
    { op: 'setGroupPinned', group, pinned: false }
  ] }
  const result = await a.bridgeApply(reset)
  const final = await a.bridgeSnapshot({ bot: 'A' })
  assert.equal(final.chats.find(c => c.id === 'x2')?.displayTitle, originalTitle)
  assert.equal(final.chats.find(c => c.id === 'x2')?.color, null)
  assert.equal(final.chats.find(c => c.id === 'x2')?.pinned, false)
  await a.bridgeUndo({ receipt: result.receipt, expectedRevision: result.revision })
  assert.deepEqual((await a.bridgeSnapshot({ bot: 'A' })).chats, restored.chats)
})

test('MCP new controls reject mixed invalid ops, stale native title and foreign or home IDs', async () => {
  const f = fixture(), a = makeApi(f.storage, f.run)
  const initial = await a.bridgeSnapshot({ bot: 'A' })
  const base = structuredClone(f.raw)
  const badOps = [
    { op: 'renameGroup', group: 'new:later', name: 'Too early' },
    { op: 'removeGroup', group: 'foreign' },
    { op: 'setGroupColor', group: 'new:g', color: 'url(bad)' },
    { op: 'setGroupPinned', group: 'new:g', pinned: 'yes' },
    { op: 'setChatAlias', chat: 'x2', alias: ' ' },
    { op: 'setChatAlias', chat: 'x2', alias: 'a'.repeat(61) },
    { op: 'setChatAlias', chat: 'x2', alias: 'ok', override: true },
    { op: 'setChatAlias', chat: 'x1', alias: 'Home forbidden' },
    { op: 'setChatColor', chat: 'y1', color: '1' },
    { op: 'setChatPinned', chat: 'closed', pinned: true },
    { op: 'setChatPinned', chat: 'x2' },
    { op: 'setChatColor', chat: 'x2', color: '#bad' },
    { op: 'renameGroup', group: 'new:g', name: 'Same', approve: true }
  ]
  for (const op of badOps) {
    const p = { bot: 'A', revision: initial.revision, operations: [{ op: 'createGroup', name: 'Good', ref: 'new:g' }, op] }
    await assert.rejects(a.bridgePlan(p))
    await assert.rejects(a.bridgeApply(p))
    assert.deepEqual(f.raw, base)
  }
  const req = { bot: 'A', revision: initial.revision, operations: [{ op: 'setChatAlias', chat: 'x2', alias: 'Alias' }] }
  const plan = await a.bridgePlan(req)
  f.rows.alpha.find(c => c.id === 'x2')!.title = 'Changed native title'
  await assert.rejects(a.bridgeApply({ ...req, expectedPreview: plan.preview }))
  assert.deepEqual(f.raw, base)
})

test('MCP removeGroup summarizes and actually removes every link even beyond preview per-row limit', async () => {
  const f = fixture(), a = makeApi(f.storage, f.run)
  await a.bots()
  const extra = Array.from({ length: 1200 }, (_, i) => 'synthetic-' + i)
  f.rows.alpha.push(...extra.map(id => ({ id, title: id })))
  let s = (await a.view({ bot: 'A' })).state
  s = await a.change({ bot: 'A', rev: s.rev, op: 'create', name: 'Large' })
  const group = s.groups[0].id
  for (let i = 0; i < extra.length; i += 500)
    s = await a.change({ bot: 'A', rev: s.rev, op: 'batchMove', group, chats: extra.slice(i, i + 500) })
  const old = await a.bridgeSnapshot({ bot: 'A' })
  const req = { bot: 'A', revision: old.revision, operations: [{ op: 'removeGroup', group }] }
  const plan = await a.bridgePlan(req)
  assert.equal(plan.preview.length, 1)
  assert.match(plan.preview[0].before, /1200/)
  const result = await a.bridgeApply({ ...req, expectedPreview: plan.preview })
  const after = await a.bridgeSnapshot({ bot: 'A' })
  assert.equal(after.chats.length, old.chats.length)
  assert(after.chats.every(c => c.group === null))
  await a.bridgeUndo({ receipt: result.receipt, expectedRevision: result.revision })
  assert.equal((await a.bridgeSnapshot({ bot: 'A' })).chats.filter(c => c.group === group).length, 1200)
})
