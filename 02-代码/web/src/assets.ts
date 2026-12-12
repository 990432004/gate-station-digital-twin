import { settings, discharge, flow, type Params } from './model.ts'
import type { Building } from './floors'
import type { View } from './scene'
import type { Point } from './navigation'

type XYZ = [number, number, number]
type Pairs = [string, string][]
type Row = (typeof settings)[number][number]
type Cut = { building: Building; floor: number; height: number }
type Position = (s: Params) => XYZ
type Mode =
  | 'outside'
  | 'inside'
  | 'hall'
  | 'deep'
  | 'crane'
  | 'gallery'
  | 'patrol'
  | 'roof'
  | 'floating'
  | 'office'
export interface Asset {
  id: string
  name: string
  site: Point
  group: string
  view: View
  floor?: number
  station?: number
  zones: number[]
  mode: Mode
  priority: 1 | 2 | 3
  /** Foundation-mounted components stay on their datum during a floor lift. */
  fixed?: boolean
  pos: Position
  radius: number
  eye: XYZ
  rows: Row[]
  properties: Pairs
  metrics: (s: Params) => Pairs
  state: (s: Params) => string
}

const sections = new Set<View>(['channel', 'pump', 'outlet', 'aux', 'lift', 'service', 'sluice'])

/** The floor index names the level left open, starting at the top of each building.
 * A patrol temporarily clears all lifts, even if the navigation state retains one. */
export function assetPosition(a: Asset, s: Params, cut: Cut | null = null, zone = -1): XYZ {
  const [x, y, z] = a.pos(s)
  const raised =
    cut &&
    cut.building === a.site &&
    zone < 0 &&
    !a.fixed &&
    (a.mode === 'roof' || (a.floor !== undefined && a.floor < cut.floor))
  return [x, y + (raised ? cut.height : 0), z]
}

/** Filter by actual assembly visibility before screen-space culling and occlusion. */
export function assetVisible(a: Asset, cut: Cut | null = null, zone = -1, view: View | boolean = false) {
  if (zone >= 0) return a.zones.includes(zone)
  if (a.mode === 'patrol') return false
  if (cut) {
    if (a.site !== cut.building || a.floor !== cut.floor) return false
    return cut.height > 0.01
  }
  if (a.mode === 'gallery' || a.mode === 'office') return false
  const section = typeof view === 'boolean' ? view : sections.has(view)
  switch (a.mode) {
    case 'deep':
      return section
    case 'crane':
      return view === 'lift'
    case 'hall':
      return view === 'drum' && a.site === 'gate'
    case 'inside':
      return section || (view === 'drum' && a.site === 'gate')
    case 'floating':
    case 'roof':
      return !section
    default:
      return true
  }
}

export const assets: Asset[] = []
export const assetById = new Map<string, Asset>()
type Spec = Pick<Asset, 'site' | 'group' | 'view'> &
  Partial<Omit<Asset, 'id' | 'name' | 'pos' | 'site' | 'group' | 'view'>>
const fixedState = () => '固定'
const number = (v: number, n = 2) => v.toFixed(n)
const metres = (v: number) => number(v) + ' m'
const percent = (v: number) => number(v * 100, 1) + '%'
const speed = (v: number) => number(v, 0) + ' rpm'
const rate = (v: number) => number(v) + ' m³/s'
const running = (v: number) => (v > 0.0001 ? '运行' : '停机')
const opening = (v: number, max: number) => (v < 0.001 ? '全关' : v >= max - 0.001 ? '全开' : '部分开启')
const station = (v: number) => (Math.abs(v - Math.round(v)) < 0.001 ? Math.round(v) + 1 + ' 号孔' : '横移中')
const water = (s: Params): Pairs => [
  ['上游水位', metres(s.level)],
  ['下游水位', metres(s.tail)],
  ['水位差', metres(s.level - s.tail)],
]
const travel = (xs: number[], index: number) => {
  const lo = Math.floor(index),
    hi = Math.min(lo + 1, xs.length - 1)
  return xs[lo] + (xs[hi] - xs[lo]) * (index - lo)
}
const pumps = [3.95, 16.15, 29.85, 43.55, 55.75]
const gates = [-58.4, -48.9, -38.5, -29, -18.6, -9.1]
const sides = [
  ['left', '左', -1],
  ['right', '右', 1],
] as const
function register(id: string, name: string, anchor: XYZ | Position, spec: Spec) {
  if (assetById.has(id)) throw new Error('重复设备编号 ' + id)
  const pos: Position = typeof anchor === 'function' ? anchor : () => [...anchor]
  const item: Asset = {
    radius: 0.8,
    eye: [2.3, 3.1, -3.9],
    zones: [],
    priority: 2,
    mode: 'outside',
    rows: [],
    properties: [],
    state: fixedState,
    metrics: (s) => [['中心标高', metres(pos(s)[1])]],
    ...spec,
    id,
    name,
    pos,
  }
  assets.push(item)
  assetById.set(id, item)
}

