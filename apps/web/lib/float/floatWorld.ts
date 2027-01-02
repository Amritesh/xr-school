/**
 * The village pond round the lesson. Everything that never moves carries its morning light in its picture, so it costs a headset almost nothing:
 * the stone and the ground as two light models, everything farther away as one picture all round. Only the water is worked out live.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { POND, ROUND, SUN, TABLE, TANK } from './floatPlaces';

export const MODELS = '/models/float-or-sink';
const LOW = THREE.MathUtils.degToRad(ROUND.low);
const HIGH = THREE.MathUtils.degToRad(ROUND.high);

/** Looks up the far picture along a line of sight, from any place. Above the picture the same blue goes on. */
const FAR_GLSL = `
  uniform sampler2D far;
  vec3 farAlong(vec3 way) {
    float up = asin(clamp(way.y, -1.0, 1.0));
    vec2 at = vec2(0.5 + atan(way.x, -way.z) / 6.2831853, (up - ${LOW.toFixed(5)}) / ${(HIGH - LOW).toFixed(5)});
    vec3 seen = texture2D(far, clamp(at, vec2(0.0), vec2(1.0))).rgb;
    return mix(seen, vec3(0.006, 0.095, 0.46), smoothstep(0.96, 1.6, at.y));
  }
  /** What a mirror at this place shows. */
  vec3 farFrom(vec3 place, vec3 way) {
    vec3 from = place - vec3(${ROUND.eye.map(n => n.toFixed(2)).join(', ')});
    float b = dot(from, way);
    return farAlong(normalize(from + way * (-b + sqrt(max(0.0, b * b - dot(from, from) + ${(ROUND.radius ** 2).toFixed(2)})))));
  }`;

export interface Shared { readonly far: { value: THREE.Texture | null }; readonly ripples: { value: THREE.Texture }; readonly time: { value: number } }

