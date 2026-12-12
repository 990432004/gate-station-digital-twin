<script setup lang="ts">
import { computed, ref } from 'vue'
import { Archive, ClipboardList, TriangleAlert, Wrench } from 'lucide-vue-next'
import { assets, type Asset } from './assets'
import type { State } from './model'
import { distribution, health, scopes, workCalendar, type Order } from './equipmentStats'

const props = defineProps<{ state: State }>()
const emit = defineEmits<{ select: [a: Asset]; browse: [site: Asset['site']] }>()
const months = workCalendar()
const monthIndex = ref(months.length - 1)
const scopeIndex = ref(0)
const scope = computed(() => scopes[scopeIndex.value])
const month = computed(() => months[monthIndex.value])
const selectedRow = ref('')
const siteIndex = ref(-1)
const activeSite = computed(() => distribution[siteIndex.value])
const siteName = Object.fromEntries(distribution.map((d) => [d.site, d.name]))
const percent = (n: number) => Number(n.toFixed(1)) + '%'
const location = (angle: number, r: number, x: number, y: number) => {
  const a = (angle * Math.PI) / 180
  return [x + r * Math.sin(a), y - r * Math.cos(a)]
}
function arc(start: number, end: number, r: number, x: number, y: number) {
  return (
    'M' + location(start, r, x, y) + 'A' + [r, r, 0, Number(end - start > 180), 1, ...location(end, r, x, y)]
  )
}
const slices = distribution.map((site, i) => {
  const start = distribution.slice(0, i).reduce((s, d) => s + d.ratio * 360, 0)
  const end = start + site.ratio * 360
  const inset = Math.min(2, (end - start) * 0.26)
  const [x, y] = location(start + inset + 1.5, 56, 70, 70)
  return { ...site, x, y, d: arc(start + inset, end - inset, 56, 70, 70) }
})
const gauges = computed(() =>
  scopes.map((s) => {
    const { count, rate } = health(month.value, s)
    const end = -136 + rate * 2.72
    const [x, y] = location(end, 36, 53, 47)
    return { name: s.name, total: s.total, count, rate, x, y, d: arc(-136, end, 36, 53, 47) }
  }),
)

// 趋势与仪表使用同一组月末记录。横向切线让曲线保留各月数据的极值。
const hoverMonth = ref(-1)
const trend = computed(() => {
  const rates = months.map((m) => health(m, scope.value).rate)
  const step = Math.max(1, Math.ceil((100 - Math.min(...rates)) / 3))
  const ticks = [0, 1, 2, 3].map((i) => ({ label: 100 - i * step, y: 17 + i * 36 }))
  const points = rates.map((rate, i) => ({
    x: 43 + i * 26,
    y: 17 + ((100 - rate) * 36) / step,
    rate,
    ...months[i],
  }))
  const line = points
    .map(({ x, y }, i) => (i ? 'C' + [x - 15, points[i - 1].y, x - 11, y, x, y] : 'M' + [x, y]))
    .join('')
  return { points, ticks, line }
})
const cursor = computed(() => trend.value.points[hoverMonth.value >= 0 ? hoverMonth.value : monthIndex.value])

const sections = [
  {
    name: '设备维修统计',
    tabs: [
      {
        kind: 'fault',
        label: '故障工单数',
        unit: '条',
        icon: TriangleAlert,
        table: '故障设备',
        date: '异常时间',
        cause: '原因',
      },
      {
        kind: 'overhaul',
        label: '计划检修数',
        unit: '次',
        icon: Wrench,
        table: '检修计划',
        date: '计划时间',
        cause: '项目',
      },
    ],
  },
  {
    name: '设备维护统计',
    tabs: [
      {
        kind: 'care',
        label: '维护工单数',
        unit: '条',
        icon: ClipboardList,
        table: '维护设备',
        date: '派单时间',
        cause: '项目',
      },
      {
        kind: 'plan',
        label: '计划维护数',
        unit: '次',
        icon: Archive,
        table: '维护计划',
        date: '计划时间',
        cause: '项目',
      },
    ],
  },
] as const
const activeTab = ref([0, 0])
const logs = computed(() =>
  sections.map(({ name, tabs }, i) => {
    const tab = activeTab.value[i]
    const choices = tabs.map((item) => {
      const rows = month.value.orders[item.kind].filter((o) => scope.value.members.has(o.asset))
      return { ...item, rows }
    })
    return { name, choices, current: choices[tab] }
  }),
)
function choose(row: Order) {
  selectedRow.value = row.id
  emit('select', row.asset)
}
</script>

