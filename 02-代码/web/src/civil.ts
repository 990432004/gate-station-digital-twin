import * as THREE from 'three'
import type { State } from './model'

// The station uses local metres and project elevations. All immovable details
// (including handrails and fixings) share one indexed buffer per finish.
type Paint = THREE.MeshStandardMaterial | number
type Chunk = { p: number[]; n: number[]; uv: number[]; rgb: number[]; i: number[] }

export function civil(scene: THREE.Scene, m: Record<string, THREE.MeshStandardMaterial>) {
  const cover = new THREE.Group()
  cover.name = '泵房楼板及上部流道'
  const foundation = new THREE.Group()
  foundation.name = '三联闸室及进出水池'
  const booms = new THREE.Group()
  booms.name = '拦漂排'
  scene.add(foundation, cover, booms)

  const concrete = m.concrete
  const paint = new THREE.MeshStandardMaterial({ metalness: 0.25, roughness: 0.52 })
  const finishes = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>()
  function finish(src: THREE.MeshStandardMaterial) {
    let target = finishes.get(src)
    if (!target) {
      target = src.clone()
      target.vertexColors = true
      finishes.set(src, target)
    }
    return target
  }

  const unit = new THREE.BoxGeometry()
  const pipe = new THREE.CylinderGeometry(1, 1, 1, 12)
  const nose = new THREE.CylinderGeometry(1, 1, 1, 32)
  const circle = new THREE.TorusGeometry(0.346, 0.078, 8, 36)
  const mat = new THREE.Matrix4(),
    norm = new THREE.Matrix3(),
    v = new THREE.Vector3(),
    n = new THREE.Vector3()
  const euler = new THREE.Euler(),
    q = new THREE.Quaternion(),
    color = new THREE.Color()
  const HALF_PI = Math.PI / 2
  const steel = 0xb9c5c5,
    coal = 0x384446,
    yellow = 0xe2a63a,
    cream = 0xdbe1de
  const teal = 0x3e626b,
    orange = 0xcd4b2d

  class Batch {
    parts = new Map<THREE.MeshStandardMaterial, Chunk>()
    constructor(readonly parent: THREE.Group) {}
    add(
      geo: THREE.BufferGeometry,
      material: Paint,
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      rx = 0,
      ry = 0,
      rz = 0,
      tint = 0xffffff,
    ) {
      const surface = typeof material === 'number' ? paint : material
      let dst = this.parts.get(surface)
      if (!dst) {
        dst = { p: [], n: [], uv: [], rgb: [], i: [] }
        this.parts.set(surface, dst)
      }
      const start = dst.p.length / 3
      const { position, normal, uv } = geo.attributes
      mat.compose(v.set(x, y, z), q.setFromEuler(euler.set(rx, ry, rz)), n.set(sx, sy, sz))
      norm.getNormalMatrix(mat)
      color.setHex(typeof material === 'number' ? material : tint)

      for (let k = 0; k < position.count; k++) {
        v.fromBufferAttribute(position, k).applyMatrix4(mat)
        n.fromBufferAttribute(normal, k).applyNormalMatrix(norm)
        dst.p.push(v.x, v.y, v.z)
        dst.n.push(n.x, n.y, n.z)
        if (geo === unit) {
          const u = Math.abs(normal.getX(k)) > 0.5 ? sz : sx
          const w = Math.abs(normal.getY(k)) > 0.5 ? sz : sy
          dst.uv.push(uv.getX(k) * u + x * 0.69, uv.getY(k) * w + z * 0.59)
        } else dst.uv.push(uv.getX(k) * 6.28 * sx, uv.getY(k) * sy)
        const ao = surface === concrete ? THREE.MathUtils.clamp(0.78 + v.y * 0.066, 0.54, 1) : 1
        dst.rgb.push(color.r * ao, color.g * ao, color.b * ao)
      }
      const indices = geo.index!
      for (let k = 0; k < indices.count; k++) dst.i.push(indices.getX(k) + start)
    }
    box(
      material: Paint,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      rx = 0,
      ry = 0,
      rz = 0,
      tint = 0xffffff,
    ) {
      this.add(unit, material, x, y, z, w, h, d, rx, ry, rz, tint)
    }
    rod(
      material: Paint,
      x: number,
      y: number,
      z: number,
      r: number,
      length: number,
      ax: 'x' | 'y' | 'z' = 'y',
    ) {
      this.add(pipe, material, x, y, z, r, length, r, ax === 'z' ? HALF_PI : 0, 0, ax === 'x' ? HALF_PI : 0)
    }
    flush() {
      for (const [surface, data] of this.parts) {
        const geo = new THREE.BufferGeometry()
        geo.setAttribute('position', new THREE.Float32BufferAttribute(data.p, 3))
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(data.n, 3))
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2))
        geo.setAttribute('color', new THREE.Float32BufferAttribute(data.rgb, 3))
        geo.setIndex(data.i)
        const mesh = new THREE.Mesh(geo, finish(surface))
        mesh.castShadow = mesh.receiveShadow = true
        this.parent.add(mesh)
      }
      this.parts.clear()
    }
  }

  const base = new Batch(foundation),
    cap = new Batch(cover),
    float = new Batch(booms)
  function railing(
    b: Batch,
    x: number,
    y: number,
    z: number,
    length: number,
    ax: 'x' | 'z' = 'x',
    rail: Paint = steel,
  ) {
    const dx = ax === 'x' ? 1 : 0,
      dz = 1 - dx
    const count = Math.ceil(length / 1.7)
    for (let j = 0; j <= count; j++) {
      const shift = length * (j / count - 0.5)
      b.box(rail, x + shift * dx, y + 0.565, z + shift * dz, 0.058, 1.13, 0.058)
      b.box(coal, x + shift * dx, y + 0.034, z + shift * dz, 0.145, 0.068, 0.145)
    }
    for (const h of [0.33, 0.72, 1.13])
      b.rod(rail, x, y + h, z, h === 1.13 ? 0.041 : 0.022, length + 0.04, ax)
  }
  function rescue(b: Batch, x: number, y: number, z: number) {
    b.add(circle, orange, x, y + 0.66, z, 1, 1, 1)
    for (const s of [-1, 1]) {
      b.rod(cream, x + s * 0.346, y + 0.66, z, 0.083, 0.1)
      b.rod(cream, x, y + 0.66 + s * 0.346, z, 0.083, 0.1, 'x')
    }
    b.box(coal, x, y + 1.064, z - 0.1, 0.05, 0.14, 0.18)
  }
  // Tide staining bands on pier faces with a more irregular upper edge.
  function pier(x: number, w: number, z0: number, z1: number, bottom: number, top: number, front = true) {
    const z = (z0 + z1) / 2,
      d = z1 - z0,
      r = w / 2
    const layers = [
      [bottom, 1.31, 0x999483],
      [1.31, 1.72, 0x7b7864],
      [1.72, 1.94, 0xbcb8a4],
      [1.94, top, 0xf3f3ef],
    ]
    for (const [l, h, tint] of layers) {
      const y = (l + h) / 2
      base.box(h <= 1.94 ? m.wet : concrete, x, y, z, w, h - l, d, 0, 0, 0, tint)
      if (front) base.add(nose, h <= 1.94 ? m.wet : concrete, x, y, z1, r, h - l, r, 0, 0, 0, tint)
    }
    if (front) {
      base.rod(steel, x, top + 0.025, z1, r + 0.012, 0.05)
      for (let j = 0; j < 7; j++) {
        const h = 0.07 + 0.23 * Math.abs(Math.sin(19 * j + z1 + x))
        const angle = (j - 3) * 0.42
        base.box(
          concrete,
          x + Math.sin(angle) * r,
          1.94 + h / 2,
          z1 + Math.cos(angle) * r,
          0.14,
          h,
          0.012,
          0,
          angle,
          0,
          0xc3bcaa,
        )
      }
    }
  }
  function levelBoard(x: number, z: number) {
    base.box(cream, x, 1.56, z, 0.28, 4.05, 0.038)
    for (let j = 0; j < 40; j++) {
      base.box(
        j % 10 < 5 ? orange : coal,
        x - (j % 5 === 0 ? 0 : 0.05),
        -0.4 + j * 0.1,
        z + 0.024,
        j % 5 === 0 ? 0.265 : 0.164,
        0.04,
        0.018,
      )
    }
  }

  // Three independent pairs of 8 m openings, 20 mm longitudinal movement joints.
  for (let pair = 0; pair < 3; pair++) {
    const x = -53.65 + pair * 19.9
    base.box(concrete, x, -2.62, 18.85, 19.88, 1.5, 14.1)
    for (const dx of [-9.3, 0, 9.3]) {
      const w = dx === 0 ? 1.5 : 1.18
      pier(x + dx, w, 11.8, 25.9 - w / 2, -1.87, 3.67)
      base.box(concrete, x + dx, 4.185, 15.64, w, 1.03, 7.68)
    }
    for (const dx of [-4.75, 4.75]) {
      cap.box(concrete, x + dx, 3.665, 17.5, 7.92, 2.07, 0.5)
      cap.box(coal, x + dx, 2.69, 17.24, 8, 0.125, 0.06)
      for (const side of [-1, 1])
        for (const groove of [14.2, 16.7, 18.9]) {
          base.box(coal, x + dx + side * 3.98, 1.41, groove, 0.052, 6.56, 0.46)
          for (const offset of [-0.19, 0.19])
            base.box(steel, x + dx + side * 3.946, 1.41, groove + offset, 0.038, 6.56, 0.053)
        }
    }
    // 6.4 m clear-deck work bridge, bearings and longitudinal girders.
    cap.box(concrete, x, 3.755, 22.7, 19.88, 0.15, 6.4)
    for (const z of [19.78, 21.72, 23.68, 25.62]) cap.box(concrete, x, 3.38, z, 19.88, 0.6, 0.32)
    for (const z of [19.58, 25.82]) {
      cap.box(concrete, x, 3.94, z, 19.88, 0.22, 0.15)
      railing(cap, x, 4.05, z, 19.8)
      cap.box(cream, x, 3.84, z + (z < 22 ? 0.39 : -0.39), 19.88, 0.016, 0.09)
    }
    for (const dx of [-8, -4, 0, 4, 8]) cap.box(cream, x + dx, 3.837, 22.7, 1.9, 0.014, 0.1)
    rescue(cap, x, 4.05, 25.94)
    levelBoard(x, 25.94)
  }
  base.box(concrete, -33.75, -2.32, 44.9, 59.7, 0.9, 38)
  base.box(concrete, -33.75, -2.98, -3.2, 59.7, 1.2, 30)
  for (let j = 0; j < 12; j++) base.box(concrete, -61.25 + j * 5, -1.96, -16.3, 1.8, 0.85, 1.8)

  // 楼层与剖切分开管理。每层的承重件、可拆盖板使用相同的绝对标高偏移，
  // 在一次动画内切换边界时不会对嵌套对象重复累加位移。
  const pumpLayers: { elevation: number; batch: Batch }[] = []
  function layer(name: string, elevation: number, parent = foundation) {
    const group = new THREE.Group()
    group.name = name
    parent.add(group)
    const batch = new Batch(group)
    pumpLayers.push({ elevation, batch })
    return batch
  }
  const gallery = layer('泵房 · 底层检修廊道', -8.3)
  gallery.parent.visible = false
  const deck = layer('泵房 · 起重支座及出水工作平台', 3.93)
  const lid = layer('泵房 · 机组段及出水段楼板', 3.93, cover)
  const service = layer('泵房 · 中间层及梯段', 0.5)
  const motor = layer('泵房 · 电机安装层及导墙', -5)
  const midWalls = layer('泵房 · 中间层分隔墙', 0.5, cover)
  const lowerWalls = layer('泵房 · 电机层分隔墙', -5, cover)
  const midSides = layer('泵房 · 中间层边墙', 0.5)
  const lowerSides = layer('泵房 · 电机层边墙', -5)

  // 地下围护保留在原位，只绘制朝向基坑的内壁，避免剖切后看穿到天空。
  const retention = new THREE.Group()
  retention.visible = false
  foundation.add(retention)
  for (const side of [-1, 1]) {
    const lining = new THREE.PlaneGeometry(38.8, 11.9)
    const uv = lining.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 38.8, uv.getY(i) * 11.9)
    const wall = new THREE.Mesh(lining, concrete)
    wall.rotation.y = (-side * Math.PI) / 2
    wall.position.set(29.85 + side * 33.76, -2.35, 2.4)
    wall.receiveShadow = true
    retention.add(wall)
  }
  // 拆楼时露出分隔墙后的设备。首层与上部建筑、起重支架整体起升。
  function splitPump(offset: number, boundary: number) {
    for (const { elevation, batch } of pumpLayers) {
      batch.parent.position.y = elevation >= boundary ? offset : 0
    }
    const closed = offset === 0
    retention.visible = !closed
    gallery.parent.visible = boundary <= -5 && offset > 0.01
    midWalls.parent.visible = midSides.parent.visible = closed || boundary <= 0.5
    lowerWalls.parent.visible = lowerSides.parent.visible = closed || boundary <= -5
    return pumpLayers.filter(({ elevation }) => elevation >= boundary).map(({ batch }) => batch.parent)
  }

  // Pump bays. Open cutaway exposes the five throats and the split discharge channels.
  const pumps = [3.95, 16.15, 29.85, 43.55, 55.75]
  const dividers = [
    [-2.65, 2.5],
    [10.05, 1.5],
    [23, 3],
    [36.7, 3],
    [49.65, 1.5],
    [62.35, 2.5],
  ]
  base.box(concrete, 29.85, -9.3, 0, 67.5, 2, 51.8)
  base.box(concrete, 29.85, -6.9, 58.4, 67.5, 0.9, 65)
  base.box(concrete, 29.85, -6.75, -49.9, 67.5, 0.9, 48)
  for (const [x, w] of dividers) {
    // 工作门下部导轨与基础固定。将两端的闸墩和中央机组段分开，
    // 机组层抬升时不会带走相邻的进水、出水门槽。
    base.box(concrete, x, -7.375, 23.85, w, 1.85, 4.1)
    base.box(concrete, x, -7.375, -21.45, w, 1.85, 8.9)
    motor.box(concrete, x, -7.375, 2.4, w, 1.85, 38.8)
    base.box(concrete, x, -1.61, 23.85, w, 9.68, 4.1)
    base.box(concrete, x, -1.175, -21.45, w, 10.55, 8.9)
    deck.box(concrete, x, 3.58, 23.85, w, 0.7, 4.1)
    for (const z of [-19, -22]) deck.box(concrete, x, 4.4, z, w, 0.6, 1.08)
    motor.box(concrete, x, -4.95, 2.4, w, 3, 38.8)
    const mid = w === 2.5 ? midSides : midWalls
    const low = w === 2.5 ? lowerSides : lowerWalls
    // 两个工作层下的分隔墙按楼板底标高分段，避免侧面重叠。
    mid.box(concrete, x, 1.565, 9.475, w, 3.33, 24.65)
    mid.box(concrete, x, 1.95, -9.925, w, 4.1, 14.15)
    low.box(concrete, x, -1.775, 2.4, w, 3.35, 38.8)
    if (w !== 2.5) {
      // 墩柱止于中间层板底，退入外层隔墙，剖切时保留柱身。
      motor.box(concrete, x, -1.785, -8, w - 0.06, 3.37, 6)
      for (const s of [-1, 1]) motor.box(yellow, x + s * (w / 2 - 0.12), -3.44, 4.7, 0.075, 0.02, 31)
    }
  }
  // Intake / outlet portal lintels, shafts and deck slabs.
  for (const x of pumps) {
    base.box(concrete, x, -7.375, 23.85, 10.7, 1.85, 4.1)
    base.box(concrete, x, -7.3, -21.45, 10.7, 2, 8.9)
    motor.box(concrete, x, -7.375, 10.9, 10.7, 1.85, 21.8)
    motor.box(concrete, x, -7.3, -8.5, 10.7, 2, 17)
    base.box(concrete, x, -1.1, -21.45, 1.5, 10.4, 8.9)
    motor.box(concrete, x, -3.3, -15.6, 1.5, 6, 2.8)
    for (const z of [-19, -22]) deck.box(concrete, x, 4.4, z, 1.5, 0.6, 1.08)
    lid.box(concrete, x, 1.74, 25.05, 10.7, 4.38, 1.7)
    // 出水中墩两边分别封顶，不再用整块过梁穿过中墩。
    for (const side of [-1, 1]) lid.box(concrete, x + side * 3.05, 1.9, -24.95, 4.6, 4.4, 1.9)
    for (const side of [-1, 1]) {
      const a = x + side * 3.05
      for (const z of [-19, -22])
        for (const b of [-1, 1]) base.box(coal, a + b * 2.29, -0.8, z, 0.08, 10.96, 0.25)
    }
    for (const s of [-1, 1]) base.box(coal, x + s * 5.33, -1.26, 23.5, 0.1, 10.35, 0.33)
    for (const sign of [-1, 1]) {
      // Flared guidance walls on both sides of each runner.
      for (const dir of [-1, 1]) {
        const len = dir > 0 ? 8.2 : 14.1
        const a = Math.atan(2.82 / len)
        motor.box(
          concrete,
          x + sign * 4.15,
          -5.06,
          (dir * len) / 2,
          0.42,
          2.38,
          Math.hypot(len, 2.82),
          0,
          sign * dir * a,
          0,
          0xd4cfbf,
        )
      }
    }
    lid.box(coal, x, 3.949, 9.5, 5.44, 0.038, 5.44)
    for (let row = -2; row <= 2; row++) lid.box(m.metal, x + row * 1.06, 3.984, 9.5, 1.04, 0.04, 5.28)
    lid.box(coal, x, 3.948, 20.34, 1.47, 0.036, 1.47)
    lid.box(m.metal, x, 3.973, 20.34, 1.37, 0.025, 1.37)
  }
  for (const x of [-2.5, 62]) {
    deck.box(concrete, x, 7.855, 23.5, 0.63, 7.85, 0.68)
    deck.box(steel, x, 11.89, 23.5, 1.38, 0.22, 1.22)
  }
  // Independent working strips keep both rows of hoists supported in cutaway.
  for (const [z, d] of [
    [-17.73, 1.46],
    [-20.5, 1.9],
    [-23.275, 1.45],
  ]) {
    deck.box(concrete, 29.85, 4.4, z, 67.5, 0.6, d)
  }
  {
    const x = 29.85,
      d = 67.5
    lid.box(concrete, x, 3.58, 9.475, d, 0.7, 24.65)
    lid.box(concrete, x, 4.35, -9.925, d, 0.7, 14.15)
    lid.box(concrete, x, 4.4, -24.95, d, 0.6, 1.9)
    service.box(concrete, x, 0.2, -8, d - 5, 0.6, 6)
    railing(service, x, 0.5, -10.88, d - 5.3, 'x', yellow)
    railing(lid, x, 4.7, -25.72, d - 0.22)
    railing(lid, x, 3.93, 25.72, d - 0.22)
  }
  for (const x of [2, 29, 55]) rescue(lid, x, 3.93, 25.83)

  // 进水平台分孔布板，中墩自身顶面已经达到 3.93 m。
  for (const x of pumps) lid.box(concrete, x, 3.58, 22.36, 10.7, 0.7, 1.12)
  // Maintenance stairs from the intermediate gallery to the divider walkways.
  for (const x of [10.05, 23, 36.7, 49.65]) {
    for (let j = 0; j < 22; j++) {
      const y = 0.5 - ((j + 1) * 3.95) / 22,
        z = -4.86 + j * 0.28
      service.box(steel, x, y - 0.035 + (j === 21 ? 0.014 : 0), z, 1.24, 0.07, 0.28)
      service.box(yellow, x, y - 0.032, z + 0.14, 1.24, 0.062, 0.026)
      if (j % 4 === 0)
        for (const sign of [-1, 1]) service.box(yellow, x + sign * 0.62, y + 0.48, z, 0.04, 1.01, 0.04)
    }
    for (const sign of [-1, 1]) {
      service.box(coal, x + sign * 0.62, -1.66, -1.92, 0.083, 0.21, 7.33, 0.57)
      service.box(yellow, x + sign * 0.62, -0.58, -1.92, 0.053, 0.058, 7.33, 0.57)
    }
  }
  // 最低层检修廊道的标高取自验收报告。管架、集水沟和检修口布置为推定，
  // 只在抬起流道板时呈现，不与正常视图中的封闭楼板叠绘。
  for (const sign of [-1, 1]) {
    const z = 2.4 + sign * 3.2
    gallery.box(yellow, 29.85, -8.29, z, 65, 0.018, 0.09)
    gallery.box(coal, 29.85, -8.284, z + sign * 0.35, 65, 0.03, 0.41)
    for (let i = 0; i < 161; i++)
      gallery.box(steel, -2.15 + i * 0.4, -8.26, z + sign * 0.35, 0.046, 0.037, 0.4)
    for (const [d, r, c] of [
      [0, 0.25, teal],
      [0.92, 0.17, steel],
      [1.6, 0.12, orange],
    ]) {
      const axis = z + sign * (1.4 + d)
      gallery.rod(c, 29.85, -7.52, axis, r, 64.8, 'x')
      for (let i = 0; i <= 16; i++) gallery.rod(coal, -2.35 + i * 4.025, -7.52, axis, r + 0.047, 0.11, 'x')
    }
    for (let i = 0; i <= 16; i++) {
      const x = -2.35 + i * 4.025
      gallery.box(concrete, x, -8.065, z + sign * 2.2, 0.29, 0.47, 2.42)
      gallery.box(steel, x, -7.795, z + sign * 2.2, 0.32, 0.07, 2.45)
    }
    for (const x of pumps) {
      gallery.box(coal, x, -8.28, z - sign * 1.16, 1.86, 0.04, 1.73)
      for (let j = -2; j <= 2; j++)
        gallery.box(m.metal, x + j * 0.35, -8.24, z - sign * 1.16, 0.33, 0.04, 1.64)
    }
  }
  // 检修支线的隔断阀、手轮、表弯和压力表按常规泵站推定。
  // 同轴阀体包覆直管，手轮和测压接头朝向检修走道，在管架之外留出操作空间。
  const wheel = new THREE.TorusGeometry(0.31, 0.028, 8, 36)
  const body = 0x166f87
  for (const x of pumps) {
    for (const sign of [-1, 1]) {
      const z = 2.4 + sign * 4.6
      gallery.add(nose, body, x, -7.52, z, 0.305, 0.93, 0.305, 0, 0, HALF_PI)
      for (const side of [-1, 1]) {
        const flange = x + side * 0.48
        gallery.add(nose, teal, flange, -7.52, z, 0.397, 0.13, 0.397, 0, 0, HALF_PI)
        gallery.add(nose, steel, flange, -7.52, z, 0.4, 0.025, 0.4, 0, 0, HALF_PI)
        for (let bolt = 0; bolt < 10; bolt++) {
          const a = bolt * Math.PI / 5
          gallery.rod(steel, flange, -7.52 + Math.sin(a) * 0.345, z + Math.cos(a) * 0.345, 0.026, 0.171, 'x')
        }
      }
      gallery.rod(body, x, -7.2, z, 0.211, 0.46)
      gallery.rod(teal, x, -6.965, z, 0.259, 0.072)
      gallery.rod(steel, x, -6.76, z, 0.051, 0.364)
      gallery.rod(coal, x, -6.61, z, 0.089, 0.106)
      gallery.add(wheel, orange, x, -6.61, z, 1, 1, 1, HALF_PI)
      for (let k = 0; k < 3; k++) gallery.box(orange, x, -6.61, z, 0.612, 0.035, 0.035, 0, k * Math.PI / 3)
      // Tilt the face towards the inspection aisle.
      const gx = x + 0.984, gy = -6.695, gz = z - sign * 0.15
      gallery.rod(steel, gx, -7.04, z, 0.035, 0.57)
      gallery.rod(orange, gx, -7.16, z, 0.07, 0.093)
      gallery.add(nose, coal, gx, gy, gz, 0.179, 0.092, 0.179, -sign * Math.PI / 4)
      gallery.add(nose, cream, gx, gy + 0.036, gz - sign * 0.036, 0.149, 0.022, 0.149, -sign * Math.PI / 4)
      gallery.box(orange, gx + 0.047, gy + 0.05, gz - sign * 0.05, 0.133, 0.019, 0.019)
      gallery.rod(coal, gx, gy + 0.046, gz - sign * 0.046, 0.022, 0.036)
    }
    // 机旁小型配电柜，柜前保留通道，背面电缆沿服务平台下引。
    const cx = x + 3.32
    service.box(coal, cx, 0.586, -8.42, 1.12, 0.172, 0.69)
    service.box(steel, cx, 1.553, -8.42, 1.034, 1.77, 0.59)
    service.box(cream, cx, 1.558, -8.107, 0.998, 1.72, 0.042)
    service.box(coal, cx, 2.039, -8.08, 0.723, 0.298, 0.026)
    service.box(teal, cx, 2.052, -8.059, 0.583, 0.204, 0.018)
    service.box(coal, cx + 0.406, 1.394, -8.044, 0.047, 0.229, 0.073)
    for (let i = 0; i < 4; i++) {
      const px = cx + (i - 1.5) * 0.16
      service.rod(coal, px, 1.72, -8.068, 0.06, 0.034, 'z')
      service.rod([orange, yellow, 0x499569, cream][i], px, 1.72, -8.047, 0.043, 0.038, 'z')
      service.rod(coal, px, 0.754, -8.797, 0.038, 0.501)
    }
    for (let i = 0; i < 6; i++) service.box(teal, cx, 0.877 + i * 0.044, -8.081, 0.728, 0.019, 0.022)
  }
  for (const { batch } of pumpLayers) batch.flush()

  // Flow splitter with the narrow catwalk visible on the aerial photograph.
  pier(-3.9, 1.18, 25.9, 56, -6.45, 3.82)
  pier(-3.9, 1.15, 56.6, 77, -6.45, 2.23)
  for (const s of [-1, 1]) railing(base, -3.9 + s * 0.48, 3.82, 35.9, 19.84, 'z')
  railing(base, -4.38, 3.82, 51.1, 10.4, 'z')
  for (let i = 0; i < 5; i++) {
    // Short floating baffles staggered across the mouth, independent of the bed.
    const x = 3.6 + i * 10.8,
      z = 78 + i * 5.6
    float.rod(cream, x, 0.025, z, 0.28, 7.9, 'z')
    for (const o of [-3.6, -0.22, 0.22, 3.6]) float.rod(steel, x, 0.025, z + o, 0.297, 0.12, 'z')
    for (const o of [-3.82, 3.82]) float.rod(yellow, x, 0.1, z + o, 0.31, 0.22, 'z')
  }

  // Screen cleaner bridge. Each pump serves a pair of chain-driven screens.
  base.box(concrete, 29.85, 3.42, 49.1, 67.5, 0.82, 6.4)
  for (const z of [46.32, 48.84, 51.54]) base.box(concrete, 29.85, 2.7, z, 67.5, 0.62, 0.45)
  for (const [x, w] of dividers) {
    pier(x, w * 0.82, 46.75, 55.9 - w * 0.41, -6.45, 3.01)
    base.box(concrete, x, 3.42, 54.1, w * 0.82, 0.82, 3.6)
  }
  railing(base, 29.85, 3.83, 46.12, 67.22)
  for (const x of [1, 22, 43, 62]) rescue(base, x, 3.83, 46.24)
  for (const x of [10.05, 36.7, 62.35]) levelBoard(x, 55.95)
  // Lengthwise belt, trough, supports and motor at the right bank.
  base.box(coal, 29.85, 4.1, 51.08, 66.52, 0.27, 1.05)
  for (const z of [50.54, 51.62]) base.box(steel, 29.85, 4.26, z, 66.8, 0.51, 0.063)
  for (let j = 0; j < 35; j++) {
    const x = -2.85 + j * 1.925
    base.box(m.rust, x, 4.0, 51.08, 0.094, 0.34, 1.27)
    base.rod(steel, x, 4.15, 51.08, 0.13, 1.27, 'z')
    base.box(coal, x, 3.838, 48.86, 0.017, 0.016, 3.58)
  }
  for (const z of [47, 49.13]) base.box(cream, 29.85, 3.84, z, 67.5, 0.02, 0.09)
  base.rod(teal, 62.93, 4.12, 50.11, 0.265, 0.72, 'z')
  base.rod(steel, 62.93, 4.12, 50.56, 0.09, 0.25, 'z')

  // Transverse slats on the common belt follow the fastest active rake.
  const belt = new THREE.Group()
  const slats = new Batch(belt)
  for (let j = 0; j < 109; j++) slats.box(0x141d1e, -3.2 + 0.6 * j, 4.25, 51.08, 0.05, 0.06, 0.98)
  slats.flush()
  foundation.add(belt)
  let beltPhase = 0
  const rotating: THREE.Group[] = []
  const rungs: THREE.Group[][] = []
  // One lightweight mesh for each moving comb; repeated teeth follow the same chain.
  const tooth = new THREE.Group()
  const rake = new Batch(tooth)
  for (const side of [-1, 1]) {
    const x = side * 2.65
    rake.box(steel, x, 0, 0, 4.87, 0.155, 0.1)
    rake.box(yellow, x, 0.063, 0.064, 4.52, 0.065, 0.06)
    for (let j = -12; j <= 12; j++) rake.box(steel, x + j * 0.19, -0.013, 0.22, 0.037, 0.064, 0.38, -0.17)
  }
  rake.flush()
  const lean = -0.36
  const headY = 5.53,
    headZ = 52.7,
    length = 11.2
  for (const [i, x] of pumps.entries()) {
    pier(x, 0.66, 46.76, 55.57, -6.45, 3.01)
    base.box(concrete, x, 3.42, 54.1, 0.66, 0.82, 3.6)
    const wheel = new THREE.Group()
    rotating.push(wheel)
    foundation.add(wheel)
    wheel.position.set(x, headY, headZ)
    const axle = new Batch(wheel)
    axle.rod(steel, 0, 0, 0, 0.095, 10.78, 'x')
    const chain = []
    for (let j = 0; j < 5; j++) {
      const copy = tooth.clone()
      chain.push(copy)
      foundation.add(copy)
    }
    rungs.push(chain)
    for (const side of [-1, 1]) {
      const cx = x + side * 2.65
      const cy = headY - (length / 2) * Math.cos(lean),
        cz = headZ - (length / 2) * Math.sin(lean)
      // Screen teeth pitch ~160 mm, sheltered return between side plates.
      base.box(coal, cx, cy - 0.09, cz - 0.19, 4.78, length, 0.06, lean)
      for (let j = -14; j <= 14; j++) base.box(steel, cx + j * 0.161, cy, cz, 0.036, length, 0.091, lean)
      for (let j = 1; j <= 8; j++) {
        base.box(
          m.rust,
          cx,
          headY - j * 1.26 * Math.cos(lean),
          headZ - j * 1.26 * Math.sin(lean),
          4.84,
          0.1,
          0.12,
          lean,
        )
      }
      for (const s of [-1, 1]) {
        const fx = cx + s * 2.39
        base.box(m.metal, fx, cy, cz, 0.14, length, 0.65, lean)
        base.box(teal, fx, cy + 0.123, cz + 0.326, 0.17, length, 0.072, lean)
        base.box(cream, fx, 4.62, 52.05, 0.19, 1.58, 0.2)
        base.box(coal, fx, 3.92, 52.05, 0.36, 0.18, 0.46)
        base.box(cream, fx, 5.46, 52.37, 0.22, 0.23, 0.9)
        axle.rod(teal, side * 2.65 + s * 2.3, 0, 0, 0.343, 0.155, 'x')
        for (let k = 0; k < 12; k++) {
          const a = (k * Math.PI) / 6
          axle.box(
            steel,
            side * 2.65 + s * 2.3,
            0.35 * Math.cos(a),
            0.35 * Math.sin(a),
            0.116,
            0.07,
            0.067,
            a,
          )
        }
      }
      base.box(teal, cx, 5.05, 51.89, 4.72, 0.09, 1.39, -0.6)
      base.box(cream, cx, 6.03, 52.58, 4.94, 0.097, 1.39, -0.09)
      base.box(steel, cx, 5.9, 52.0, 4.87, 0.28, 0.17)
      for (let k = -4; k <= 4; k++) base.box(steel, cx + k * 0.49, 6.09, 52.58, 0.05, 0.033, 1.38, -0.09)
    }
    base.box(cream, x, 4.7, 52.1, 0.52, 1.72, 0.38)
    base.box(teal, x, 5.54, 52.64, 0.54, 0.67, 0.73)
    base.rod(teal, x, 5.55, 51.88, 0.241, 0.84, 'z')
    for (let j = 0; j < 7; j++) base.rod(steel, x, 5.55, 51.62 + j * 0.082, 0.251, 0.023, 'z')
    base.box(steel, x, 4.47, 49.86, 0.93, 1.28, 0.52)
    base.box(cream, x, 5.16, 49.86, 1.02, 0.12, 0.6)
    base.box(coal, x, 4.71, 49.58, 0.43, 0.22, 0.035)
    for (let j = 0; j < 5; j++) base.box(coal, x, 4.05 + j * 0.06, 49.59, 0.49, 0.021, 0.035)
    base.rod(orange, x + 0.27, 4.4, 49.55, 0.055, 0.07, 'z')
    for (const s of [-1, 1]) {
      base.box(steel, x + s * 0.48, 4.46, 49.86, 0.02, 1.23, 0.43)
      base.rod(yellow, x + s * 0.74, 4.24, 49.68, 0.066, 0.82)
      base.rod(coal, x + s * 0.74, 4.43, 49.68, 0.07, 0.094)
    }
    if (i % 2 === 0) {
      base.rod(steel, x, 6.44, 46.32, 0.072, 5.22)
      base.rod(coal, x, 4.2, 46.32, 0.137, 0.74)
      base.rod(steel, x, 9.02, 46.84, 0.056, 1.07, 'z')
      base.box(teal, x, 9.02, 47.61, 0.55, 0.12, 0.89)
      base.box(cream, x, 8.94, 47.61, 0.48, 0.056, 0.81)
    }
  }
  base.flush()
  cap.flush()
  float.flush()

  const phase = pumps.map((_, i) => i * 0.674)
  const radius = 0.33
  const arc = radius * Math.PI
  const loop = 2 * (length + arc)
  function update(s: Partial<State>, dt: number) {
    beltPhase = (beltPhase + Math.max(0, ...(s.rakes ?? [])) * dt * 1.28) % 0.6
    belt.position.x = beltPhase
    booms.visible = !s.cut
    booms.position.y = s.level ?? 1.5
    for (let i = 0; i < pumps.length; i++) {
      const velocity = s.rakes?.[i] ?? 0
      phase[i] = (phase[i] + velocity * dt * 0.85) % loop
      rotating[i].rotation.x = -phase[i] / radius
      for (let j = 0; j < rungs[i].length; j++) {
        const piece = rungs[i][j]
        const d = (phase[i] + (j * loop) / rungs[i].length) % loop
        let y: number, z: number, angle: number
        if (d < arc) {
          angle = -d / radius
          y = -radius * Math.sin(angle)
          z = radius * Math.cos(angle)
        } else if (d < arc + length) {
          angle = -Math.PI
          y = arc - d
          z = -radius
        } else if (d < 2 * arc + length) {
          angle = -Math.PI - (d - arc - length) / radius
          y = -length - radius * Math.sin(angle)
          z = radius * Math.cos(angle)
        } else {
          angle = 0
          y = d - loop
          z = radius
        }
        piece.position.set(
          pumps[i],
          headY + y * Math.cos(lean) - z * Math.sin(lean),
          headZ + z * Math.cos(lean) + y * Math.sin(lean),
        )
        piece.rotation.x = lean + angle
      }
    }
  }
  update({}, 0)
  return { cover, update, splitPump }
}
