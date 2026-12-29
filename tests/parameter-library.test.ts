import assert from 'node:assert/strict'
import test from 'node:test'
import fields from '../src/parameters/fields.json' with { type: 'json' }
import {
  hiddenLibraryKeys,
  libraryRows,
  libraryValues,
  sourceKey,
} from '../src/parameters/libraryRows.ts'

test('the vertical library hides specified empty fields and drops empty groups after customization', () => {
  assert.equal(fields.length, 54)
  assert.equal(new Set(fields.map((f) => f.key)).size, 54)
  assert.equal(fields.find((f) => f.key === 'name')?.label, '机型')
  assert.equal(fields.find((f) => f.key === 'codes')?.label, '整机唯一编码')
  const rows = libraryRows(fields).flatMap((system) =>
    system.sections.flatMap((section) => section.rows),
  )
  const keys = rows.flatMap((row) => row.headings.map((heading) => sourceKey(heading.key)))
  assert.deepEqual(
    new Set(['name', 'platform', ...hiddenLibraryKeys, ...keys]),
    new Set(fields.map((f) => f.key)),
  )
  for (const key of hiddenLibraryKeys) {
    assert.ok(!rows.some((row) => row.key === key), `${key} should be hidden in the library table`)
  }
  for (const key of ['power', 'engineName', 'tires'])
    assert.ok(rows.some((row) => row.key === key))
  const data = { brand: 'TEST-品牌', engine: 'TEST-ENGINE', power: '0', codes: 'TEST-1, TEST-2' }
  assert.equal(libraryValues(data).engineName, 'TEST-品牌 / TEST-ENGINE')
  assert.equal(libraryValues(data).power, '0')
  assert.equal(libraryValues(data).codes, 'TEST-1, TEST-2')

  const visible = fields.filter((f) => ['engine', 'width', 'height', 'codes', 'source'].includes(f.key))
  const groups = libraryRows(visible)
  assert.deepEqual(
    groups.map((g) => g.name),
    ['动力系统', '整机参数'],
  )
  assert.equal(groups[0].sections[0].rows[0].key, 'engine')
  assert.deepEqual(
    groups[1].sections.map((s) => [s.name, s.rows.length]),
    [['尺寸', 2]],
  )
})

test('tires stay in a single 配套轮胎 row without splitting or clearing values', () => {
  const sample = '前 12.4-24 / 后 16.9-34'
  assert.equal(libraryValues({ tires: sample }).tires, sample)
  assert.equal(libraryValues({ tires: '380/85R24 / 460/85R34' }).tires, '380/85R24 / 460/85R34')
  const [drive] = libraryRows(fields.filter((f) => f.key === 'tires'))
  assert.deepEqual(
    drive.sections[0].rows.map((r) => [r.key, r.headings[0].label]),
    [['tires', '配套轮胎']],
  )
})
