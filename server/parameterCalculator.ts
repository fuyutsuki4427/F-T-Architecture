import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

export type Row = Record<string, string>
export type Machine = {
  id: number
  rev: number
  codes: string[]
  data: Row
}
export type Key = [number, number]
export type Batch = {
  rows: Row[]
  policy: string
  edit?: Key
  expected?: (Key | null)[]
  preview: boolean
  confirmed?: string
}

let cachedFields: Row | undefined

export function fieldLabels(): Row {
  if (!cachedFields) {
    cachedFields = Object.fromEntries(
      (
        JSON.parse(readFileSync(new URL('../src/parameters/fields.json', import.meta.url), 'utf8')) as {
          key: string
          label: string
        }[]
      ).map((f) => [f.key, f.label]),
    )
  }
  return cachedFields
}

export function calculate(action: 'clean' | 'search' | 'read' | 'write', data: unknown) {
  const path = fileURLToPath(
    new URL(
      '../calculator/target/release/ta-calculator' + (process.platform === 'win32' ? '.exe' : ''),
      import.meta.url,
    ),
  )
  const r = spawnSync(path, [action], {
    input: Buffer.isBuffer(data) ? data : JSON.stringify(data),
    windowsHide: true,
    timeout: 45000,
    maxBuffer: 128 * 1024 * 1024,
  })
  if (r.error) throw Error('离线参数组件未就绪或处理超时，请核对安装包并缩小批次')
  if (r.status !== 0) throw Error(r.stderr.toString().slice(0, 450) || '处理参数失败')
  return action === 'write' ? r.stdout : JSON.parse(r.stdout.toString())
}
