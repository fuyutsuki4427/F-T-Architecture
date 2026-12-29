import { randomUUID } from 'node:crypto'
import { categoryCode, categoryResolver, code, unique, pair, indexBoms } from './domain.ts'
import type { State } from './domain.ts'
import { trace } from './engineering.ts'
import type { Engineering, Port, Spec, Case } from './engineering.ts'
function check(ok: unknown, msg = '请核对输入或刷新后重试'): asserts ok {
  if (!ok) throw Error(msg)
}
function str(v: unknown, required = false, n = 1500) {
  check(typeof v === 'string' && v.length <= n && (!required || v.trim()), '必填项为空或文字过长')
  return v.trim()
}
function list(v: unknown, test: (k: string) => boolean) {
  check(
    Array.isArray(v) && v.length <= 5000 && v.every((x) => typeof x === 'string' && test(x)),
    '存在无效或已失效的引用',
  )
  return unique<string>(v)
}
function replace<T extends { id: string }>(rows: T[], item: T) {
  const i = rows.findIndex((x) => x.id === item.id)
  if (i < 0) rows.unshift(item)
  else rows[i] = item
}
export function revise(s: State, action: string, p: any) {
  const e = s.engineering,
    idx = indexBoms(s.boms)
  const part = (x: string) => idx.byId.has(x)
  const cat = (x: string) => s.dict.some((c) => c.code === x)
  const tag = (x: string) => s.platforms.some((t) => t.id === x)
  const date = new Date().toISOString()
  switch (action) {
    case 'port': {
      const old = e.ports.find((x) => x.id === p.id)
      check(part(p.part) && (!p.id || (old && old.part === p.part)) && (!p.target || cat(p.target)))
      const name = str(p.name, true, 80)
      check(
        !e.ports.some((x) => x.id !== p.id && x.name === name && x.part === p.part),
        '本图号已存在同名接口',
      )
      const ref = e.specs.find((x) => x.id === p.spec)
      let spec = ref?.id
      if (p.mode === 'link') check(ref?.shared, '请选择共享规格')
      else {
        check(['local', 'shared'].includes(p.mode))
        const shared = p.mode === 'shared'
        const modify = old && ref?.id === old.spec && ref.shared === shared
        if (modify && shared) {
          const affected = e.ports
            .filter((x) => x.spec === spec)
            .map((x) => x.id)
            .sort()
          check(JSON.stringify(affected) === JSON.stringify(p.confirmed), '请预览全部引用并确认更新')
        }
        spec = modify ? ref.id : randomUUID()
        const title = shared ? str(p.title, true, 80) : name
        check(
          !shared || !e.specs.some((x) => x.shared && x.name === title && x.id !== spec),
          '规格名称已用，请直接引用或更名',
        )
        check(Array.isArray(p.fields) && p.fields.length <= 100)
        const fields = p.fields.map((f: any) => ({
          name: str(f.name, true, 80),
          mate: str(f.mate, false, 80),
          unit: str(f.unit, false, 32),
          value: str(f.value, false, 250),
        }))
        check(unique(fields.map((x: any) => x.name)).length === fields.length, '参数名称不能重复')
        const note = str(p.note)
        check(fields.length || note, '请填写参数或说明')
        replace<Spec>(e.specs, { id: spec, name: title, shared, fields, note, basis: str(p.basis) })
      }
      replace<Port>(e.ports, {
        id: old?.id || randomUUID(),
        part: p.part,
        name,
        target: p.target || '',
        spec: spec!,
      })
      e.specs = e.specs.filter((x) => x.shared || e.ports.some((y) => y.spec === x.id))
      break
    }
    case 'ignore':
    case 'approve': {
      const catMap = categoryResolver(s.dict, s.partCategories)
      const a = categoryCode(p.a, catMap),
        b = categoryCode(p.b, catMap)
      check(part(p.a) && part(p.b) && cat(a) && cat(b) && a !== b)
      const key = pair(p.a, p.b)
      e.ignored = e.ignored.filter((k) => k !== key)
      if (action === 'ignore') {
        if (!p.undo) e.ignored.push(key)
        break
      }
      check(p.confirmed === true && ['分类', '平台', '图号'].includes(p.scope))
      const platform = p.scope === '平台' ? p.platform : ''
      check(p.scope !== '平台' || tag(platform), '请选择适用平台')
      const parts = p.scope === '图号' ? [p.a, p.b] : []
      const rule = {
        id: randomUUID(),
        a,
        b,
        platform,
        parts,
        kind: str(p.kind, true, 30),
        check: str(p.check, true, 500),
      }
      check(
        !e.rules.some(
          (r) =>
            pair(r.a, r.b) === pair(a, b) &&
            r.platform === platform &&
            r.parts.toSorted().join('|') === parts.toSorted().join('|') &&
            r.check === rule.check,
        ),
        '已有相同要求',
      )
      e.rules.unshift(rule)
      break
    }
    case 'revoke':
      check(p.confirmed && e.rules.some((r) => r.id === p.id))
      e.rules = e.rules.filter((r) => r.id !== p.id)
      break
    case 'special': {
      check(part(p.part))
      e.special = e.special.filter((x) => x.part !== p.part)
      if (!p.remove) e.special.push({ part: p.part, reason: str(p.reason, true, 500) })
      break
    }
    case 'case': {
      const old = e.cases.find((x) => x.id === p.id)
      check(
        (!p.id || (old && !old.published)) && (!p.platform || tag(p.platform)),
        '已发布案例请先解除提醒',
      )
      replace<Case>(e.cases, {
        id: old?.id || randomUUID(),
        title: str(p.title, true, 160),
        stage: str(p.stage),
        condition: str(p.condition),
        cause: str(p.cause),
        fix: str(p.fix),
        basis: str(p.basis),
        result: str(p.result),
        platform: p.platform || '',
        vehicles: list(
          p.vehicles,
          (id) =>
            s.boms.some((b) => b.id === id) ||
            s.parameters.some((m) => m.data.name === id || m.codes.includes(id)),
        ),
        parts: list(p.parts, part),
        classes: list(p.classes, cat),
        ports: list(p.ports, (id) => e.ports.some((x) => x.id === id)),
        published: false,
      })
      break
    }
    case 'publishCase': {
      const c = e.cases.find((x) => x.id === p.id)
      check(c && p.confirmed && typeof p.publish === 'boolean')
      check(
        !p.publish ||
          c.platform ||
          c.vehicles.length + c.parts.length + c.classes.length + c.ports.length,
        '请选择适用对象后发布',
      )
      c.published = p.publish
      break
    }
    case 'analysis': {
      check(part(p.source) && Array.isArray(p.expanded) && p.expanded.length <= 1000)
      const expanded = p.expanded.map((path: string[]) => list(path, part))
      const routes = trace(s, p.source, expanded)
      const ids = new Set(routes.flatMap((r) => r.ids)),
        refs = new Set(routes[0].refs)
      const ports = e.ports
        .filter((x) => ids.has(x.part))
        .map((x) => ({ ...x, detail: e.specs.find((t) => t.id === x.spec)! }))
      const versions = new Map(s.partVersions.map((x) => [x.id, x.version]))
      e.analyses.unshift({
        id: randomUUID(),
        source: p.source,
        date,
        note: str(p.note, true),
        result: str(p.result),
        routes,
        focus: list(p.focus, (id) => ports.some((x) => x.part === p.source && x.id === id)),
        ports,
        parts: Object.fromEntries([...ids].map((x) => [x, versions.get(x) || '待核实'])),
        vehicles: Object.fromEntries(
          s.boms.filter((b) => refs.has(b.id)).map((b) => [b.id, b.version || '待核实']),
        ),
      })
      break
    }
    case 'publish': {
      const a = e.analyses.find((x) => x.id === p.id)
      check(a && p.confirmed && Array.isArray(p.rows) && p.rows.length && p.rows.length <= 5000)
      for (const row of p.rows) {
        const parts = list(row.parts, (x) => typeof x === 'string').sort(),
          port = str(row.port)
        check(
          (parts.length === 1 && a.routes.some((r) => r.ids.includes(parts[0]))) ||
            (parts.length === 2 &&
              a.routes.some(
                (r) => r.ids.length >= 2 && r.ids.slice(-2).sort().join('|') === parts.join('|'),
              )),
        )
        const face = a.ports.find((x) => x.id === port && parts.includes(x.part))
        check(!port || face)
        for (const [i, id] of parts.entries()) parts[i] = e.aliases?.['part:' + id] ?? id
        parts.sort()
        check(parts.every(part), '选中图号已不在产，请重新分析')
        check(
          !e.alerts.some(
            (x) => x.analysis === a.id && x.port === port && x.parts.join('|') === parts.join('|'),
          ),
          '该事项已发布过',
        )
        e.alerts.unshift({
          id: randomUUID(),
          analysis: a.id,
          parts,
          port,
          date,
          title: [a.source, a.note, face?.name].filter(Boolean).join(' · '),
        })
      }
      break
    }
    case 'close': {
      const ids = list(p.ids, (id) => e.alerts.some((x) => x.id === id && !x.closed))
      check(p.confirmed && ids.length)
      for (const x of e.alerts)
        if (ids.includes(x.id))
          Object.assign(x, { closed: date, result: str(p.result, true), basis: str(p.basis, true) })
      break
    }
    default:
      throw Error('未知工程操作')
  }
  return e
}
// Keep the original analysis as a historical snapshot, move only live references.
export function correct(
  e: Engineering,
  from: string,
  to: string,
  vehicle = false,
  fromCategory = code(from),
  toCategory = code(to),
) {
  const swap = (id: string) => (id === from ? to : id)
  const kind = vehicle ? 'vehicle:' : 'part:'
  e.aliases ??= {}
  check(!e.aliases[kind + to], '新编码曾被更正，请核实历史记录')
  for (const k of Object.keys(e.aliases)) if (k.startsWith(kind)) e.aliases[k] = swap(e.aliases[k])
  e.aliases[kind + from] = to
  for (const c of e.cases)
    if (vehicle) c.vehicles = c.vehicles.map(swap)
    else c.parts = c.parts.map(swap)
  if (vehicle) return e
  check(
    !e.ports.some((r) => r.part === to) &&
      !e.special.some((r) => r.part === to) &&
      !e.alerts.some((r) => r.parts.includes(to)) &&
      !e.rules.some((r) => r.parts.includes(to)),
    '新图号已有工程记录',
  )
  for (const r of [...e.ports, ...e.special]) r.part = swap(r.part)
  for (const r of [...e.rules, ...e.alerts.filter((a) => !a.closed)]) {
    check(!r.parts.includes(from) || fromCategory === toCategory, '已有配套关系或复核事项，不能跨分类更正')
    r.parts = r.parts.map(swap).sort()
  }
  e.ignored = e.ignored.map((k) => k.split('|').map(swap).sort().join('|'))
  return e
}
