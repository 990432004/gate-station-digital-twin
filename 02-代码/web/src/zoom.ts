import * as T from 'three'
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js'

// Distances are measured on the optical axis. At 24 cm the user can still
// inspect the face of an instrument without moving through the hit triangle.
export const clearance = 0.24

export function wheelFactor(deltaY: number, mode: number) {
  const px = deltaY * (mode === 1 ? 32 : mode === 2 ? 240 : 1)
  return Math.exp(T.MathUtils.clamp(px, -480, 480) * 0.0026)
}

export function detailNear(distance: number, normal: number) {
  return distance >= 3.5 ? normal : Math.min(normal, Math.max(0.015, distance * 0.04))
}

// Only opaque surfaces can stop a dolly. In particular a glass facade,
// spray, the transparent pressure volume and foliage cards are not picks.
function solid(material: T.Material) {
  return (
    material.visible &&
    material.depthWrite &&
    !material.transparent &&
    !material.alphaTest &&
    !(material as T.ShaderMaterial).isShaderMaterial
  )
}

export function surfaceZoom(camera: T.PerspectiveCamera, scene: T.Scene, controls: OrbitControls) {
  const pick = new T.Raycaster()
  const meshes: T.Mesh[] = []
  const hits: T.Intersection[] = []
  const forward = new T.Vector3(),
    next = new T.Vector3(),
    pivot = new T.Vector3()
  const previous = new T.Vector3(),
    direction = new T.Vector3()
  let depth = 0,
    expires = -Infinity
  let dynamic: T.BufferAttribute | undefined,
    revision = 0

  function reset() {
    expires = -Infinity
  }

  function hitDepth(cosine: number, inward: boolean) {
    const arm = controls.getDistance()
    // A distant shore seen through an opening must not pull the camera
    // hundreds of metres away from the part currently being inspected.
    const reach = inward ? Math.max(24, arm * 2.5 + 8) : arm * 2.5
    pick.far = Math.min(controls.maxDistance, reach) / cosine
    scene.traverseVisible((obj) => {
      const mesh = obj as T.Mesh
      if (!mesh.isMesh || !mesh.layers.test(camera.layers)) return
      if (!(Array.isArray(mesh.material) ? mesh.material.every(solid) : solid(mesh.material))) return
      const batch = mesh as T.InstancedMesh
      if (batch.isInstancedMesh && batch.instanceMatrix.usage === T.DynamicDrawUsage)
        batch.computeBoundingSphere()
      const position = mesh.geometry.attributes.position
      if (position instanceof T.BufferAttribute && position.usage === T.DynamicDrawUsage)
        mesh.geometry.computeBoundingSphere()
      meshes.push(mesh)
    })
    pick.intersectObjects(meshes, false, hits)
    const first = hits[0]?.object as T.InstancedMesh | undefined
    const transform = first?.instanceMatrix ?? first?.geometry.attributes.position
    dynamic =
      transform instanceof T.BufferAttribute && transform.usage === T.DynamicDrawUsage ? transform : undefined
    revision = dynamic?.version ?? 0
    const depth = hits.length ? hits[0].distance * cosine : arm
    hits.length = meshes.length = 0
    return depth
  }

  function apply(
    ndc: T.Vector2,
    factor: number,
    floor: (position: T.Vector3) => number,
    now = performance.now(),
  ) {
    if (!Number.isFinite(factor) || factor <= 0 || factor === 1) return
    camera.updateMatrixWorld()
    camera.getWorldDirection(forward)
    pick.setFromCamera(ndc, camera)
    const ray = pick.ray
    const cosine = forward.dot(ray.direction)
    if (cosine <= 0) return
    // Reuse one world-space hit through a burst of wheel events. A shift
    // of the pointer, a drag, a preset or a changed viewport repicks.
    if (
      now > expires ||
      (dynamic && dynamic.version !== revision) ||
      previous.distanceToSquared(camera.position) > 1e-16 ||
      direction.distanceToSquared(ray.direction) > 1e-16
    ) {
      depth = hitDepth(cosine, factor < 1)
      previous.copy(camera.position)
      direction.copy(ray.direction)
      expires = now + 250
    }
    if (depth <= clearance && factor < 1) return
    let travel = (depth - T.MathUtils.clamp(depth * factor, clearance, controls.maxDistance)) / cosine
    ray.at(travel, next)
    const low = floor(next)
    if (next.y < low && ray.direction.y < 0 && travel > 0) {
      travel = Math.max(0, (camera.position.y - low) / -ray.direction.y)
      ray.at(travel, next)
    }
    // Preserve the exact viewing direction. Put the new orbit centre on
    // the focus plane through the hit. Looking directly at the off-centre
    // hit instead would snap the part from the cursor to screen centre.
    const arm = depth - travel * cosine
    pivot.copy(next).addScaledVector(forward, arm)
    if (pivot.distanceTo(controls.cursor) > controls.maxTargetRadius) return
    controls.minDistance = clearance
    camera.position.copy(next)
    controls.target.copy(pivot)
    controls.update()
    camera.updateMatrixWorld()
    depth = arm
    previous.copy(camera.position)
  }
  return { apply, reset }
}