function pumpData(s: Params, i: number): Pairs {
  const intake = Math.abs(s.intake - i) < 0.001 ? Math.min(1, s.intakeLift / 6) : 1
  return [
    ['转速', speed(s.pumps[i])],
    ['排水流量', rate(discharge(s, i))],
    ['进水净开度', percent(intake)],
    ['左孔净开高', metres(Math.min(s.work[2 * i], s.emergency[2 * i]))],
    ['右孔净开高', metres(Math.min(s.work[2 * i + 1], s.emergency[2 * i + 1]))],
  ]
}

// 阀组没有独立压力输入。以泵轴高程为基准，按相邻水位折算静水表压，
// 与管内压力表读数分开。流量沿用主泵进水检修门与两孔出水门的共同约束。
function passageData(s: Params, i: number, upstream: boolean): Pairs {
  const level = upstream ? s.level : s.tail
  return [
    ['关联泵转速', speed(s.pumps[i])],
    ['机组排水流量', rate(discharge(s, i))],
    [upstream ? '上游水位' : '下游水位', metres(level)],
    ['泵轴处静水压', number(9.80665 * Math.max(0, level + 4.2), 1) + ' kPa'],
  ]
}

// 与辅机风扇、指针和指示灯共用运行比例。表针偏转以停机位置为零点。
function auxiliaryData(s: Params, i: number): Pairs {
  const v = s.aux[i]
  return [
    ['运行比例', percent(v)],
    ['风扇转速', speed((14.5 * v * 60) / (Math.PI * 2))],
    ['表针偏转', number((3.05 * v * 180) / Math.PI, 1) + '°'],
  ]
}

