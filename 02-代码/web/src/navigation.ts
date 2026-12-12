import { reactive } from 'vue'
import type { Building } from './floors'
import type { View, start } from './scene'
import type { Walk } from './patrol'

export const groups = [
  { name: '站内点位', points: ['house', 'gate', 'rack', 'management'] },
  { name: '周边水闸', points: ['wan', 'lan'] },
] as const
export type Point = (typeof groups)[number]['points'][number]
export const points: Point[] = [...groups[0].points, ...groups[1].points]
type Overview = 'home' | 'park'
type Destination = Point | Overview

// Every camera belongs to exactly one point, including cameras reached
// from the simulation controls.
export const destinations: Record<View, Destination> = {
  home: 'home',
  park: 'park',
  house: 'house',
  gate: 'gate',
  rack: 'rack',
  management: 'management',
  lan: 'lan',
  wan: 'wan',
  pump: 'house',
  channel: 'house',
  outlet: 'house',
  discharge: 'house',
  aux: 'house',
  lift: 'house',
  service: 'house',
  sluice: 'gate',
  drum: 'gate',
}

export const names: Record<View, string> = {
  home: '闸站总览',
  park: '周边鸟瞰',
  house: '主泵房',
  gate: '澥浦水闸',
  rack: '清污机桥',
  management: '管理房',
  wan: '万弓塘河新闸',
  lan: '岚山排水闸',
  pump: '竖井贯流泵',
  channel: '机组剖视',
  outlet: '出水快速门',
  discharge: '泵站出水口',
  aux: '辅机设备',
  lift: '桥式起重机',
  service: '检修闸门',
  drum: '卷筒近景',
  sluice: '闸门剖视',
}
export const tabViews: View[] = ['home', 'pump', 'gate', 'rack', 'outlet', 'aux', 'lift', 'service', 'wan']
const defaultTabs: Record<View, number> = {
  home: 0,
  park: 0,
  house: 1,
  gate: 2,
  rack: 3,
  management: 0,
  wan: 8,
  lan: 8,
  pump: 1,
  channel: 1,
  outlet: 4,
  discharge: 4,
  aux: 5,
  lift: 6,
  service: 7,
  drum: 2,
  sluice: 2,
}

type Viewer = Pick<Awaited<ReturnType<typeof start>>, 'go' | 'split' | 'inspect' | 'sideView' | 'recenter'>
type Cut = { building: Building; floor: number; height: number }

export function navigation(viewer: () => Viewer | undefined, walk: Walk) {
  let settingsView: View | undefined
  const nav = reactive({
    view: 'home' as View,
    origin: 'home' as Overview,
    cut: null as Cut | null,
    side: false,
    collapsed: false,
    params: false,
    tab: 0,
    unit: 2,
    get point(): Point | null {
      const p = destinations[this.view]
      return p === 'home' || p === 'park' ? null : p
    },
    get screen() {
      return walk.zone >= 0 ? 'inspection' : this.params ? 'parameters' : this.point ? 'point' : 'overview'
    },
    get zone(): number {
      if (this.point === 'gate') return 1
      if (this.point === 'house') {
        if (this.cut) return this.cut.floor >= 2 ? 2 : 0
        return this.view === 'pump' || this.view === 'channel' ? 2 : 0
      }
      return this.point === null ? 0 : -1
    },
    visit(view: View, unit?: number) {
      if (walk.zone >= 0) return
      if (view === 'home' || view === 'park') this.origin = view
      if (unit !== undefined) this.unit = unit
      this.collapsed = false
      this.side = false
      this.cut = null
      this.view = view
      if (this.params) settingsView = view
      viewer()?.go(view, false, this.unit)
    },
    adjacent(step: number) {
      if (!this.point) return
      this.visit(points[(points.indexOf(this.point) + step + points.length) % points.length])
    },
    layers(building: Building, floor: number, height: number, manual = false) {
      if (walk.zone >= 0 || this.point !== building) return
      if (!manual) this.side = false
      this.view = building
      this.cut = { building, floor, height }
      viewer()?.split(building, floor, height, manual)
    },
    perspective(side: boolean) {
      if (walk.zone >= 0) return
      this.side = !!this.cut && side
      if (this.side) viewer()?.sideView()
      else viewer()?.recenter()
    },
    settings() {
      if (walk.zone >= 0) return
      if (!this.params && settingsView !== this.view) this.tab = defaultTabs[this.view]
      settingsView = this.view
      this.params = !this.params || this.collapsed
      this.collapsed = false
    },
    inspect(request?: number, station?: number) {
      const zone = request ?? this.zone
      if (zone < 0 && walk.zone < 0) return
      this.params = false
      this.collapsed = false
      const at = station ?? (zone === 2 && this.view === 'pump' ? this.unit : 0)
      viewer()?.inspect(zone, at)
    },
    back() {
      this.collapsed = false
      if (walk.zone >= 0) this.inspect(-1)
      else if (this.params) this.params = false
      else if (this.cut) this.visit(this.cut.building)
      else if (this.point) this.visit(this.origin)
      else this.collapsed = true
    },
  })
  return nav
}
export type Navigation = ReturnType<typeof navigation>
