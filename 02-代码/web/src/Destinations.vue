<script setup lang="ts">
import { computed } from 'vue'
import {
  Scan,
  Map,
  Factory,
  Waves,
  Building2,
  Fence,
  Dam,
  Waypoints,
  Layers,
  View as ViewIcon,
  ChevronLeft,
  ChevronRight,
  ChevronsUp,
  Footprints,
  RotateCcw,
  LocateFixed,
} from 'lucide-vue-next'
import { buildings, type Building } from './floors'
import { groups, names, type Navigation, type Point } from './navigation'
import type { State } from './model'
import type { View } from './scene'

const props = defineProps<{ nav: Navigation; state: State; hover: Point | null }>()
const emit = defineEmits<{ highlight: [point: Point | null] }>()
const icons = { house: Factory, gate: Dam, rack: Fence, management: Building2, wan: Waves, lan: Waypoints }
const building = (id: Point) => (id in buildings ? (id as Building) : null)
const point = computed(() => props.nav.point)
const spec = computed(() => (point.value ? building(point.value) : null))
function levels(id: Point) {
  const key = building(id)
  return key ? buildings[key].floors.length : 0
}
const perspectives = computed(() => {
  const id = point.value
  if (!id) return []
  const options: { id: View; label: string }[] = [{ id, label: '整体外观' }]
  if (id === 'house')
    options.push({ id: 'channel', label: '机组剖视' }, { id: 'discharge', label: '泵站出水' })
  if (id === 'gate') options.push({ id: 'sluice', label: '闸门剖视' }, { id: 'drum', label: '卷筒近景' })
  return options
})
const unitView = computed(() => ['channel', 'pump', 'aux'].includes(props.nav.view))
const additional = computed(
  () => !perspectives.value.some((p) => p.id === props.nav.view) && props.nav.view !== 'pump',
)
function openLevel(i: number) {
  if (spec.value) props.nav.layers(spec.value, i, props.nav.cut?.height || buildings[spec.value].height)
}
function height(n: number, manual = false) {
  if (spec.value && props.nav.cut) props.nav.layers(spec.value, props.nav.cut.floor, n, manual)
}
const activeLabel = computed(() =>
  props.nav.zone === 2
    ? '地下泵廊巡检'
    : props.nav.zone === 1
      ? '启闭机房巡检'
      : point.value
        ? '主泵房巡检'
        : '站内巡检',
)
</script>
<template>
  <div v-if="!point" class="directory">
    <div class="switch">
      <button
        v-for="v in ['home', 'park'] as const"
        :key="v"
        :id="v"
        :aria-pressed="nav.view === v"
        @click="nav.visit(v)"
      >
        <component :is="v === 'home' ? Scan : Map" />{{ names[v] }}
      </button>
    </div>
    <div v-for="group in groups" :key="group.name" class="point-group">
      <h3>{{ group.name }}</h3>
      <div class="point-list">
        <button
          v-for="id in group.points"
          :key="id"
          :id="id"
          :class="{ linked: hover === id }"
          @mouseenter="emit('highlight', id)"
          @mouseleave="emit('highlight', null)"
          @focus="emit('highlight', id)"
          @blur="emit('highlight', null)"
          @click="nav.visit(id)"
        >
          <component :is="icons[id]" class="point-icon" />
          {{ names[id] }}
          <span v-if="levels(id)" class="count"><Layers />{{ levels(id) }} 层</span>
          <ChevronRight class="angle" />
        </button>
      </div>
    </div>
  </div>
  <div v-else class="site-detail">
    <div class="site-heading">
      <component :is="icons[point]" class="point-icon" />
      <h2>{{ names[point] }}</h2>
      <button @click="nav.adjacent(-1)" title="上一个点位" aria-label="上一个点位"><ChevronLeft /></button>
      <button @click="nav.adjacent(1)" title="下一个点位" aria-label="下一个点位"><ChevronRight /></button>
    </div>
    <div v-if="perspectives.length > 1" class="switch cameras">
      <button
        v-for="v in perspectives"
        :key="v.id"
        :id="v.id === point ? 'exterior' : v.id"
        :aria-pressed="!nav.cut && (nav.view === v.id || (v.id === 'channel' && nav.view === 'pump'))"
        @click="nav.visit(v.id)"
      >
        {{ v.label }}
      </button>
    </div>
    <button v-else class="relocate" @click="nav.visit(point)">
      <LocateFixed />{{ nav.cut ? '整体外观' : '重新定位' }}
    </button>
    <div v-if="additional" class="subview">{{ names[nav.view] }}</div>
    <div v-if="unitView" class="units">
      <button
        v-for="i in 5"
        :key="i"
        :aria-pressed="nav.view !== 'channel' && nav.unit === i - 1"
        @click="nav.visit(nav.view === 'aux' ? 'aux' : 'pump', i - 1)"
      >
        {{ i }} 号
      </button>
    </div>
    <div v-if="spec" class="floors">
      <div class="section-title">
        <Layers />分层拆楼
        <button v-if="nav.cut?.height" class="side-view" @click="nav.perspective(!nav.side)">
          <ViewIcon />{{ nav.side ? '俯视' : '侧视' }}
        </button>
        <button v-if="nav.cut?.height" @click="height(0)"><RotateCcw />收拢</button>
        <button v-else-if="nav.cut" @click="openLevel(nav.cut.floor)"><ChevronsUp />抬升</button>
      </div>
      <div class="floor-options">
        <button
          v-for="(row, i) in buildings[spec].floors"
          :key="row.name"
          :aria-pressed="nav.cut?.floor === i"
          @click="openLevel(i)"
        >
          {{ row.name }}<small>{{ row.mark }}</small>
        </button>
      </div>
      <label v-if="nav.cut" class="height-control">
        <span
          >{{ nav.cut.floor === 0 ? '屋盖' : '上方楼层' }}抬升<b
            >{{ nav.cut.height }} <small>m</small></b
          ></span
        >
        <input
          type="range"
          aria-label="抬升高度"
          min="0"
          :max="buildings[spec].max"
          step="1"
          :value="nav.cut.height"
          :style="{ '--pct': (nav.cut.height / buildings[spec].max) * 100 + '%' }"
          @input="height(Number(($event.target as HTMLInputElement).value), true)"
        />
      </label>
    </div>
    <div v-else class="monitor">
      <div v-for="(reading, i) in point === 'rack' ? state.rakes : state.lan" :key="i">
        {{ i + 1 }} 号{{ point === 'rack' ? '清污机' : '翻板门'
        }}<b>{{ Math.round(reading * (point === 'rack' ? 100 : 100 / 4.5)) }} %</b>
      </div>
    </div>
  </div>
  <div v-if="nav.zone >= 0" class="inspect-entry">
    <button id="inspect" @click="nav.inspect()">
      <Footprints />{{ activeLabel }}<ChevronRight class="angle" />
    </button>
  </div>
</template>