function unit(i: number, x: number) {
  const n = i + 1,
    prefix = n + ' 号'
  const related: Spec = {
    site: 'house',
    station: i,
    view: 'pump',
    group: '主泵机组',
    floor: 2,
    mode: 'deep',
    zones: [2],
    rows: [settings[1][i]],
    state: (s) => running(s.pumps[i]),
    metrics: (s) => pumpData(s, i),
  }
  const rated: Pairs = [
    ['泵型', '竖井贯流泵'],
    ['设计流量', '50 m³/s'],
    ['额定功率', '1850 kW'],
    ['叶轮中心高程', '−4.20 m'],
  ]
  register('pump-' + n, prefix + '贯流泵', [x, -2.06, 1.5], {
    ...related,
    priority: 1,
    radius: 1.48,
    eye: [5.2, 6.7, -8],
    properties: rated,
  })
  register('impeller-' + n, prefix + '泵叶轮', [x, -4.2, -0.73], {
    ...related,
    radius: 1.63,
    eye: [1.25, 2.8, -4.1],
    properties: [
      ['所属机组', prefix + '贯流泵'],
      ['叶片数', '4'],
      ['旋转轴', '水平轴'],
    ],
    metrics: (s) => [
      ['转速', speed(s.pumps[i])],
      ['每秒转数', number(s.pumps[i] / 60) + ' r/s'],
      ['排水流量', rate(discharge(s, i))],
    ],
  })
  register('motor-' + n, prefix + '主电机', [x, -4.2, 9.4], {
    ...related,
    priority: 1,
    radius: 1.65,
    eye: [1.6, 4.8, -6.3],
    properties: [
      ['安装位置', '电动机竖井'],
      ['额定功率', '1850 kW'],
      ['所属机组', prefix + '贯流泵'],
    ],
  })
  register('shaft-' + n, prefix + '主传动轴', [x, -4.2, 5.3], {
    ...related,
    radius: 0.65,
    eye: [2.5, 2.4, -1.1],
    properties: [
      ['布置方式', '水平布置'],
      ['联轴器', '3 处'],
      ['所属机组', prefix + '贯流泵'],
    ],
  })
  register('bearing-' + n, prefix + '泵轴承座', [x, -4.2, 3.6], {
    ...related,
    priority: 3,
    radius: 0.72,
    eye: [1.7, 1.9, -1.6],
    properties: [
      ['位置', '泵轴中段'],
      ['配套附件', '就地仪表'],
    ],
  })
  register('dial-' + n, prefix + '泵就地仪表', [x, -2.84, 3.51], {
    ...related,
    priority: 3,
    radius: 0.26,
    rows: [],
    eye: [0.4, 0.8, -2.2],
    properties: [
      ['类型', '指针仪表'],
      ['位置', '轴承座上方'],
    ],
    state: () => '就地',
    metrics: (s) => [
      ['关联机组', running(s.pumps[i])],
      ['机组转速', speed(s.pumps[i])],
    ],
  })
  const deck: Spec = { ...related, view: 'house', mode: 'hall', zones: [0], floor: 0 }
  register('hatch-' + n, prefix + '泵组检修孔', [x, 3.995, 9.5], {
    ...deck,
    radius: 2.45,
    eye: [2.5, 7.2, 4.7],
    properties: [
      ['形式', '分块盖板'],
      ['对应设备', prefix + '贯流泵'],
    ],
    priority: 1,
  })
  const cabinets = ['机组控制柜', '测量仪表柜', '电机保护柜', '辅助电源柜']
  cabinets.forEach((label, k) => {
    register('panel-' + n + '-' + (k + 1), prefix + label, [x + (k - 1.5) * 0.861, 5.34, 21.29], {
      ...deck,
      group: '电气控制',
      radius: 0.425,
      eye: [0.42, 1.25, -2.95],
      priority: k === 0 ? 1 : 3,
      properties: [
        ['所属机组', prefix + '贯流泵'],
        ['柜组位置', '第 ' + (k + 1) + ' 面'],
        ['面板', k === 0 ? '显示屏' : '双表盘'],
      ],
      metrics: (s) => [
        ['机组状态', running(s.pumps[i])],
        ['转速', speed(s.pumps[i])],
        ['排水流量', rate(discharge(s, i))],
      ],
      state: () => '就地',
      rows: k === 0 ? related.rows : [],
    })
  })

  // The civil gallery only appears below the raised motor block. The patrol
  // passage has its own mesh and datum and must not duplicate its labels.
  for (const [side, label, sign] of sides) {
    const pipe: Spec = {
      site: 'house',
      station: i,
      view: 'channel',
      group: '廊道设施',
      floor: 3,
      mode: 'gallery',
      properties: [
        ['位置', '泵廊层'],
        ['对应机组', prefix + '贯流泵'],
      ],
      metrics: (s) => [['盖板标高', metres(-8.24)], ...passageData(s, i, sign > 0)],
      priority: 2,
      eye: [1.2, 3.4, 2.1],
    }
    register(
      'gallery-hatch-' + n + '-' + side,
      prefix + (sign < 0 ? '下游' : '上游') + '检修盖板',
      [x, -8.24, 2.4 + sign * 2.04],
      pipe,
    )
    register(
      'gallery-line-' + n + '-' + side,
      prefix + (sign < 0 ? '下游' : '上游') + '管线阀组',
      [x, -7.2, 2.4 + sign * 4.6],
      {
        ...pipe,
        priority: 1,
        eye: [1.24, 2.13, -sign * 2.38],
        properties: [
          ['位置', '泵廊层'],
          ['类型', '手轮隔断阀'],
          ['附件', '就地压力表'],
          ['静压基准', '泵轴高程 −4.20 m'],
        ],
        state: () => '手动',
        metrics: (s) => [['阀体中心高程', metres(-7.52)], ...passageData(s, i, sign > 0)],
      },
    )
    register(
      'gallery-valve-' + n + '-' + side,
      prefix + '泵廊' + label + '侧手阀',
      [x + sign * 4.6, -2.58, -1.27],
      {
        ...pipe,
        mode: 'patrol',
        floor: undefined,
        zones: [2],
        radius: 0.36,
        priority: 3,
        eye: [0, 0.72, -2.6],
        properties: [
          ['类型', '手轮阀'],
          ['位置', '叶轮检修区' + label + '侧立管'],
          ['静压基准', '泵轴高程 −4.20 m'],
        ],
        state: () => '手动',
        metrics: (s) => [['手轮中心高程', metres(-2.58)], ...passageData(s, i, false)],
      },
    )
  }
}
pumps.forEach((x, i) => unit(i, x))

