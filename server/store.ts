import { emptyEngineering } from './engineering.ts'
import { revise, correct } from './actions.ts'
import { initParameters, machines } from './parameters.ts'
import { randomUUID } from 'node:crypto'
import { normalize, tagKey } from './platforms.ts'
import type { Platform } from './platforms.ts'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { generate, initial, variants, variantRules } from './fixtures.ts'
import { code, pair, states, valid, currentVersion } from './domain.ts'
import type { Bom, Category, State, Rule, Decision } from './domain.ts'
const dict: Category[] = JSON.parse(
  readFileSync(new URL('../private/dictionary.json', import.meta.url), 'utf8'),
).rows.filter((d: Category) => d.code)
// Legacy rows predate the preset flag. Only apply variant filtering to unchanged built-ins.
const defaults = new Map(initial.map((r) => [pair(r.a, r.b), r]))
function withScope(r: Rule) {
  const original = defaults.get(pair(r.a, r.b))
  return original && original.kind === r.kind && original.check === r.check ? { ...r, preset: true } : r
}
const has = (c: string) => dict.some((d) => d.code === c)
function check(ok: unknown, msg = '数据格式有误') {
  if (!ok) throw Error(msg)
}
const label = (s: string, n = 80) =>
  typeof s === 'string' && s.trim().length > 0 && s.length <= n && !/[\r\n\0]/.test(s)
