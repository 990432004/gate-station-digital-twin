import * as T from 'three'
import type { State } from './model'

// Each half of a bay is lofted from inlet to runner to outlet. The two
// halves share their centreline except at the dry shaft and discharge pier.
// Coordinates in local metres, elevations in the project's vertical datum.
type Slice = [z: number, inboard: number, outboard: number, crown: number, invert: number, round?: boolean]
export const bayCenters = [3.95, 16.15, 29.85, 43.55, 55.75]
const sections: Slice[] = [
  [21.8, 0, 5.35, -0.45, -6.45],
  [16.2, 0, 5.35, -0.45, -6.45],
  [14.6, 1.46, 5.35, -0.45, -6.45],
  [13.16, 2.41, 5.35, -0.45, -6.45],
  [8.2, 2.43, 5.3, -0.45, -6.45],
  [6.94, 2.43, 4.85, -0.53, -6.45],
  [5.1, 1.28, 4.2, -0.77, -6.45],
  [3.45, 1.1, 3.67, -1.06, -6.45],
  [2.6, 0.86, 3.26, -1.39, -6.45],
  [1.56, 0, 2.08, -2.12, -6.28, true],
  [-1.56, 0, 2.08, -2.12, -6.28, true],
  [-4, 0, 3.29, -1.32, -6.3],
  [-7, 0, 3.9, -0.73, -6.3],
  [-11, 0, 4.71, -0.41, -6.3],
  [-13.48, 0, 5.18, -0.3, -6.3],
  [-14.2, 0.75, 5.35, -0.3, -6.3],
  [-17, 0.75, 5.35, -0.3, -6.3],
]

