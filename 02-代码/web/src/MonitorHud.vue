<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowDownToLine, ArrowUpFromLine, ChevronDown, Gauge, Waves, Dam } from 'lucide-vue-next'
import { assetById, type Asset } from './assets'
import { discharge, flow, type State } from './model'

const props = defineProps<{ state: State }>()
const emit = defineEmits<{ select: [a: Asset]; settings: [tab: number] }>()
const comparison = ref<'rakes' | 'aux'>('rakes')
const gates = ref<'work' | 'gates' | 'emergency'>('work')
const hover = ref({ speed: 0, flow: 1 })
const gateColumns = computed(() => props.state[gates.value])
const gateMax = computed(() => (gates.value === 'gates' ? 4.5 : 6))
const number = (n: number, digits = 1) => String(+n.toFixed(digits))
const pct = (n: number) => number(n * 100) + '%'
const levels = computed(() => [
  { name: '上游水位', value: props.state.level, icon: ArrowUpFromLine },
  { name: '下游水位', value: props.state.tail, icon: ArrowDownToLine },
  { name: '水位差', value: props.state.level - props.state.tail, icon: Waves },
])
const percentages = computed(() => {
  const { pumps, aux, rakes } = props.state
  function group(name: string, tab: number, speeds: number[]) {
    return {
      name,
      tab,
      ratios: [
        speeds.filter((n) => n > 0.0001).length / speeds.length,
        speeds.reduce((a, b) => a + b, 0) / speeds.length,
      ],
    }
  }
  return [
    group(
      '主泵',
      1,
      pumps.map((v) => v / 150),
    ),
    group('清污机', 3, rakes),
    group('辅机', 5, aux),
  ]
})

// Every horizontal sample represents an installed unit, never an invented time series.
const sides = [
  { id: 'speed', class: 'hud-left monitor-stats' },
  { id: 'flow', class: 'hud-right monitor-data' },
] as const
const charts = computed(() => {
  const s = props.state
  return {
    speed: {
      labels: ['主泵', comparison.value === 'rakes' ? '清污机' : '辅机'],
      series: [s.pumps.map((n) => (100 * n) / 150), s[comparison.value].map((n) => 100 * n)],
      ticks: [0, 25, 50, 75, 100],
      max: 100,
      unit: '%',
    },
    flow: {
      labels: ['当前流量', '设计流量'],
      series: [s.pumps.map((_, i) => discharge(s, i)), s.pumps.map(() => 50)],
      ticks: [0, 20, 40, 60],
      max: 60,
      unit: 'm³/s',
    },
  }
})
function select(key: string, index: number) {
  const device = assetById.get(key + '-' + (index + 1))
  if (device) emit('select', device)
}
function tip(key: 'speed' | 'flow', i: number) {
  const chart = charts.value[key]
  return (
    i +
    1 +
    ' 号 · ' +
    chart.labels.map((name, j) => name + ' ' + number(chart.series[j][i], 2) + ' ' + chart.unit).join(' / ')
  )
}
function path(series: number[], max: number, smooth: boolean) {
  const ys = series.map((n) => 100 - (100 * n) / max)
  return ys
    .map((y, i) => {
      const x = 10 + 20 * i
      if (!i) return 'M' + [x, y]
      return smooth ? 'C' + [x - 11, ys[i - 1], x - 9, y, x, y] : 'L' + [x, y]
    })
    .join(' ')
}
function marker(key: 'speed' | 'flow', j: number) {
  const { series, max } = charts.value[key]
  const i = hover.value[key],
    value = series[j][i]
  const paired = series[1 - j][i]
  // Put coinciding readings on opposite sides of the marker.
  const below =
    Math.abs(value - paired) < max * 0.17
      ? value > max * 0.82 || (value > max * 0.18 && (value < paired || (value === paired && j === 1)))
      : value > max * 0.88
  return {
    left: 10 + 20 * i + '%',
    bottom: (value / max) * 100 + '%',
    '--side': j ? 'calc(-100% - 0.38em)' : '0.38em',
    '--dy': below ? '0.53em' : '-108%',
  }
}
</script>

