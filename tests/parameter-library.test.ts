import assert from 'node:assert/strict'
import test from 'node:test'
import fields from '../src/parameters/fields.json' with { type: 'json' }
import { libraryRows, libraryValues, sourceKey, tireValues } from '../src/parameters/libraryRows.ts'

test('the vertical library covers every field and drops empty groups after customization', () => {
  const rows = libraryRows(fields, false).flatMap((system) =>
    system.sections.flatMap((section) => section.rows),
  )
  const keys = rows.flatMap((row) => row.headings.map((heading) => sourceKey(heading.key)))
  assert.deepEqual(new Set(['name', 'platform', ...keys]), new Set(fields.map((f) => f.key)))
  assert.deepEqual(
    rows.slice(0, 3).map((row) => row.key),
    ['power', 'source', 'engineName'],
  )
  const data = { brand: '青禾动力', engine: 'AR4-120', power: '0' }
  assert.equal(libraryValues(data).engineName, '青禾动力 / AR4-120')
  assert.equal(libraryValues(data).power, '0')

  const visible = fields.filter((f) => ['engine', 'width', 'height'].includes(f.key))
  const groups = libraryRows(visible, false)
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

test('tire rows preserve size slashes and keep unassigned or ambiguous specs verbatim', () => {
  assert.deepEqual(tireValues('前 12.4-24 / 后 16.9-34'), {
    frontTire: '12.4-24',
    rearTire: '16.9-34',
    tires: '',
  })
  assert.deepEqual(tireValues('前轮胎：380/85R24，后轮胎：460/85R34'), {
    frontTire: '380/85R24',
    rearTire: '460/85R34',
    tires: '',
  })
  for (const tires of ['380/85R24 / 460/85R34', '前后同规格', '前 1 / 后 2，前 3 / 后 4']) {
    assert.deepEqual(tireValues(tires), { tires })
  }
  const [drive] = libraryRows(
    fields.filter((f) => f.key === 'tires'),
    true,
  )
  assert.deepEqual(
    drive.sections[0].rows.map((r) => r.key),
    ['frontTire', 'rearTire', 'tires'],
  )
})
