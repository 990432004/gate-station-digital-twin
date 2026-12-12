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

import { nearPlane } from '../src/depth.ts'

test('Aerial depth separates survey surfaces while preserving close-up and patrol views', () => {
  const far = 2000
  for (const [y, x, distance] of [
    [60, 72, 160],
    [247, 318, 420],
    [590, 47, 589],
  ]) {
    const near = nearPlane(y, x, distance, false)
    // Maximum world-space size of a single 24-bit depth step at the target.
    const resolution = (distance ** 2 * (far - near)) / (near * far * (2 ** 24 - 1))
    assert.ok(resolution < 0.001)
    assert.ok(near < distance && near < y - 40)
  }
  assert.equal(nearPlane(5.6, 30, 2.2, true), 0.045)
  assert.equal(nearPlane(18, 30, 84, false), 0.14)
  assert.equal(nearPlane(-1.68, 30, 8, false), 0.14)
  assert.equal(nearPlane(80, -320, 200, false), 0.14)
  assert.ok(nearPlane(590, 47, 2.2, false) < 2.2)
})

import { currentTargets, advanceCurrents } from '../src/model.ts'

test('Closed bays clear all 23 targets; gravity currents require positive head and open gates', () => {
  const s = initial()
  s.pumps.fill(0)
  const out = new Float32Array(23).fill(1)
  assert.equal(currentTargets(s, out), out)
  assert.deepEqual(out, new Float32Array(23))
  s.gates.fill(4.5)
  s.wan.fill(4.5)
  s.lan.fill(4.5)
  s.level = 1
  for (const tail of [1, 1.5]) {
    s.tail = tail
    assert.deepEqual(currentTargets(s), out)
  }
  s.tail = 0.8
  const weak = currentTargets(s)
  s.tail = 0.3
  const strong = currentTargets(s)
  for (const i of [0, 5, 16, 19, 20, 22]) {
    assert.ok(0 < weak[i] && weak[i] < strong[i] && strong[i] <= 1)
  }
  s.level = 3.5
  assert.ok(currentTargets(s).every((x, i) => x === (i >= 6 && i < 16 ? 0 : 1)))
})

test('The shared maintenance gate limits only its selected main sluice', () => {
  const s = initial()
  s.level = 1.8
  s.tail = 1.2
  s.gates.fill(4.5)
  const open = currentTargets(s)
  for (let i = 0; i < 6; i++) {
    s.repair = i
    s.repairLift = 0
    const closed = open.slice()
    closed[i] = 0
    assert.deepEqual(currentTargets(s), closed)
    s.repairLift = 1.5
    const restricted = currentTargets(s)[i]
    assert.ok(restricted > 0 && restricted < open[i])
    s.gates[i] = 1.5
    s.repairLift = 6.7
    assert.equal(currentTargets(s)[i], restricted)
    s.gates[i] = 4.5
  }
  assert.deepEqual(currentTargets(s), open)
})

test('Each pump feeds two independent outlets throttled by speed and the tighter discharge gate', () => {
  const s = initial()
  s.tail = s.level + 0.3
  s.pumps.fill(0)
  s.work.fill(6)
  for (let i = 0; i < 5; i++) {
    s.pumps[i] = 75
    s.work[2 * i] = 3
    s.emergency[2 * i] = 4
    s.emergency[2 * i + 1] = 1.5
    const expected = new Float32Array(23)
    expected.set([0.25, 0.125], 6 + 2 * i)
    assert.deepEqual(currentTargets(s), expected)
    s.work[2 * i] = 0
    s.emergency[2 * i + 1] = 0
    assert.deepEqual(currentTargets(s), new Float32Array(23))
    s.pumps[i] = 0
  }
})

test('Four Wan and three Lan gates map to separate branch wakes at half the station head', () => {
  const s = initial()
  s.pumps.fill(0)
  s.level = 2
  s.tail = 1.5
  s.gates[1] = 4.5
  const reference = currentTargets(s)[1]
  s.gates[1] = 0
  for (const [key, start] of [
    ['wan', 16],
    ['lan', 20],
  ]) {
    for (let i = 0; i < s[key].length; i++) {
      s[key][i] = 4.5
      const target = currentTargets(s)
      assert.equal(target.filter((v) => v > 0).length, 1)
      assert.ok(Math.abs(target[start + i] * Math.SQRT2 - reference) < 1e-6)
      s[key][i] = 1.5
      const reduced = currentTargets(s)[start + i]
      assert.ok(reduced > 0 && reduced < target[start + i])
      s[key][i] = 0
    }
  }
})

