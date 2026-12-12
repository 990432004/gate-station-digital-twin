import * as T from 'three'
import { wetPassages } from './wetPassages'
import { Water } from 'three/addons/objects/Water.js'
import { advanceCurrents, currentTargets, type State } from './model'
import {
  channelSurface,
  turbulence,
  waterVertex,
  surfaceMotion,
  waterFragment,
  waterShading,
  spray,
} from './currents'

export const sunPosition = new T.Vector3(-86, 125, 74)
export async function materials(scene: T.Scene) {
  const loader = new T.TextureLoader()
  const files = ['sky', 't0', 't1', 't2', 't3', ...Array.from({ length: 9 }, (_, i) => 'm' + i)]
  const [sky, ...maps] = await Promise.all(
    files.map(async (name) => {
      const t = await loader.loadAsync('./textures/' + name + '.webp')
      t.colorSpace = T.SRGBColorSpace
      t.anisotropy = 4
      return t
    }),
  )
  sky.mapping = T.EquirectangularReflectionMapping
  scene.environment = scene.background = sky
  scene.environmentIntensity = 0.35
  scene.backgroundIntensity = 1.1
  scene.fog = new T.Fog(0xb9cede, 100, 670)
  const treeMaps = maps.splice(0, 4)
  function mat(
    i: number,
    repeat: number,
    color = 0xffffff,
    roughness = 0.79,
    metalness = 0.02,
    bumpScale = 0.045,
  ) {
    const map = maps[i]
    // Temper the scanned stains without removing the original texture grain.
    if ([0, 6, 8].includes(i)) {
      const canvas = document.createElement('canvas')
      canvas.width = map.image.width
      canvas.height = map.image.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(map.image, 0, 0)
      ctx.globalAlpha = i === 0 ? 0.26 : 0.21
      ctx.fillStyle = i === 0 ? '#b8b7b0' : i === 6 ? '#648488' : '#777669'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      map.image = canvas
      map.needsUpdate = true
    }
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.repeat.setScalar(1 / repeat)
    return new T.MeshStandardMaterial({ map, color, metalness, roughness, bumpMap: map, bumpScale })
  }
  const m = {
    concrete: mat(0, 5, 0xffffff, 0.87, 0.01, 0.05),
    white: mat(1, 3, 0xffffff, 0.55, 0.08, 0.008),
    metal: mat(2, 3, 0xe8edf0, 0.36, 0.55, 0.015),
    grass: mat(3, 12, 0xbbee98, 0.92, 0, 0.12),
    asphalt: mat(4, 6, 0xaaaeb8, 0.89, 0.02, 0.04),
    stone: mat(5, 3, 0xe1ddd4, 0.92, 0, 0.18),
    rust: mat(6, 3, 0xffffff, 0.59, 0.32),
    roof: mat(7, 3, 0xffffff, 0.72, 0.19),
    wet: mat(8, 4, 0xdeddd2, 0.61),
    dark: new T.MeshStandardMaterial({ color: 0x273446, roughness: 0.46, metalness: 0.35 }),
    glass: new T.MeshStandardMaterial({
      color: 0x2a485c,
      roughness: 0.16,
      metalness: 0.44,
      envMapIntensity: 0.7,
    }),
  }
  return { m, treeMaps }
}

export function vegetation(scene: T.Group, list: number[][], maps: T.Texture[]) {
  const transform = new T.Object3D(),
    color = new T.Color()
  let seed = 923
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  // Intersecting leaf canopies, ground contact shading and long directional shadows.
  const quad = new T.PlaneGeometry(1, 1).translate(0, 0.48, 0)
  const groups = maps.map((map) => {
    const mat = new T.MeshBasicMaterial({ map, alphaTest: 0.39, side: T.DoubleSide })
    const mesh = new T.InstancedMesh(quad, mat, list.length * 3)
    mesh.count = 0
    mesh.castShadow = true
    scene.add(mesh)
    return mesh
  })
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(10,22,12,.6)')
  grad.addColorStop(0.55, 'rgba(10,22,12,.3)')
  grad.addColorStop(1, 'rgba(10,22,12,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 64, 64)
  const contacts = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false }),
    list.length,
  )
  scene.add(contacts)
  list.forEach(([x, y, z, h], i) => {
    const r = random()
    const id = r < 0.53 ? 0 : r < 0.63 ? 1 : r < 0.82 ? 2 : 3
    const mesh = groups[id],
      a = random() * Math.PI
    color.setRGB(0.48 + random() * 0.24, 0.52 + random() * 0.24, 0.55 + random() * 0.24)
    transform.position.set(x, y - 0.03, z)
    transform.scale.set(h * (0.83 + random() * 0.18), h, 1)
    for (let j = 0; j < 3; j++) {
      transform.rotation.y = a + (j * Math.PI) / 3
      transform.updateMatrix()
      mesh.setColorAt(mesh.count, color)
      mesh.setMatrixAt(mesh.count++, transform.matrix)
    }
    transform.position.set(x + h * 0.09, y + 0.06, z - h * 0.08)
    transform.scale.setScalar(h * 0.85)
    transform.updateMatrix()
    contacts.setMatrixAt(i, transform.matrix)
  })
}

