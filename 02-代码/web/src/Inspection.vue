<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowLeft, ArrowRight, ArrowUp, ArrowDown, Check, Route, Download, Pause } from 'lucide-vue-next'
import { zones, type Walk } from './patrol'
import { type State } from './model'
const props = defineProps<{ walk: Walk; state: State }>()
const emit = defineEmits<{
  jump: [zone: number, index?: number]
  tour: []
  press: [key: string, on: boolean]
}>()
const zone = computed(() => zones[props.walk.zone])
const directions = [
  ['KeyW', '前进', ArrowUp],
  ['KeyA', '左移', ArrowLeft],
  ['KeyS', '后退', ArrowDown],
  ['KeyD', '右移', ArrowRight],
] as const
const id = computed(() => props.walk.zone + '-' + props.walk.station)
const metric = computed(() =>
  props.walk.zone === 1
    ? '开度 ' + props.state.gates[props.walk.station].toFixed(2) + ' m'
    : '转速 ' + Math.round(props.state.pumps[props.walk.station]) + ' rpm',
)
const records = ref<Record<string, { area: string; device: string; reading: string; time: string }>>({})
const total = zones.reduce((sum, area) => sum + area.xs.length, 0)
const count = computed(() => Object.keys(records.value).length)
const device = computed(() => String(props.walk.station + 1).padStart(2, '0') + ' 号' + zone.value.asset)
const storeKey = 'xiepu-sim-v1'
try {
  records.value = JSON.parse(sessionStorage.getItem(storeKey) || '{}') || {}
} catch {}
function toggle() {
  if (records.value[id.value]) delete records.value[id.value]
  else
    records.value[id.value] = {
      area: zone.value.name,
      device: device.value,
      reading: metric.value,
      time: new Date().toISOString(),
    }
  try {
    sessionStorage.setItem(storeKey, JSON.stringify(records.value))
  } catch {}
}
function download() {
  const data = { project: '澥浦闸站 · 模拟巡检', records: Object.values(records.value) }
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = '澥浦闸站-模拟巡检.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function press(e: PointerEvent, key: string) {
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  emit('press', key, true)
}
</script>
<template>
  <div class="patrol">
    <div class="places" role="group" aria-label="巡检区域">
      <button
        v-for="(area, i) in zones"
        :key="i"
        :class="{ chosen: walk.zone === i }"
        :aria-pressed="walk.zone === i"
        @click="emit('jump', i)"
      >
        {{ area.name }}
      </button>
    </div>
    <div class="inspection">
      <div class="asset">
        {{ device }}<span>{{ metric }}</span>
      </div>
      <div class="virtual" v-if="walk.zone === 2">虚拟观察步道 · 高程 −3.30 m</div>
      <div class="route" role="group" aria-label="巡检点位">
        <button
          v-for="(_, i) in zone.xs"
          :key="i"
          :class="{ chosen: walk.station === i, done: records[walk.zone + '-' + i] }"
          :aria-label="i + 1 + ' 号' + zone.asset + (records[walk.zone + '-' + i] ? '，已检查' : '')"
          :aria-pressed="walk.station === i"
          @click="emit('jump', walk.zone, i)"
        >
          {{ i + 1 }}
        </button>
      </div>
    </div>
    <div class="actions">
      <button class="auto" :aria-pressed="walk.auto" @click="emit('tour')">
        <component :is="walk.auto ? Pause : Route" />{{ walk.auto ? '停止巡游' : '自动巡游' }}
      </button>
      <button id="check-in" :class="{ checked: records[id] }" :aria-pressed="!!records[id]" @click="toggle">
        <Check />{{ records[id] ? '已检查 · 撤销' : '标记已检查' }}
      </button>
    </div>
    <div class="progress">
      <div class="stats">
        <span aria-live="polite"
          >巡检点 <strong>{{ count }}</strong> / {{ total }}</span
        >
        <button @click="download" title="导出本次模拟巡检记录" aria-label="导出巡检记录">
          <Download />导出记录
        </button>
      </div>
      <div class="track" aria-hidden="true"><div :style="{ width: (count / total) * 100 + '%' }" /></div>
    </div>
    <div class="guidance" :class="{ blocked: walk.blocked }" role="status">
      {{
        walk.blocked
          ? '已到通行边界，请调整方向'
          : walk.auto
            ? '正在自动巡游，拖动可切换为手动'
            : '方向键或 WASD 移动 · 拖动环视'
      }}
    </div>
    <Teleport to="main">
      <div class="pad" role="group" aria-label="移动方向">
        <button
          v-for="[key, label, icon] in directions"
          :key="key"
          :aria-label="label"
          class="plate"
          @pointerdown.prevent="press($event, key)"
          @lostpointercapture="emit('press', key, false)"
          @keydown.enter.space.prevent="emit('press', key, true)"
          @keyup.enter.space.prevent="emit('press', key, false)"
          @blur="emit('press', key, false)"
          @contextmenu.prevent
        >
          <component :is="icon" />
        </button>
      </div>
    </Teleport>
  </div>
