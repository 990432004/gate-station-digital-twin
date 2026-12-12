// The tallest site structures reach 36 m. Keep a margin for their roofs and
// the orbit target while moving the near plane out in aerial views. Ridges
// to the north rise above the station, so keep the plane away from them too.
export function nearPlane(height: number, x: number, distance: number, walking: boolean) {
  if (walking) return 0.045
  const aboveSite = height - 40
  const ridgeClearance = Math.max(x + 260, height - 270)
  const clearance = Math.min(aboveSite, ridgeClearance, distance)
  return Math.max(0.14, Math.min(120, clearance * 0.35))
}