function rippleMap() {
  const size = 512,
    count = size * size
  const data = new Uint8Array(count * 4)
  let seed = 161
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const depth = new Float32Array(count)
  for (const n of [8, 16, 32, 64, 128, 256]) {
    const grid = Float32Array.from({ length: n * n }, () => random() - 0.5)
    const at = (x: number, y: number) => grid[(x % n) + (y % n) * n]
    const blend = (t: number) => t * t * (3 - 2 * t)
    for (let i = 0; i < count; i++) {
      const x = ((i % size) * n) / size,
        y = (Math.floor(i / size) * n) / size
      const j = Math.floor(x),
        k = Math.floor(y),
        a = blend(x - j),
        b = blend(y - k)
      depth[i] +=
        ((1 - b) * ((1 - a) * at(j, k) + a * at(j + 1, k)) +
          b * ((1 - a) * at(j, k + 1) + a * at(j + 1, k + 1))) *
        Math.pow(8 / n, 0.83)
    }
  }
  for (let i = 0; i < count; i++) {
    const nx = (depth[i] - depth[(i + 1) % count]) * 3.9,
      nz = (depth[i] - depth[(i + size) % count]) * 3.9
    const l = 127 / Math.hypot(nx, nz, 1)
    data.set([128 + l * nx, 128 + l * nz, 128 + l, 255], i * 4)
  }
  const tex = new T.DataTexture(data, size, size)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

export function river(scene: T.Scene) {
  const water = new Water(channelSurface(), {
    textureWidth: 1024,
    textureHeight: 640,
    waterNormals: rippleMap(),
    sunDirection: sunPosition.clone().normalize(),
    sunColor: 0xfff3dc,
    waterColor: 0x375f57,
    distortionScale: 6.2,
    fog: true,
  })
  water.rotation.x = -Math.PI / 2
  water.receiveShadow = true
  scene.add(water)
  const shader = water.material
  // Draw the free surface ahead of the translucent cut faces and spray.
  shader.transparent = true
  water.renderOrder = -1
  const u = shader.uniforms
  const target = new Float32Array(23)
  const energy = new Float32Array(23)
  const { mist, uniforms } = spray(energy)
  scene.add(mist)
  u.size.value = 2.2
  u.tail = { value: 0 }
  u.energy = uniforms.energy
  u.elapsed = uniforms.elapsed
  u.drift = { value: 0 }
  let exposed = false, floor = 3.93
  u.expose = { value: false }
  u.turbulence = { value: turbulence() }
  const passages = wetPassages(scene, uniforms, u.turbulence.value)
  shader.vertexShader =
    waterVertex +
    shader.vertexShader
      .replace('worldPosition = mirrorCoord.xyzw;', surfaceMotion)
      .replace('modelViewMatrix * vec4( position, 1.0 )', 'viewMatrix * worldPosition')
  shader.fragmentShader =
    waterFragment +
    shader.fragmentShader
      .replace('getNoise( worldPosition.xz * size )', 'getNoise( flowing(worldPosition.xz) * size )')
      .replace('float rf0 = 0.3;', 'float rf0 = 0.16;')
      .replace('vec3 outgoingLight = albedo;', waterShading)
      .replace('vec4( outgoingLight, alpha )', 'vec4( outgoingLight, alpha * opacity )')
  let first = true,
    lastReflection = 0
  // Reuse the reflection while the camera is stationary.
  const pass = water.onBeforeRender.bind(water)
  const prev = new T.Matrix4()
  let refresh = true
  const lastProjection = new T.Matrix4()
  water.onBeforeRender = (...args) => {
    const camera = args[2]
    if (refresh || !lastProjection.equals(camera.projectionMatrix) || !prev.equals(camera.matrixWorld)) {
      lastProjection.copy(camera.projectionMatrix)
      mist.visible = false
      const visible = passages.volume.visible
      passages.volume.visible = false
      pass(...args)
      passages.volume.visible = visible
      mist.visible = true
      prev.copy(camera.matrixWorld)
      refresh = false
    }
  }
  return {
    water,
    invalidate() {
      refresh = true
    },
    exposePump(on: boolean, boundary = 3.93) {
      exposed = on
      floor = boundary
    },
    update(s: State, dt: number, underground = false) {
      const changed = water.position.y !== s.level || u.tail.value !== s.tail - s.level
      const section = exposed || s.cut
      if (changed || water.visible === underground || u.expose.value !== section) refresh = true
      u.expose.value = section
      passages.update(s, exposed, floor, underground)
      mist.visible = water.visible = !underground
      water.position.y = s.level
      u.tail.value = s.tail - s.level
      currentTargets(s, target)
      if (first) {
        energy.set(target)
        first = false
      }
      const moving = energy.some((v, i) => Math.abs(v - target[i]) > 0.01)
      advanceCurrents(energy, target, dt)
      u.elapsed.value += dt
      u.time.value += dt * 0.55
      const intensity = energy.reduce((a, b) => a + b, 0)
      u.drift.value += dt * (0.55 + 0.15 * intensity)
      if (moving && u.elapsed.value - lastReflection > 0.22) {
        refresh = true
        lastReflection = u.elapsed.value
      }
      uniforms.stage.value.set(s.tail, (s.level + s.tail) * 0.5)
    },
  }
}
