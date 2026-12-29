import type { DatabaseSync } from 'node:sqlite'
import { revise, correct } from './actions.ts'
import { code, pair, states, valid, currentVersion } from './domain.ts'
import type { Bom, Category, Decision } from './domain.ts'
import type { Store } from './store.ts'
import { activeParts, snapshot } from './storeSchema.ts'

export function check(ok: unknown, msg = '数据格式有误') {
  if (!ok) throw Error(msg)
}

export const label = (s: string, n = 80) =>
  typeof s === 'string' && s.trim().length > 0 && s.length <= n && !/[\r\n\0]/.test(s)

const list = (a: string[]) => Array.isArray(a) && a.length > 0 && a.length <= 500 && a.every(valid)

function removeDoc(db: DatabaseSync, kind: string, key: string) {
  db.prepare('DELETE FROM docs WHERE kind=? AND key=?').run(kind, key)
}

function validateModel(db: DatabaseSync, id: unknown): number | null {
  if (id === null) return null
  if (
    typeof id !== 'number' ||
    !Number.isSafeInteger(id) ||
    !db.prepare('SELECT 1 FROM parameters WHERE id=?').get(id)
  )
    throw Error('所选机型不存在')
  return id
}

function modelOwner(db: DatabaseSync, code: string): number | null {
  const row = db.prepare('SELECT model_id FROM model_codes WHERE code=?').get(code)
  return row ? Number(row.model_id) : null
}

function bumpModel(db: DatabaseSync, id: number | null) {
  if (id !== null) db.prepare('UPDATE parameters SET rev=rev+1 WHERE id=?').run(id)
}

function assignModel(db: DatabaseSync, code: string, modelId: number | null) {
  const previous = modelOwner(db, code)
  bumpModel(db, previous)
  if (modelId === null) db.prepare('DELETE FROM model_codes WHERE code=?').run(code)
  else {
    db.prepare('INSERT OR REPLACE INTO model_codes(code, model_id) VALUES(?, ?)').run(code, modelId)
    bumpModel(db, modelId)
  }
}

export function assertPlatform(store: Store, id: string) {
  check(id === '' || (valid(id) && store.read('platforms', id)), '请选择已创建的平台')
  return id
}

export function editPartRecord(
  store: Store,
  p: { original: string; id: string; platformId: string; affected: number; version: string },
) {
  const { original, id, platformId, version } = p
  check(currentVersion(version), '总成当前版本仅允许 S、S转A、A')
  const state = store.state()
  const refs = state.boms.filter((b) => b.items.includes(original))
  check(refs.length > 0 && refs.length === p.affected, '图号引用范围已变化，请重新核对')
  const oldTag = store.read('bindings', 'part:' + original)?.platformId ?? 'auto'
  const oldVersion = store.read('partVersions', original)?.version
  check(id !== original || platformId !== oldTag || version !== oldVersion, '没有修改内容')
  if (id !== original) {
    check(
      !state.boms.some((b) => b.items.includes(id)),
      '新图号已在使用，不能合并。请在整机清单中逐台替换',
    )
    const involves = (r: Decision, key: string) => r.left === key || r.right === key
    check(
      !store.read('bindings', 'part:' + id) &&
        !store.read('partVersions', id) &&
        !store.read('partChecks', id) &&
        !state.decisions.some((r) => involves(r, id)),
      '新图号已有维护记录，不能覆盖',
    )
    const records = state.decisions.filter((r) => involves(r, original))
    check(
      !records.length || code(original) === code(id),
      '原图号有工程结论，不能跨分类转移，请在整机清单中修改',
    )
    for (const ref of refs) {
      const bom: Bom = store.read('boms', ref.id)
      snapshot(store.db, bom)
      store.put('boms', bom.id, {
        ...bom,
        items: bom.items.map((item) => (item === original ? id : item)),
      })
    }
    const notes = store.read('partChecks', original)
    if (notes) {
      store.put('partChecks', id, { ...notes, id })
      removeDoc(store.db, 'partChecks', original)
    }
    for (const r of records) {
      const left = r.left === original ? id : r.left
      const right = r.right === original ? id : r.right
      removeDoc(store.db, 'decisions', pair(r.left, r.right))
      store.put('decisions', pair(left, right), { ...r, left, right })
    }
    store.put('engineering', 'main', correct(state.engineering, original, id))
    removeDoc(store.db, 'bindings', 'part:' + original)
    removeDoc(store.db, 'partVersions', original)
  }
  store.put('partVersions', id, { id, version })
  store.bind('part', id, platformId)
}

