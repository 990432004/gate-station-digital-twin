import * as T from 'three'

/**
 * 厂房内巡检视角使用的室内陈设。按常规站房推测，避免把陈设作为实测设备数据。
 * 批量布置几何，共用标识图集，保留檐下和设备基础的接触阴影。
 */
export function interior(scene: T.Scene, m: Record<string, T.MeshStandardMaterial>) {
  const hall = new T.Group()
  hall.name = '巡检 · 厂房内装'
  scene.add(hall)
  const pump = new T.Group(),
    gate = new T.Group()
  const pumpRoof = new T.Group(),
    gateRoof = new T.Group()
  hall.add(pump, gate, pumpRoof, gateRoof)
  let host = pump
  const pumps = [3.95, 16.15, 29.85, 43.55, 55.75]
  const piers = [-2.8, 10, 22.94, 36.76, 49.7, 62.3]
  const gates = [-58.4, -48.9, -38.5, -29, -18.6, -9.1]
  const gatePiers = [-53.65, -43.7, -33.75, -23.8, -13.85]
  const half = Math.PI / 2,
    pi = Math.PI
  const gray = 0x788791,
    steel = 0xa2afb0,
    chrome = 0xdfdfdc,
    gun = 0x3e5056,
    black = 0x1a2328
  const blue = 0x1a7188,
    navy = 0x15485d,
    fire = 0xb74b30,
    signal = 0xf9bc35
  const white = 0xeaece7,
    enamel = 0xb9c5c7
  type Part = {
    geo: T.BufferGeometry
    mat: T.Material
    instances: Map<T.Group, { matrix: T.Matrix4; color: number }[]>
  }
  const groups: Part[] = []
  function part(geo: T.BufferGeometry, mat: T.Material): Part {
    const entry = { geo, mat, instances: new Map() }
    groups.push(entry)
    return entry
  }
  const dull = new T.MeshStandardMaterial({ roughness: 0.6, metalness: 0.16 })
  const polished = new T.MeshStandardMaterial({ roughness: 0.31, metalness: 0.56 })
  const luminous = new T.MeshBasicMaterial({ toneMapped: false })
  const cube = new T.BoxGeometry()
  const block = part(cube, dull),
    tube = part(new T.CylinderGeometry(1, 1, 1, 20), polished)
  const bolt = part(new T.CylinderGeometry(1, 1, 1, 6), polished)
  const loop = part(new T.TorusGeometry(1, 0.11, 8, 24), polished)
  const light = part(cube, luminous)
  const scratch = m.white.clone()
  scratch.roughness = 0.54
  scratch.metalness = 0.13
  const panel = part(cube, scratch)
  const mat4 = new T.Matrix4(),
    euler = new T.Euler(),
    size = new T.Vector3()
  function draw(
    p: Part,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    mat4.makeRotationFromEuler(euler.set(rx, ry, rz, 'YXZ'))
    mat4.scale(size.set(w, h, d))
    if (!p.instances.has(host)) p.instances.set(host, [])
    p.instances.get(host)!.push({ matrix: mat4.setPosition(x, y, z).clone(), color: c })
  }
  function b(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    draw(block, c, x, y, z, w, h, d, rx, ry, rz)
  }
  function pipe(
    c: number,
    x: number,
    y: number,
    z: number,
    r: number,
    len: number,
    axis: 'x' | 'y' | 'z' = 'y',
  ) {
    draw(tube, c, x, y, z, r, len, r, axis === 'z' ? half : 0, 0, axis === 'x' ? half : 0)
  }
  function wash(x: number, y: number, z: number, w: number, d: number, col: number) {
    // 薄层耐磨涂装。沿长边单独展开，避免拉伸斑驳。
    const g = new T.PlaneGeometry(w, d)
    const uv = g.getAttribute('uv')
    for (let i = 0; i < 4; i++) uv.setXY(i, (uv.getX(i) * w) / 1.93, (uv.getY(i) * d) / 1.93)
    const material = scratch.clone()
    material.color.setHex(col)
    const obj = new T.Mesh(g, material)
    obj.rotation.x = -half
    obj.position.set(x, y, z)
    obj.receiveShadow = true
    host.add(obj)
  }

  // 幕墙与窗格由建筑模块统一绘制，内装仅补窗台和踢脚，避免复合玻璃重复着色。
  function lining(l: number, r: number, floor: number, z: number, side = false, lo = 1.28) {
    const normal = z === 12.62 ? 1 : -Math.sign(z)
    function add(p: Part, col: number, x: number, y: number, off: number, w: number, h: number, d: number) {
      const a = z + normal * off
      if (side) draw(p, col, a, y, x, w, h, d, 0, normal * half)
      else draw(p, col, x, y, a, w, h, d)
    }
    const center = (l + r) / 2
    add(panel, white, center, floor + lo / 2, 0.055, r - l, lo, 0.152)
    add(block, gray, center, floor + lo, 0.061, r - l, 0.095, 0.32)
    add(block, navy, center, floor + 0.17, 0.144, r - l, 0.31, 0.125)
  }
  for (const [z, base] of [
    [23.99, 3.93],
    [-23.27, 4.7],
  ]) {
    lining(-2.89, 26.55, base, z)
    lining(33.15, 62.59, base, z)
  }
  for (const x of [-2.96, 62.66]) {
    lining(-23.3, -2.85, 4.7, x, true)
    lining(-2.85, 24, 3.93, x, true)
  }
  host = gate
  lining(-63.01, -4.4, 9, 12.62, false, 0.74)
  lining(-63.01, -4.4, 9, 19.82, false, 0.74)
  for (const x of [-63.02, -4.38]) {
    // 端墙设备间门、通风格栅
    const s = x < -50 ? 1 : -1
    draw(panel, enamel, x, 12.1, 16.26, 0.115, 6.23, 7.33)
    b(gun, x + 0.075 * s, 10.27, 14.312, 0.14, 2.54, 1.48)
    b(blue, x + 0.177 * s, 10.225, 14.312, 0.047, 2.45, 1.337)
    b(black, x + 0.21 * s, 10.77, 14.312, 0.041, 0.737, 0.682)
    b(chrome, x + 0.236 * s, 10.039, 14.818, 0.144, 0.045, 0.242)
    for (let j = 0; j < 10; j++) b(gray, x + 0.134 * s, 12.98 + j * 0.091, 16.24, 0.157, 0.067, 3.67)
  }

  // 每行一张字牌，文字、底漆和金属压边共用纹理。
  const atlas = document.createElement('canvas')
  atlas.width = 2048
  atlas.height = 4096
  const ctx = atlas.getContext('2d')!
  const vertices: number[] = [],
    uvs: number[] = [],
    indices = new Map<T.Group, number[]>()
  const rows = new Map<string, number>()
  function sign(
    text: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    ori: number,
    floor = false,
    style = 0,
  ) {
    const key = text + '-' + style
    let row = rows.get(key)
    if (row === undefined) {
      row = rows.size
      rows.set(key, row)
      ctx.save()
      ctx.translate(Math.floor(row / 32) * 1024, (row % 32) * 128)
      ctx.fillStyle = ['#104d67', '#eaaf29', '#dfe8e5', '#af3927', '#1d6156'][style]
      ctx.fillRect(0, 0, 1024, 128)
      ctx.fillStyle = style === 1 || style === 2 ? '#142b35' : '#fafaf4'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = 'bold 88px "Microsoft Yahei","Noto Sans CJK SC",sans-serif'
      ctx.fillText(text, 512, 61, 975)
      ctx.strokeStyle = ctx.fillStyle
      ctx.lineWidth = 2
      ctx.strokeRect(8, 5, 1008, 118)
      ctx.restore()
    }
    const n = vertices.length / 3
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      const dx = w * (u - 0.5) * ori,
        dy = h * (v - 0.5)
      vertices.push(x + dx, floor ? y : y + dy, floor ? z - dy * ori : z)
      uvs.push(
        (Math.floor(row / 32) + 0.003 + 0.994 * u) * 0.5,
        1 - ((row % 32) * 128 + 126 - v * 124) / 4096,
      )
    }
    if (!indices.has(host)) indices.set(host, [])
    indices.get(host)!.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }

  // 落地式机旁柜。门锁、百叶、绝缘底座和指示灯均为独立实例。
  function cabinet(x: number, y: number, z: number, s: number, label: string, screen: boolean) {
    const ratio = s === 1 ? 0.38 : 1
    const at = (delta: number) => z + s * (delta - 0.38 + 0.38 * ratio)
    draw(panel, enamel, x, y + 1.08, z, 0.842, 1.98, 0.766 * ratio)
    b(gun, x, y + 0.072, z, 0.856, 0.144, 0.794 * ratio)
    b(black, x, y + 1.095, at(0.388), 0.824, 1.89, 0.024)
    draw(panel, white, x, y + 1.095, at(0.404), 0.797, 1.868, 0.033)
    b(steel, x, y + 2.064, z, 0.862, 0.067, 0.811 * ratio)
    sign(label, x, y + 1.89, at(0.424), 0.694, 0.101, s)
    for (const a of [-1, 1]) {
      b(gray, x - 0.383 * s, y + 1.06 + a * 0.681, at(0.435), 0.027, 0.131, 0.032)
      pipe(steel, x - 0.382 * s, y + 1.06 + a * 0.681, at(0.455), 0.011, 0.118)
    }
    b(black, x + 0.332 * s, y + 0.98, at(0.436), 0.047, 0.232, 0.036)
    b(gray, x + 0.332 * s, y + 1.01, at(0.465), 0.027, 0.173, 0.025)
    for (let i = 0; i < 7; i++) {
      b(gun, x, y + 0.27 + i * 0.032, at(0.423), 0.566, 0.017, 0.017)
      b(enamel, x, y + 0.278 + i * 0.032, at(0.44), 0.566, 0.015, 0.026)
    }
    if (screen) {
      b(gun, x, y + 1.5, at(0.45), 0.511, 0.332, 0.059)
      b(black, x, y + 1.5, at(0.482), 0.464, 0.291, 0.017)
      draw(light, 0x15353d, x, y + 1.5, at(0.493), 0.429, 0.246, 0.008)
      for (let j = 0; j < 4; j++) {
        draw(light, 0x8dc3bc, x - 0.135 * s, y + 1.565 - j * 0.048, at(0.498), 0.092, 0.011, 0.003)
        draw(light, 0x489382, x + 0.05 * s, y + 1.565 - j * 0.048, at(0.498), 0.1 + 0.025 * j, 0.017, 0.004)
      }
    } else {
      for (const a of [-1, 1]) {
        const center = x + 0.15 * a
        b(black, center, y + 1.55, at(0.441), 0.205, 0.19, 0.051)
        b(white, center, y + 1.555, at(0.469), 0.168, 0.141, 0.009)
        b(black, center, y + 1.543, at(0.475), 0.006, 0.092, 0.005, 0, 0, a * 0.53)
        for (let k = 0; k < 7; k++)
          b(gray, center - 0.066 + 0.022 * k, y + 1.603, at(0.474), 0.005, 0.014, 0.004)
      }
    }
    for (let k = 0; k < 4; k++) {
      const t = x + (k - 1.5) * 0.13
      pipe(black, t, y + 1.197, at(0.431), 0.033, 0.04, 'z')
      pipe([0x34a683, 0xc03524, 0xf9c147, 0x323841][k], t, y + 1.197, at(0.46), 0.023, 0.03, 'z')
      b(steel, t, y + 1.117, at(0.428), 0.077, 0.028, 0.008)
    }
    sign('当 心 触 电', x, y + 0.733, at(0.427), 0.31, 0.084, s, false, 1)
  }

  host = pump
  wash(29.85, 3.936, 9.45, 65.66, 24.55, 0x9caeac)
  wash(29.85, 4.706, -9.9, 65.66, 14.1, 0xa4b5b4)
  host = gate
  wash(-33.75, 9.005, 14.35, 58.48, 3.67, 0x9db5b2)
  host = pump
  for (const z of [1.44, 17.36, -6.74, -14.88]) {
    const y = z < 0 ? 4.715 : 3.944
    b(signal, 29.85, y, z, 65.56, 0.009, 0.093)
    b(white, 29.85, y, z + (z < 0 ? -0.12 : 0.12), 65.56, 0.009, 0.033)
  }
  // 主通道地面导向标、防滑阶梯和检修吊装边框。
  pumps.forEach((x, i) => {
    const id = '0' + (i + 1)
    for (const side of [-1, 1]) {
      b(signal, x + side * 2.88, 3.949, 9.5, 0.104, 0.013, 5.86)
      b(signal, x, 3.949, 9.5 + side * 2.88, 5.76, 0.013, 0.104)
      for (let k = 0; k < 9; k++) {
        b(black, x + 2.878 * side, 3.958, 7.02 + k * 0.62, 0.076, 0.008, 0.21, 0, 0.284)
        b(black, x - 2.48 + k * 0.62, 3.958, 9.5 + 2.879 * side, 0.21, 0.008, 0.076, 0, 0.284)
      }
      for (let k = -2; k <= 2; k++) {
        for (const edge of [-1, 1]) {
          const a = x + k * 1.06 + edge * 0.4
          const t = 9.5 + side * 2.47
          pipe(gun, a, 4.008, t, 0.062, 0.013)
          draw(bolt, chrome, a, 4.022, t, 0.039, 0.023, 0.039)
        }
        const a = x + k * 1.06,
          t = 9.5 + side * 2.13
        b(black, a, 4.012, t, 0.335, 0.017, 0.149)
        pipe(gray, a, 4.037, t, 0.026, 0.263, 'x')
        for (const edge of [-1, 1]) b(steel, a + 0.133 * edge, 4.021, t, 0.037, 0.05, 0.076)
      }
    }
    sign('P' + id + '   ' + (i + 1) + '号泵组检修孔', x, 3.965, 5.999, 2.66, 0.415, -1, true)
    sign('P' + id + '   ' + (i + 1) + '号泵组检修孔', x, 3.965, 13.02, 2.66, 0.415, 1, true)
    for (let k = 0; k < 4; k++) {
      const y = 3.93 + ((k + 1) * 0.77) / 4
      const t = -1.66 - k * 0.34
      draw(panel, 0xa1aaa9, x, (y + 3.93) / 2, t, 4.6, y - 3.93, 0.34)
      b(signal, x, y + 0.009, t + 0.145, 4.598, 0.016, 0.049)
      for (let j = 0; j < 3; j++) b(gun, x, y + 0.009, t + 0.068 - j * 0.031, 4.58, 0.014, 0.014)
    }
    for (let k = 0; k < 4; k++) {
      cabinet(
        x + (k - 1.5) * 0.861,
        3.94,
        21.706,
        -1,
        'P' + id + '  ' + ['机组控制', '测量仪表', '电机保护', '辅助电源'][k],
        k === 0,
      )
    }
    b(black, x, 3.96, 21.058, 3.54, 0.038, 0.33)
    b(steel, x, 7.69, 22.175, 4.42, 1.19, 0.09)
    sign(id + '   号   机  组', x, 7.69, 22.113, 4.31, 1.05, -1)
    for (const side of [-1, 1]) pipe(gray, x + 1.8 * side, 10.28, 22.175, 0.033, 4.12)
    sign(id + '   出水工作门', x, 7.885, -17.56, 3.73, 0.72, 1)
    b(gray, x, 7.88, -17.627, 3.84, 0.825, 0.105)
    for (const side of [-1, 1]) pipe(steel, x + side * 1.7, 10.065, -17.61, 0.033, 3.6)
    // 双排工作闸前检修围栏
    for (const t of [-16.59]) {
      for (const h of [0.535, 1.067]) pipe(signal, x, 4.7 + h, t, 0.033, 10.68, 'x')
      b(black, x, 4.787, t, 10.676, 0.15, 0.059)
      for (let j = 0; j <= 6; j++) {
        const a = x - 5.33 + j * (10.66 / 6)
        pipe(signal, a, 5.233, t, 0.034, 1.068)
        b(gun, a, 4.751, t, 0.178, 0.1, 0.178)
      }
    }
  })

  // 供水支管、切换阀、法兰和固定抱箍。立管贴合吊车梁柱。
  function riser(x: number, z: number, y: number, top: number, s: number, c: number) {
    pipe(c, x, (y + top) / 2, z, 0.108, top - y)
    for (let k = 0; k < 4; k++) {
      const h = y + 0.18 + 2.13 * k
      pipe(gray, x, h, z, 0.121, 0.071)
      b(gun, x, h, z - 0.141 * s, 0.268, 0.073, 0.09)
    }
    for (const h of [y + 0.91, y + 1.54]) {
      pipe(c, x, h, z, 0.174, 0.112)
      for (let j = 0; j < 8; j++) {
        const a = (j * pi) / 4
        draw(bolt, steel, x + 0.141 * Math.cos(a), h, z + 0.141 * Math.sin(a), 0.018, 0.165, 0.018)
      }
    }
    pipe(c, x, y + 1.23, z, 0.15, 0.39)
    pipe(gun, x, y + 1.23, z + 0.2 * s, 0.034, 0.31, 'z')
    const t = z + 0.36 * s
    draw(loop, fire, x, y + 1.23, t, 0.18, 0.18, 0.18)
    for (let j = 0; j < 3; j++) b(fire, x, y + 1.23, t, 0.024, 0.35, 0.023, 0, 0, (j * pi) / 3)
    pipe(chrome, x, y + 1.23, t, 0.046, 0.086, 'z')
  }
  for (const x of piers) {
    riser(x, 20.85, 3.93, 12.32, -1, blue)
    riser(x, -12.25, 4.7, 11.84, -1, fire)
    for (const [z, y] of [
      [21.55, 3.93],
      [-11.55, 4.7],
    ]) {
      b(navy, x, y + 0.445, z, 1.02, 0.89, 1.14)
      for (const h of [0.21, 0.53, 0.85]) b(signal, x, y + h, z, 1.037, 0.091, 1.156)
    }
    host = pumpRoof
    // 吊车净空以上的桁架
    for (let j = 0; j < 22; j++) {
      b(gray, x, 20.975, -22.06 + 2.1 * j, 0.123, 0.157, 2.43, (-1) ** j * 0.531)
    }
    host = pump
  }
  for (const [z, y, c] of [
    [20.85, 12.32, blue],
    [-12.25, 11.84, fire],
    [-17.61, 11.83, gray],
    [22.175, 12.32, gray],
  ]) {
    pipe(c, 29.85, y, z, 0.128, 65.58, 'x')
    for (let j = 0; j < 20; j++) pipe(steel, -1 + j * 3.275, y, z, 0.151, 0.076, 'x')
    for (const x of piers)
      b(
        gray,
        x,
        y + 0.17,
        (z < 0 ? -11.55 : 21.55) * 0.5 + z * 0.5,
        0.115,
        0.13,
        Math.abs((z < 0 ? -11.55 : 21.55) - z) + 0.25,
      )
  }

  // 荧光灯及屋架悬吊母线
  function lights(xs: number[], z: number, y: number, ceiling: number, left: number, right: number) {
    const center = 0.5 * (left + right)
    b(gray, center, ceiling, z, right - left, 0.167, 0.34)
    for (const x of xs) {
      for (const dx of [-0.78, 0.78]) {
        pipe(gray, x + dx, 0.5 * (y + ceiling), z, 0.019, ceiling - y)
        for (const s of [-1, 1]) b(gun, x + dx, ceiling + 0.075, z + 0.14 * s, 0.081, 0.21, 0.053)
      }
      b(steel, x, y, z, 2.352, 0.172, 0.51)
      b(black, x, y - 0.087, z, 2.225, 0.043, 0.41)
      for (const dz of [-0.109, 0.109]) draw(light, 0xfff9dc, x, y - 0.122, z + dz, 2.127, 0.04, 0.118)
    }
  }
  host = pumpRoof
  for (const z of [-19, -9, 1, 10, 19]) {
    lights(
      pumps.flatMap((x) => [x - 3.11, x + 3.11]),
      z,
      18.55,
      20.097,
      -2.82,
      62.33,
    )
    b(white, 29.85, 21.78, z, 65.5, 0.09, 1.28)
  }
  host = gateRoof
  lights(gates, 14.81, 13.18, 14.866, -63, -4.33)
  b(gray, -33.75, 15.042, 14.81, 58.73, 0.31, 0.44)
  host = gate
  for (const x of gatePiers) cabinet(x, 9.007, 12.915, 1, '启闭机控制柜', true)
  b(signal, -33.75, 9.015, 15.45, 58.74, 0.013, 0.082)
  b(signal, -33.75, 9.015, 13.35, 58.74, 0.013, 0.082)
  for (const [i, x] of gates.entries()) {
    host = gateRoof
    b(gray, x, 12.56, 17.27, 3.31, 0.847, 0.117)
    for (const a of [-1, 1]) pipe(gray, x + a * 1.45, 14.012, 17.27, 0.024, 2.73)
    sign('0' + (i + 1) + '   工作闸门', x, 12.56, 17.2, 3.19, 0.764, -1)
    host = gate
    sign('0' + (i + 1) + '   工作闸门', x, 9.034, 15.033, 1.94, 0.31, -1, true)
    for (const dx of [-4.42, 4.42]) {
      b(signal, x + dx, 9.018, 16.584, 0.07, 0.021, 2.23)
      b(black, x + dx, 9.037, 16.58, 0.049, 0.021, 1.14)
    }
  }

  // 标牌在正反方向均有独立 UV，避免汉字镜像。按可独立移动的楼层合批。
  const map = new T.CanvasTexture(atlas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  const positions = new T.Float32BufferAttribute(vertices, 3)
  const coords = new T.Float32BufferAttribute(uvs, 2)
  const paint = new T.MeshBasicMaterial({ map })
  for (const [parent, index] of indices) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', positions)
    geo.setAttribute('uv', coords)
    geo.setIndex(index)
    parent.add(new T.Mesh(geo, paint))
  }
  for (const g of groups) {
    for (const [parent, items] of g.instances) {
      const mesh = new T.InstancedMesh(g.geo, g.mat, items.length)
      items.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(i, new T.Color(color))
      })
      mesh.receiveShadow = mesh.castShadow = g !== light
      parent.add(mesh)
    }
  }
  return Object.assign(hall, {
    splitPump(offset: number, roofOnly: boolean) {
      pump.position.y = roofOnly ? 0 : offset
      pumpRoof.position.y = offset
      return roofOnly ? [pumpRoof] : [pump, pumpRoof]
    },
    splitGate(offset: number, roofOnly: boolean) {
      gate.position.y = roofOnly ? 0 : offset
      gateRoof.position.y = offset
      return roofOnly ? [gateRoof] : [gate, gateRoof]
    },
  })
}
