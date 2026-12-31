import { execFile } from 'node:child_process'
import { join } from 'node:path'
import type { Obj } from '../shared/configuration-types.ts'
import { bad } from '../shared/value-validation.ts'

const cliTimeout = (args: string[]) => {
  if (args[0] === 'agent') return 6500
  if (args[0] === 'bot' && args[1] === 'item') return 6500
  if (args[0] === 'bot' && args[1] === 'list') return 6500
  if (args[0] === 'bot' && args[1] === 'chats' && args[2] === '--bot') return 6500
  return 15000
}
export async function cli(args: string[]): Promise<Obj> {
  if (process.platform !== 'win32' || !process.env.LOCALAPPDATA) bad('此版本仅支持本机 Windows')
  const bin = join(process.env.LOCALAPPDATA!, 'Programs', 'orca', 'resources', 'bin', 'orca.exe')
  return new Promise((resolve, reject) =>
    execFile(
      bin,
      [...args, '--environment', 'local', '--json'],
      {
        encoding: 'utf8',
        windowsHide: true,
        shell: false,
        timeout: cliTimeout(args),
        maxBuffer: 32 * 1024 * 1024
      },
      (e, out) => {
        if (e)
          return reject(
            new Error(
              e.killed
                ? '访问本机 Orca 超时，请稍后重试。'
                : '无法访问本机 Orca，请确认客户端已运行后点刷新。'
            )
          )
        try {
          const x = JSON.parse(out)
          if (x.ok !== true || !x.result) throw Error()
          resolve(x.result)
        } catch {
          reject(new Error('Orca 未返回预期的列表或操作回执。'))
        }
      }
    )
  )
}