</template>
<style scoped>
.patrol {
  display: grid;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
  gap: 15px;
  color: #eff8ff;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.places,
.actions,
.route {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 5px;
}
.patrol button {
  min-width: 0;
  padding: 0 4px;
  height: 36px;
  border-radius: 7px;
  gap: 5px;
  font-size: 13px;
}
.patrol button svg {
  width: 16px;
  height: 16px;
}
.places button,
.route button,
.auto {
  background: #91c5eb18;
  color: #d8e9f8;
}
.places button:hover,
.route button:hover,
.auto:hover,
.auto[aria-pressed='true'] {
  color: #fff;
  background: #74bbfa32;
}
.places .chosen,
.places .chosen:hover {
  color: #93e1ff;
  background: #1589ec33;
  box-shadow: inset 0 0 0 1px #60c5ff70;
}
.asset,
.stats {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}
.asset {
  font-weight: 500;
  font-size: 15px;
}
.asset span {
  color: #73d5ff;
  font-size: 13px;
  font-weight: 400;
}
.virtual,
.guidance {
  font-size: 12px;
  line-height: 18px;
  color: #bdd3e5;
}
.guidance.blocked {
  color: #ffd38e;
}
.route {
  margin-top: 9px;
}
.route button {
  position: relative;
  font-size: 14px;
}
.route .chosen,
#check-in {
  background: #1675dc;
  color: #fff;
}
.route .chosen:hover,
#check-in:hover {
  background: #2586e8;
}
.done::after {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #59e7bd;
  box-shadow: 0 0 0 1px #0a364a66;
  position: absolute;
  right: 4px;
  top: 4px;
}
.actions {
  grid-auto-columns: auto;
  grid-template-columns: 0.92fr 1.08fr;
}
.actions .auto {
  color: #98deff;
}
#check-in.checked {
  background: #0c685f;
}
#check-in.checked:hover {
  background: #107d72;
}
.stats {
  color: #d3e4f1;
  font-size: 13px;
}
.stats strong {
  color: white;
  font-weight: 500;
}
.stats button {
  height: 30px;
  color: #73d5ff;
}
.track {
  height: 4px;
  margin-top: 5px;
  background: #91c5eb26;
  border-radius: 3px;
  overflow: hidden;
}
.track > div {
  background: #73d5ff;
  height: 100%;
  transition: width 180ms;
}
.pad {
  position: absolute;
  right: var(--gap, 20px);
  bottom: calc(var(--bottom-nav, 0) * var(--dock-height, 0px) + 20px);
  display: grid;
  grid-template-columns: repeat(3, var(--step));
  --step: 44px;
  gap: 5px;
  pointer-events: none;
}
.pad button {
  height: var(--step);
  touch-action: none;
  pointer-events: auto;
  padding: 0;
  border-radius: 9px;
  color: #eff8ff;
  background: #0a233ee8;
  border: 1px solid #abdcff57;
}
.pad button:hover {
  background: #164a78;
}
.pad button:active {
  background: #1675dc;
}
:global(main.clean > .pad) {
  display: none;
}
.pad button:first-child {
  grid-column: 2;
}
.pad button:nth-child(2) {
  grid-column: 1;
}
@media (max-width: 760px), (max-height: 620px) {
  .patrol {
    gap: 7px;
  }
  .patrol button {
    height: 34px;
  }
  .route {
    margin-top: 5px;
  }
  .asset {
    font-size: 14px;
    line-height: 20px;
  }
  .stats button {
    height: 26px;
  }
  .track {
    margin-top: 2px;
  }
  .pad {
    --step: 38px;
    right: 12px;
    gap: 4px;
  }
}
</style>
