<script setup lang="ts">
import { ref, computed } from 'vue'
import {
  Search,
  Crosshair,
  ListFilter,
  ChevronRight,
  Activity,
  Boxes,
  SlidersHorizontal,
  X,
} from 'lucide-vue-next'
import { assets, type Asset } from './assets'
import { names, points, type Point } from './navigation'
import { type State, type Params, value } from './model'
import { buildings, type Building } from './floors'

const props = defineProps<{
  listing: boolean
  selected?: Asset
  site: Point | null
  zone: number
  state: State
  target: Params
}>()
const emit = defineEmits<{
  select: [asset: Asset]
  focus: []
  adjust: [row: Asset['rows'][number], event: Event]
}>()
const filter = ref<Point | ''>(props.zone < 0 ? props.site || '' : '')
const query = ref('')
const catalogue = computed(() => {
  const q = query.value.toLowerCase().replace(/\s+/g, '')
  const groups = new Map<string, Asset[]>()
  let total = 0
  for (const a of assets) {
    if (props.zone >= 0 ? !a.zones.includes(props.zone) : filter.value && a.site !== filter.value) continue
    if (q && !(a.id + a.name + names[a.site] + a.group).toLowerCase().replace(/\s+/g, '').includes(q))
      continue
    if (!groups.has(a.group)) groups.set(a.group, [])
    groups.get(a.group)!.push(a)
    total++
  }
  return { groups, total }
})
const location = computed(() => {
  const a = props.selected
  if (!a) return ''
  const floor = a.floor !== undefined ? buildings[a.site as Building]?.floors[a.floor]?.name : undefined
  return [names[a.site], floor || a.group].join('  /  ')
})
const fmt = (row: Asset['rows'][number]) => {
  const v = value(row, props.target)
  return row.unit === '孔'
    ? String(Math.round(v) + 1)
    : v.toFixed(row.step >= 1 ? 0 : row.step >= 0.1 ? 1 : 2)
}
</script>
<template>
  <div v-if="listing" v-show="!selected" class="directory-assets">
    <div class="search-field">
      <Search /><input type="search" v-model="query" placeholder="搜索设备名称或编号" aria-label="搜索设备" />
      <button v-if="query" aria-label="清空搜索" @click="query = ''"><X /></button>
    </div>
    <div class="filter-assets">
      <ListFilter />
      <select v-if="zone < 0" aria-label="筛选所属点位" v-model="filter">
        <option value="">全部点位</option>
        <option v-for="id in points" :key="id" :value="id">{{ names[id] }}</option>
      </select>
      <span v-else>当前巡检区</span>
      <strong>{{ catalogue.total }} 项设备</strong>
    </div>
    <div class="scroll results">
      <p v-if="!catalogue.total">未找到设备，请更换关键词或点位。</p>
      <div v-for="[group, items] in catalogue.groups" :key="group">
        <h3>
          {{ group }}<span>{{ items.length }}</span>
        </h3>
        <button v-for="a in items" :key="a.id" :data-id="a.id" @click="emit('select', a)">
          {{ a.name }}<small>{{ a.state(state) }}</small
          ><ChevronRight />
        </button>
      </div>
    </div>
  </div>
  <div v-if="selected" :key="selected.id" class="device-card">
    <div class="device-head">
      <div class="trace">{{ location }}</div>
      <div class="device-name">
        <h2>{{ selected.name }}</h2>
        <span>{{ selected.state(state) }}</span>
      </div>
      <button class="focus-device" @click="emit('focus')"><Crosshair />聚焦设备</button>
    </div>
    <div class="device-body scroll">
      <h3><Activity />运行参数</h3>
      <dl class="metrics">
        <div v-for="[label, reading] in selected.metrics(state)" :key="label">
          <dt>{{ label }}</dt>
          <dd>{{ reading }}</dd>
        </div>
      </dl>
      <h3><Boxes />基础属性</h3>
      <dl>
        <div>
          <dt>设备编号</dt>
          <dd class="code">{{ selected.id.toUpperCase() }}</dd>
        </div>
        <div>
          <dt>设备分组</dt>
          <dd>{{ selected.group }}</dd>
        </div>
        <div v-for="[label, reading] in selected.properties" :key="label">
          <dt>{{ label }}</dt>
          <dd>{{ reading }}</dd>
        </div>
      </dl>
      <template v-if="selected.rows.length">
        <h3><SlidersHorizontal />参数调节</h3>
        <label v-for="row in selected.rows" :key="row.label">
          <span
            >{{ row.label
            }}<b
              >{{ fmt(row) }} <small>{{ row.unit }}</small></b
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
            @input="emit('adjust', row, $event)"
          />
        </label>
      </template>
    </div>
  </div>
