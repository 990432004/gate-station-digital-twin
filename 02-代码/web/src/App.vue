<script setup lang="ts">
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import {
  Scan,
  Map,
  Factory,
  Waves,
  Layers3,
  Layers,
  ChevronsUp,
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
} from 'lucide-vue-next'
import { start, locations, type View } from './scene'
import { initial, flow, preset, type State, tabs, settings, value, set } from './model'
import { patrolState } from './patrol'
import { buildings, type Building } from './floors'
import Inspection from './Inspection.vue'
const walk = reactive(patrolState())
function inspect(zone: number, station = 0) {
  splitOpen.value = false
  panel.value = false
  viewer?.inspect(zone, station)
}
const canvas = ref<HTMLCanvasElement>()
const target = reactive(initial())
const state = reactive<State>({ ...initial(), cut: false })
const ready = ref(false),
  error = ref(''),
  paused = ref(false),
  labels = ref(true),
  full = ref(false)
const panel = ref(false),
  help = ref(false),
  tab = ref(0),
  active = ref<View>('home'),
  focus = ref(2)
const clock = ref(''),
  date = ref('')
const nav = [
  { id: 'home', label: '闸站总览', icon: Scan },
  { id: 'park', label: '周边鸟瞰', icon: Map },
  { id: 'house', label: '主泵房', icon: Factory },
  { id: 'gate', label: '水闸', icon: Waves },
  { id: 'channel', label: '机组剖视', icon: Layers3 },
] as const
const names: Record<View, string> = {
  home: '闸站总览',
  park: '周边鸟瞰',
  house: '主泵房',
  gate: '澥浦水闸',
  rack: '清污机桥',
  management: '管理房',
  channel: '地下机组',
  pump: '竖井贯流泵',
  outlet: '出水快速门',
  discharge: '泵站出水口',
  aux: '辅机设备',
  lift: '桥式起重机',
  service: '检修闸门',
  drum: '卷筒钢丝绳',
  sluice: '工作闸门',
  wan: '万弓塘河新闸',
  lan: '岚山排水闸',
}
const cam: View[] = ['home', 'pump', 'gate', 'rack', 'outlet', 'aux', 'lift', 'service', 'wan']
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
let viewer: Awaited<ReturnType<typeof start>> | undefined
const splitOpen = ref(false)
const selected = ref<Building>('house')
const level = ref(0)
const gap = ref<number>(buildings.house.height)
const spec = computed(() => buildings[selected.value])
const canSplit = computed(() => active.value in buildings)
function openSplit(id: Building = canSplit.value ? (active.value as Building) : 'house') {
  panel.value = false
  splitOpen.value = true
  active.value = selected.value = id
  level.value = id === 'management' ? 2 : id === 'wan' ? 0 : 1
  changeHeight(spec.value.height)
}
function changeHeight(height: number, manual = false) {
  gap.value = height
  viewer?.split(selected.value, level.value, height, manual)
}
function chooseFloor(index: number) {
  level.value = index
  changeHeight(gap.value || spec.value.height)
}
function go(v: View) {
  splitOpen.value = false
  active.value = v
  viewer?.go(v, false, focus.value)
}
function openTab(i: number, move = true) {
  tab.value = i
  help.value = false
  panel.value = true
  if (move) go(cam[i])
}
function panelToggle() {
  if (splitOpen.value) go(active.value)
  if (panel.value) panel.value = false
  else {
    const id = active.value
    openTab(
      (
        { house: 1, gate: 2, sluice: 2, drum: 2, discharge: 4, channel: 1, lan: 8 } as Partial<
          Record<View, number>
        >
      )[id] ?? Math.max(0, cam.indexOf(id)),
      false,
    )
  }
}
function select(v: View) {
  panel.value = false
  go(v)
}
function chooseUnit(i: number) {
  focus.value = i
  go(tab.value === 5 ? 'aux' : 'pump')
}
function showHoist() {
  openTab(2, false)
  go('sluice')
}
function focusPump(i: number) {
  focus.value = i
  go('pump')
}
function adjust(row: Parameters<typeof set>[0], event: Event) {
  set(row, target, Number((event.target as HTMLInputElement).value))
  paused.value = false
}
function reset(i: number) {
  preset(target, i)
  if (i === 1) {
    openTab(4, false)
    go('discharge')
  } else if (i === 2) openTab(2)
  paused.value = false
}
function ctrlTab(i: number) {
  openTab(i)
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
    if (!help.value && !clean.value) {
      if (walk.zone >= 0) inspect(-1)
      else if (splitOpen.value) go(active.value)
    }
    help.value = false
    panel.value = false
    clean.value = false
  }
  if (e.key.toLowerCase() === 'h' && !e.ctrlKey && !e.metaKey) clean.value = !clean.value
}
onMounted(async () => {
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
watch(tab, () => {
  picked.value = 0
})
</script>

<template>
  <main :class="{ ready, clean, editing: panel || splitOpen, walking: walk.zone >= 0 }">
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
    <div class="markers" v-show="labels && !panel && !splitOpen">
      <button
        class="pin"
        v-for="l in locations"
        :key="l.id"
        @click="select(l.id)"
        :aria-label="'定位' + l.label"
      >
        <span>{{ l.label }}<ChevronRight :size="14" /></span><i></i>
      </button>
    </div>
    <div class="tools">
      <button class="compass plate" title="复位视角" aria-label="复位视角" @click="select('home')">
        <div class="needle">
          <b>N</b
          ><svg viewBox="0 0 20 34" width="19" height="30">
            <path d="M10 0L18 19L10 15L2 19Z" fill="#ff7467" />
            <path d="M10 34L18 19L10 15L2 19Z" fill="white" />
          </svg>
        </div>
      </button>
      <div class="rail plate">
        <button title="放大" aria-label="放大" @click="viewer?.zoom(0.8)"><Plus /></button>
        <button title="缩小" aria-label="缩小" @click="viewer?.zoom(1.25)"><Minus /></button>
        <button title="恢复当前视角" aria-label="恢复当前视角" @click="go(active)"><LocateFixed /></button>
      </div>
      <div class="rail plate">
        <button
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
    <div
      v-if="!panel && !splitOpen && (active === 'home' || active === 'park')"
      class="context plate layer-entry"
    >
      <button id="layers" @click="openSplit()"><Layers />分层拆楼</button>
    </div>
    <div v-if="!panel && !splitOpen && active !== 'home' && active !== 'park'" class="context plate">
      <button @click="go('home')" aria-label="返回"><ArrowLeft :size="17" /></button>{{ names[active] }}
      <template v-if="state.cut">
        <button v-if="active !== 'channel'" @click="go('channel')">全部机组</button>
        <button
          v-for="i in 5"
          :key="i"
          :class="{ on: active === 'pump' && focus === i - 1 }"
          @click="focusPump(i - 1)"
        >
          {{ i }} 号
        </button>
      </template>
      <button v-else-if="active === 'house'" class="on" @click="go('channel')">查看剖视</button>
      <button v-else-if="active === 'gate'" class="on" @click="showHoist">查看启闭机</button>
      <button v-if="canSplit" class="on" @click="openSplit()"><Layers :size="15" />分层拆楼</button>
    </div>
    <footer>
      <div class="readings">
        <div>
          <small>上游水位</small><b>{{ state.level.toFixed(2) }}</b> m
        </div>
        <div>
          <small>下游水位</small><b>{{ state.tail.toFixed(2) }}</b> m
        </div>
        <div title="按模拟转速和出水开度估算">
          <small>泵排流量</small><b>{{ q }}</b> m³/s
        </div>
      </div>
      <nav class="plate">
        <button
          v-for="v in nav"
          :id="v.id"
          :key="v.id"
          :class="{ chosen: active === v.id || (v.id === 'channel' && state.cut) }"
          @click="select(v.id)"
        >
          <component :is="v.icon" />{{ v.label }}
        </button>
        <button id="inspect" @click="inspect(0)"><Footprints />站内巡检</button>
      </nav>
      <button class="tune" id="params" @click="panelToggle">
        <SlidersHorizontal :size="19" />{{ panel ? '收起参数' : '运行参数' }}
      </button>
    </footer>

    <Inspection
      v-if="walk.zone >= 0"
      :walk="walk"
      :state="state"
      @jump="inspect"
      @tour="viewer?.person.tour()"
      @press="(key, on) => viewer?.person.press(key, on)"
    />
    <aside v-if="splitOpen" class="plate levels" aria-label="分层拆楼">
      <div class="heading">
        <Layers :size="19" />分层拆楼
        <button aria-label="关闭拆楼" @click="go(active)"><X /></button>
      </div>
      <div class="scroll">
        <div class="buildings">
          <button
            v-for="(site, id) in buildings"
            :key="id"
            :aria-pressed="id === selected"
            :class="{ chosen: id === selected }"
            @click="openSplit(id)"
          >
            {{ site.title }}
          </button>
        </div>
        <div class="floor-title">查看楼层</div>
        <div class="floor-options">
          <button
            v-for="(row, i) in spec.floors"
            :key="row.name"
            :aria-pressed="level === i"
            :class="{ on: level === i }"
            @click="chooseFloor(i)"
          >
            {{ row.name }}<small>{{ row.mark }}</small>
          </button>
        </div>
        <label>
          <span
            >上方{{ level === 0 ? '屋盖' : '楼层' }}抬升<b>{{ gap }} <small>m</small></b></span
          >
          <input
            type="range"
            aria-label="抬升高度"
            min="0"
            :max="spec.max"
            step="1"
            :value="gap"
            :style="{ '--pct': (gap / spec.max) * 100 + '%' }"
            @input="changeHeight(Number(($event.target as HTMLInputElement).value), true)"
          />
        </label>
      </div>
      <div class="scenarios">
        <button @click="changeHeight(0)"><RotateCcw />复位</button>
        <button class="expand" @click="changeHeight(spec.height)"><ChevronsUp />整体抬升</button>
      </div>
    </aside>
    <aside class="plate" v-if="panel">
      <div class="heading">
        <SlidersHorizontal :size="19" />运行参数<span>模拟</span
        ><button @click="panel = false" aria-label="关闭参数"><X /></button>
      </div>
      <div class="scenarios">
        <button v-for="(name, i) in ['复位', '满负荷', '开闸', '停机']" :key="name" @click="reset(i)">
          <RotateCcw v-if="!i" :size="13" />{{ name }}
        </button>
      </div>
      <div class="tabs">
        <button v-for="(t, i) in tabs" :key="t" :class="{ chosen: tab === i }" @click="ctrlTab(i)">
          {{ t }}
        </button>
      </div>
      <div class="scroll" :key="tab">
        <p>{{ info[tab] }}</p>
        <div class="locate">
          <button @click="go(cam[tab])"><LocateFixed :size="15" />定位{{ names[cam[tab]] }}</button>
          <button v-if="tab === 4" @click="go('discharge')">观察出水</button>
          <button v-if="tab === 2" @click="go('sluice')">闸门剖视</button>
          <button v-if="tab === 2" @click="go('drum')">卷筒近景</button>
          <button v-if="tab === 8" @click="go('lan')">定位岚山闸</button>
          <button
            v-if="[1, 5].includes(tab)"
            v-for="i in 5"
            :key="i"
            :class="{ on: focus === i - 1 && active === cam[tab] }"
            @click="chooseUnit(i - 1)"
          >
            {{ i }}
          </button>
        </div>
        <div v-if="tab === 4" class="locate">
          <button v-for="(n, i) in ['工作门', '事故门']" :class="{ on: picked === i }" @click="picked = i">
            {{ n }}
          </button>
        </div>
        <template v-for="(row, i) in settings[tab]" :key="row.label">
          <label v-if="tab !== 4 || Math.floor(i / 10) === picked">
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
    </aside>
    <div v-if="help" class="backdrop" @click.self="help = false">
      <section class="plate">
        <div class="heading">
          场景操作<button @click="help = false" aria-label="关闭"><X /></button>
        </div>
        <p>拖动旋转，滚轮缩放，右键拖动平移。触屏可单指旋转、双指缩放或平移。点选场景标注可飞往对应建筑。</p>
        <p>点击「分层拆楼」，选择楼体和要查看的楼层。拖动滑块可整体抬升上方楼层与屋盖，点击「复位」收拢。</p>
        <p>
          打开「运行参数」切换工况或单独调节设备。点击「机组剖视」后选择机号，可观察叶轮转动。按 H
          可隐藏界面，Esc 返回。
        </p>
        <p>
          「站内巡检」可在三处空间漫游。用 WASD、方向键或屏幕方向键移动，按住 Shift
          加速。拖动环视，点编号到达巡检点，按 Esc 退出。
        </p>
        <p>
          模型依据 2020
          年航拍、总平面与验收报告复原。设备细节和周边景观含推测。地下观察步道为虚拟增设，实际廊道层高程为
          −8.30 m。参数仅用于本地演示，未接入现场控制或监测系统。
        </p>
      </section>
    </div>
    <button v-if="clean" class="restore plate" @click="clean = false">显示界面</button>
    <div v-if="!ready" class="loading">
      <div v-if="!error" class="spin"></div>
      {{ error || '正在载入澥浦闸站' }}
    </div>
  </main>
</template>
