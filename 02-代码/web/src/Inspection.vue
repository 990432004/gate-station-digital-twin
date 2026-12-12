<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowLeft, ArrowRight, ArrowUp, ArrowDown, Check, Route, Download, Pause } from 'lucide-vue-next'
import { zones, patrolSpeeds, type Walk } from './patrol'
import { type State } from './model'
const props = defineProps<{ walk: Walk; state: State }>()
const emit = defineEmits<{
  jump: [zone: number, index?: number]
  tour: []
  direction: [key: string]
  speed: [value: number]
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
  const data = { project: '澥浦闸站 · 巡检', records: Object.values(records.value) }
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = '澥浦闸站-巡检.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const moving = computed(() => directions.find(([code]) => code === props.walk.direction)?.[1])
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
      <div class="virtual" v-if="walk.zone === 2">叶轮观察步道 · 高程 −3.30 m</div>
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
    <div class="speeds" role="group" aria-label="巡检倍速">
      <span>巡检倍速</span>
      <button
        v-for="rate in patrolSpeeds"
        :key="rate"
        :aria-pressed="walk.speed === rate"
        :class="{ chosen: walk.speed === rate }"
        @click="emit('speed', rate)"
      >
        {{ rate }}×
      </button>
    </div>
    <div class="progress">
      <div class="stats">
        <span aria-live="polite"
          >巡检点 <strong>{{ count }}</strong> / {{ total }}</span
        >
        <button @click="download" title="导出本次巡检记录" aria-label="导出巡检记录">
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
            : moving
              ? '正在' + moving + '，再次点击同一方向停止'
              : '点按方向键启停 · WASD 移动 · 拖动环视'
      }}
    </div>
    <Teleport to="main">
      <div class="pad" role="group" aria-label="移动方向">
        <button
          v-for="[key, label, icon] in directions"
          :key="key"
          :aria-label="label"
          class="plate"
          :class="{ moving: walk.direction === key }"
          :aria-pressed="walk.direction === key"
          :title="walk.direction === key ? '停止' + label : '持续' + label"
          @click="emit('direction', key)"
          @keydown.enter="$event.repeat && $event.preventDefault()"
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
  gap: 12px;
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
  background: var(--tint);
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
  color: var(--accent);
  font-size: 13px;
  font-weight: 400;
}
.virtual,
.guidance {
  font-size: 12px;
  line-height: 18px;
  color: var(--muted);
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
  color: var(--accent);
}
#check-in.checked {
  background: #0c685f;
}
#check-in.checked:hover {
  background: #107d72;
}
.speeds {
  display: grid;
  align-items: center;
  grid-template-columns: 1.3fr repeat(3, 1fr);
  gap: 5px;
  color: #d3e4f1;
  font-size: 13px;
}
.speeds button {
  height: 32px;
  background: var(--tint);
}
.speeds button:hover {
  background: #54c6ff30;
}
.speeds .chosen {
  background: #118ac438;
  color: #a1eaff;
  box-shadow: inset 0 0 0 1px #52d5ff88;
  font-weight: 500;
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
  color: var(--accent);
}
.track {
  height: 4px;
  margin-top: 5px;
  background: #91c5eb26;
  border-radius: 3px;
  overflow: hidden;
}
.track > div {
  background: var(--accent);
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
  touch-action: manipulation;
  pointer-events: auto;
  padding: 0;
  border-radius: 9px;
  color: #eff8ff;
  backdrop-filter: blur(14px) saturate(130%);
  background: linear-gradient(145deg, #123951dd, #061e33ea);
  border: 1px solid #97e1ff6e;
  box-shadow:
    inset 0 1px 0 #d5f4ff17,
    0 3px 12px #03213938;
}
.pad button:hover {
  background: #164a78;
}
.pad button:active,
.pad button.moving {
  color: white;
  background: linear-gradient(145deg, #0c9ddc, #0861bc);
  border-color: #a7ebff;
  box-shadow:
    0 0 16px #0ab4ff6b,
    inset 0 0 0 1px #65e4ff96;
}
.pad button.moving svg {
  stroke-width: 3;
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
    gap: 5px;
  }
  .patrol button {
    height: 34px;
  }
  .speeds button {
    height: 30px;
  }
  .route {
    margin-top: 4px;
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