</template>
<style scoped>
.device-card,
.directory-assets {
  display: flex;
  flex-direction: column;
  min-height: 0;
  font-size: 13px;
}
.scroll {
  overscroll-behavior: contain;
  scrollbar-color: #7ce8ff5e transparent;
}
.search-field,
.filter-assets,
.device-name,
.results button,
h3,
dl div,
.trace {
  display: flex;
  align-items: center;
}
.search-field {
  margin: 8px 16px 6px;
  gap: 9px;
  border-radius: 1px;
  border: 1px solid #71d8ff52;
  background: linear-gradient(120deg, #061b1f91, #19454e69);
  padding: 0 10px;
  color: var(--accent);
}
.search-field:focus-within {
  border-color: var(--accent);
}
.search-field input,
.filter-assets select {
  outline: none;
  border: none;
  padding: 0;
  font: inherit;
  color: #fff;
  background: none;
  min-width: 0;
}
.search-field input {
  flex: 1;
  height: 36px;
}
.search-field input::-webkit-search-cancel-button {
  display: none;
}
.search-field input::placeholder {
  color: #b1cddd;
}
svg {
  width: 16px;
  height: 16px;
  color: var(--accent);
}
.filter-assets {
  padding: 6px 18px 12px;
  gap: 6px;
}
.filter-assets select {
  cursor: pointer;
  padding: 2px 3px;
  max-width: 65%;
}
.filter-assets select:focus-visible {
  outline: 1px solid var(--accent);
}
.filter-assets option {
  background: #072639;
}
.filter-assets strong {
  margin-left: auto;
  color: var(--accent);
  font-weight: 500;
}
.results {
  border-top: var(--line);
  padding: 0 13px 10px;
  max-height: 54vh;
}
.results h3 {
  position: sticky;
  top: 0;
  z-index: 1;
  justify-content: space-between;
  padding: 8px 6px;
  background: linear-gradient(90deg, #205160, #102e37);
  color: var(--ice);
  letter-spacing: 0.1em;
  border-bottom: var(--line);
  font-size: 12px;
}
.results button {
  width: 100%;
  justify-content: flex-start;
  gap: 5px;
  text-align: left;
  font-size: 13px;
  white-space: normal;
  height: 36px;
  border-radius: 1px;
  padding: 0 6px;
}
.results button:nth-child(odd) {
  background: #6cc6e30f;
}
.results button:hover {
  background: var(--highlight);
  box-shadow: inset 2px 0 #9bf6ff;
}
.results small {
  margin-left: auto;
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
}
.results svg {
  width: 14px;
}
.device-head {
  position: relative;
  background: var(--stripe);
  margin-top: 8px;
  padding: 16px 18px;
  border-bottom: var(--line);
  flex: none;
}
.device-head .trace {
  font-size: 12px;
  color: #beebff;
  letter-spacing: 0.5px;
  padding-right: 82px;
}
.device-name {
  gap: 10px;
  margin-top: 8px;
  flex-wrap: wrap;
}
.device-name h2 {
  font-weight: 700;
  color: var(--ice);
  text-shadow: 0 0 8px #71eaff7a;
  letter-spacing: 1px;
}
.device-name span {
  font-size: 12px;
  color: #94ffe2;
  background: #0c8c7836;
  border: 1px solid #72ffdb4a;
  padding: 1px 6px;
  border-radius: 1px;
}
.focus-device {
  position: absolute;
  right: 12px;
  top: 10px;
  color: var(--accent);
  border-radius: 1px;
  font-size: 12px;
  gap: 4px;
  padding: 5px;
}
.device-body {
  padding: 0 18px 14px;
}
h3 {
  gap: 7px;
  font-size: 14px;
  color: var(--ice);
  font-weight: 600;
  letter-spacing: 0.09em;
  text-shadow: 0 0 6px #8feaff66;
  padding: 14px 0 9px;
}
h3::after {
  content: '';
  flex: 1;
  height: 1px;
  background: linear-gradient(90deg, #7ce1ff61, transparent);
}
.results h3::after {
  display: none;
}
dl,
dd {
  margin: 0;
}
dl div {
  gap: 7px;
  justify-content: space-between;
  padding: 4px 1px;
}
dt {
  color: #c1dce9;
}
dd {
  text-align: right;
}
.code {
  font-family: ui-monospace, monospace;
  letter-spacing: 0.4px;
}
.metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
}
.metrics div {
  align-items: flex-start;
  flex-direction: column;
  gap: 2px;
  padding: 7px 10px;
  border-radius: 1px;
  background: var(--stripe);
  border-left: 2px solid #a2e7f97d;
}
.metrics dt {
  font-size: 12px;
}
.metrics dd {
  font-size: 16px;
  line-height: 1.35;
  font-weight: 500;
  color: var(--ice);
  text-shadow: 0 0 10px #58cfff52;
}
.metrics div:last-child:nth-child(odd) {
  grid-column: 1/-1;
  flex-direction: row;
  align-items: center;
}
@media (max-width: 760px), (max-height: 700px) {
  .device-head {
    padding: 10px 15px;
  }
  .focus-device {
    top: 6px;
  }
  .device-name {
    margin-top: 4px;
  }
  h3 {
    padding: 9px 0 4px;
  }
  .device-body {
    padding: 0 15px 11px;
  }
  .metrics div {
    padding: 5px 8px;
  }
  .metrics dd {
    font-size: 14px;
  }
  .filter-assets {
    padding: 3px 14px 7px;
  }
  .search-field {
    margin: 9px 13px 4px;
  }
  dl div {
    padding: 2px 0;
  }
}
</style>
