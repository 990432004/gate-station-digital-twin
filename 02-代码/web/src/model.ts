const fill = (n: number, x: number): number[] => Array(n).fill(x)
export function initial() {
  return {
    level: 2.16,
    tail: 1.28,
    pumps: [150, 0, 150, 150, 0],
    gates: fill(6, 0),
    work: [6, 6, 0, 0, 6, 6, 6, 6, 0, 0],
    emergency: fill(10, 6),
    rakes: [0.52, 0, 0.55, 0.42, 0],
    aux: [0, 0.6, 0, 0.8, 0.5],
    craneX: 8,
    craneZ: 5,
    hook: 4,
    intake: 0,
    intakeLift: 10.5,
    repair: 5,
    repairLift: 6.7,
    wan: fill(4, 0),
    lan: fill(3, 0),
  }
}
export type Params = ReturnType<typeof initial>
export type State = Params & { cut: boolean }
function outletPower(s: Params, n: number) {
  const i = n >> 1
  // The shared maintenance leaf masks its own 6 m high intake.
  // The remaining 4.5 m provides clearance for horizontal travel.
  const intake = Math.abs(s.intake - i) < 0.001 ? Math.max(0, Math.min(1, s.intakeLift / 6)) : 1
  return (s.pumps[i] / 150) * intake * (Math.min(s.work[n], s.emergency[n]) / 6)
}
export function discharge(s: Params, i: number) {
  return 25 * (outletPower(s, i * 2) + outletPower(s, i * 2 + 1))
}
export function flow(s: Params) {
  return s.pumps.reduce((q, _, i) => q + discharge(s, i), 0)
}
// Dimensionless visual intensities, not a hydraulic rating curve. The branch
// has no separate gauge, so use the midpoint stage between the two pools.
export function currentTargets(s: Params, out = new Float32Array(23)) {
  const head = Math.max(0, s.level - s.tail)
  const gravity = (lift: number, drop: number) => Math.min(1, Math.sqrt(lift / 4.5) * Math.sqrt(drop / 0.85))
  s.gates.forEach((lift, i) => {
    const limit = Math.abs(s.repair - i) < 0.001 ? s.repairLift : 4.5
    out[i] = gravity(Math.min(lift, limit), head)
  })
  for (let j = 0; j < 10; j++) out[6 + j] = outletPower(s, j)
  s.wan.forEach((lift, i) => (out[16 + i] = gravity(lift, head / 2)))
  s.lan.forEach((angle, i) => (out[20 + i] = gravity(angle, head / 2)))
  return out
}

export function advanceCurrents(energy: Float32Array, target: Float32Array, dt: number) {
  for (let i = 0; i < energy.length; i++) {
    const k = target[i] > energy[i] ? 3.4 : 1.25
    energy[i] += (target[i] - energy[i]) * (1 - Math.exp(-k * dt))
    if (dt > 0 && target[i] === 0 && energy[i] < 0.001) energy[i] = 0
  }
}

const rate: Record<keyof Params, number> = {
  level: 0.48,
  tail: 0.48,
  pumps: 55,
  gates: 1.2,
  work: 2,
  emergency: 2.8,
  rakes: 0.45,
  aux: 0.45,
  craneX: 6,
  craneZ: 4,
  hook: 1.8,
  intake: 0.62,
  intakeLift: 2,
  repair: 0.8,
  repairLift: 1.6,
  wan: 1.2,
  lan: 1.2,
}
export function advance(s: State, target: Params, dt: number) {
  for (const k of Object.keys(rate) as (keyof Params)[]) {
    const delta = rate[k] * dt
    const move = (a: number, b: number) => a + Math.max(-delta, Math.min(delta, b - a))
    // Raise the shared leaf clear of the piers before changing bays.
    if (k === 'intake' || k === 'repair') {
      const lift = k === 'intake' ? 'intakeLift' : 'repairLift'
      const clearance = k === 'intake' ? 10.5 : 6.7
      if (Math.abs(s[k] - target[k]) > 1e-6 && s[lift] < clearance - 1e-6) continue
    }
    const a = s[k]
    const b =
      k === 'intakeLift' && Math.abs(s.intake - target.intake) > 1e-6
        ? 10.5
        : k === 'repairLift' && Math.abs(s.repair - target.repair) > 1e-6
          ? 6.7
          : target[k]
    if (typeof a === 'number' && typeof b === 'number') Object.assign(s, { [k]: move(a, b) })
    if (Array.isArray(a) && Array.isArray(b)) for (let i = 0; i < a.length; i++) a[i] = move(a[i], b[i])
  }
}

