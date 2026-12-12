import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assets } from '../src/assets.ts'
import { distribution, scopes, health, workCalendar } from '../src/equipmentStats.ts'

test('点位、专业两种统计口径均覆盖完整台账，每项只计一次', () => {
  for (const rows of [distribution.map((s) => s.items), scopes.slice(2).map((s) => [...s.members])]) {
    const members = rows.flat()
    assert.equal(members.length, assets.length)
    assert.deepEqual(new Set(members), new Set(assets))
    assert.ok(rows.every((group) => group.length > 0))
  }
  assert.equal(scopes[0].total, assets.length)
  assert.equal(scopes[1].total, assets.filter((a) => a.priority === 1).length)
})

test('按北京时间换月，连续十二个月的设备工单均能定位到对应设备', () => {
  const now = Date.parse('2026-12-31T16:00:00Z')
  const months = workCalendar(now)
  assert.equal(months.length, 12)
  assert.equal(months[0].title, '2026.02')
  assert.equal(months[11].title, '2027.01')
  assert.equal(workCalendar(now - 1)[11].title, '2026.12')
  const ids = new Set()
  for (const { title, orders } of months) {
    for (const row of Object.values(orders).flat()) {
      assert.ok(assets.includes(row.asset))
      assert.ok(row.date.startsWith(title + '.'))
      assert.ok(!ids.has(row.id))
      ids.add(row.id)
    }
  }
})

test('完好率由所选月份与分类内待处理的故障设备去重计算', () => {
  const month = workCalendar(Date.parse('2026-05-17T12:00:00Z')).at(-1)
  const issue = month.orders.fault.find((o) => o.pending)
  assert.ok(issue)
  month.orders.fault.push({ ...issue, id: 'second-order' })
  for (const scope of scopes) {
    const pending = [...scope.members].filter((a) =>
      month.orders.fault.some((o) => o.pending && o.asset === a),
    )
    const { count, rate } = health(month, scope)
    assert.equal(count, pending.length)
    assert.ok(Math.abs(rate - ((scope.total - count) * 100) / scope.total) < 1e-8)
  }
})
