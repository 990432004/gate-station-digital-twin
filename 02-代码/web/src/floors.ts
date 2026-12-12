// Boundaries refer to the first structural tier that travels with the roof.
// The labels describe the floor left open for inspection.
export const buildings = {
  house: {
    title: '主泵房',
    height: 26,
    max: 40,
    eye: [137, 50, 83],
    target: [30, 20, 2],
    floors: [
      { name: '主机层', mark: '+3.93 m', boundary: Infinity },
      { name: '中间层', mark: '+0.50 m', boundary: 3.93 },
      { name: '电机层', mark: '−5.00 m', boundary: 0.5 },
      { name: '泵廊层', mark: '−8.30 m', boundary: -5 },
    ],
  },
  gate: {
    title: '启闭机房',
    height: 15,
    max: 24,
    eye: [-52, 33, -67],
    target: [-34, 15, 16],
    floors: [
      { name: '启闭机层', mark: '+9.00 m', boundary: Infinity },
      { name: '闸室层', mark: '水闸', boundary: 9 },
    ],
  },
  management: {
    title: '管理房',
    height: 14,
    max: 22,
    eye: [142, 39, 100],
    target: [75, 17, 79],
    floors: [
      { name: '三层', mark: '3F', boundary: 3 },
      { name: '二层', mark: '2F', boundary: 2 },
      { name: '一层', mark: '1F', boundary: 1 },
    ],
  },
  wan: {
    title: '万弓塘河新闸',
    height: 12,
    max: 19,
    eye: [207, 28, -38],
    target: [182, 13, 13],
    floors: [{ name: '启闭机层', mark: '1F', boundary: Infinity }],
  },
} as const

export type Building = keyof typeof buildings

// Collapse the previous cut before lifting another one. Sampling absolute time
// also handles slider scrubbing, slow frames, and edits while simulation is paused.
export function floorLift(place: (id: Building, floor: number, height: number) => void) {
  let id: Building = 'house',
    floor = 0,
    height = 0
  let motion: { id: Building; floor: number; start: number; end: number; from: number; to: number }[] = []
  function sample(now: number) {
    while (motion.length) {
      const part = motion[0]
      if (now < part.start) break
      id = part.id
      floor = part.floor
      const a = Math.min(1, (now - part.start) / (part.end - part.start))
      height = a === 1 ? part.to : part.from + (part.to - part.from) * a * a * (3 - 2 * a)
      place(id, floor, height)
      if (a < 1) break
      motion.shift()
    }
    return height
  }
  function clear() {
    motion = []
    if (height !== 0) place(id, floor, 0)
    height = 0
  }
  function move(next: Building, selected: number, gap: number, now = performance.now()) {
    sample(now)
    motion = []
    const swap = next !== id || floor !== selected
    if (swap && height > 0) {
      motion.push({ id, floor, from: height, to: 0, start: now, end: now + 390 })
      now += 390
    }
    const from = swap ? 0 : height
    if (gap === from) return
    const duration = Math.min(850, 140 + Math.abs(gap - from) * 38)
    motion.push({ id: next, floor: selected, from, to: gap, start: now, end: now + duration })
  }
  // Direct manipulation follows the slider even if a preset is in flight.
  function scrub(next: Building, selected: number, gap: number) {
    if (id !== next || floor !== selected) clear()
    motion = []
    id = next
    floor = selected
    height = gap
    place(id, floor, height)
  }
  return { sample, clear, move, scrub }
}