test('Wake energy ramps up, pauses exactly, then decays monotonically to rest', () => {
  const target = currentTargets(initial())
  const energy = new Float32Array(23)
  advanceCurrents(energy, target, 0.2)
  assert.ok(energy[6] > 0 && energy[6] < target[6])
  const halfSteps = new Float32Array(23)
  for (let i = 0; i < 2; i++) advanceCurrents(halfSteps, target, 0.1)
  assert.ok(Math.abs(energy[6] - halfSteps[6]) < 1e-6)
  const stopped = new Float32Array(23)
  energy[0] = 0.0005
  const paused = energy.slice()
  advanceCurrents(energy, stopped, 0)
  assert.deepEqual(energy, paused)
  advanceCurrents(energy, stopped, 0.2)
  assert.ok(energy[6] > 0 && energy[6] < paused[6])
  assert.equal(energy[0], 0)
  for (let i = 0; i < 450; i++) {
    const before = energy[6]
    advanceCurrents(energy, stopped, 1 / 60)
    assert.ok(energy[6] >= 0 && energy[6] <= before)
  }
  assert.deepEqual(energy, stopped)
})

test('The selected 6 m intake throttles both outlets and the indicated pump flow together', () => {
  const s = initial()
  preset(s, 1)
  for (let pump = 0; pump < 5; pump++) {
    s.intake = pump
    for (const [lift, fraction] of [
      [0, 0],
      [1.5, 0.25],
      [3, 0.5],
      [6, 1],
      [10.5, 1],
    ]) {
      s.intakeLift = lift
      const targets = currentTargets(s).slice(6, 16)
      const expected = new Float32Array(10).fill(1)
      expected.fill(fraction, 2 * pump, 2 * pump + 2)
      assert.deepEqual(targets, expected)
      assert.equal(flow(s), 200 + 50 * fraction)
    }
  }
  s.pumps[4] = 75
  s.intakeLift = 3
  s.work[8] = 3
  s.emergency[9] = 0
  const jets = currentTargets(s).slice(6, 16)
  assert.equal(jets[8], 0.125)
  assert.equal(jets[9], 0)
  assert.equal(
    flow(s),
    jets.reduce((total, power) => total + 25 * power, 0),
  )
})

import { buildings, floorLift } from '../src/floors.ts'

test('All ten floor cuts lift, change height and reset without displacing neighbours', () => {
  const placements = new Map()
  const lift = floorLift((id, i, gap) => {
    assert.ok(gap >= 0 && gap <= buildings[id].max)
    placements.set(id + i, gap)
    assert.ok([...placements.values()].filter((x) => x > 0).length <= 1)
  })
  let time = 0
  for (const [id, spec] of Object.entries(buildings)) {
    for (let i = 0; i < spec.floors.length; i++) {
      lift.move(id, i, spec.height, time)
      time += 1400
      assert.equal(lift.sample(time), spec.height)
      assert.equal(placements.get(id + i), spec.height)
      lift.move(id, i, spec.max, time)
      const part = lift.sample(time + 100)
      assert.ok(part > spec.height && part < spec.max)
      time += 1000
      assert.equal(lift.sample(time), spec.max)
    }
  }
  lift.move('house', 0, 10, time)
  lift.move('gate', 1, 5, time + 210)
  lift.sample(time + 700)
  lift.clear()
  assert.equal(lift.sample(time + 2000), 0)
  assert.equal(placements.size, 10)
  assert.ok([...placements.values()].every((x) => x === 0))
})

test('A floor change closes the previous cut first, including during rapid slider changes', () => {
  const applied = []
  const lift = floorLift((...args) => applied.push(args))
  lift.move('house', 1, 26, 0)
  lift.sample(920)
  lift.move('house', 2, 26, 920)
  lift.sample(1250)
  assert.equal(applied.at(-1)[1], 1)
  assert.ok(applied.at(-1)[2] < 26)
  lift.sample(2450)
  assert.deepEqual(applied.slice(-2), [
    ['house', 1, 0],
    ['house', 2, 26],
  ])
  lift.move('house', 2, 0, 2450)
  lift.sample(2850)
  lift.move('house', 2, 15, 2850)
  lift.sample(4200)
  assert.deepEqual(applied.at(-1), ['house', 2, 15])
})

