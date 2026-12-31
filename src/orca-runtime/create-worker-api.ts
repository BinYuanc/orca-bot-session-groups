import { cli } from '../orca-client/run-local-orca-cli.ts'
import { createSessionDirectory, type RunOrcaCommand } from '../orca-client/local-session-directory.ts'
import { createSessionViewCommands } from '../sessions/session-view-commands.ts'
import { createPluginStateStore, type StoragePort } from '../storage/plugin-state-store.ts'
import { createConfigTransferCommands } from '../configuration/import-export-commands.ts'
import { createGroupCommands } from '../groups/session-group-commands.ts'
import { createNumberedSessionCommands } from '../shortcuts/numbered-session-commands.ts'
import { createPreferenceCommands } from '../preferences/panel-preference-commands.ts'
import { createPetWorkshopCommands } from '../preferences/pet-workshop-commands.ts'
import { createSessionStatusService } from '../status/session-status-service.ts'
import { createProposalCommands } from '../mcp-bridge/proposal-transaction-commands.ts'

/** Compose per-worker services without exposing internal mutation helpers to the panel. */
export function makeApi(storage: StoragePort, run: RunOrcaCommand = cli) {
  const directory = createSessionDirectory(run)
  const store = createPluginStateStore(storage, directory.botNames)
  const groups = createGroupCommands(store, directory)
  const status = createSessionStatusService(store, directory)
  return {
    ...createProposalCommands(store, directory, groups, status.getLastStatus),
    bots: directory.refreshBots,
    open: directory.open,
    openTarget: directory.openTarget,
    ...createSessionViewCommands(store, directory),
    status: status.status,
    dismissReminder: status.dismissReminder,
    restoreReminder: status.restoreReminder,
    ...createNumberedSessionCommands(store, directory),
    ...createPreferenceCommands(store),
    ...createPetWorkshopCommands(store),
    ...createConfigTransferCommands(store, directory),
    change: groups.change
  }
}
