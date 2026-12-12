import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, Scene, Vector3 } from 'three'
import { equipment } from '../src/equipment.ts'
import { assets, assetById, assetPosition, assetVisible } from '../src/assets.ts'
import { initial, advance, settings, set, value } from '../src/model.ts'
import { buildings } from '../src/floors.ts'
import { labelLayout, labelStem, labelHeight } from '../src/labels.ts'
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

test('I008 · Gate leaves, lifting points and crane anchors follow the same Three.js instances', () => {
  const scene = new Scene()
  const model = equipment(scene, {})
  const state = initial()
  model.update(state, 0)
  scene.updateMatrixWorld()
  const tracked = assets.filter((a) => /^(crane|gate-\d|rope-|work-\d|emergency-\d|intake|repair)/.test(a.id))
  assert.equal(tracked.length, 46)
  const matrix = new Matrix4()
  const world = (mesh, index) => {
    mesh.getMatrixAt(index, matrix)
    return matrix.premultiply(mesh.matrixWorld)
  }

  // Bind each point once in the local coordinates of the original part. Reuse
  // that instance after motion, even when several doors are in the same batch.
  const bindings = tracked.map((a) => {
    const point = new Vector3(...assetPosition(a, state))
    const matches = []
    scene.traverse((mesh) => {
      if (!mesh.isInstancedMesh) return
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      for (let i = 0; i < mesh.count; i++) {
        const local = point.clone().applyMatrix4(world(mesh, i).invert())
        if (mesh.geometry.boundingBox.containsPoint(local)) matches.push({ mesh, i, local })
      }
    })
    return { a, matches }
  })
  Object.assign(state, { craneX: 40, craneZ: 12, hook: 8, repair: 3.4, intake: 1.7 })
  state.gates = state.gates.map((_, i) => 0.7 * (i + 1))
  state.work = state.work.map((_, i) => i / 2 + 0.25)
  state.emergency = state.emergency.map((_, i) => 5 - i / 2)
  for (const cut of [
    null,
    { building: 'house', floor: 2, height: 26 },
    { building: 'gate', floor: 1, height: 15 },
  ]) {
    if (cut) Object.assign(state, { intake: 2, intakeLift: 2.5, repair: 3, repairLift: 1.3 })
    model.splitPump(cut?.building === 'house' ? cut.height : 0, 0.5)
    model.splitGate(cut?.building === 'gate' ? cut.height : 0)
    model.update(state, 0.1)
    scene.updateMatrixWorld()
    for (const binding of bindings) {
      const point = new Vector3(...assetPosition(binding.a, state, cut))
      binding.matches = binding.matches.filter(
        ({ mesh, i, local }) => local.clone().applyMatrix4(world(mesh, i)).distanceTo(point) < 0.0001,
      )
      assert.ok(binding.matches.length, binding.a.id)
    }
  }
})

test('I008 · Branch gate and floating boom anchors move around their own datum', () => {
  const state = initial()
  const at = (id) => assetPosition(assetById.get(id), state)
  state.wan = [0.8, 1.6, 2.4, 3.2]
  state.lan = [0, 2.25, 4.5]
  state.level = 3.4
  state.wan.forEach((lift, i) =>
    assert.deepEqual(at('wan-' + (i + 1)), [171.45 + 7.5 * i, 3.17 + lift, 13.05]),
  )
  state.lan.forEach((value, i) => {
    const [x, y, z] = at('lan-' + (i + 1))
    assert.ok(Math.abs(Math.atan2(95 - x, y + 1.87) - ((value / 4.5) * Math.PI) / 2) < 1e-8)
    assert.ok(Math.abs(Math.hypot(95 - x, y + 1.87) - 5.06) < 1e-8)
    assert.equal(z, -223.5 + i * 6.5)
  })
  for (let i = 1; i <= 5; i++) assert.equal(at('boom-' + i)[1], state.level + 0.025)
})

function tag(x, y, width = 122, showName = true) {
  return { x, y, width, showName }
}

test('I008 · A nameplate never flips or slides to fit a panel or a viewport edge', () => {
  assert.equal(labelStem, 24)
  const header = { left: 0, top: 0, right: 800, bottom: 60 }
  const drawer = { left: 0, top: 60, right: 200, bottom: 400 }
  const labels = [
    tag(400, 60 + labelStem + labelHeight + 2),
    tag(550, 60 + labelStem + labelHeight + 5),
    tag(224, 300),
    tag(190, 300),
    tag(764, 200),
    tag(796, 280),
  ]
  assert.deepEqual(labelLayout(labels, [header, drawer], 800, 500, 10, 22), [
    'dot',
    'label',
    'dot',
    'hidden',
    'dot',
    'hidden',
  ])
})

test('I008 · Crowding changes visibility only and a fresh frame restores the same footprint', () => {
  for (const x of [240, 300]) {
    const labels = [
      tag(x, 200),
      tag(540 - x, 200),
      tag(x + 5, 202),
      tag(x, 165),
      tag(610, 200, 130, false),
      tag(650, 200, 130),
    ]
    assert.deepEqual(labelLayout(labels, [], 800, 500, 10, 22), [
      'label',
      'preview',
      'hidden',
      'hidden',
      'preview',
      'label',
    ])
  }
})

test('I008 · At phone width a clipped point cannot suppress every name in the row', () => {
  const pumps = [tag(63, 216), tag(114, 232), tag(173, 250), tag(234, 269), tag(290, 286)]
  const before = structuredClone(pumps)
  const visibility = labelLayout(pumps, [], 390, 844, 5, 10)
  assert.equal(visibility[1], 'label')
  assert.equal(visibility[3], 'label')
  assert.deepEqual(pumps, before)
})
