import { assets, type Asset } from './assets.ts'

type Category = 'mechanical' | 'electrical' | 'instrument' | 'accessory'
export type WorkKind = 'fault' | 'overhaul' | 'care' | 'plan'
export interface Order {
  id: string
  asset: Asset
  date: string
  time: string
  reason: string
  status: string
  pending: boolean
}
export interface Month {
  month: number
  title: string
  orders: Record<WorkKind, Order[]>
}

// 每个点位都按台账原始记录计数，重点设备与专业分类是两种不同的统计口径。
export const distribution = (
  [
    ['house', '主泵房', '#76f5df'],
    ['gate', '澥浦水闸', '#55bcff'],
    ['rack', '清污机桥', '#43e3fb'],
    ['management', '管理房', '#e8d286'],
    ['wan', '万弓塘河新闸', '#a1bfff'],
    ['lan', '岚山排水闸', '#ffb75a'],
  ] as const
).map(([site, name, color]) => {
  const items = assets.filter((a) => a.site === site)
  return { site, name, color, items, ratio: items.length / assets.length }
})

function category(a: Asset): Category {
  if (/^(dial-|aux-gauge-|(?:gate|rack)-gauge-|panel-\d+-2$)/.test(a.id)) return 'instrument'
  if (
    /^(drive-|motor-|panel-|gate-panel-|rake-panel-|aux-(?:panel|cabinet)-|wan-(?:motor|panel)-|belt-drive|terminal-)/.test(
      a.id,
    )
  )
    return 'electrical'
  if (/^(hatch-|gallery-|vent-|fire-|supply-|boom-|screen-|receiver|rope-|aux-valve-)/.test(a.id))
    return 'accessory'
  return 'mechanical'
}

const categorySets = (
  [
    ['mechanical', '机械设备'],
    ['electrical', '电气设备'],
    ['instrument', '仪表设备'],
    ['accessory', '附属设施'],
  ] as const
).map(([key, name]) => ({ name, items: assets.filter((a) => category(a) === key) }))

export const scopes = [
  { name: '全部设备', items: assets },
  { name: '重点设备', items: assets.filter((a) => a.priority === 1) },
  ...categorySets,
].map(({ name, items }) => ({ name, members: new Set(items), total: items.length }))

// 静态工单只描述维护事项，不写回机电设备的运行状态。
const jobs: Record<Category, [string[], string[], string[]]> = {
  mechanical: [
    ['锈蚀', '松动', '磨损'],
    ['紧固', '防腐', '检查'],
    ['清洁', '保养', '润滑'],
  ],
  electrical: [
    ['积尘', '松动', '受潮'],
    ['绝缘', '接线', '接地'],
    ['除尘', '巡查', '紧固'],
  ],
  instrument: [
    ['污损', '模糊', '松动'],
    ['复核', '校验', '检查'],
    ['清洁', '校对', '巡查'],
  ],
  accessory: [
    ['脱漆', '锈蚀', '磨损'],
    ['防腐', '检查', '修补'],
    ['保养', '清洁', '巡查'],
  ],
}

const day = 86400000
const pad = (n: number) => String(n).padStart(2, '0')
const monthLabel = (date: Date) => date.getUTCFullYear() + '.' + pad(date.getUTCMonth() + 1)

// 稳定分配各月工单；同一月份的故障、检修计划和维护计划分属不同设备。
function assignment(seed: number) {
  const pool = assets.slice()
  let n = seed
  for (let i = pool.length - 1; i > 0; i--) {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    const j = n % (i + 1)
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool
}

// 以闸站当地时间归档。过去各月显示月末时点，本月截至打开页面时。
// 维护工单由到期计划派生，表格、工单数与完好率均从相同记录读取。
export function workCalendar(now = Date.now()): Month[] {
  const end = now + 8 * 3600000
  const today = new Date(end)
  return Array.from({ length: 12 }, (_, index) => {
    const first = Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + index - 11, 1)
    const start = new Date(first)
    const month = start.getUTCMonth() + 1
    const next = Date.UTC(start.getUTCFullYear(), month, 1)
    const title = monthLabel(start)
    const until = Math.min(next, end + 1)
    const seed = start.getUTCFullYear() * 12 + month
    const pool = assignment(seed)
    const orders: Month['orders'] = { fault: [], overhaul: [], care: [], plan: [] }
    const unresolved = [5, 7, 10, 8, 14, 16, 12, 13, 9, 6, 5, 3][month - 1]
    function create(kind: Exclude<WorkKind, 'care'>, offset: number, count: number) {
      const isFault = kind === 'fault'
      // 排期以自然月为基准。重新打开页面只增加已到时间的记录，不改写已有派单时间。
      const stamps = Array.from({ length: count }, (_, i) => {
        const slot = ((seed * 7919 + (i + offset) * 17981) % 40009) / 40009
        return first + Math.floor(((next - first) * (i + 0.28 + slot * 0.46)) / count)
      })
      const issued = stamps.filter((t) => t < until).length
      for (let i = 0; i < count; i++) {
        const asset = pool[offset + i]
        const t = stamps[i]
        if (isFault && t >= until) break
        const stamp = new Date(t)
        const reasons = jobs[category(asset)][isFault ? 0 : kind === 'overhaul' ? 1 : 2]
        const pending = isFault ? issued - i <= unresolved : t + 2 * day > until
        const status = isFault
          ? pending
            ? '待处理'
            : '已处理'
          : t >= until
            ? '待执行'
            : pending
              ? '执行中'
              : '已完成'
        const item: Order = {
          id: title + '-' + kind + '-' + asset.id,
          asset,
          date: title + '.' + pad(stamp.getUTCDate()),
          time: [stamp.getUTCHours(), stamp.getUTCMinutes(), stamp.getUTCSeconds()].map(pad).join(':'),
          reason: reasons[(seed + i) % reasons.length],
          status,
          pending,
        }
        orders[kind].unshift(item)
        if (kind === 'plan' && t < until) {
          orders.care.unshift({
            ...item,
            id: title + '-care-' + asset.id,
            status: pending ? '维护中' : '已维护',
          })
        }
      }
    }
    create('fault', 0, 24 + (seed % 9))
    create('overhaul', 40, 29 + (seed % 8))
    create('plan', 80, 32 + (seed % 7))
    return { month, title, orders }
  })
}

export function health(month: Month, scope: (typeof scopes)[number]) {
  const pending = new Set(
    month.orders.fault.filter((o) => o.pending && scope.members.has(o.asset)).map((o) => o.asset.id),
  )
  const count = pending.size
  return { count, rate: (1 - count / scope.total) * 100 }
}
