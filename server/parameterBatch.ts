import { valid } from './domain.ts'
import { tagKey, normalize } from './platforms.ts'
import { calculate, fieldLabels } from './parameterCalculator.ts'
import type { Batch, Key, Machine, Row } from './parameterCalculator.ts'
import type { Store } from './store.ts'

type Step = { action: string; details: string[]; version: Key | null }

const parseCodes = (value = '') => [
  ...new Set(
    value
      .split(/[\r\n,，、;；]+/)
      .map((code) => code.trim())
      .filter(Boolean),
  ),
]

function plainNumber(value: string | undefined) {
  if (value && /^\d+(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value))) return Number(value)
}

export function assert(ok: unknown, msg: string): asserts ok {
  if (!ok) throw Error(msg)
}

export function pick(rows: Machine[], keys: Key[]) {
  const map = new Map(rows.map((m) => [m.id, m]))
  assert(Array.isArray(keys) && keys.length <= 20000, '选择范围无效')
  return keys.map(([id, rev]) => {
    const row = map.get(id)
    assert(row && row.rev === rev, '参数已更新，请重新加载')
    return row
  })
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
    params = state.parameters
  const old = new Map(params.map((m) => [m.data.name, m]))
  const modelsByName = new Map(params.map((m) => [m.data.name.toUpperCase(), m]))
  const owners = new Map(
    params.flatMap((m) => m.codes.map((code) => [code.toUpperCase(), { code, id: m.id }] as const)),
  )
  const boms = new Map(state.boms.map((b) => [b.id.toUpperCase(), b.id]))
  const former = new Set(
    db
      .prepare("SELECT key FROM docs WHERE kind='formerVehicle'")
      .all()
      .map((r) => String(r.key).toUpperCase()),
  )
  const history = new Set(
    db
      .prepare('SELECT DISTINCT id FROM history')
      .all()
      .map((r) => String(r.id).toUpperCase()),
  )
  const tags = new Map(state.platforms.map((t) => [tagKey(t.name), t]))
  const seen = new Set<string>()
  const seenCodes = new Set<string>()
  const clean: { Ok?: Row; Err?: string }[] = calculate('clean', rows)
  const report = { added: 0, updated: 0, skipped: 0, errors: [] as string[], plans: [] as Step[] }
  const fields = fieldLabels()
  const apply: (() => void)[] = []
  for (const [i, r] of clean.entries()) {
    const step: Step = { action: '', details: [], version: null }
    report.plans.push(step)
    try {
      assert(r.Ok, r.Err || '缺少参数')
      const { name, codes: codeText, ...input } = r.Ok
      assert(name.length > 0 && [...name].length <= 128 && !/[\r\n\0]/.test(name), '机型名称无效')
      const key = name.toUpperCase()
      assert(!seen.has(key), '批内机型重复')
      seen.add(key)
      const record = old.get(name)
      const current = edit ? pick(params, [edit])[0] : record
      const named = modelsByName.get(key)
      assert(
        !named || named.id === current?.id || named.data.name === name,
        '与已有机型仅大小写不同，请核实',
      )
      assert(!edit || !record || record.id === current?.id, '机型已存在')
      const incoming = parseCodes(codeText)
      for (const code of incoming) {
        assert(valid(code), '整机唯一编码仅支持最多 80 位英文字母、数字、点、短横线或下划线')
        const folded = code.toUpperCase()
        assert(!seenCodes.has(folded), '批内整机唯一编码重复')
        seenCodes.add(folded)
        const owner = owners.get(folded)
        if (owner && owner.id !== current?.id) {
          assert(owner.code === code, '与已有整机唯一编码仅大小写不同')
          throw Error('整机唯一编码已归属其他机型')
        }
        const bom = boms.get(folded)
        assert(!bom || bom === code, '与现有整机仅大小写不同，请核实')
        assert(!former.has(folded), '此编码已经更正，请核对新编码')
        assert(!history.has(folded) || bom || owner, '该编码有停产历史，请核实')
      }
      const platform = current?.data.platform
      const version: Key | null = current ? [current.id, current.rev] : null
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
      const before = current?.data ?? { name }
      const platformProvided = Object.hasOwn(rows[i], 'platform')
      const next: Row = edit
        ? { name, ...(!platformProvided && platform ? { platform } : {}), ...input }
        : { ...before }
      if (!edit)
        for (const [k, v] of Object.entries(input)) {
          if (policy === 'fill' && before[k] && before[k] !== v)
            step.details.push(fields[k] + ' 保留 ' + before[k] + '，传入 ' + v)
          else next[k] = v
        }
      const existingCodes = current?.codes ?? []
      const codesProvided = Object.hasOwn(rows[i], 'codes')
      let codes = existingCodes
      if (edit || (policy === 'merge' && codesProvided) || !current) {
        codes = incoming
      } else if (policy === 'fill' && codesProvided) {
        const existingKeys = new Set(existingCodes.map((code) => code.toUpperCase()))
        codes = [
          ...existingCodes,
          ...incoming.filter((code) => !existingKeys.has(code.toUpperCase())),
        ]
        if (
          existingCodes.length &&
          (incoming.length !== existingCodes.length ||
            incoming.some((c) => !existingCodes.includes(c)))
        )
          step.details.push(
            '整机唯一编码 保留 ' +
              existingCodes.join(', ') +
              '，传入 ' +
              (incoming.join(', ') || '—'),
          )
      }
      if (codes.length) next.codes = codes.toSorted().join(', ')
      else delete next.codes
      if (next.platform) {
        const label = normalize(next.platform)
        assert(
          label.length <= 32 && !['未标注', '未判定', '全部平台', '按前缀识别'].includes(label),
          '平台名称不可用或超过 32 字',
        )
        next.platform = tags.get(tagKey(label))?.name ?? label
      }
      const minMass = plainNumber(next.minMass)
      const maxMass = plainNumber(next.maxMass)
      if (minMass !== undefined && maxMass !== undefined)
        assert(minMass <= maxMass, '最小使用质量大于最大使用质量')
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
        step.action = '新增'
      }
      apply.push(() => {
        const { name, platform: title, codes: _codes, ...data } = next
        let tag = title ? tags.get(tagKey(title)) : undefined
        if (title && !tag) {
          tag = s.saveTag({ id: '', name: title, prefixes: [] })
          tags.set(tagKey(title), tag)
        }
        let id = current?.id
        if (id !== undefined) {
          const oldName = current!.data.name
          db.prepare('UPDATE parameters SET name=?,body=?,platform_id=?,rev=rev+1 WHERE id=?').run(
            name,
            JSON.stringify(data),
            tag?.id ?? '',
            id,
          )
          if (oldName !== name) {
            const eng = s.read('engineering', 'main')
            const isVehicle =
              Boolean(s.read('boms', oldName)) ||
              Boolean(db.prepare('SELECT 1 FROM model_codes WHERE code=?').get(oldName))
            if (eng?.cases?.length && !isVehicle) {
              let touched = false
              for (const c of eng.cases) {
                if (Array.isArray(c.vehicles) && c.vehicles.includes(oldName)) {
                  c.vehicles = [...new Set(c.vehicles.map((v: string) => (v === oldName ? name : v)))]
                  touched = true
                }
              }
              if (touched) s.put('engineering', 'main', eng)
            }
          }
        } else
          id = Number(
            db
              .prepare('INSERT INTO parameters(name,body,platform_id) VALUES(?,?,?)')
              .run(name, JSON.stringify(data), tag?.id ?? '').lastInsertRowid,
          )
        if (before.codes !== next.codes) {
          db.prepare('DELETE FROM model_codes WHERE model_id=?').run(id)
          const insert = db.prepare('INSERT INTO model_codes(code, model_id) VALUES(?,?)')
          for (const code of codes) insert.run(code, id)
        }
      })
    } catch (e) {
      report.errors.push('第 ' + (i + 1) + ' 行 · ' + (e as Error).message)
    }
  }
  if (!preview && !report.errors.length) for (const write of apply) write()
  return report
}