<template>
  <aside v-for="side in sides" :key="side.id" :class="side.class">
    <template v-if="side.id === 'speed'">
      <section>
        <h3 class="hud-title">水位监测</h3>
        <div class="levels">
          <button
            v-for="item in levels"
            :key="item.name"
            :title="item.name + ' ' + item.value.toFixed(2) + ' m · 调节水情'"
            @click="emit('settings', 0)"
          >
            <span class="hex"><component :is="item.icon" /></span>
            <span
              >{{ item.name }}<strong>{{ item.value.toFixed(2) }} <small>m</small></strong></span
            >
          </button>
        </div>
      </section>
      <section>
        <h3 class="hud-title">设备运行</h3>
        <div class="ratios">
          <div class="legend"><span class="gold">开机率</span><span>平均转速比</span></div>
          <button
            v-for="row in percentages"
            :key="row.name"
            @click="emit('settings', row.tab)"
            :title="
              row.name + ' · 开机率 ' + pct(row.ratios[0]) + ' / 全组转速占上限均值 ' + pct(row.ratios[1])
            "
          >
            <span>{{ row.name }}</span>
            <span v-for="(ratio, j) in row.ratios" :key="j" class="ratio" :class="{ gold: j === 0 }">
              <span class="scale"><i :style="{ width: pct(ratio) }" /></span>
              <span>{{ pct(ratio) }}</span>
            </span>
          </button>
        </div>
      </section>
    </template>

    <section class="plots">
      <h3 class="hud-title">{{ side.id === 'speed' ? '设备转速比' : '排水监测' }}</h3>
      <label v-if="side.id === 'speed'" class="switcher">
        <select v-model="comparison" aria-label="与主泵对比的设备">
          <option value="rakes">清污机</option>
          <option value="aux">辅机</option>
        </select>
        <ChevronDown />
      </label>
      <div class="curve">
        <div v-if="side.id === 'flow'" class="plot-title">各机组排水流量</div>
        <div class="legend">
          <small>{{ charts[side.id].unit }}</small>
          <span v-for="(name, j) in charts[side.id].labels" :key="name" :class="{ gold: j === 0 }">{{
            name
          }}</span>
        </div>
        <div class="plot">
          <span
            v-for="tick in charts[side.id].ticks"
            :key="tick"
            class="gridline"
            :style="{ bottom: (100 * tick) / charts[side.id].max + '%' }"
            ><i>{{ tick }}</i></span
          >
          <svg class="linechart" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <g v-for="j in [1, 0]" :key="j" :class="{ gold: j === 0 }">
              <defs>
                <linearGradient :id="'fill-' + side.id + j" x2="0" y2="1">
                  <stop stop-color="currentColor" stop-opacity=".24" />
                  <stop offset="1" stop-color="currentColor" stop-opacity=".015" />
                </linearGradient>
              </defs>
              <path
                :d="
                  path(charts[side.id].series[j], charts[side.id].max, side.id === 'speed') + ' L90 100 H10Z'
                "
                :fill="'url(#fill-' + side.id + j + ')'"
              />
              <path
                :d="path(charts[side.id].series[j], charts[side.id].max, side.id === 'speed')"
                stroke="currentColor"
                fill="none"
                vector-effect="non-scaling-stroke"
                stroke-linejoin="round"
              />
            </g>
          </svg>
          <i class="guide" :style="{ left: 10 + 20 * hover[side.id] + '%' }" />
          <div
            v-for="(series, j) in charts[side.id].series"
            :key="j"
            class="marker"
            :class="{ gold: j === 0 }"
            :style="marker(side.id, j)"
          >
            <b>{{ number(series[hover[side.id]], 2) }}</b>
          </div>
          <div class="samples">
            <button
              v-for="(_, i) in state.pumps"
              :key="i"
              :title="tip(side.id, i)"
              :aria-label="tip(side.id, i)"
              :data-id="'pump-' + (i + 1)"
              @pointerenter="hover[side.id] = i"
              @focus="hover[side.id] = i"
              @click="select('pump', i)"
            >
              <span class="tick">{{ i + 1 }} 号</span>
            </button>
          </div>
        </div>
      </div>

      <div v-if="side.id === 'flow'" class="bars">
        <div class="plot-title">
          闸门提升高度
          <label class="switcher">
            <select v-model="gates" aria-label="闸门类型">
              <option value="work">出水工作门</option>
              <option value="emergency">出水事故门</option>
              <option value="gates">水闸工作门</option>
            </select>
            <ChevronDown />
          </label>
        </div>
        <div class="legend">
          <small>m</small><span>{{ gates === 'gates' ? '闸孔编号' : '泵号及孔位' }}</span>
        </div>
        <div class="plot">
          <span v-for="n in [0, 1, 2, 3]" :key="n" class="gridline" :style="{ bottom: (n * 100) / 3 + '%' }">
            <i>{{ number((n * gateMax) / 3) }}</i>
          </span>
          <div class="samples">
            <button
              v-for="(height, i) in gateColumns"
              :key="i"
              :title="
                assetById.get((gates === 'gates' ? 'gate' : gates) + '-' + (i + 1))?.name +
                ' · ' +
                height.toFixed(2) +
                ' m'
              "
              :data-id="(gates === 'gates' ? 'gate' : gates) + '-' + (i + 1)"
              @click="select(gates === 'gates' ? 'gate' : gates, i)"
            >
              <i class="column" :style="{ height: (100 * height) / gateMax + '%' }">
                <b>{{ number(height) }}</b>
              </i>
              <span class="tick">
                {{ gates === 'gates' ? i + 1 + ' 号' : Math.floor(i / 2) + 1 + (i % 2 ? '右' : '左') }}
              </span>
            </button>
          </div>
        </div>
      </div>
    </section>

    <section v-if="side.id === 'flow'">
      <h3 class="hud-title">闸站汇总</h3>
      <div class="totals">
        <button @click="emit('settings', 1)" title="查看主泵参数">
          <span class="dial"><Gauge /></span>
          <span
            >泵排流量<strong>{{ number(flow(state)) }} <small>m³/s</small></strong></span
          >
        </button>
        <button @click="emit('settings', 2)" title="查看水闸参数">
          <span class="dial"><Dam /></span>
          <span
            >开启闸孔<strong
              >{{ state.gates.filter((n) => n > 0.001).length }} / {{ state.gates.length }}
              <small>孔</small></strong
            ></span
          >
        </button>
      </div>
    </section>
  </aside>
