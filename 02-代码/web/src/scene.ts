import { buildings, floorLift, type Building } from './floors'
import { nearPlane } from './depth'
import { walker, type Walk } from './patrol'
import { interior } from './interior'
import { gallery } from './gallery'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { architecture } from './architecture'
import { landscape } from './landscape'
import { civil } from './civil'
import { equipment } from './equipment'
import { materials, vegetation, river, sunPosition } from './environment'
import { advance, type State, type Params } from './model'

export const views = {
  home: [
    [72, 60, 151],
    [6, 6, 18],
  ],
  park: [
    [318, 247, 208],
    [47, 1, 3],
  ],
  house: [
    [53, 18, 106],
    [29, 12, 22],
  ],
  gate: [
    [-49, 13, -41],
    [-34, 5, 16.7],
  ],
  pump: [
    [36.3, 3.8, -5.65],
    [29.85, -3.6, 2],
  ],
  rack: [
    [10, 14, 79],
    [25, 4, 51],
  ],
  management: [
    [108, 18, 116],
    [75, 10, 78],
  ],
  channel: [
    [57, 46, -26],
    [28, -1, 1],
  ],
  discharge: [
    [45, 23, -118],
    [30, 4, -31],
  ],
  outlet: [
    [48, 22, -39],
    [31, 1, -20],
  ],
  aux: [
    [34, 5, 0],
    [30, 1.5, -8],
  ],
  lift: [
    [56, 32, 39],
    [22, 11, 5],
  ],
  service: [
    [29, 39, 67],
    [1, 5, 20],
  ],
  drum: [
    [-59.2, 10.24, 15.03],
    [-60.55, 9.56, 16.56],
  ],
  sluice: [
    [-46, 18, -32],
    [-34, 3, 17],
  ],
  wan: [
    [178, 7, -26],
    [183, 5, 13],
  ],
  lan: [
    [121, 15, -230],
    [94, 3, -217],
  ],
} as const
export type View = keyof typeof views
export const locations = [
  { id: 'gate', label: '澥浦水闸', pos: [-36, 15, 17] },
  { id: 'house', label: '主泵房', pos: [27, 23, 10] },
  { id: 'rack', label: '清污机桥', pos: [25, 6, 51] },
  { id: 'management', label: '管理房', pos: [75, 16, 78] },
  { id: 'wan', label: '万弓塘河新闸', pos: [182, 12, 13] },
  { id: 'lan', label: '岚山排水闸', pos: [94, 6, -220] },
] as const
export const sections: View[] = ['channel', 'pump', 'outlet', 'aux', 'lift', 'service', 'sluice']
export async function start(
  canvas: HTMLCanvasElement,
  s: State,
  target: Params,
  paused: () => boolean,
  walk: Walk,
) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(40, 1, 0.14, 2000)
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  const { m, treeMaps } = await materials(scene)
  const sun = new T.DirectionalLight(0xfff0d9, 2.82)
  const hemi = new T.HemisphereLight(0xe1eeff, 0xadb09f, 1.29)
  sun.position.copy(sunPosition)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -130, right: 130, bottom: -135, top: 135, near: 4, far: 390 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00014
  sun.shadow.normalBias = 0.075
  scene.add(sun, hemi, sun.target)
  const outside = new T.Group()
  scene.add(outside)
  const land = landscape(outside, m)
  vegetation(outside, land.trees, treeMaps)

  const building = architecture(scene, m),
    works = civil(scene, m),
    machine = equipment(scene, m)
  const water = river(scene)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.12
  controls.minDistance = 2.2
  controls.maxDistance = 600
  controls.maxPolarAngle = Math.PI * 0.492
  controls.zoomToCursor = true
  controls.screenSpacePanning = false
  controls.maxTargetRadius = 365
  let transition: { from: T.Vector3; center: T.Vector3; end: T.Vector3; to: T.Vector3; t: number } | null =
    null
  controls.addEventListener('start', () => {
    transition = null
  })
  let current: View = 'home'
  const fill = new T.PointLight(0xfff1da, 24, 15)
  fill.visible = false
  scene.add(fill)
  const person = walker(canvas, camera, walk)
  const hall = interior(scene, m)
  let splitView: Building | undefined
  const lift = floorLift((id, floor, gap) => {
    const boundary = buildings[id].floors[floor].boundary
    const roof = !Number.isFinite(boundary)
    const slab = roof ? 0 : gap
    switch (id) {
      case 'house':
        building.splitPump(gap, roof)
        hall.splitPump(gap, roof)
        works.splitPump(slab, boundary)
        machine.splitPump(slab, boundary)
        water.exposePump(slab > 0)
        break
      case 'gate':
        building.splitGate(gap, roof)
        hall.splitGate(gap, roof)
        machine.splitGate(slab)
        break
      case 'management':
        land.splitManagement(boundary, gap)
        break
      case 'wan':
        land.splitWan(gap)
        break
    }
    water.invalidate()
    renderer.shadowMap.needsUpdate = true
  })
  function split(id: Building, floor: number, gap: number, manual = false) {
    if (walk.zone >= 0) return
    if (id !== splitView) go(id, false, undefined, id)
    if (manual) lift.scrub(id, floor, gap)
    else lift.move(id, floor, gap)
  }
  let basement: T.Group | undefined
  function inspect(zone: number, station = 0) {
    lift.clear()
    splitView = undefined
    transition = null
    controls.enabled = zone < 0
    const underground = zone === 2
    if (underground) basement ??= gallery(scene, m)
    hall.visible = zone === 0 || zone === 1
    if (basement) basement.visible = underground
    outside.visible = !underground
    camera.fov = zone < 0 ? 40 : camera.aspect < 1 ? 86 : 72
    camera.updateProjectionMatrix()
    s.cut = underground
    hemi.intensity = underground ? 1.13 : 1.58
    fill.visible = zone === 0 || zone === 1
    fill.intensity = zone === 1 ? 24 : 58
    machine.upper.visible = works.cover.visible = building.shell.visible = !underground
    renderer.shadowMap.needsUpdate = true
    person.jump(zone, station)
    if (zone < 0) go(current, true, lastFocus)
  }
  let lastFocus = 2
  function go(id: View, immediate = false, focus?: number, exploded?: Building) {
    if (walk.zone >= 0) return
    if (!exploded) lift.clear()
    splitView = exploded
    current = id
    lastFocus = focus ?? lastFocus
    const [a, b] = exploded ? [buildings[exploded].eye, buildings[exploded].target] : views[id]
    const end = new T.Vector3(...a),
      to = new T.Vector3(...b)
    if (id === 'pump' || id === 'aux') {
      const shift = [3.95, 16.15, 29.85, 43.55, 55.75][lastFocus] - 29.85
      end.x += shift
      to.x += shift
    }
    const factor = exploded
      ? Math.max(
          1,
          (id === 'gate' ? 1.28 : 1.1) / Math.max(0.28, camera.aspect - (camera.aspect > 1.05 ? 0.37 : 0)),
        )
      : Math.max(
          1,
          (id === 'home' ? 1.59 : id === 'park' ? 1.04 : id === 'pump' ? 0.85 : 1.17) / camera.aspect,
        )
    end.sub(to).multiplyScalar(factor).add(to)
    s.cut = sections.includes(id)
    machine.upper.visible = !s.cut || id === 'lift'
    outside.visible = true
    hall.visible = works.cover.visible = building.shell.visible = !s.cut
    fill.visible = id === 'drum'
    if (fill.visible) {
      fill.intensity = 24
      fill.position.set(-59, 12.6, 14)
    }
    renderer.shadowMap.needsUpdate = true
    hemi.intensity = s.cut ? 2.22 : 1.29
    if (immediate) {
      camera.position.copy(end)
      controls.target.copy(to)
      controls.update()
      transition = null
    } else
      transition = {
        from: camera.position.clone(),
        center: controls.target.clone(),
        end,
        to,
        t: performance.now(),
      }
  }
  function zoom(factor: number) {
    transition = null
    camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target)
    controls.update()
  }
  const resize = () => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65, Math.sqrt(3400000 / (w * h))))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  resize()
  go('home', true)
  let ratio = camera.aspect
  const observer = new ResizeObserver(() => {
    resize()
    if (Math.abs(Math.log(camera.aspect / ratio)) > 0.35) {
      go(current, true, lastFocus, splitView)
      ratio = camera.aspect
    }
  })
  observer.observe(canvas)
  const pins = Array.from(document.querySelectorAll<HTMLElement>('.pin'))
  const needle = document.querySelector<HTMLElement>('.needle')!
  const p = new T.Vector3()
  function project() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    const boxes: number[][] = []
    for (const [i, el] of pins.entries()) {
      if (current !== 'home' && current !== 'park') {
        el.hidden = true
        continue
      }
      p.fromArray(locations[i].pos).project(camera)
      const x = (p.x + 1) * w * 0.5,
        y = (1 - p.y) * h * 0.5
      el.hidden =
        p.z > 1 ||
        p.z < 0 ||
        x < 61 ||
        y < 145 ||
        x > w - 65 ||
        y > h - 90 ||
        boxes.some(([a, b]) => Math.abs(a - x) < 112 && Math.abs(b - y) < 62)
      if (!el.hidden) {
        el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-100%)'
        boxes.push([x, y])
      }
    }
    needle.style.transform = 'rotate(' + (-90 + (controls.getAzimuthalAngle() * 180) / Math.PI) + 'deg)'
  }
  let last = performance.now(),
    lastOffset = ''
  // Centre the inspected part in the area left unobstructed by controls.
  function viewport(gap: number) {
    const drawer = document.querySelector<HTMLElement>('main.editing:not(.clean) aside')
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    const mobile = w <= 730 && h > 620
    const x = drawer && !mobile ? Math.min(drawer.offsetWidth / 2, w * 0.2) : 0
    // Fit the full upper assembly and leave room for all six sluice bays
    // when the controls cover part of the canvas.
    const spec = splitView && buildings[splitView]
    const extra = spec ? Math.max(0, (gap - spec.height) / (spec.max - spec.height)) : 0
    const y = (drawer && mobile ? drawer.offsetHeight * 0.41 : 0) - extra * h * 0.055
    const available = (w - 2 * x) / h
    const zoom =
      !spec && current === 'gate' && walk.zone < 0
        ? Math.min(1, (available * Math.max(1, 1.17 / camera.aspect)) / 1.58)
        : 1 / (1 + extra * 0.26)
    const key = [w, h, x, y, zoom].join('/')
    if (key === lastOffset) return
    lastOffset = key
    camera.zoom = zoom
    camera.setViewOffset(w, h, x, y, w, h)
  }
  function render() {
    const now = performance.now(),
      elapsed = Math.min(0.35, (now - last) / 1000),
      dt = paused() ? 0 : elapsed
    last = now
    const gap = lift.sample(now)
    viewport(gap)
    if (transition) {
      const { from, center, end, to, t } = transition
      const a = Math.min(1, (now - t) / 980),
        b = a * a * (3 - 2 * a)
      camera.position.lerpVectors(from, end, b)
      camera.position.y += Math.sin(Math.PI * b) * from.distanceTo(end) * 0.155
      controls.target.lerpVectors(center, to, b)
      if (a === 1) transition = null
    }
    if (walk.zone >= 0) {
      person.tick(elapsed)
      fill.position.set(walk.x + 1, walk.y + (walk.zone === 1 ? 4 : 6.8), walk.z - 1)
    } else controls.update()
    if (!s.cut && camera.position.y < Math.max(s.level, s.tail) + 1)
      camera.position.y = Math.max(s.level, s.tail) + 1
    const distance = controls.getDistance()
    const near = nearPlane(camera.position.y - gap, camera.position.x, distance, walk.zone >= 0)
    if (camera.near !== near) {
      camera.near = near
      camera.updateProjectionMatrix()
    }
    const fog = scene.fog as T.Fog
    fog.near = Math.max(18, distance * 0.74)
    fog.far = distance + 485
    camera.updateMatrixWorld()
    if (dt) advance(s, target, dt)
    machine.update(s, dt)
    land.update(s)
    works.update(s, dt)
    water.update(s, dt)
    renderer.render(scene, camera)
    if (walk.zone < 0) project()
  }
  render()
  renderer.setAnimationLoop(render)
  return {
    zoom,
    split,
    go,
    inspect,
    person,
    dispose() {
      person.dispose()
      renderer.setAnimationLoop(null)
      observer.disconnect()
      controls.dispose()
      renderer.dispose()
    },
  }
}