// Six twin-pick gate hoists and their continuous wire ropes.
gates.forEach((x, i) => {
  const n = i + 1,
    label = n + ' 号',
    row = settings[2][i]
  const available = (s: Params) => Math.min(s.gates[i], Math.abs(s.repair - i) < 0.001 ? s.repairLift : 4.5)
  const common: Spec = {
    site: 'gate',
    group: '水闸启闭',
    view: 'sluice',
    station: i,
    rows: [row],
    state: (s) => opening(s.gates[i], 4.5),
    metrics: (s) => [
      ['提升高度', metres(s.gates[i])],
      ['开度', percent(s.gates[i] / 4.5)],
      ['净开高', metres(available(s))],
      ['水位差', metres(s.level - s.tail)],
      ['过闸状态', s.level > s.tail && available(s) > 0.001 ? '泄流' : '无正向泄流'],
    ],
  }
  register('gate-' + n, label + '工作闸门', (s) => [x, 2.27 + s.gates[i], 16.7], {
    ...common,
    priority: 1,
    radius: 2.55,
    floor: 1,
    eye: [1.8, 1.2, -8.4],
    properties: [
      ['门型', '平面直升钢闸门'],
      ['净孔宽', '8.00 m'],
      ['孔高', '4.50 m'],
      ['底槛高程', '−1.87 m'],
    ],
  })
  const hoist: Spec = {
    ...common,
    mode: 'inside',
    view: 'drum',
    floor: 0,
    zones: [1],
    eye: [-2.12, 1.87, -3.3],
    metrics: (s) => [
      ['门叶提升', metres(s.gates[i])],
      ['开度', percent(s.gates[i] / 4.5)],
      ['单侧收绳量', metres(s.gates[i] * 2)],
      ['卷筒转数', number(s.gates[i] / (0.35 * Math.PI)) + ' 圈'],
    ],
  }
  register('hoist-' + n, label + '卷扬启闭机', [x, 9.68, 16.7], {
    ...hoist,
    priority: 1,
    radius: 0.93,
    properties: [
      ['驱动方式', '电动卷扬'],
      ['吊点', '双吊点'],
      ['对应闸门', label + '工作闸门'],
    ],
  })
  register('drive-' + n, label + '启闭电机', [x, 9.68, 17.53], {
    ...hoist,
    priority: 3,
    radius: 0.43,
    properties: [
      ['传动方式', '减速箱联动'],
      ['工作轴', '双卷筒共轴'],
    ],
    eye: [1.36, 1.42, 1.35],
  })
  for (const [side, title, sign] of sides) {
    const drumX = x + sign * 2.448
    register('drum-' + n + '-' + side, label + title + '卷筒', [drumX, 9.68, 16.7], {
      ...hoist,
      radius: 0.65,
      eye: [-sign * 1.65, 0.56, -1.67],
      properties: [
        ['所属机构', label + '卷扬启闭机'],
        ['卷绕方式', '单层螺旋'],
        ['吊点', title + '吊点'],
      ],
    })
    register(
      'rope-' + n + '-' + side,
      label + title + '吊点钢丝绳',
      (s) => [drumX, 2.97 + s.gates[i], 16.58],
      {
        ...common,
        priority: 3,
        radius: 0.33,
        floor: 1,
        eye: [1.8, 0.92, -2.64],
        properties: [
          ['所属机构', label + '卷扬启闭机'],
          ['连接部位', title + '侧动滑轮'],
        ],
        metrics: (s) => [
          ['吊点高程', metres(2.97 + s.gates[i])],
          ['收绳量', metres(2 * s.gates[i])],
        ],
      },
    )
  }
})
;[-53.65, -43.7, -33.75, -23.8, -13.85].forEach((x, i) => {
  register('gate-panel-' + (i + 1), '启闭机控制柜 ' + (i + 1), [x, 10.42, 13.11], {
    site: 'gate',
    view: 'drum',
    floor: 0,
    mode: 'hall',
    station: i,
    zones: [1],
    group: '电气控制',
    priority: 3,
    radius: 0.48,
    properties: [
      ['位置', '启闭机层'],
      ['相邻孔位', i + 1 + '、' + (i + 2) + ' 号孔'],
    ],
    state: () => '就地',
    metrics: (s) => [
      ['左邻闸门提升', metres(s.gates[i])],
      ['右邻闸门提升', metres(s.gates[i + 1])],
    ],
    eye: [0.6, 0.96, 2.1],
  })
})

// Quick gates share the pump intake but each downstream opening is independent.
for (let j = 0; j < 10; j++) {
  const i = j >> 1,
    x = pumps[i] + (j % 2 ? 3.05 : -3.05)
  const label = i + 1 + ' 号泵' + (j % 2 ? '右' : '左') + '孔'
  for (const key of ['work', 'emergency'] as const) {
    const working = key === 'work',
      z = working ? -19 : -22
    const name = label + (working ? '工作门' : '事故门')
    const outlet: Spec = {
      site: 'house',
      group: '出水门',
      view: 'outlet',
      station: i,
      priority: 2,
      rows: [settings[4][j + (working ? 0 : 10)]],
      state: (s) => opening(s[key][j], 6),
      metrics: (s) => [
        ['门叶提升', metres(s[key][j])],
        ['开度', percent(s[key][j] / 6)],
        ['本孔净开高', metres(Math.min(s.work[j], s.emergency[j]))],
        ['关联泵转速', speed(s.pumps[i])],
        ['机组排水流量', rate(discharge(s, i))],
      ],
    }
    register(key + '-' + (j + 1), name, (s) => [x, -0.89 + s[key][j], z], {
      ...outlet,
      floor: 2,
      fixed: true,
      mode: 'deep',
      radius: 1.83,
      eye: [0.54, 2.4, working ? 6.8 : -6.8],
      properties: [
        ['类别', working ? '快速工作闸门' : '快速事故闸门'],
        ['孔口尺寸', '4.60 × 6.00 m'],
        ['底槛高程', '−6.30 m'],
      ],
    })
    register(key + '-hoist-' + (j + 1), name + '卷扬机', [x, 7.32, z], {
      ...outlet,
      floor: 0,
      mode: 'inside',
      zones: [0],
      radius: 1.2,
      eye: [1.72, 4.4, working ? 3.8 : -3.8],
      properties: [
        ['对应闸门', name],
        ['驱动方式', '电动卷扬'],
        ['吊点数', '2'],
      ],
      metrics: (s) => [
        ['门叶提升', metres(s[key][j])],
        ['开度', percent(s[key][j] / 6)],
        ['单侧收绳量', metres(s[key][j] * 2)],
        ['卷筒转数', number(s[key][j] / (0.35 * Math.PI)) + ' 圈'],
      ],
    })
  }
}

