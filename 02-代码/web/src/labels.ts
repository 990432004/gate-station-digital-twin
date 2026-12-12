export type Box = { left: number; right: number; top: number; bottom: number }

// CSS pixels from the projected anchor to the centre of the nameplate's lower edge.
export const labelStem = 24
export const labelHeight = 28

function overlaps(box: Box, others: Box[]) {
  return others.some(
    (b) => b.right > box.left && b.left < box.right && b.bottom > box.top && b.top < box.bottom,
  )
}

type Label = { x: number; y: number; width: number; showName: boolean }
type Visibility = 'hidden' | 'dot' | 'preview' | 'label'

/** Each device has a single fixed footprint. Only visibility changes with occlusion.
 * Reserve full labels first so a row of fallback dots cannot suppress every name. */
export function labelLayout(
  labels: Label[],
  blockers: Box[],
  width: number,
  height: number,
  maxNames: number,
  maxDots: number,
) {
  const result: Visibility[] = Array(labels.length).fill('hidden')
  const occupied: Box[] = []
  const pending: { index: number; anchor: Box; clipped: boolean }[] = []
  const clear = (b: Box) =>
    b.top > 1 && b.left > 1 && b.bottom < height - 1 && b.right < width - 1 && !overlaps(b, blockers)

  for (const [index, { x, y, width: tagWidth, showName }] of labels.entries()) {
    const anchor = { left: x - 12, right: x + 12, top: y - 12, bottom: y + 12 }
    if (!clear(anchor) || overlaps(anchor, occupied)) continue
    const half = tagWidth / 2 + 3
    const edge = y - labelStem
    const tag = { left: x - half, right: x + half, top: edge - labelHeight - 3, bottom: edge + 3 }
    const line = { left: x - 2, right: x + 2, top: edge, bottom: y - 12 }
    const clipped = !clear(tag) || !clear(line)
    if (showName && maxNames > 0 && !clipped && !overlaps(tag, occupied) && !overlaps(line, occupied)) {
      result[index] = 'label'
      occupied.push(anchor, tag, line)
      maxNames--
    } else pending.push({ index, anchor, clipped })
  }

  for (const { index, anchor, clipped } of pending) {
    if (maxDots <= 0) break
    if (overlaps(anchor, occupied)) continue
    result[index] = clipped ? 'dot' : 'preview'
    occupied.push(anchor)
    maxDots--
  }
  return result
}
