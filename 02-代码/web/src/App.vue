<script setup lang="ts">
import { ref, nextTick, shallowRef, reactive, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import {
  Boxes,
  ChevronLeft,
  ChevronRight,
  Factory,
  Dam,
  Fence,
  Building2,
  Waypoints,
  Map as MapIcon,
  Scan,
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
  Aperture,
  ArrowUpFromLine,
  ArrowDownToLine,
  Waves,
  Gauge,
} from 'lucide-vue-next'
import { start, locations } from './scene'
import { initial, flow, preset, type State, settings, tabs, value, set } from './model'
import { patrolState, zones } from './patrol'
import { navigation, names, tabViews, type Point } from './navigation'
import Destinations from './Destinations.vue'
import Inspection from './Inspection.vue'
import { buildings, type Building } from './floors'
import { assetPosition, type Asset } from './assets'
import DeviceLayer from './DeviceLayer.vue'
import DevicePanel from './DevicePanel.vue'
import EquipmentHud from './EquipmentHud.vue'
import MonitorHud from './MonitorHud.vue'

const sections = {
  monitor: '运行监测',
  navigation: '场景导航',
  equipment: '设备管理',
  catalogue: '设备清单',
  settings: '运行参数',
  inspection: '巡检管理',
} as const
type Section = keyof typeof sections
const icons = { house: Factory, gate: Dam, rack: Fence, management: Building2, wan: Waves, lan: Waypoints }
const overview = ref<'equipment' | 'monitor' | null>('equipment')
const sheet = ref<'left' | 'right' | 'hidden'>('left')
const sheets = computed(() =>
  overview.value === 'monitor' ? ['运行概况', '排水监测'] : ['设备概况', '工单记录'],
)
const sheetBody = ref<HTMLElement>()
const sourceSite = ref<Point | null>(null)
const fromChart = ref(false)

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
  '泵速与进、出水门开度共同影响泵排流量。',
  '单孔净宽 8 m。上游高于下游时，抬门后出现泄流。',
  '每组驱动两套链耙，输送带随最高转速运行。',
  '每台泵设两孔，每孔设工作门和事故门。',
  '运行负荷按额定值的百分比调节。',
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
const layer = ref<InstanceType<typeof DeviceLayer>>()
const selected = shallowRef<Asset>()
const listing = ref(false)
const inDevices = computed(() => listing.value || !!selected.value)
const screen = computed(() => (selected.value ? 'device' : listing.value ? 'catalogue' : nav.screen))
const dashboard = computed(() => (screen.value === 'overview' && !nav.collapsed ? overview.value : null))
const currentSection = computed<Section>(
  () =>
    dashboard.value ||
    (inDevices.value ? 'catalogue' : walk.zone >= 0 ? 'inspection' : nav.params ? 'settings' : 'navigation'),
)
function activate(section: Section) {
  if (!ready.value) return
  if (dashboard.value === section) {
    if (sheet.value === 'hidden') sheet.value = 'left'
    return
  }
  if (section === 'settings' && walk.zone < 0) {
    if (nav.params && !inDevices.value && !nav.collapsed) return
    void toggleSettings()
    return
  }
  if (section === 'catalogue') {
    showDevices()
    return
  }
  if (section === 'inspection' && walk.zone >= 0) {
    leaveDevice()
    listing.value = false
    nav.collapsed = false
    return
  }
  leaveDevice()
  listing.value = false
  if (walk.zone >= 0) nav.inspect(-1)
  nav.params = false
  nav.collapsed = false
  if (section === 'settings') nav.settings()
  else if (section === 'inspection') nav.inspect(Math.max(0, nav.zone))
  else {
    overview.value = section === 'navigation' ? null : section
    sheet.value = 'left'
    if (nav.point) nav.visit(nav.origin)
  }
}
function chartDevice(a: Asset) {
  fromChart.value = true
  selectDevice(a, true)
}
function chartList(site: Point) {
  showDevices()
  sourceSite.value = site
}
function chartSettings(tab: number) {
  nav.settings()
  nav.tab = tab
}
watch(
  [sheet, overview],
  () => {
    if (sheetBody.value) sheetBody.value.scrollTop = 0
  },
  { flush: 'post' },
)
let focused = false
function leaveDevice() {
  fromChart.value = false
  selected.value = undefined
  if (focused && walk.zone < 0) nav.perspective(false)
  focused = false
}
function showDevices() {
  sourceSite.value = null
  viewer?.person.clear()
  leaveDevice()
  listing.value = true
  nav.collapsed = false
}
function selectDevice(a: Asset, locate = false) {
  viewer?.person.clear()
  nav.collapsed = false
  selected.value = a
  if (locate) focusDevice()
}
function focusDevice() {
  const a = selected.value
  if (!a || !viewer) return
  if (walk.zone >= 0 || a.mode === 'patrol') {
    const zone = walk.zone >= 0 ? walk.zone : a.zones[0]
    const x = a.pos(state)[0]
    const station =
      a.station ?? zones[zone].xs.reduce((k, v, i, xs) => (Math.abs(v - x) < Math.abs(xs[k] - x) ? i : k), 0)
    nav.inspect(zone, station)
    viewer.person.lookAt(a.pos(state))
    return
  }
  nav.params = false
  nav.side = false
  if (a.floor !== undefined && a.site in buildings) {
    const b = a.site as Building
    if (nav.point !== b) nav.visit(b)
    if (!nav.cut?.height || nav.cut.floor !== a.floor)
      nav.layers(b, a.floor, nav.cut?.height || buildings[b].height)
  } else if (nav.view !== a.view || nav.cut) nav.visit(a.view, a.station)
  const at = assetPosition(a, state, nav.cut)
  viewer.flyTo(
    at.map((v, i) => v + a.eye[i]),
    at,
  )
  focused = true
}
function backDevice() {
  nav.collapsed = false
  if (fromChart.value && overview.value) {
    leaveDevice()
    if (walk.zone >= 0) nav.inspect(-1)
    nav.visit(nav.origin)
  } else if (selected.value) leaveDevice()
  else listing.value = false
}
async function toggleSettings() {
  const row = selected.value?.rows[0]
  if (inDevices.value) {
    listing.value = false
    leaveDevice()
    nav.params = false
  }
  nav.settings()
  if (row && nav.params) {
    const tab = settings.findIndex((group) => group.includes(row))
    if (tab < 0) return
    nav.tab = tab
    await nextTick()
    if (tab === 4) picked.value = Number(row.key === 'emergency')
    await nextTick()
    const inputs = dock.value?.querySelectorAll<HTMLInputElement>('.parameters input')
    const field = Array.from(inputs ?? []).find((el) => el.ariaLabel === row.label)
    field?.focus({ preventScroll: true })
    field?.scrollIntoView({ block: 'nearest' })
  }
}
const compactName = computed(() => {
  if (selected.value) return selected.value.name
  if (listing.value) return '设备清单'
  if (nav.screen === 'inspection') return '站内巡检'
  if (nav.params) return '运行参数'
  return nav.point ? names[nav.point] : '场景导航'
})
const overviewTitle = computed(() => (overview.value ? sections[overview.value] : '场景导航'))
const backLabel = computed(() => {
  if (!inDevices.value) {
    if (nav.screen === 'point') return overview.value ? '返回' + overviewTitle.value : '全部点位'
    if (nav.params) return '返回' + (nav.point ? names[nav.point] : overviewTitle.value)
    return '退出巡检'
  }
  if (fromChart.value) return '返回' + overviewTitle.value
  if (listing.value && selected.value) return '设备清单'
  if (walk.zone >= 0) return '返回巡检'
  if (nav.params) return '运行参数'
  if (nav.point) return names[nav.point]
  return '返回' + overviewTitle.value
})
function previous() {
  if (inDevices.value) backDevice()
  else if (nav.screen === 'point') nav.visit(nav.origin)
  else nav.back()
}
function showClock() {
  const d = new Date()
  clock.value = d.toLocaleTimeString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' })
  date.value = d.toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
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
    else if (inDevices.value) backDevice()
    else if (dashboard.value) activate('navigation')
    else nav.back()
  } else if (
    !(e.target instanceof HTMLInputElement && e.target.type === 'search') &&
    !e.isComposing &&
    e.key.toLowerCase() === 'h' &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !help.value
  )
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
    viewer = await start(
      canvas.value!,
      state,
      target,
      () => paused.value,
      walk,
      (...args) => layer.value?.draw(...args),
    )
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
  () => [screen.value, nav.point, selected.value?.id],
  () => {
    hover.value = null
    if (dock.value) dock.value.scrollTop = 0
  },
)
</script>