function mutateVehicle(store: Store, action: 'import' | 'retire' | 'editVehicle', p: any) {
  const db = store.db
  check(valid(p.id), '整机编码仅支持英文、数字、点、下划线和短横线')
  check(!store.read('formerVehicle', p.id), '原编码已更正，请核实整机编码')
  check(
    !db
      .prepare('SELECT 1 FROM model_codes WHERE code=? COLLATE NOCASE AND code<>?')
      .get(p.id, p.id),
    '与已有整机唯一编码仅大小写不同',
  )
  check(
    !db
      .prepare("SELECT 1 FROM docs WHERE kind='boms' AND key=? COLLATE NOCASE AND key<>?")
      .get(p.id, p.id),
    '与现有整机仅大小写不同，请核实',
  )
  const editing = action === 'editVehicle'
  const original = editing ? p.original : p.id
  check(valid(original), '原整机编码无效')
  const prev: Bom = store.read('boms', original)
  const previousModel = modelOwner(db, original)
  const modelId = action !== 'retire' && 'modelId' in p ? validateModel(db, p.modelId) : undefined
  if (editing) {
    check(prev && p.confirmed === original, '请核对并确认原整机编码')
    assertPlatform(store, p.platformId)
    if (original !== p.id) {
      check(
        !store.read('boms', p.id) &&
          !db.prepare('SELECT 1 FROM model_codes WHERE code=?').get(p.id) &&
          !store.read('bindings', 'vehicle:' + p.id) &&
          !store.history(p.id).length,
        '整机编码已使用或已有历史，不能覆盖',
      )
    } else {
      check(
        prev.version !== p.version ||
          JSON.stringify(prev.items) !== JSON.stringify(p.items) ||
          (store.read('bindings', 'vehicle:' + original)?.platformId ?? '') !== p.platformId ||
          (modelId !== undefined && modelId !== previousModel),
        '没有修改内容',
      )
    }
  }
  if (prev) snapshot(db, prev)
  if (action === 'retire') {
    check(prev, '整机不存在')
    removeDoc(db, 'boms', p.id)
    return
  }
  check(list(p.items), '请检查清单，需包含 1～500 行有效图号')
  const aliases = store.read('engineering', 'main')?.aliases
  if (aliases)
    check(
      p.items.every((x: string) => !aliases['part:' + x] || prev?.items.includes(x)),
      '导入内容包含已更正图号，请核实',
    )
  check(currentVersion(p.version), '当前版本仅允许 S、S转A、A')
  let activeBefore: Set<string> | null = null
  let defaultPartVersion = ''
  const partVersionMap = new Map<string, string>()
  const partBindingMap = new Map<string, string>()
  if (action === 'import') {
    const itemSet = new Set<string>(p.items)
    if (p.defaultPartVersion !== undefined) {
      check(
        typeof p.defaultPartVersion === 'string' && currentVersion(p.defaultPartVersion),
        '新总成默认版本仅允许 S、S转A、A',
      )
      defaultPartVersion = p.defaultPartVersion
    }
    if (p.partVersions !== undefined) {
      check(
        typeof p.partVersions === 'object' &&
          p.partVersions !== null &&
          !Array.isArray(p.partVersions),
        '总成版本格式有误',
      )
      for (const [partId, rawVersion] of Object.entries(p.partVersions)) {
        check(itemSet.has(partId), '总成版本包含不在清单中的图号')
        check(
          typeof rawVersion === 'string' && currentVersion(rawVersion),
          '总成当前版本仅允许 S、S转A、A',
        )
        const version = rawVersion as string
        const existing = currentVersion(store.read('partVersions', partId)?.version ?? '')
        check(!existing || existing === version, '已有总成版本请在总成应用记录中单独修改')
        partVersionMap.set(partId, version)
      }
    }
    if (p.partBindings !== undefined) {
      check(
        typeof p.partBindings === 'object' &&
          p.partBindings !== null &&
          !Array.isArray(p.partBindings),
        '总成平台标注格式有误',
      )
      for (const [partId, rawPlatformId] of Object.entries(p.partBindings)) {
        check(itemSet.has(partId), '总成平台标注包含不在清单中的图号')
        check(typeof rawPlatformId === 'string', '总成平台标注格式有误')
        const platformId = rawPlatformId as string
        if (platformId !== 'auto') assertPlatform(store, platformId)
        partBindingMap.set(partId, platformId)
      }
    }
    activeBefore = activeParts(db)
  }
  if (original !== p.id) {
    if (previousModel !== null) {
      bumpModel(db, previousModel)
      db.prepare('UPDATE model_codes SET code=? WHERE code=?').run(p.id, original)
    }
    store.put('engineering', 'main', correct(store.state().engineering, original, p.id, true))
    store.put('formerVehicle', original, { id: p.id })
    removeDoc(db, 'boms', original)
    removeDoc(db, 'bindings', 'vehicle:' + original)
    db.prepare('UPDATE history SET id=? WHERE id=?').run(p.id, original)
  }
  if ('platformId' in p && (editing || p.platformId)) store.bind('vehicle', p.id, p.platformId)
  store.put('boms', p.id, { id: p.id, items: p.items, version: p.version })
  if (modelId !== undefined) assignModel(db, p.id, modelId)
  if (action === 'import') {
    for (const itemId of new Set<string>(p.items)) {
      const existing = currentVersion(store.read('partVersions', itemId)?.version ?? '')
      const explicit = partVersionMap.get(itemId)
      if (!existing) {
        if (explicit) store.put('partVersions', itemId, { id: itemId, version: explicit })
        else if (defaultPartVersion && !activeBefore!.has(itemId))
          store.put('partVersions', itemId, { id: itemId, version: defaultPartVersion })
      }
    }
    for (const [partId, platformId] of partBindingMap) store.bind('part', partId, platformId)
  }
}