test('Dragging the height slider overrides pending animations and follows the pointer immediately', () => {
  const applied = []
  const lift = floorLift((...args) => applied.push(args))
  lift.move('gate', 1, 15, 0)
  lift.sample(230)
  lift.move('house', 0, 26, 240)
  lift.scrub('house', 0, 21)
  assert.deepEqual(applied.slice(-2), [
    ['gate', 1, 0],
    ['house', 0, 21],
  ])
  lift.scrub('house', 0, 5)
  assert.equal(lift.sample(3900), 5)
  lift.clear()
  assert.equal(lift.sample(5000), 0)
})

import { reactive } from 'vue'
import { navigation, points, tabViews } from '../src/navigation.ts'

// Mirror the viewer's synchronous inspection handoff without creating WebGL.
function navigationFixture() {
  const walk = reactive(patrolState())
  const calls = []
  const viewer = {
    go: (...args) => calls.push(['go', ...args]),
    split: (...args) => calls.push(['split', ...args]),
    inspect(zone, station) {
      calls.push(['inspect', zone, station])
      walk.zone = zone
      walk.station = station
    },
  }
  return { walk, calls, nav: navigation(() => viewer, walk) }
}

test('I004 · Overview, six points and close-ups resolve to the correct detail and return to park', () => {
  const { nav, calls } = navigationFixture()
  assert.equal(nav.screen, 'overview')
  assert.equal(nav.point, null)
  assert.deepEqual(points, ['house', 'gate', 'rack', 'management', 'wan', 'lan'])
  nav.visit('park')
  for (const [point, views] of Object.entries({
    house: ['house', 'pump', 'channel', 'outlet', 'discharge', 'aux', 'lift', 'service'],
    gate: ['gate', 'drum', 'sluice'],
    rack: ['rack'],
    management: ['management'],
    wan: ['wan'],
    lan: ['lan'],
  })) {
    for (const view of views) {
      nav.visit(view)
      assert.equal(nav.view, view)
      assert.equal(nav.point, point, view)
      assert.equal(nav.screen, 'point')
      assert.equal(calls.at(-1)[1], view)
      nav.back()
      assert.equal(nav.view, 'park')
      assert.equal(nav.screen, 'overview')
      assert.equal(nav.point, null)
      assert.equal(calls.at(-1)[1], 'park')
    }
  }
})

test('I004 · Parameter tabs and folding leave the current floor, height and camera untouched', () => {
  const { nav, calls } = navigationFixture()
  nav.visit('house', 4)
  nav.layers('gate', 1, 12)
  assert.equal(nav.cut, null)
  nav.layers('house', 2, 26)
  nav.layers('house', 2, 19, true)
  assert.deepEqual(calls, [
    ['go', 'house', false, 4],
    ['split', 'house', 2, 26, false],
    ['split', 'house', 2, 19, true],
  ])
  nav.collapsed = true
  nav.settings()
  assert.equal(nav.collapsed, false)
  assert.equal(nav.screen, 'parameters')
  assert.equal(nav.tab, 1)
  for (let tab = 0; tab < tabViews.length; tab++) nav.tab = tab
  nav.collapsed = true
  nav.settings()
  assert.equal(nav.tab, tabViews.length - 1)
  assert.equal(nav.screen, 'parameters')
  nav.settings()
  assert.equal(nav.screen, 'point')
  assert.equal(nav.point, 'house')
  assert.equal(nav.unit, 4)
  assert.deepEqual(nav.cut, { building: 'house', floor: 2, height: 19 })
  assert.equal(calls.length, 3)
})

test('I004 · Inspection uses the selected floor and returns with its point and lift height intact', () => {
  for (const [building, layer, zone] of [
    ['house', 0, 0],
    ['house', 1, 0],
    ['house', 2, 2],
    ['house', 3, 2],
    ['gate', 1, 1],
  ]) {
    const { nav, walk, calls } = navigationFixture()
    nav.visit('park')
    nav.visit(building, 3)
    nav.layers(building, layer, 13, true)
    nav.inspect()
    assert.equal(nav.screen, 'inspection')
    assert.equal(walk.zone, zone)
    const count = calls.length
    nav.settings()
    nav.visit('rack')
    nav.layers(building, 0, 5)
    assert.equal(calls.length, count)
    nav.back()
    assert.equal(walk.zone, -1)
    assert.equal(nav.screen, 'point')
    assert.equal(nav.point, building)
    assert.equal(nav.unit, 3)
    assert.deepEqual(nav.cut, { building, floor: layer, height: 13 })
    nav.back()
    assert.equal(nav.cut, null)
    assert.equal(nav.view, building)
    nav.back()
    assert.equal(nav.view, 'park')
    assert.equal(nav.screen, 'overview')
  }
})

