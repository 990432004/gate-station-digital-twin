import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { buildings } from '../src/floors.ts'
import { surfaceZoom, wheelFactor, clearance, detailNear } from '../src/zoom.ts'

const pit = () => -8.2
const equal = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' ≠ ' + b)

function setup(eye, target) {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(40, 16 / 9, 0.14, 2000)
  camera.zoom = 0.55
  camera.setViewOffset(1280, 720, -126, 5, 1280, 720)
  const controls = new OrbitControls(camera)
  controls.minDistance = 2.2
  controls.maxDistance = 600
  camera.position.fromArray(eye)
  controls.target.fromArray(target)
  controls.update()
  camera.updateMatrixWorld()
  const zoom = surfaceZoom(camera, scene, controls)
  const project = (p) => {
    const { x, y } = p.clone().project(camera)
    return new T.Vector2(x, y)
  }
  return { scene, camera, controls, zoom, project }
}

for (const [index, xyz] of [
  [2, [43.55, -2.32, 10]],
  [3, [16.15, -6.61, -2.2]],
]) {
  test(
    'I006 · ' +
      buildings.house.floors[index].name +
      ' stays under an off-axis cursor through repeated close zoom',
    () => {
      const { eye, target } = buildings.house.floors[index]
      const { camera, scene, controls, zoom, project } = setup(eye, target)
      const face = new T.Vector3(...xyz),
        mouse = project(face)
      const box = new T.BoxGeometry(2, 0.5, 2)
      const motor = new T.InstancedMesh(box, new T.MeshStandardMaterial(), 1)
      motor.setMatrixAt(0, new T.Matrix4().makeTranslation(face.x, face.y - 0.25, face.z))
      scene.add(motor)
      // Both the lifted shell and the water shader can be above the machine.
      const roof = new T.Group()
      roof.visible = false
      const overhead = new T.Mesh(new T.BoxGeometry(70, 1, 50))
      overhead.position.set(30, 24, 0)
      roof.add(overhead)
      const water = new T.Mesh(new T.BoxGeometry(70, 1, 50), new T.ShaderMaterial())
      water.position.set(30, 1.6, 0)
      const pane = new T.Mesh(water.geometry, new T.MeshStandardMaterial({ transparent: true, opacity: 0.4 }))
      pane.position.set(30, 8, 0)
      scene.add(roof, water, pane)
      scene.updateMatrixWorld()
      const normal = camera.getWorldDirection(new T.Vector3())
      for (let i = 0; i < 33; i++) {
        zoom.apply(mouse, wheelFactor(-100, 0), pit, i * 43)
        camera.near = detailNear(controls.getDistance(), 0.14)
        camera.updateProjectionMatrix()
        controls.update()
        camera.updateMatrixWorld()
        equal(project(face).distanceTo(mouse), 0)
        assert.ok(camera.position.y > face.y)
        assert.ok(controls.getDistance() >= clearance - 1e-7)
        equal(normal.angleTo(camera.getWorldDirection(new T.Vector3())), 0)
      }
      equal(controls.getDistance(), clearance)
      assert.ok(camera.near < 0.02)
      assert.ok(controls.target.distanceTo(face) < 0.15)
      zoom.apply(mouse, wheelFactor(100, 0), pit)
      assert.ok(controls.getDistance() > clearance)
      equal(project(face).distanceTo(mouse), 0)
    },
  )
}

test('I006 · Switching the cursor or moving an instance changes the picked depth', () => {
  const { camera, scene, controls, zoom, project } = setup([0, 5, 12], [0, 5, 0])
  const box = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial(), 1)
  box.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const set = (x, z) => box.setMatrixAt(0, new T.Matrix4().makeTranslation(x, 5, z - 0.5))
  scene.add(box)
  set(-1, 4)
  box.computeBoundingSphere()
  zoom.apply(project(new T.Vector3(-1, 5, 4)), 0.5, pit, 0)
  equal(controls.getDistance(), 4)
  set(2, 0)
  zoom.apply(project(new T.Vector3(2, 5, 0)), 0.5, pit, 25)
  equal(controls.getDistance(), 4)
  equal(camera.position.z, 4)
  // Move the motor towards the camera between two wheel events at the same pixel.
  const ndc = project(new T.Vector3(2, 5, 0))
  set(1.25, 2)
  box.instanceMatrix.needsUpdate = true
  zoom.apply(ndc, 0.5, pit, 50)
  equal(controls.getDistance(), 1)
  equal(camera.position.z, 3)
})

test('I006 · Zoom clears the floor, ignores a distant background and bounds wheel units', () => {
  const { camera, scene, controls, zoom, project } = setup([0, 4, 0.01], [0, 0, 0])
  const p = new T.Vector3(0, 0, 0),
    mouse = project(p)
  const remote = new T.Mesh(new T.BoxGeometry(50, 1, 50))
  remote.position.y = -150
  scene.add(remote)
  scene.updateMatrixWorld()
  zoom.apply(mouse, 0.001, () => 2)
  equal(camera.position.y, 2)
  equal(project(p).distanceTo(mouse), 0)
  zoom.apply(mouse, 0.001, () => 2)
  equal(camera.position.y, 2)
  assert.ok(controls.getDistance() > 1.99)
  equal(wheelFactor(-96, 0), wheelFactor(-3, 1))
  equal(wheelFactor(-1, 2), wheelFactor(-240, 0))
  assert.ok(wheelFactor(-20000, 0) > 0.25)
  equal(wheelFactor(-100, 0) * wheelFactor(100, 0), 1)
  equal(detailNear(120, 22), 22)
})