/** Small waves as a picture that repeats without a seam, made from sums. */
function rippleTexture(size = 256): THREE.DataTexture {
  const waves = Array.from({ length: 26 }, (_, i) => {
    const [a, n] = [i * 2.399, 2 + ((i * 7) % 11)];
    return { x: Math.round(Math.cos(a) * n), y: Math.round(Math.sin(a) * n * 1.5), phase: i * 1.7, high: 1 / (1 + n * 0.55) };
  });
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    let [dx, dy] = [0, 0];
    for (const w of waves) {
      const c = Math.cos(((w.x * x + w.y * y) / size) * Math.PI * 2 + w.phase) * w.high;
      dx += c * w.x; dy += c * w.y;
    }
    data.set([128 + THREE.MathUtils.clamp(dx * 9, -127, 127), 128 + THREE.MathUtils.clamp(dy * 9, -127, 127), 255, 255], (y * size + x) * 4);
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
export const createShared = (): Shared => ({ far: { value: null }, ripples: { value: rippleTexture() }, time: { value: 0 } });

const PLACE_VERTEX = 'varying vec3 vAt; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';

/** Sky, hills, houses and trees: one round wall a little past the edge of the ground. */
export function createFar(shared: Shared): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(ROUND.radius, 96, 48),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, uniforms: { far: shared.far }, vertexShader: PLACE_VERTEX,
      fragmentShader: `varying vec3 vAt; ${FAR_GLSL}
        void main() {
          vec3 way = normalize(vAt - vec3(${ROUND.eye.map(n => n.toFixed(2)).join(', ')}));
          // Worked out at each dot, so the seam behind the child needs its own steps or it would show as a line.
          float turn = atan(way.x, -way.z) / 6.2831853;
          vec2 at = vec2(0.5 + turn, clamp((asin(clamp(way.y, -1.0, 1.0)) - ${LOW.toFixed(5)}) / ${(HIGH - LOW).toFixed(5)}, 0.0, 1.0));
          vec2 dx = dFdx(at), dy = dFdy(at);
          dx.x -= floor(dx.x + 0.5); dy.x -= floor(dy.x + 0.5);
          vec3 seen = textureGrad(far, at, dx, dy).rgb;
          float over = (asin(clamp(way.y, -1.0, 1.0)) - ${LOW.toFixed(5)}) / ${(HIGH - LOW).toFixed(5)};
          gl_FragColor = vec4(mix(seen, vec3(0.006, 0.095, 0.46), smoothstep(0.96, 1.6, over)), 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.position.set(...ROUND.eye);
  mesh.name = 'Far';
  mesh.frustumCulled = false;
  mesh.raycast = () => undefined;
  return mesh;
}

/** The pond: a still mirror of the far bank with a light wind on it. */
export function createPond(shared: Shared): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(1, 72).rotateX(-Math.PI / 2).scale(POND.wide, 1, POND.deep).translate(POND.middle[0], POND.level, POND.middle[1]),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { far: shared.far, ripples: shared.ripples, time: shared.time }, vertexShader: PLACE_VERTEX,
      fragmentShader: `varying vec3 vAt; uniform sampler2D ripples; uniform float time; ${FAR_GLSL}
        void main() {
          vec3 look = vAt - cameraPosition;
          float away = length(look);
          look /= away;
          vec2 a = texture2D(ripples, vAt.xz * vec2(0.17, 0.30) + vec2(time * 0.006, time * 0.011)).xy - 0.502;
          vec2 b = texture2D(ripples, vAt.zx * vec2(0.52, 0.31) + vec2(-time * 0.013, time * 0.009)).xy - 0.502;
          // Seen flat and from far, many small waves melt into a calm mirror.
          vec3 n = normalize(vec3((a + b * 0.45) * 0.115 / (1.0 + away * 0.05), 1.0).xzy);
          float facing = max(0.0, dot(-look, n));
          float mirror = 0.05 + 0.95 * pow(1.0 - facing, 4.2);
          vec3 way = reflect(look, n);
          way.y = abs(way.y);
          vec3 seen = farFrom(vAt, way) * vec3(0.66, 0.80, 0.94);
          // Deep water is dark and green; near the bank and over the steps the bottom shows.
          float turn = atan(-(vAt.z + 11.3), vAt.x);
          float rim = length(vec2(vAt.x / 13.5, (vAt.z + 11.3) / 8.0)) / (1.0 + 0.05 * sin(3.0 * turn + 1.0) + 0.03 * sin(7.0 * turn));
          float deep = smoothstep(1.02, 0.80, rim);
          if (abs(vAt.x) < 5.2) deep = min(deep, smoothstep(-3.6, -5.2, vAt.z));
          vec3 body = mix(vec3(0.050, 0.190, 0.190), vec3(0.004, 0.070, 0.118), deep);
          float cover = mix(0.30, 0.95, deep);
          float glint = pow(max(0.0, dot(way, normalize(vec3(${SUN.join(', ')})))), 420.0) * 1.6;
          vec3 colour = mix(body, seen, mirror) + vec3(1.0, 0.93, 0.78) * glint;
          gl_FragColor = vec4(colour, max(cover, mirror));
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.name = 'Pond';
  mesh.renderOrder = 1;
  mesh.raycast = () => undefined;
  return mesh;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
/** How many splashes the water remembers. */
const RINGS = 4;

/** The glass tank on the table, its sand and its water. */
export function createTank(shared: Shared, sand: THREE.Texture) {
  const group = new THREE.Group();
  const { x, z, wide, deep, high, surface, floor } = TANK;
  const frame: THREE.BufferGeometry[] = [];
  for (const y of [TABLE + 0.009, TABLE + high]) for (const s of [-1, 1]) {
    frame.push(box(wide + 0.03, 0.018, 0.022, x, y, z + (s * deep) / 2), box(0.022, 0.018, deep + 0.03, x + (s * wide) / 2, y, z));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) frame.push(box(0.02, high, 0.02, x + (sx * wide) / 2, TABLE + high / 2, z + (sz * deep) / 2));
  const frames = new THREE.Mesh(mergeGeometries(frame)!, new THREE.MeshStandardMaterial({ color: 0x2a3350, roughness: 0.38, metalness: 0.2, name: 'TankFrame' }));
  const bed = new THREE.Mesh(box(wide - 0.032, floor - TABLE - 0.012, deep - 0.032, x, (floor + TABLE + 0.012) / 2, z), new THREE.MeshLambertMaterial({ map: sand, name: 'Sand' }));
  bed.receiveShadow = true;

  // The body of the water: what is seen through its sides turns a little blue.
  const sides: THREE.BufferGeometry[] = [];
  const [hw, hd, fill] = [wide / 2 - 0.008, deep / 2 - 0.008, surface - floor];
  for (const [w, px, pz, turn] of [[hw * 2, 0, hd, 0], [hw * 2, 0, -hd, Math.PI], [hd * 2, hw, 0, Math.PI / 2], [hd * 2, -hw, 0, -Math.PI / 2]] as const) {
    sides.push(new THREE.PlaneGeometry(w, fill).rotateY(turn).translate(x + px, floor + fill / 2, z + pz));
  }
  const body = new THREE.Mesh(mergeGeometries(sides)!, new THREE.ShaderMaterial({
    // Water takes some red out of what is behind it, as a filter does, so colours stay clean and do not turn to mist.
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcAlphaFactor,
    // The picture itself stays solid: in a headset the water would otherwise turn white.
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, vertexShader: PLACE_VERTEX,
    fragmentShader: `varying vec3 vAt; void main() {
      float up = (vAt.y - ${floor.toFixed(4)}) / ${fill.toFixed(4)};
      // A thin bright edge where the water meets the glass.
      float edge = smoothstep(0.010, 0.0, ${surface.toFixed(4)} - vAt.y);
      gl_FragColor = vec4(mix(mix(vec3(0.66, 0.82, 0.91), vec3(0.70, 0.87, 0.95), up), vec3(0.80, 0.95, 1.0), edge), edge * 0.35);
    }`,
  }));
  body.renderOrder = 5;

  const rings = { value: Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -99, 0)) };
  /** Where a bowl or a boat keeps the water out: its middle and half sizes. */
  const holes = { value: [new THREE.Vector4(0, 0, -1, -1), new THREE.Vector4(0, 0, -1, -1)] };
  const top = (side: THREE.Side) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side, uniforms: { far: shared.far, ripples: shared.ripples, time: shared.time, rings, holes }, vertexShader: PLACE_VERTEX,
    fragmentShader: `varying vec3 vAt; uniform sampler2D ripples; uniform float time; uniform vec4 rings[${RINGS}]; uniform vec4 holes[2]; ${FAR_GLSL}
      void main() {
        for (int i = 0; i < 2; i++) if (holes[i].z > 0.0 && length((vAt.xz - holes[i].xy) / holes[i].zw) < 1.0) discard;
        vec3 look = normalize(vAt - cameraPosition);
        vec2 slope = (texture2D(ripples, vAt.xz * 1.3 + vec2(time * 0.018, time * 0.012)).xy - 0.502) * 0.075;
        float crest = 0.0;
        for (int i = 0; i < ${RINGS}; i++) {
          float age = time - rings[i].z;
          if (age < 0.0 || age > 3.2) continue;
          vec2 off = vAt.xz - rings[i].xy;
          float d = length(off), front = age * 0.34;
          float wave = sin((d - front) * 95.0) * exp(-pow((d - front) * 17.0, 2.0)) * exp(-age * 1.35) * rings[i].w;
          slope += off / max(d, 0.01) * wave * 0.5;
          crest += max(0.0, wave);
        }
        vec3 n = normalize(vec3(slope.x, 1.0, slope.y));
        ${side === THREE.FrontSide ? `
        float mirror = 0.05 + 0.75 * pow(1.0 - max(0.0, dot(-look, n)), 4.0);
        vec3 way = reflect(look, n); way.y = abs(way.y);
        vec3 colour = mix(vec3(0.05, 0.40, 0.62), farFrom(vAt, way), mirror);
        float cover = mix(0.34, 0.92, mirror);` : `
        // From below, the surface shines like silver.
        float mirror = pow(1.0 - max(0.0, dot(look, n)), 2.0);
        vec3 colour = mix(vec3(0.16, 0.56, 0.74), vec3(0.50, 0.82, 0.92), mirror);
        float cover = 0.10 + 0.26 * mirror;`}
        gl_FragColor = vec4(colour + vec3(0.55, 0.62, 0.65) * crest, min(1.0, cover + crest * 0.5));
        #include <colorspace_fragment>
      }`,
  });
  const sheet = new THREE.PlaneGeometry(wide - 0.014, deep - 0.014).rotateX(-Math.PI / 2).translate(x, surface, z);
  const [above, below] = [new THREE.Mesh(sheet, top(THREE.FrontSide)), new THREE.Mesh(sheet, top(THREE.BackSide))];
  above.renderOrder = 6;
  below.renderOrder = 4;

  // The panes: almost nothing, and a soft shine across.
  const panes: THREE.BufferGeometry[] = [];
  for (const [w, px, pz, turn] of [[wide, 0, deep / 2, 0], [wide, 0, -deep / 2, Math.PI], [deep, wide / 2, 0, Math.PI / 2], [deep, -wide / 2, 0, -Math.PI / 2]] as const) {
    panes.push(new THREE.PlaneGeometry(w, high).rotateY(turn).translate(x + px, TABLE + high / 2, z + pz));
  }
  const glass = new THREE.Mesh(mergeGeometries(panes)!, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { far: shared.far },
    vertexShader: 'varying vec3 vAt; varying vec3 vN; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vAt; varying vec3 vN; ${FAR_GLSL}
      void main() {
        vec3 look = normalize(vAt - cameraPosition);
        float facing = abs(dot(look, normalize(vN)));
        float mirror = 0.03 + 0.55 * pow(1.0 - facing, 4.0);
        vec3 seen = farFrom(vAt, reflect(look, normalize(vN)));
        gl_FragColor = vec4(mix(vec3(0.62, 0.86, 0.88), seen, 0.6), mirror + 0.02);
        #include <colorspace_fragment>
      }`,
  }));
  glass.renderOrder = 7;
  group.add(frames, bed, body, below, above, glass);
  group.traverse(node => { node.raycast = () => undefined; });
  let next = 0;
  return {
    group,
    /** Rings run out from where something met the water. */
    splash(at: THREE.Vector3, strength: number) {
      rings.value[next]!.set(at.x, at.z, shared.time.value, strength);
      next = (next + 1) % RINGS;
    },
    /** Keeps the water out of a floating bowl; null lets it in again. */
    keepOut(which: 0 | 1, at: THREE.Vector3 | null, wide = 0, across = wide) { holes.value[which]!.set(at?.x ?? 0, at?.z ?? 0, at ? wide : -1, at ? across : -1); },
    calm() { for (const ring of rings.value) ring.z = -99; },
  };
}

/** Fine sand as a picture, made from sums. */
export function sandTexture(): THREE.Texture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  let seed = 11;
  const chance = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // Patches from two grids of chance, which meet at the edges.
  const grids = [8, 21].map(n => ({ n, dots: Array.from({ length: n * n }, () => chance() * 2 - 1) }));
  const soft = (x: number, y: number) => grids.reduce((sum, { n, dots }) => {
    const [u, v] = [(x / size) * n, (y / size) * n];
    const [i, k, a, b] = [Math.floor(u), Math.floor(v), THREE.MathUtils.smoothstep(u % 1, 0, 1), THREE.MathUtils.smoothstep(v % 1, 0, 1)];
    const at = (p: number, q: number) => dots[(q % n) * n + (p % n)]!;
    return sum + THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(i, k), at(i + 1, k), a), THREE.MathUtils.lerp(at(i, k + 1), at(i + 1, k + 1), a), b);
  }, 0);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const light = 1 + soft(x, y) * 0.065 + (chance() - 0.5) * 0.2 + (chance() > 0.985 ? -0.18 : 0);
    data.set([226, 200, 146].map(c => THREE.MathUtils.clamp(c * light, 0, 255)).concat(255), (y * size + x) * 4);
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 1);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