test('I004 · Explicit parameter locations synchronise detail and pump inspection station', () => {
  const { nav, walk, calls } = navigationFixture()
  nav.visit('gate')
  nav.layers('gate', 1, 16)
  nav.settings()
  assert.equal(nav.tab, 2)
  nav.tab = 1
  nav.visit(tabViews[nav.tab], 4)
  assert.deepEqual(calls.at(-1), ['go', 'pump', false, 4])
  assert.equal(nav.cut, null)
  assert.equal(nav.point, 'house')
  nav.back()
  assert.equal(nav.screen, 'point')
  assert.equal(nav.view, 'pump')
  nav.inspect()
  assert.equal(walk.zone, 2)
  assert.equal(walk.station, 4)
  nav.inspect(-1)
  assert.equal(nav.view, 'pump')
  assert.equal(nav.unit, 4)
  nav.visit('drum')
  nav.inspect(1, 5)
  assert.deepEqual(calls.at(-1), ['inspect', 1, 5])
  nav.inspect(-1)
  assert.equal(nav.point, 'gate')
  assert.equal(nav.view, 'drum')
  nav.back()
  assert.equal(nav.view, 'home')
})

test('I004 · Previous and next wrap around both groups and unsupported points cannot start a patrol', () => {
  const { nav, calls } = navigationFixture()
  nav.adjacent(1)
  assert.equal(calls.length, 0)
  nav.visit('channel')
  nav.adjacent(-1)
  assert.equal(nav.point, 'lan')
  for (const point of points) {
    nav.adjacent(1)
    assert.equal(nav.point, point)
    if (['rack', 'management', 'wan', 'lan'].includes(point)) {
      const count = calls.length
      nav.inspect()
      assert.equal(calls.length, count)
    }
  }
  nav.adjacent(1)
  assert.equal(nav.point, 'house')
  nav.layers('house', 1, 18)
  nav.adjacent(1)
  assert.equal(nav.point, 'gate')
  assert.equal(nav.cut, null)
})

test('I004 · Back closes settings, resets the cut, returns to the overview, then folds the panel', () => {
  const { nav, calls } = navigationFixture()
  nav.visit('management')
  nav.layers('management', 2, 12)
  nav.settings()
  nav.back()
  assert.equal(nav.screen, 'point')
  assert.equal(nav.cut.height, 12)
  assert.equal(calls.length, 2)
  nav.back()
  assert.equal(nav.cut, null)
  assert.equal(nav.point, 'management')
  nav.back()
  assert.equal(nav.screen, 'overview')
  const count = calls.length
  nav.back()
  assert.equal(nav.collapsed, true)
  assert.equal(calls.length, count)
})

test('I004 · The parameter page remembers its category until the destination changes', () => {
  const { nav } = navigationFixture()
  nav.visit('gate')
  nav.settings()
  nav.tab = 7
  nav.back()
  nav.settings()
  assert.equal(nav.tab, 7)
  nav.back()
  nav.visit('house')
  nav.settings()
  assert.equal(nav.tab, 1)
})

import { liftedMeshes } from '../src/floors.ts'
import { Group, Mesh, MeshStandardMaterial, Scene, Texture, Vector3 } from 'three'
import { wetPassages, bayCenters } from '../src/wetPassages.ts'

function inspectionFixture(t) {
  const old = { window: globalThis.window, document: globalThis.document }
  const canvas = new EventTarget()
  canvas.setPointerCapture = () => {}
  canvas.clientWidth = 1000
  const state = patrolState()
  globalThis.window = new EventTarget()
  globalThis.document = Object.assign(new EventTarget(), { querySelector: () => null })
  const person = walker(canvas, new PerspectiveCamera(), state)
  t.after(() => {
    person.dispose()
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete globalThis[key]
      else globalThis[key] = value
    }
  })
  person.jump(0, 2)
  function distance(dt) {
    const { x, z } = state
    person.tick(dt)
    return Math.hypot(state.x - x, state.z - z)
  }
  function stopped() {
    assert.equal(state.auto, false)
    assert.equal(state.direction, '')
    assert.equal(distance(0.25), 0)
  }
  return { person, canvas, state, distance, stopped }
}

