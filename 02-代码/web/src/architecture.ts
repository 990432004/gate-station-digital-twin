import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

type Pt = [number, number]
type Mat = THREE.MeshStandardMaterial

/**
 * 澥浦主厂房与启闭机房。参照水保验收报告 p150–151 的建成航拍、
 * 立面照片复原。楼顶网格按玻璃采光带表现，分格与各层净高为估算。
 */
export function architecture(scene: THREE.Scene, m: Record<string, Mat>) {
  function layer(parent: THREE.Object3D, name: string) {
    const group = new THREE.Group()
    group.name = name
    parent.add(group)
    return group
  }
  // 屋面是本层的子组，整层拆分时自动跟随。工作门平台独立保留在剖视图中。
  const shell = layer(scene, '泵房与启闭机房 · 建筑围护')
  const pump = layer(shell, '泵房 · 厂房层')
  const pumpRoof = layer(pump, '泵房 · 屋盖')
  const gate = layer(shell, '启闭机房 · 卷扬层')
  const gateRoof = layer(gate, '启闭机房 · 屋盖')
  const supports = layer(scene, '工作门平台 · 承重构架')
  const platform = layer(scene, '工作门平台 · 卷扬层楼板')
  const batches = new Map<Mat, THREE.BufferGeometry[]>()
  let seed = 34689
  function random() {
    seed = (seed * 48271) % 2147483647
    return seed / 2147483647
  }
  const metal = (color: number, metalness = 0.36, roughness = 0.46) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness })
  const black = metal(0x19212a)
  const graphite = metal(0x39434c)
  const gray = metal(0x7e8789)
  const silver = metal(0xc7cdd0)
  const white = m.white
  const skylight = metal(0x36516a, 0.32, 0.2)
  const glow = new THREE.MeshStandardMaterial({ color: 0xefebe2, emissive: 0xfff5da, emissiveIntensity: 0.7 })
  function surface(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    paint(canvas.getContext('2d')!)
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    map.anisotropy = 8
    return map
  }
  // 局部竖向透光差与积灰
  const film = surface(512, 1024, (ctx) => {
    const streak = ctx.createLinearGradient(0, 0, 512, 16)
    streak.addColorStop(0, '#afafaf')
    streak.addColorStop(0.12, '#ffffff')
    streak.addColorStop(0.2, '#ededed')
    streak.addColorStop(0.96, '#eee')
    streak.addColorStop(1, '#afafaf')
    ctx.fillStyle = streak
    ctx.fillRect(0, 0, 512, 512)
    ctx.fillStyle = 'rgba(177,166,149,.052)'
    for (let k = 0; k < 115; k++) ctx.fillRect(random() * 512, 0, 1 + random() * 9, 15 + random() * 497)
    // 上层丝印在同一张贴图中采样，避免单独的透明面及远景镂空锯齿。
    ctx.fillStyle = '#aeb7bf'
    ctx.fillRect(0, 512, 512, 512)
    ctx.strokeStyle = '#e7edf0'
    ctx.lineWidth = 5
    for (let k = 0; k < 16; k++) {
      ctx.beginPath()
      ctx.moveTo(random() * 760 - 120, 512)
      ctx.lineTo(random() * 760 - 120, 1024)
      ctx.stroke()
    }
  })
  // 每栋楼的幕墙为一层朝外单面几何。DoubleSide 先绘制远侧内面，再绘制近侧外面，
  // 让透过玻璃可见的机械、河面仍参与正常深度测试，避免每格反复累积透明度。
  const tints = [0x486579, 0x405d70, 0x476578, 0x506e83, 0x425f76].map(c => new THREE.Color(c))
  const glazing = new THREE.MeshStandardMaterial({
    map: film, vertexColors: true, transparent: true, opacity: 0.38,
    roughness: 0.15, metalness: 0.35, envMap: scene.environment, envMapIntensity: 0.8,
    depthWrite: false, side: THREE.DoubleSide,
  })
  glazing.name = '蓝灰镀膜玻璃'
  glazing.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float cosine = abs(dot(normalize(vViewPosition), normal));
      float edge = pow(clamp(1.0 - cosine, 0.0, 1.0), 4.0);
      diffuseColor.a = mix(gl_FrontFacing ? opacity : 0.23, 0.86, edge);
      #include <opaque_fragment>
    `)
  }
  const panes: THREE.BufferGeometry[] = []
  function closeCurtainWall(parent: THREE.Group) {
    const wall = new THREE.Mesh(mergeGeometries(panes), glazing)
    wall.name = '透光幕墙'
    wall.renderOrder = 4
    parent.add(wall)
    panes.forEach(g => g.dispose())
    panes.length = 0
  }
  // 外层折带的平整铝板分缝、压边和粒状积尘。
  const clad = metal(0xf8f8f5, 0.11, 0.56)
  clad.map = surface(1024, 1024, (ctx) => {
    for (let a = 0; a < 4; a++)
      for (let b = 0; b < 4; b++) {
        const c = Math.floor(218 + 13 * random())
        const x = 256 * a,
          y = 256 * b
        ctx.fillStyle = 'rgb(' + c + ',' + (c + 1) + ',' + (c + 2) + ')'
        ctx.fillRect(x, y, 256, 256)
        ctx.fillStyle = '#656766'
        ctx.fillRect(x, y, 2, 256)
        ctx.fillRect(x, y, 256, 2)
        ctx.fillStyle = '#fff'
        ctx.fillRect(x + 2, y + 2, 1, 254)
        ctx.fillRect(x + 2, y + 2, 254, 1)
        for (let t = 0; t < 32; t++) {
          const s = random() * 252
          ctx.fillStyle = 'rgba(67,62,41,.025)'
          ctx.fillRect(x + s, y, 4, random() * 120)
        }
      }
    if (white.map?.image) {
      ctx.save()
      ctx.globalCompositeOperation = 'multiply'
      ctx.globalAlpha = 0.51
      ctx.drawImage(white.map.image, 0, 0, 1024, 1024)
      ctx.restore()
    }
    ctx.fillStyle = 'rgba(32,24,22,.065)'
    for (let i = 0; i < 19000; i++) ctx.fillRect(random() * 1024, random() * 1024, 1, 2)
  })
  const sign = new THREE.MeshStandardMaterial({
    map: surface(2048, 256, (ctx) => {
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = '900 225px "Noto Sans CJK SC", "Microsoft Yahei", sans-serif'
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = '#59160f'
        ctx.fillText('澥浦闸站'[i], 258 + 512 * i, 128)
        ctx.fillStyle = '#c93122'
        ctx.fillText('澥浦闸站'[i], 252 + 512 * i, 123)
      }
    }),
    alphaTest: 0.3,
    roughness: 0.4,
  })

  let facadeOffset = 0
  function add(mat: Mat, g: THREE.BufferGeometry) {
    if (facadeOffset) g.translate(0, 0, facadeOffset)
    if (!batches.has(mat)) batches.set(mat, [])
    batches.get(mat)!.push(g)
  }
  function box(mat: Mat, x: number, y: number, z: number, w: number, h: number, d: number, rz = 0) {
    const g = new THREE.BoxGeometry(w, h, d)
    const uv = g.getAttribute('uv')
    if (mat.map && mat !== sign) {
      const su = mat === clad ? 5.6 : 1
      const sv = mat === clad ? 4 : 1
      for (let i = 0; i < 24; i++) {
        uv.setXY(i, (uv.getX(i) * (i < 8 ? d : w)) / su, (uv.getY(i) * (i >= 8 && i < 16 ? d : h)) / sv)
      }
    }
    if (rz) g.rotateZ(rz)
    add(mat, g.translate(x, y, z))
  }
  // 平行于幕墙的任意折面，统一世界坐标 UV 保持排版沿斜梁连续。
  function profile(mat: Mat, points: Pt[], z: number, depth: number) {
    const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(...p)))
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelSize: 0.035,
      bevelThickness: 0.035,
      bevelSegments: 1,
    })
    const pos = g.getAttribute('position'),
      uv = g.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (pos.getX(i) + pos.getZ(i)) / 5.6, (pos.getY(i) + pos.getZ(i)) / 4)
    }
    add(mat, g.setIndex(Array.from({ length: pos.count }, (_, i) => i)).translate(0, 0, z - depth * 0.5))
  }
  function strip(mat: Mat, points: Pt[], z: number, h: number, d: number) {
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i - 1],
        [u, v] = points[i]
      box(mat, (x + u) / 2, (y + v) / 2, z, Math.hypot(u - x, v - y) + 0.05, h, d, Math.atan2(v - y, u - x))
    }
  }
  function facade(
    left: number,
    right: number,
    base: number,
    top: number,
    z: number,
    n: number,
    nRows: number,
    side = false,
    direction = Math.sign(z),
  ) {
    const step = (right - left) / n
    const h = (top - base) / nRows
    function part(mat: Mat, x: number, y: number, offset: number, w: number, height: number, d: number) {
      const along = z + direction * offset
      if (side) box(mat, along, y, x, d, height, w)
      else box(mat, x, y, along, w, height, d)
    }
    for (let j = 0; j < n; j++) {
      const x = left + (j + 0.5) * step
      const tone = Math.floor(random() * 4)
      for (let k = 0; k < nRows; k++) {
        const color = tints[tone + Math.round(random())]
        const pane = new THREE.PlaneGeometry(step, h)
        const y = base + h * (k + 0.5)
        const uv = pane.getAttribute('uv')
        const offset = !side && y > 16.5 ? 0.005 : 0.505
        for (let i = 0; i < 4; i++) uv.setY(i, offset + uv.getY(i) * 0.49)
        const colors = new THREE.Float32BufferAttribute(new Float32Array(12), 3)
        for (let i = 0; i < 4; i++) colors.setXYZ(i, color.r, color.g, color.b)
        pane.setAttribute('color', colors)
        pane.rotateY(side ? direction * Math.PI / 2 : direction < 0 ? Math.PI : 0)
        pane.translate(side ? z : x, y, side ? x : z)
        panes.push(pane)
      }
      part(black, x - step / 2, (top + base) / 2, 0.05, 0.084, top - base, 0.15)
      if (j % 3 === 0) {
        part(graphite, x - step / 2, (top + base) / 2, 0.14, 0.15, top - base, 0.28)
        part(gray, x - step / 2, (top + base) / 2, 0.29, 0.045, top - base, 0.025)
      }
    }
    for (let k = 0; k <= nRows; k++) {
      const y = base + h * k
      const big = k % 3 === 0 && k !== 0 && k !== nRows
      part(black, (left + right) / 2, y, 0.089, right - left, big ? 0.46 : 0.072, 0.12)
      if (big) part(graphite, (left + right) / 2, y, 0.163, right - left, 0.37, 0.045)
      part(gray, (left + right) / 2, y + (big ? 0.205 : 0.033), 0.16, right - left, 0.025, 0.024)
    }
    part(m.concrete, (left + right) / 2, base + 0.12, -0.015, right - left, 0.24, 0.45)
  }

  // 主厂房围护。正面下部透空，外包材折为连续三跨。
  facade(-3.1, 62.8, 3.93, 22.1, 24.15, 44, 10)
  facade(-3.1, 62.8, 4.7, 22.1, -23.42, 44, 10)
  facade(-23.45, 24.15, 3.93, 22.1, 62.8, 32, 10, true)
  facade(-23.45, 24.15, 3.93, 22.1, -3.1, 32, 10, true)
  closeCurtainWall(pump)
  for (const side of [1, -1]) {
    // 进水侧玻璃平面让开 z=23.5 的检修门电动葫芦。
    facadeOffset = side === 1 ? 0.73 : 0
    const z = side * 24.18
    const front = side === 1
    const y = front ? 3.93 : 4.7
    if (front) {
      // 航拍中正面两翼为倒梯形，白色折带折至中央入口上方。
      profile(
        clad,
        [
          [-3.7, y],
          [4.34, y],
          [-0.66, 20.92],
          [15.5, 20.92],
          [17, 21.95],
          [-3.7, 21.95],
        ],
        z,
        1.03,
      )
      profile(
        clad,
        [
          [55.36, y],
          [63.4, y],
          [63.4, 21.95],
          [42.7, 21.95],
          [44.2, 20.92],
          [60.36, 20.92],
        ],
        z,
        1.03,
      )
      profile(
        clad,
        [
          [11.2, y],
          [14.78, y],
          [21.36, 16.72],
          [17.94, 16.72],
        ],
        z,
        1.04,
      )
      profile(
        clad,
        [
          [44.92, y],
          [48.5, y],
          [41.76, 16.72],
          [38.34, 16.72],
        ],
        z,
        1.04,
      )
      profile(
        clad,
        [
          [14.36, 21.95],
          [18.55, 14.58],
          [41.15, 14.58],
          [45.34, 21.95],
          [41.91, 21.95],
          [38.96, 16.66],
          [20.74, 16.66],
          [17.79, 21.95],
        ],
        z,
        1.15,
      )
      strip(
        silver,
        [
          [4.72, y],
          [-0.15, 20.55],
          [14.64, 20.55],
          [16.93, 16.43],
          [10.78, y],
        ],
        23.96,
        0.155,
        0.16,
      )
      strip(
        silver,
        [
          [15.34, y],
          [20.7, 14.09],
          [39, 14.09],
          [44.36, y],
        ],
        23.96,
        0.18,
        0.16,
      )
      strip(
        silver,
        [
          [48.94, y],
          [42.68, 16.43],
          [45.06, 20.55],
          [59.86, 20.55],
          [54.98, y],
        ],
        23.96,
        0.155,
        0.16,
      )
      for (const [lo, hi] of [
        [4.73, 10.54],
        [15.6, 44.1],
        [49.15, 54.97],
      ]) {
        for (let x = lo + 2; x < hi; x += 3.05) {
          const top = lo === 15.6 ? Math.min(14.1, 4 + (x - 15.44) * 1.86, 4 + (44.25 - x) * 1.86) : 20.68
          box(graphite, x, (top + y) / 2, 23.64, 0.07, top - y, 0.42)
          for (let k = 0; k < top - y - 0.55; k += 0.7) box(gray, x, y + 0.37 + k, 23.83, 0.135, 0.19, 0.17)
        }
      }
    } else {
      profile(
        clad,
        [
          [-3.7, y],
          [1.6, y],
          [8.45, 17.95],
          [18.6, 17.95],
          [16.2, 21.9],
          [-3.7, 21.9],
        ],
        z,
        1.04,
      )
      profile(
        clad,
        [
          [9.5, y],
          [13.2, y],
          [19.5, 16.45],
          [17.45, 20.55],
        ],
        z,
        1,
      )
      profile(
        clad,
        [
          [46.5, y],
          [50.15, y],
          [42.1, 20.55],
          [40.15, 16.45],
        ],
        z,
        1,
      )
      profile(
        clad,
        [
          [58.1, y],
          [63.4, y],
          [63.4, 21.9],
          [43.5, 21.9],
          [41.1, 17.95],
          [51.3, 17.95],
        ],
        z,
        1.04,
      )
      profile(
        clad,
        [
          [14.2, 21.95],
          [17.65, 15.55],
          [42.05, 15.55],
          [45.5, 21.95],
          [42.15, 21.95],
          [39.85, 18.3],
          [19.85, 18.3],
          [17.55, 21.95],
        ],
        z,
        1.08,
      )
      strip(
        silver,
        [
          [1.9, y],
          [8.65, 17.7],
          [15.88, 17.7],
          [9.18, y],
        ],
        side * 23.96,
        0.16,
        0.16,
      )
      strip(
        silver,
        [
          [13.45, y],
          [19, 15.15],
          [40.58, 15.15],
          [46.22, y],
        ],
        side * 23.96,
        0.16,
        0.16,
      )
      strip(
        silver,
        [
          [50.5, y],
          [43.8, 17.7],
          [51, 17.7],
          [57.8, y],
        ],
        side * 23.96,
        0.16,
        0.16,
      )
    }
    box(sign, 29.85, front ? 15.62 : 16.9, side * 24.844, 14.9, front ? 1.72 : 1.95, 0.03)
    // 金属雨篷与双开门
    box(graphite, 29.85, y + 3.8, side * 23.84, 6.6, 0.4, 0.38)
    box(graphite, 29.85, y + 0.22, side * 23.84, 6.6, 0.44, 0.38)
    for (let i = 0; i <= 4; i++) box(graphite, 26.65 + i * 1.6, y + 1.93, side * 23.84, 0.13, 3.8, 0.38)
    for (let i = 0; i < 4; i++) {
      const x = 27.45 + i * 1.6
      box(silver, x, y + 1.87, side * 24.02, 1.56, 0.064, 0.09)
      box(gray, x + (i % 2 === 0 ? 0.56 : -0.56), y + 1.8, side * 24.16, 0.05, 1.1, 0.09)
    }
    box(graphite, 29.85, y + 4.1, side * 24.63, 8.9, 0.29, 2.8)
    box(silver, 29.85, y + 4.14, side * 26.04, 8.95, 0.14, 0.085)
    for (let i = 0; i < 4; i++) box(glow, 26.85 + i * 2, y + 3.94, side * 25.55, 0.6, 0.07, 0.1)
    for (const x of [-2.15, 61.85]) {
      box(graphite, x, y + 2.15, side * 24.76, 2.95, 4.3, 0.16)
      for (let i = 0; i < 18; i++) box(gray, x, y + 0.2 + i * 0.225, side * 24.9, 2.88, 0.082, 0.17)
    }
  }
  facadeOffset = 0
  // 两侧柱廊及通风百叶，右侧装卸入口。
  for (const x of [-2.98, 62.68]) {
    const s = Math.sign(x)
    for (const z of [-21.85, 22.58]) box(clad, x + s * 0.28, 13.02, z, 1.16, 18.16, 4.35)
    for (let i = 0; i < 8; i++) box(silver, x + s * 0.37, 13.28, -19.4 + 5.55 * i, 0.46, 18.65, 0.15)
    if (s === 1) {
      for (const z of [-13.9, -5.3, 3.3, 11.9]) {
        const bottom = z < -2.85 ? 4.7 : 3.93
        box(black, 63.13, bottom + 2.7, z, 0.53, 5.3, 6.5)
        for (let i = 0; i < 25; i++) box(graphite, 63.42, bottom + 0.18 + i * 0.19, z, 0.1, 0.15, 6.27)
        box(gray, 63.49, bottom + 5.48, z, 0.55, 0.42, 6.9)
        box(white, 63.34, bottom + 2.86, z + 3.72, 0.89, 5.7, 0.87)
      }
      box(gray, 64.6, 10.1, 0, 3.6, 0.36, 34.7)
      for (let k = 0; k < 5; k++) box(silver, 64.7, 10.36, -17.2 + k * 8.6, 3.35, 0.18, 0.22)
    }
  }
  // 柱和吊车梁支座留在厂房，横向屋架连同屋盖一起升起。
  const columnAxes = [-2.8, 10, 22.94, 36.76, 49.7, 62.3]
  for (const x of columnAxes) {
    for (const z of [-10, 20]) {
      const base = z < 0 ? 4.7 : 3.93
      const side = Math.sign(z)
      box(m.concrete, x, (base + 21.35) / 2, z + 1.55 * side, 0.84, 21.35 - base, 1.04)
      box(m.concrete, x, 12.53, z + 0.72 * side, 1.13, 0.6, 2.21)
      box(m.concrete, x, 12.05, z + 1.15 * side, 0.92, 0.41, 1.3)
    }
  }
  flush(pump)
  for (const x of [-2.98, 62.68]) {
    box(clad, x + Math.sign(x) * 0.21, 21.56, 0, x < 0 ? 1.1 : 1.44, 1.41, 50)
  }
  for (const x of columnAxes) {
    box(gray, x, 20.33, 0, 0.26, 0.44, 47.36)
    box(gray, x, 21.62, 0, 0.29, 0.26, 47.36)
  }

  // 屋面女儿墙、帽檐与采光顶。凸起网格、泛水与天沟均有实体截面。
  // 四边压顶在角部对接，女儿墙从基层顶面起算，避免面层重合。
  function parapet(cx: number, z: number, y: number, w: number, d: number) {
    box(white, cx, y - 0.39, z, w, 0.78, d)
    box(m.roof, cx, y + 0.012, z, w - 0.2, 0.07, d - 0.2)
    for (const s of [-1, 1]) {
      box(clad, cx, y + 0.275, z + (s * (d - 0.3)) / 2, w, 0.55, 0.3)
      box(clad, cx + (s * (w - 0.3)) / 2, y + 0.275, z, 0.3, 0.55, d - 0.6)
      box(silver, cx, y + 0.58, z + (s * (d - 0.3)) / 2, w + 0.13, 0.075, 0.44)
      box(silver, cx + (s * (w - 0.3)) / 2, y + 0.58, z, 0.44, 0.075, d - 0.74)
    }
  }
  // 两侧檐口在分缝处分别收边，单抬启闭机房时不穿插相邻泵房的屋檐。
  parapet(30.12, 0.38, 22.6, 67.56, 50.96)
  function lightwell(x: number, y: number, z: number, w: number, d: number, nx: number, nz: number) {
    box(white, x, y + 0.38, z, w + 0.7, 0.76, d + 0.7)
    box(black, x, y + 0.77, z, w, 0.16, d)
    for (let j = 0; j < nx; j++) {
      const q = x - w / 2 + ((j + 0.5) * w) / nx
      box(skylight, q, y + 0.86, z, w / nx - 0.08, 0.11, d)
      box(gray, q - w / (2 * nx), y + 0.95, z, 0.11, 0.18, d + 0.26)
      if (j % 4 === 0) box(silver, q - w / (2 * nx), y + 1, z, 0.23, 0.25, d + 0.5)
    }
    for (let j = 0; j <= nz; j++) {
      const t = z - d / 2 + (j * d) / nz
      box(j % 3 === 0 ? silver : gray, x, y + 0.97, t, w + 0.15, 0.1, j % 3 === 0 ? 0.16 : 0.07)
    }
    for (const s of [-1, 1]) {
      box(white, x + s * (w / 2 + 0.24), y + 0.81, z, 0.5, 0.7, d)
      box(white, x, y + 0.81, z + s * (d / 2 + 0.23), w + 1, 0.7, 0.46)
    }
  }
  lightwell(24.65, 22.65, 0, 31.2, 39.5, 20, 21)
  lightwell(56.6, 22.65, 0.2, 6.6, 24, 5, 13)
  for (const x of [6.75, 42.55, 51.35]) {
    for (const z of [-18, 18]) {
      box(white, x, 23.13, z, 2, 0.98, 3.5)
      box(gray, x, 23.67, z, 1.86, 0.12, 3.4)
      for (let k = 0; k < 12; k++) box(graphite, x, 23.75, z - 1.47 + k * 0.27, 1.64, 0.055, 0.14)
    }
  }
  for (const x of [4.6, 48.2]) {
    for (let k = 0; k < 2; k++) box(gray, x + k * 0.33, 22.94, 0, 0.17, 0.21, 44)
    for (let j = -21; j <= 21; j += 3) box(m.concrete, x + 0.16, 22.77, j, 0.89, 0.28, 0.28)
  }

  // 屋面检修通路与避雷带
  for (const x of [-3.51, 63.05]) {
    box(silver, x, 23.93, 0.38, 0.036, 0.036, 50.06)
    for (let z = -24.65; z < 26; z += 2.5) box(silver, x, 23.45, z, 0.04, 0.98, 0.04)
    for (const z of [-24.65, 25.38]) {
      box(gray, x, 24.48, z, 0.058, 2.6, 0.058)
      box(silver, x, 25.87, z, 0.031, 0.39, 0.031)
    }
  }
  for (const z of [-24.65, 25.38]) {
    box(silver, 29.77, 23.93, z, 66.56, 0.036, 0.036)
    for (let x = -2.85; x < 63; x += 2.37) box(silver, x, 23.44, z, 0.04, 0.98, 0.04)
  }
  for (const x of [45.23, 60.9]) {
    box(gray, x, 22.68, 0, 0.93, 0.084, 43)
    for (let j = 0; j < 43; j++) box(silver, x, 22.73, j - 21, 0.85, 0.052, 0.96)
  }

  flush(pumpRoof)

  // 6 孔启闭机房。下层敞开检修平台，上层玻璃与干挂板连续转折。
  facade(-63.17, -4.24, 9, 15.1, 19.97, 36, 4)
  facade(-63.17, -4.24, 9, 15.1, 12.48, 36, 4, false, -1)
  facade(12.48, 19.97, 9, 15.1, -63.17, 5, 4, true)
  facade(12.48, 19.97, 9, 15.1, -4.24, 5, 4, true, 1)
  closeCurtainWall(gate)
  for (const s of [-1, 1]) {
    const z = 16.24 + s * 4.15
    box(clad, -33.75, 9.2, z, 59.86, 0.69, 0.49)
    box(graphite, -33.75, 14.69, z, 59.85, 0.59, 0.43)
    for (let i = 0; i < 5; i++) box(silver, -33.75, 14.46 + i * 0.122, z + s * 0.29, 59.8, 0.052, 0.26)
    for (let j = 0; j <= 6; j++) {
      const x = [-63.05, -53.65, -43.7, -33.75, -23.8, -13.85, -4.5][j]
      box(clad, x, 11.6, z, 0.69, 6.2, 0.75)
      if (j % 2 === 0) {
        const dx = j === 0 || j === 2 ? 1 : -1
        profile(
          clad,
          [
            [x - 0.45, 8.91],
            [x + 0.59, 8.91],
            [x + dx * 3.27 + 0.59, 15.1],
            [x + dx * 3.27 - 0.45, 15.1],
          ],
          z,
          0.77,
        )
      }
    }
  }
  flush(gate)
  parapet(-33.9, 16.2, 15.63, 59.7, 9.05)
  for (const s of [-1, 1]) {
    box(clad, -33.9, 15.46, 16.24 + s * 4.15, 59.56, 0.81, 0.68)
  }
  for (let i = 0; i < 6; i++) {
    const x = [-58.4, -48.9, -38.5, -29, -18.6, -9.1][i]
    box(m.roof, x, 15.7, 16.2, 8.8, 0.11, 4.46)
    box(gray, x, 15.83, 16.2, 8.6, 0.24, 4.33)
    for (let t = 0; t < 8; t++) box(m.roof, x - 3.71 + t * 1.057, 15.975, 16.2, 0.97, 0.08, 4.05)
  }
  // 登屋面梯间
  box(clad, -60.64, 16.92, 16.23, 4.74, 3.32, 6.3)
  box(white, -60.64, 18.58, 16.23, 5.24, 0.22, 6.7)
  for (let k = 0; k < 3; k++) box(black, -62 + k * 1.31, 17.25, 19.42, 0.94, 0.86, 0.1)
  box(black, -58.24, 16.86, 16.23, 0.15, 2.42, 1.37)

  function flush(group: THREE.Group) {
    batches.forEach((geos, mat) => {
      const g = mergeGeometries(geos)
      const mesh = new THREE.Mesh(g, mat)
      mesh.castShadow = mat !== glow && mat !== sign
      mesh.receiveShadow = true
      group.add(mesh)
      geos.forEach((o) => o.dispose())
    })
    batches.clear()
  }
  flush(gateRoof)

  // 启闭机械支承结构在去除建筑围护时保留。每孔独立穿索槽。
  const supportAxes = [-63, -53.65, -43.7, -33.75, -23.8, -13.85, -4.5]
  for (const x of supportAxes) {
    for (const z of [13.54, 17.8]) {
      box(m.concrete, x, 6.55, z, 0.86, 3.8, 0.92)
      box(m.concrete, x, 5, z, 1.09, 0.68, 1.12)
      box(m.concrete, x, 8.175, z, 1.19, 0.61, 1.21)
    }
    box(m.concrete, x, 8.21, 15.55, 0.98, 0.58, 5.78)
  }
  flush(supports)
  for (const x of supportAxes) {
    box(m.concrete, x, 8.78, 16.6625, 1.13, 0.44, 0.875)
  }
  box(m.concrete, -33.75, 8.75, 14.25, 59.7, 0.5, 3.95)
  box(m.concrete, -33.75, 8.75, 17.785, 59.7, 0.5, 1.37)
  box(m.concrete, -33.75, 8.75, 19.985, 59.7, 0.5, 1.31)
  for (const x of [-58.4, -48.9, -38.5, -29, -18.6, -9.1]) {
    box(graphite, x, 8.53, 15.86, 8.63, 0.26, 0.34)
    box(graphite, x, 8.53, 17.43, 8.63, 0.26, 0.34)
    box(m.concrete, x, 8.78, 16.6625, 3.05, 0.44, 0.875)
  }
  // 平台底部电缆桥架、检修口照明
  box(graphite, -33.75, 8.36, 20.18, 59.3, 0.13, 0.36)
  for (const z of [20.08, 20.27]) box(gray, -33.75, 8.44, z, 59.35, 0.22, 0.04)
  for (let k = 0; k < 6; k++) {
    const x = [-58.4, -48.9, -38.5, -29, -18.6, -9.1][k]
    box(gray, x, 8.35, 19.71, 1.28, 0.26, 0.31)
    box(glow, x, 8.2, 19.71, 1.14, 0.075, 0.24)
    for (const side of [-1, 1]) {
      box(gray, x + 2.83 * side, 8.353, 20.18, 0.09, 0.31, 0.47)
      box(gray, x + 2.83 * side, 8.41, 19.628, 0.09, 0.17, 0.2)
    }
  }
  flush(platform)

  // 每帧传入相对初始标高的绝对偏移（米），重复调用或切换拆分面不会累计位移。
  function splitPump(offset: number, roofOnly: boolean) {
    pump.position.y = roofOnly ? 0 : offset
    pumpRoof.position.y = roofOnly ? offset : 0
    return [roofOnly ? pumpRoof : pump]
  }
  function splitGate(offset: number, roofOnly: boolean) {
    platform.position.y = gate.position.y = roofOnly ? 0 : offset
    gateRoof.position.y = roofOnly ? offset : 0
    return roofOnly ? [gateRoof] : [gate, platform]
  }
  return { shell, splitPump, splitGate }
}
