import * as T from 'three'
import type { Params } from './model'

/** Metres, global y datum. Mechanical details inferred from equipment classes. */
type Motion = Params & { cut?: boolean }

const PI = Math.PI,
  tau = PI * 2,
  half = PI / 2
const pumpX = [3.95, 16.15, 29.85, 43.55, 55.75]
const gateX = [-58.4, -48.9, -38.5, -29, -18.6, -9.1]

function stationAt(xs: number[], station: number) {
  const pos = T.MathUtils.clamp(station, 0, xs.length - 1),
    i = Math.floor(pos)
  return T.MathUtils.lerp(xs[i], xs[Math.min(xs.length - 1, i + 1)], pos - i)
}

/** Twisted hydrofoil with changing pitch and chord across the runner. */
function blade() {
  const xyz: number[] = [],
    indices: number[] = []
  for (let j = 0; j <= 12; j++) {
    const t = j / 12,
      r = 0.61 + t * 1.35,
      pitch = 0.99 - 0.6 * t
    for (let k = 0; k <= 16; k++) {
      const theta = (k * PI) / 8
      const c = (0.47 + 0.53 * t) * Math.cos(theta)
      const thick = (0.115 - 0.052 * t) * Math.sin(theta) + 0.07 * Math.sin(theta) ** 2
      const phi = (c * Math.cos(pitch)) / r + 0.24 * t
      xyz.push(Math.sin(phi) * r, Math.cos(phi) * r, c * Math.sin(pitch) + thick - 0.15 * t)
      if (k && j) {
        const a = j * 17 + k
        indices.push(a - 18, a - 17, a, a - 18, a, a - 1)
      }
    }
  }
  for (let k = 1; k < 15; k++) indices.push(204, 204 + k, 205 + k)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

const steel = 0x85909a,
  polished = 0xd6ddd9,
  coal = 0x263037,
  rubber = 0x191f21,
  brass = 0xbe8b45
const blue = 0x24758a,
  teal = 0x358b97,
  ocean = 0x185060,
  navy = 0x113844
const yellow = 0xf2a927,
  ochre = 0xbb711e,
  red = 0xc0442c

function metalSurface(m: T.MeshStandardMaterial) {
  const paint = new T.MeshStandardMaterial({ roughness: 0.48, metalness: 0.29 })
  if (m?.map) {
    // Retain the spangle of galvanised sheet, subdued beneath machine enamel.
    const map = m.map.clone()
    map.repeat.set(2.25, 1.5)
    map.needsUpdate = true
    paint.map = map
    paint.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        vec4 coating = texture2D(map,vMapUv);
        diffuseColor.rgb *= mix(vec3(1.),coating.rgb,.32);
      `,
      )
    }
  }
  return paint
}

// Variable, weather-darkened lower edge of a steel panel.
function panel() {
  const g = new T.BoxGeometry(1, 1, 1, 1, 10, 1)
  const a = g.getAttribute('position'),
    c = []
  for (let i = 0; i < a.count; i++) {
    const h = a.getY(i) + 0.5,
      f = Math.min(1, 0.38 + h * 1.4)
    c.push(f * 0.99, f, f * (h < 0.3 ? 0.76 : 1))
  }
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
  return g
}

function transform(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, w = 1, h = 1, d = 1) {
  const mat = new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz))
  mat.scale(new T.Vector3(w, h, d)).setPosition(x, y, z)
  return mat
}

export function equipment(scene: T.Scene, m: any) {
  const base = new T.Group(),
    upper = new T.Group(),
    lower = new T.Group()
  base.name = '澥浦 · 机电系统'
  upper.name = '32t/5t 双梁桥机'
  lower.name = '机组竖井与辅机层'
  scene.add(base, upper, lower)
  const box = new T.BoxGeometry(),
    gateFace = panel()
  const cylinder = new T.CylinderGeometry(1, 1, 1, 18)
  const smooth = new T.CylinderGeometry(1, 1, 1, 52)
  const nut = new T.CylinderGeometry(1, 1, 1, 6)
  const rim = new T.TorusGeometry(1, 0.042, 6, 44)
  const runnerBlade = blade(),
    cap = new T.SphereGeometry(1, 32, 16)
  const halfLiner = new T.CylinderGeometry(1, 1, 1, 40, 1, true, -half, PI)
  const steelPaint = metalSurface(m.metal)
  const satin = new T.MeshStandardMaterial({ roughness: 0.35, metalness: 0.58, side: T.DoubleSide })
  const steelShell = new T.MeshStandardMaterial({ roughness: 0.52, metalness: 0.34, side: T.DoubleSide })
  type Ref = { parent: T.Object3D; color: number; local: T.Matrix4 }
  type Batch = { host: T.Group; shape: T.BufferGeometry; refs: Ref[]; live: boolean }
  const buckets = new Map<string, Batch>()
  let gateMoved = true
  const ticks: Array<(s: Motion, dt: number) => void> = []
  const flush: Array<() => void> = []
  const kinematics = new T.Group()
  let host = lower
  // A single kinematic tree drives a small number of instanced batches.
  function frame(x = 0, y = 0, z = 0, parent: T.Object3D = kinematics) {
    const obj = new T.Object3D()
    obj.position.set(x, y, z)
    parent.add(obj)
    return obj
  }
  function emit(shape: T.BufferGeometry, col: number, mat: T.Matrix4, parent: T.Object3D = kinematics) {
    const key = host.id + '|' + shape.id + '|' + (parent === kinematics ? 'S' : 'D')
    if (!buckets.has(key)) buckets.set(key, { host, shape, refs: [], live: parent !== kinematics })
    buckets.get(key)!.refs.push({ parent, color: col, local: mat })
  }
  function b(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    p?: T.Object3D,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    emit(box, c, transform(x, y, z, rx, ry, rz, w, h, d), p)
  }
  function rod(
    c: number,
    x: number,
    y: number,
    z: number,
    r: number,
    len: number,
    axis: 'x' | 'y' | 'z' = 'y',
    p?: T.Object3D,
    g?: T.BufferGeometry,
  ) {
    emit(
      g || (r > 0.55 ? smooth : cylinder),
      c,
      transform(x, y, z, axis === 'z' ? half : 0, 0, axis === 'x' ? half : 0, r, len, r),
      p,
    )
  }
  function ring(c: number, x: number, y: number, z: number, r: number, p?: T.Object3D) {
    emit(rim, c, transform(x, y, z, 0, 0, 0, r, r, r), p)
  }
  function axle(c: number, x: number, y: number, z: number, r: number, len: number, p?: T.Object3D) {
    rod(c, x, y, z, r, len, 'z', p)
  }
  function bolts(x: number, y: number, z: number, r: number, n: number, size: number, p?: T.Object3D) {
    for (let j = 0; j < n; j++)
      rod(
        polished,
        x + r * Math.sin((j * tau) / n),
        y + r * Math.cos((j * tau) / n),
        z,
        size,
        size * 0.95,
        'z',
        p,
        nut,
      )
  }
  function foot(x: number, y: number, z: number, w: number, d: number) {
    b(navy, x, y + 0.1, z, w, 0.2, d)
    for (const i of [-1, 1])
      for (const k of [-1, 1])
        rod(steel, x + i * (w / 2 - 0.12), y + 0.23, z + k * (d / 2 - 0.12), 0.06, 0.08, 'y', undefined, nut)
  }

  // Horizontal shafts, stator ribs, coupling, seal glands and cutaway guide rings.
  pumpX.forEach((x, i) => {
    const y = -4.2,
      rotor = frame(x, y, 0)
    rotor.rotation.z = i * 0.37
    ticks.push((s, dt) => (rotor.rotation.z = (rotor.rotation.z + (tau * s.pumps[i] * dt) / 60) % tau))
    for (const z of [8.8, 11.2, 3.6]) {
      b(steel, x, -6.2, z, 3.9, 0.5, 1.2)
      foot(x, -5.95, z, 3.6, 1)
      b(ocean, x, -5.32, z, 2.45, 0.9, 0.64)
      for (const side of [-1, 1])
        b(blue, x + side * 1.1, -5.13, z, 0.28, 1.36, 0.65, undefined, 0, 0, side * 0.32)
    }
    axle(blue, x, y, 10, 1.37, 3.8)
    for (let k = 0; k < 44; k++) {
      const a = (tau * k) / 44
      b(teal, x + Math.cos(a) * 1.393, y + Math.sin(a) * 1.393, 10, 0.14, 0.055, 3.3, undefined, 0, 0, a)
    }
    for (const j of [-1, 1]) {
      const z = 10 + j * 1.89
      axle(ocean, x, y, z, 1.51, 0.22)
      axle(teal, x, y, z + j * 0.17, 1.36, 0.2)
      bolts(x, y, z + j * 0.282, 1.23, 20, 0.065)
      axle(ocean, x, y, z + j * 0.35, 0.86, 0.22)
      axle(steel, x, y, z + j * 0.49, 0.61, 0.15)
      b(ocean, x + j * 1.53, y, 10, 0.6, 1.2, 1.36)
      b(teal, x + j * 1.85, y, 10, 0.07, 1.28, 1.43)
      for (const a of [-1, 1]) rod(coal, x + j * 1.61, y - 0.71, 10 + a * 0.36, 0.12, 0.24)
      b(steel, x + j * 0.84, y + 1.08, 10, 0.15, 0.49, 0.5)
      ring(steel, x + j * 0.84, y + 1.36, 10, 0.155)
    }
    b(ocean, x, y + 1.55, 10, 1.41, 0.4, 2.36)
    b(blue, x, y + 1.81, 10, 1.51, 0.16, 2.5)
    for (let j = -4; j <= 4; j++) b(navy, x, y + 1.91, 10 + j * 0.22, 1.2, 0.048, 0.103)
    axle(polished, 0, 0, 4.22, 0.255, 7.2, rotor)
    for (const z of [6.9, 5.3, 2.23]) {
      axle(yellow, 0, 0, z, 0.49, 0.44, rotor)
      axle(coal, 0, 0, z, 0.515, 0.06, rotor)
      for (const k of [-1, 1]) {
        axle(steel, 0, 0, z + k * 0.235, 0.42, 0.09, rotor)
        b(rubber, 0, k * 0.485, z, 0.145, 0.038, 0.36, rotor)
      }
      bolts(0, 0, z - 0.29, 0.336, 8, 0.048, rotor)
    }
    axle(ocean, x, y, 3.6, 0.93, 0.85)
    for (const j of [-1, 1]) {
      axle(blue, x, y, 3.6 + j * 0.47, 0.98, 0.135)
      bolts(x, y, 3.6 + j * 0.55, 0.8, 14, 0.052)
    }
    rod(steel, x, y + 1.04, 3.6, 0.105, 0.31)
    axle(coal, x, y + 1.36, 3.6, 0.23, 0.14)
    axle(polished, x, y + 1.36, 3.518, 0.197, 0.04)
    b(red, x, y + 1.4, 3.485, 0.027, 0.188, 0.02, undefined, 0, 0, -0.8)
    // Upper half intentionally cut away to reveal the hydrofoil profile.
    rod(ocean, x, y, 0, 2.09, 3, 'z', undefined, halfLiner)
    for (const j of [-1, 1]) {
      rod(steel, x, y, j * 1.45, 2.225, 0.25, 'z', undefined, halfLiner)
      ring(blue, x, y, j * 1.5, 2.14)
      for (const k of [-1, 1]) b(ocean, x + k * 1.68, -5.81, j * 1.38, 0.53, 1.28, 0.46)
    }
    axle(steel, 0, 0, 0, 0.69, 1.55, rotor)
    emit(cap, polished, transform(0, 0, -0.75, 0, 0, 0, 0.688, 0.688, 0.78), rotor)
    axle(coal, 0, 0, 0.9, 0.5, 0.26, rotor)
    ring(brass, 0, 0, -0.75, 0.688, rotor)
    for (let k = 0; k < 4; k++) emit(runnerBlade, polished, transform(0, 0, 0, 0, 0, k * half), rotor)
    axle(coal, 0, 0, -1.51, 0.214, 0.059, rotor)
    axle(brass, 0, 0, -1.55, 0.174, 0.039, rotor)
    bolts(0, 0, -1.577, 0.122, 6, 0.021, rotor)
    for (const k of [-1, 1]) {
      b(blue, x + k * 2.09, y, 0, 0.284, 0.088, 3.21)
      for (let j = -4; j <= 4; j++)
        rod(steel, x + k * 2.089, y + 0.074, j * 0.338, 0.048, 0.071, 'y', undefined, nut)
    }
    // Exposed ribs on the motor dry well, downstream wall removed for inspection.
    for (const side of [-1, 1]) {
      b(navy, x + side * 2.25, -3.1, 10, 0.21, 6.7, 5.9)
      for (let k = -2; k <= 2; k++) b(blue, x + side * 2.36, -3.1, 10 + 1.33 * k, 0.16, 6.7, 0.13)
      for (let k = 0; k < 4; k++) b(steel, x + side * 2.24, -6 + 2 * k, 10, 0.37, 0.14, 6.05)
      rod(red, x + side * 2.075, -2.7, 11, 0.083, 5.7)
    }
    b(ocean, x, -3.1, 12.87, 4.4, 6.7, 0.16)
    for (let k = -1; k <= 1; k++) b(blue, x + k * 1.52, -3.1, 12.73, 0.153, 6.7, 0.16)
    for (let k = 0; k < 4; k++) b(steel, x, -6 + 2 * k, 12.86, 4.65, 0.14, 0.37)
  })

  host = base
  // Stiffened steel lift gates. Wire ropes and twin drums are tied to the
  // actual gate position, so reversing or pausing works without time drift.
  function liftGate(
    x: number,
    z: number,
    width: number,
    height: number,
    sill: number,
    deck: number,
    kind: 'work' | 'emergency' | 'gate' | 'repair' | 'intake',
    index: number,
  ) {
    const repair = kind === 'repair' || kind === 'intake',
      wide = width > 7
    const gate = frame(x, sill, z)
    const weight = frame(x, deck, z),
      ropes = frame(x, deck, z)
    if (repair) weight.rotation.y = PI
    const drum = frame(0, 0.68, 0, weight)
    const spacing = width * 0.306,
      colour = kind === 'emergency' ? 0x8d4431 : repair ? 0x6d797b : blue
    const edge = kind === 'emergency' ? 0x592e25 : repair ? 0x414d4f : ocean
    emit(gateFace, edge, transform(0, height / 2, 0, 0, 0, 0, width - 0.04, height, 0.18), gate)
    for (let k = 0; k <= 5; k++) {
      const yy = 0.1 + ((height - 0.2) * k) / 5
      b(k === 0 ? navy : edge, 0, yy, -0.198, width, 0.15, 0.23, gate)
      b(k === 0 ? coal : colour, 0, yy, -0.325, width, 0.235, 0.044, gate)
      if (k !== 0 && k !== 5) b(edge, 0, yy, 0.114, width, 0.055, 0.05, gate)
    }
    const n = wide ? 8 : 5
    for (let k = 0; k <= n; k++) {
      const xx = (width - 0.2) * (k / n - 0.5)
      b(edge, xx, height * 0.5, -0.19, 0.065, height, 0.24, gate)
      b(colour, xx, height * 0.5, -0.322, 0.154, height, 0.042, gate)
    }
    for (const k of [-1, 1]) {
      const a = k * spacing,
        side = k * (width / 2 - 0.09)
      b(edge, side, height * 0.5, -0.015, 0.21, height, 0.66, gate)
      b(steel, side, height * 0.5, 0.33, 0.143, height, 0.06, gate)
      b(steel, a, height + 0.12, 0, 0.28, 0.32, 0.26, gate)
      rod(coal, a, height + 0.225, 0, 0.166, 0.35, 'x', gate)
      // Wire pairs parallel to the guide slots, scaled around the top anchor.
      b(steel, a, -0.5, -0.12, 0.045, 1, 0.045, ropes)
      b(coal, a, -0.5, 0.12, 0.045, 1, 0.045, ropes)
      if (!repair) {
        for (const r of [-1, 1])
          b(coal, k * (width * 0.5 - 0.022), 0.5 * (deck + sill), z + r * 0.387, 0.1, deck - sill, 0.076)
      }
      // Axle supports and cable spools.
      b(coal, a, 0.107, 0, 1.96, 0.18, 1.12, weight)
      for (const j of [-1, 1]) {
        b(colour, a + j * 0.78, 0.425, 0, 0.204, 0.65, 0.765, weight)
        rod(edge, a + j * 0.78, 0.665, 0, 0.287, 0.252, 'x', weight)
        rod(steel, a + j * 0.577, 0, 0, 0.467, 0.078, 'x', drum)
        b(ochre, a + j * 0.62, 0, 0.311, 0.048, 0.095, 0.27, drum)
      }
      rod(coal, a, 0, 0, 0.334, 1.14, 'x', drum)
      for (let j = -4; j <= 4; j++) rod(steel, a + j * 0.115, 0, 0, 0.346, 0.092, 'x', drum)
      b(yellow, a, 0.014, 0.339, 1.015, 0.079, 0.023, drum)
      if (wide) b(edge, a * 0.87, 0.15, 0.6, 1.52, 0.23, 0.15, weight)
    }
    b(rubber, 0, 0.042, 0, width, 0.082, 0.45, gate)
    b(steel, 0, height - 0.115, 0.246, width - 0.2, 0.18, 0.223, gate)
    b(steel, 0, height - 0.115, -0.349, width - 0.2, 0.16, 0.057, gate)
    for (const j of [-1, 1]) {
      b(yellow, j * width * 0.32, height - 0.115, -0.387, width * 0.21, 0.098, 0.021, gate)
      // Rust shadow and roller plates on the downstream face.
      b(0x704632, j * (width * 0.5 - 0.18), height * 0.327, -0.36, 0.041, height * 0.62, 0.035, gate)
      for (const h of [0.55, height - 0.55]) {
        b(steel, j * (width * 0.5 - 0.26), h, -0.36, 0.17, 0.43, 0.052, gate)
        axle(coal, j * (width * 0.5 - 0.26), h, -0.396, 0.066, 0.029, gate)
      }
    }
    b(yellow, 0, height - 0.115, 0.365, width - 0.46, 0.128, 0.022, gate)
    rod(polished, 0, 0, 0, 0.098, spacing * 2 + 2, 'x', drum)
    b(navy, 0, 0.113, 0, 1.34, 0.226, 1.13, weight)
    b(edge, 0, 0.536, -0.05, 0.816, 0.78, 1.02, weight)
    axle(colour, 0, 0.676, 0.658, 0.34, 0.87, weight)
    axle(steel, 0, 0.676, 1.09, 0.346, 0.08, weight)
    axle(coal, 0, 0.676, 1.146, 0.256, 0.038, weight)
    for (let j = -2; j <= 2; j++) b(edge, j * 0.079, 0.676, 1.178, 0.033, 0.382, 0.034, weight)
    if (repair) {
      b(yellow, 0, 1.223, 0, spacing * 2 + 1.85, 0.48, 0.85, weight)
      for (const k of [-1, 1]) {
        b(ochre, k * spacing, 1.53, 0, 0.65, 0.45, 0.46, weight)
        axle(coal, k * spacing, 1.79, 0, 0.261, 0.54, weight)
      }
    }
    ticks.push((s) => {
      const lift =
        kind === 'repair'
          ? s.repairLift
          : kind === 'intake'
            ? s.intakeLift
            : kind === 'gate'
              ? s.gates[index]
              : s[kind][index]
      const xNow =
        kind === 'intake' ? stationAt(pumpX, s.intake) : kind === 'repair' ? stationAt(gateX, s.repair) : x
      if (gate.position.x !== xNow || gate.position.y !== sill + lift) gateMoved = true
      if (repair) gate.position.x = weight.position.x = ropes.position.x = xNow
      gate.position.y = sill + lift
      ropes.position.y = deck + 0.68
      ropes.scale.y = Math.max(0.08, deck + 0.68 - gate.position.y - height - 0.22)
      drum.rotation.x = lift / 0.34
    })
  }
  gateX.forEach((x, i) => liftGate(x, 16.7, 8, 4.5, -1.87, 9, 'gate', i))
  pumpX.forEach((x, i) => {
    for (let j = 0; j < 2; j++) {
      const cx = x + (j - 0.5) * 6.1
      liftGate(cx, -19, 4.6, 6, -6.3, 6.64, 'work', i * 2 + j)
      liftGate(cx, -22, 4.6, 6, -6.3, 6.64, 'emergency', i * 2 + j)
      // Winch gallery above the outlet gate wells.
      for (const side of [-1, 1]) {
        const xx = cx + side * 2.13
        for (const zz of [-19, -22]) {
          b(steel, xx, 5.67, zz, 0.19, 1.94, 0.193)
          b(coal, xx, 4.75, zz, 0.42, 0.1, 0.42)
        }
        b(steel, xx, 6.52, -20.5, 0.185, 0.24, 4.85)
      }
      for (const zz of [-19, -22]) {
        for (const k of [-1, 1]) b(ocean, cx, 6.52, zz + 0.47 * k, 4.3, 0.233, 0.213)
      }
    }
  })
  liftGate(pumpX[0], 23.5, 10.7, 6, -6.45, 10.14, 'intake', 0)
  liftGate(gateX[0], 18.9, 8, 4.5, -1.87, 9.35, 'repair', 0)
  for (const [x, y, z, len] of [
    [29.75, 12, 23.5, 64.5],
    [-33.75, 11.21, 18.9, 59.35],
  ]) {
    b(ocean, x, y, z, len, 0.42, 0.13)
    for (const j of [-1, 1]) b(steel, x, y + j * 0.207, z, len, 0.061, 0.51)
  }
  // Independent end frames and saddles for the shared maintenance beam.
  for (const x of [-63, -53.65, -43.7, -33.75, -23.8, -13.85, -4.5]) {
    b(ocean, x, 10.24, 18.05, 0.209, 2.48, 0.209)
    b(ocean, x, 11.46, 18.58, 0.209, 0.124, 1.39)
    b(steel, x, 9.06, 18.05, 0.39, 0.12, 0.43)
  }
  host = lower
  // Intermediate floor: firefighting, drainage, maintenance, service water, air.
  b(steel, 29.85, 0.7, -9.7, 65, 0.18, 0.29)
  rod(blue, 29.85, 0.99, -9.7, 0.19, 65, 'x')
  pumpX.forEach((x, i) => {
    const z = -8,
      c = [red, blue, 0x337969, 0x1c6296, steel][i],
      air = i === 4
    const rotor = frame(x, 1.45, z),
      pointer = frame(x, 2.46, z + 0.11)
    foot(x, 0.5, z, 3.4, 2.75)
    b(coal, x, 0.853, z, 2.67, 0.31, 2.32)
    axle(c, x, 1.45, z + 0.55, 0.447, 1.15)
    for (let j = 0; j < 16; j++) {
      const a = (j * tau) / 16
      b(
        c,
        x + 0.45 * Math.sin(a),
        1.45 + 0.45 * Math.cos(a),
        z + 0.55,
        0.043,
        0.075,
        0.89,
        undefined,
        0,
        0,
        -a,
      )
    }
    axle(coal, x, 1.45, z + 1.13, 0.39, 0.14)
    axle(polished, x, 1.45, z + 1.23, 0.082, 0.17)
    ring(steel, x, 1.45, z + 1.25, 0.37)
    for (let j = 0; j < 3; j++) b(steel, 0, 0, 1.244, 0.695, 0.068, 0.044, rotor, 0, 0, (j * PI) / 3)
    b(yellow, 0, 0.3, 1.274, 0.084, 0.115, 0.033, rotor)
    const lamp = frame(x + 0.96, 1.66, z + 1.018)
    b(steel, x + 0.99, 1.31, z + 0.74, 0.52, 1.24, 0.48)
    b(coal, x + 0.99, 1.62, z + 0.988, 0.381, 0.236, 0.024)
    b(0x68d888, 0, 0, 0, 0.25, 0.083, 0.027, lamp)
    axle(red, x + 0.99, 1.289, z + 1.03, 0.083, 0.084)
    axle(c, x, 1.45, z - 0.64, 0.61, 0.88)
    axle(steel, x, 1.45, z - 1.15, 0.22, 0.25)
    axle(c, x, 1.45, z - 1.51, 0.156, 0.7)
    rod(c, x, 1.221, -9.7, 0.158, 0.471)
    rod(steel, x, 2.18, z, 0.061, 0.47)
    axle(coal, x, 2.46, z, 0.223, 0.186)
    axle(polished, x, 2.46, z + 0.083, 0.184, 0.052)
    b(rubber, 0, 0.07, 0.025, 0.021, 0.16, 0.027, pointer)
    for (const k of [-1, 1]) {
      rod(c, x + k * 0.945, 1.45, z - 0.62, 0.135, 0.83, 'x')
      rod(steel, x + k * 0.784, 1.45, z - 0.62, 0.24, 0.09, 'x')
      rod(c, x + k * 1.349, 1.916, z - 0.62, 0.134, 1.18)
      rod(steel, x + k * 1.349, 2.37, z - 0.62, 0.194, 0.148)
      rod(brass, x + k * 1.349, 2.579, z - 0.62, 0.055, 0.27)
      rod(red, x + k * 1.349, 2.713, z - 0.62, 0.22, 0.041)
    }
    if (air) {
      rod(steel, x - 2.35, 1.885, z, 0.596, 2.061)
      for (const j of [-1, 1])
        emit(cap, steel, transform(x - 2.35, 1.885 + j, z, 0, 0, 0, 0.593, 0.337, 0.593))
      for (const j of [-1, 1]) rod(coal, x - 2.35, 1.885 + j * 0.751, z, 0.612, 0.091)
      b(coal, x - 2.35, 0.732, z, 1.01, 0.46, 1.01)
      rod(red, x - 2.35, 3.328, z, 0.074, 0.354)
      rod(blue, x - 1.69, 1.45, z - 0.62, 0.108, 0.784, 'x')
      axle(blue, x - 2.089, 1.45, z - 0.43, 0.11, 0.49)
    }
    ticks.push((s, dt) => {
      const speed = s.aux[i]
      rotor.rotation.z = (rotor.rotation.z + speed * dt * 14.5) % tau
      pointer.rotation.z = 1.58 - 3.05 * speed
      lamp.scale.x = Math.max(0.012, speed)
    })
  })

  // 32/5 t double-girder bridge crane with separated long travel, cross travel
  // and hoisting frames. The drum rotation follows reeved cable length.
  host = upper
  const bridge = frame(),
    trolley = frame(0, 0, 0, bridge)
  const ropeGroup = frame(0, 14.96, 0, trolley),
    hook = frame(0, 14, 0, trolley)
  const spool = frame(0, 15.83, 0, trolley)
  for (const k of [-1, 1]) {
    const z = 5 + 15 * k
    for (const x of [-2.8, 10, 22.94, 36.76, 49.7, 62.3]) {
      const foot = z < 0 ? 0.5 : -3.45
      b(steel, x, (foot + 12.92) / 2, z, 0.42, 12.92 - foot, 0.43)
      b(ocean, x, 12.617, z, 0.75, 0.47, 0.74)
      b(ocean, x, foot + 0.15, z, 0.73, 0.3, 0.79)
    }
    b(ocean, 29.85, 13.1, z, 64.7, 0.52, 0.46)
    b(steel, 29.85, 13.37, z, 64.7, 0.081, 0.69)
    b(coal, 29.85, 13.48, z, 64.7, 0.15, 0.13)
    b(ochre, 0, 13.98, z, 5.64, 0.67, 0.86, bridge)
    b(coal, 0, 14.31, z, 5.31, 0.14, 0.91, bridge)
    for (const j of [-1, 1]) {
      axle(coal, 2.27 * j, 13.83, z, 0.286, 0.37, bridge)
      b(rubber, 2.93 * j, 13.96, z, 0.26, 0.42, 0.46, bridge)
      axle(blue, 1.94 * j, 13.99, z - k * 0.76, 0.31, 0.79, bridge)
      axle(coal, 1.94 * j, 13.99, z - k * 1.17, 0.308, 0.08, bridge)
    }
    b(yellow, k * 1.03, 14.67, 5, 0.49, 1.24, 31.5, bridge)
    for (const j of [-1, 1]) b(ochre, k * 1.03, 14.67 + j * 0.63, 5, 0.72, 0.09, 31.75, bridge)
    b(steel, k * 1.03, 15.384, 5, 0.107, 0.089, 31.53, bridge)
    for (let j = -10; j <= 20; j += 1.5) {
      b(ochre, k * 1.301, 14.67, j, 0.096, 1.17, 0.072, bridge)
      b(yellow, k * 1.997, 14.51, j, 0.044, 1.26, 0.041, bridge)
    }
    b(ochre, k * 1.69, 13.975, 5, 0.82, 0.14, 30.55, bridge)
    for (let j = 0; j < 2; j++) b(yellow, k * 1.997, 15.1 - j * 0.57, 5, 0.046, 0.048, 30.1, bridge)
    b(coal, k * 1.03, 15.64, 0, 0.48, 0.46, 3.56, trolley)
    b(ochre, 0, 15.754, k * 1.56, 3.09, 0.41, 0.53, trolley)
    for (const j of [-1, 1]) {
      rod(coal, k * 1.04, 15.621, j * 1.32, 0.217, 0.168, 'x', trolley)
      b(coal, k * 0.27, -0.5, j * 0.248, 0.036, 1, 0.036, ropeGroup)
    }
    rod(yellow, k * 0.598, 0, 0, 0.526, 0.093, 'x', spool)
    b(rubber, k * 0.648, 0.238, 0, 0.036, 0.43, 0.109, spool)
    rod(steel, k * 0.269, 0, 0, 0.281, 0.12, 'x', hook)
    b(yellow, k * 0.372, 0, 0, 0.097, 0.57, 0.772, hook)
    for (const j of [-1, 0, 1]) b(coal, k * 0.423, 0, 0.204 * j, 0.017, 0.513, 0.097, hook, -0.378)
  }
  rod(steel, 0, 0, 0, 0.431, 1.196, 'x', spool)
  rod(blue, 0, 15.992, -0.905, 0.309, 1.62, 'x', trolley)
  b(coal, 0, -0.312, 0, 0.743, 0.15, 0.59, hook)
  rod(steel, 0, -0.519, 0, 0.105, 0.334, 'y', hook)
  const crook = new T.TorusGeometry(0.239, 0.082, 9, 32, PI * 1.54)
  emit(crook, coal, transform(0, -0.902, 0, 0, 0, half), hook)
  b(yellow, 1.964, 12.73, 17.24, 1.48, 2.306, 2.161, bridge)
  for (const j of [-1, 1]) {
    b(navy, 1.964 + j * 0.743, 13, 17.24, 0.038, 1.29, 1.937, bridge)
    b(navy, 1.964, 13, 17.24 + j * 1.083, 1.267, 1.29, 0.036, bridge)
  }
  ticks.push((s) => {
    bridge.position.x = s.craneX
    trolley.position.z = s.craneZ
    hook.position.y = 14.96 - s.hook
    ropeGroup.scale.y = s.hook
    spool.rotation.x = (s.hook / 0.431) * 2
  })

  host = lower
  // Enamel number plates on the immovable gate header and motor dry well.
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 11 * 120
    const ctx = canvas.getContext('2d')!
    const positions: number[] = [],
      uv: number[] = [],
      indices: number[] = []
    function nameplate(x: number, y: number, z: number, width: number, index: number, label: string) {
      ctx.fillStyle = '#183744'
      ctx.fillRect(0, index * 120, 512, 120)
      ctx.strokeStyle = '#9facad'
      ctx.lineWidth = 4
      ctx.strokeRect(4, index * 120 + 4, 504, 112)
      ctx.fillStyle = '#e6e9e6'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = '600 66px sans-serif'
      ctx.fillText(label, 256, index * 120 + 62)
      for (const side of [-1, 1])
        for (const r of [-1, 1]) {
          positions.push(x - width * side * 0.5, y + (width * r * 60) / 512, z)
          uv.push(side === -1 ? 0 : 1, 1 - (index + (r === -1 ? 1 : 0)) / 11)
        }
      const n = index * 4
      indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3)
    }
    gateX.forEach((x, i) => nameplate(x, 8.75, 12.265, 1.75, i, 'G — 0' + (i + 1)))
    pumpX.forEach((x, i) => {
      b(navy, x, -0.324, 7.02, 1.79, 0.463, 0.06)
      b(steel, x, -0.324, 7.4, 0.12, 0.12, 0.71)
      for (const j of [-1, 1]) b(steel, x + j * 1.1, -0.324, 7.64, 2.27, 0.096, 0.121)
      nameplate(x, -0.324, 6.98, 1.75, i + 6, 'P — 0' + (i + 1))
    })
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({ map, roughness: 0.42 }))
    base.add(mesh)
  }

  // Keep individual fasteners within GPU-side instanced arrays. Immutable
  // placements are uploaded once and never allocated again per frame.
  const facePaint = steelPaint.clone()
  facePaint.vertexColors = true
  facePaint.onBeforeCompile = steelPaint.onBeforeCompile
  const temp = new T.Matrix4()
  for (const { host, shape, refs, live } of buckets.values()) {
    const material =
      shape === gateFace
        ? facePaint
        : shape === runnerBlade || shape === rim || shape === nut
          ? satin
          : shape === halfLiner
            ? steelShell
            : steelPaint
    const mesh = new T.InstancedMesh(shape, material, refs.length)
    mesh.name = (live ? '运动件 · ' : '固定件 · ') + shape.type
    mesh.castShadow = shape !== nut
    mesh.receiveShadow = true
    host.add(mesh)
    refs.forEach(({ color, local }, i) => {
      mesh.setColorAt(i, new T.Color(color))
      mesh.setMatrixAt(i, local)
    })
    if (live) {
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.frustumCulled = false
      flush.push(() => {
        if (!host.visible || (host === base && !gateMoved)) return
        for (let i = 0; i < refs.length; i++) {
          const item = refs[i]
          mesh.setMatrixAt(i, temp.multiplyMatrices(item.parent.matrixWorld, item.local))
        }
        mesh.instanceMatrix.needsUpdate = true
      })
    }
  }
  buckets.clear()
  function update(s: Motion, dt: number) {
    lower.visible = s.cut !== false
    for (const tick of ticks) tick(s, dt)
    kinematics.updateMatrixWorld(true)
    for (const upload of flush) upload()
    gateMoved = false
  }
  kinematics.updateMatrixWorld(true)
  for (const upload of flush) upload()
  return { update, upper }
}