// Maintenance hoists interpolate their bay centres exactly as equipment.ts.
for (const key of ['intake', 'repair'] as const) {
  const intake = key === 'intake',
    xs = intake ? pumps : gates,
    z = intake ? 23.5 : 18.9
  const x = (s: Params) => travel(xs, s[key])
  const lift = (s: Params) => (intake ? s.intakeLift : s.repairLift)
  const label = intake ? '进水检修' : '水闸检修'
  const max = intake ? 10.5 : 6.7
  const props: Pairs = [
    ['服务范围', intake ? '5 个进水孔' : '6 个水闸孔'],
    ['提升行程', metres(max)],
    ['孔口净宽', intake ? '10.70 m' : '8.00 m'],
    ['孔高', intake ? '6.00 m' : '4.50 m'],
  ]
  const spec: Spec = {
    site: intake ? 'house' : 'gate',
    group: '检修起吊',
    view: intake ? 'service' : 'sluice',
    properties: props,
    priority: 1,
    rows: intake ? settings[7].slice(0, 2) : settings[7].slice(2),
    state: (s) =>
      Math.abs(s[key] - Math.round(s[key])) > 0.001
        ? '横移中'
        : lift(s) >= max - 0.001
          ? '吊起'
          : opening(lift(s), intake ? 6 : 4.5),
    metrics: (s) => [
      ['当前孔位', station(s[key])],
      ['水平位置', metres(x(s))],
      ['提升高度', metres(lift(s))],
      ['门底高程', metres(lift(s) - (intake ? 6.45 : 1.87))],
      ['单侧收绳量', metres(lift(s) * 2)],
    ],
  }
  register(key, label + '门', (s) => [x(s), lift(s) + (intake ? -1.3 : 1.9), z], {
    ...spec,
    floor: intake ? 2 : 1,
    fixed: true,
    mode: intake ? 'deep' : 'outside',
    radius: 2.9,
    eye: [1.1, 2.1, 8.2],
  })
  register(key + '-hoist', label + '电动葫芦', (s) => [x(s), intake ? 10.82 : 10.03, z], {
    ...spec,
    floor: 0,
    mode: 'inside',
    zones: [intake ? 0 : 1],
    radius: 1.2,
    eye: [1.2, 3.5, -4.8],
  })
}
const crane: Spec = {
  site: 'house',
  group: '检修起吊',
  view: 'lift',
  mode: 'crane',
  floor: 0,
  zones: [0],
  properties: [
    ['形式', '电动双梁桥式'],
    ['主钩额定起重量', '32 t'],
    ['副钩额定起重量', '5 t'],
    ['吊钩下放范围', '1.00–9.00 m'],
  ],
  rows: settings[6],
  state: (s) => (s.hook < 1.001 ? '收钩' : '悬吊'),
  metrics: (s) => [
    ['大车横移', metres(s.craneX)],
    ['小车纵移', metres(s.craneZ)],
    ['吊钩下放', metres(s.hook)],
    ['吊钩中心高程', metres(14.058 - s.hook)],
  ],
}
register('crane', '双梁桥式起重机', (s) => [s.craneX + 1.03, 14.67, 5], {
  ...crane,
  priority: 1,
  radius: 2,
  eye: [9, 9, -12],
})
register('crane-trolley', '起重小车', (s) => [s.craneX, 15.83, s.craneZ], {
  ...crane,
  radius: 1.25,
  eye: [3.6, 4.8, -4.25],
})
register('crane-hook', '桥机吊钩', (s) => [s.craneX, 14.058 - s.hook, s.craneZ], {
  ...crane,
  radius: 0.62,
  eye: [2.5, 0.56, -2.8],
})
register('crane-cab', '桥机驾驶室', (s) => [s.craneX + 1.964, 12.73, 17.24], {
  ...crane,
  radius: 1.15,
  priority: 3,
  eye: [3.3, 1.2, -3.71],
})