test('I005 · Direction taps latch, change heading, scale live at 1×/2×/4× and stop on the next tap', (t) => {
  const { person, state, distance, stopped } = inspectionFixture(t)
  assert.equal(state.speed, 1)
  person.direction('KeyW')
  for (const rate of [1, 2, 4, 1]) {
    person.speed(rate)
    for (let i = 0; i < 2; i++) assert.ok(Math.abs(distance(0.1) - 0.4 * rate) < 1e-6)
  }
  for (const invalid of [0, -1, 3, Infinity, NaN]) person.speed(invalid)
  assert.equal(state.speed, 1)
  const x = state.x
  person.direction('KeyS')
  assert.ok(distance(0.1) > 0 && state.x < x)
  person.direction('KeyS')
  stopped()
  person.jump(2, 3)
  person.speed(4)
  person.direction('KeyW')
  person.tick(0.25)
  assert.ok(state.blocked)
  assert.notEqual(floor(state.zone, state.x, state.z), null)
  stopped()
})

test('I005 · Keyboard, station changes, loss of focus and exit cancel latched movement', (t) => {
  const { person, canvas, state, distance, stopped } = inspectionFixture(t)
  person.direction('KeyW')
  window.dispatchEvent(Object.assign(new Event('keydown'), { code: 'ArrowLeft' }))
  assert.equal(state.direction, '')
  assert.ok(distance(0.1) > 0)
  window.dispatchEvent(new Event('blur'))
  stopped()
  person.direction('KeyD')
  canvas.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerId: 3, clientX: 10, clientY: 20 }))
  canvas.dispatchEvent(Object.assign(new Event('pointermove'), { pointerId: 3, clientX: 38, clientY: 20 }))
  assert.equal(state.direction, 'KeyD')
  assert.ok(distance(0.1) > 0)
  person.direction('KeyW')
  person.jump(0, 4)
  assert.equal(state.station, 4)
  stopped()
  person.direction('KeyA')
  person.jump(1, 2)
  assert.equal(state.zone, 1)
  stopped()
  person.direction('KeyD')
  window.dispatchEvent(new Event('blur'))
  stopped()
  person.direction('KeyA')
  document.hidden = true
  document.dispatchEvent(new Event('visibilitychange'))
  stopped()
  document.hidden = false
  person.direction('KeyD')
  person.jump(-1)
  person.direction('KeyW')
  stopped()
})

test('I005 · Auto tour replaces manual travel, preserves dwell and accepts a live speed change', (t) => {
  const { person, state, distance, stopped } = inspectionFixture(t)
  person.direction('KeyD')
  person.speed(4)
  person.tour()
  assert.equal(state.direction, '')
  assert.equal(distance(1.6), 0)
  assert.ok(Math.abs(distance(0.2) - 3.2) < 1e-6)
  person.speed(2)
  assert.ok(Math.abs(distance(0.2) - 1.6) < 1e-6)
  person.direction('KeyW')
  assert.equal(state.auto, false)
  assert.equal(state.direction, 'KeyW')
  person.tour()
  window.dispatchEvent(new Event('blur'))
  stopped()
  person.tour()
  person.clear()
  stopped()
})

test('I005 · Ten distinct floor cameras look down through the lifted tier at the exposed storey', () => {
  const views = new Set()
  const footprints = {
    house: [-3.9, 63.6, -25.9, 25.9],
    gate: [-63.6, -3.9, 11.8, 25.9],
    management: [62, 90, 40, 114],
    wan: [167, 198, 4, 22],
  }
  for (const [id, { floors }] of Object.entries(buildings)) {
    const [left, right, back, front] = footprints[id]
    let previous = Infinity
    for (const { name, eye, target, frame } of floors) {
      const sight = new Vector3(...eye).sub(new Vector3(...target))
      const [x, y, z] = target
      assert.ok(x > left && x < right && z > back && z < front, name)
      assert.ok(y < previous, name)
      previous = y
      // At the default camera inclination the renderer must fully hide the roof.
      assert.ok(sight.y / sight.length() >= 0.73, name)
      assert.ok(frame.length === 2 && frame.every((v) => Number.isFinite(v) && v > 0), name)
      views.add(eye.join(','))
    }
  }
  assert.equal(views.size, 10)
})

