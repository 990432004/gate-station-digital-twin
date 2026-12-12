import * as T from 'three'

/**
 * Interpretive inspection gallery at the cut face. The real service corridor
 * is lower (-8.30 m). This elevated walkway is solely for the virtual tour.
 */
export function gallery(scene: T.Scene, m: any): T.Group {
  const root = new T.Group()
  root.name = '虚拟巡检步道 · 叶轮观察面'
  root.visible = false
  scene.add(root)
  const steel = 0x899598,
    navy = 0x163848,
    teal = 0x20787c,
    black = 0x243137,
    yellow = 0xe1a326
  const red = 0xb44834,
    offwhite = 0xd7dbd8,
    blue = 0x326890
  const half = Math.PI / 2
  const painted = new T.MeshStandardMaterial({ roughness: 0.56, metalness: 0.32 })
  const luminaire = new T.MeshBasicMaterial({ color: 0xe0f9ff, toneMapped: false })
  const glass = new T.MeshStandardMaterial({
    color: 0x89cddf,
    transparent: true,
    opacity: 0.052,
    depthWrite: false,
    metalness: 0.28,
    roughness: 0.2,
    side: T.DoubleSide,
  })
  const floor = m.metal.clone()
  floor.roughness = 0.84
  floor.metalness = 0.17
  const wet = m.wet.clone()
  wet.roughness = 0.63
  const cube = new T.BoxGeometry()
  const cylinder = new T.CylinderGeometry(1, 1, 1, 16)
  const wheel = new T.TorusGeometry(1, 0.066, 8, 28)
  type Batch = { geometry: T.BufferGeometry; material: T.Material; transforms: T.Matrix4[]; colors: number[] }
  const batches = new Map<string, Batch>()
  const transform = new T.Object3D()
  function emit(
    geometry: T.BufferGeometry,
    mat: T.Material,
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
    const key = geometry.uuid + mat.uuid
    let batch = batches.get(key)
    if (!batch) {
      batch = { geometry, material: mat, transforms: [], colors: [] }
      batches.set(key, batch)
    }
    transform.position.set(x, y, z)
    transform.scale.set(w, h, d)
    transform.rotation.set(rx, ry, rz)
    transform.updateMatrix()
    batch.transforms.push(transform.matrix.clone())
    batch.colors.push(c)
  }
  function box(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: T.Material = painted,
    rz = 0,
  ) {
    emit(cube, mat, c, x, y, z, w, h, d, 0, 0, rz)
  }
  function rod(
    c: number,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    axis: 'x' | 'y' | 'z' = 'y',
  ) {
    emit(cylinder, painted, c, x, y, z, r, h, r, axis === 'z' ? half : 0, 0, axis === 'x' ? half : 0)
  }
  // Preserve metre UVs independently of the slab thickness.
  const slabMeshes = new Map<string, T.BoxGeometry>()
  function slab(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: T.Material = m.concrete,
  ) {
    const key = [w, h, d].join('/')
    const shared = slabMeshes.get(key)
    if (shared) {
      emit(shared, mat, c, x, y, z, 1, 1, 1)
      return
    }
    const g = new T.BoxGeometry(w, h, d),
      { uv, normal } = g.attributes
    slabMeshes.set(key, g)
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * (normal.getX(i) ? d : w), uv.getY(i) * (normal.getY(i) ? d : h))
    }
    emit(g, mat, c, x, y, z, 1, 1, 1)
  }

  function plate(n: number, light: boolean) {
    const canvas = document.createElement('canvas')
    canvas.width = 768
    canvas.height = 344
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = light ? '#e5e9e4' : '#173f51'
    ctx.fillRect(0, 0, 768, 344)
    ctx.fillStyle = light ? '#183c4b' : '#e8f3f3'
    ctx.fillRect(25, 28, 718, 5)
    ctx.fillRect(25, 311, 718, 5)
    ctx.font = 'bold 166px Arial, sans-serif'
    ctx.fillText('0' + (n + 1), 34, 225)
    ctx.font = 'bold 62px sans-serif'
    ctx.fillText(light ? '叶轮检修区' : '竖井贯流泵', 277, 129)
    ctx.font = 'bold 39px Arial, sans-serif'
    ctx.fillText(light ? 'INSPECTION BAY' : '50 m³/s    1850 kW', 278, 203)
    ctx.fillStyle = light ? '#b74d30' : '#7acac7'
    ctx.fillRect(281, 248, 405, 14)
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    return new T.MeshBasicMaterial({ map })
  }
  // Continuous industrial passage with wainscot, cable trays and drains.
  slab(0xd4d4ce, 29.85, 0.19, 4.2, 62.6, 0.36, 18.9)
  slab(0xc3c3be, 29.85, -1.66, -5.14, 62.4, 3.45, 0.28)
  slab(0xd1c8b5, 29.85, -3.39, 13.47, 62.6, 6.82, 0.3)
  slab(0x88918e, 29.85, -3.475, -3.88, 62.5, 0.3, 2.25)
  slab(0x739b94, 29.85, -2.66, -4.978, 62.48, 1.36, 0.04)
  box(teal, 29.85, -1.94, -4.953, 62.48, 0.085, 0.036)
  box(black, 29.85, -3.17, -4.93, 62.48, 0.25, 0.066)
  for (const side of [-1, 1]) {
    const x = 29.85 + side * 31.04
    slab(0xc3c5bb, x, -1.68, -3.86, 0.2, 3.48, 2.32)
    box(navy, x - side * 0.13, -2.1, -3.76, 0.1, 2.4, 1.33)
    box(teal, x - side * 0.19, -2.12, -3.76, 0.04, 2.33, 1.22)
    box(black, x - side * 0.222, -1.62, -3.76, 0.04, 0.45, 0.78)
    box(steel, x - side * 0.26, -2.28, -3.76, 0.05, 0.045, 0.55)
  }
  for (let i = 0; i < 52; i++) {
    const x = -0.75 + i * 1.2
    box(i % 4 === 2 ? 0xb4b9b5 : 0xc3c9c8, x, -3.316, -3.87, 1.19, 0.032, 2.19, floor)
    box(0xb79347, x, -3.295, -2.97, 1.18, 0.011, 0.078)
    box(black, x, -3.296, -4.79, 1.18, 0.01, 0.138)
    for (let j = -6; j <= 6; j++) box(steel, x + j * 0.09, -3.287, -4.79, 0.031, 0.009, 0.14)
    for (const dz of [-0.72, 0.72]) rod(steel, x + 0.514, -3.294, -3.87 + dz, 0.021, 0.01)
  }
  const centers = [3.95, 16.15, 29.85, 43.55, 55.75]
  // Overhead services, distribution lines and fixed luminaire housings.
  for (const [y, z, r, c] of [
    [-0.45, -4.81, 0.084, red],
    [-0.7, -4.8, 0.11, blue],
    [-0.94, -4.81, 0.046, teal],
    [-1.12, -4.81, 0.047, steel],
  ]) {
    rod(c, 29.85, y, z, r, 62.3, 'x')
    for (let j = 0; j < 16; j++) {
      const x = 0.36 + j * 3.92
      rod(steel, x, y, z, r * 1.3, 0.092, 'x')
      box(black, x, y, -4.955, 0.067, 0.071, 0.1)
    }
  }
  for (const x of [10.05, 23, 36.7, 49.65]) {
    slab(0xa3b2b0, x, -1.2, -2.12, 2.6, 4.36, 1.18)
    box(navy, x, -1.57, -2.73, 1.95, 2.89, 0.061)
    for (let j = 0; j < 15; j++) box(steel, x, -2.41 + 0.078 * j, -2.79, 1.74, 0.031, 0.085)
    box(0x84cfb1, x, -0.91, -2.79, 1.15, 0.18, 0.072, luminaire)
    for (const k of [-1, 1]) {
      rod(red, x + k * 1.04, -1.69, -2.795, 0.074, 3.31)
      for (let j = 0; j < 4; j++) rod(steel, x + k * 1.04, -2.91 + j * 0.8, -2.795, 0.091, 0.062)
    }
  }
  for (const [i, x] of centers.entries()) {
    // Portal, sacrificial lining and glazed viewing section. The front plate
    // and cross bars stay outside the impeller's projected diameter.
    slab(0xbfcac5, x, -0.57, 0.16, 10.64, 1.14, 0.76)
    box(black, x, -1.1, -0.3, 5.55, 0.19, 0.29)
    box(steel, x, -1.22, -0.3, 3.65, 0.09, 0.33)
    box(0xffffff, x, -1.269, -0.3, 3.51, 0.035, 0.27, luminaire)
    box(0xffffff, x, -2.53, -2.8, 5.04, 1.48, 0.023, glass)
    for (const side of [-1, 1]) {
      const px = x + side * 2.76
      slab(0xc1c1ba, x + side * 3.84, -3.2, 0.21, 2.92, 6.4, 1.42)
      slab(0xa1a9a2, x + side * 3.84, -5.24, -0.51, 2.9, 2.09, 0.06, wet)
      box(navy, x + side * 2.404, -3.7, -0.573, 0.139, 5.25, 0.18)
      for (let j = 0; j < 13; j++) rod(steel, x + side * 2.404, -1.28 - j * 0.391, -0.69, 0.034, 0.057, 'z')
      box(teal, px, -2.51, -2.78, 0.127, 1.56, 0.135)
      box(steel, px, -3.23, -2.78, 0.23, 0.14, 0.25)
      box(teal, x + side * 2.55, -2.51, -2.78, 0.062, 1.56, 0.096)
      const label = new T.Mesh(new T.PlaneGeometry(1.23, 0.55), plate(i, side < 0))
      label.position.set(x + side * 3.22, -2.05, -0.627)
      label.rotation.y = Math.PI
      root.add(label)
      box(black, x + side * 3.22, -2.05, -0.565, 1.29, 0.61, 0.1)
      for (const [offset, c, r] of [
        [4.17, red, 0.083],
        [4.6, blue, 0.14],
      ]) {
        rod(c, x + side * offset, -3.15, -0.79, r, 6.3)
        for (let j = 0; j < 5; j++) rod(steel, x + side * offset, -0.85 - 1.19 * j, -0.79, r * 1.27, 0.074)
      }
      const vx = x + side * 4.6
      rod(steel, vx, -2.58, -1.01, 0.078, 0.44, 'z')
      emit(wheel, painted, red, vx, -2.58, -1.27, 0.25, 0.25, 0.25)
      for (let j = 0; j < 3; j++) box(red, vx, -2.58, -1.27, 0.51, 0.026, 0.025, painted, (j * Math.PI) / 3)
      const end = side < 0 ? [-1, 11.28, 24.23, 37.93, 50.88][i] : [8.83, 21.77, 35.47, 48.42, 60.75][i]
      const width = Math.abs(end - px)
      for (const y of [-2.21, -2.71, -3.14])
        rod(y === -2.21 ? yellow : steel, (end + px) / 2, y, -2.78, 0.034, width, 'x')
      for (let j = 1; j <= 3; j++) box(steel, px + ((end - px) * j) / 3, -2.75, -2.78, 0.056, 1.12, 0.056)
    }
    for (const z of [-3.96, 2.94, 6.7]) {
      box(black, x, -0.094, z, 3.13, 0.23, 0.33)
      box(0xffffff, x, -0.223, z, 3.01, 0.044, 0.28, luminaire)
    }
    const lamp = new T.PointLight(0xe4f5ff, 20, 9, 2)
    lamp.position.set(x, -1.54, -1.54)
    root.add(lamp)
    const sign = new T.Mesh(new T.PlaneGeometry(1.86, 0.83), plate(i, true))
    sign.position.set(x, -1.94, -4.86)
    root.add(sign)
    box(navy, x, -1.94, -4.908, 1.94, 0.91, 0.074)
  }
  const color = new T.Color()
  for (const { geometry, material, transforms, colors } of batches.values()) {
    const draw = new T.InstancedMesh(geometry, material, transforms.length)
    transforms.forEach((t, i) => {
      draw.setMatrixAt(i, t)
      draw.setColorAt(i, color.setHex(colors[i]))
    })
    draw.receiveShadow = draw.castShadow = material !== glass && material !== luminaire
    root.add(draw)
  }
  return root
}
