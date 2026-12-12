import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initial, flow, set, value, settings, advance, preset } from '../src/model.ts'
const simulate = (s, t, n = 900) => {
  for (let i = 0; i < n; i++) advance(s, t, 1 / 60)
}
test('Pump flow, outlet throttling and modes', () => {
  const s = initial(),
    t = initial()
  assert.equal(flow(s), 150)
  preset(t, 1)
  t.pumps.fill(0)
  simulate(s, t)
  assert.equal(flow(s), 0)
  t.pumps[0] = 150
  simulate(s, t)
  assert.equal(flow(s), 50)
  t.work[0] = 0
  simulate(s, t)
  assert.equal(flow(s), 25)
  t.emergency[1] = 0
  simulate(s, t)
  assert.equal(flow(s), 0)
  preset(t, 1)
  simulate(s, t)
  assert.equal(flow(s), 250)
  preset(t, 2)
  simulate(s, t)
  assert.equal(flow(s), 0)
  assert.ok(s.gates.every((h) => h === 3.5))
})
test('All 57 controls clamp, settle and remain finite', () => {
  assert.equal(settings.flat().length, 57)
  for (const row of settings.flat()) {
    const s = initial(),
      t = initial()
    for (const lim of [row.min, row.max]) {
      set(row, t, lim + (lim === row.min ? -50 : 50))
      simulate(s, t)
      assert.ok(Math.abs(value(row, s) - lim) < 1e-6, row.label)
    }
  }
})
test('Travelling hoists raise first and lower at the selected bay', () => {
  const s = initial(),
    t = initial()
  s.intakeLift = s.repairLift = t.intakeLift = t.repairLift = 0
  t.intake = 4
  t.repair = 0
  for (let i = 0; i < 1200; i++) {
    advance(s, t, 1 / 60)
    if (s.intake > 0 && s.intake < 4 - 1e-6) assert.ok(s.intakeLift >= 10.499)
    if (s.repair > 1e-6 && s.repair < 5) assert.ok(s.repairLift >= 6.699)
  }
  assert.equal(s.intake, 4)
  assert.equal(s.repair, 0)
  assert.equal(s.intakeLift, 0)
  assert.equal(s.repairLift, 0)
})

import { walker, patrolState, floor, zones } from '../src/patrol.ts'
import { PerspectiveCamera } from 'three'

test('Inspection aisles, keyboard, touch, head movement and 16 automatic stops', () => {
  const canvas = new EventTarget(),
    camera = new PerspectiveCamera(),
    state = patrolState()
  globalThis.window = new EventTarget()
  globalThis.document = { querySelector: () => null }
  canvas.clientWidth = 990
  canvas.setPointerCapture = () => {}
  const w = walker(canvas, camera, state)
  let total = 0
  for (const [i, z] of zones.entries()) {
    w.jump(i)
    const start = camera.position.clone()
    const key = i === 0 ? 'KeyW' : 'ArrowRight'
    window.dispatchEvent(Object.assign(new Event('keydown'), { code: key }))
    w.tick(0.2)
    assert.ok(camera.position.distanceTo(start) > 0.1)
    window.dispatchEvent(Object.assign(new Event('keyup'), { code: key }))
    const angle = camera.rotation.y
    canvas.dispatchEvent(
      Object.assign(new Event('pointerdown'), { pointerId: 1, clientX: 222, clientY: 333 }),
    )
    canvas.dispatchEvent(
      Object.assign(new Event('pointermove'), { pointerId: 1, clientX: 250, clientY: 340 }),
    )
    w.tick(0.1)
    assert.notEqual(angle, camera.rotation.y)
    w.press('KeyD', true)
    for (let n = 0; n < 400; n++) w.tick(0.1)
    assert.ok(state.blocked)
    assert.notEqual(floor(i, state.x, state.z), null)
    w.press('KeyD', false)
    w.jump(i)
    w.tour()
    const stations = new Set()
    for (let n = 0; n < 500; n++) {
      w.tick(0.1)
      assert.notEqual(floor(i, state.x, state.z), null)
      stations.add(state.station)
    }
    assert.equal(stations.size, z.xs.length)
    assert.equal(state.auto, false)
    total += stations.size
  }
  assert.equal(total, 16)
  assert.equal(floor(0, 10, -11), null)
  assert.equal(floor(0, 29.85, -5), 4.7)
  w.jump(-1)
  w.dispose()
})
