import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { generate, initial } from './fixtures.ts'
import { code, pair, states, valid } from './domain.ts'
import type { Bom, Category, State } from './domain.ts'
const dict: Category[] = JSON.parse(
  readFileSync(new URL('../private/dictionary.json', import.meta.url), 'utf8'),
).rows.filter((d: Category) => d.code)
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
    const all = (k: string) =>
      this.db
        .prepare('SELECT body FROM docs WHERE kind=? ORDER BY key')
        .all(k)
        .map((r) => JSON.parse(String(r.body)))
    return {
      demo: this.demo,
      dict,
      rev: this.rev(),
      boms: all('boms'),
      plans: all('plans'),
      rules: all('rules'),
      decisions: all('decisions'),
    }
  }
  change(action: string, p: any, rev: number) {
    const db = this.db
    db.exec('BEGIN IMMEDIATE')
    try {
      check(rev === this.rev(), '数据已更新，请保留草稿并刷新后重试')
      if (action === 'import' || action === 'retire') {
        check(valid(p.id), '整机编码仅支持英文、数字、点、下划线和短横线')
        const prev: Bom = this.read('boms', p.id)
        if (prev)
          db.prepare("INSERT INTO history(id,stamp,body) VALUES(?,datetime('now'),?)").run(
            p.id,
            JSON.stringify(prev),
          )
        if (action === 'retire') {
          check(prev, '整机不存在')
          db.prepare("DELETE FROM docs WHERE kind='boms' AND key=?").run(p.id)
        } else {
          check(
            list(p.items) && label(p.version) && /^\d{4}-\d\d-\d\d$/.test(p.frozen),
            '请检查清单、版本和冻结日期',
          )
          check(new Date(p.frozen).toISOString().startsWith(p.frozen), '冻结日期无效')
          check(!prev || p.frozen >= prev.frozen, '冻结日期早于当前记录，请核对')
          this.put('boms', p.id, { id: p.id, items: p.items, version: p.version, frozen: p.frozen })
        }
      } else if (action === 'plan') {
        check(
          label(p.name) &&
            list(p.items) &&
            valid(p.base.id) &&
            list(p.base.items) &&
            label(p.base.version) &&
            label(p.base.frozen) &&
            p.items.includes(p.focus),
        )
        this.put('plans', p.name, {
          name: p.name,
          focus: p.focus,
          items: p.items,
          base: { id: p.base.id, version: p.base.version, frozen: p.base.frozen, items: p.base.items },
        })
      } else if (action === 'deletePlan') {
        check(label(p.name))
        db.prepare("DELETE FROM docs WHERE kind='plans' AND key=?").run(p.name)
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
            this.read('rules', pair(code(p.left), code(p.right))) &&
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
