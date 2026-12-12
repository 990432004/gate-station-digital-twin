<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { Vector3, type PerspectiveCamera } from 'three'
import type { State } from './model'
import type { Navigation } from './navigation'
import type { Walk } from './patrol'
import { assets, assetPosition, assetVisible, type Asset } from './assets'
import { Crosshair } from 'lucide-vue-next'

const props = defineProps<{
  state: State
  nav: Navigation
  walk: Walk
  enabled: boolean
  selected?: Asset
  canvas?: HTMLCanvasElement
}>()
const emit = defineEmits<{ pick: [asset: Asset] }>()
const candidates = computed(() => {
  const { nav, walk, selected } = props
  if (walk.zone < 0 && !nav.point) return []
  const cut = nav.cut?.height && walk.zone < 0 ? nav.cut : null
  return assets.filter(
    (a) =>
      selected === a ||
      ((walk.zone >= 0 || a.site === nav.point) && assetVisible(a, cut, walk.zone, nav.view)),
  )
})
type Box = { left: number; right: number; top: number; bottom: number }
type Hit = { asset: Asset; x: number; y: number; size: number; distance: number }
const markers = new Map<string, HTMLElement>()
const hits: Hit[] = []
const p = new Vector3()
function link(a: Asset, el: unknown) {
  if (el instanceof HTMLElement) {
    if (el !== markers.get(a.id)) el.hidden = true
    markers.set(a.id, el)
  } else markers.delete(a.id)
}
function draw(camera: PerspectiveCamera, blockers: Box[], w: number, h: number, blocked: boolean) {
  hits.length = 0
  if (blocked) {
    for (const el of markers.values()) if (!el.hidden) el.hidden = true
    return
  }
  const walking = props.walk.zone >= 0
  const compact = w < 760 || h < 580
  const cut = walking ? null : props.nav.cut
  for (const asset of candidates.value) {
    p.fromArray(assetPosition(asset, props.state, cut, props.walk.zone))
    const distance = p.distanceTo(camera.position)
    p.project(camera)
    if (p.z < -1 || p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || (walking && distance > 22)) {
      const el = markers.get(asset.id)
      if (el && !el.hidden) el.hidden = true
      continue
    }
    const size = (h * camera.projectionMatrix.elements[5] * asset.radius) / (2 * distance)
    hits.push({ asset, x: ((p.x + 1) * w) / 2, y: ((1 - p.y) * h) / 2, size, distance })
  }
  if (!props.enabled) return
  const rank = (a: Hit) => (a.asset === props.selected ? -1 : a.asset.priority)
  hits.sort((a, b) => rank(a) - rank(b) || a.distance - b.distance)
  const boxes = blockers.slice()
  const clear = (b: Box) =>
    b.top > 1 &&
    b.left > 1 &&
    b.bottom < h - 1 &&
    b.right < w - 1 &&
    !boxes.some((e) => e.right > b.left && e.left < b.right && e.bottom > b.top && e.top < b.bottom)
  let count = 0,
    dots = 0
  const max = props.selected ? 1 : walking ? 3 : compact ? 5 : 10
  for (const { asset, x, y, size, distance } of hits) {
    const el = markers.get(asset.id)
    if (!el) continue
    const active = asset === props.selected
    const dot = { left: x - 12, right: x + 12, top: y - 12, bottom: y + 12 }
    const visible = clear(dot) && (active || ((size > 4 || distance < 16) && dots < (compact ? 10 : 22)))
    if (el.hidden === visible) el.hidden = !visible
    if (!visible) continue
    // Keep text clear of adjacent equipment, UI chrome and the asset's anchor.
    const half = Math.min(99, 23 + asset.name.replace(/[\x00-\x7f]{2}/g, 'x').length * 6.8)
    let stem = 0
    if (count < max && (!props.selected || active) && (active || size > 7 || asset.priority === 1)) {
      const dx = Math.max(half + 4 - x, Math.min(w - half - 4 - x, 0))
      for (const length of compact ? [22, 54, -25] : [34, 72, -36, 110]) {
        const edge = y - length
        const box = {
          left: x + dx - half,
          right: x + dx + half,
          top: edge - (length > 0 ? 35 : 3),
          bottom: edge + (length > 0 ? 3 : 35),
        }
        const line = { left: x - 2, right: x + 2, top: Math.min(edge, y), bottom: Math.max(edge, y) }
        if (!clear(box) || !clear(line)) continue
        boxes.push(box, line)
        el.style.setProperty('--shift', dx + 'px')
        stem = length
        count++
        break
      }
    }
    boxes.push(dot)
    if (!stem) dots++
    el.classList.toggle('dot-only', !stem)
    el.classList.toggle('below', stem < 0)
    if (stem) el.style.setProperty('--stem', Math.abs(stem) + 'px')
    el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'
  }
}
defineExpose({ draw })

