import type { OrcaWorkerApi } from 'orca/worker'
import { makeApi } from './orca-runtime/create-worker-api.ts'
import { makeBridge } from './mcp-bridge/local-proposal-server.ts'
export { makeApi }
export { defaults } from './shared/configuration-types.ts'

// Official Orca plugin entry: register only reviewed panel handlers and native commands.
export default function activate(orca: OrcaWorkerApi) {
  const a = makeApi(orca.storage),
    bridge = makeBridge(a)
  orca.panels.handle('groups.bridgeInfo', () => bridge.info())
  orca.panels.handle('groups.bridgeConfigure', (p) => bridge.configure(p))
  orca.panels.handle('groups.bridgeApprove', (p) => bridge.approve(p))
  orca.panels.handle('groups.bridgeReject', (p) => bridge.reject(p))
  orca.panels.handle('groups.bridgeUndo', (p) => bridge.undo(p))
  for (const n of [
    'bots',
    'view',
    'change',
    'open',
    'settings',
    'saveSettings',
    'exportConfig',
    'previewImport',
    'applyImport',
    'readAnchor',
    'saveAnchor',
    'status',
    'dismissReminder',
    'restoreReminder',
    'listSlots',
    'assignSlot',
    'clearSlot',
    'openTarget',
    'openSlot',
    'takeJump',
    'petWorkshopList',
    'petWorkshopGet',
    'petWorkshopPreviewImport',
    'petWorkshopApplyImport',
    'petWorkshopRemove',
    'petWorkshopExport'
  ] as const)
    orca.panels.handle('groups.' + n, (p) => (a[n] as any)(p))
  if (orca.commands?.register) {
    orca.commands.register('groups.openJump', async () => {
      await a.requestJump()
      orca.panels.post('groups.jump', { requested: true })
      return '已打开编号清单；点击面板后按数字'
    })
    for (let n = 1; n <= 9; n++)
      orca.commands.register('groups.jump' + n, async () => {
        await a.openSlot({ slot: n })
        return '已打开原会话'
      })
  }
}
