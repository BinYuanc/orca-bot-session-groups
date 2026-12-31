import { execFileSync } from 'node:child_process'
import { createServer, type Server, type Socket } from 'node:net'
import { randomBytes, randomUUID, createHash, timingSafeEqual } from 'node:crypto'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import {
  existsSync,
  mkdirSync,
  lstatSync,
  realpathSync,
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync
} from 'node:fs'

const LEASE = 20000,
  TTL = 5 * 60_000,
  MAX = 1024 * 1024,
  MAX_PENDING = 12,
  MAX_RECORDS = 60
const METHODS = ['read_groups', 'propose_changes', 'proposal_status', 'cancel_proposal']
const shape = (x: any, keys: string[]) =>
  x !== null &&
  typeof x === 'object' &&
  !Array.isArray(x) &&
  Object.keys(x).every((k) => keys.includes(k))
const id = (x: any) =>
  typeof x === 'string' && x.length > 0 && x.length <= 512 && !/[\x00-\x1f\x7f]/.test(x)
const hash = (x: any) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const equalToken = (a: any, b: string) =>
  typeof a === 'string' &&
  /^[a-f0-9]{64}$/.test(a) &&
  timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'))
const terminal = new Set([
  'applied',
  'rejected',
  'expired',
  'cancelled',
  'conflict',
  'failed',
  'undone'
])
const shortError = (code: string, message: string) => Object.assign(new Error(message), { code })
const reject = (message = '连接不可用，请打开 Orca 会话分组并开启主聊天操控。') => {
  throw shortError('NOT_CONNECTED', message)
}
type Proposal = {
  id: string
  requestId: string
  requestHash: string
  generation: number
  bot: string
  revision: number
  operations: any[]
  status: string
  preview: any[]
  digest: string
  createdAt: number
  expiresAt: number
  reason?: string
  receipt?: { revision: number }
  internalReceipt?: string
  committing?: boolean
  inFlight?: boolean
}

