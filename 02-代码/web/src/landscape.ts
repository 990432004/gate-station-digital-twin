import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { State } from './model'

type Point = [number, number] // x,z
type M = T.MeshStandardMaterial

// Keep grass below the footpath and curbs even in distant oblique views.
const ground = 3.75

/** Local metric reconstruction from the as-built site plan. Beyond the two
 * riverbanks, land use, road levels and distant buildings are illustrative. */
export function landscape(scene: T.Group, m: any) {
  const trees: [number, number, number, number][] = []
  let seed = 6028
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const tree = (x: number, z: number, h: number) => trees.push([x, ground, z, h])
  const tint = (base: M, color: number) => {
    const mat = base.clone()
    mat.color.setHex(color)
    return mat
  }
  const paint = (color: number) => new T.MeshStandardMaterial({ color })
  const { concrete, white, metal, roof, glass, dark, asphalt, grass, stone } = m
  const line = paint(0xd5d2be),
    yellow = paint(0xe3b153),
    edge = tint(concrete, 0x979487)
  const paving = tint(white, 0xd9d6cb),
    pathway = tint(white, 0xe4d6bf)
  const tires = paint(0x15171b),
    autoGlass = paint(0x223343)
  autoGlass.metalness = 0.44
  autoGlass.roughness = 0.12
  const timber = paint(0x706353),
    tile = tint(roof, 0x984e3b)
  const blue = paint(0x436881),
    distant = paint(0x394449),
    lamp = paint(0xdedccd),
    red = paint(0x943425)
  // Keep transparent surfaces separate from opaque roof collectors and
  // metalwork. Closed pane geometry presents one front face per sightline.
  function glazing(color: number, opacity: number) {
    const pane = tint(glass, color)
    pane.transparent = true
    pane.opacity = opacity
    pane.depthWrite = false
    pane.roughness = 0.14
    pane.metalness = 0.28
    pane.envMapIntensity = 1.05
    return pane
  }
  const windowGlass = glazing(0x43718c, 0.49)
  const canopy = glazing(0x64889a, 0.37)
  const office = paint(0x777972)
  const ceiling = paint(0xa3a7a3)
  const luminaire = paint(0xd5d5c9)
  luminaire.emissive.setHex(0xfff3da)
  luminaire.emissiveIntensity = 0.82
  const root = new T.Group()
  root.name = '澥浦河岸与万弓塘河'
  scene.add(root)

  // Batch boxes by material. UVs are true dimensions on each face.
  const cube = new T.BoxGeometry()
  const instances = new Map<M, { p: number[]; n: number[]; u: number[]; i: number[] }>()
  const pos = new T.Vector3(),
    nor = new T.Vector3()
  function box(
    mat: M,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    angle = 0,
    roll = 0,
    pitch = 0,
    shearZ = 0,
  ) {
    let s = instances.get(mat)
    if (!s) {
      s = { p: [], n: [], u: [], i: [] }
      instances.set(mat, s)
    }
    const base = s.p.length / 3
    const rot = new T.Euler(pitch, angle, roll, 'YXZ')
    const q = new T.Quaternion().setFromEuler(rot)
    for (let j = 0; j < 24; j++) {
      pos.fromBufferAttribute(cube.attributes.position, j).multiply({ x: w, y: h, z: d }).applyQuaternion(q)
      nor.fromBufferAttribute(cube.attributes.normal, j).applyQuaternion(q)
      // A sheared panel has level end caps, so the inclined facade splits
      // exactly at the same elevation as the slab. Use the inverse transpose.
      if (shearZ) {
        pos.z += shearZ * pos.y
        nor.y -= shearZ * nor.z
        nor.normalize()
      }
      s.p.push(pos.x + x, pos.y + y, pos.z + z)
      s.n.push(nor.x, nor.y, nor.z)
      s.u.push(
        cube.attributes.uv.getX(j) * (j < 8 ? d : w),
        cube.attributes.uv.getY(j) * (j >= 8 && j < 16 ? d : h),
      )
    }
    for (let j = 0; j < 36; j++) s.i.push(base + cube.index!.getX(j))
  }
  function addGeo(geo: T.BufferGeometry, mat: M, shadows = false, parent: T.Object3D = root) {
    const obj = new T.Mesh(geo, mat)
    obj.castShadow = shadows && !mat.transparent
    obj.receiveShadow = true
    parent.add(obj)
    return obj
  }
  function flush(cast = true, parent = root) {
    instances.forEach(({ p, n, u, i }, mat) => {
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(p, 3))
      geo.setAttribute('normal', new T.Float32BufferAttribute(n, 3))
      geo.setAttribute('uv', new T.Float32BufferAttribute(u, 2))
      geo.setIndex(i)
      addGeo(geo, mat, cast, parent)
    })
    instances.clear()
  }
  function segment(mat: M, a: Point, b: Point, y: number, w: number, h: number, pad = 0) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1]
    box(mat, (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, w, h, Math.hypot(dx, dz) + pad, Math.atan2(dx, dz))
  }
  function curve(vertices: Point[], closed = false, count = 60): Point[] {
    const path = new T.CatmullRomCurve3(
      vertices.map(([x, z]) => new T.Vector3(x, 0, z)),
      closed,
    )
    return path
      .getPoints(count)
      .slice(0, closed ? count : count + 1)
      .map((v) => [v.x, v.z])
  }
  // Surface and curb triangulation. The inner lagoon is a true cut through the island.
  const surfaces = new Map<M, { p: number[]; u: number[]; i: number[] }>()
  function mesh(mat: M, p: number[], i: number[], u?: number[]) {
    let d = surfaces.get(mat)
    if (!d) {
      d = { p: [], u: [], i: [] }
      surfaces.set(mat, d)
    }
    const start = d.p.length / 3
    for (let k = 0; k < p.length; k += 3) {
      d.p.push(p[k], p[k + 1], p[k + 2])
      if (!u) d.u.push(p[k], p[k + 2])
    }
    if (u) d.u.push(...u)
    for (const n of i) d.i.push(start + n)
  }
  function flat(mat: M, line: Point[], y: number, holes: Point[][] = []) {
    const v = (ls: Point[]) => ls.map(([x, z]) => new T.Vector2(x, z))
    const triangles = T.ShapeUtils.triangulateShape(v(line), holes.map(v))
    mesh(
      mat,
      line.concat(...holes).flatMap(([x, z]) => [x, y, z]),
      triangles.flatMap(([a, b, c]) => [a, c, b]),
    )
  }
  function strip(mat: M, pts: Point[], y: number, width: number, offset = 0, closed = false) {
    const p: number[] = [],
      i: number[] = [],
      n = pts.length
    pts.forEach(([x, z], k) => {
      const a = pts[k === 0 ? (closed ? n - 1 : k) : k - 1],
        b = pts[k === n - 1 ? (closed ? 0 : k) : k + 1]
      const dist = Math.hypot(a[0] - b[0], a[1] - b[1])
      for (const r of [offset - width / 2, offset + width / 2])
        p.push(x + (r * (b[1] - a[1])) / dist, y, z - (r * (b[0] - a[0])) / dist)
      if (k || closed) {
        const j = ((k + n - 1) % n) * 2,
          l = k * 2
        i.push(j, l, j + 1, l, l + 1, j + 1)
      }
    })
    mesh(mat, p, i)
  }
  function bank(pts: Point[], loop = false) {
    let l = 0
    for (let i = 0; i < pts.length - (loop ? 0 : 1); i++) {
      const [x, z] = pts[i],
        [a, b] = pts[(i + 1) % pts.length]
      const L = Math.hypot(a - x, b - z)
      for (const [mat, top, bottom] of [
        [stone, 3.62, 1.93],
        [edge, 1.93, -1.5],
        [paving, 3.89, 3.62],
      ] as [M, number, number][]) {
        const q = [x, bottom, z, a, bottom, b, a, top, b, x, top, z]
        const uv = [l, bottom, l + L, bottom, l + L, top, l, top]
        mesh(mat, q, [0, 1, 2, 0, 2, 3], uv)
        mesh(mat, q, [2, 1, 0, 3, 2, 0], uv)
      }
      l += L
    }
    strip(paving, pts, 3.89, 0.5, 0, loop)
    for (const side of [-1, 1]) strip(edge, pts, 3.842, 0.2, side * 0.35, loop)
  }
  const walks: { pts: Point[]; width: number }[] = []
  function onPath(x: number, z: number) {
    return walks.some(({ pts, width }) =>
      pts.some(([a, b], i) => {
        if (!i) return false
        const [u, v] = pts[i - 1],
          dx = a - u,
          dz = b - v
        const f = Math.min(1, Math.max(0, ((x - u) * dx + (z - v) * dz) / (dx * dx + dz * dz)))
        return (x - u - dx * f) ** 2 + (z - v - dz * f) ** 2 < (width / 2 + 0.4) ** 2
      }),
    )
  }
  // Adjacent road and curb strips share boundaries, without an overlay.
  // Give crossings a stable priority independent of construction order.
  const footpath = 3.846, lane = 3.856, crossing = 3.868, bridge = 3.88
  function road(pts: Point[], width: number, mat = asphalt, level = lane) {
    walks.push({ pts, width })
    const curb = 0.17
    strip(mat, pts, level, width - 2 * curb)
    for (const side of [-1, 1]) strip(paving, pts, level, curb, side * (width - curb) / 2)
  }

  const left: Point[] = [
    [-63.6, -1500],
    [-63.6, 1500],
  ]
  flat(grass, [...left, [-1500, 1500], [-1500, -1500]], ground)
  bank(left)
  const island: Point[] = [
    [63.6, -138],
    [63.6, 137],
    ...curve(
      [
        [63.6, 138],
        [66, 174],
        [76, 195],
        [93, 207],
        [114, 208],
        [139, 194],
        [156, 173],
        [162.7, 137],
      ],
      false,
      48,
    ),
    ...curve(
      [
        [162.7, -138],
        [160, -157],
        [150, -180],
        [134, -198],
        [113, -206],
        [90, -208],
        [72, -198],
        [65, -173],
        [63.6, -139],
      ],
      false,
      45,
    ),
  ]
  const lagoon = curve(
    [
      [111, -58],
      [103, -84],
      [84, -108],
      [80, -134],
      [88, -150],
      [96, -146],
      [106, -174],
      [127, -180],
      [141, -161],
      [135, -127],
      [124, -113],
      [128, -93],
    ],
    true,
    92,
  )
  flat(grass, island, ground, [lagoon])
  bank(island, true)
  bank(lagoon, true)
  const outer: Point[] = [
    [63.6, 1500],
    [63.6, 334],
    ...curve(
      [
        [63.6, 332],
        [65, 288],
        [77, 257],
        [104, 247],
        [147, 237],
        [186, 202],
        [202.7, 128],
      ],
      false,
      46,
    ),
    [202.7, -219],
    [196, -245],
    [164, -253],
    [63.6, -253],
    [63.6, -1500],
  ]
  bank(outer)
  flat(grass, [...outer, [1500, -1500], [1500, 1500]], ground)
  // Bridge approach to the station and paved forecourts.
  road(
    [
      [-69, -1500],
      [-69, 1500],
    ],
    8.5,
  )
  road(
    [
      [-460, 18],
      [-64, 18],
    ],
    7.4,
    asphalt,
    crossing,
  )
  road(
    [
      [94, 21],
      [850, 21],
    ],
    7,
  )
  road(
    [
      [209, -257],
      [209, 146],
    ],
    5.7,
    asphalt,
    crossing,
  )
  box(concrete, 208, 0.42, -233, 6.2, 6.79, 43.6)
  road(
    [
      [63.6, 50.6],
      [94, 50.6],
    ],
    8,
  )
  road(
    curve([
      [92.5, 116],
      [92, 86],
      [92, 42],
      [92, 19],
      [92, -26],
      [88, -43],
      [74, -54],
      [70, -112],
      [71, -149],
    ]),
    8.8,
    asphalt,
    crossing,
  )
  flat(
    asphalt,
    [
      [88, 42],
      [86, 35],
      [85, 15],
      [87, 3],
      [94, -4],
      [99, 9],
      [111, 18],
      [111, 24],
      [102, 28],
      [97, 34],
      [95, 44],
    ],
    3.881,
  )
  const el: Point[] = Array.from({ length: 36 }, (_, i) => [
    90 + 2.8 * Math.cos((i * Math.PI) / 18),
    21 + 5 * Math.sin((i * Math.PI) / 18),
  ])
  strip(pathway, el, 3.92, 0.25, 0.125, true)
  flat(grass, el, 3.925)
  flat(
    paving,
    [
      [63.6, -41],
      [84, -41],
      [88, -28],
      [88, 30],
      [82, 38],
      [63.6, 38],
    ],
    3.897,
  )
  flat(
    paving,
    [
      [63.6, 44],
      [91, 44],
      [91, 107],
      [63.6, 107],
    ],
    3.897,
  )
  // Paving grid and granite stair nosings.
  for (let z = -36; z < 32; z += 4) segment(edge, [63.7, z], [85, z], 3.907, 0.04, 0.01)
  for (let x = 66; x <= 86; x += 4) segment(edge, [x, -35], [x, 31], 3.914, 0.04, 0.01)
  for (let j = 0; j < 4; j++) box(paving, 68 - j * 0.48, 3.94 + j * 0.15, 2, 9 - j * 0.96, 0.14, 39 - j * 0.5)
  // Perimeter paths, connecting bridges across the lagoon
  road(
    curve([
      [95, 64],
      [102, 90],
      [85, 132],
      [79, 166],
      [94, 191],
      [125, 192],
      [150, 167],
      [153, 115],
      [154, 82],
      [152, 56],
      [157, 28],
    ]),
    2.7,
    pathway,
  )
  road(
    curve([
      [154, 18],
      [151, -18],
      [153, -70],
      [150, -146],
      [143, -176],
      [114, -197],
      [88, -194],
      [77, -172],
      [70, -121],
      [70, -61],
      [80, -43],
      [95, -36],
    ]),
    3,
    pathway,
    footpath,
  )
  road(
    curve([
      [95, -11],
      [122, -23],
      [142, -52],
      [152, -57],
    ]),
    2.6,
    asphalt,
    bridge,
  )
  road(
    curve([
      [132, -39],
      [96, -61],
      [81, -88],
      [71, -90],
    ]),
    2.6,
    asphalt,
    3.892,
  )
  road(
    curve([
      [92, 110],
      [84, 116],
      [71, 123],
      [66, 144],
    ]),
    3,
    asphalt,
    bridge,
  )
  for (const z of [-144, -84]) {
    const c = z === -144 ? 110 : 116,
      len = z === -144 ? 79 : 71
    road(
      [
        [c - len / 2, z],
        [c + len / 2, z],
      ],
      2.8,
      pathway,
      bridge,
    )
    box(edge, c, 3.69, z, len, 0.31, 2.8)
    for (const s of [-1, 1]) {
      box(timber, c, 4.79, z + 1.3 * s, len, 0.1, 0.1)
      for (let x = c - len / 2; x < c + len / 2; x += 2.4) box(timber, x, 4.3, z + 1.3 * s, 0.09, 1, 0.08)
    }
  }
  for (let z = -218; z <= 215; z += 5) {
    if (Math.abs(z - 21) > 8 && Math.abs(z + 17) > 7) tree(-76 - rand() * 2, z + rand(), 4 + rand() * 5)
    if (z > -191 && z < 143 && Math.abs(z - 21) > 8) tree(205, z + rand(), 4 + rand() * 4)
    if (z < -68 || z > 110) tree(-65, z, 3 + rand() * 2.4)
  }
  for (let i = 0; i < 165; i++) {
    const x = 99 + rand() * 50,
      z = 38 + rand() * 135
    if ((z < 87 && x > 106 && x < 146) || (z > 86 && z < 141 && x > 109 && x < 138)) continue
    if ((x < 102 || x > 108) && x < 148) tree(x, z, 1.7 + rand() * 3.4)
  }
  for (let i = 0; i < 65; i++) {
    const x = 104 + rand() * 42,
      z = -4 - rand() * 49
    if (Math.abs(z + 16 + (x - 116) * 0.96) > 7 && Math.abs(z + 45 + (130 - x) * 0.67) > 4)
      tree(x, z, 1.6 + rand() * 4.3)
  }
  for (let z = -160; z < 152; z += 4.6) {
    if (z < -49 || z > 112) tree(75 + rand() * 3, z, 2.6 + rand() * 4)
    if (Math.abs(z - 21) > 8) tree(159, z, 2.9 + rand() * 2.6)
  }
  for (let z = -36; z < 38; z += 3.6) if (Math.abs(z - 21) > 8) tree(85, z, 2.2 + rand() * 0.9)

  function assembly(name: string) {
    const group = new T.Group()
    group.name = name
    root.add(group)
    return group
  }
  const levels = ['一层', '二层', '三层', '屋面'].map((name) => assembly('管理房 · ' + name))
  const wanRoof = assembly('万弓塘河新闸 · 屋面')
  // Absolute vertical offsets allow the caller to interrupt or reverse a tween.
  function splitManagement(floor: number, offset: number) {
    levels.forEach((group, i) => {
      group.position.y = i >= floor ? offset : 0
    })
    return levels.slice(floor)
  }
  function splitWan(offset: number) {
    wanRoof.position.y = offset
    return [wanRoof]
  }

  // Management centre. Three floor plates, ~2168 m² in total.
  // The stepped roofline, slanted white reveals and blue curtain wall follow photo 150.
  function management() {
    const glassShades = [0x43718c, 0x406981, 0x456777, 0x416c83].map((v) => glazing(v, 0.49))
    const top = (z: number) => (z < 70 ? 17.6 : z < 81 ? 17.6 - (z - 70) * 0.266 : 14.674)
    const sheet = (
      x: number,
      w: number,
      t: number,
      z1: number,
      h1: number,
      z2: number,
      h2: number,
      mat: M,
    ) => {
      box(
        mat,
        x,
        (h1 + h2) / 2,
        (z1 + z2) / 2,
        w,
        t,
        Math.hypot(h2 - h1, z2 - z1) + (mat === paving ? 0 : 0.05),
        0,
        0,
        Math.atan2(h1 - h2, z2 - z1),
      )
    }
    flush()
    // Slab, furnishings, partitions, window panels and exterior trims share
    // each floor transform. Ceiling and luminaires hang from the floor above.
    const cuts = [4.06, 7.06, 10.5, 13.94, 17.6]
    for (let i = 0; i < 4; i++) {
      const bottom = cuts[i], upper = cuts[i + 1], base = 4.34 + i * 3.44
      const roofLevel = i === 3
      if (i > 0) {
        box(ceiling, 74.5, bottom + 0.16, 79.23, 16.91, 0.32, 43.55)
        for (const side of [-1, 1]) {
          for (let bay = 0; bay < 8; bay++)
            box(luminaire, 74.5 + side * 5.24, bottom - 0.021, 59.91 + bay * 5.44, 0.29, 0.045, 1.61)
        }
      }
      if (!roofLevel) {
        if (i === 0) box(paving, 74.5, 3.99, 79.5, 18.8, 0.24, 44)
        box(white, 74.5, base - 0.26, 79.7, 17.3, 0.33, 42.5)
        box(edge, 74.5, base - 0.05, 79.23, 16.97, 0.1, 43.55)
        // Open central passage with offices either side. Furnishing layout is inferred.
        box(office, 74.5, base + 1.351, 57.29, 16.91, 2.702, 0.17)
        for (const side of [-1, 1]) {
          const center = 74.5 + side * 5.24
          for (let j = 0; j < 8; j++) {
            const z = 59.91 + j * 5.44
            if (j < 7) {
              box(office, center, base + 1.355, z + 2.68, 6.37, 2.71, 0.13)
              if (i || side < 0 || j !== 1) {
                box(ceiling, center - side * 3.11, base + 1.35, z - 0.04, 0.16, 2.7, 5.31)
                box(dark, center - side * 3.11, base + 1.04, z - 1.18, 0.22, 2.09, 0.94)
                box(metal, center - side * 3.11, base + 1.02, z - 0.86, 0.32, 0.045, 0.15)
                box(blue, center - side * 3.11, base + 1.69, z - 1.19, 0.26, 0.38, 0.69)
              }
            }
            if (!i && side > 0 && j === 1) {
              box(timber, 78.65, base + 0.51, z + 1.29, 2.24, 1.02, 0.79)
              box(paving, 78.65, base + 1.06, z + 1.29, 2.34, 0.1, 0.89)
              box(dark, 78.74, base + 1.27, z + 1.32, 0.49, 0.34, 0.08)
              continue
            }
            // Each floor has a shared meeting area at the fully glazed end.
            if (j === 7) {
              if (side < 0) {
                box(timber, 74.5, base + 0.74, z, 5.58, 0.075, 1.42)
                for (const end of [-1, 1]) {
                  box(office, 74.5 + 2.37 * end, base + 0.35, z, 0.11, 0.71, 1.23)
                  for (let seat = -2; seat <= 2; seat++) {
                    const sx = 74.5 + seat * 1.1
                    box(blue, sx, base + 0.71, z + end * 1.18, 0.5, 0.67, 0.1)
                    box(dark, sx, base + 0.42, z + end * 0.94, 0.54, 0.1, 0.51)
                    box(metal, sx, base + 0.19, z + end * 0.94, 0.16, 0.39, 0.16)
                  }
                }
              }
              continue
            }
            box(timber, center + side, base + 0.74, z, 0.9, 0.075, 2.16)
            for (const sign of [-1, 1]) box(office, center + side, base + 0.35, z + sign * 0.9, 0.76, 0.71, 0.09)
            box(dark, center + side * 1.24, base + 1.06, z, 0.11, 0.44, 0.77)
            box(dark, center + side * 0.78, base + 0.794, z, 0.17, 0.032, 0.48)
            box(metal, center + side * 1.24, base + 0.84, z, 0.06, 0.2, 0.12)
            box(blue, center + side * 0.12, base + 0.65, z, 0.14, 0.85, 0.54)
            box(dark, center + side * 0.39, base + 0.41, z, 0.52, 0.12, 0.58)
            box(metal, center + side * 0.39, base + 0.18, z, 0.11, 0.36, 0.11)
          }
        }
      }
      for (let n = 0; n < 32; n++) {
        const z = 57.8 + 1.36 * n
        const height = Math.min(upper, top(z)) - bottom
        for (const x of [65.99, 83.01]) {
          const mat = glassShades[(Math.min(i, 2) * 43 + n * 17 + Math.floor(n / 3)) % 4]
          box(mat, x, bottom + height / 2, z, 0.023, height - 0.036, 1.355)
          const mullion = n % 4 === 0
          box(mullion ? metal : dark, x, bottom + height / 2, z - 0.68,
            mullion ? 0.45 : 0.29, height - 0.024, mullion ? 0.12 : 0.065)
        }
      }
      const frontSlope = 5 / 13.54
      const frontMid = (bottom + upper) / 2
      const frontZ = 53 + (frontMid - 4.06) * frontSlope
      const rearTop = Math.min(upper, 14.96), rearMid = (bottom + rearTop) / 2
      const rearSlope = -2 / 10.62
      for (const x of [65.86, 83.14]) {
        if (i > 0) {
          box(dark, x, bottom + 0.35, 78.8, 0.2, 0.26, 43.7)
          box(metal, x, bottom + 0.24, 78.8, 0.28, 0.045, 43.64)
        }
        if (!roofLevel) {
          box(dark, x, upper - 0.66, 78.8, 0.22, 0.089, 43.6)
          box(dark, x < 74 ? 65.99 : 83.01, upper - 0.039, 78.91, 0.46, 0.07, 43.55)
        }
        box(white, x, frontMid, frontZ, 0.7, upper - bottom, 1.58, 0, 0, 0, frontSlope)
        box(white, x, rearMid, 103 + (rearMid - 4.06) * rearSlope,
          0.7, rearTop - bottom, 1.54, 0, 0, 0, rearSlope)
      }
      box(white, 74.5, frontMid, frontZ, 18.45, upper - bottom - 0.006, 1.38, 0, 0, 0, frontSlope)
      for (const side of [-1, 1]) {
        box(white, 74.5 + side * 7.425, rearMid, 101.25, 2.85, rearTop - bottom - 0.016, 0.6)
        // Side returns close the wedge between each angled edge and the curtain wall.
        if (!roofLevel) {
          const z0 = 53.67 + (bottom - 4.06) * frontSlope
          box(paving, 74.5 + side * 8.51, frontMid, (z0 + 57.12) / 2, 0.34, upper - bottom - 0.028, 57.12 - z0)
          box(paving, 74.5 + side * 8.51, rearMid, 101.03, 0.34, rearTop - bottom - 0.03, 0.74)
        }
      }
      box(dark, 74.5, bottom + 0.231, 101.25, 12, 0.39, 0.57)
      box(windowGlass, 74.5, rearMid, 101.64, 12, rearTop - bottom - 0.046, 0.025)
      for (let j = 0; j <= 8; j++) box(metal, 68.5 + j * 1.5, rearMid, 101.76, 0.075, rearTop - bottom - 0.032, 0.13)
      box(metal, 74.5, bottom + 0.32, 101.76, 12, 0.13, 0.095)
      if (!roofLevel) {
        box(dark, 74.5, upper - 0.041, 101.72, 12, 0.072, 0.22)
        flush(true, levels[i])
      }
    }
    for (const [za, zb] of [
      [58, 70],
      [70, 81],
      [81, 101],
    ]) {
      sheet(74.5, 18.42, 1.35, za, top(za), zb, top(zb), white)
      sheet(74.5, 16.97, 0.11, za, top(za) + 0.68, zb, top(zb) + 0.68, paving)
      for (let z = za + 2; z < zb; z += 2) box(edge, 74.5, top(z) + 0.747, z, 16.98, 0.014, 0.024)
    }
    for (let j = 0; j < 3; j++) {
      box(concrete, 74.5, 15.7, 86 + j * 3, 7.5, 0.49, 2.4)
      for (let c = 0; c < 4; c++) box(blue, 71.8 + c * 1.8, 16, 86 + j * 3, 1.7, 0.12, 2.22)
    }
    for (let j = 0; j < 4; j++) {
      box(concrete, 74, 18.6, 61.7 + j * 1.82, 10, 0.47, 1.51)
      for (let i = 0; i < 5; i++) box(glass, 70 + i * 2, 18.88, 61.7 + j * 1.82, 1.92, 0.12, 1.42)
    }
    flush(true, levels[3])
    // Breezeway from management entrance to pump station
    for (let j = 0; j <= 5; j++) {
      const z = 26.8 + j * 5.22
      for (const s of [-1, 1]) {
        box(white, 67.6 + s * 1.77, 5.9, z, 0.22, 4.05, 0.24, 0, s * 0.13)
        box(white, 67.6 + s * 1.42, 6.74, z, 0.18, 2.48, 0.2, 0, -s * 0.5)
      }
      box(metal, 67.6, 7.77, z, 5.7, 0.16, 0.26)
    }
    box(canopy, 67.6, 7.93, 39.9, 5.7, 0.04, 26.36)
    for (let j = 0; j < 5; j++) box(white, 64.8 + j * 1.4, 8.01, 39.9, 0.13, 0.22, 26.45)
    box(white, 85.3, 7.48, 63, 4.8, 0.24, 9.3)
    for (const z of [59, 66]) box(metal, 87, 5.7, z, 0.15, 3.52, 0.15)
    for (let i = 0; i <= 11; i++) box(line, 86, 3.913, 70 + i * 2.64, 4.8, 0.012, 0.08)
    for (const z of [57, 61, 62, 64, 65, 69]) box(metal, 83.43, 5.79, z, 0.17, 3.7, 0.078)
    box(metal, 83.44, 6.92, 63, 0.19, 0.12, 4)
    for (const z of [62.85, 63.15]) box(metal, 83.52, 5.53, z, 0.08, 0.87, 0.064)
    for (let i = 0; i < 3; i++) box(paving, 84.6 - i * 0.32, 3.95 + i * 0.11, 63, 2.58 - i * 0.64, 0.118, 5.1 - i * 0.05)
    for (let z = 72; z < 101; z += 7.85) box(metal, 83.52, 4.29, z, 0.1, 0.16, 0.54)
  }
  management()

  const chassis = new RoundedBoxGeometry(4.55, 0.69, 1.86, 2, 0.15)
  const cabin = new RoundedBoxGeometry(2.95, 0.79, 1.76, 2, 0.21)
  for (let i = 0; i < cabin.attributes.position.count; i++) {
    const x = cabin.attributes.position.getX(i),
      y = cabin.attributes.position.getY(i)
    cabin.attributes.position.setX(i, x * (1 - 0.38 * y))
    cabin.attributes.position.setZ(i, cabin.attributes.position.getZ(i) * (1 - 0.11 * y))
  }
  cabin.computeVertexNormals()
  const wheel = new T.CylinderGeometry(0.328, 0.328, 0.22, 20).rotateX(Math.PI / 2)
  const hub = new T.CylinderGeometry(0.194, 0.194, 0.23, 16).rotateX(Math.PI / 2)
  function car(x: number, z: number, mat: M, alongZ = false, y = 3.928) {
    const part = (a: M, dx: number, h: number, dz: number, w: number, H: number, d: number, roll = 0) => {
      box(a, x + (alongZ ? -dz : dx), y + h, z + (alongZ ? dx : dz), w, H, d, alongZ ? -Math.PI / 2 : 0, roll)
    }
    const model = (geo: T.BufferGeometry, a: M, dx: number, h: number, dz: number) => {
      let s = instances.get(a)
      if (!s) {
        s = { p: [], n: [], u: [], i: [] }
        instances.set(a, s)
      }
      const b = s.p.length / 3
      const { position, normal, uv } = geo.attributes
      for (let i = 0; i < position.count; i++) {
        const px = dx + position.getX(i),
          pz = dz + position.getZ(i)
        const nx = normal.getX(i),
          nz = normal.getZ(i)
        s.p.push(x + (alongZ ? -pz : px), y + h + position.getY(i), z + (alongZ ? px : pz))
        s.n.push(alongZ ? -nz : nx, normal.getY(i), alongZ ? nx : nz)
        s.u.push(uv.getX(i), uv.getY(i))
      }
      if (geo.index) {
        for (let i = 0; i < geo.index.count; i++) s.i.push(b + geo.index.getX(i))
      } else for (let i = 0; i < position.count; i++) s.i.push(b + i)
    }
    model(chassis, mat, 0, 0.586, 0)
    model(cabin, autoGlass, 0.19, 1.075, 0)
    part(mat, 0.17, 1.46, 0, 2.16, 0.055, 1.49)
    part(blue, 2.28, 0.63, 0, 0.05, 0.15, 0.46)
    part(tires, -2.27, 0.498, 0, 0.052, 0.185, 0.87)
    for (const s of [-1, 1]) {
      part(mat, 0.15, 1.08, s * 0.872, 0.077, 0.58, 0.056)
      part(mat, -1.04, 1.036, s * 0.969, 0.18, 0.101, 0.218)
      part(lamp, -2.255, 0.69, s * 0.625, 0.064, 0.162, 0.472)
      part(red, 2.26, 0.69, s * 0.625, 0.067, 0.167, 0.478)
      for (const j of [-1, 1]) {
        model(wheel, tires, 1.46 * s, 0.326, 0.877 * j)
        model(hub, metal, 1.46 * s, 0.326, 0.88 * j)
      }
    }
  }
  car(86, 71.33, line)
  car(86, 76.6, dark)
  car(86, 79.25, blue)
  car(86, 92.44, white)
  car(81, -19.5, line, true)
  car(81, -24.82, blue, true)
  function light(x: number, z: number, dir = 1) {
    box(dark, x, 4.19, z, 0.26, 0.72, 0.24)
    box(metal, x, 6.73, z, 0.104, 5.78, 0.104)
    box(metal, x + dir * 0.55, 9.55, z, 1.23, 0.068, 0.08, 0, dir * 0.19)
    box(dark, x + dir * 1.23, 9.65, z, 0.76, 0.11, 0.28)
    box(lamp, x + dir * 1.23, 9.59, z, 0.68, 0.06, 0.243)
  }
  for (let z = -38; z < 120; z += 22) if (z !== 28) light(97, z, -1)
  for (let x = 110; x < 380; x += 24) light(x, 25)
  for (let z = -310; z <= 320; z += 27) light(-73.2, z)
  for (let z = -280; z < 280; z += 8) {
    if (Math.abs(z - 18) < 6 || Math.abs(z + 258) < 7 || Math.abs(z - 274) < 15) continue
    box(line, -69, lane + 0.009, z, 0.12, 0.01, 4.7)
  }
  for (let x = 106; x < 420; x += 7) box(yellow, x, 3.89, 21, 3.8, 0.013, 0.11)
  car(-69 + 1.9, -23, blue, true)
  car(-71.2, 97, line, true)
  // Tile-faced dock wall, tubular rail with one removable section at each bridge.
  function rail(a: Point, b: Point, y = 3.89) {
    const n = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 2.4)
    for (const h of [0.24, 0.62, 1.07]) segment(metal, a, b, y + h, 0.058, 0.062)
    segment(edge, a, b, y + 0.09, 0.26, 0.22)
    for (let i = 0; i <= n; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / n,
        z = a[1] + ((b[1] - a[1]) * i) / n
      box(metal, x, y + 0.56, z, 0.078, 1.08, 0.078)
      box(concrete, x, y + 0.21, z, 0.17, 0.16, 0.17)
    }
  }
  for (const x of [-63.9, 63.9]) {
    rail([x, -130], [x, x < 0 ? 11 : -26])
    rail([x, x < 0 ? 26 : 56], [x, 131])
  }
  // Access bridges, culvert piers and framed auxiliary gate houses
  const wan: T.Group[] = [],
    lan: T.Group[] = []
  const gateMat = tint(metal, 0x407575)
  function leaf(x: number, z: number, w: number, height: number, flap: boolean) {
    const group = new T.Group()
    root.add(group)
    group.position.set(x, -1.87, z)
    if (flap) {
      group.rotation.order = 'YXZ'
      group.rotation.y = Math.PI / 2
    }
    const body = addGeo(new T.BoxGeometry(w, height, 0.24), gateMat, true, group)
    body.position.y = height / 2
    for (const sign of [-1, 1]) {
      const beam = addGeo(new T.BoxGeometry(0.32, height, 0.55), metal, true, group)
      beam.position.set(sign * (w / 2 - 0.45), height / 2, 0)
    }
    // Welded horizontal stiffeners follow the leaf through its entire stroke.
    const ribs = new T.InstancedMesh(new T.BoxGeometry(w - 0.14, 0.118, 0.41), gateMat, 6)
    for (let j = 0; j < 6; j++)
      ribs.setMatrixAt(j, new T.Matrix4().makeTranslation(0, 0.12 + (j * (height - 0.24)) / 5, 0))
    group.add(ribs)
    if (flap) lan.push(group)
    else wan.push(group)
  }
  // Inferred twin-drum windlass for each 6 m bay. The two outgoing ropes
  // leave the drum tangentially at the centre line of the gate slot.
  const drumY = 8.71, gateZ = 13.05, pitchRadius = 0.33, ropeSpan = 1.74
  const hoists: { shaft: T.Mesh; ropes: T.Mesh[] }[] = []
  const satin = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.39, metalness: 0.48 })
  const cableSteel = new T.MeshStandardMaterial({ color: 0x444b50, roughness: 0.62, metalness: 0.5 })
  const cableGeo = new T.CylinderGeometry(0.024, 0.024, 1, 12).translate(0, -0.5, 0)
  // Both the static motor and its moving shaft are shared between bays;
  // combine the flanges, coiled cable, inspection marks and fasteners once.
  function hoistParts(rotating: boolean) {
    const parts: T.BufferGeometry[] = []
    function piece(geo: T.BufferGeometry, x: number, y: number, z: number, color: number) {
      const rgb = new T.Color(color)
      const values = new Float32Array(3 * geo.attributes.position.count)
      for (let k = 0; k < values.length; k += 3) rgb.toArray(values, k)
      geo.setAttribute('color', new T.BufferAttribute(values, 3))
      parts.push(geo.translate(x, y, z))
    }
    function shaft(x: number, radius: number, length: number, color: number) {
      piece(new T.CylinderGeometry(radius, radius, length, 40).rotateZ(-Math.PI / 2), x, 0, 0, color)
    }
    const enamel = 0x397077, iron = 0x586269, rim = 0xc99239
    if (rotating) {
      shaft(0, 0.092, 5.46, iron)
      for (const side of [-1, 1]) {
        const x = side * ropeSpan
        shaft(x, 0.304, 1.26, iron)
        for (let j = -11; j <= 11; j++) {
          const winding = new T.TorusGeometry(pitchRadius, 0.0245, 6, 36).rotateY(Math.PI / 2)
          piece(winding, x + j * 0.051, 0, 0, j % 2 ? 0x858e91 : 0x717a7f)
        }
        for (const end of [-1, 1]) {
          const face = x + end * 0.63
          shaft(face, 0.454, 0.072, enamel)
          shaft(face + end * 0.047, 0.17, 0.072, iron)
          // Contrast bands on both drum lips make rotation legible even
          // through the tinted curtain wall.
          for (const a of [0.7, 0.7 + Math.PI])
            piece(new T.BoxGeometry(0.083, 0.19, 0.045).rotateX(a),
              face, -Math.sin(a) * 0.442, Math.cos(a) * 0.442, 0xf8bb39)
          for (let j = 0; j < 8; j++) {
            const angle = j * Math.PI / 4
            const bolt = new T.CylinderGeometry(0.023, 0.023, 0.035, 6).rotateZ(Math.PI / 2)
            piece(bolt, face + end * 0.046, Math.sin(angle) * 0.24, Math.cos(angle) * 0.24, 0xc0c3bd)
          }
        }
        shaft(side * 0.56, 0.157, 0.24, rim)
      }
    } else {
      // Motor, finned housing and coupling on the dry side of the deck.
      shaft(0, 0.238, 0.98, enamel)
      for (let j = 0; j < 16; j++) {
        const a = j * Math.PI / 8
        piece(new T.BoxGeometry(0.69, 0.065, 0.026).rotateX(a),
          0, Math.cos(a) * 0.25, Math.sin(a) * 0.25, 0x528b8b)
      }
      shaft(-0.49, 0.257, 0.17, iron)
      shaft(0.47, 0.253, 0.093, iron)
      shaft(0.64, 0.117, 0.3, rim)
      piece(new T.BoxGeometry(0.28, 0.15, 0.24), -0.11, 0.293, 0, enamel)
    }
    const result = mergeGeometries(parts)
    for (const part of parts) part.dispose()
    return result
  }
  const shaftGeo = hoistParts(true), motorGeo = hoistParts(false)
  function windlass(x: number, bay: number) {
    const shaft = addGeo(shaftGeo, satin, true)
    shaft.name = '万弓塘河 · ' + (bay + 1) + ' 号卷扬轴'
    shaft.position.set(x, drumY, gateZ - pitchRadius)
    const motor = addGeo(motorGeo, satin, true)
    motor.position.set(x - 0.37, 8.39, 11.56)
    box(dark, x, 8.044, 11.58, 2.2, 0.16, 0.93)
    box(gateMat, x + 0.53, 8.424, 11.99, 0.41, 0.62, 1.32)
    box(gateMat, x, 8.59, 12.55, 0.8, 0.73, 0.75)
    box(metal, x, 8.985, 12.55, 0.87, 0.075, 0.79)
    const ropes: T.Mesh[] = []
    for (const sign of [-1, 1]) {
      for (const dx of [0.85, 2.598]) {
        const bx = x + sign * dx
        box(dark, bx, 8.09, 12.98, 0.36, 0.24, 1.72)
        box(gateMat, bx, 8.473, 12.72, 0.23, 0.56, 0.44)
        box(metal, bx, 8.771, 12.72, 0.28, 0.091, 0.46)
        for (const dz of [-0.46, 0.91]) box(metal, bx, 8.241, 12.72 + dz, 0.086, 0.068, 0.086)
      }
      const rope = addGeo(cableGeo, cableSteel)
      rope.name = '万弓塘河 · ' + (bay + 1) + ' 号钢丝绳'
      rope.position.set(x + sign * ropeSpan, drumY, gateZ)
      ropes.push(rope)
      const eye = addGeo(new T.BoxGeometry(0.17, 0.19, 0.16), metal, true, wan[bay])
      eye.position.set(sign * ropeSpan, 5.412, 0)
    }
    hoists.push({ shaft, ropes })
  }
  // 万弓塘河 4×6m. The service road follows the bridge on the upstream side.
  box(concrete, 182.7, 3.45, 20.9, 41.6, 0.69, 7.5)
  for (const side of [-1, 1]) {
    box(stone, 182.7 + side * 17.6, 0.49, 14, 5.1, 6.59, 15)
    box(paving, 182.7 + side * 17.6, 3.79, 11.9, 5.2, 0.18, 10.9)
    rail([182.7 + side * 19.74, 6.8], [182.7 + side * 15.1, 6.8])
    segment(concrete, [182.7 + side * 15.37, 6.8], [182.7 + side * 20, -1.8], 0.27, 0.88, 6.8)
    segment(paving, [182.7 + side * 15.37, 6.8], [182.7 + side * 20, -1.8], 3.74, 0.92, 0.19)
  }
  rail([167.2, 7.2], [198.18, 7.2])
  for (const z of [17.39, 24.6]) rail([162.5, z], [202.8, z])
  for (const x of [167.95, 175.2, 182.7, 190.2, 197.45]) {
    const w = x === 167.95 || x === 197.45 ? 1 : 1.5
    box(concrete, x, 0.26, 14, w, 7.17, 14)
    box(white, x, 6.78, 12.87, 0.77, 6.22, 7.97)
    box(dark, x, 4.1, 12.87, 0.85, 0.67, 8.22)
  }
  for (let k = 0; k < 4; k++) {
    const x = 171.45 + 7.5 * k
    leaf(x, 13.05, 6.1, 5.36, false)
    // Overhead supports and the interior gallery remain visible between bays.
    // Leave the gate shaft open through the gallery, including at full stroke.
    box(office, x, 7.86, 10.9825, 7.12, 0.22, 3.295)
    box(office, x, 7.86, 14.8775, 7.12, 0.22, 2.815)
    for (const sign of [-1, 1]) {
      box(office, x + sign * 3.36, 7.86, gateZ, 0.4, 0.22, 0.84)
      box(yellow, x, 7.979, gateZ + sign * 0.49, 6.3, 0.021, 0.1)
    }
    windlass(x, k)
    for (const edgeZ of [9.47, 16.15]) {
      for (const h of [8.4, 8.92]) box(metal, x, h, edgeZ, 7.1, 0.051, 0.062)
      for (let j = -2; j <= 2; j++) box(metal, x + j * 1.57, 8.445, edgeZ, 0.061, 1.01, 0.057)
    }
    for (const side of [-1, 1]) {
      box(metal, x + side * 2.54, 7.06, 14.1, 0.17, 5.1, 0.26)
      box(gateMat, x + side * 1.98, 5.54, 11.65, 1.01, 1.92, 1.23)
      box(dark, x + side * 1.98, 5.99, 12.28, 0.53, 0.32, 0.05)
    }
    for (const z of [9.06, 16.72]) {
      box(windowGlass, x, 7.21, z, 6.84, 5.2, 0.025)
      for (const y of [6.27, 9.07]) box(metal, x, y, z, 6.84, 0.071, 0.33)
      for (let j = -2; j <= 2; j++) box(metal, x + j * 1.44, 7.21, z, 0.07, 5.24, 0.38)
      box(white, x, 7.22, z, 7.5, 0.39, 0.48)
    }
  }
  box(white, 182.7, 4.16, 10.655, 30.66, 0.75, 3.95)
  box(white, 182.7, 4.16, 15.285, 30.66, 0.75, 3.63)
  for (const x of [167.95, 175.2, 182.7, 190.2, 197.45]) box(edge, x, 4.16, gateZ, 0.82, 0.73, 0.84)
  for (const x of [167.43, 197.98]) {
    box(white, x, 7.06, 12.89, 0.22, 5.88, 8.16)
    box(dark, x, 6.3, 12.89, 0.24, 4.17, 3.24)
    for (let j = 0; j < 15; j++) box(metal, x, 4.51 + j * 0.26, 12.89, 0.32, 0.08, 3.27)
  }
  for (const z of [9, 16.8]) {
    for (const x of [175.2, 182.7, 190.2]) box(metal, x, 6.9, z + (z < 10 ? -0.19 : 0.19), 0.09, 5.54, 0.11)
  }
  flush()
  box(white, 182.7, 10.05, 12.89, 31, 0.81, 8.42)
  box(paving, 182.7, 10.48, 12.89, 30, 0.08, 7.38)
  for (let k = 0; k < 4; k++) box(luminaire, 171.45 + 7.5 * k, 9.6, 12.81, 2.11, 0.11, 0.31)
  // Roof lightning conductors, parapet scuppers and the entrance lintel.
  for (const z of [9, 16.8]) {
    box(metal, 182.7, 10.71, z, 30.26, 0.033, 0.038)
    for (let x = 167.7; x < 198; x += 2.5) box(metal, x, 10.54, z, 0.032, 0.36, 0.032)
    for (const x of [167.85, 197.55]) box(metal, x, 11.06, z, 0.048, 1.46, 0.048)
  }
  flush(true, wanRoof)
  if (typeof document !== 'undefined') {
    const plaque = document.createElement('canvas')
    plaque.width = 1024
    plaque.height = 96
    const ctx = plaque.getContext('2d')!
    ctx.fillStyle = '#8a241a'
    ctx.font = 'bold 80px "Microsoft YaHei","Noto Sans CJK SC",sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ;[...'万弓塘河新闸'].forEach((v, i) => ctx.fillText(v, 112 + i * 160, 50))
    const texture = new T.CanvasTexture(plaque)
    texture.colorSpace = T.SRGBColorSpace
    const label = new T.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false })
    for (const sign of [-1, 1]) {
      const obj = new T.Mesh(new T.PlaneGeometry(8.38, 0.76), label)
      if (sign < 0) obj.rotation.y = Math.PI
      obj.position.set(182.7, 10.05, 12.89 + sign * 4.252)
      wanRoof.add(obj)
    }
  }
  // 岚山排水闸 3×5m. Hinged leaves rotate about their sills.
  for (const z of [-226.5, -220.25, -213.75, -207.5]) box(concrete, 94, 0.31, z, 19, 7.05, 1.5)
  for (let j = 0; j < 3; j++) leaf(95, -223.5 + j * 6.5, 5.03, 5.41, true)
  // Solid guide wall closes the bank side above the three spans.
  box(stone, 94, 0.146, -239.93, 18.94, 7.16, 26.46)
  box(grass, 94, 3.691, -239.93, 18.9, 0.273, 26.45)
  box(concrete, 89, 3.423, -230, 5.37, 0.73, 52)
  for (const z of [-223.5, -217, -210.5]) {
    for (const side of [-1, 1]) {
      box(metal, 95, 0.49, z + 2.57 * side, 0.51, 5.48, 0.2)
      box(yellow, 95, 3.56, z + 2.73 * side, 0.54, 0.83, 0.26)
    }
  }
  for (const z of [-226.5, -220.25, -213.75, -207.5]) {
    box(paving, 97.51, 3.827, z, 12.14, 0.14, 1.54)
    rail([91.77, z], [103.5, z])
  }
  rail([103.29, -253], [103.29, -226.8])
  for (let z = -249; z < -231; z += 3.6) tree(99, z, 3.5 + rand() * 2)
  road(
    [
      [89, -258],
      [89, -193],
    ],
    4.96,
    asphalt,
    crossing,
  )
  for (const x of [86.42, 91.58]) rail([x, -250], [x, -205])

  // 息云桥 9×16 m, plus the local road crossing at the east end.
  for (const [z, w, count] of [
    [274, 24, 9],
    [-258, 8, 10],
  ]) {
    const span = count * 16
    road(
      [
        [-690, z],
        [740, z],
      ],
      w,
      asphalt,
      bridge,
    )
    box(concrete, 0, 3.39, z, span, 0.9, w)
    for (let i = 1; i < count; i++) {
      const x = -span / 2 + i * 16
      for (const s of [-1, 1]) box(edge, x, 0.77, z + s * w * 0.29, 1.38, 5.07, 1.59)
      box(concrete, x, 2.81, z, 2, 0.59, w - 0.7)
    }
    for (const s of [-1, 1]) rail([-span / 2, z + s * (w / 2 - 0.26)], [span / 2, z + s * (w / 2 - 0.26)])
    for (let i = -200; i < 200; i += 8) {
      box(line, i, bridge + 0.01, z, 4.42, 0.01, 0.14)
      if (w > 10) for (const side of [-1, 1]) box(line, i, bridge + 0.01, z + side * 5, 4.42, 0.01, 0.14)
    }
    for (let i = 0; i < 7; i++)
      car(-93 + 28 * i + rand() * 15, z + (i % 2 ? -2.17 : 2.17), [white, blue, dark, line][i % 4])
  }
  flush()

  // Agricultural parcels. Furrows use a single mesh and a filtered texture,
  // not one draw call per crop row.
  const plots = [0xfeecb6, 0x97c88e, 0xabfeb7, 0xbafaa6, 0xfdd796, 0x99cb91]
  const furrowMaterial = grass.clone() as M
  furrowMaterial.vertexColors = true
  furrowMaterial.color.setHex(0xffffff)
  const fp: number[] = [],
    fc: number[] = [],
    fu: number[] = [],
    fi: number[] = []
  function crop(x: number, z: number, w: number, h: number, across: boolean) {
    const color = new T.Color(plots[Math.floor(rand() * plots.length)])
    const n = Math.ceil((across ? h : w) / 1.6)
    for (let i = 0; i < n; i++) {
      const a = across ? x : x + (i * w) / n,
        b = across ? z + (i * h) / n : z
      const dx = across ? w : w / n,
        dz = across ? h / n : h
      const v = color.clone().multiplyScalar(0.89 + rand() * 0.18)
      const base = fp.length / 3
      for (const [p, q] of [
        [a, b],
        [a + dx, b],
        [a + dx, b + dz],
        [a, b + dz],
      ]) {
        fp.push(p, 3.845, q)
        fc.push(v.r, v.g, v.b)
        fu.push(p, q)
      }
      fi.push(base, base + 2, base + 1, base + 2, base, base + 3)
    }
  }
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 10; j++) {
      const x = 220 + i * 58,
        z = -222 + j * 48
      if (z <= 21 && z + 46 >= 21) continue
      crop(x, z, 55, 46, rand() > 0.54)
      if (i < 2 && j % 2) for (let n = 0; n < 8; n++) tree(x - 2, z + 5 * n, 3 + rand() * 5)
    }
  }
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 4; j++) crop(-118 - i * 43, -211 + j * 52, 40, 49, rand() > 0.55)
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 5; j++) crop(89 + i * 63, -338 - j * 57, 60, 54, rand() > 0.55)
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 2; j++) crop(-115 - i * 47, 154 + j * 51, 35, 48, rand() > 0.55)
  crop(108, 41, 36, 43, true)
  crop(111, 90, 24, 47, false)
  const farmland = new T.BufferGeometry()
  farmland.setAttribute('position', new T.Float32BufferAttribute(fp, 3))
  farmland.setAttribute('color', new T.Float32BufferAttribute(fc, 3))
  farmland.setAttribute('uv', new T.Float32BufferAttribute(fu, 2))
  farmland.setIndex(fi)
  farmland.computeVertexNormals()
  addGeo(farmland, furrowMaterial)
  // Staggered field boundaries and tree belts continue into the haze.
  for (const side of [-1, 1]) {
    for (let row = 0; row < 8; row++)
      for (let col = 0; col < 4; col++) {
        const x = side > 0 ? 70 + col * 69 : -134 - col * 69
        const z = -399 - row * 71
        if (side < 0) crop(x, z, 66, 69, rand() > 0.5)
        if (side > 0 && row > 3) crop(x, z, 66, 69, rand() > 0.5)
        if (side < 0 && col === 3) continue
        for (let n = 0; n < 5; n++) tree(x - 1 + rand() * 2, z + n * 13 + 6 * rand(), 6 + rand() * 10)
      }
    for (let n = 0; n < 52; n++) tree(side * (65 + rand() * 3), -267 - 7 * n, 5 + rand() * 6)
  }
  for (let i = 0; i < 190; i++) {
    const x = -81 - rand() * 207,
      z = -223 + Math.floor(rand() * 5) * 52
    tree(x, z + rand() * 5, 3 + rand() * 8)
  }
  for (let i = 0; i < 130; i++) tree(-84 - rand() * 218, -311 - rand() * 43, 7 + rand() * 14)
  for (let i = 0; i < 28; i++) tree(-79 - rand() * 3, 29 + 4 * i, 5 + rand() * 8)
  // Village and industrial sheds across the river.
  function house(x: number, z: number, w: number, d: number, floors: number) {
    const y = ground + 3.27 * floors,
      wall = rand() > 0.48 ? pathway : white
    // Matching world-space UVs on adjacent house drives. Trim the
    // apron to fit its parcel even when neighboring facades are wider.
    const rx = Math.min(w / 2 + 0.5, 9.4)
    const rz = Math.min(d / 2 + 0.8, 7.9)
    flat(asphalt, [[x - rx, z - rz], [x + rx, z - rz], [x + rx, z + rz], [x - rx, z + rz]], lane)
    box(edge, x, ground + 0.25, z, w + 0.38, 0.5, d + 0.28)
    tree(x - w / 2 + 0.7, z + d / 2 + 1.5, 5 + rand() * 8)
    if (rand() > 0.35) tree(x + w / 2 - 1, z + d / 2 + 1.4, 4 + rand() * 5)
    const tiles = rand() > 0.62 ? tile : roof
    box(wall, x, (ground + y) / 2, z, w, y - ground, d)
    const rise = Math.min(3, d / 5)
    for (const s of [-1, 1]) {
      box(
        tiles,
        x,
        y + rise / 2,
        z + d * 0.25 * s,
        w + 0.83,
        0.31,
        Math.hypot(d / 2, rise) + 0.44,
        0,
        0,
        Math.atan2(rise * s, d * 0.5),
      )
      for (let j = 0; j < floors; j++) {
        const b = y - j * 3.27 - 1.5
        box(distant, x, b, z + s * (d / 2 + 0.04), w - 0.86, 1.43, 0.16)
        box(distant, x + s * (w / 2 + 0.02), b, z, 0.18, 1.53, d * 0.56)
        for (let k = -1; k <= 1; k++) box(wall, x + k * w * 0.24, b, z + s * (d / 2 + 0.14), 0.71, 1.62, 0.2)
        box(edge, x, b - 0.88, z + s * (d / 2 + 0.21), w + 0.1, 0.15, 0.5)
        box(wall, x + s * (w / 2 + 0.14), b, z, 0.24, 1.62, 0.96)
        if (j === 0) box(edge, x - w * 0.26, b - 0.32, z + s * (d / 2 + 0.43), 1.05, 0.56, 0.58)
      }
    }
    box(wall, x, y + rise * 0.32, z, w, rise * 0.74, d * 0.43)
    box(tiles, x, y + rise, z, w + 0.89, 0.29, 0.37)
    if (rand() > 0.55) box(edge, x - w * 0.26, y + rise * 0.94, z + 0.57, 0.8, 1.79, 0.86)
  }
  function mill(x: number, z: number, w: number, d: number, floors: number) {
    const h = floors * 3.67
    box(paving, x, ground + h / 2, z, w, h, d)
    box(concrete, x, ground + h + 0.11, z, w + 0.52, 0.37, d + 0.47)
    box(roof, x, ground + h + 0.31, z, w - 0.86, 0.13, d - 0.95)
    box(edge, x - w * 0.28, ground + h + 1.27, z + d * 0.18, w * 0.19, 2.34, d * 0.34)
    for (const s of [-1, 1]) {
      for (let j = 0; j < floors; j++) {
        const b = ground + h - j * 3.67 - 1.92
        box(distant, x, b, z + s * (d / 2 + 0.02), w - 1.84, 2.03, 0.16)
        box(distant, x + s * (w / 2 + 0.02), b, z, 0.16, 2.12, d - 2.34)
      }
      for (let k = 0; k < d - 2; k += 2.54)
        box(white, x + s * (w / 2 + 0.13), ground + h / 2, z - d / 2 + 1.35 + k, 0.19, h, 0.26)
      for (let k = 0; k < w - 2; k += 2.54)
        box(white, x - w / 2 + 1.23 + k, ground + h / 2, z + s * (d / 2 + 0.13), 0.26, h, 0.19)
    }
  }
  flat(
    edge,
    [
      [-84, 28],
      [-209, 28],
      [-209, 147],
      [-84, 147],
    ],
    3.85,
  )
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 3; i++) {
      const x = -100 - i * 40,
        z = 43 + j * 41
      mill(x, z, 22 + rand() * 9, 23 + rand() * 11, i === 0 && j === 0 ? 3 : 2 + Math.floor(rand() * 4))
    }
  for (let j = 0; j < 21; j++) {
    const x = -106 - j * 20,
      z = -272 - rand() * 6
    house(x, z, 10 + rand() * 7, 9 + rand() * 6, 2 + Math.round(rand()))
    house(x, z - 20, 10 + rand() * 7, 9 + rand() * 6, 2 + Math.round(rand()))
  }
  for (let j = 0; j < 13; j++) {
    for (let i = 0; i < 2; i++) {
      const x = 76 + j * 19,
        z = -273 - i * 24
      if (j === 1) continue
      house(x, z, 12 + rand() * 6, 9 + rand() * 7, 2 + Math.round(rand()))
      tree(x - 8, z + 9, 4.5 + rand() * 6)
    }
  }
  for (let j = 0; j < 12; j++) {
    const z = -190 + j * 16
    if (rand() > 0.51) house(-240 - rand() * 3, z, 14 + rand() * 3, 9 + rand() * 4, 2 + Math.round(rand()))
    if (rand() > 0.56) house(-261 - rand() * 3, z, 14 + rand() * 3, 9 + rand() * 4, 2 + Math.round(rand()))
  }
  for (let j = 0; j < 9; j++)
    house(-99 - j * 22, 307 + rand() * 7, 15 + rand() * 5, 10 + rand() * 7, 2 + Math.round(rand()))
  for (let j = 0; j < 125; j++) {
    const x = -83 - rand() * 164,
      z = -218 + rand() * 420
    if (z > 12 && z < 156) continue
    tree(x, z, 5.3 + rand() * 7.1)
  }
  for (let j = 0; j < 5; j++) {
    const z = -190 + j * 112,
      x = 366
    for (let i = 0; i < 2; i++)
      for (const s of [-1, 1])
        box(metal, x + s * 1.9, 20, z + 1.7 * (i * 2 - 1), 0.27, 32, 0.31, 0, s * 0.088)
    for (let i = 0; i < 7; i++) {
      box(metal, x, 7 + i * 4.26, z, 6 - i * 0.5, 0.15, 3.85)
      for (const s of [-1, 1])
        box(
          metal,
          x,
          9 + i * 4.26,
          z + s * 1.72,
          0.11,
          Math.hypot(4.26, 5.74 - i * 0.45),
          0.14,
          0,
          s * Math.atan2(5.74 - i * 0.45, 4.26),
        )
    }
    box(metal, x, 32, z, 14, 0.52, 1.25)
    box(metal, x, 36, z, 10, 0.44, 1.05)
  }
  flush(false)

  for (const [mat, data] of surfaces) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(data.p, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(data.u, 2))
    geo.setIndex(data.i)
    geo.computeVertexNormals()
    addGeo(geo, mat)
  }
  // Densely sampled eroded ridges along the north bank, softened into haze
  // by the scene fog. Vertices own both tone and relief.
  const hillMat = grass.clone() as M
  hillMat.vertexColors = true
  hillMat.color.setHex(0xffffff)
  const hill = new T.PlaneGeometry(945, 2250, 128, 196).rotateX(-Math.PI / 2).translate(-703, 0, 0)
  const heights = hill.attributes.position,
    colors: number[] = []
  for (let i = 0; i < heights.count; i++) {
    const x = heights.getX(i),
      z = heights.getZ(i)
    const near = T.MathUtils.smoothstep(-x + 14 * Math.sin(z / 34), 286, 395)
    let y =
      near *
      (47 +
        17 * Math.cos(z * 0.0203 + x * 0.015) +
        28 * Math.sin(x * 0.032 - z * 0.0021) +
        15 * Math.cos(x * 0.011 + z * 0.023) +
        6 * Math.sin(x * 0.22 + z * 0.044) +
        rand() * 4.15)
    y += T.MathUtils.smoothstep(-x, 483, 793) * (112 + 41 * Math.sin(z * 0.017 + x * 0.012))
    heights.setY(i, Math.max(1.3, y))
    hill.attributes.uv.setXY(i, x * 0.55, z * 0.55)
    const rgb = new T.Color(0x536c47).lerp(new T.Color(0x364e39), rand()).multiplyScalar(1.4 + rand() * 0.59)
    colors.push(rgb.r, rgb.g, rgb.b)
  }
  hill.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  hill.computeVertexNormals()
  addGeo(hill, hillMat)
  for (const geometry of [cube, chassis, cabin, wheel, hub]) geometry.dispose()

  function update(s: State) {
    wan.forEach((o, k) => {
      const lift = T.MathUtils.clamp(s.wan[k], 0, 4.5)
      o.position.y = -1.87 + lift
      hoists[k].shaft.rotation.x = -lift / pitchRadius
      for (const rope of hoists[k].ropes) rope.scale.y = drumY - (o.position.y + 5.46)
    })
    lan.forEach((o, k) => {
      o.rotation.x = (-T.MathUtils.clamp(s.lan[k] / 4.5, 0, 1) * Math.PI) / 2
    })
  }
  return { trees: trees.filter(([x, , z]) => !onPath(x, z)), update, splitManagement, splitWan }
}