// Objects are batched by material. Pick against each moving machine's
// projected envelope, keeping orbit drags and two-finger gestures separate.
let down: { x: number; y: number; id: number } | undefined
function begin(e: PointerEvent) {
  down = e.button === 0 && e.isPrimary ? { x: e.clientX, y: e.clientY, id: e.pointerId } : undefined
}
function cancel() {
  down = undefined
}
function moved(e: PointerEvent) {
  if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) cancel()
}
function end(e: PointerEvent) {
  moved(e)
  if (!down || down.id !== e.pointerId || document.querySelector('main.clean')) return
  cancel()
  let best = 1,
    selected: Asset | undefined
  for (const { asset, x, y, size, distance } of hits) {
    const width = Math.min(105, Math.max(10, size))
    const delta = Math.hypot(x - e.clientX, y - e.clientY) / width
    const score = delta + Math.min(0.2, distance * 0.001)
    if (score < best) {
      best = score
      selected = asset
    }
  }
  if (selected) emit('pick', selected)
}
const controller = new AbortController()
onMounted(() => {
  const options = { signal: controller.signal }
  props.canvas?.addEventListener('pointerdown', begin, options)
  props.canvas?.addEventListener('pointermove', moved, options)
  props.canvas?.addEventListener('pointercancel', cancel, options)
  props.canvas?.addEventListener('pointerup', end, options)
})
onBeforeUnmount(() => controller.abort())
</script>

<template>
  <div v-show="enabled" class="markers device-markers">
    <button
      v-for="a in candidates"
      :key="a.id"
      :ref="(el) => link(a, el)"
      :data-asset="a.id"
      :aria-label="'查看' + a.name + '参数'"
      :title="a.name"
      :aria-pressed="a === selected"
      class="device-marker"
      @click="emit('pick', a)"
    >
      <i></i><span><Crosshair />{{ a.name }}</span>
    </button>
  </div>
</template>
<style scoped>
.device-marker {
  --stem: 30px;
  --glow: #57f2ff;
  position: absolute;
  left: -11px;
  top: -11px;
  width: 22px;
  height: 22px;
  padding: 0;
  background: none;
  touch-action: manipulation;
  filter: drop-shadow(0 2px 5px #0023329e);
}
.device-marker[hidden] {
  display: none;
}
.device-marker i {
  display: block;
  width: 11px;
  height: 11px;
  border: 2px solid #ebfeff;
  box-shadow:
    0 0 0 4px #007a9e6b,
    0 0 12px var(--glow);
  background: #06b7d5;
  border-radius: 50%;
}
.device-marker::before {
  content: '';
  position: absolute;
  bottom: calc(50% + 5px);
  width: 1px;
  height: calc(var(--stem) - 5px);
  background: linear-gradient(#f4ffff, var(--glow));
  pointer-events: none;
}
.device-marker span {
  position: absolute;
  bottom: calc(50% + var(--stem));
  left: 50%;
  transform: translateX(calc(-50% + var(--shift, 0px)));
  display: inline-flex;
  align-items: center;
  padding: 5px 10px;
  gap: 6px;
  background: linear-gradient(100deg, #12424cde, #052933da);
  border-block: 1px solid #b8effbb8;
  clip-path: polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px);
  text-shadow: 0 0 4px #81e4ff70;
  border-radius: 1px;
  font-size: 12px;
  white-space: nowrap;
  color: #f3ffff;
}
.device-marker svg {
  color: var(--glow);
  width: 14px;
  height: 14px;
}
.below::before {
  bottom: auto;
  top: calc(50% + 5px);
}
.below span {
  bottom: auto;
  top: calc(50% + var(--stem));
}
.dot-only i {
  width: 8px;
  height: 8px;
  border: 1px solid white;
  box-shadow: 0 0 0 3px #06305280;
}
.dot-only:not(:hover, :focus-visible, [aria-pressed='true'])::before,
.dot-only:not(:hover, :focus-visible, [aria-pressed='true']) span {
  display: none;
}
.device-marker:is(:hover, :focus-visible, [aria-pressed='true']) {
  z-index: 1;
  --glow: #81ffe0;
}
.device-marker:is(:hover, :focus-visible, [aria-pressed='true']) span {
  background: linear-gradient(110deg, #006b85f2, #024356ed);
  border-color: #6dfff7;
  box-shadow:
    0 0 16px #24cbe054,
    inset 0 0 14px #36dfef3d;
}
.device-marker[aria-pressed='true'] i::after {
  content: '';
  position: absolute;
  inset: -3px;
  border: 1.5px solid var(--glow);
  border-radius: 50%;
  animation: ping 2s infinite ease-out;
}
@keyframes ping {
  0% {
    transform: scale(0.6);
  }
  90%,
  100% {
    transform: scale(1.65);
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .device-marker[aria-pressed='true'] i::after {
    animation: none;
  }
}
</style>