<template>
  <aside class="hud-left equipment-stats" aria-label="设备统计与完好率">
    <section class="stat-summary">
      <h3 class="hud-title">设备统计</h3>
      <div class="distribution" @mouseleave="siteIndex = -1">
        <svg viewBox="0 0 140 140" class="wheel" aria-hidden="true">
          <defs>
            <radialGradient id="equip-wheel">
              <stop stop-color="#305566" stop-opacity=".7" />
              <stop offset=".75" stop-color="#072834" stop-opacity=".12" />
              <stop offset="1" stop-color="#8fe3ef" stop-opacity=".22" />
            </radialGradient>
          </defs>
          <circle cx="70" cy="70" r="50" fill="url(#equip-wheel)" stroke="#c1ebee58" stroke-width=".8" />
          <circle
            cx="70"
            cy="70"
            r="43.5"
            fill="none"
            stroke="#d0f2f238"
            stroke-width="4"
            stroke-dasharray=".6 1.7"
          />
          <circle
            cx="70"
            cy="70"
            r="63"
            fill="none"
            stroke="#b7f4ff54"
            stroke-width="1"
            stroke-dasharray="1 3"
          />
          <circle cx="70" cy="70" r="56" fill="none" stroke="#001820bf" stroke-width="10" />
          <g
            v-for="(s, i) in slices"
            :key="s.site"
            class="slice"
            :style="{ color: s.color }"
            :class="{ muted: siteIndex >= 0 && i !== siteIndex }"
            @mouseenter="siteIndex = i"
            @click="emit('browse', s.site)"
          >
            <path :d="s.d" fill="none" stroke="transparent" stroke-width="20" />
            <path
              :d="s.d"
              fill="none"
              stroke="currentColor"
              :stroke-width="siteIndex === i ? 8 : 5.5"
              stroke-linecap="round"
            />
            <path :d="s.d" fill="none" stroke="#ffffff80" stroke-width=".85" />
            <circle :cx="s.x" :cy="s.y" r="2.25" fill="#e7feff" stroke="currentColor" stroke-width="1.4" />
          </g>
          <g text-anchor="middle" pointer-events="none">
            <text x="70" y="64" :font-size="activeSite?.name.length > 5 ? 12 : 14" fill="#d5eaeb">
              {{ activeSite?.name || '总设备' }}
            </text>
            <text x="70" y="92" font-size="26" font-weight="800" fill="white">
              {{ activeSite?.items.length ?? assets.length }}
            </text>
          </g>
        </svg>
        <div class="site-list">
          <button
            v-for="(s, i) in slices"
            :key="s.site"
            type="button"
            :style="{ '--site': s.color }"
            :class="{ hover: siteIndex === i }"
            :title="'查看' + s.name + '设备清单'"
            @mouseenter="siteIndex = i"
            @focus="siteIndex = i"
            @blur="siteIndex = -1"
            @click="emit('browse', s.site)"
          >
            <i></i><span>{{ s.name }}</span
            ><b>{{ s.items.length }}</b
            ><b>{{ percent(s.ratio * 100) }}</b>
          </button>
        </div>
      </div>
    </section>

    <section class="health">
      <h3 class="hud-title">设备完好率</h3>
      <div class="gauge-grid" aria-label="按设备分类筛选趋势与工单">
        <button
          type="button"
          v-for="(s, i) in gauges"
          :key="s.name"
          :aria-pressed="scopeIndex === i"
          @click="scopeIndex = scopeIndex === i ? 0 : i"
          :title="s.name + '完好率 ' + percent(s.rate) + '，查看对应趋势与工单'"
        >
          <svg viewBox="0 0 106 87" class="dial" aria-hidden="true">
            <path :d="arc(-141, 141, 46, 53, 47)" fill="none" stroke="#acdae03b" stroke-width=".7" />
            <path
              :d="arc(-136, 136, 41, 53, 47)"
              fill="none"
              stroke="#afd3e034"
              stroke-dasharray=".6 2"
              stroke-width="2.4"
            />
            <path :d="arc(-136, 136, 36, 53, 47)" fill="none" stroke="#bdebee51" stroke-width="2" />
            <path :d="arc(-134, 134, 26, 53, 47)" fill="#86d2e011" stroke="#9feffe40" stroke-width=".7" />
            <path :d="s.d" fill="none" stroke="#a9f7ff" stroke-width="1.8" stroke-linecap="round" />
            <circle :cx="s.x" :cy="s.y" r="3" fill="#e3ffff" class="spark" />
            <text x="53" y="53" fill="#fff" font-size="17" font-weight="800" text-anchor="middle">
              {{ percent(s.rate) }}
            </text>
            <path d="M16 87L34 72L53 62L72 72L90 87Z" fill="#254c56" opacity=".97" />
            <text x="53" y="82" fill="#f1feff" font-size="11.4" text-anchor="middle">{{ s.name }}</text>
          </svg>
          <span class="reading"
            ><span>故障台数</span><b :class="{ red: s.count }">{{ s.count }}</b
            >个</span
          >
          <span class="reading"
            ><span>设备总数</span><b>{{ s.total }}</b
            >个</span
          >
        </button>
      </div>
    </section>

    <section class="trend">
      <h3 class="hud-title">年度设备完好率趋势</h3>
      <div class="trend-body">
        <div class="caption">
          <span>单位：%</span>
          <span>{{ scope.name }} · {{ cursor.title }}</span>
        </div>
        <div class="graph" @mouseleave="hoverMonth = -1">
          <svg viewBox="0 0 345 150" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="equip-chart" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop stop-color="#c2f6ff" stop-opacity=".46" />
                <stop offset="1" stop-color="#8fc9cc" stop-opacity=".025" />
              </linearGradient>
            </defs>
            <g v-for="tick of trend.ticks" :key="tick.label">
              <path
                :d="'M31 ' + tick.y + 'H341'"
                stroke="#e1f4f376"
                :stroke-dasharray="tick.y === 125 ? '' : '3 4'"
                stroke-width=".9"
              />
              <text x="23" :y="tick.y + 4" text-anchor="end" fill="#c0d3d6" font-size="12">
                {{ tick.label }}
              </text>
            </g>
            <path :d="trend.line + 'V125H43Z'" fill="url(#equip-chart)" />
            <path
              :d="trend.line"
              fill="none"
              stroke="#d8f9ff"
              stroke-width="1.75"
              vector-effect="non-scaling-stroke"
            />
            <text
              v-for="(point, i) in trend.points"
              :key="point.title"
              :x="point.x"
              y="144"
              font-size="11.5"
              text-anchor="middle"
              :fill="i === monthIndex ? '#dbfcff' : '#bdd3d6'"
            >
              {{ point.month }}月
            </text>
            <path :d="'M' + cursor.x + ' 17V125'" stroke="#cbeeff77" stroke-width=".9" />
            <circle :cx="cursor.x" :cy="cursor.y" r="3" fill="#e6ffff" class="spark" />
            <text
              :x="cursor.x + (cursor.x > 297 ? -6 : 6)"
              :y="cursor.y - 5"
              :text-anchor="cursor.x > 297 ? 'end' : 'start'"
              font-size="15.8"
              font-weight="700"
              fill="#d7f9ff"
              class="trend-value"
            >
              {{ Number(cursor.rate.toFixed(1)) }}
            </text>
          </svg>
          <button
            type="button"
            v-for="(p, i) in trend.points"
            :key="p.title"
            :style="{ left: (p.x - 13) / 3.45 + '%' }"
            :aria-pressed="monthIndex === i"
            :aria-label="p.title + ' 完好率 ' + percent(p.rate) + '，查看当月工单'"
            @mouseenter="hoverMonth = i"
            @focus="hoverMonth = i"
            @blur="hoverMonth = -1"
            @click="monthIndex = i"
          />
        </div>
      </div>
    </section>
  </aside>

  <aside class="hud-right equipment-logs" aria-label="工单与计划">
    <section v-for="(log, i) in logs" :key="log.name">
      <h3 class="hud-title">{{ log.name }}</h3>
      <div class="log-count">
        <button
          type="button"
          v-for="(choice, j) in log.choices"
          :key="choice.kind"
          :class="{ warning: choice.kind === 'fault' }"
          :aria-pressed="activeTab[i] === j"
          @click="activeTab[i] = j"
          :title="'查看' + choice.table"
        >
          <span class="emblem">
            <svg viewBox="0 0 76 76" aria-hidden="true">
              <circle cx="36" cy="38" r="32" fill="#091e2855" stroke="#abd5e16b" stroke-width=".9" />
              <circle
                cx="36"
                cy="38"
                r="29"
                fill="none"
                stroke="#7fb6c52f"
                stroke-dasharray="1 2"
                stroke-width="2"
              />
              <path d="M36 3 A35 35 0 0 1 62 62L73 74" stroke="#a6eaf8" stroke-width="1" fill="none" />
              <circle cx="36" cy="3" r="2.8" fill="#d0f9ff" class="spark" />
              <circle cx="68.5" cy="38" r="1.6" fill="#c8edfd" />
            </svg>
            <component :is="choice.icon" class="pictogram" aria-hidden="true" />
          </span>
          <span class="log-info">
            <span>{{ choice.label }}</span>
            <span
              ><b>{{ choice.rows.length }}</b
              >{{ choice.unit }}</span
            >
          </span>
        </button>
      </div>
      <div class="log-label">
        <i></i><b>{{ log.current.table }}</b
        ><span>{{ month.title }} · {{ scope.name }}</span>
      </div>
      <div class="log-list" :key="month.title + log.current.kind + scope.name">
        <table :aria-label="log.current.table">
          <colgroup>
            <col style="width: 25%" />
            <col style="width: 22%" />
            <col style="width: 22%" />
            <col style="width: 14%" />
            <col style="width: 17%" />
          </colgroup>
          <thead>
            <tr>
              <th>设备名称</th>
              <th>所属位置</th>
              <th>{{ log.current.date }}</th>
              <th>{{ log.current.cause }}</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in log.current.rows"
              :key="row.id"
              :class="{ active: row.id === selectedRow }"
              @click="choose(row)"
              :title="row.asset.name + ' · ' + row.asset.state(props.state) + ' · ' + row.reason"
            >
              <td>
                <button
                  type="button"
                  :aria-label="'查看' + row.asset.name + '，' + row.reason + '，' + row.status"
                >
                  <span>{{ row.asset.name }}</span>
                </button>
              </td>
              <td class="work-site">{{ siteName[row.asset.site] }}</td>
              <td class="stamp">{{ row.date }}<br />{{ row.time }}</td>
              <td>{{ row.reason }}</td>
              <td :class="row.pending ? 'pending' : 'done'">{{ row.status }}</td>
            </tr>
            <tr v-if="!log.current.rows.length" class="empty">
              <td colspan="5">本月暂无{{ log.current.table }}记录</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </aside>
