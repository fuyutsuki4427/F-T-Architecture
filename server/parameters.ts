import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { correct } from './actions.ts'
import { valid } from './domain.ts'
import { tagKey, normalize } from './platforms.ts'
import type { Store } from './store.ts'
export type Row = Record<string, string>
export type Machine = { id: number; rev: number; data: Row }
type Key = [number, number]
type Step = { action: string; details: string[]; version: Key | null }
export type Batch = {
  rows: Row[]
  policy: string
  edit?: Key
  expected?: (Key | null)[]
  preview: boolean
  confirmed?: string
}
function assert(ok: unknown, msg: string): asserts ok {
  if (!ok) throw Error(msg)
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
export function initParameters(s: Store) {
  const db = s.db
  db.exec(`CREATE TABLE IF NOT EXISTS parameters(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE,rev INTEGER NOT NULL DEFAULT 1,body TEXT NOT NULL);
 CREATE TRIGGER IF NOT EXISTS vehicle_tag_insert AFTER INSERT ON docs WHEN NEW.kind='bindings' AND substr(NEW.key,1,8)='vehicle:' BEGIN UPDATE parameters SET rev=rev+1 WHERE name=substr(NEW.key,9); END;
 CREATE TRIGGER IF NOT EXISTS vehicle_tag_delete AFTER DELETE ON docs WHEN OLD.kind='bindings' AND substr(OLD.key,1,8)='vehicle:' BEGIN UPDATE parameters SET rev=rev+1 WHERE name=substr(OLD.key,9); END;`)
  if (!s.demo || s.read('migration', 'parameters1')) return
  db.exec('BEGIN IMMEDIATE')
  try {
    const samples: Row[] = JSON.parse(readFileSync(new URL('examples.json', import.meta.url), 'utf8'))
    const add = db.prepare('INSERT OR IGNORE INTO parameters(name,body) VALUES(?,?)')
    for (const { name, platform, ...data } of samples) {
      add.run(name, JSON.stringify(data))
      if (platform && !s.read('bindings', 'vehicle:' + name)) {
        const tag = s.db
          .prepare("SELECT key,body FROM docs WHERE kind='platforms'")
          .all()
          .find((row) => tagKey(JSON.parse(String(row.body)).name) === tagKey(platform))
        const id = tag ? String(tag.key) : s.saveTag({ id: '', name: platform, prefixes: [] }).id
        s.bind('vehicle', name, id)
      }
    }
    // Minimal paired demos without inventing powertrain specifications.
    for (const id of ['SIM-A-0001', 'SIM-ROPS', 'SIM-EV-CAB', 'SIM-EV-ROPS'])
      if (s.read('boms', id))
        add.run(
          id,
          JSON.stringify({
            cab: id.includes('ROPS') ? '安全架' : '驾驶室',
            engine: id.includes('EV') ? '纯电' : '柴油',
            source: '模拟数据 · 整机联查示例',
          }),
        )
    s.put('migration', 'parameters1', { done: true })
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
export function machines(s: Store): Machine[] {
  return s.db
    .prepare(
      `SELECT p.*,json_extract(t.body,'$.name') as platform FROM parameters p
 LEFT JOIN docs b ON b.kind='bindings' AND b.key='vehicle:'||p.name
 LEFT JOIN docs t ON t.kind='platforms' AND json_extract(b.body,'$.platformId')=t.key ORDER BY p.id DESC`,
    )
    .all()
    .map((r) => ({
      id: Number(r.id),
      rev: Number(r.rev),
      data: {
        ...JSON.parse(String(r.body)),
        name: r.name,
        ...(r.platform ? { platform: r.platform } : {}),
      },
    }))
}
function pick(rows: Machine[], keys: Key[]) {
  const map = new Map(rows.map((m) => [m.id, m]))
  assert(Array.isArray(keys) && keys.length <= 20000, '选择范围无效')
  return keys.map(([id, rev]) => {
    const row = map.get(id)
    assert(row && row.rev === rev, '参数已更新，请重新加载')
    return row
  })
}
export function parameterRequest(s: Store, action: string, p: any) {
  if (action === 'read') return calculate('read', p)
  const rows = machines(s)
  if (action === 'library')
    return [s.demo ? '模拟库 · 持久保存' : '本机正式库', rows, s.state().platforms.map((t) => t.name)]
  if (action === 'search')
    return calculate('search', { rows, query: p.query, rank: p.rank, rules: p.rules })
  if (action === 'export_sheet') {
    const selected = pick(rows, p.selection)
    assert(p.mode === 'template' || selected.length, '请选择机型')
    return calculate('write', { rows: selected.map((m) => m.data), keys: p.keys, mode: p.mode })
  }
  const db = s.db
  db.exec('BEGIN IMMEDIATE')
  try {
    if (action === 'remove') {
      const selected = pick(machines(s), p.keys)
      for (const m of selected) {
        db.prepare('DELETE FROM parameters WHERE id=?').run(m.id)
        if (!s.read('boms', m.data.name)) s.bind('vehicle', m.data.name, '')
      }
      db.exec('UPDATE meta SET rev=rev+1; COMMIT')
      return true
    }
    assert(action === 'save', '未知操作')
    const result = prepareBatch(s, p)
    if (p.preview || result.errors.length) db.exec('ROLLBACK')
    else db.exec((result.added + result.updated ? 'UPDATE meta SET rev=rev+1;' : '') + 'COMMIT')
    return result
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
export function prepareBatch(s: Store, p: Batch) {
  const { rows, policy, edit, expected, preview } = p
  assert(
    Array.isArray(rows) &&
      rows.length > 0 &&
      rows.length <= 10000 &&
      (!edit || rows.length === 1) &&
      ['reject', 'fill', 'merge', 'skip'].includes(policy),
    '请提交 1～10000 条参数',
  )
  assert(preview || expected?.length === rows.length, '请先校验数据')
  const db = s.db,
    state = s.state(),
    params = machines(s)
  const old = new Map(params.map((m) => [m.data.name, m]))
  const existing = new Map(
    [...old.keys(), ...state.boms.map((b) => b.id)].map((k) => [k.toUpperCase(), k]),
  )
  const history = new Set(
    db
      .prepare('SELECT DISTINCT id FROM history')
      .all()
      .map((r) => String(r.id)),
  )
  const tags = new Map(state.platforms.map((t) => [tagKey(t.name), t]))
  const bound = new Map(
    state.bindings
      .filter((b) => b.type === 'vehicle')
      .map((b) => [b.key, state.platforms.find((t) => t.id === b.platformId)?.name]),
  )
  const seen = new Set<string>()
  const clean: { Ok?: Row; Err?: string }[] = calculate('clean', rows)
  const report = { added: 0, updated: 0, skipped: 0, errors: [] as string[], plans: [] as Step[] }
  const fields: Row = Object.fromEntries(
    (
      JSON.parse(readFileSync(new URL('../src/parameters/fields.json', import.meta.url), 'utf8')) as {
        key: string
        label: string
      }[]
    ).map((f) => [f.key, f.label]),
  )
  const apply: (() => void)[] = []
  for (const [i, r] of clean.entries()) {
    const step: Step = { action: '', details: [], version: null }
    report.plans.push(step)
    try {
      assert(r.Ok, r.Err || '缺少参数')
      const { name, ...input } = r.Ok
      assert(valid(name), '请使用整机唯一编码（最多 80 位英文字母、数字、点、短横线或下划线）')
      const key = name.toUpperCase()
      assert(!seen.has(key), '批内机型重复')
      seen.add(key)
      const record = old.get(name)
      assert(
        !existing.has(key) || record || existing.get(key) === name,
        '与已有整机仅大小写不同，请核实',
      )
      assert(!s.read('formerVehicle', name), '此编码已经更正，请核对新编码')
      assert(record || !history.has(name) || s.read('boms', name), '该编码有停产历史，请核实')
      if (edit) {
        const m = pick(params, [edit])[0]
        if (m.data.name !== name) {
          assert(
            !record &&
              !s.read('boms', m.data.name) &&
              !s.read('boms', name) &&
              !bound.has(name) &&
              !history.has(name),
            '已有关联清单或目标编码已占用，请从整机库更正',
          )
          assert(preview || p.confirmed === m.data.name, '请输入原编码确认')
        }
      }
      const current = edit ? pick(params, [edit])[0] : record
      const previous = current?.data.name ?? name
      const platform = bound.get(previous) || ''
      const version: Key | null = current
        ? [current.id, current.rev]
        : platform || s.read('boms', name)
          ? [-1, state.rev]
          : null
      step.version = version
      assert(
        preview || JSON.stringify(expected![i]) === JSON.stringify(version),
        '库中机型已变更，请重新校验',
      )
      if (record && !edit) {
        assert(policy !== 'reject', '机型已存在')
        if (policy === 'skip') {
          report.skipped++
          step.action = '跳过已有'
          continue
        }
      }
      const before = current?.data ?? { name, ...(platform ? { platform } : {}) }
      const next: Row = edit ? { name, ...(platform ? { platform } : {}), ...input } : { ...before }
      if (!edit)
        for (const [k, v] of Object.entries(input)) {
          if (policy === 'fill' && before[k] && before[k] !== v)
            step.details.push(fields[k] + ' 保留 ' + before[k] + '，传入 ' + v)
          else next[k] = v
        }
      if (next.platform) {
        const label = normalize(next.platform)
        assert(
          label.length <= 32 && !['未标注', '未判定', '全部平台', '按前缀识别'].includes(label),
          '平台名称不可用或超过 32 字',
        )
        next.platform = tags.get(tagKey(label))?.name ?? label
      }
      if (next.minMass && next.maxMass)
        assert(+next.minMass <= +next.maxMass, '最小使用质量大于最大使用质量')
      const differences = Object.keys(fields).filter((k) => before[k] !== next[k])
      for (const k of differences)
        step.details.push(fields[k] + ' ' + (before[k] ?? '—') + ' → ' + (next[k] ?? '—'))
      if (current && !differences.length) {
        report.skipped++
        step.action = '无变化'
        continue
      }
      if (current) {
        report.updated++
        step.action = '更新'
      } else {
        report.added++
        step.action = s.read('boms', name) ? '补入参数' : '新增'
      }
      apply.push(() => {
        const { name: id, platform: title, ...data } = next
        if (previous !== id) {
          s.put('engineering', 'main', correct(state.engineering, previous, id, true))
          s.put('formerVehicle', previous, { id })
          s.bind('vehicle', previous, '')
        }
        if (current)
          db.prepare('UPDATE parameters SET name=?,body=?,rev=rev+1 WHERE id=?').run(
            id,
            JSON.stringify(data),
            current.id,
          )
        else db.prepare('INSERT INTO parameters(name,body) VALUES(?,?)').run(id, JSON.stringify(data))
        if (title !== platform || previous !== id) {
          let t = title ? tags.get(tagKey(title)) : undefined
          if (title && !t) {
            t = s.saveTag({ id: '', name: title, prefixes: [] })
            tags.set(tagKey(title), t)
          }
          s.bind('vehicle', id, t?.id ?? '')
        }
      })
    } catch (e) {
      report.errors.push('第 ' + (i + 1) + ' 行 · ' + (e as Error).message)
    }
  }
  if (!preview && !report.errors.length) for (const write of apply) write()
  return report
}
