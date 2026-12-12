import * as T from 'three'

export const pumps = [3.95, 16.15, 29.85, 43.55, 55.75]
export const gates = [-58.4, -48.9, -38.5, -29, -18.6, -9.1]
export const zones = [
  { name: '主泵房', asset: '机组', xs: pumps, grade: 3.93, aisle: 16 },
  { name: '启闭机房', asset: '卷扬机', xs: gates, grade: 9, aisle: 13.86 },
  { name: '地下泵廊', asset: '叶轮', xs: pumps, grade: -3.3, aisle: -4.33 },
]
export function patrolState() {
  return { zone: -1, station: 0, x: 0, z: 0, y: 0, auto: false, blocked: false }
}
export type Walk = ReturnType<typeof patrolState>

// Camera travel is limited to inspection aisles. The ramps approximate tread
// heights continuously to prevent camera jitter on individual stair edges.
export function floor(zone: number, x: number, z: number) {
  if (zone === 1) return x >= -62.25 && x <= -5.05 && z >= 13.56 && z <= 15.35 ? 9 : null
  if (zone === 2) return x >= -0.6 && x <= 60.3 && z >= -4.58 && z <= -3.14 ? -3.3 : null
  if (x < -1.6 || x > 61 || z > 20.65 || z < -15.6) return null
  if (z >= -2.85 && z < -1.49) {
    return pumps.some((a) => Math.abs(x - a) < 1.88) ? 3.93 + (0.77 * (-1.49 - z)) / 1.36 : null
  }
  for (const cx of [10, 22.94, 36.76, 49.7]) {
    if (Math.abs(cx - x) < 0.94 && (z > 19.2 || Math.abs(z + 10.8) < 1.64)) return null
  }
  return z < -2.85 ? 4.7 : 3.93
}
export function walker(canvas: HTMLCanvasElement, camera: T.PerspectiveCamera, p: Walk) {
  let yaw = 0,
    pitch = 0,
    drag: number | null = null,
    x0 = 0,
    y0 = 0,
    dwell = 0
  const held = new Set<string>()
  const abort = new AbortController(),
    options = { signal: abort.signal }
  const keyMap: Record<string, string> = {
    ArrowUp: 'KeyW',
    ArrowDown: 'KeyS',
    ArrowLeft: 'KeyA',
    ArrowRight: 'KeyD',
  }
  function press(key: string, on: boolean) {
    if (on) {
      p.auto = false
      held.add(key)
    } else held.delete(key)
  }
  const clear = () => {
    drag = null
    held.clear()
  }
  window.addEventListener('blur', clear, options)
  window.addEventListener(
    'keydown',
    (e) => {
      if (p.zone < 0 || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.backdrop')) return
      const key = keyMap[e.code] ?? e.code
      if (['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ShiftLeft', 'ShiftRight'].includes(key)) {
        e.preventDefault()
        press(key, true)
      }
    },
    options,
  )
  window.addEventListener('keyup', (e) => press(keyMap[e.code] ?? e.code, false), options)
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (p.zone < 0 || drag !== null) return
      drag = e.pointerId
      x0 = e.clientX
      y0 = e.clientY
      canvas.setPointerCapture(drag)
    },
    options,
  )
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (p.zone < 0 || drag !== e.pointerId) return
      const gain = 2.5 / Math.min(760, canvas.clientWidth)
      yaw -= (e.clientX - x0) * gain
      pitch = T.MathUtils.clamp(pitch - (e.clientY - y0) * gain, -1.47, 1.47)
      x0 = e.clientX
      y0 = e.clientY
      p.auto = false
    },
    options,
  )
  canvas.addEventListener(
    'lostpointercapture',
    (e) => {
      if (e.pointerId === drag) drag = null
    },
    options,
  )
  function anchor(zone: number, index: number) {
    return zones[zone].xs[index] - (zone === 0 ? 3.4 : zone === 1 ? 2.35 : 0)
  }
  function aim() {
    yaw = [-1.09, -2.44, -Math.PI][p.zone]
    pitch = [-0.035, -0.22, -0.51][p.zone]
  }
  function jump(zone: number, index = 0) {
    clear()
    p.zone = zone
    p.auto = false
    p.blocked = false
    if (zone < 0) return
    p.station = index
    p.z = zones[zone].aisle
    p.x = anchor(zone, index)
    p.y = zones[zone].grade
    aim()
    pose()
  }
  function tour() {
    if (p.auto) {
      p.auto = false
      return
    }
    const area = p.zone
    jump(area, p.station === zones[area].xs.length - 1 ? 0 : p.station)
    p.auto = true
    dwell = 1.7
  }
  function pose() {
    camera.position.set(p.x, p.y + 1.62, p.z)
    camera.rotation.set(pitch, yaw, 0, 'YXZ')
  }
  function tick(dt: number) {
    const zone = zones[p.zone]
    if (!zone) return
    if (p.auto) {
      dwell -= dt
      if (dwell <= 0) {
        if (p.station === zone.xs.length - 1) p.auto = false
        else {
          const to = anchor(p.zone, p.station + 1)
          p.x = Math.min(to, p.x + dt * 3.3)
          if (p.x === to) {
            p.station++
            dwell = 2.3
          }
        }
      }
    } else {
      const f = Number(held.has('KeyW')) - Number(held.has('KeyS')),
        r = Number(held.has('KeyD')) - Number(held.has('KeyA'))
      const speed = held.has('ShiftLeft') || held.has('ShiftRight') ? 5 : 2.6
      const d = (dt * speed) / Math.max(1, Math.hypot(f, r))
      const count = Math.max(1, Math.ceil(d / 0.12))
      const dx = ((r * Math.cos(yaw) - f * Math.sin(yaw)) * d) / count
      const dz = ((-f * Math.cos(yaw) - r * Math.sin(yaw)) * d) / count
      const wasX = p.x,
        wasZ = p.z
      for (let i = 0; i < count; i++) {
        if (floor(p.zone, p.x + dx, p.z) !== null) p.x += dx
        if (floor(p.zone, p.x, p.z + dz) !== null) p.z += dz
      }
      p.blocked = !!(f || r) && wasX === p.x && wasZ === p.z
      p.y = floor(p.zone, p.x, p.z) ?? p.y
      p.station = zone.xs.reduce((a, x, i) => (Math.abs(x - p.x) < Math.abs(zone.xs[a] - p.x) ? i : a), 0)
    }
    pose()
  }
  return { tick, jump, tour, press, clear, dispose: () => abort.abort() }
}