const list = (a: string[]) => Array.isArray(a) && a.length > 0 && a.length <= 500 && a.every(valid)
export class Store {
  db: DatabaseSync
  demo: boolean
  constructor(file: string, demo: boolean) {
    this.demo = demo
    this.db = new DatabaseSync(file)
    const db = this.db
    db.exec(`PRAGMA busy_timeout=5000;PRAGMA journal_mode=WAL;
   CREATE TABLE IF NOT EXISTS meta(demo INTEGER,rev INTEGER);
   CREATE TABLE IF NOT EXISTS docs(kind TEXT,key TEXT,body TEXT,PRIMARY KEY(kind,key));
   CREATE TABLE IF NOT EXISTS history(id TEXT,seq INTEGER PRIMARY KEY,stamp TEXT,body TEXT);`)
    const info = db.prepare('SELECT demo FROM meta').get()
    if (info) check(Boolean(info.demo) === demo, '数据库环境不符')
    else {
      db.exec('BEGIN IMMEDIATE')
      db.prepare('INSERT INTO meta VALUES(?,0)').run(+demo)
      for (const r of initial) this.put('rules', pair(r.a, r.b), r)
      if (demo) for (const b of generate()) this.put('boms', b.id, b)
      db.exec('COMMIT')
    }
    // Backfill tag metadata once, without changing any BOM contents or plan snapshots.
    if (demo && !this.read('migration', 'platforms-v1')) {
      db.exec('BEGIN IMMEDIATE')
      try {
        for (const [i, letter] of [...'ABCD'].entries()) {
          const id = 'demo-' + letter
          this.put('platforms', id, { id, name: '平台 ' + letter, prefixes: ['DM1' + i] })
        }
        for (const r of generate())
          if (this.read('boms', r.id)) this.bind('vehicle', r.id, 'demo-' + r.id[4])
        this.put('migration', 'platforms-v1', { done: true })
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    }
    if (!this.read('migration', 'variants-v1')) {
      db.exec('BEGIN IMMEDIATE')
      try {
        for (const r of variantRules) {
          const key = pair(r.a, r.b)
          if (!this.read('rules', key)) this.put('rules', key, r)
        }
        if (demo)
          for (const bom of variants()) {
            if (this.read('boms', bom.id) || this.history(bom.id).length) continue
            this.put('boms', bom.id, bom)
            const platform = bom.id === 'SIM-ROPS' ? 'demo-A' : 'demo-B'
            if (this.read('platforms', platform)) this.bind('vehicle', bom.id, platform)
          }
        this.put('migration', 'variants-v1', { done: true })
        if (info) db.exec('UPDATE meta SET rev=rev+1')
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    }
    // Only the unchanged synthetic V1 fixtures have a known replacement status.
    if (demo && !this.read('migration', 'bomStatusV1')) {
      db.exec('BEGIN IMMEDIATE')
      try {
        let changed = false
        for (const seed of [...generate(), ...variants()]) {
          const old = this.read('boms', seed.id)
          if (
            old?.version === 'V1' &&
            old.frozen === '2026-01-01' &&
            JSON.stringify(old.items) === JSON.stringify(seed.items)
          ) {
            this.snapshot(old)
            this.put('boms', seed.id, seed)
            changed = true
          }
        }
        this.put('migration', 'bomStatusV1', { done: true })
        if (changed) db.exec('UPDATE meta SET rev=rev+1')
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    }
    // Only synthetic drawings have a known initial version. Never infer it from a vehicle.
    if (demo && !this.read('migration', 'partVersionsV1')) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const active = this.activeParts()
        const seeds = new Set([...generate(), ...variants()].flatMap((b) => b.items))
        for (const id of seeds) {
          if (active.has(id) && !this.read('partVersions', id))
            this.put('partVersions', id, { id, version: 'A' })
        }
        this.put('migration', 'partVersionsV1', { done: true })
        if (info) db.exec('UPDATE meta SET rev=rev+1')
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    }
    initParameters(this)
  }
  private snapshot(bom: Bom) {
    this.db
      .prepare("INSERT INTO history(id,stamp,body) VALUES(?,datetime('now'),?)")
      .run(bom.id, JSON.stringify(bom))
  }
  private remove(kind: string, key: string) {
    this.db.prepare('DELETE FROM docs WHERE kind=? AND key=?').run(kind, key)
  }
  private platform(id: string) {
    check(id === '' || (valid(id) && this.read('platforms', id)), '请选择已创建的平台')
    return id
  }
  private activeParts() {
    return new Set(
      this.db
        .prepare("SELECT body FROM docs WHERE kind='boms'")
        .all()
        .flatMap((r) => (JSON.parse(String(r.body)) as Bom).items),
    )
  }
  bind(type: 'vehicle' | 'part', key: string, platformId: string) {
    const binding = type + ':' + key
    if ((platformId === 'auto' && type === 'part') || (type === 'vehicle' && platformId === '')) {
      this.db.prepare("DELETE FROM docs WHERE kind='bindings' AND key=?").run(binding)
    } else this.put('bindings', binding, { type, key, platformId: this.platform(platformId) })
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
      this.db
        .prepare(
          "UPDATE parameters SET rev=rev+1 WHERE 'vehicle:'||name IN (SELECT key FROM docs WHERE kind='bindings' AND json_extract(body,'$.platformId')=?)",
        )
        .run(id)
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
      dict,
      rev: this.rev(),
      boms: all('boms').map(visible),
      platforms: all('platforms').sort((a, b) => a.name.localeCompare(b.name, 'zh-CN')),
      bindings: all('bindings'),
      plans: all('plans').map((p) => ({ ...p, base: visible(p.base) })),
      rules: all('rules').map(withScope),
      partChecks: all('partChecks'),
      partVersions: all('partVersions'),
      decisions: all('decisions'),
    }
  }
  private editPart(p: {
    original: string
    id: string
    platformId: string
    affected: number
    version: string
  }) {
    const { original, id, platformId, version } = p
    check(currentVersion(version), '总成当前版本仅允许 S、S转A、A')
    const state = this.state()
    const refs = state.boms.filter((b) => b.items.includes(original))
    check(refs.length > 0 && refs.length === p.affected, '图号引用范围已变化，请重新核对')
    const oldTag = this.read('bindings', 'part:' + original)?.platformId ?? 'auto'
    const oldVersion = this.read('partVersions', original)?.version
    check(id !== original || platformId !== oldTag || version !== oldVersion, '没有修改内容')
    if (id !== original) {
      check(
        !state.boms.some((b) => b.items.includes(id)),
        '新图号已在使用，不能合并。请在整机清单中逐台替换',
      )
      const involves = (r: Decision, key: string) => r.left === key || r.right === key
      check(
        !this.read('bindings', 'part:' + id) &&
          !this.read('partVersions', id) &&
          !this.read('partChecks', id) &&
          !state.decisions.some((r) => involves(r, id)),
        '新图号已有维护记录，不能覆盖',
      )
      const records = state.decisions.filter((r) => involves(r, original))
      check(
        !records.length || code(original) === code(id),
        '原图号有工程结论，不能跨分类转移，请在整机清单中修改',
      )
      for (const ref of refs) {
        const bom: Bom = this.read('boms', ref.id)
        this.snapshot(bom)
        this.put('boms', bom.id, {
          ...bom,
          items: bom.items.map((item) => (item === original ? id : item)),
        })
      }
      const notes = this.read('partChecks', original)
      if (notes) {
        this.put('partChecks', id, { ...notes, id })
        this.remove('partChecks', original)
      }
      for (const r of records) {
        const left = r.left === original ? id : r.left
        const right = r.right === original ? id : r.right
        this.remove('decisions', pair(r.left, r.right))
        this.put('decisions', pair(left, right), { ...r, left, right })
      }
      this.put('engineering', 'main', correct(state.engineering, original, id))
      this.remove('bindings', 'part:' + original)
      this.remove('partVersions', original)
    }
    this.put('partVersions', id, { id, version })
    this.bind('part', id, platformId)
  }
  change(action: string, p: any, rev: number) {
    const db = this.db
    db.exec('BEGIN IMMEDIATE')
    try {
      check(rev === this.rev(), '数据已更新，请保留草稿并刷新后重试')
      if (action.startsWith('eng:'))
        this.put('engineering', 'main', revise(this.state(), action.slice(4), p))
      else if (action === 'platform') {
        this.saveTag(p)
      } else if (action === 'bind') {
        check(p.type === 'part' || p.type === 'vehicle')
        check(
          Array.isArray(p.keys) && p.keys.length && p.keys.length <= 1500,
          '请选取 1 至 1500 个对象',
        )
        const keys = new Set<string>(p.keys)
        const active = p.type === 'part' ? this.activeParts() : null
        for (const key of keys) {
          check(
            valid(key) && (active ? active.has(key) : this.read('boms', key)),
            '存在未入库或停产的对象，未修改',
          )
          this.bind(p.type, key, p.platformId)
        }
      } else if (action === 'editPart') {
        check(valid(p.original) && valid(p.id) && p.confirmed === p.original, '请核对并确认原总成图号')
        this.editPart(p)
      } else if (action === 'import' || action === 'retire' || action === 'editVehicle') {
        check(valid(p.id), '整机编码仅支持英文、数字、点、下划线和短横线')
        check(!this.read('formerVehicle', p.id), '原编码已更正，请核实整机编码')
        check(
          !db
            .prepare('SELECT 1 FROM parameters WHERE name=? COLLATE NOCASE AND name<>?')
            .get(p.id, p.id),
          '参数档案存在大小写冲突，请核实',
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
        const prev: Bom = this.read('boms', original)
        if (editing) {
          check(prev && p.confirmed === original, '请核对并确认原整机编码')
          this.platform(p.platformId)
          if (original !== p.id) {
            check(
              !this.read('boms', p.id) &&
                !db.prepare('SELECT 1 FROM parameters WHERE name=?').get(p.id) &&
                !this.read('bindings', 'vehicle:' + p.id) &&
                !this.history(p.id).length,
              '整机编码已使用或已有历史，不能覆盖',
            )
          } else {
            check(
              prev.version !== p.version ||
                JSON.stringify(prev.items) !== JSON.stringify(p.items) ||
                (this.read('bindings', 'vehicle:' + original)?.platformId ?? '') !== p.platformId,
              '没有修改内容',
            )
          }
        }
        if (prev) this.snapshot(prev)
        if (action === 'retire') {
          check(prev, '整机不存在')
          db.prepare("DELETE FROM docs WHERE kind='boms' AND key=?").run(p.id)
        } else {
          check(list(p.items), '请检查清单，需包含 1～500 行有效图号')
          const aliases = this.read('engineering', 'main')?.aliases
          if (aliases)
            check(
              p.items.every((x: string) => !aliases['part:' + x] || prev?.items.includes(x)),
              '导入内容包含已更正图号，请核实',
            )
          check(currentVersion(p.version), '当前版本仅允许 S、S转A、A')
          if (original !== p.id) {
            db.prepare('UPDATE parameters SET name=?,rev=rev+1 WHERE name=?').run(p.id, original)
            this.put('engineering', 'main', correct(this.state().engineering, original, p.id, true))
            this.put('formerVehicle', original, { id: p.id })
            this.remove('boms', original)
            this.remove('bindings', 'vehicle:' + original)
            db.prepare('UPDATE history SET id=? WHERE id=?').run(p.id, original)
          }
          if ('platformId' in p && (editing || p.platformId)) this.bind('vehicle', p.id, p.platformId)
          this.put('boms', p.id, { id: p.id, items: p.items, version: p.version })
        }
      } else if (action === 'plan') {
        check(
          label(p.name) &&
            list(p.items) &&
            valid(p.base.id) &&
            list(p.base.items) &&
            (currentVersion(p.base.version) || p.base.version === '') &&
            p.items.includes(p.focus),
        )
        this.put('plans', p.name, {
          ...('platformId' in p ? { platformId: this.platform(p.platformId) } : {}),
          name: p.name,
          focus: p.focus,
          items: p.items,
          base: { id: p.base.id, version: p.base.version, items: p.base.items },
        })
      } else if (action === 'deletePlan') {
        check(label(p.name))
        db.prepare("DELETE FROM docs WHERE kind='plans' AND key=?").run(p.name)
      } else if (action === 'partChecks') {
        check(valid(p.id) && this.activeParts().has(p.id), '请选择在产清单中的完整总成图号')
        check(
          Array.isArray(p.checks) &&
            p.checks.length <= 20 &&
            p.checks.every((line: string) => label(line, 500)),
          '每个图号最多 20 条检查事项，每条 1～500 字且不能换行',
        )
        const checks = p.checks.map((line: string) => line.trim())
        check(new Set(checks).size === checks.length, '检查事项重复，请合并后保存')
        if (checks.length) this.put('partChecks', p.id, { id: p.id, checks })
        else db.prepare("DELETE FROM docs WHERE kind='partChecks' AND key=?").run(p.id)
      } else if (action === 'rule') {
        check(
          has(p.a) && has(p.b) && p.a !== p.b && label(p.kind, 20) && label(p.check, 500),
          '请填写两个不同分类、关系及检查事项',
        )
        this.put('rules', pair(p.a, p.b), { a: p.a, b: p.b, kind: p.kind, check: p.check })
      } else if (action === 'decision') {
        check(
          valid(p.left) &&
            valid(p.right) &&
            (this.read('rules', pair(code(p.left), code(p.right))) ||
              this.state().engineering.rules.some(
                (r) =>
                  pair(r.a, r.b) === pair(code(p.left), code(p.right)) &&
                  r.parts.every((x) => x === p.left || x === p.right),
              )) &&
            label(p.note, 500) &&
            states.includes(p.state),
          '需选择已关联的两个图号，并填写结论依据',
        )
        this.put('decisions', pair(p.left, p.right), {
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
}