export const tabs = ['水情', '主泵', '水闸', '清污', '出水门', '辅机', '起吊', '检修', '支河']
type Row = {
  key: keyof Params
  index?: number
  label: string
  min: number
  max: number
  step: number
  unit: string
  scale: number
}
function item(
  key: keyof Params,
  label: string,
  min: number,
  max: number,
  step: number,
  unit = 'm',
  index?: number,
  scale = 1,
): Row {
  return { key, label, min, max, step, unit, index, scale }
}
function series(key: keyof Params, label: string, max: number, step: number, unit: string, scale = 1) {
  return (initial()[key] as number[]).map((_, i) =>
    item(key, i + 1 + ' 号' + label, 0, max, step, unit, i, scale),
  )
}
export const settings: Row[][] = [
  [item('level', '上游水位', 0.2, 3.5, 0.01), item('tail', '下游水位', 0.2, 3.5, 0.01)],
  series('pumps', '机组', 150, 1, 'rpm'),
  series('gates', '闸门', 4.5, 0.05, 'm'),
  series('rakes', '清污机组', 100, 1, '%', 100),
  ...[
    (['work', 'emergency'] as const).flatMap((k) =>
      series(k, '', 6, 0.1, 'm').map((v, i) => ({
        ...v,
        label:
          Math.floor(i / 2) + 1 + ' 号泵 · ' + (i % 2 ? '右' : '左') + (k === 'work' ? '工作门' : '事故门'),
      })),
    ),
  ],
  ['消防供水泵', '渗漏排水泵', '检修技术泵', '技术供水泵', '空压机'].map((label, i) =>
    item('aux', label, 0, 100, 1, '%', i, 100),
  ),
  [
    item('craneX', '大车横移', 0, 60, 0.1),
    item('craneZ', '小车纵移', -3, 14, 0.1),
    item('hook', '吊钩下放', 1, 9, 0.1),
  ],
  [
    item('intake', '进水检修孔位', 0, 4, 1, '孔'),
    item('intakeLift', '进水检修门提升', 0, 10.5, 0.1),
    item('repair', '水闸检修孔位', 0, 5, 1, '孔'),
    item('repairLift', '水闸检修门提升', 0, 6.7, 0.1),
  ],
  [
    ...series('wan', '', 4.5, 0.05, 'm').map((v, i) => ({ ...v, label: '万弓塘河 ' + (i + 1) + ' 号门' })),
    ...series('lan', '', 100, 1, '%', 100 / 4.5).map((v, i) => ({
      ...v,
      label: '岚山 ' + (i + 1) + ' 号翻板门',
    })),
  ],
]
export function value(row: Row, p: Params) {
  const x = p[row.key]
  return (typeof x === 'number' ? x : x[row.index!]) * row.scale
}
export function set(row: Row, p: Params, v: number) {
  const x = p[row.key],
    n = Math.max(row.min, Math.min(row.max, v)) / row.scale
  if (typeof x === 'number') Object.assign(p, { [row.key]: n })
  else x[row.index!] = n
}
export function preset(p: Params, mode: number) {
  Object.assign(p, initial())
  if (mode === 0) return
  p.pumps.fill(mode === 1 ? 150 : 0)
  p.work.fill(mode === 1 ? 6 : 0)
  p.rakes.fill(mode === 1 ? 0.82 : 0)
  p.gates.fill(mode === 2 ? 3.5 : 0)
  p.aux.fill(mode === 3 ? 0 : 0.65)
}