settings[5].forEach((row, i) => {
  const name = row.label,
    x = pumps[i],
    n = i + 1
  const aux: Spec = {
    site: 'house',
    group: '辅机系统',
    view: 'aux',
    station: i,
    mode: 'deep',
    floor: 1,
    rows: [row],
    state: (s) => running(s.aux[i]),
    eye: [1.28, 2.48, 3.76],
    metrics: (s) => [...auxiliaryData(s, i), ['就地指示', s.aux[i] > 0.001 ? '亮' : '灭']],
  }
  register('aux-' + n, name, [x, 1.45, -7.79], {
    ...aux,
    priority: 1,
    radius: 0.96,
    properties: [
      ['所在区域', '中间层辅机间'],
      ['机组类型', i === 4 ? '压缩空气设备' : '电动水泵'],
    ],
  })
  register('aux-panel-' + n, name + '控制箱', [x + 0.99, 1.5, -6.99], {
    ...aux,
    priority: 3,
    radius: 0.39,
    properties: [
      ['关联设备', name],
      ['操作位置', '机旁'],
    ],
  })
  register('aux-cabinet-' + n, name + '机旁配电柜', [x + 3.32, 1.7, -8.04], {
    ...aux,
    group: '电气控制',
    eye: [0.84, 1.55, 3.16],
    properties: [
      ['配电对象', name],
      ['安装位置', '中间层服务平台'],
    ],
    state: () => '就地',
    metrics: (s) => [
      ['关联设备', running(s.aux[i])],
      ['运行比例', percent(s.aux[i])],
    ],
  })
  register('aux-gauge-' + n, name + '压力表', [x, 2.46, -7.89], {
    ...aux,
    priority: 3,
    radius: 0.27,
    properties: [
      ['关联设备', name],
      ['读数形式', '指针式'],
    ],
    state: () => '就地',
    rows: [],
    metrics: (s) => [['关联设备', running(s.aux[i])], ...auxiliaryData(s, i)],
  })
  for (const [side, label, sign] of sides) {
    register('aux-valve-' + n + '-' + side, name + label + '侧手阀', [x + sign * 1.349, 2.713, -8.62], {
      ...aux,
      priority: 3,
      radius: 0.3,
      rows: [],
      properties: [
        ['阀门位置', label + '侧支管'],
        ['关联设备', name],
      ],
      state: () => '手动',
      metrics: (s) => [['关联设备状态', running(s.aux[i])], ...auxiliaryData(s, i)],
    })
  }
})
register('receiver', '压缩空气储罐', [53.4, 1.885, -8], {
  site: 'house',
  group: '辅机系统',
  view: 'aux',
  floor: 1,
  mode: 'deep',
  station: 4,
  properties: [
    ['布置方式', '立式'],
    ['关联设备', '空压机'],
  ],
  state: fixedState,
  metrics: (s) => [['空压机状态', running(s.aux[4])], ...auxiliaryData(s, 4)],
  eye: [1.5, 2.3, 4.1],
})
for (const [i, x] of [-2.8, 10, 22.94, 36.76, 49.7, 62.3].entries()) {
  for (const [key, label, fire] of [
    ['fire', '消防', true],
    ['supply', '供水', false],
  ] as const) {
    register(
      key + '-valve-' + (i + 1),
      label + '立管阀 ' + (i + 1),
      [x, fire ? 5.93 : 5.16, fire ? -12.61 : 20.49],
      {
        site: 'house',
        group: '供水管路',
        view: 'house',
        floor: 0,
        mode: 'hall',
        zones: [0],
        priority: 3,
        station: Math.min(i, 4),
        properties: [
          ['管线', label + '支路'],
          ['操作形式', '手轮'],
        ],
        state: () => '手动',
        metrics: (s) => [['对应供水泵', running(s.aux[fire ? 0 : 3])], ...auxiliaryData(s, fire ? 0 : 3)],
        radius: 0.32,
        eye: [0.44, 1.45, -2.4],
      },
    )
  }
}
for (const [i, x] of [6.75, 42.55, 51.35].entries()) {
  for (const z of [-18, 18]) {
    const n = i * 2 + (z < 0 ? 1 : 2)
    register('vent-' + n, '屋面通风口 ' + n, [x, 23.72, z], {
      site: 'house',
      view: 'house',
      mode: 'roof',
      priority: 3,
      group: '通风设施',
      radius: 1.6,
      eye: [3.5, 6, 4.7],
      properties: [
        ['位置', '主泵房屋面'],
        ['构造', '百叶格栅'],
      ],
      metrics: (s) => [
        ['格栅标高', metres(23.75)],
        ['泵房运行机组', s.pumps.filter((rpm) => rpm > 0).length + ' 台'],
        ['泵房排水流量', rate(flow(s))],
      ],
    })
  }
}

