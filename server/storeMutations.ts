import type { DatabaseSync } from 'node:sqlite'
import { revise, correct } from './actions.ts'
import {
  autoCategoryCode,
  categoryCode,
  categoryResolver,
  code,
  pair,
  states,
  valid,
  currentVersion,
} from './domain.ts'
import type { Bom, Category, Decision } from './domain.ts'
import type { Store } from './store.ts'
import { activeParts, snapshot } from './storeSchema.ts'

export function check(ok: unknown, msg = '数据格式有误') {
  if (!ok) throw Error(msg)
}

export const label = (s: string, n = 80) =>
  typeof s === 'string' && s.trim().length > 0 && s.length <= n && !/[\r\n\0]/.test(s)

const list = (a: string[]) => Array.isArray(a) && a.length > 0 && a.length <= 500 && a.every(valid)

function categoryValues(
  values: unknown,
  limit: number,
  name: string,
  accepts: (value: string) => boolean,
  message: string,
): string[] {
  if (values === undefined) return []
  if (!Array.isArray(values) || values.length > limit)
    throw Error(`${name}必须为数组且最多 ${limit} 项`)
  const result = new Set<string>()
  for (const value of values) {
    if (typeof value !== 'string' || !accepts(value.trim())) throw Error(message)
    result.add(value.trim())
  }
  return [...result]
}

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
  p: {
    original: string
    id: string
    platformId: string
    affected: number
    version: string
    categoryCode?: string
  },
  dict: Category[],
) {
  const { original, id, platformId, version } = p
  const hasCat = (c: string) => dict.some((d) => d.code === c)
  check(currentVersion(version), '总成当前版本仅允许 S、S转A、A')
  const state = store.state()
  const refs = state.boms.filter((b) => b.items.includes(original))
  check(refs.length > 0 && refs.length === p.affected, '图号引用范围已变化，请重新核对')
  const oldTag = store.read('bindings', 'part:' + original)?.platformId ?? 'auto'
  const oldVersion = store.read('partVersions', original)?.version
  const resolver = categoryResolver(dict, state.partCategories)
  const autoNew = autoCategoryCode(id, resolver)
  const oldCategory = resolver.overrides.get(original) ?? ''
  let nextCategory = oldCategory
  if (p.categoryCode !== undefined) {
    check(typeof p.categoryCode === 'string', '总成分类格式有误')
    nextCategory = p.categoryCode
    if (nextCategory !== '') {
      check(hasCat(nextCategory), '指定的总成分类不存在，请先在总成分类库中新增')
      check(!autoNew, '该图号已按分类规则自动识别，无需手动指定')
    }
  } else if (id !== original && autoNew) {
    nextCategory = ''
  }
  const oldEffectiveCat = categoryCode(original, resolver)
  const newEffectiveCat = autoNew || nextCategory || code(id)
  check(
    id !== original ||
      platformId !== oldTag ||
      version !== oldVersion ||
      nextCategory !== oldCategory,
    '没有修改内容',
  )
  const involves = (r: Decision, key: string) => r.left === key || r.right === key
  const records = state.decisions.filter((r) => involves(r, original))
  check(
    !records.length || oldEffectiveCat === newEffectiveCat,
    '原图号有工程结论，不能跨分类转移，请在整机清单中修改',
  )
  const engRefs =
    state.engineering.rules.some((r) => r.parts.includes(original)) ||
    state.engineering.alerts.some((a) => !a.closed && a.parts.includes(original))
  check(!engRefs || oldEffectiveCat === newEffectiveCat, '已有配套关系或复核事项，不能跨分类修改')
  if (id !== original) {
    check(
      !state.boms.some((b) => b.items.includes(id)),
      '新图号已在使用，不能合并。请在整机清单中逐台替换',
    )
    check(
      !store.read('bindings', 'part:' + id) &&
        !store.read('partVersions', id) &&
        !store.read('partCategories', id) &&
        !store.read('partChecks', id) &&
        !state.decisions.some((r) => involves(r, id)),
      '新图号已有维护记录，不能覆盖',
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
    store.put(
      'engineering',
      'main',
      correct(state.engineering, original, id, false, oldEffectiveCat, newEffectiveCat),
    )
    removeDoc(store.db, 'bindings', 'part:' + original)
    removeDoc(store.db, 'partVersions', original)
    removeDoc(store.db, 'partCategories', original)
  }
  store.put('partVersions', id, { id, version })
  store.bind('part', id, platformId)
  if (nextCategory) store.put('partCategories', id, { id, code: nextCategory })
  else removeDoc(store.db, 'partCategories', id)
}

function mutateVehicle(
  store: Store,
  action: 'import' | 'retire' | 'editVehicle',
  p: any,
  dict: Category[],
) {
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
  const partCategoryMap = new Map<string, string>()
  if (action === 'import') {
    const hasCat = (c: string) => dict.some((d) => d.code === c)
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
    if (p.partCategories !== undefined) {
      check(
        typeof p.partCategories === 'object' &&
          p.partCategories !== null &&
          !Array.isArray(p.partCategories),
        '总成分类指定格式有误',
      )
      const currentState = store.state()
      const resolver = categoryResolver(dict, currentState.partCategories)
      for (const [partId, rawCat] of Object.entries(p.partCategories)) {
        check(itemSet.has(partId), '总成分类指定包含不在清单中的图号')
        check(typeof rawCat === 'string', '总成分类指定格式有误')
        const catCode = rawCat as string
        const autoCat = autoCategoryCode(partId, resolver)
        if (catCode !== '') {
          check(hasCat(catCode), '指定的总成分类不存在，请先在总成分类库中新增')
          check(!autoCat, '该图号已按分类规则自动识别，无需手动指定')
        }
        const oldEffective = categoryCode(partId, resolver)
        const newEffective = autoCat || catCode || code(partId)
        if (oldEffective !== newEffective) {
          const hasDecision = currentState.decisions.some(
            (r) => r.left === partId || r.right === partId,
          )
          check(!hasDecision, '该总成已有工程结论，不能跨分类修改')
          const hasEngRef =
            currentState.engineering.rules.some((r) => r.parts.includes(partId)) ||
            currentState.engineering.alerts.some((a) => !a.closed && a.parts.includes(partId))
          check(!hasEngRef, '该总成已有配套关系或复核事项，不能跨分类修改')
        }
        partCategoryMap.set(partId, catCode)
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
    for (const [partId, catCode] of partCategoryMap) {
      if (catCode) store.put('partCategories', partId, { id: partId, code: catCode })
      else removeDoc(db, 'partCategories', partId)
    }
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
    } else if (action === 'saveCategory') {
      const catCode = typeof p?.code === 'string' ? p.code.trim() : ''
      check(/^\d{3}$/.test(catCode), '分类代号必须遵守 3 位数字编号规则（000～999）')
      check(label(p?.name, 80), '请填写 1～80 字的总成名称')
      check(label(p?.module, 40), '请填写 1～40 字的所属模块')
      const groupName = p?.groupName === undefined ? '' : p.groupName
      const note = p?.note === undefined ? '' : p.note
      check(
        typeof groupName === 'string' && groupName.length <= 40 && !/[\r\n\0]/.test(groupName),
        '分组名称最多 40 字且不能换行',
      )
      check(
        typeof note === 'string' && note.length <= 200 && !/[\r\n\0]/.test(note),
        '说明最多 200 字且不能换行',
      )
      if (p?.original) {
        check(typeof p.original === 'string' && has(p.original), '要修改的分类代号不存在')
        check(p.original === catCode, '分类编号规则不可更改；如需换用新代号，请新增分类')
      } else {
        check(!has(catCode), '该 3 位分类代号已存在，请直接修改或换用其他代号')
        const owner = dict.find((c) => c.extraCodes?.includes(catCode))
        if (owner)
          throw Error(`代号 ${catCode} 已作为附加分类号归属「${owner.code} · ${owner.name}」，请先从该分类移除`)
      }
      const extraCodes = categoryValues(
        p.extraCodes,
        50,
        '附加分类号',
        (value) => /^\d{3}$/.test(value),
        '附加分类号必须遵守 3 位数字编号规则（000～999）',
      ).sort((a, b) => a.localeCompare(b))
      check(!extraCodes.includes(catCode), '附加分类号不能与主分类代号重复')
      const exactIds = categoryValues(
        p.exactIds,
        200,
        '精确图号',
        valid,
        '精确图号仅支持英文、数字、点、下划线和短横线，最长 80 位',
      )
      const others = dict.filter((d) => d.code !== catCode)
      for (const other of others) {
        const extra = extraCodes.find((c) => c === other.code || other.extraCodes?.includes(c))
        if (extra) throw Error(`附加分类号 ${extra} 已被「${other.code} · ${other.name}」占用`)
        const exactId = exactIds.find((id) => other.exactIds?.includes(id))
        if (exactId)
          throw Error(`精确图号 ${exactId} 已归属「${other.code} · ${other.name}」，请先从原分类移除`)
      }

      const state = store.state()
      const oldResolver = categoryResolver(dict, state.partCategories)
      const record: Category = {
        code: catCode,
        name: p.name.trim(),
        module: p.module.trim(),
        groupName: groupName.trim(),
        note: note.trim(),
        ...(extraCodes.length ? { extraCodes } : {}),
        ...(exactIds.length ? { exactIds } : {}),
      }
      const nextDict = [...others, record]
      const automatic = categoryResolver(nextDict)
      const redundant = new Set<string>()
      const nextOverrides = (state.partCategories ?? []).filter(({ id, code: manualCode }) => {
        if (autoCategoryCode(id, automatic) !== catCode) return true
        check(
          manualCode === catCode,
          `图号 ${id} 已手动指定为其他分类（${manualCode}），与当前分类规则冲突，请先在总成资源库调整`,
        )
        redundant.add(id)
        return false
      })
      const nextResolver = categoryResolver(nextDict, nextOverrides)
      const protectedIds = new Set([
        ...state.decisions.flatMap((r) => [r.left, r.right]),
        ...state.engineering.rules.flatMap((r) => r.parts),
        ...state.engineering.alerts.filter((a) => !a.closed).flatMap((a) => a.parts),
      ])
      for (const partId of protectedIds) {
        check(
          categoryCode(partId, oldResolver) === categoryCode(partId, nextResolver),
          `图号 ${partId} 已有工程结论、配套关系或未关闭复核事项，修改分类规则会导致其跨分类变更，无法保存`,
        )
      }
      removeDoc(db, 'dictDeleted', catCode)
      store.put('dict', catCode, record)
      for (const id of redundant) removeDoc(db, 'partCategories', id)
    } else if (action === 'deleteCategory') {
      const catCode = typeof p?.code === 'string' ? p.code.trim() : ''
      check(has(catCode), '要删除的分类代号不存在')
      const state = store.state()
      const catMap = categoryResolver(state.dict, state.partCategories)
      const refBoms = state.boms.filter((b) =>
        b.items.some((item) => categoryCode(item, catMap) === catCode),
      ).length
      check(refBoms === 0, `该分类正被 ${refBoms} 台在产整机引用，无法删除`)
      const refManual = (state.partCategories ?? []).filter((r) => r.code === catCode).length
      check(refManual === 0, `有 ${refManual} 个总成手动指定了该分类，请先调整后再删除`)
      const refRules = state.rules.filter((r) => r.a === catCode || r.b === catCode).length
      check(refRules === 0, `该分类正被 ${refRules} 条关联规则引用，无法删除`)
      const eng = state.engineering
      const refEng =
        eng.rules.some((r) => r.a === catCode || r.b === catCode) ||
        eng.ports.some((port) => port.target === catCode) ||
        eng.cases.some((c) => c.classes.includes(catCode))
      check(!refEng, '该分类正被工程档案（接口、规则或经验）引用，无法删除')
      const nextResolver = categoryResolver(
        state.dict.filter((d) => d.code !== catCode),
        state.partCategories,
      )
      const protectedIds = new Set([
        ...state.decisions.flatMap((r) => [r.left, r.right]),
        ...eng.rules.flatMap((r) => r.parts),
        ...eng.alerts.filter((a) => !a.closed).flatMap((a) => a.parts),
      ])
      for (const partId of protectedIds) {
        const beforeCat = categoryCode(partId, catMap)
        const afterCat = categoryCode(partId, nextResolver)
        check(
          beforeCat !== catCode && beforeCat === afterCat,
          `图号 ${partId} 已有工程结论、配套关系或未关闭复核事项，删除分类会导致其跨分类变更，无法删除`,
        )
      }
      removeDoc(db, 'dict', catCode)
      if (store.isBaseCategory(catCode)) store.put('dictDeleted', catCode, { code: catCode })
    } else if (action === 'editPart') {
      check(
        valid(p.original) && valid(p.id) && p.confirmed === p.original,
        '请核对并确认原总成图号',
      )
      editPartRecord(store, p, dict)
    } else if (action === 'import' || action === 'retire' || action === 'editVehicle') {
      mutateVehicle(store, action, p, dict)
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
      const state = store.state()
      const catMap = categoryResolver(state.dict, state.partCategories)
      const leftCat = categoryCode(p.left, catMap)
      const rightCat = categoryCode(p.right, catMap)
      check(
        valid(p.left) &&
          valid(p.right) &&
          (store.read('rules', pair(leftCat, rightCat)) ||
            state.engineering.rules.some(
              (r) =>
                pair(r.a, r.b) === pair(leftCat, rightCat) &&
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
