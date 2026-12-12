<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { Vector3, type PerspectiveCamera } from 'three'
import type { State } from './model'
import type { Cut } from './floors'
import type { Navigation } from './navigation'
import type { Walk } from './patrol'
import { assets, assetPosition, assetVisible, type Asset } from './assets'
import { labelLayout, labelHeight, labelStem, type Box } from './labels'
import {
  ArrowUpFromLine,
  Cog,
  Dam,
  Droplets,
  Fan,
  Fence,
  Gauge,
  Monitor,
  Waves,
  Wind,
  Zap,
} from 'lucide-vue-next'

const icons: Record<string, typeof Cog> = {
  主泵机组: Cog,
  电气控制: Zap,
  廊道设施: Gauge,
  水闸启闭: Dam,
  出水门: Dam,
  检修起吊: ArrowUpFromLine,
  辅机系统: Gauge,
  供水管路: Droplets,
  通风设施: Wind,
  清污系统: Fence,
  水位观测: Waves,
  万弓塘河: Dam,
  岚山排水闸: Dam,
  办公终端: Monitor,
}

function deviceIcon(a: Asset) {
  if (/^(pump|impeller)-/.test(a.id)) return Fan
  if (a.id.includes('hoist')) return ArrowUpFromLine
  if (/^(drive|drum|wan-motor|wan-drum)-/.test(a.id)) return Cog
  if (a.id.startsWith('dial-')) return Gauge
  return icons[a.group] ?? Cog
}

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
  // Use catalogue order for equal priorities, independent of camera distance.
  const rank = (a: Asset) => (selected === a ? 0 : a.priority)
  return assets
    .filter(
      (a) =>
        selected === a ||
        ((walk.zone >= 0 || a.site === nav.point) && assetVisible(a, cut, walk.zone, nav.view)),
    )
    .sort((a, b) => rank(a) - rank(b))
})
type Hit = { asset: Asset; x: number; y: number; size: number; distance: number }
const markers = new Map<string, HTMLElement>()
const hits: Hit[] = []
const p = new Vector3()
// Measure the styled text when its size changes, without reading DOM layout every frame.
const widths = new WeakMap<Element, number>()
const observer = new ResizeObserver((entries) => {
  for (const e of entries) {
    const width = e.borderBoxSize[0]?.inlineSize
    if (width) widths.set(e.target, width)
  }
})
function link(a: Asset, el: unknown) {
  const previous = markers.get(a.id)
  if (previous === el) return
  if (previous) observer.unobserve(previous.querySelector('span')!)
  if (el instanceof HTMLElement) {
    el.hidden = true
    markers.set(a.id, el)
    observer.observe(el.querySelector('span')!)
  } else markers.delete(a.id)
}
function draw(
  camera: PerspectiveCamera,
  blockers: Box[],
  w: number,
  h: number,
  blocked: boolean,
  cut: Cut | null,
) {
  hits.length = 0
  if (blocked) {
    for (const el of markers.values()) if (!el.hidden) el.hidden = true
    return
  }
  const walking = props.walk.zone >= 0
  const compact = w < 760 || h < 580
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
  const labels = []
  for (const { asset, x, y, size, distance } of hits) {
    const el = markers.get(asset.id)
    if (!el) continue
    const active = asset === props.selected
    if (!active && size <= 4 && distance >= 16) {
      if (!el.hidden) el.hidden = true
      continue
    }
    const showName = active || (!props.selected && (size > 7 || asset.priority === 1))
    const width = widths.get(el.lastElementChild!) ?? 60 + asset.name.length * 13
    labels.push({ el, x, y, width, showName })
  }
  const visibility = labelLayout(labels, blockers, w, h, walking ? 3 : compact ? 5 : 10, compact ? 10 : 22)
  for (const [index, { el, x, y }] of labels.entries()) {
    const mode = visibility[index]
    const hidden = mode === 'hidden'
    if (el.hidden !== hidden) el.hidden = hidden
    if (hidden) continue
    el.classList.toggle('dot-only', mode !== 'label')
    el.classList.toggle('clipped', mode === 'dot')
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
onBeforeUnmount(() => {
  controller.abort()
  observer.disconnect()
})
</script>

<template>
  <div
    v-show="enabled"
    class="markers device-markers"
    :style="{ '--stem': labelStem + 'px', '--label-height': labelHeight + 'px' }"
  >
    <button
      v-for="a in candidates"
      :key="a.id"
      :ref="(el) => link(a, el)"
      :data-asset="a.id"
      :aria-label="'查看' + a.name + '参数'"
      :aria-pressed="a === selected"
      class="device-marker"
      @click="emit('pick', a)"
    >
      <i></i>
      <span
        ><b><component :is="deviceIcon(a)" /></b>{{ a.name }}</span
      >
    </button>
  </div>
</template>
<style scoped>
.device-marker {
  --glow: #77eaff;
  --ink: #d1faff;
  position: absolute;
  left: -11px;
  top: -11px;
  width: 22px;
  height: 22px;
  padding: 0;
  background: none;
  touch-action: manipulation;
  filter: drop-shadow(0 2px 4px #0427329e);
}
.device-marker[hidden] {
  display: none;
}
.device-marker i {
  width: 10px;
  height: 10px;
  border: 2px solid #edffff;
  background: #1096b1;
  border-radius: 50%;
  box-shadow:
    0 0 0 3px #00648294,
    0 0 10px var(--glow);
}
.device-marker::before {
  content: '';
  position: absolute;
  bottom: calc(50% + 5px);
  width: 2px;
  height: calc(var(--stem) - 5px);
  background: linear-gradient(white, var(--glow));
  box-shadow: 0 0 4px #086787bd;
  pointer-events: none;
}
.device-marker span {
  position: absolute;
  bottom: calc(50% + var(--stem));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  width: max-content;
  height: var(--label-height);
  padding-right: 17px;
  gap: 7px;
  background: linear-gradient(108deg, #175568e8, #092f3ce6 52%, #274d59cf);
  box-shadow:
    inset 0 1px var(--ink),
    inset 0 -1px #a2e9f5ce;
  clip-path: polygon(7px 0, calc(100% - 7px) 0, 100% 50%, calc(100% - 7px) 100%, 7px 100%, 0 50%);
  color: #f1feff;
  font:
    700 12px/1 'PingFang SC',
    'Microsoft YaHei',
    'Noto Sans CJK SC',
    sans-serif;
  letter-spacing: 0.055em;
  text-shadow: 0 0 5px #7cddffa6;
}
.device-marker span::after {
  content: '';
  position: absolute;
  right: 7px;
  bottom: 3px;
  width: 3px;
  height: 7px;
  transform: skew(-27deg);
  background: var(--glow);
  box-shadow: -5px 0 #aaf2ff72;
}
.device-marker b {
  display: grid;
  place-items: center;
  position: relative;
  width: 39px;
  height: 100%;
  color: var(--ink);
  background: currentColor;
  clip-path: polygon(7px 0, calc(100% - 7px) 0, 100% 50%, calc(100% - 7px) 100%, 7px 100%, 0 50%);
}
.device-marker b::before {
  content: '';
  position: absolute;
  inset: 1px 2px;
  background: linear-gradient(135deg, #144254, #427982);
  clip-path: inherit;
}
.device-marker svg {
  position: relative;
  width: 16px;
  height: 16px;
  stroke-width: 2.2;
  filter: drop-shadow(0 0 4px var(--glow));
}
.dot-only i {
  width: 8px;
  height: 8px;
  border: 1px solid white;
  box-shadow: 0 0 0 3px #06305280;
}
.dot-only:is(.clipped, :not(:hover, :focus-visible))::before,
.dot-only:is(.clipped, :not(:hover, :focus-visible)) span {
  visibility: hidden;
}
.device-marker:is(:hover, :focus-visible, [aria-pressed='true']) {
  z-index: 1;
  --glow: #adfbff;
  --ink: #edffff;
}
.device-marker:is(:hover, :focus-visible, [aria-pressed='true']) span {
  background: linear-gradient(110deg, #1b96a8f5, #044f60f2);
  box-shadow:
    inset 0 0 10px #8bffff8c,
    inset 0 1px var(--ink),
    inset 0 -1px var(--glow);
}
.device-marker[aria-pressed='true'] {
  --glow: #ffce75;
}
.device-marker[aria-pressed='true'] i {
  background: var(--glow);
  box-shadow:
    0 0 0 3px #073943aa,
    0 0 12px var(--glow);
}
.device-marker[aria-pressed='true'] i::after {
  content: '';
  position: absolute;
  inset: 0;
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