</template>

<style scoped>
.equipment-stats,
.equipment-logs {
  --sub: #c1d6db;
  --ice: #cbf7ff;
  --accent: #b7f5ff;
  font-variant-numeric: tabular-nums;
  color: #f2feff;
}
.equipment-stats {
  grid-template-rows: minmax(12em, 1.02fr) minmax(18em, 1.45fr) minmax(12em, 1fr);
}
.equipment-logs {
  grid-template-rows: repeat(2, minmax(21em, 1fr));
}
section {
  min-width: 0;
  min-height: 0;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
}
button {
  min-width: 0;
  min-height: 0;
  padding: 0;
  text-shadow: inherit;
  color: inherit;
  font: inherit;
}
button:focus-visible {
  outline-offset: -1px;
}
button:hover,
button:focus-visible {
  background: linear-gradient(90deg, #76e6ff0b, #6bddfe24 66%, transparent);
}
.distribution {
  min-height: 0;
  display: grid;
  grid-template-columns: 41% 59%;
  align-items: center;
  padding: 0.6em 0 0.12em;
  background: linear-gradient(90deg, #0423280b, #0619242b, transparent);
}
.wheel {
  height: 100%;
  min-height: 0;
  width: 100%;
  overflow: visible;
}
.slice {
  cursor: pointer;
  transition: opacity 0.14s;
}
.slice.muted {
  opacity: 0.44;
}
.site-list {
  height: 100%;
  display: grid;
  grid-template-rows: repeat(6, 1fr);
  padding: 0.27em 0.84em 0.27em 0.5em;
}
.site-list button {
  display: grid;
  grid-template-columns: 1.5em 1fr 2.35em 3.9em;
  text-align: left;
  gap: 0;
  align-items: center;
  font-size: 1em;
}
.site-list button.hover {
  color: var(--site);
}
.site-list i {
  height: 0.52em;
  width: 1.1em;
  border-radius: 0.45em;
  background: linear-gradient(90deg, transparent, var(--site)) center / 84% 68% no-repeat;
  border: 1px solid color-mix(in srgb, var(--site) 67%, transparent);
  box-shadow: 0 0 0.34em #04151c;
}
.site-list b {
  font-family: Arial, sans-serif;
  font-size: 1.03em;
  text-align: right;
  letter-spacing: -0.02em;
}
.gauge-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-template-rows: repeat(2, minmax(0, 1fr));
  min-height: 0;
  gap: 0.35em 0.06em;
  padding: 1em 0.2em 0.2em;
  background: linear-gradient(#001f241a, #02182137);
}
.gauge-grid button {
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto auto;
  grid-template-columns: minmax(0, 1fr);
  align-items: end;
  gap: 0;
  padding: 0 0.28em 0.3em;
  position: relative;
}
.gauge-grid button::after {
  content: '';
  position: absolute;
  inset: auto 12% 0;
  height: 1px;
  background: linear-gradient(90deg, transparent, #aaf7ff, transparent);
  opacity: 0;
}
.gauge-grid button[aria-pressed='true']::after {
  opacity: 0.85;
}
.gauge-grid button[aria-pressed='true'],
.gauge-grid button:hover {
  background: radial-gradient(ellipse at center 43%, #8bdffc26, transparent 73%);
}
.dial {
  height: 100%;
  width: 100%;
  min-height: 0;
  overflow: visible;
}
.spark {
  filter: drop-shadow(0 0 3px #91f6ff);
}
.reading {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 0.35em;
  line-height: 1.38;
  font-size: 0.92em;
  color: var(--sub);
}
.reading b {
  color: #fff;
  font:
    800 1.31em/1.38 Arial,
    sans-serif;
}
.reading b.red {
  color: #ff6956;
}
.trend-body {
  min-height: 0;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  padding: 1em 1em 1em 0.58em;
}
.caption {
  display: flex;
  justify-content: space-between;
  font-size: 0.91em;
  color: var(--sub);
  padding: 0 0.2em 0 0.45em;
}
.graph {
  position: relative;
  min-height: 0;
  margin-top: 0.18em;
}
.graph svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.graph button {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 7.53%;
  border-radius: 0;
  touch-action: manipulation;
}
.graph button:hover {
  background: #a4efff09;
}
.graph button[aria-pressed='true'] {
  background: linear-gradient(transparent 76%, #91e6ff0e);
}
.trend-value {
  paint-order: stroke;
  stroke: #04192252;
  stroke-width: 2px;
}

.equipment-logs section {
  grid-template-rows: auto minmax(4.6em, 0.34fr) 2.12em minmax(0, 1fr);
  background: linear-gradient(95deg, #081b260b, #001a2490);
}
.log-count {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  padding: 0.58em 0.55em 0.2em;
  min-height: 0;
}
.log-count button {
  --glow: #a2efff;
  --number: var(--ice);
  display: grid;
  grid-template-columns: 43% 57%;
  gap: 0;
  align-items: center;
  text-align: left;
}
.log-count button.warning {
  --glow: #ff9085;
  --number: #ffdad6;
}
.emblem {
  display: block;
  position: relative;
  width: 100%;
  aspect-ratio: 1;
}
.emblem svg:first-child {
  width: 100%;
  height: 100%;
  position: absolute;
  inset: 0;
}
.emblem::before {
  content: '';
  position: absolute;
  inset: 9% 12% 8% 6%;
  border-radius: 50%;
  background: radial-gradient(color-mix(in srgb, var(--glow) 42%, transparent), transparent 72%);
}
.emblem .pictogram {
  position: absolute;
  width: 40%;
  height: 40%;
  left: 28%;
  top: 30%;
  color: var(--number);
  fill: var(--number);
  stroke: #34616b;
  stroke-width: 1.55;
  filter: drop-shadow(0 0 0.5em color-mix(in srgb, var(--glow) 85%, transparent));
}
.warning .pictogram {
  color: var(--glow);
  fill: var(--glow);
  stroke: #7f4143;
}
.log-count button[aria-pressed='true'] .emblem::before {
  background: radial-gradient(color-mix(in srgb, var(--glow) 57%, transparent), transparent 73%);
}
.log-info {
  display: grid;
  gap: 0.35em;
  width: 100%;
  line-height: 1.24;
  font-size: 1.11em;
  align-self: center;
  padding: 0.32em 0 0.4em;
  position: relative;
}
.log-info::after {
  content: '';
  height: 1px;
  position: absolute;
  inset: auto 0 0;
  background: linear-gradient(90deg, #ade4f55d, transparent);
}
.log-count button[aria-pressed='true'] .log-info::after {
  background: linear-gradient(90deg, var(--glow), transparent);
}
.log-info span:last-child {
  display: flex;
  align-items: baseline;
  font-size: 0.9em;
  gap: 0.48em;
}
.log-info b {
  font:
    800 1.52em/1.2 Arial,
    sans-serif;
  color: var(--number);
  text-shadow:
    0 2px 0 #5d868c87,
    0 0 0.34em color-mix(in srgb, var(--glow) 48%, transparent);
}
.log-label {
  display: flex;
  align-items: center;
  gap: 0.54em;
  padding: 0 1.1em;
}
.log-label i {
  width: 1em;
  height: 1em;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #daf7ff38, #c8f0f107);
  border: 1px solid #a9edff7a;
}
.log-label i::after {
  content: '';
  width: 0.42em;
  height: 0.42em;
  border-radius: 50%;
  background: #ace3f0;
  box-shadow: 0 0 0.37em #baeeff;
}
.log-label b {
  letter-spacing: 0.08em;
  font-size: 0.94em;
}
.log-label span {
  margin-left: auto;
  color: var(--sub);
  font-size: 0.84em;
}
.log-list {
  container-type: size;
  min-height: 0;
  margin: 0.1em 0.54em 0.57em 0.8em;
  overflow: auto;
  scrollbar-width: thin;
  scrollbar-color: #99dce5ad #a4f8ff18;
  font-size: 0.93em;
}
table {
  border-collapse: separate;
  border-spacing: 0;
  table-layout: fixed;
  width: 100%;
  text-align: center;
  line-height: 1.19;
}
thead {
  position: sticky;
  top: 0;
  z-index: 1;
}
th {
  font-weight: 400;
  color: #c8dfe5;
  background: #254952bc;
  backdrop-filter: blur(8px);
  height: 1.9em;
}
td,
th {
  padding: 0 0.18em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
tbody tr {
  cursor: pointer;
  height: max(2.97em, calc((100cqh - 1.9em) / 5));
}
tbody tr:nth-child(odd) {
  background: #6bbbcc19;
}
tbody tr:not(.empty):is(:hover, :focus-within, .active) {
  background: linear-gradient(90deg, #9ae6f540, #51c9da11);
  box-shadow:
    inset 2px 0 #b5f7ff,
    inset 0 -1px #98d9ee42;
}
td button {
  text-align: center;
  display: block;
  width: 100%;
  white-space: normal;
}
td button:hover {
  background: none;
}
td button span {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: 1.2;
  text-wrap: balance;
}
.work-site {
  white-space: normal;
  text-wrap: balance;
}
.stamp {
  font:
    0.98em/1.13 Arial,
    sans-serif;
  letter-spacing: -0.02em;
}
.pending {
  color: #ffa44a;
}
.done {
  color: #56ffad;
}
.empty {
  cursor: default;
  color: var(--sub);
}
@container (max-width:294px) {
  td,
  th {
    font-size: 0.94em;
  }
  td.stamp {
    font-size: 0.91em;
  }
}
@media (max-width: 1300px) {
  .site-list {
    padding: 0.2em 0.36em 0.2em 0.15em;
  }
  .site-list button {
    font-size: 0.92em;
    grid-template-columns: 1.28em 1fr 2em 3.5em;
  }
  .reading {
    gap: 0.22em;
    font-size: 0.86em;
  }
  .log-info {
    font-size: 1em;
  }
  .log-list {
    margin-inline: 0.35em;
    font-size: 0.91em;
  }
}
</style>
