import { emptyEngineering } from './engineering.ts'
import { machines } from './parameters.ts'
import { randomUUID } from 'node:crypto'
import { normalize, tagKey } from './platforms.ts'
import type { Platform } from './platforms.ts'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { initial } from './fixtures.ts'
import { pair, valid, currentVersion } from './domain.ts'
import type { Bom, Category, State, Rule } from './domain.ts'
import { initStoreSchema } from './storeSchema.ts'
import { applyStoreChange, assertPlatform, check, label } from './storeMutations.ts'

const baseDict: Category[] = JSON.parse(
  readFileSync(new URL('../private/dictionary.json', import.meta.url), 'utf8'),
).rows.filter((d: Category) => d.code)
const baseDictCodes = new Set(baseDict.map((d) => d.code))

// Legacy rows predate the preset flag. Only apply variant filtering to unchanged built-ins.
const defaults = new Map(initial.map((r) => [pair(r.a, r.b), r]))
function withScope(r: Rule) {
  const original = defaults.get(pair(r.a, r.b))
  return original && original.kind === r.kind && original.check === r.check ? { ...r, preset: true } : r
}

export class Store {
  db: DatabaseSync
  demo: boolean
  constructor(file: string, demo: boolean) {
    this.demo = demo
    this.db = new DatabaseSync(file)
    initStoreSchema(this)
  }
  bind(type: 'vehicle' | 'part', key: string, platformId: string) {
    const binding = type + ':' + key
    if ((platformId === 'auto' && type === 'part') || (type === 'vehicle' && platformId === '')) {
      this.db.prepare("DELETE FROM docs WHERE kind='bindings' AND key=?").run(binding)
    } else this.put('bindings', binding, { type, key, platformId: assertPlatform(this, platformId) })
  }
  saveTag(p: Platform) {
    check(label(p.name, 80), '请填写平台名称')
    const name = normalize(p.name)
    check(
      !['未标注', '未判定', '全部平台', '按前缀识别'].includes(name),
      '该名称用于系统筛选，请换一个名称',
    )
    check(name.length <= 32, '平台名称限 32 个字符')
    const id = p.id || randomUUID()
    check(!p.id || (valid(id) && this.read('platforms', id)), '平台已不存在')
    check(
      Array.isArray(p.prefixes) &&
        p.prefixes.every((v) => typeof v === 'string' && /^[a-zA-Z0-9]{4}$/.test(v)),
      '图号前缀为 4 位英文字母或数字',
    )
    const prefixes = [...new Set(p.prefixes.map((s) => s.toUpperCase()))]
    const other = this.db.prepare("SELECT body FROM docs WHERE kind='platforms' AND key<>?").all(id)
    for (const row of other) {
      const t: Platform = JSON.parse(String(row.body))
      check(tagKey(name) !== tagKey(t.name), '同名平台已存在，请直接选择')
      const conflict = t.prefixes.find((v) => prefixes.includes(v))
      check(!conflict, conflict + ' 已归属「' + t.name + '」，请先解除原映射')
    }
    if (p.id && this.read('platforms', id).name !== name)
      this.db.prepare('UPDATE parameters SET rev=rev+1 WHERE platform_id=?').run(id)
    this.put('platforms', id, { id, name, prefixes })
    return { id, name, prefixes }
  }
  put(kind: string, key: string, obj: unknown) {
    this.db.prepare('INSERT OR REPLACE INTO docs VALUES(?,?,?)').run(kind, key, JSON.stringify(obj))
  }
  read(kind: string, key: string) {
    const r = this.db.prepare('SELECT body FROM docs WHERE kind=? AND key=?').get(kind, key)
    return r ? JSON.parse(String(r.body)) : null
  }
  history(id: string) {
    return this.db
      .prepare('SELECT stamp,body FROM history WHERE id=? ORDER BY seq DESC')
      .all(id)
      .map((r) => ({ stamp: r.stamp, bom: JSON.parse(String(r.body)) }))
  }
  rev() {
    return Number(this.db.prepare('SELECT rev FROM meta').get()!.rev)
  }
  isBaseCategory(code: string) {
    return baseDictCodes.has(code)
  }
  dict(): Category[] {
    const map = new Map<string, Category>(baseDict.map((d) => [d.code, { ...d }]))
    for (const row of this.db.prepare("SELECT key FROM docs WHERE kind='dictDeleted'").all()) {
      map.delete(String(row.key))
    }
    for (const row of this.db.prepare("SELECT body FROM docs WHERE kind='dict'").all()) {
      const c = JSON.parse(String(row.body)) as Category
      for (const key of ['extraCodes', 'exactIds'] as const) {
        const values = c[key]
        const cleaned = Array.isArray(values)
          ? values.filter((v) => typeof v === 'string').map((v) => v.trim()).filter(Boolean)
          : []
        if (cleaned.length) c[key] = cleaned
        else delete c[key]
      }
      map.set(c.code, c)
    }
    return [...map.values()].sort((a, b) => a.code.localeCompare(b.code))
  }
  state(): State {
    // Preserve unrecognized legacy values in storage until a user verifies the status.
    const visible = (b: Bom): Bom => ({ id: b.id, version: currentVersion(b.version), items: b.items })
    const all = (k: string) =>
      this.db
        .prepare('SELECT body FROM docs WHERE kind=? ORDER BY key')
        .all(k)
        .map((r) => JSON.parse(String(r.body)))
    return {
      engineering: this.read('engineering', 'main') ?? emptyEngineering(),
      resourceEditing: true,
      parameters: machines(this),
      demo: this.demo,
      dict: this.dict(),
      rev: this.rev(),
      boms: all('boms').map(visible),
      platforms: all('platforms').sort((a, b) => a.name.localeCompare(b.name, 'zh-CN')),
      bindings: all('bindings'),
      plans: all('plans').map((p) => ({ ...p, base: visible(p.base) })),
      rules: all('rules').map(withScope),
      partChecks: all('partChecks'),
      partVersions: all('partVersions'),
      partCategories: all('partCategories'),
      decisions: all('decisions'),
    }
  }
  change(action: string, p: any, rev: number) {
    applyStoreChange(this, action, p, rev, this.dict())
  }
}
