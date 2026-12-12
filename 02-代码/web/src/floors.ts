import type { Group, Material, Mesh } from 'three'

// Boundaries refer to the first structural tier that travels with the roof.
// The labels describe the floor left open for inspection.
// Each camera looks into the exposed floor. Frame dimensions are its projected
// bounds in viewport heights at 40° FOV, before accounting for navigation panels.
export const buildings = {
  house: {
    title: '主泵房',
    height: 26,
    max: 40,
    side: { eye: [67, 44, 137], target: [30, 24, 1], frame: [1.05, 1.08] },
    floors: [
      {
        name: '主机层',
        eye: [32, 76, 17],
        target: [29.85, 6, 0.2],
        frame: [1.77, 1.25],
        mark: '+3.93 m',
        boundary: Infinity,
      },
      {
        name: '中间层',
        eye: [35, 51, 12],
        target: [29.85, 0.9, -5.9],
        frame: [1.88, 0.79],
        mark: '+0.50 m',
        boundary: 3.93,
      },
      {
        name: '电机层',
        eye: [33, 49, 15],
        target: [29.85, -3.25, 5.2],
        frame: [1.91, 0.85],
        mark: '−5.00 m',
        boundary: 0.5,
      },
      {
        name: '泵廊层',
        eye: [35, 39, 15],
        target: [29.85, -7.75, 2.4],
        frame: [2.03, 0.81],
        mark: '−8.30 m',
        boundary: -5,
      },
    ],
  },
  gate: {
    title: '启闭机房',
    height: 15,
    max: 24,
    side: { eye: [-51, 32, -75], target: [-33.75, 16.5, 16], frame: [1.05, 0.91] },
    floors: [
      {
        name: '启闭机层',
        eye: [-35, 53, 5],
        target: [-33.75, 9.8, 16.4],
        frame: [2.09, 0.66],
        mark: '+9.00 m',
        boundary: Infinity,
      },
      {
        name: '闸室层',
        eye: [-35, 35, -11],
        target: [-33.75, 2.25, 16.7],
        frame: [2.12, 0.74],
        mark: '水闸',
        boundary: 9,
      },
    ],
  },
  management: {
    title: '管理房',
    height: 14,
    max: 22,
    side: { eye: [148, 34, 94], target: [74.5, 20, 79], frame: [1.15, 1.0] },
    floors: [
      {
        name: '三层',
        eye: [89, 49, 82],
        target: [74.5, 12.1, 78.9],
        frame: [1.92, 0.94],
        mark: '3F',
        boundary: 3,
      },
      {
        name: '二层',
        eye: [89, 45.5, 82],
        target: [74.5, 8.65, 78.9],
        frame: [1.92, 0.94],
        mark: '2F',
        boundary: 2,
      },
      {
        name: '一层',
        eye: [89, 42.1, 82],
        target: [74.5, 5.25, 78.9],
        frame: [1.92, 0.94],
        mark: '1F',
        boundary: 1,
      },
    ],
  },
  wan: {
    title: '万弓塘河新闸',
    height: 12,
    max: 19,
    side: { eye: [194, 24, -40], target: [182.7, 15, 13], frame: [1.06, 1.0] },
    floors: [
      {
        name: '启闭机层',
        eye: [184, 31, 21],
        target: [182.7, 8.65, 12.98],
        frame: [2.04, 0.75],
        mark: '1F',
        boundary: Infinity,
      },
    ],
  },
} as const

export type Building = keyof typeof buildings
export type Cut = { building: Building; floor: number; height: number }

// Collapse the previous cut before lifting another one. Sampling absolute time
// also handles slider scrubbing, slow frames, and edits while simulation is paused.
export function floorLift(place: (id: Building, floor: number, height: number) => void) {
  let id: Building = 'house',
    floor = 0,
    height = 0
  let motion: { id: Building; floor: number; start: number; end: number; from: number; to: number }[] = []
  function sample(now: number) {
    while (motion.length) {
      const part = motion[0]
      if (now < part.start) break
      id = part.id
      floor = part.floor
      const a = Math.min(1, (now - part.start) / (part.end - part.start))
      height = a === 1 ? part.to : part.from + (part.to - part.from) * a * a * (3 - 2 * a)
      place(id, floor, height)
      if (a < 1) break
      motion.shift()
    }
    return height
  }
  function clear() {
    motion = []
    if (height !== 0) place(id, floor, 0)
    height = 0
  }
  function move(next: Building, selected: number, gap: number, now = performance.now()) {
    sample(now)
    motion = []
    const swap = next !== id || floor !== selected
    if (swap && height > 0) {
      motion.push({ id, floor, from: height, to: 0, start: now, end: now + 390 })
      now += 390
    }
    const from = swap ? 0 : height
    if (gap === from) return
    const duration = Math.min(850, 140 + Math.abs(gap - from) * 38)
    motion.push({ id: next, floor: selected, from, to: gap, start: now, end: now + duration })
  }
  // Direct manipulation follows the slider even if a preset is in flight.
  function scrub(next: Building, selected: number, gap: number) {
    if (id !== next || floor !== selected) clear()
    motion = []
    id = next
    floor = selected
    height = gap
    place(id, floor, height)
  }
  return { sample, clear, move, scrub }
}

// 仅处理当前拆分线上方的网格。斜视保留结构和实际层间距，俯视时剔除
// 上部及其投影。淡出材质单独缓存，不修改相邻构件共享的混凝土、玻璃等。
export function liftedMeshes() {
  const parts: { mesh: Mesh; paint: Material; shadow: boolean; visible: boolean }[] = []
  const fades = new Map<Material, Material>()
  let active = '',
    alpha = 1
  function clear() {
    for (const { mesh, paint, shadow, visible } of parts) {
      mesh.material = paint
      mesh.castShadow = shadow
      mesh.visible = visible
    }
    parts.length = 0
    active = ''
    alpha = 1
  }
  function select(id: Building, floor: number, gap: number, groups: Group[]) {
    if (!gap) return clear()
    const key = id + floor
    if (active === key) return
    clear()
    active = key
    for (const group of groups)
      group.traverse((obj) => {
        const mesh = obj as Mesh
        if (!mesh.isMesh || Array.isArray(mesh.material)) return
        parts.push({ mesh, paint: mesh.material, shadow: mesh.castShadow, visible: mesh.visible })
        mesh.castShadow = false
      })
  }
  function reveal(opacity: number) {
    if (!active || alpha === opacity) return false
    alpha = opacity
    for (const { mesh, paint, visible } of parts) {
      mesh.visible = visible && opacity > 0
      if (!mesh.visible || opacity === 1) {
        mesh.material = paint
        continue
      }
      let ghost = fades.get(paint)
      if (!ghost) {
        ghost = paint.clone()
        ghost.transparent = true
        ghost.depthWrite = false
        ghost.forceSinglePass = true
        ghost.onBeforeCompile = paint.onBeforeCompile
        fades.set(paint, ghost)
      }
      ghost.opacity = paint.opacity * opacity
      mesh.material = ghost
    }
    return true
  }
  function dispose() {
    clear()
    for (const paint of fades.values()) paint.dispose()
    fades.clear()
  }
  return { select, reveal, dispose }
}