<template>
  <main
    :class="{
      ready,
      dashboard: !!dashboard,
      'sheet-hidden': sheet === 'hidden',
      clean,
      folded: nav.collapsed,
      editing: nav.params && !inDevices,
      'device-mode': inDevices,
      walking: walk.zone >= 0,
    }"
    :style="{ '--dock-height': dockHeight + 'px' }"
  >
    <canvas ref="canvas" aria-label="澥浦闸站三维场景"></canvas>
    <div class="vignette"></div>
    <header class="masthead">
      <div class="brand">
        <h1>澥浦闸站数字孪生可视化平台</h1>
        <div class="en">Xiepu Gate Station Digital Twin Visualization Platform</div>
      </div>
      <nav aria-label="主导航">
        <button
          v-for="(title, key) of sections"
          :key="key"
          :id="'nav-' + key"
          :aria-current="currentSection === key ? 'page' : undefined"
          @click="activate(key)"
        >
          <span>{{ title }}</span>
        </button>
      </nav>
      <div class="status">
        <time title="北京时间"
          >{{ date }} <b>{{ clock }}</b></time
        >
        <button
          class="running"
          :class="{ paused }"
          :title="paused ? '继续运行' : '暂停运行'"
          :aria-label="paused ? '继续运行' : '暂停运行'"
          @click="paused = !paused"
        >
          <i></i><span>{{ paused ? '已暂停' : '运行中' }}</span>
          <component :is="paused ? Play : Pause" fill="currentColor" />
        </button>
        <button class="quiet" aria-label="操作帮助" title="操作帮助" @click="help = true">
          <CircleHelp />
        </button>
      </div>
    </header>
    <div v-if="overview" v-show="dashboard" class="hud" :class="'show-' + sheet">
      <div class="hud-switch">
        <button
          v-for="(side, index) of ['left', 'right'] as const"
          :key="side"
          :aria-pressed="sheet === side"
          @click="sheet = side"
        >
          {{ sheets[index] }}
        </button>
        <button :aria-expanded="sheet !== 'hidden'" @click="sheet = sheet === 'hidden' ? 'left' : 'hidden'">
          <ChevronUp v-if="sheet === 'hidden'" /><ChevronDown v-else />{{
            sheet === 'hidden' ? '展开' : '收起'
          }}
        </button>
      </div>
      <div class="hud-sheet" ref="sheetBody">
        <EquipmentHud
          v-if="overview === 'equipment'"
          :state="state"
          @select="chartDevice"
          @browse="chartList"
        />
        <MonitorHud v-else :state="state" @select="chartDevice" @settings="chartSettings" />
      </div>
    </div>
    <DeviceLayer
      v-if="ready"
      ref="layer"
      :canvas="canvas"
      :enabled="labels && !clean"
      :selected="selected"
      :state="state"
      :nav="nav"
      :walk="walk"
      @pick="selectDevice"
    />
    <div class="markers" v-show="labels && nav.screen === 'overview' && !inDevices">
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
        <span
          ><b><component :is="icons[l.id]" /></b>{{ l.label }}</span
        ><i></i>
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
      v-show="!nav.collapsed && !dashboard"
      id="navigation"
      class="navigator"
      ref="dock"
      :data-screen="screen"
      :aria-label="compactName"
    >
      <div class="dock-heading">
        <h2 class="hud-title">{{ selected ? '设备详情' : compactName }}</h2>
        <button
          v-if="!listing && (!nav.params || selected)"
          class="catalogue"
          title="设备清单"
          aria-label="设备清单"
          @click="showDevices"
        >
          <Boxes />设备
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
      <div v-if="screen !== 'overview'" class="dock-actions">
        <button class="back" @click="previous"><ArrowLeft />{{ backLabel }}</button>
        <template v-if="screen === 'point'">
          <button @click="nav.adjacent(-1)" title="上一个点位" aria-label="上一个点位">
            <ChevronLeft />
          </button>
          <button @click="nav.adjacent(1)" title="下一个点位" aria-label="下一个点位">
            <ChevronRight />
          </button>
        </template>
      </div>
      <DevicePanel
        v-if="inDevices"
        :listing="listing"
        :site="listing ? sourceSite || nav.point : nav.point"
        :zone="walk.zone"
        :selected="selected"
        :state="state"
        :target="target"
        @adjust="adjust"
        @select="selectDevice($event, true)"
        @focus="focusDevice"
      />
      <div v-else-if="walk.zone >= 0" class="visit">
        <Inspection
          :walk="walk"
          :state="state"
          @jump="(zone, station) => nav.inspect(zone, station)"
          @tour="viewer?.person.tour()"
          @direction="(key) => viewer?.person.direction(key)"
          @speed="(value) => viewer?.person.speed(value)"
        />
      </div>
      <div v-else-if="nav.params" class="parameters">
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
        <button
          v-if="dashboard"
          :title="nav.view === 'park' ? '闸站总览' : '周边鸟瞰'"
          :aria-label="nav.view === 'park' ? '闸站总览' : '周边鸟瞰'"
          @click="nav.visit(nav.view === 'park' ? 'home' : 'park')"
        >
          <component :is="nav.view === 'park' ? Scan : MapIcon" />
        </button>
        <button title="放大" aria-label="放大" @click="viewer?.zoom(0.8)"><Plus /></button>
        <button title="缩小" aria-label="缩小" @click="viewer?.zoom(1.25)"><Minus /></button>
        <button
          title="恢复当前视角"
          aria-label="恢复当前视角"
          @click="selected ? focusDevice() : nav.perspective(false)"
        >
          <LocateFixed />
        </button>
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
    <footer aria-label="水情与流量" class="plate" v-show="walk.zone < 0 && !dashboard">
      <div class="readings">
        <div>
          <i class="hud-icon" aria-hidden="true"><ArrowUpFromLine /></i
          ><span
            ><small>上游水位</small><b>{{ state.level.toFixed(2) }}</b> m</span
          >
        </div>
        <div>
          <i class="hud-icon" aria-hidden="true"><ArrowDownToLine /></i
          ><span
            ><small>下游水位</small><b>{{ state.tail.toFixed(2) }}</b> m</span
          >
        </div>
        <div title="按机组转速及进出水门开度估算">
          <i class="hud-icon" aria-hidden="true"><Gauge /></i
          ><span
            ><small>泵排流量</small><b>{{ q }}</b> m³/s</span
          >
        </div>
      </div>
      <button class="tune" id="params" :aria-pressed="nav.params && !inDevices" @click="toggleSettings">
        <SlidersHorizontal />{{ nav.params && !nav.collapsed && !inDevices ? '返回场景' : '运行参数' }}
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
          <h2 class="hud-title">场景操作</h2>
          <button @click="help = false" aria-label="关闭"><X /></button>
        </div>

        <p>
          点选统计图例可筛选设备，点工单可定位设备。从「场景导航」或画面标注选择点位。点选楼层俯看内部，切换侧视后可查看上方楼层的抬升高度。点击设备标签或从「设备」中搜索，可查看运行参数和基础属性。
        </p>
        <p>
          拖动旋转，右键拖动平移。拆楼后将指针放在要看的设备上，用滚轮拉近，用「恢复当前视角」回到整层。触屏支持单指旋转、双指缩放和平移。按
          H 隐藏界面，Esc 逐级返回。
        </p>
        <p>
          打开「运行参数」调节工况，点击「定位」查看设备。巡检时用 WASD、方向键或屏幕方向键移动，按住 Shift
          加速。屏幕方向键点一次持续移动，再点停止。1×、2×、4× 同时调节步行和自动巡游速度。
        </p>
        <p>
          模型依据 2020
          年航拍、总平面与验收报告复原。设备细节和周边景观含推测。为便于观察叶轮，模型中增设了地下步道，实际廊道层高程为
          −8.30 m。运行参数、设备工单及趋势均由本地数据生成，未接入现场系统。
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
