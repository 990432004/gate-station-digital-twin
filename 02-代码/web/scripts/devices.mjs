import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assets, assetById, assetPosition, assetVisible } from '../src/assets.ts'
import { initial, advance, settings, set, value } from '../src/model.ts'
import { buildings } from '../src/floors.ts'
import { zones } from '../src/patrol.ts'
import { points, destinations, navigation } from '../src/navigation.ts'

test('I005 · Every equipment entry is reachable and each parameter has a device', () => {
  assert.equal(assetById.size, assets.length)
  assert.deepEqual(new Set(assets.map((a) => a.site)), new Set(points))
  assert.deepEqual(new Set(assets.flatMap((a) => a.rows)), new Set(settings.flat()))
  const s = initial()
  for (const a of assets) {
    assert.equal(assetById.get(a.id), a)
    assert.equal(destinations[a.view], a.site, a.id)
    assert.ok(a.radius > 0 && a.eye.every(Number.isFinite), a.id)
    assert.ok(a.properties.length && a.metrics(s).length && a.state(s), a.id)
    for (const zone of a.zones) {
      assert.ok(assetVisible(a, null, zone), a.id)
      assert.ok(a.station === undefined || zones[zone].xs[a.station] !== undefined, a.id)
    }
    if (a.floor !== undefined) assert.ok(buildings[a.site].floors[a.floor], a.id)
    else assert.ok(a.zones.length || assetVisible(a, null, -1, a.view), a.id)
  }
})

test('I005 · Each cut exposes its own devices and hides the other storeys', () => {
  for (const [site, spec] of Object.entries(buildings)) {
    spec.floors.forEach((row, floor) => {
      const cut = { building: site, floor, height: spec.height }
      const items = assets.filter((a) => assetVisible(a, cut))
      assert.ok(items.length, row.name)
      for (const a of items) {
        assert.equal(a.site, site)
        assert.equal(a.floor, floor)
        assert.deepEqual(assetPosition(a, initial(), cut), a.pos(initial()))
      }
      assert.ok(!assets.some((a) => assetVisible(a, { ...cut, height: 0 })))
    })
  }
})

test('I005 · Equipment anchors and readouts remain valid at both limits and while changing bays', () => {
  const state = initial(),
    target = initial()
  for (const extreme of ['max', 'min']) {
    for (const row of settings.flat()) set(row, target, row[extreme])
    for (let i = 0; i < 60; i++) {
      advance(state, target, 0.25)
      for (const a of assets) {
        const position = assetPosition(a, state)
        assert.ok(position.length === 3 && position.every(Number.isFinite), a.id)
        const text = JSON.stringify([a.name, a.properties, a.state(state), a.metrics(state)])
        assert.doesNotMatch(text, /NaN|undefined|Infinity|模拟|示意|仿真|演示/, a.id)
      }
    }
  }
})

test('I005 · Pump, motor and impeller share controls, while adjacent units remain unchanged', () => {
  const pump = assetById.get('pump-1'),
    state = initial(),
    target = initial()
  for (const rpm of [120, 150]) {
    set(pump.rows[0], target, rpm)
    advance(state, target, 1)
    assert.equal(state.pumps[1], 0)
    assert.equal(value(settings[1][0], state), rpm)
    for (const id of ['pump-1', 'motor-1', 'impeller-1']) {
      const a = assetById.get(id)
      assert.equal(value(a.rows[0], state), rpm)
      assert.ok(a.metrics(state).some(([, v]) => v === rpm + ' rpm'))
      assert.ok(a.metrics(state).some(([, v]) => v === (rpm / 3).toFixed(2) + ' m³/s'))
    }
  }
})

test('I005 · A side view persists during scrubbing and resets when a different floor opens', () => {
  const calls = []
  const nav = navigation(
    () => ({
      sideView() {
        calls.push('side')
      },
      recenter() {
        calls.push('top')
      },
      go() {},
      split() {},
    }),
    { zone: -1 },
  )
  nav.visit('house')
  nav.layers('house', 3, 26)
  nav.perspective(true)
  nav.layers('house', 3, 40, true)
  assert.equal(nav.side, true)
  nav.perspective(false)
  assert.equal(nav.cut.height, 40)
  assert.deepEqual(calls, ['side', 'top'])
  nav.perspective(true)
  nav.layers('house', 2, 40)
  assert.equal(nav.side, false)
})