export function applyStoreChange(
  store: Store,
  action: string,
  p: any,
  rev: number,
  dict: Category[],
) {
  const has = (c: string) => dict.some((d) => d.code === c)
  const db = store.db
  db.exec('BEGIN IMMEDIATE')
  try {
    check(rev === store.rev(), '数据已更新，请保留草稿并刷新后重试')
    if (action.startsWith('eng:'))
      store.put('engineering', 'main', revise(store.state(), action.slice(4), p))
    else if (action === 'platform') {
      store.saveTag(p)
    } else if (action === 'bind') {
      check(p.type === 'part' || p.type === 'vehicle')
      check(
        Array.isArray(p.keys) && p.keys.length && p.keys.length <= 1500,
        '请选取 1 至 1500 个对象',
      )
      const keys = new Set<string>(p.keys)
      const active = p.type === 'part' ? activeParts(db) : null
      for (const key of keys) {
        check(
          valid(key) && (active ? active.has(key) : store.read('boms', key)),
          '存在未入库或停产的对象，未修改',
        )
        store.bind(p.type, key, p.platformId)
      }
    } else if (action === 'bindModel') {
      const { codes } = p
      check(
        Array.isArray(codes) &&
          codes.length >= 1 &&
          codes.length <= 1500 &&
          codes.every((c) => valid(c) && store.read('boms', c)),
        '请选取 1 至 1500 个在产整机',
      )
      const modelId = validateModel(db, p.modelId)
      for (const code of new Set<string>(codes)) assignModel(db, code, modelId)
    } else if (action === 'editPart') {
      check(
        valid(p.original) && valid(p.id) && p.confirmed === p.original,
        '请核对并确认原总成图号',
      )
      editPartRecord(store, p)
    } else if (action === 'import' || action === 'retire' || action === 'editVehicle') {
      mutateVehicle(store, action, p)
    } else if (action === 'plan') {
      check(
        label(p.name) &&
          list(p.items) &&
          valid(p.base.id) &&
          list(p.base.items) &&
          (currentVersion(p.base.version) || p.base.version === '') &&
          p.items.includes(p.focus),
      )
      store.put('plans', p.name, {
        ...('platformId' in p ? { platformId: assertPlatform(store, p.platformId) } : {}),
        name: p.name,
        focus: p.focus,
        items: p.items,
        base: { id: p.base.id, version: p.base.version, items: p.base.items },
      })
    } else if (action === 'deletePlan') {
      check(label(p.name))
      removeDoc(db, 'plans', p.name)
    } else if (action === 'partChecks') {
      check(valid(p.id) && activeParts(db).has(p.id), '请选择在产清单中的完整总成图号')
      check(
        Array.isArray(p.checks) &&
          p.checks.length <= 20 &&
          p.checks.every((line: string) => label(line, 500)),
        '每个图号最多 20 条检查事项，每条 1～500 字且不能换行',
      )
      const checks = p.checks.map((line: string) => line.trim())
      check(new Set(checks).size === checks.length, '检查事项重复，请合并后保存')
      if (checks.length) store.put('partChecks', p.id, { id: p.id, checks })
      else removeDoc(db, 'partChecks', p.id)
    } else if (action === 'rule') {
      check(
        has(p.a) && has(p.b) && p.a !== p.b && label(p.kind, 20) && label(p.check, 500),
        '请填写两个不同分类、关系及检查事项',
      )
      store.put('rules', pair(p.a, p.b), { a: p.a, b: p.b, kind: p.kind, check: p.check })
    } else if (action === 'decision') {
      check(
        valid(p.left) &&
          valid(p.right) &&
          (store.read('rules', pair(code(p.left), code(p.right))) ||
            store
              .state()
              .engineering.rules.some(
                (r) =>
                  pair(r.a, r.b) === pair(code(p.left), code(p.right)) &&
                  r.parts.every((x) => x === p.left || x === p.right),
              )) &&
          label(p.note, 500) &&
          states.includes(p.state),
        '需选择已关联的两个图号，并填写结论依据',
      )
      store.put('decisions', pair(p.left, p.right), {
        left: p.left,
        right: p.right,
        state: p.state,
        note: p.note,
      })
    } else throw Error('未知操作')
    db.exec('UPDATE meta SET rev=rev+1;COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
