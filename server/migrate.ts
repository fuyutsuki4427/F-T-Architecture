// Always inspect a copy. Neither source file is opened for writing.
import { DatabaseSync, backup } from 'node:sqlite'
import { resolve, join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { Store } from './store.ts'
import { prepareBatch } from './parameters.ts'
import type { Row } from './parameters.ts'
import { tagKey } from './platforms.ts'
const [base, legacy, directory, flag] = process.argv.slice(2)
if (!base || !legacy || !directory || (flag && flag !== '--apply'))
  throw Error('用法 node server/migrate.ts 工作台库 TracBase库 全新目录 [--apply]')
const out = resolve(directory)
mkdirSync(out)
async function snapshot(file: string, target: string) {
  const source = new DatabaseSync(resolve(file), { readOnly: true })
  try {
    if (source.prepare('pragma integrity_check').get()?.integrity_check !== 'ok')
      throw Error('源文件完整性检查失败')
    await backup(source, join(out, target))
  } finally {
    source.close()
  }
}
await snapshot(base, 'architecture.before.sqlite')
await snapshot(legacy, 'tracbase.before.sqlite')
const tb = new DatabaseSync(join(out, 'tracbase.before.sqlite'), { readOnly: true })
const version = Number(tb.prepare('pragma user_version').get()?.user_version)
if (![1, 2].includes(version)) throw Error('仅支持 TracBase 结构 1、2')
const rows: Row[] = tb
  .prepare('select name,data from machines order by id')
  .all()
  .map((r) => {
    const data = JSON.parse(String(r.data))
    if (r.name !== data.name) throw Error('TracBase 机型与参数不一致')
    return data
  })
const names =
  version === 2
    ? tb
        .prepare('select name from platforms')
        .all()
        .map((r) => String(r.name))
    : []
tb.close()
const dest = flag ? 'architecture.sqlite' : 'preview.sqlite'
await snapshot(join(out, 'architecture.before.sqlite'), dest)
const s = new Store(join(out, dest), false)
try {
  const state = s.state()
  const similar = (id: string) => id.toUpperCase().replace(/[._-]/g, '')
  const known = new Map(
    [...state.boms.map((x) => x.id), ...state.parameters.map((x) => x.data.name)].map((id) => [
      similar(id),
      id,
    ]),
  )
  const conflicts: string[] = []
  const active = new Set(state.boms.map((b) => b.id))
  const retired = new Set(
    s.db
      .prepare('SELECT DISTINCT id FROM history')
      .all()
      .map((r) => String(r.id))
      .filter((id) => !active.has(id)),
  )
  const imported = rows.map((row) => {
    const id = known.get(similar(row.name))
    if (id && id !== row.name) conflicts.push('近似编码 ' + id + ' / ' + row.name)
    known.set(similar(row.name), row.name)
    if (retired.has(row.name)) conflicts.push('停产历史冲突 ' + row.name)
    const binding = state.bindings.find((x) => x.type === 'vehicle' && x.key === row.name)
    const tag = state.platforms.find((x) => x.id === binding?.platformId)
    if (tag && row.platform && tagKey(row.platform) !== tagKey(tag.name))
      conflicts.push('平台冲突 ' + row.name + ' · ' + tag.name + ' / ' + row.platform)
    return active.has(row.name)
      ? { ...row, ...(tag && !row.platform ? { platform: tag.name } : {}), codes: row.name }
      : row
  })
  const input = { rows: imported, policy: 'reject' }
  const report = rows.length
    ? prepareBatch(s, { ...input, preview: true })
    : { plans: [], errors: [], added: 0 }
  console.log(
    '源参数',
    rows.length,
    '可新增',
    report.added,
    '已有清单',
    state.boms.length,
    '平台标签',
    names.length,
  )
  for (const message of [...conflicts, ...report.errors]) console.error(message)
  if (conflicts.length || report.errors.length)
    throw Error('存在冲突，未导入。请核实后使用新目录重试')
  s.db.exec('BEGIN IMMEDIATE')
  try {
    if (rows.length) {
      const r = prepareBatch(s, {
        ...input,
        preview: false,
        expected: report.plans.map((x) => x.version),
      })
      if (r.errors.length) throw Error(r.errors.join('\n'))
    }
    const tags = new Set(s.state().platforms.map((x) => tagKey(x.name)))
    for (const name of names)
      if (!tags.has(tagKey(name))) {
        s.saveTag({ id: '', name, prefixes: [] })
        tags.add(tagKey(name))
      }
    if (s.state().parameters.length !== state.parameters.length + rows.length)
      throw Error('计数不符')
    s.db.exec(flag ? 'UPDATE meta SET rev=rev+1;COMMIT' : 'ROLLBACK')
  } catch (err) {
    s.db.exec('ROLLBACK')
    throw err
  }
  console.log(flag ? '已生成合并副本，原文件未修改' : '预检完成，写入已回滚', out)
} finally {
  s.db.close()
}
