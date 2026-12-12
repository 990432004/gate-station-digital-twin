import * as T from 'three'

const gates = [-58.4, -48.9, -38.5, -29, -18.6, -9.1]
const pumps = [3.95, 16.15, 29.85, 43.55, 55.75]
const outlets = [
  ...gates.map((x) => ({ x, z: 16.7, width: 8 })),
  ...pumps.flatMap((c) => [c - 3.05, c + 3.05].map((x) => ({ x, z: -25.9, width: 4.6 }))),
  ...Array.from({ length: 4 }, (_, i) => ({ x: 171.45 + i * 7.5, z: 13.05, width: 6 })),
  ...Array.from({ length: 3 }, (_, i) => ({ x: 95, z: -223.5 + i * 6.5, width: 5 })),
]

// A single continuous grid prevents intersections between the two pools.
// Only the sluices and discharge bays require densely sampled vertices.
function axis(...segments: number[][]) {
  const out = [-1300]
  for (const [start, stop, step] of segments) {
    for (let i = 0; i <= Math.round((stop - start) / step); i++) out.push(start + i * step)
  }
  out.push(1300)
  return out
}
export function channelSurface() {
  const xs = axis([-68, 64, 0.5], [65, 80, 1], [81, 99, 0.5], [162, 203, 0.5])
  const zs = axis(
    [-254, -239, 3],
    [-231, -204, 0.5],
    [-96, -48, 3],
    [-47, -26, 1],
    [-25.9, -25.9, 1],
    [-25, -14, 1],
    [-13, 31, 0.5],
    [32, 92, 3],
  )
  const g = new T.PlaneGeometry(2600, 2600, xs.length - 1, zs.length - 1)
  const attrs = new Float32Array(g.attributes.position.count * 4)
  const levels = new Float32Array(g.attributes.position.count * 2)
  zs.forEach((z, j) =>
    xs.forEach((x, k) => {
      const i = k + j * xs.length
      g.attributes.position.setXY(i, x, -z)
      const branch = x > 94.99
      const stage = branch ? (z > 13.05 ? 0 : 0.5) : z > 16.7 ? 0 : 1
      levels.set([stage, 0], i * 2)
      let nearest = Infinity
      let best = -1,
        depth = 0
      for (let a = 0; a < outlets.length; a++) {
        const o = outlets[a]
        const d = a >= 20 ? o.x - x : o.z - z
        const dx = a >= 20 ? z - o.z : x - o.x
        if (d < -2 || d > 68 || Math.abs(dx) > o.width * 0.53 + Math.max(d, 0) * 0.17) continue
        if (Math.abs(dx) < nearest) {
          nearest = Math.abs(dx)
          best = a
          depth = d
        }
      }
      if (best < 0) return
      const pump = best >= 6 && best < 16
      const width = outlets[best].width * 0.5
      const lateral = nearest / (width + Math.max(0, depth - 3) * 0.14)
      const mask =
        (1 - T.MathUtils.smoothstep(lateral, 0.53, 1.12)) * T.MathUtils.smoothstep(depth, -1.35, 1.8)
      const wake =
        mask * Math.exp(-Math.max(0, depth) / (pump ? 11 : 19)) * (1 - T.MathUtils.smoothstep(depth, 43, 66))
      attrs.set([best, wake, Math.max(depth, 0), best >= 20 ? 1 : 0], i * 4)
      if (!pump && nearest < width) {
        const scale = best >= 16 ? 0.5 : 1
        const ramp = T.MathUtils.smoothstep(depth, -0.65, 2.95)
        levels[i * 2 + 1] = scale * (ramp - (depth >= 0 ? 1 : 0))
      }
    }),
  )
  g.setAttribute('current', new T.BufferAttribute(attrs, 4))
  g.setAttribute('stage', new T.BufferAttribute(levels, 2))
  return g
}