export function makeBridge(
  api: any,
  options: { directory?: string; now?: () => number; lease?: number } = {}
) {
  const now = options.now ?? Date.now,
    lease = options.lease ?? LEASE
  const directory =
    options.directory ?? join(homedir(), 'AppData', 'Local', 'OrcaSessionGroupsBridge', 'v1')
  const file = join(directory, 'endpoint.json')
  let cancelStart: (() => void) | null = null
  let enabled = false,
    auto = false,
    generation = 0,
    server: Server | null = null,
    token = '',
    pipe = '',
    published = false,
    expiresAt = 0,
    leaseTimer: any = null,
    starting: Promise<void> | null = null,
    closed = false
  const seen = new Map<string, { hash: string; proposalId: string }>()
  let proposals: Proposal[] = [],
    catalog: { id: string; name: string }[] = [],
    catalogAt = 0,
    connections = new Set<Socket>()

  const protectDirectory = (path: string) => {
    if (process.platform !== 'win32') throw Error('LOCAL_WINDOWS_ONLY')
    const ps = join(
      process.env.SystemRoot ?? 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe'
    )
    const q = "'" + path.replace(/'/g, "''") + "'"
    const script =
      "$ErrorActionPreference='Stop'; $p=" +
      q +
      "; $sid=[System.Security.Principal.WindowsIdentity]::GetCurrent().User; $old=[System.IO.Directory]::GetAccessControl($p); if($old.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $sid.Value){throw 'bridge directory is not owned by current user'}; $acl=New-Object System.Security.AccessControl.DirectorySecurity; $acl.SetOwner($sid); $acl.SetAccessRuleProtection($true,$false); foreach($x in @($sid,(New-Object System.Security.Principal.SecurityIdentifier('S-1-5-18')),(New-Object System.Security.Principal.SecurityIdentifier('S-1-5-32-544')))){ $rule=New-Object System.Security.AccessControl.FileSystemAccessRule($x,'FullControl','ContainerInherit,ObjectInherit','None','Allow'); $acl.AddAccessRule($rule) }; [System.IO.Directory]::SetAccessControl($p,$acl); $check=[System.IO.Directory]::GetAccessControl($p); if(!$check.AreAccessRulesProtected){throw 'ACL inheritance remains'}; $expected=@($sid.Value,'S-1-5-18','S-1-5-32-544'); foreach($r in $check.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier])){if($r.IdentityReference.Value -notin $expected){throw 'Unexpected bridge ACL'}}"
    execFileSync(ps, ['-NoProfile', '-NonInteractive', '-Command', script], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 5000,
      shell: false
    })
  }

  const strictDirectory = () => {
    const parent = dirname(directory)
    if (!existsSync(parent)) mkdirSync(parent, { recursive: true, mode: 0o700 })
    for (const path of [parent, directory]) {
      if (!existsSync(path)) mkdirSync(path, { mode: 0o700 })
      const s = lstatSync(path)
      if (
        s.isSymbolicLink() ||
        !s.isDirectory() ||
        resolve(realpathSync(path)).toLowerCase() !== resolve(path).toLowerCase()
      )
        throw Error('UNSAFE_DIRECTORY')
    }
  }
  const deleteEndpoint = (own: string) => {
    try {
      if (!existsSync(file)) return
      const s = lstatSync(file)
      if (!s.isFile() || s.isSymbolicLink() || s.size > 2048) return
      const d = JSON.parse(readFileSync(file, 'utf8'))
      if (d.token === own) unlinkSync(file)
    } catch {}
  }
  const expire = () => {
    for (const p of proposals)
      if (!terminal.has(p.status) && !p.committing && now() > p.expiresAt) {
        p.status = 'expired'
        p.operations = []
        p.reason = '提案已过期，请重新读取配置。'
      }
  }
  const publicProposal = (p: Proposal, withPreview = true) => ({
    id: p.id,
    proposalId: p.id,
    bot: p.bot,
    revision: p.revision,
    status: p.status,
    preview: withPreview ? p.preview : [],
    digest: p.digest,
    createdAt: p.createdAt,
    expiresAt: p.expiresAt,
    ...(p.reason ? { reason: p.reason } : {}),
    ...(p.receipt ? { receipt: p.receipt } : {}),
    canUndo:
      p.status === 'applied' &&
      !!p.internalReceipt &&
      p.generation === generation &&
      enabled &&
      !p.inFlight,
    inFlight: !!p.inFlight
  })
  const prune = () => {
    expire()
    if (proposals.length >= MAX_RECORDS)
      proposals = proposals
        .filter((p) => !terminal.has(p.status) || (p.status === 'applied' && p.internalReceipt))
        .slice(-MAX_RECORDS + MAX_PENDING)
  }
  const invalidate = (why: string) => {
    generation++
    seen.clear()
    for (const p of proposals)
      if (!terminal.has(p.status) && !p.committing) {
        p.status = 'cancelled'
        p.operations = []
        p.reason = why
      }
  }
  const disconnect = () => {
    if (cancelStart) {
      cancelStart()
      cancelStart = null
    }
    if (leaseTimer) clearTimeout(leaseTimer)
    leaseTimer = null
    const own = token
    published = false
    expiresAt = 0
    token = ''
    pipe = ''
    for (const s of connections) s.destroy()
    connections.clear()
    const old = server
    server = null
    if (old)
      try {
        old.close()
      } catch {}
    if (own) deleteEndpoint(own)
  }
  const authority = (g: number, t: string) => {
    if (
      !enabled ||
      g !== generation ||
      !token ||
      !equalToken(t, token) ||
      !published ||
      now() > expiresAt
    )
      reject('连接授权已变化或面板未在线。请重新连接。')
  }
  const check = (p: Proposal, g: number, t: string) => {
    authority(g, t)
    if (p.generation !== g || p.status !== 'pending' || now() > p.expiresAt)
      throw shortError('STALE', '提案已变化或过期，请重新读取配置。')
  }
  const catalogRefresh = async (force = false) => {
    if (!force && catalogAt && now() - catalogAt < 30_000) return catalog
    const v = await api.bots()
    catalog = v.map((b: any) => ({ id: b.id, name: b.name }))
    catalogAt = now()
    return catalog
  }
  const find = (args: any) => {
    if (!shape(args, ['proposalId']) || !id(args.proposalId))
      throw shortError('INVALID', '提案 ID 无效。')
    const p = proposals.find((x) => x.id === args.proposalId && x.generation === generation)
    if (!p) throw shortError('NOT_FOUND', '提案不存在或授权已失效。')
    return p
  }
  const apply = async (p: Proposal, g: number, t: string) => {
    if (p.inFlight) throw shortError('IN_PROGRESS', '提案正在处理。')
    check(p, g, t)
    p.inFlight = true
    try {
      const v = await api.bridgeApply({
        bot: p.bot,
        revision: p.revision,
        operations: p.operations,
        expectedPreview: p.preview,
        guard: () => {
          check(p, g, t)
          p.committing = true
        }
      })
      p.status = 'applied'
      p.receipt = { revision: v.revision }
      p.internalReceipt = v.receipt
      p.operations = []
      for (const x of proposals) if (x !== p) x.internalReceipt = undefined
    } catch {
      if (!terminal.has(p.status)) {
        p.status = 'conflict'
        p.reason = '配置、会话或连接授权已变化，未确认执行。请重新读取配置。'
        p.operations = []
      }
    } finally {
      p.inFlight = false
      p.committing = false
    }
    return publicProposal(p)
  }
  const prepare = async (p: Proposal, g: number, t: string) => {
    try {
      authority(g, t)
      const v = await api.bridgePlan({ bot: p.bot, revision: p.revision, operations: p.operations })
      authority(g, t)
      if (p.status !== 'preparing' || now() > p.expiresAt) return expire()
      if (
        !Array.isArray(v.preview) ||
        v.preview.length > 100 ||
        Buffer.byteLength(JSON.stringify(v.preview)) > 12000
      )
        throw Error('PREVIEW_TOO_LARGE')
      p.preview = v.preview.map((r: any) => ({
        kind: r.kind,
        label: r.label,
        before: r.before,
        after: r.after
      }))
      p.digest = hash([p.id, g, p.revision, p.preview, p.requestHash])
      p.status = 'pending'
      if (auto) await apply(p, g, t)
    } catch {
      if (!terminal.has(p.status)) {
        p.status = 'failed'
        p.reason = '无法验证提案。请核对 Bot、会话 ID、版本、参数或图片限制后重试。'
        p.operations = []
      }
    }
  }
  const request = async (method: string, args: any, g: number, t: string) => {
    authority(g, t)
    expire()
    if (method === 'read_groups') {
      if (!shape(args, ['bot']) || ('bot' in args && !id(args.bot)))
        throw shortError('INVALID', '请使用真实 Bot ID。')
      if (!('bot' in args)) {
        const list = await catalogRefresh(true)
        authority(g, t)
        return {
          bots: list,
          scope: '所有已接入的本机 Bot；无法证明调用来自主聊天',
          hint: '使用返回的 Bot ID 读取具体分组与修订号。'
        }
      }
      const result = await api.bridgeSnapshot({ bot: args.bot })
      authority(g, t)
      return result
    }
    if (method === 'propose_changes') {
      if (
        !shape(args, ['bot', 'revision', 'requestId', 'operations']) ||
        !id(args.bot) ||
        !id(args.requestId) ||
        !Number.isSafeInteger(args.revision) ||
        args.revision < 0 ||
        !Array.isArray(args.operations) ||
        args.operations.length < 1 ||
        args.operations.length > 50
      )
        throw shortError('INVALID', '提案参数无效。')
      const requestHash = hash([args.bot, args.revision, args.operations])
      const old = proposals.find((x) => x.generation === g && x.requestId === args.requestId)
      if (old) {
        if (old.requestHash !== requestHash)
          throw shortError('ID_REUSE', '请求 ID 已用于不同操作。')
        return publicProposal(old)
      }
      const prior = seen.get(args.requestId)
      if (prior) {
        if (prior.hash !== requestHash) throw shortError('ID_REUSE', '请求 ID 已用于不同操作。')
        throw shortError('RECEIPT_EXPIRED', '旧请求已归档，不会重新执行。请读取新配置。')
      }
      if (seen.size >= 200) throw shortError('SESSION_LIMIT', '本次连接请求已满，请重新启用连接。')
      prune()
      if (
        proposals.filter((x) => !terminal.has(x.status)).length >= MAX_PENDING ||
        proposals.length >= MAX_RECORDS
      )
        throw shortError('QUEUE_FULL', '待处理提案过多。请先处理已有提案。')
      const p: Proposal = {
        id: randomUUID(),
        requestId: args.requestId,
        requestHash,
        generation: g,
        bot: args.bot,
        revision: args.revision,
        operations: structuredClone(args.operations),
        status: 'preparing',
        preview: [],
        digest: '',
        createdAt: now(),
        expiresAt: now() + TTL
      }
      seen.set(p.requestId, { hash: requestHash, proposalId: p.id })
      proposals.push(p)
      void prepare(p, g, t)
      return publicProposal(p)
    }
    const p = find(args)
    if (method === 'proposal_status') return publicProposal(p)
    if (method === 'cancel_proposal') {
      if (p.committing || terminal.has(p.status))
        throw shortError('NOT_CANCELLABLE', '此提案已提交或结束，无法取消。')
      p.status = 'cancelled'
      p.operations = []
      p.reason = '已取消。'
      return publicProposal(p)
    }
    throw shortError('INVALID', '未知工具。')
  }
  const reply = (socket: Socket, reply: any) => {
    if (socket.destroyed) return
    let s = JSON.stringify(reply)
    if (Buffer.byteLength(s) > MAX)
      s = JSON.stringify({
        ok: false,
        error: { code: 'RESPONSE_TOO_LARGE', message: '返回内容超过限制，请缩小范围。' }
      })
    socket.end(s + '\n')
  }
  const connect = (socket: Socket, g: number) => {
    if (connections.size >= 8) {
      socket.destroy()
      return
    }
    connections.add(socket)
    socket.once('close', () => connections.delete(socket))
    socket.setTimeout(21000, () => socket.destroy())
    let chunks: Buffer[] = [],
      size = 0,
      handled = false
    socket.on('error', () => {})
    socket.on('data', (buf: Buffer) => {
      if (handled) return
      size += buf.length
      if (size > MAX || buf.indexOf(0) >= 0) {
        handled = true
        return reply(socket, {
          ok: false,
          error: { code: 'INVALID', message: '请求过大或格式无效。' }
        })
      }
      chunks.push(buf)
      if (!buf.includes(10)) return
      handled = true
      let x: any
      try {
        x = JSON.parse(Buffer.concat(chunks).toString('utf8').trim())
        if (
          !shape(x, ['v', 'token', 'method', 'args']) ||
          x.v !== 1 ||
          !METHODS.includes(x.method) ||
          !equalToken(x.token, token)
        )
          throw Error()
      } catch {
        return reply(socket, {
          ok: false,
          error: { code: 'UNAUTHORIZED', message: '请求无效或授权失效。' }
        })
      }
      request(x.method, x.args, g, x.token).then(
        (result) => reply(socket, { ok: true, result }),
        (e) =>
          reply(socket, {
            ok: false,
            error: {
              code: [
                'NOT_CONNECTED',
                'INVALID',
                'NOT_FOUND',
                'ID_REUSE',
                'RECEIPT_EXPIRED',
                'SESSION_LIMIT',
                'QUEUE_FULL',
                'STALE',
                'IN_PROGRESS',
                'NOT_CANCELLABLE'
              ].includes(e?.code)
                ? e.code
                : 'FAILED',
              message: [
                'NOT_CONNECTED',
                'INVALID',
                'NOT_FOUND',
                'ID_REUSE',
                'RECEIPT_EXPIRED',
                'SESSION_LIMIT',
                'QUEUE_FULL',
                'STALE',
                'IN_PROGRESS',
                'NOT_CANCELLABLE'
              ].includes(e?.code)
                ? e.message
                : '无法完成请求，请重新读取当前配置。'
            }
          })
      )
    })
  }
  const publish = () => {
    strictDirectory()
    const d = JSON.stringify({ v: 1, pipe, token, expiresAt })
    const temp = join(directory, 'endpoint-' + randomBytes(12).toString('hex') + '.tmp')
    if (existsSync(file)) {
      const s = lstatSync(file)
      if (!s.isFile() || s.isSymbolicLink() || s.size > 2048) throw Error('UNSAFE_ENDPOINT')
    }
    try {
      writeFileSync(temp, d, { flag: 'wx', mode: 0o600 })
      renameSync(temp, file)
      published = true
    } catch (e) {
      try {
        unlinkSync(temp)
      } catch {}
      throw e
    }
  }
  const heartbeat = () => {
    if (!enabled || closed) return Promise.resolve()
    if (starting)
      return starting.then(() => {
        if (enabled && !published && !closed) return heartbeat()
      })
    if (server && published) {
      if (expiresAt - now() > lease / 2) return Promise.resolve()
      expiresAt = now() + lease
      try {
        publish()
      } catch {
        invalidate('连接描述符无法更新。')
        disconnect()
        return Promise.resolve()
      }
      if (leaseTimer) clearTimeout(leaseTimer)
      leaseTimer = setTimeout(() => {
        invalidate('面板离线，提案失效。')
        disconnect()
      }, lease + 20)
      leaseTimer.unref?.()
      return Promise.resolve()
    }
    try {
      strictDirectory()
      if (!options.directory) protectDirectory(dirname(directory))
      protectDirectory(directory)
      strictDirectory()
    } catch {
      invalidate('无法建立仅当前用户可访问的连接目录。')
      disconnect()
      return Promise.resolve()
    }
    const g = generation,
      t = randomBytes(32).toString('hex'),
      p = '\\\\.\\pipe\\orca-session-groups-' + randomBytes(16).toString('hex')
    token = t
    pipe = p
    expiresAt = now() + lease
    starting = new Promise<void>((resolveStart) => {
      cancelStart = resolveStart
      const srv = createServer((s) => connect(s, g))
      server = srv
      srv.unref()
      srv.on('error', () => {
        if (server === srv) {
          invalidate('本机连接失败。')
          disconnect()
        }
        resolveStart()
      })
      srv.listen(p, () => {
        if (!enabled || g !== generation || server !== srv || closed) {
          try {
            srv.close()
          } catch {}
          resolveStart()
          return
        }
        try {
          publish()
          leaseTimer = setTimeout(() => {
            invalidate('面板离线，提案失效。')
            disconnect()
          }, lease + 20)
          leaseTimer.unref?.()
        } catch {
          invalidate('本机连接目录不可用。')
          disconnect()
        }
        resolveStart()
      })
    }).finally(() => {
      starting = null
      cancelStart = null
    })
    return starting
  }
  const info = async () => {
    expire()
    await heartbeat()
    let rev: number | null = null
    if (proposals.some((p) => p.status === 'applied' && p.internalReceipt))
      try {
        rev = await api.bridgeRevision()
      } catch {}
    const result = {
      enabled,
      auto,
      connected: published && now() < expiresAt,
      bots: catalog,
      proposals: [
        ...proposals.filter((p) => !terminal.has(p.status)),
        ...proposals.filter((p) => terminal.has(p.status)).slice(-6)
      ]
        .reverse()
        .map((p) => ({
          ...publicProposal(p),
          canUndo: publicProposal(p).canUndo && rev === p.receipt?.revision
        })),
      pendingCount: proposals.filter((p) => p.status === 'pending').length
    }
    return result
  }
  return {
    info,
    async configure(p: any) {
      if (
        !shape(p, ['enabled', 'auto']) ||
        typeof p.enabled !== 'boolean' ||
        typeof p.auto !== 'boolean' ||
        (p.auto && !p.enabled)
      )
        throw Error('连接或自主执行设置无效。')
      // Invalidate synchronously, never behind business serialization.
      invalidate('连接或自主执行授权已变更，旧提案取消。')
      disconnect()
      enabled = p.enabled
      auto = p.enabled && p.auto
      await heartbeat()
      return info()
    },
    async approve(p: any) {
      if (!shape(p, ['id', 'digest']) || !id(p.id) || typeof p.digest !== 'string')
        throw Error('请先查看提案。')
      const x = proposals.find(
        (x) => x.id === p.id && x.digest === p.digest && x.generation === generation
      )
      if (!x || !p.digest || x.status !== 'pending') throw Error('提案已失效，请重新读取配置。')
      return apply(x, generation, token)
    },
    async reject(p: any) {
      if (!shape(p, ['id', 'digest']) || !id(p.id) || typeof p.digest !== 'string')
        throw Error('请先查看提案。')
      const x = proposals.find(
        (x) => x.id === p.id && x.digest === p.digest && x.generation === generation
      )
      if (!x || x.status !== 'pending' || x.committing) throw Error('提案已失效或已经提交。')
      x.status = 'rejected'
      x.operations = []
      x.reason = '面板用户已拒绝。'
      return publicProposal(x)
    },
    async undo(p: any) {
      if (!shape(p, ['id', 'digest']) || !id(p.id) || typeof p.digest !== 'string')
        throw Error('回执无效。')
      const x = proposals.find(
        (x) => x.id === p.id && x.digest === p.digest && x.generation === generation
      )
      if (
        !x ||
        x.status !== 'applied' ||
        !x.internalReceipt ||
        !x.receipt ||
        !enabled ||
        x.inFlight
      )
        throw Error('回执已过期。')
      const g = generation,
        t = token
      x.inFlight = true
      try {
        await api.bridgeUndo({
          receipt: x.internalReceipt,
          expectedRevision: x.receipt.revision,
          guard: () => authority(g, t)
        })
        x.status = 'undone'
        x.internalReceipt = undefined
        return publicProposal(x)
      } finally {
        x.inFlight = false
      }
    },
    close() {
      closed = true
      enabled = false
      auto = false
      invalidate('连接已关闭。')
      disconnect()
    }
  }
}
