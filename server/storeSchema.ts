import type { DatabaseSync } from 'node:sqlite'
import type { Bom } from './domain.ts'
import { pair } from './domain.ts'
import { generate, initial, variants, variantRules } from './fixtures.ts'
import { initParameters } from './parameters.ts'
import type { Store } from './store.ts'

export function snapshot(db: DatabaseSync, bom: Bom) {
  db.prepare("INSERT INTO history(id,stamp,body) VALUES(?,datetime('now'),?)").run(
    bom.id,
    JSON.stringify(bom),
  )
}

export function activeParts(db: DatabaseSync) {
  return new Set(
    db
      .prepare("SELECT body FROM docs WHERE kind='boms'")
      .all()
      .flatMap((r) => (JSON.parse(String(r.body)) as Bom).items),
  )
}

export function initStoreSchema(store: Store) {
  const { db, demo } = store
  db.exec(`PRAGMA busy_timeout=5000;PRAGMA journal_mode=WAL;
   PRAGMA foreign_keys=ON;
   CREATE TABLE IF NOT EXISTS meta(demo INTEGER,rev INTEGER);
   CREATE TABLE IF NOT EXISTS docs(kind TEXT,key TEXT,body TEXT,PRIMARY KEY(kind,key));
   CREATE TABLE IF NOT EXISTS history(id TEXT,seq INTEGER PRIMARY KEY,stamp TEXT,body TEXT);`)
  const info = db.prepare('SELECT demo FROM meta').get()
  if (info) {
    if (Boolean(info.demo) !== demo) throw Error('数据库环境不符')
  } else {
    db.exec('BEGIN IMMEDIATE')
    db.prepare('INSERT INTO meta VALUES(?,0)').run(+demo)
    for (const r of initial) store.put('rules', pair(r.a, r.b), r)
    if (demo) for (const b of generate()) store.put('boms', b.id, b)
    db.exec('COMMIT')
  }
  // Backfill tag metadata once, without changing any BOM contents or plan snapshots.
  if (demo && !store.read('migration', 'platforms-v1')) {
    db.exec('BEGIN IMMEDIATE')
    try {
      for (const [i, letter] of [...'ABCD'].entries()) {
        const id = 'demo-' + letter
        store.put('platforms', id, { id, name: '平台 ' + letter, prefixes: ['DM1' + i] })
      }
      for (const r of generate())
        if (store.read('boms', r.id)) store.bind('vehicle', r.id, 'demo-' + r.id[4])
      store.put('migration', 'platforms-v1', { done: true })
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  if (!store.read('migration', 'variants-v1')) {
    db.exec('BEGIN IMMEDIATE')
    try {
      for (const r of variantRules) {
        const key = pair(r.a, r.b)
        if (!store.read('rules', key)) store.put('rules', key, r)
      }
      if (demo)
        for (const bom of variants()) {
          if (store.read('boms', bom.id) || store.history(bom.id).length) continue
          store.put('boms', bom.id, bom)
          const platform = bom.id === 'SIM-ROPS' ? 'demo-A' : 'demo-B'
          if (store.read('platforms', platform)) store.bind('vehicle', bom.id, platform)
        }
      store.put('migration', 'variants-v1', { done: true })
      if (info) db.exec('UPDATE meta SET rev=rev+1')
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  // Only the unchanged synthetic V1 fixtures have a known replacement status.
  if (demo && !store.read('migration', 'bomStatusV1')) {
    db.exec('BEGIN IMMEDIATE')
    try {
      let changed = false
      for (const seed of [...generate(), ...variants()]) {
        const old = store.read('boms', seed.id)
        if (
          old?.version === 'V1' &&
          old.frozen === '2026-01-01' &&
          JSON.stringify(old.items) === JSON.stringify(seed.items)
        ) {
          snapshot(db, old)
          store.put('boms', seed.id, seed)
          changed = true
        }
      }
      store.put('migration', 'bomStatusV1', { done: true })
      if (changed) db.exec('UPDATE meta SET rev=rev+1')
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  // Only synthetic drawings have a known initial version. Never infer it from a vehicle.
  if (demo && !store.read('migration', 'partVersionsV1')) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const active = activeParts(db)
      const seeds = new Set([...generate(), ...variants()].flatMap((b) => b.items))
      for (const id of seeds) {
        if (active.has(id) && !store.read('partVersions', id))
          store.put('partVersions', id, { id, version: 'A' })
      }
      store.put('migration', 'partVersionsV1', { done: true })
      if (info) db.exec('UPDATE meta SET rev=rev+1')
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  initParameters(store)
}