const belt = (s: Params) => Math.max(...s.rakes)
const rack: Spec = { site: 'rack', view: 'rack', group: '清污系统', eye: [2.8, 4, 6.9] }
pumps.forEach((x, i) => {
  const n = i + 1,
    row = settings[3][i]
  const common: Spec = {
    ...rack,
    station: i,
    rows: [row],
    state: (s) => running(s.rakes[i]),
    metrics: (s) => [
      ['运行比例', percent(s.rakes[i])],
      ['链条线速', number(0.85 * s.rakes[i]) + ' m/s'],
      ['输送带速度', number(belt(s) * 1.28) + ' m/s'],
    ],
  }
  register('rake-' + n, n + ' 号清污机', [x, 5.55, 52.53], {
    ...common,
    priority: 1,
    radius: 1.37,
    properties: [
      ['驱动形式', '双排链耙'],
      ['对应机组', n + ' 号贯流泵'],
    ],
    eye: [3.55, 5.66, 9.38],
  })
  for (const [side, label, sign] of sides) {
    register('screen-' + n + '-' + side, n + ' 号清污机' + label + '栅', [x + sign * 2.65, 4.13, 53.24], {
      ...common,
      radius: 1.91,
      properties: [
        ['位置', label + '侧'],
        ['清理方式', '链耙循环'],
      ],
    })
  }
  register('rake-panel-' + n, n + ' 号清污控制箱', [x, 4.61, 49.58], {
    ...common,
    radius: 0.55,
    priority: 3,
    eye: [1.13, 1.55, -2.56],
    properties: [
      ['所属设备', n + ' 号清污机'],
      ['位置', '清污机桥工作面'],
    ],
  })
  register('boom-' + n, '拦漂排 ' + n, (s) => [3.6 + i * 10.8, s.level + 0.025, 78 + 5.6 * i], {
    ...rack,
    mode: 'floating',
    radius: 1.93,
    priority: 3,
    state: () => '漂浮',
    properties: [
      ['位置', '上游进水前池'],
      ['构造', '浮筒'],
    ],
    metrics: (s) => [
      ['上游水位', metres(s.level)],
      ['浮筒中心高程', number(s.level + 0.025, 3) + ' m'],
    ],
    eye: [6.6, 8.3, 6.2],
  })
})
for (const drive of [false, true]) {
  register(
    drive ? 'belt-drive' : 'belt',
    drive ? '输送带驱动电机' : '清污输送带',
    drive ? [62.93, 4.12, 50.11] : [29.85, 4.25, 51.08],
    {
      ...rack,
      priority: drive ? 2 : 1,
      radius: drive ? 0.51 : 1.04,
      rows: settings[3],
      eye: drive ? [2, 2.6, -2.7] : [4.3, 5.6, -5.3],
      state: (s) => running(belt(s)),
      properties: [
        ['联动对象', '5 组清污机'],
        ['控制方式', '跟随最高运行比例'],
      ],
      metrics: (s) => [
        ['运行比例', percent(belt(s))],
        ['带速', number(1.28 * belt(s)) + ' m/s'],
        ['清污机运行', s.rakes.filter((v) => v > 0).length + ' 组'],
      ],
    },
  )
}
for (const main of [false, true]) {
  const site = main ? 'gate' : 'rack'
  const xs = main ? [-53.65, -33.75, -13.85] : [10.05, 36.7, 62.35]
  xs.forEach((x, i) =>
    register(
      site + '-gauge-' + (i + 1),
      (main ? '闸前' : '栅前') + '水尺 ' + (i + 1),
      [x, 3.33, main ? 25.94 : 55.95],
      {
        site,
        view: site,
        group: '水位观测',
        radius: 0.42,
        eye: [0.62, 1.26, 4.13],
        priority: 2,
        properties: [
          ['位置', main ? '水闸上游' : '清污机桥上游'],
          ['刻度间距', '0.10 m'],
        ],
        rows: settings[0],
        metrics: water,
        state: () => '就地',
      },
    ),
  )
}

