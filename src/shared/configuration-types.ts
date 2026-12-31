export type Obj = Record<string, any>
export type FlowPreference = {
  enabled: boolean
  durationMs: number
  colorMode: 'group' | 'session' | 'custom'
  color: string
}
export const defaults = {
  showTime: true,
  showCount: true,
  density: 'compact',
  chatSort: 'recent',
  groupSort: 'manual',
  rememberFold: true,
  aboutText: '会话分组',
  theme: 'system',
  scene: 'auto',
  selectedPetId: 'classic',
  runningIconMotion: true,
  flow: null as FlowPreference | null,
  avatar: { default: '', busy: '', waiting: '', sleep: '' }
}
export type Prefs = typeof defaults
export type Group = {
  id: string
  name: string
  fold: boolean
  color?: string
  icon?: string
  pinned?: boolean
  sort?: 'recent' | 'name' | 'manual'
}
export type ChatMeta = { chat: string; alias?: string; color?: string; pinned?: true }
export type State = {
  rev: number
  groups: Group[]
  links: { chat: string; group: string }[]
  unfolded: boolean
  hidden: string[]
  order: string[]
  icons: { chat: string; icon: string }[]
  chatMeta: ChatMeta[]
}
export type Slot = { slot: number; bot: string; chat: string }
export type Root = {
  rev: number
  prefs: Prefs
  states: { bot: string; state: State }[]
  slots: Slot[]
}
