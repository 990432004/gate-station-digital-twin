<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Footprints,
  Check,
  Route,
  X,
  Download,
  Pause,
} from 'lucide-vue-next'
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
    <div class="places plate">
      <Footprints :size="18" />
      <button
        v-for="(area, i) in zones"
        :key="i"
        :class="{ chosen: walk.zone === i }"
        @click="emit('jump', i)"
      >
        {{ area.name }}
      </button>
      <button class="leave" @click="emit('jump', -1)"><X />退出</button>
    </div>
    <div class="virtual" v-if="walk.zone === 2">虚拟观察步道 · 高程 −3.30 m</div>
    <section class="inspection plate">
      <div class="stats">
        巡检点 {{ count }} / 16
        <button @click="download" title="导出本次模拟巡检记录" aria-label="导出巡检记录"><Download /></button>
      </div>
      <div class="asset">
        {{ device }}<span>{{ metric }}</span>
      </div>
      <button id="check-in" :class="{ checked: records[id] }" @click="toggle">
        <Check />{{ records[id] ? '已检查 · 撤销' : '标记已检查' }}
      </button>
    </section>
    <div class="pad">
      <button
        v-for="[key, label, icon] in directions"
        :key="key"
        :aria-label="label"
        class="plate"
        @pointerdown.prevent="press($event, key)"
        @lostpointercapture="emit('press', key, false)"
        @contextmenu.prevent
      >
        <component :is="icon" />
      </button>
    </div>
    <div class="route">
      <div class="guidance">
        {{
          walk.blocked
            ? '已到通行边界，请调整方向'
            : walk.auto
              ? '正在沿通道巡检 · 拖动可切换手动漫游'
              : '方向键或 WASD 移动 · 拖动环视'
        }}
      </div>
      <div class="plate">
        <button
          v-for="(_, i) in zone.xs"
          :key="i"
          :class="{ chosen: walk.station === i, done: records[walk.zone + '-' + i] }"
          @click="emit('jump', walk.zone, i)"
        >
          {{ i + 1 }}
        </button>
        <button class="auto" @click="emit('tour')">
          <component :is="walk.auto ? Pause : Route" />{{ walk.auto ? '停止巡游' : '自动巡游' }}
        </button>
      </div>
    </div>
  </div>
</template>
<style scoped>
.virtual {
  position: absolute;
  top: 162px;
  left: var(--gap);
  color: white;
  text-shadow: 0 1px 5px #000;
  background: #081e33a8;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 12px;
}
.patrol {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.places,
.inspection,
.pad,
.route {
  position: absolute;
}
.places,
.route .plate,
.asset,
.stats {
  display: flex;
  align-items: center;
}
.places {
  left: var(--gap);
  top: 100px;
  gap: 4px;
  padding: 6px 7px 6px 16px;
}
.places > svg {
  margin-right: 9px;
  color: #72ceff;
}
button {
  padding: 9px 12px;
  border-radius: 9px;
}
.leave svg,
.stats svg {
  width: 15px;
  height: 15px;
}
.inspection {
  right: var(--gap);
  top: 100px;
  padding: 12px 17px 15px;
  width: 220px;
}
.stats,
.asset {
  justify-content: space-between;
}
.stats {
  font-size: 13px;
  color: #c8def0;
}
.stats button {
  padding: 6px;
}
.asset {
  margin: 7px 0 14px;
  font-size: 15px;
  gap: 12px;
}
.asset span {
  font-size: 13px;
  color: #7fd6ff;
}
#check-in {
  width: 100%;
  background: #1b77e4;
  font-size: 13px;
  padding: 7px;
}
#check-in.checked {
  background: #0b655b;
}
.pad {
  left: var(--gap);
  bottom: 26px;
  display: grid;
  grid-template-columns: repeat(3, 43px);
  gap: 4px;
}
.pad button {
  height: 43px;
  touch-action: none;
  padding: 0;
}
.pad button:active {
  background: #1878de;
}
.pad button:first-child {
  grid-column: 2;
}
.pad button:nth-child(2) {
  grid-column: 1;
}
.route {
  bottom: 28px;
  left: 50%;
  transform: translateX(-50%);
  text-align: center;
}
.route .plate {
  padding: 6px;
  gap: 4px;
}
.guidance {
  font-size: 13px;
  white-space: nowrap;
  margin: 0 0 12px;
  text-shadow:
    0 1px 4px #081620,
    0 1px 8px #001122;
}
.route button {
  height: 37px;
  min-width: 37px;
  position: relative;
}
.done:after {
  content: '';
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #36e5ad;
  position: absolute;
  right: 3px;
  top: 3px;
}
.auto {
  color: #98d8ff;
}
@media (max-width: 780px), (max-height: 540px) {
  .virtual {
    top: 126px;
  }
  .places {
    top: 75px;
    padding: 5px;
    gap: 0;
    left: 12px;
  }
  .places > svg {
    display: none;
  }
  .places button {
    padding: 7px 9px;
    font-size: 13px;
  }
  .route {
    bottom: 14px;
  }
  .guidance {
    margin-bottom: 7px;
    font-size: 12px;
  }
  .route button {
    height: 33px;
    min-width: 31px;
    padding: 0 8px;
    font-size: 13px;
  }
  .pad {
    bottom: 109px;
    left: 14px;
    grid-template-columns: repeat(3, 39px);
  }
  .pad button {
    height: 39px;
  }
  .inspection {
    top: auto;
    bottom: 108px;
    right: 12px;
    width: 170px;
    padding: 7px 11px;
  }
  .asset {
    font-size: 12px;
    gap: 3px;
    margin: 2px 0 6px;
  }
  .asset span,
  .stats {
    font-size: 11px;
  }
  #check-in {
    font-size: 12px;
    padding: 4px;
  }
}
@media (max-height: 540px) {
  .virtual {
    top: 107px;
  }
  .places {
    top: 56px;
  }
  .inspection {
    bottom: auto;
    top: 56px;
  }
  .pad {
    bottom: 15px;
  }
  .route {
    left: 57%;
  }
  .guidance {
    display: none;
  }
}
</style>