// 0 = pressure passage, 1/2 = intake/outlet well, 3/4 = cut face,
// 5/6 = submerged continuation of the river outside each well.
// Displacement weights allow changes in upstream and downstream level without
// rebuilding the geometry, including the cut faces behind the gate slots.
type Point = [x: number, y: number, z: number, weight: number]
function wettedShape() {
  const vertices: number[] = [],
    info: number[] = [],
    indices: number[] = []
  function quad(port: number, kind: number, a: Point, b: Point, c: Point, d: Point, reverse: boolean) {
    const i = vertices.length / 3
    for (const [x, y, z, w] of [a, b, c, d]) {
      vertices.push(x, y, z)
      info.push(port, kind, w)
    }
    if (reverse) indices.push(i, i + 2, i + 1, i, i + 3, i + 2)
    else indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  bayCenters.forEach((x, bay) => {
    for (const side of [-1, 1]) {
      const port = 6 + bay * 2 + (side === 1 ? 1 : 0)
      const mirror = side < 0
      // Denser samples near the circular liner maintain the crown profile.
      const point = ([z, inner, outer, high, low, round]: Slice, t: number, top: boolean): Point => {
        const u = Math.sin((t * Math.PI) / 2)
        const radiusY = ((high - low) / 2) * Math.cos((t * Math.PI) / 2)
        const y = round ? (high + low) / 2 + (top ? radiusY : -radiusY) : top ? high : low
        return [x + side * (inner + u * (outer - inner)), y, z, 0]
      }
      for (let j = 1; j < sections.length; j++) {
        const a = sections[j - 1],
          b = sections[j]
        for (let i = 0; i < 16; i++) {
          const t = i / 16,
            u = (i + 1) / 16
          for (const top of [true, false]) {
            quad(
              port,
              0,
              point(a, t, top),
              point(a, u, top),
              point(b, u, top),
              point(b, t, top),
              top === mirror,
            )
          }
        }
        if (a[1] || b[1]) {
          quad(port, 0, point(a, 0, false), point(a, 0, true), point(b, 0, true), point(b, 0, false), mirror)
        }
        if (!(a[5] && b[5])) {
          quad(port, 0, point(a, 1, false), point(a, 1, true), point(b, 1, true), point(b, 1, false), !mirror)
        }
      }
      // Gate wells remain in place when the machinery and throat rise.
      for (const intake of [true, false]) {
        const [z, inner, outer, high, low] = sections[intake ? 0 : sections.length - 1]
        const end = intake ? 25.9 : -25.9
        const kind = intake ? 1 : 2
        const flip = intake === mirror
        const px = x + side * inner,
          qx = x + side * outer
        const a: Point = [px, 0, end, 1],
          b: Point = [qx, 0, end, 1]
        const c: Point = [qx, 0, z, 1],
          d: Point = [px, 0, z, 1]
        // The continuous river mesh forms the top of each well. Close the
        // view towards the riverbed when looking out from below water level.
        quad(port, kind + 4, a, b, [qx, low, end, 0], [px, low, end, 0], flip)
        quad(port, kind, [px, low, end, 0], [qx, low, end, 0], [qx, low, z, 0], [px, low, z, 0], !flip)
        quad(port, kind, [qx, low, end, 0], b, c, [qx, low, z, 0], !flip)
        if (inner) quad(port, kind, [px, low, end, 0], a, d, [px, low, z, 0], flip)
        // A submerged header separates the upper dry rooms from the full
        // pressure channel. When the channel lifts, expose the entire end.
        quad(port, kind + 2, d, c, [qx, high, z, 0], [px, high, z, 0], flip)
      }
    }
  })
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('passage', new T.Float32BufferAttribute(info, 3))
  geometry.setIndex(indices)
  return geometry
}

export function wetPassages(
  scene: T.Scene,
  shared: { energy: { value: Float32Array }; elapsed: { value: number } },
  turbulence: T.Texture,
) {
  const stages = new T.Vector2()
  const uniforms = {
    energy: shared.energy,
    elapsed: shared.elapsed,
    stages: { value: stages },
    turbulence: { value: turbulence },
    gallery: { value: false },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec3 passage;
      uniform vec2 stages;
      uniform float energy[23];
      uniform bool gallery;
      varying vec3 p;
      varying vec3 data;
      void main() {
        float kind = passage.y;
        float head = mod(kind,2.) == 1. ? stages.x : stages.y;
        p = position;
        if (gallery && (kind == 3. || kind == 4.)) p.y = kind == 3. ? -6.45 : -6.3;
        p.y = mix(p.y, head, passage.z);
        data = vec3(kind, energy[int(passage.x)], head);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `
      uniform sampler2D turbulence;
      uniform float elapsed;
      uniform bool gallery;
      varying vec3 p;
      varying vec3 data;
      void main() {
        bool pressure = data.x < .5;
        if (pressure && gallery) discard;
        bool face = data.x > 2.5 && data.x < 4.5;
        vec3 normal = normalize(cross(dFdx(p), dFdy(p)));
        vec3 eye = normalize(cameraPosition - p);
        float rim = pow(1. - clamp(dot(eye,normal),0.,1.), 2.);
        float depth = max(0.,data.z-p.y);
        float power = data.y;
        // Project the turbulent field onto vertical sections as well. A
        // horizontal projection alone stretches each eddy into a long line.
        bool vertical = data.x > 2.5;
        vec2 st = vertical ? vec2(p.x,p.z + p.y * 1.65) : vec2(p.x + p.y * .3,p.z + p.y * .21);
        st.y += elapsed * (.026 + 1.64 * power);
        float n = texture2D(turbulence, st * vec2(.24,.065)).r;
        float filament = texture2D(turbulence, st * vec2(.52,.105) + n * .21).r;
        float shade = texture2D(turbulence, vec2(p.x,p.y)*.11+.2*n).r;
        float glow = smoothstep(.46,.78,filament);
        vec3 clear = vertical ? vec3(.048,.248,.259) : vec3(.058,.324,.324);
        vec3 deep = vec3(.008,.069,.093);
        vec3 color = mix(clear, deep, smoothstep(0.,8.8,depth));
        color *= .72 + .67 * shade;
        float alpha = .51 + .29 * rim;
        if (pressure) {
          color += vec3(.006,.086,.115);
          alpha = .29 + .16 * rim;
        } else if (face) {
          color += vec3(.022,.045,.051) * (n + .35);
          alpha = .66 + .22 * smoothstep(0.,7.,depth);
        } else if (data.x > 4.5) {
          color *= .54;
          alpha = 1.;
        }
        if (face) color += vec3(.15,.30,.27) * (1. - smoothstep(.01,.115,depth));
        color += vec3(.21,.57,.57) * (.12 + power) * glow * (vertical ? .4 : 1.);
        gl_FragColor = vec4(color, min(1.,alpha + power * glow * .17));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const volume = new T.Mesh(wettedShape(), material)
  volume.name = '五孔进水井 · 贯流泵流道 · 十孔出水井'
  scene.add(volume)
  return {
    volume,
    update(s: State, exposed: boolean, boundary: number, underground: boolean) {
      stages.set(s.level, s.tail)
      uniforms.gallery.value = exposed && boundary <= -5
      volume.visible = !underground && (s.cut || exposed)
    },
  }
}
