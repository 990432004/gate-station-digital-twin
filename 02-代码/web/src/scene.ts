import { buildings, floorLift, liftedMeshes, type Building, type Cut } from './floors'
import type { Box } from './labels'
import { nearPlane } from './depth'
import { surfaceZoom, detailNear, wheelFactor } from './zoom'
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
  drawLabels?: (
    camera: T.PerspectiveCamera,
    obstacles: Box[],
    width: number,
    height: number,
    blocked: boolean,
    liveCut: Cut | null,
  ) => void,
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
  const dolly = surfaceZoom(camera, scene, controls)
  let transition: { from: T.Vector3; center: T.Vector3; end: T.Vector3; to: T.Vector3; t: number } | null =
    null
  controls.addEventListener('start', () => {
    dolly.reset()
    transition = null
  })
  let current: View = 'home'
  const fill = new T.PointLight(0xfff1da, 24, 15)
  fill.visible = false
  scene.add(fill)
  const person = walker(canvas, camera, walk)
  const hall = interior(scene, m)
  let splitView: Building | undefined
  let selectedFloor = 0,
    selectedGap = 0,
    lastFocus = 2
  let bookmark: { eye: T.Vector3; target: T.Vector3 } | undefined
  let snapFrame = true
  let cameraRole: 'preset' | 'detail' | 'side' = 'preset'
  const raised = liftedMeshes()
  let openPump = false
  let liveCut: Cut | null = null
  const lift = floorLift((id, floor, gap) => {
    // Labels follow the geometry through both phases of a floor change.
    liveCut = gap > 0 ? { building: id, floor, height: gap } : null
    const boundary = buildings[id].floors[floor].boundary
    const roof = !Number.isFinite(boundary)
    const slab = roof ? 0 : gap
    switch (id) {
      case 'house':
        raised.select(id, floor, gap, [
          ...building.splitPump(gap, roof),
          ...hall.splitPump(gap, roof),
          ...works.splitPump(slab, boundary),
          ...machine.splitPump(slab, boundary),
        ])
        openPump = slab > 0
        water.exposePump(openPump, boundary)
        break
      case 'gate':
        raised.select(id, floor, gap, [
          ...building.splitGate(gap, roof),
          ...hall.splitGate(gap, roof),
          ...machine.splitGate(slab),
        ])
        break
      case 'management':
        raised.select(id, floor, gap, land.splitManagement(boundary, gap))
        break
      case 'wan':
        raised.select(id, floor, gap, land.splitWan(gap))
        break
    }
    water.invalidate()
    renderer.shadowMap.needsUpdate = true
  })
  function split(id: Building, floor: number, gap: number, manual = false) {
    if (walk.zone >= 0) return
    dolly.reset()
    const refocus =
      id !== splitView ||
      floor !== selectedFloor ||
      (cameraRole !== 'side' && (gap === 0) !== (selectedGap === 0))
    if (id !== splitView) go(id, false, undefined, id)
    selectedFloor = floor
    selectedGap = gap
    // Dragging a height slider should never restart an in-flight camera.
    if (refocus || !manual) aimPreset(false)
    if (manual) lift.scrub(id, floor, gap)
    else lift.move(id, floor, gap)
  }
  let basement: T.Group | undefined

  function stationVisibility() {
    s.cut = sections.includes(current)
    machine.upper.visible = !s.cut || current === 'lift'
    outside.visible = true
    hall.visible = works.cover.visible = building.shell.visible = !s.cut
    if (basement) basement.visible = false
    fill.visible = current === 'drum'
    if (fill.visible) {
      fill.intensity = 24
      fill.position.set(-59, 12.6, 14)
    }
    renderer.shadowMap.needsUpdate = true
    hemi.intensity = s.cut ? 2.22 : 1.29
  }

  // 清空 OrbitControls 的滚动/拖拽惯性，避免切换相机后残余位移改变保存的姿态。
  function stopDamping() {
    const eye = camera.position.clone(),
      aim = controls.target.clone()
    controls.enableDamping = false
    controls.update()
    controls.enableDamping = true
    camera.position.copy(eye)
    controls.target.copy(aim)
    controls.update()
  }

  function inspect(zone: number, station = 0) {
    dolly.reset()
    if (zone < 0) {
      if (!bookmark) return
      person.jump(-1)
      controls.enabled = true
      camera.position.copy(bookmark.eye)
      controls.target.copy(bookmark.target)
      controls.update()
      bookmark = undefined
      stationVisibility()
      if (splitView) lift.scrub(splitView, selectedFloor, selectedGap)
      snapFrame = true
      return
    }
    if (!bookmark) {
      // 进入第一个巡检区时记一次。跳转机组和巡检区都不覆盖来时的视角。
      bookmark = {
        eye: (transition?.end ?? camera.position).clone(),
        target: (transition?.to ?? controls.target).clone(),
      }
      transition = null
      stopDamping()
      lift.clear()
      controls.enabled = false
    }
    const underground = zone === 2
    if (underground) basement ??= gallery(scene, m)
    if (basement) basement.visible = underground
    outside.visible = hall.visible = !underground
    s.cut = underground
    hemi.intensity = underground ? 1.13 : 1.58
    fill.visible = !underground
    fill.intensity = zone === 1 ? 24 : 58
    machine.upper.visible = works.cover.visible = building.shell.visible = !underground
    renderer.shadowMap.needsUpdate = true
    person.jump(zone, station)
    snapFrame = true
  }

  function aimPreset(immediate: boolean) {
    const level = splitView && selectedGap ? buildings[splitView].floors[selectedFloor] : undefined
    const [a, b] = level ? [level.eye, level.target] : views[current]
    const shift =
      current === 'pump' || current === 'aux' ? [3.95, 16.15, 29.85, 43.55, 55.75][lastFocus] - 29.85 : 0
    flyTo([a[0] + shift, a[1], a[2]], [b[0] + shift, b[1], b[2]], immediate)
    cameraRole = 'preset'
  }
  function sideView() {
    if (walk.zone >= 0 || !splitView) return
    const { eye, target } = buildings[splitView].side
    flyTo(eye, target)
    cameraRole = 'side'
  }
  function flyTo(eye: readonly number[], target: readonly number[], immediate = false) {
    if (walk.zone >= 0) return
    dolly.reset()
    cameraRole = 'detail'
    const end = new T.Vector3().fromArray(eye),
      to = new T.Vector3().fromArray(target)
    stopDamping()
    if (immediate) {
      camera.position.copy(end)
      controls.target.copy(to)
      controls.update()
      transition = null
      snapFrame = true
    } else {
      transition = {
        from: camera.position.clone(),
        center: controls.target.clone(),
        end,
        to,
        t: performance.now(),
      }
    }
  }
  function recenter() {
    if (walk.zone >= 0) person.jump(walk.zone, walk.station)
    else aimPreset(false)
  }
  function go(id: View, immediate = false, focus?: number, exploded?: Building) {
    if (walk.zone >= 0) inspect(-1)
    // While moving between exteriors, let the old building settle in view.
    // Interior and cutaway cameras require the slabs back in place immediately.
    if (splitView && !immediate && !sections.includes(id) && id !== 'drum')
      lift.move(splitView, selectedFloor, 0)
    else lift.clear()
    splitView = exploded
    selectedFloor = selectedGap = 0
    current = id
    lastFocus = focus ?? lastFocus
    stationVisibility()
    aimPreset(immediate)
  }
  function localView() {
    return (
      walk.zone < 0 && (splitView !== undefined || cameraRole === 'detail' || s.cut || current === 'drum')
    )
  }

  function lowLimit(point: T.Vector3) {
    const inPit = openPump && point.x > -3.9 && point.x < 63.6 && point.z > -17 && point.z < 21.8
    if (inPit || s.cut) return -8.2
    return Math.max(s.level, s.tail) + (localView() ? 0.17 : 1)
  }

  // OrbitControls 默认滚轮只在旧目标标高求交。拆层时用鼠标射线
  // 命中的实际深度作为臂长，避免焦点悬在楼板之上或落到后方。
  const pointer = new T.Vector2()
  function zoom(factor: number, ndc?: T.Vector2) {
    if (walk.zone >= 0) return
    transition = null
    if (localView()) {
      stopDamping()
      const projection = camera.projectionMatrix.elements
      dolly.apply(ndc ?? pointer.set(-projection[8], -projection[9]), factor, lowLimit)
      return
    }
    camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target)
    controls.update()
  }

  function wheel(event: WheelEvent) {
    if (
      !localView() ||
      !controls.enabled ||
      !controls.enableZoom ||
      event.ctrlKey ||
      event.buttons ||
      !event.deltaY
    )
      return
    if (
      event.target !== canvas &&
      !(event.target instanceof Element && event.target.closest('.device-marker'))
    )
      return
    event.preventDefault()
    event.stopPropagation()
    const rect = canvas.getBoundingClientRect()
    pointer.set(
      (2 * (event.clientX - rect.left)) / rect.width - 1,
      1 - (2 * (event.clientY - rect.top)) / rect.height,
    )
    zoom(wheelFactor(event.deltaY, event.deltaMode), pointer)
  }

  // DOM 尺寸只在布局变化时读取。三维画布仍然占满屏幕，不裁剪面板下的景物。
  const root = canvas.closest('main') ?? canvas.parentElement!
  root.addEventListener('wheel', wheel, { capture: true, passive: false })
  const pins = Array.from(root.querySelectorAll<HTMLElement>('.pin'))
  const sizes = pins.map((el) => ({ width: Math.max(84, el.innerText.length * 14 + 44), height: 68 }))
  const needle = root.querySelector<HTMLElement>('.needle')!
  const p = new T.Vector3()
  let width = 0,
    height = 0
  let free: Box = { left: 0, right: 1, top: 0, bottom: 1 }
  let blockers: Box[] = []
  const surfaces = '.navigator,.tools,header,footer,.nav-toggle,.pad,.hud-left,.hud-right,.hud'
  function measure() {
    const bounds = canvas.getBoundingClientRect()
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    if (w !== width || h !== height) {
      width = w
      height = h
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65, Math.sqrt(3400000 / (w * h))))
      renderer.setSize(w, h, false)
      snapFrame = true
    }
    blockers = []
    free = { left: 0, right: w, top: 0, bottom: h }
    if (root.classList.contains('clean')) return
    const mobile = getComputedStyle(root).getPropertyValue('--bottom-nav').trim() === '1'
    for (const el of root.querySelectorAll<HTMLElement>(surfaces)) {
      // On narrow screens the scroll viewport itself occludes the scene.
      if (el.matches('.hud-left,.hud-right') && el.closest('.hud')?.clientWidth) continue
      const rect = el.getBoundingClientRect()
      if (!rect.width || !rect.height) continue
      const box = {
        left: rect.left - bounds.left,
        right: rect.right - bounds.left,
        top: rect.top - bounds.top,
        bottom: rect.bottom - bounds.top,
      }
      blockers.push(box)
      if (el.matches('.hud')) {
        if (rect.width > w * 0.9) free.bottom = Math.min(free.bottom, box.top - 4)
        else if (rect.height > h * 0.5) free.left = box.right
      } else if (el.matches('.hud-left,.hud-right')) {
        // Leave context under the tinted edges while keeping markers between both charts.
        free.left = Math.max(free.left, rect.width * 0.92)
        free.right = Math.min(free.right, w - rect.width * 0.92)
      } else if (el.matches('.navigator') || (mobile && el.matches('.nav-toggle'))) {
        if (mobile) free.bottom = Math.min(free.bottom, box.top - 9)
        else free.left = Math.max(free.left, box.right + 9)
      } else if (el.matches('.tools') && root.classList.contains('dashboard')) {
        if (box.top > h * 0.8) free.bottom = Math.min(free.bottom, box.top - 4)
        else free.right = Math.min(free.right, box.left - 4)
      } else if (el.matches('.tools')) {
        if (rect.width < w * 0.35) free.right = Math.min(free.right, box.left - 7)
        else if (mobile) free.top = Math.max(free.top, box.bottom + 3)
      } else if (el.matches('header')) free.top = box.bottom + 6
      else if (el.matches('footer')) free.bottom = Math.min(free.bottom, box.top - 8)
    }
    if (!mobile && free.left > 0) free.right = Math.min(free.right, w - 70)
  }
  const observer = new ResizeObserver((entries) => {
    let changed = false
    for (const entry of entries) {
      const i = pins.indexOf(entry.target as HTMLElement)
      if (i < 0) changed = true
      else if (entry.borderBoxSize[0]?.inlineSize) {
        sizes[i].width = entry.borderBoxSize[0].inlineSize
        sizes[i].height = entry.borderBoxSize[0].blockSize
      }
    }
    if (changed) measure()
  })
  function bindLayout() {
    observer.disconnect()
    observer.observe(canvas)
    for (const el of root.querySelectorAll(surfaces + ',.pin')) observer.observe(el)
    measure()
  }
  const changes = new MutationObserver(bindLayout)
  changes.observe(root, { childList: true, attributes: true, attributeFilter: ['class'] })
  bindLayout()
  go('home', true)
  const overlaps = (a: Box, b: Box) =>
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  function project() {
    const boxes = blockers.slice()
    for (const [i, el] of pins.entries()) {
      if (current !== 'home' && current !== 'park') {
        if (!el.hidden) el.hidden = true
        continue
      }
      p.fromArray(locations[i].pos).project(camera)
      const x = (p.x + 1) * width * 0.5,
        y = (1 - p.y) * height * 0.5
      const half = sizes[i].width / 2 + (width < 410 ? 3 : 7)
      const box = { left: x - half, right: x + half, top: y - sizes[i].height - 6, bottom: y + 10 }
      const hidden =
        p.z > 1 ||
        p.z < -1 ||
        box.left < 0 ||
        box.top < 0 ||
        box.right > width ||
        box.bottom > height ||
        boxes.some((other) => overlaps(box, other))
      if (el.hidden !== hidden) el.hidden = hidden
      if (!hidden) {
        el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-100%)'
        boxes.push(box)
      }
    }
    needle.style.transform = 'rotate(' + (-90 + (controls.getAzimuthalAngle() * 180) / Math.PI) + 'deg)'
  }
  // 各相机在 40° 视角下的主体投影范围，以视口高度为单位。只调整投影，
  // 让展开、收起和旋转屏幕都不改动 OrbitControls 的位置、焦点与拆楼状态。
  const framing: Partial<Record<View, [number, number]>> = {
    home: [1.26, 0.72],
    park: [1.2, 0.83],
    house: [1.33, 0.62],
    gate: [1.7, 0.76],
    management: [1.63, 0.88],
    wan: [1.5, 0.74],
    pump: [0.89, 0.77],
    drum: [1.04, 0.78],
    channel: [1.39, 0.83],
    lift: [1.38, 0.82],
    rack: [1.45, 0.71],
  }
  const frame = { x: 0, y: 0, zoom: 1 }
  let last = performance.now()
  function viewport(gap: number, elapsed: number) {
    const walking = walk.zone >= 0
    const side = !walking && splitView && cameraRole === 'side' ? buildings[splitView] : undefined
    const level = splitView && selectedGap ? buildings[splitView].floors[selectedFloor] : undefined
    const [fw, fh] =
      cameraRole === 'detail'
        ? [1.2, 0.78]
        : (side?.side.frame ?? level?.frame ?? framing[current] ?? [1.2, 0.78])
    const availableW = Math.max(1, free.right - free.left) / height
    const availableH = Math.max(1, free.bottom - free.top) / height
    const fov = walking ? (width < height ? 86 : 72) : 40
    const zoom = walking
      ? Math.min(1, Math.max(0.72, availableW * 1.3))
      : Math.min(current === 'home' ? 1.14 : 1, availableW / fw, availableH / fh)
    // setViewOffset 的负横向偏移将光轴移至右侧，正纵向偏移将光轴上移。
    const x = (width - free.left - free.right) / 2
    // 侧视时，抬升高度变化一半即为剖面中点的移动量。跟踪投影中心，
    // 不强制重置用户调整过的视角或距离。
    // 以预设侧视距离计算补偿，不让滚轮改变光轴在屏幕上的位置。
    const dy = side
      ? ((side.height - gap) * 0.5) /
        Math.hypot(
          side.side.eye[0] - side.side.target[0],
          side.side.eye[1] - side.side.target[1],
          side.side.eye[2] - side.side.target[2],
        )
      : 0
    const y = (height - free.top - free.bottom) / 2 + (dy * height * zoom) / (2 * Math.tan(Math.PI / 9))
    const k = snapFrame ? 1 : 1 - Math.exp(-elapsed * 13)
    const approach = (a: number, b: number, tol: number) => (Math.abs(a - b) < tol ? b : a + (b - a) * k)
    frame.x = approach(frame.x, x, 0.25)
    frame.y = approach(frame.y, y, 0.25)
    frame.zoom = approach(frame.zoom, zoom, 0.0003)
    if (
      !snapFrame &&
      camera.view?.offsetX === frame.x &&
      camera.view.offsetY === frame.y &&
      camera.zoom === frame.zoom &&
      camera.fov === fov
    )
      return
    snapFrame = false
    camera.fov = fov
    camera.zoom = frame.zoom
    camera.setViewOffset(width, height, frame.x, frame.y, width, height)
  }
  function render() {
    const now = performance.now(),
      elapsed = Math.min(0.35, (now - last) / 1000),
      dt = paused() ? 0 : elapsed
    last = now
    const gap = lift.sample(now)
    viewport(gap, elapsed)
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
    if (walk.zone < 0) {
      if (!localView() && !transition) controls.minDistance = 2.2
      camera.position.y = Math.max(camera.position.y, lowLimit(camera.position))
    }
    const distance = controls.getDistance()
    let coverBlocksView = false
    if (gap > 0) {
      // 剖面俯视和单机近景不显示上部。转至侧面时恢复整组，便于观察抬升距离。
      const slope = (camera.position.y - controls.target.y) / distance
      const hide = cameraRole === 'detail' ? 1 : T.MathUtils.smoothstep(slope, 0.25, 0.73)
      coverBlocksView = hide < 0.42
      if (raised.reveal(1 - hide * Math.min(1, gap))) water.invalidate()
    }
    const normal = nearPlane(camera.position.y - gap, camera.position.x, distance, walk.zone >= 0)
    const near = localView() ? detailNear(distance, normal) : normal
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
    water.update(s, dt, walk.zone === 2)
    renderer.render(scene, camera)
    if (walk.zone < 0) project()
    drawLabels?.(camera, blockers, width, height, !!transition || coverBlocksView, liveCut)
  }
  render()
  renderer.setAnimationLoop(render)
  return {
    zoom,
    flyTo,
    sideView,
    recenter,
    split,
    go,
    inspect,
    person,
    dispose() {
      root.removeEventListener('wheel', wheel, true)
      raised.dispose()
      person.dispose()
      renderer.setAnimationLoop(null)
      changes.disconnect()
      observer.disconnect()
      controls.dispose()
      renderer.dispose()
    },
  }
}