test('I005 · Overhead cuts hide only raised meshes and restore original materials, shadows and visibility', () => {
  const raised = liftedMeshes()
  const paint = new MeshStandardMaterial({ opacity: 0.8 })
  const roof = new Group(),
    lower = new Group()
  const panel = new Mesh(undefined, paint),
    hidden = new Mesh(undefined, paint)
  const neighbour = new Mesh(undefined, paint)
  panel.castShadow = true
  hidden.visible = false
  roof.add(new Group().add(panel, hidden))
  lower.add(neighbour)
  raised.select('house', 0, 12, [roof])
  assert.equal(panel.castShadow, false)
  assert.ok(raised.reveal(0.5))
  const fade = panel.material
  assert.notEqual(fade, paint)
  assert.equal(fade.opacity, 0.4)
  assert.equal(fade.transparent, true)
  assert.equal(fade.depthWrite, false)
  assert.equal(neighbour.material, paint)
  assert.equal(paint.opacity, 0.8)
  raised.select('house', 0, 20, [roof])
  assert.equal(raised.reveal(0.5), false)
  raised.reveal(0)
  assert.equal(panel.visible, false)
  assert.equal(neighbour.visible, true)
  raised.reveal(1)
  assert.equal(panel.material, paint)
  assert.ok(panel.visible && !hidden.visible)
  raised.reveal(0)
  raised.select('house', 1, 10, [lower])
  assert.ok(panel.visible && panel.castShadow && !hidden.visible)
  raised.reveal(0)
  assert.equal(neighbour.visible, false)
  raised.select('house', 1, 0, [])
  assert.ok(neighbour.visible && !neighbour.castShadow)
  raised.select('gate', 0, 8, [roof])
  raised.reveal(0.25)
  let releases = 0
  fade.addEventListener('dispose', () => releases++)
  raised.dispose()
  assert.equal(releases, 1)
  assert.equal(panel.material, paint)
  assert.ok(panel.visible && panel.castShadow && !hidden.visible)
})

test('I005 · Five pressure passages encode ten independent outlets and follow water levels and cuts', () => {
  const shared = { energy: { value: new Float32Array(23) }, elapsed: { value: 0 } }
  const { volume, update } = wetPassages(new Scene(), shared, new Texture())
  const { passage, position } = volume.geometry.attributes
  const ports = new Map()
  assert.deepEqual(bayCenters, zones[0].xs)
  assert.equal(passage.count, position.count)
  assert.ok(position.array.every(Number.isFinite))
  for (let i = 0; i < passage.count; i++) {
    const id = passage.getX(i),
      kind = passage.getY(i)
    if (!ports.has(id)) ports.set(id, new Set())
    ports.get(id).add(kind)
    const axis = bayCenters[Math.floor((id - 6) / 2)]
    const offset = position.getX(i) - axis
    assert.ok(Math.abs(offset) <= 5.351)
    if ([2, 4, 6].includes(kind)) assert.ok((id % 2 ? offset : -offset) >= 0.749)
    if (kind === 0) assert.equal(passage.getZ(i), 0)
  }
  assert.equal(ports.size, 10)
  for (let id = 6; id < 16; id++) assert.deepEqual(ports.get(id), new Set([0, 1, 2, 3, 4, 5, 6]))
  const state = { ...initial(), cut: false }
  const { uniforms } = volume.material
  assert.equal(uniforms.energy, shared.energy)
  update(state, false, Infinity, false)
  assert.equal(volume.visible, false)
  state.level = 3.25
  state.tail = 0.44
  update(state, true, 0.5, false)
  assert.ok(volume.visible && !uniforms.gallery.value)
  assert.deepEqual(uniforms.stages.value.toArray(), [3.25, 0.44])
  update(state, true, -5, false)
  assert.ok(volume.visible && uniforms.gallery.value)
  state.cut = true
  update(state, false, Infinity, true)
  assert.ok(!volume.visible && !uniforms.gallery.value)
  update(state, false, Infinity, false)
  assert.ok(volume.visible)
})