// The Wan hoist is stationary on the single floor; its roof lifts separately.
for (let i = 0; i < 4; i++) {
  const x = 171.45 + i * 7.5,
    n = i + 1
  const wan: Spec = {
    site: 'wan',
    group: '万弓塘河',
    view: 'wan',
    rows: [settings[8][i]],
    station: i,
    state: (s) => opening(s.wan[i], 4.5),
    metrics: (s) => [
      ['提升高度', metres(s.wan[i])],
      ['开度', percent(s.wan[i] / 4.5)],
      ['上游水位', metres(s.level)],
      ['支河水位', metres((s.level + s.tail) / 2)],
    ],
  }
  register('wan-' + n, '万弓塘河 ' + n + ' 号门', (s) => [x, 3.17 + s.wan[i], 13.05], {
    ...wan,
    priority: 1,
    radius: 2.13,
    eye: [0.86, 0.6, -8.1],
    properties: [
      ['门型', '平面直升钢板门'],
      ['孔宽', '6.00 m'],
      ['底槛高程', '−1.87 m'],
    ],
  })
  const lift: Spec = {
    ...wan,
    floor: 0,
    mode: 'inside',
    eye: [1.05, 3.57, -4.28],
    metrics: (s) => [
      ['门叶提升', metres(s.wan[i])],
      ['开度', percent(s.wan[i] / 4.5)],
      ['单侧收绳量', metres(s.wan[i])],
      ['卷筒转数', number(s.wan[i] / (0.33 * 2 * Math.PI)) + ' 圈'],
    ],
  }
  register('wan-hoist-' + n, '万弓塘河 ' + n + ' 号启闭机', [x, 8.71, 12.72], {
    ...lift,
    priority: 1,
    properties: [
      ['机构', '双卷筒卷扬机'],
      ['对应闸门', n + ' 号门'],
    ],
  })
  register('wan-motor-' + n, '万弓塘河 ' + n + ' 号电机', [x - 0.37, 8.39, 11.56], {
    ...lift,
    radius: 0.49,
    properties: [
      ['传动方式', '电动卷扬'],
      ['对应闸门', n + ' 号门'],
    ],
  })
  for (const [side, title, sign] of sides) {
    register(
      'wan-drum-' + n + '-' + side,
      '万弓塘河 ' + n + ' 号' + title + '卷筒',
      [x + sign * 1.74, 8.71, 12.72],
      {
        ...lift,
        radius: 0.61,
        properties: [
          ['吊点', title + '侧'],
          ['对应闸门', n + ' 号门'],
        ],
      },
    )
    register(
      'wan-panel-' + n + '-' + side,
      '万弓塘河 ' + n + ' 号' + title + '侧电柜',
      [x + sign * 1.98, 5.76, 12.28],
      {
        ...wan,
        radius: 0.76,
        mode: 'office',
        floor: 0,
        priority: 3,
        properties: [
          ['位置', '启闭平台下方'],
          ['相邻闸门', n + ' 号门'],
        ],
        state: () => '就地',
        rows: [],
        eye: [-0.42 * sign, 1.14, 2.37],
      },
    )
  }
}
for (let i = 0; i < 3; i++) {
  const angle = (s: Params) => ((Math.PI / 2) * s.lan[i]) / 4.5
  register(
    'lan-' + (i + 1),
    '岚山 ' + (i + 1) + ' 号翻板门',
    (s) => [95 - 5.06 * Math.sin(angle(s)), -1.87 + 5.06 * Math.cos(angle(s)), -223.5 + i * 6.5],
    {
      site: 'lan',
      group: '岚山排水闸',
      view: 'lan',
      priority: 1,
      station: i,
      rows: [settings[8][4 + i]],
      radius: 2.1,
      eye: [8.3, 4.7, 1.5],
      properties: [
        ['门型', '底轴翻板门'],
        ['孔宽', '5.00 m'],
        ['底槛高程', '−1.87 m'],
      ],
      state: (s) => opening(s.lan[i], 4.5),
      metrics: (s) => [
        ['翻转比例', percent(s.lan[i] / 4.5)],
        ['转角', number((angle(s) * 180) / Math.PI, 1) + '°'],
        ['支河水位', metres((s.level + s.tail) / 2)],
        ['下游水位', metres(s.tail)],
      ],
    },
  )
}

// Desk monitors and reception terminal follow each management slab independently.
for (let k = 0; k < 3; k++) {
  const base = 4.34 + k * 3.44
  const floor = 2 - k
  for (const [side, , sign] of sides)
    for (let room = 0; room < 7; room++) {
      const reception = k === 0 && sign === 1 && room === 1
      const z = 59.91 + 5.44 * room
      const name = reception
        ? '一层接待终端'
        : k + 1 + 'F ' + (sign < 0 ? 'A' : 'B') + (room + 1) + ' 办公终端'
      register(
        'terminal-' + (k + 1) + '-' + side + '-' + (room + 1),
        name,
        reception ? [78.74, base + 1.27, z + 1.32] : [74.5 + sign * 6.48, base + 1.06, z],
        {
          site: 'management',
          view: 'management',
          mode: 'office',
          group: '办公终端',
          floor,
          priority: reception ? 1 : 3,
          properties: [
            ['楼层', k + 1 + ' 层'],
            ['区域', reception ? '接待区' : '办公区'],
          ],
          state: () => '就地',
          radius: 0.52,
          eye: reception ? [0.34, 1.5, -2.3] : [-sign * 2.28, 1.37, 1.01],
          metrics: () => [
            ['楼面高程', metres(base)],
            ['所在区域', reception ? '接待区' : '办公区'],
          ],
        },
      )
    }
}