// Procedural, periodic turbulence and foam breakup at different wavelengths.
export function turbulence() {
  const n = 256,
    pixels = new Uint8Array(n * n)
  let seed = 1913
  for (let cells = 4; cells <= 128; cells *= 2) {
    const grid = Float32Array.from(
      { length: cells * cells },
      () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    )
    const at = (u: number, v: number) => grid[(u % cells) + (v % cells) * cells]
    for (let i = 0; i < n * n; i++) {
      const x = ((i % n) * cells) / n,
        z = (Math.floor(i / n) * cells) / n
      const a = Math.floor(x),
        b = Math.floor(z)
      const u = T.MathUtils.smoothstep(x - a, 0, 1),
        v = T.MathUtils.smoothstep(z - b, 0, 1)
      const value =
        (at(a, b) * (1 - u) + at(a + 1, b) * u) * (1 - v) +
        (at(a, b + 1) * (1 - u) + at(a + 1, b + 1) * u) * v
      pixels[i] += value * 42
    }
  }
  const map = new T.DataTexture(pixels, n, n, T.RedFormat)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

export const waterVertex = `
  uniform float tail;
  uniform float elapsed;
  uniform float energy[23];
  attribute vec4 current;
  attribute vec2 stage;
  varying vec3 whitewater;
`
export const surfaceMotion = `
  worldPosition=mirrorCoord;
  float power=energy[int(current.x)];
  // Match the level of the discharge well at its portal before the jet rises.
  float outletRamp = current.x>=6. && current.x<16. ? smoothstep(0.,1.25,current.z) : 1.;
  float foam=power*current.y*outletRamp;
  float d=current.z;
  float crossAxis=mix(worldPosition.x,worldPosition.z,current.w);
  float run=d-elapsed*3.6;
  float roll=sin(run*2.4+sin(crossAxis*1.7+elapsed*2.2)*2.)+
             .53*sin(4.1*run-crossAxis*2.7+elapsed*3.);
  worldPosition.y+=tail*(stage.x+stage.y*smoothstep(0.,.35,power))+
                   foam*(.12+.125*roll+.17*exp(-.18*abs(d-4.)));
  whitewater=vec3(foam,d,current.w);
  mirrorCoord=worldPosition;
`
export const waterFragment = `
  uniform float elapsed;
  uniform float drift;
  uniform bool expose;
  uniform sampler2D turbulence;
  varying vec3 whitewater;
  vec2 flowing(vec2 pos) {
    vec2 axis=pos.x>65.&&pos.y< -199.?vec2(1.,0.):vec2(0.,1.);
    return pos+axis*drift;
  }
`
export const waterShading = `
  vec2 p=worldPosition.xz;
  float opacity=1.;
  // Only the wet wells have a free surface in the station. Keep them on the
  // same reflective mesh as the river, without drawing over the dry galleries.
  if(p.x> -3.9 && p.x<63.6 && abs(p.y)<25.9) {
    if(p.y> -17. && p.y<21.8) discard;
    float x=abs(p.x-29.85);
    float dx=min(x,min(abs(x-13.7),abs(x-25.9)));
    if(dx>5.35 || (p.y<0. && dx<.75)) discard;
    if(expose) opacity=mix(.59,1.,smoothstep(22.7,25.9,abs(p.y)));
  }
  // Leave the main sluice leaf and its sill legible in section views.
  if(expose && p.x< -3.9 && p.x> -63.6)
    opacity=mix(.41,1.,smoothstep(6.,14.,abs(p.y-16.7)));
  vec2 driftUV=flowing(p);
  float swell=texture2D(turbulence,driftUV*vec2(.055,.024)).r;
  float ripples=texture2D(turbulence,driftUV*vec2(.16,.52)+swell*.2).r;
  vec3 pool=waterColor*(.89+surfaceNormal.x*.33+surfaceNormal.z*.29+(swell-.5)*.65);
  pool*=.6+.4*getShadowMask();
  float edge=min(abs(p.x+63.6),abs(p.x-63.6));
  vec3 outgoingLight=mix(pool,reflectionSample,clamp(reflectance+.015+surfaceNormal.x*.18,0.,1.))*
    (.74+.26*smoothstep(0.,2.5,edge))+specularLight*.58;
  outgoingLight+=vec3(.048,.064,.06)*smoothstep(.56,.76,ripples);
  if(whitewater.x>.0001){
    float d=whitewater.y;
    float across=mix(p.x,p.y,whitewater.z);
    vec2 q=vec2(across,d-elapsed*3.6);
    float broad=texture2D(turbulence,q*vec2(.086,.047)+vec2(0.,.047*elapsed)).r;
    float mid=texture2D(turbulence,q*vec2(.26,.13)+vec2(broad,-broad)*.66).r;
    float small=texture2D(turbulence,q*.88+vec2(mid,broad)*.85-vec2(.08,.14)*elapsed).r;
    float crest=sin(q.y*2.4+sin(q.x*1.7+elapsed*2.2)*2.);
    float mask=whitewater.x;
    float froth=2.5*(broad-.5)+2.*(mid-.5)+1.6*(small-.5)+.18*crest;
    float bubbles=smoothstep(.34,1.04,mask*1.14+froth)*smoothstep(.01,.22,mask);
    float aerated=clamp(mask*(.61+mid*.8),.0,.83);
    outgoingLight=mix(outgoingLight,vec3(.14,.4,.36),aerated);
    outgoingLight=mix(outgoingLight,vec3(.84,.96,.96)*(.53+small)*(.62+.38*getShadowMask()),bubbles);
  }
`

// Short ballistic arcs at each jet toe. The per-vertex gate index lets all
// outlets share one GPU draw call and the same simulation clock as the waves.
export function spray(energy: Float32Array) {
  const positions: number[] = [],
    params: number[] = []
  let seed = 9937
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  outlets.forEach(({ x, z, width }, i) => {
    for (let j = 0; j < width * 71; j++) {
      const off = (rand() - 0.5) * width * 0.93
      positions.push(x + (i >= 20 ? 0 : off), 0, z + (i >= 20 ? off : 0))
      params.push(i, rand(), rand(), rand())
    }
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('particle', new T.Float32BufferAttribute(params, 4))
  const uniforms = { energy: { value: energy }, elapsed: { value: 0 }, stage: { value: new T.Vector2() } }
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
    attribute vec4 particle;
    uniform float energy[23];
    uniform float elapsed;
    uniform vec2 stage;
    varying float opacity;
    void main(){
      float id=particle.x;
      float power=energy[int(id)];
      float t=fract(particle.y+elapsed*(1.1+particle.w*.76));
      float d=1.6+particle.z*particle.z*6.2+t*(1.8+power*2.5);
      vec3 p=position;
      p.xz-=id>=20.?vec2(d,0.):vec2(0.,d);
      float level=(id>=16.&&id<20.)?stage.y:stage.x;
      p.y=level+power*(.16+4.*t*(1.-t)*(.28+particle.w*particle.w*.98));
      vec4 mv=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*mv;
      gl_PointSize=clamp((22.+particle.z*38.)/max(.01,-mv.z),1.,6.);
      opacity=smoothstep(.08,.75,power)*sin(3.14159*t)*min(1.,75./max(.01,-mv.z));
    }`,
    fragmentShader: `
    varying float opacity;
    void main(){
      float a=1.-smoothstep(.04,.5,length(gl_PointCoord-.5));
      gl_FragColor=vec4(.88,.98,1.,opacity*a*.76);
      #include <colorspace_fragment>
    }`,
  })
  const mist = new T.Points(g, material)
  mist.name = '闸下水花'
  return { mist, uniforms }
}