</template>
<style scoped>
.monitor-stats,
.monitor-data {
  --ice: #b5f5fe;
  container-type: inline-size;
  --axis: #d1e6ee;
  --line-color: #e1faff55;
  color: #efffff;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 4px #00171f;
  line-height: 1.35;
  min-width: 0;
}
.monitor-stats {
  grid-template-rows: minmax(7em, 0.86fr) minmax(14em, 1.76fr) minmax(15em, 2fr);
}
.monitor-data {
  grid-template-rows: minmax(27em, 4fr) minmax(8em, 0.92fr);
}
section {
  position: relative;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  min-width: 0;
  min-height: 0;
}
.monitor-data .plots {
  grid-template-rows: auto minmax(0, 1.12fr) minmax(0, 1fr);
  row-gap: 1em;
}
button {
  padding: 0;
  font: inherit;
  color: inherit;
  text-shadow: inherit;
}
button:hover,
button:focus-visible {
  background: linear-gradient(90deg, #71edff10, #5eeeff22 60%, transparent);
}
small {
  font-size: 1em;
}
.gold {
  color: #ffde76;
}
.levels,
.totals {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: center;
  gap: 0.3em;
}
.levels button,
.totals button {
  justify-content: flex-start;
  gap: 0.52em;
  text-align: left;
  line-height: 1.44;
  background: linear-gradient(100deg, #80d4ec24, #4fbdd928 50%, transparent);
}
.levels button:hover,
.totals button:hover {
  background: linear-gradient(100deg, #60cfed3d, #4dbed85c 48%, #6ab7e329);
}
.levels strong,
.totals strong {
  display: block;
  font:
    700 1.42em/1.15 'Arial Narrow',
    Arial,
    sans-serif;
  color: #e1fdff;
  text-shadow: 0 0 0.45em #4addff91;
}
strong small {
  font-size: 0.7em;
  font-weight: 400;
}
.hex,
.dial {
  display: grid;
  place-items: center;
  flex: none;
  position: relative;
  width: 3.16em;
  aspect-ratio: 1;
  color: #b1f5ff;
  background: linear-gradient(135deg, #d3f7ffbc, #3b586375 40%, #c4f6ffba);
}
.hex::before,
.dial::before {
  content: '';
  inset: 1px;
  position: absolute;
  background: radial-gradient(ellipse at 50% 80%, #67d7fa88, transparent 78%), #173441;
}
.hex,
.hex::before {
  clip-path: polygon(14% 0, 86% 0, 100% 14%, 100% 86%, 86% 100%, 14% 100%, 0 86%, 0 14%);
}
.hex svg,
.dial svg {
  z-index: 1;
  width: 62%;
  height: 62%;
  stroke-width: 2;
  filter: drop-shadow(0 0 5px #70ceff94);
}
.totals {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.68em;
}
.totals button {
  position: relative;
  gap: 0.7em;
  background: linear-gradient(0deg, #3895b121, transparent);
}
.totals button::before {
  content: '';
  position: absolute;
  inset: auto 0.45em 0.2em 2.45em;
  height: 0.7em;
  border-left: 1px solid #82dfef;
  transform: skewX(42deg);
  background: linear-gradient(90deg, #9ceaff, transparent) bottom/100% 1px no-repeat;
}
.totals strong {
  margin: 0.26em 0;
}
.dial,
.dial::before {
  border-radius: 50%;
}
.dial {
  width: 4.18em;
  box-shadow: 0 0 0 0.2em #a8eeff13;
  background: conic-gradient(#b9f5ff, #9fefff 25%, #c5ecff44 25%);
}
.dial::after {
  content: '';
  position: absolute;
  top: -0.13em;
  width: 0.31em;
  aspect-ratio: 1;
  background: #cefbff;
  box-shadow: 0 0 0.4em #aeedff;
  border-radius: 50%;
}
.ratios,
.curve,
.bars {
  min-height: 0;
  margin: 0 0.55em 0 0.86em;
  display: grid;
}
.ratios {
  padding: 1.25em 0 0.15em;
  gap: 0.46em;
  grid-template-rows: auto repeat(3, minmax(0, 1fr));
}
.legend {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 1.1em;
  font-size: 0.95em;
}
.legend small {
  margin-right: auto;
  color: var(--axis);
}
.legend span {
  display: flex;
  align-items: center;
  gap: 0.36em;
}
.legend span::before {
  content: '';
  width: 1.22em;
  height: 0.2em;
  background: var(--tone, var(--ice));
  box-shadow: 0 0 4px #c4faff68;
}
.legend .gold {
  --tone: #ffde76;
  color: #efffff;
}
.ratios .legend span::before,
.bars .legend span::before {
  width: 0.85em;
  height: 0.85em;
  background: linear-gradient(90deg, transparent, var(--tone, var(--ice)));
}
.ratios button {
  display: grid;
  grid-template-columns: 3.45em 1fr;
  gap: 0 0.4em;
  text-align: left;
  font-size: 0.97em;
}
.ratios button > span:first-child {
  grid-row: 1 / 3;
}
.ratio {
  display: flex;
  gap: 0.74em;
  align-items: center;
  color: var(--ice);
}
.ratio.gold {
  color: #ffda6a;
}
.ratio > span:last-child {
  width: 3.8em;
  text-align: right;
  color: #eefaff;
}
.scale {
  flex: 1;
  background: #ddf5fa26;
  height: 0.17em;
}
.scale i {
  display: block;
  position: relative;
  height: 100%;
  background: linear-gradient(90deg, transparent, currentColor);
}
.scale i::after {
  content: '';
  position: absolute;
  top: 50%;
  right: 0;
  transform: translate(50%, -50%);
  width: 0.42em;
  aspect-ratio: 1;
  border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 0.35em currentColor;
}

.curve,
.bars {
  grid-template-rows: auto auto minmax(0, 1fr);
  padding-bottom: 2em;
}
.monitor-stats .curve {
  grid-template-rows: auto minmax(0, 1fr);
  padding-top: 1.22em;
}
.plot-title {
  display: flex;
  align-items: center;
  gap: 0.65em;
  letter-spacing: 0.06em;
  font-weight: 600;
  color: #dcf8ff;
  margin-bottom: 0.95em;
  text-shadow: 0 0 0.48em #79dfffbb;
}
.plot-title::before {
  content: '';
  box-sizing: border-box;
  height: 1em;
  width: 1em;
  border: 1px solid #91c7d7aa;
  background: radial-gradient(circle, #c5faff 0.16em, #85c8dc38 0.22em);
}
.switcher {
  position: relative;
  margin-left: auto;
  font-size: 0.95em;
  font-weight: 400;
  letter-spacing: normal;
  pointer-events: auto;
}
.plots > .switcher {
  position: absolute;
  right: 14%;
  top: 0.43em;
}
select {
  border: 1px solid #a1e2f262;
  background: #042b3b69;
  font: inherit;
  color: #e2f8fc;
  padding: 0.1em 1.52em 0.1em 0.56em;
  min-height: 1.86em;
  cursor: pointer;
  appearance: none;
  border-radius: 0;
}
select:hover {
  border-color: #91eaff;
}
select option {
  background: #123343;
}
.switcher svg {
  position: absolute;
  top: 50%;
  right: 0.28em;
  transform: translateY(-50%);
  height: 1em;
  width: 1em;
  pointer-events: none;
}
.plot {
  position: relative;
  margin: 1.56em 0.28em 0 2.22em;
  min-height: 0;
  color: var(--ice);
}
.bars .plot {
  margin-top: 1.82em;
}
.gridline {
  position: absolute;
  width: 100%;
  left: 0;
  border-bottom: 1px dashed var(--line-color);
}
.gridline:first-child {
  border-bottom: 1px solid #cdefff94;
}
.gridline i {
  position: absolute;
  transform: translateY(-50%);
  right: calc(100% + 0.64em);
  font-style: normal;
  font-size: 0.9em;
  color: var(--axis);
}
.linechart,
.samples {
  position: absolute;
  width: 100%;
  height: 100%;
  inset: 0;
  overflow: visible;
}
.linechart path {
  stroke-width: 1.55;
}
.guide {
  position: absolute;
  height: 100%;
  width: 1px;
  background: linear-gradient(transparent, #ddf8ff66, #ddf8ff40);
}
.marker {
  position: absolute;
  width: 0.44em;
  height: 0.44em;
  border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 0.6em currentColor;
  transform: translate(-50%, 50%);
}
.marker b {
  text-shadow:
    0 1px 4px #00161d,
    0 0 5px #102e38;
  font:
    bold 1.12em/1 'Arial Narrow',
    Arial,
    sans-serif;
  position: absolute;
  left: 50%;
  transform: translate(var(--side), var(--dy));
  white-space: nowrap;
}
.samples {
  display: flex;
}
.samples button {
  position: relative;
  flex: 1;
  min-width: 0;
  align-items: end;
}
.samples button:hover {
  background: linear-gradient(transparent, #a4e9fa17);
}
.tick {
  position: absolute;
  top: calc(100% + 0.4em);
  left: 50%;
  transform: translateX(-50%);
  font-size: 0.9em;
  color: var(--axis);
}
.column {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  position: relative;
  min-height: 1px;
  width: min(27%, 0.62em);
  background: linear-gradient(#d7ffff22, #a8d9de7d 55%, #c2fbff);
  box-shadow: 0 0 0.86em #a8eaff30;
}
.column::after {
  content: '';
  width: 210%;
  height: 0.19em;
  background: #d1faffad;
  box-shadow: 0 0 0.6em #a2eaff;
}
.column b {
  position: absolute;
  bottom: calc(100% + 0.24em);
  color: #e1ffff;
  font:
    bold 0.97em/1.2 'Arial Narrow',
    Arial,
    sans-serif;
}
@container (max-width: 306px) {
  .levels,
  .totals {
    font-size: 0.92em;
  }
  .hex {
    width: 2.58em;
  }
  .dial {
    width: 3.45em;
  }
  .levels button,
  .totals button {
    gap: 0.25em;
  }
  .bars .tick {
    font-size: 0.84em;
  }
}
@media (max-height: 760px) {
  .plot-title {
    margin-bottom: 0.46em;
  }
  .ratios,
  .monitor-stats .curve {
    padding-top: 0.68em;
  }
}
</style>
