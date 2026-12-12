<script setup lang="ts">
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import {
  MapPinned,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  ChevronUp,
  Maximize,
  Minimize,
  RotateCcw,
  Tags,
  Pause,
  Play,
  Plus,
  Minus,
  SlidersHorizontal,
  X,
  CircleHelp,
  ArrowLeft,
  LocateFixed,
  ChevronRight,
  Aperture,
  Footprints,
  Waves,
  Gauge,
} from 'lucide-vue-next'
import { start, locations } from './scene'
import { initial, flow, preset, type State, settings, tabs, value, set } from './model'
import { patrolState } from './patrol'
import { navigation, names, tabViews, type Point } from './navigation'
import Destinations from './Destinations.vue'
import Inspection from './Inspection.vue'

let viewer: Awaited<ReturnType<typeof start>> | undefined
const walk = reactive(patrolState())
const nav = navigation(() => viewer, walk)
const hover = ref<Point | null>(null)
const dock = ref<HTMLElement>()
const dockHeight = ref(0)
let observer: ResizeObserver
const help = ref(false)
const canvas = ref<HTMLCanvasElement>()
const target = reactive(initial())
const state = reactive<State>({ ...initial(), cut: false })
const ready = ref(false),
  error = ref(''),
  paused = ref(false),
  labels = ref(true),
  full = ref(false)
const clock = ref(''),
  date = ref('')
const info = [
  '水位按报告高程显示，两侧可独立调整。',
  '泵速为演示值，进出水门开度影响估算流量。',
  '单孔净宽 8 m。上游高于下游时，抬门后出现泄流。',
  '每组驱动两套链耙，输送带随最高转速运行。',
  '每台泵设两孔，每孔设工作门和事故门。',
  '按额定运行比例模拟转动及仪表变化。',
  '32 t / 5 t 双梁桥机，位置采用局部坐标。',
  '检修门换孔时自动提升，再横移至目标孔。',
  '万弓塘河采用直升门，岚山采用翻板门。',
]
function adjust(row: Parameters<typeof set>[0], event: Event) {
  set(row, target, Number((event.target as HTMLInputElement).value))
  paused.value = false
}

function reset(i: number) {
  preset(target, i)
  if (i === 1 || i === 2) {
    nav.tab = i === 1 ? 4 : 2
    nav.visit(i === 1 ? 'discharge' : 'gate')
  }
  paused.value = false
}
const compactName = computed(() => {
  if (nav.screen === 'inspection') return '站内巡检'
  if (nav.params) return '运行参数'
  return nav.point ? names[nav.point] : '场景导航'
})
function previous() {
  if (nav.screen === 'point') nav.visit(nav.origin)
  else nav.back()
}
function showClock() {
  const d = new Date()
  clock.value = d.toLocaleTimeString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' })
  date.value = d.toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }).replaceAll('-', '.')
}
let timer: number
function fullscreen() {
  full.value = !!document.fullscreenElement
}
async function toggleFull() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    clean.value = !clean.value
  }
}
const clean = ref(false)

function key(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (help.value) help.value = false
    else if (clean.value) clean.value = false
    else nav.back()
  } else if (e.key.toLowerCase() === 'h' && !e.ctrlKey && !e.metaKey && !e.altKey && !help.value)
    clean.value = !clean.value
}
onMounted(async () => {
  observer = new ResizeObserver(() => {
    dockHeight.value = dock.value?.offsetHeight || 0
  })
  observer.observe(dock.value!)
  showClock()
  timer = window.setInterval(showClock, 1000)
  document.addEventListener('fullscreenchange', fullscreen)
  window.addEventListener('keydown', key)
  try {
    viewer = await start(canvas.value!, state, target, () => paused.value, walk)
    ready.value = true
  } catch (e) {
    error.value = '三维场景加载失败，请检查 WebGL 2 支持及资源连接。'
    console.error(e)
  }
})
onBeforeUnmount(() => {
  observer?.disconnect()
  clearInterval(timer)
  viewer?.dispose()
  document.removeEventListener('fullscreenchange', fullscreen)
  window.removeEventListener('keydown', key)
})
const q = computed(() => Number(flow(state).toFixed(1)))
const fmt = (n: number, step: number, unit: string) =>
  unit === '孔' ? String(Math.round(n) + 1) : n.toFixed(step >= 1 ? 0 : step >= 0.1 ? 1 : 2)
const picked = ref(0)
watch(help, () => {
  viewer?.person.clear()
  walk.auto = false
})
watch(
  () => nav.tab,
  () => {
    picked.value = 0
  },
)

watch(
  () => [nav.screen, nav.point],
  () => {
    hover.value = null
    if (dock.value) dock.value.scrollTop = 0
  },
)
</script>

<template>
  <main
    :class="{ ready, clean, folded: nav.collapsed, editing: nav.params, walking: walk.zone >= 0 }"
    :style="{ '--dock-height': dockHeight + 'px' }"
  >
    <canvas ref="canvas" aria-label="澥浦闸站三维场景"></canvas>
    <div class="vignette"></div>
    <header>
      <div class="brand">
        <svg class="brand-icon" viewBox="0 0 48 44" fill="none" aria-hidden="true">
          <path d="M3 22V5h42v15l-6 3V11h-6v14l-6-2V11h-6v10l-6-2v-8H9v9z" fill="white" />
          <path d="M1 26Q11 19 24 25T47 24v6q-11 7-23 1T1 32Z" fill="#45d6ff" />
          <path d="M1 35Q11 28 24 34T47 33v6q-11 7-23 1T1 41Z" fill="#278eff" />
        </svg>
        <div>
          <h1>澥浦闸站</h1>
          <div class="en">XIEPU GATE STATION</div>
        </div>
        <span class="subtitle">姚江二通道数字孪生系统</span>
      </div>
      <div class="status">
        <button
          class="running plate"
          :class="{ paused }"
          :title="paused ? '继续仿真' : '暂停仿真'"
          @click="paused = !paused"
        >
          <i></i>{{ paused ? '仿真暂停' : '仿真运行'
          }}<component :is="paused ? Play : Pause" :size="13" fill="currentColor" />
        </button>
        <time title="北京时间"
          >{{ date }} <b>{{ clock }}</b></time
        >
        <button class="quiet" aria-label="操作帮助" title="操作帮助" @click="help = true">
          <CircleHelp />
        </button>
      </div>
    </header>
    <div class="markers" v-show="labels && nav.screen === 'overview'">
      <button
        class="pin"
        v-for="l in locations"
        :key="l.id"
        :class="{ linked: hover === l.id }"
        :aria-label="'定位' + l.label"
        @mouseenter="hover = l.id"
        @mouseleave="hover = null"
        @focus="hover = l.id"
        @blur="hover = null"
        @click="nav.visit(l.id)"
      >
        <span>{{ l.label }}<ChevronRight /></span><i></i>
      </button>
    </div>
    <button
      v-show="nav.collapsed"
      class="nav-toggle plate"
      aria-controls="navigation"
      aria-expanded="false"
      @click="nav.collapsed = false"
    >
      <PanelLeftOpen class="desktop" /><ChevronUp class="phone" />{{ compactName }}
    </button>
    <aside
      v-show="!nav.collapsed"
      id="navigation"
      class="navigator plate"
      ref="dock"
      :data-screen="nav.screen"
      :aria-label="compactName"
    >
      <div class="dock-heading">
        <template v-if="nav.screen === 'overview'">
          <MapPinned />
          <h2>场景导航</h2>
        </template>
        <button v-else class="back" @click="previous">
          <ArrowLeft />{{
            nav.screen === 'point'
              ? '全部点位'
              : nav.params
                ? '返回' + (nav.point ? names[nav.point] : '场景导航')
                : '退出巡检'
          }}
        </button>
        <button
          class="fold"
          title="收起面板"
          aria-label="收起面板"
          aria-expanded="true"
          aria-controls="navigation"
          @click="nav.collapsed = true"
        >
          <PanelLeftClose class="desktop" /><ChevronDown class="phone" />
        </button>
      </div>
      <div v-if="walk.zone >= 0" class="visit">
        <div class="site-heading">
          <Footprints class="point-icon" />
          <h2>站内巡检</h2>
        </div>
        <Inspection
          :walk="walk"
          :state="state"
          @jump="(zone, station) => nav.inspect(zone, station)"
          @tour="viewer?.person.tour()"
          @press="(key, on) => viewer?.person.press(key, on)"
        />
      </div>
      <div v-else-if="nav.params" class="parameters">
        <div class="site-heading">
          <SlidersHorizontal class="point-icon" />
          <h2>运行参数</h2>
          <small>模拟</small>
        </div>
        <div class="scenarios">
          <button v-for="(name, i) in ['复位', '满负荷', '开闸', '停机']" :key="name" @click="reset(i)">
            <RotateCcw v-if="!i" :size="13" />{{ name }}
          </button>
        </div>
        <div class="tabs">
          <button
            v-for="(t, i) in tabs"
            :key="t"
            :aria-pressed="nav.tab === i"
            :class="{ chosen: nav.tab === i }"
            @click="nav.tab = i"
          >
            {{ t }}
          </button>
        </div>
        <div class="scroll" :key="nav.tab">
          <p>{{ info[nav.tab] }}</p>
          <div class="locate" :class="{ 'units-row': nav.tab === 1 || nav.tab === 5 }">
            <button @click="nav.visit(tabViews[nav.tab])">
              <LocateFixed :size="15" />定位{{ names[tabViews[nav.tab]] }}
            </button>
            <button v-if="nav.tab === 4" @click="nav.visit('discharge')">观察出水</button>
            <button v-if="nav.tab === 2" @click="nav.visit('sluice')">闸门剖视</button>
            <button v-if="nav.tab === 2" @click="nav.visit('drum')">卷筒近景</button>
            <button v-if="nav.tab === 8" @click="nav.visit('lan')">定位岚山闸</button>
            <button
              v-if="[1, 5].includes(nav.tab)"
              v-for="i in 5"
              :key="i"
              :aria-label="'定位' + i + ' 号机组'"
              :class="{ on: nav.unit === i - 1 && nav.view === tabViews[nav.tab] }"
              @click="nav.visit(tabViews[nav.tab], i - 1)"
            >
              {{ i }}
            </button>
          </div>
          <div v-if="nav.tab === 4" class="locate">
            <button v-for="(n, i) in ['工作门', '事故门']" :class="{ on: picked === i }" @click="picked = i">
              {{ n }}
            </button>
          </div>
          <template v-for="(row, i) in settings[nav.tab]" :key="row.label">
            <label v-if="nav.tab !== 4 || Math.floor(i / 10) === picked">
              <span
                >{{ row.label
                }}<b
                  >{{ fmt(value(row, target), row.step, row.unit) }} <small>{{ row.unit }}</small></b
                ></span
              >
              <input
                type="range"
                :aria-label="row.label"
                :min="row.min"
                :max="row.max"
                :step="row.step"
                :value="value(row, target)"
                :style="{ '--pct': ((value(row, target) - row.min) / (row.max - row.min)) * 100 + '%' }"
                @input="adjust(row, $event)"
              />
            </label>
          </template>
        </div>
        <div class="summary">
          <Aperture :size="16" />运行 {{ state.pumps.filter((p) => p > 0).length }} / 5 台
          <span
            >估算泵排 <strong>{{ q }}</strong> m³/s</span
          >
        </div>
      </div>
      <Destinations v-else :nav="nav" :state="state" :hover="hover" @highlight="hover = $event" />
    </aside>
    <div class="tools" v-show="walk.zone < 0">
      <div class="compass plate" aria-label="指北针">
        <div class="needle">
          <b>N</b
          ><svg viewBox="0 0 20 34" width="19" height="30">
            <path d="M10 0L18 19L10 15L2 19Z" fill="#ff7467" />
            <path d="M10 34L18 19L10 15L2 19Z" fill="white" />
          </svg>
        </div>
      </div>
      <div class="rail plate">
        <button title="放大" aria-label="放大" @click="viewer?.zoom(0.8)"><Plus /></button>
        <button title="缩小" aria-label="缩小" @click="viewer?.zoom(1.25)"><Minus /></button>
        <button title="恢复当前视角" aria-label="恢复当前视角" @click="viewer?.recenter()">
          <LocateFixed />
        </button>
      </div>
      <div class="rail plate">
        <button
          v-show="nav.screen === 'overview'"
          title="显示或隐藏标注"
          :aria-pressed="labels"
          aria-label="标注"
          :class="{ on: labels }"
          @click="labels = !labels"
        >
          <Tags />
        </button>
        <button title="全屏" aria-label="全屏" @click="toggleFull">
          <component :is="full ? Minimize : Maximize" />
        </button>
      </div>
    </div>
    <footer class="plate" v-show="walk.zone < 0">
      <div class="readings">
        <div>
          <Waves /><span
            ><small>上游水位</small><b>{{ state.level.toFixed(2) }}</b> m</span
          >
        </div>
        <div>
          <Waves /><span
            ><small>下游水位</small><b>{{ state.tail.toFixed(2) }}</b> m</span
          >
        </div>
        <div title="按模拟转速及进出水门开度估算">
          <Gauge /><span
            ><small>泵排流量</small><b>{{ q }}</b> m³/s</span
          >
        </div>
      </div>
      <button class="tune" id="params" :aria-pressed="nav.params" @click="nav.settings()">
        <SlidersHorizontal />{{ nav.params && !nav.collapsed ? '返回场景' : '运行参数' }}
      </button>
    </footer>
    <div
      v-if="help"
      class="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="场景操作"
      @click.self="help = false"
    >
      <section class="plate">
        <div class="heading">
          场景操作<button @click="help = false" aria-label="关闭"><X /></button>
        </div>

        <p>
          从「场景导航」或画面标注选择点位。点击楼层可展开楼体，拖动滑块调节抬升高度。用「全部点位」回到列表。
        </p>
        <p>
          拖动旋转，滚轮缩放，右键拖动平移。触屏支持单指旋转、双指缩放和平移。按 H 隐藏界面，Esc 逐级返回。
        </p>
        <p>
          打开「运行参数」调节工况，点击「定位」查看设备。巡检时用 WASD、方向键或屏幕方向键移动，按住 Shift
          加速。退出巡检恢复原视图。
        </p>
        <p>
          模型依据 2020
          年航拍、总平面与验收报告复原。设备细节和周边景观含推测。地下观察步道为虚拟增设，实际廊道层高程为
          −8.30 m。参数仅用于本地演示，未接入现场控制或监测系统。
        </p>
      </section>
    </div>
    <button v-if="clean" class="restore plate" @click="clean = false">显示界面</button>
    <div v-if="!ready" class="loading" role="status">
      <div v-if="!error" class="spin"></div>
      {{ error || '正在载入澥浦闸站' }}
    </div>
  </main>
</template>
