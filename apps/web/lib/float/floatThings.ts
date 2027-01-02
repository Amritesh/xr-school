/** The things of the lesson. The larger ones carry painted pictures from Blender; the small ones are made here. All are in metres, each about its own middle. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BALANCE, BLOCK, TABLE, TANK } from './floatPlaces';

export interface Pictures { readonly paint: THREE.Texture | null; readonly bumps: THREE.Texture | null; env: THREE.Texture | null }
/** Draws the thin bright line where the water of the tank meets a thing. */
export function wetLine<M extends THREE.Material>(material: M): M {
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWet;').replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wetAt = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wetAt = instanceMatrix * wetAt;
      #endif
      vWet = (modelMatrix * wetAt).xyz;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWet;').replace('#include <opaque_fragment>', `#include <opaque_fragment>
      if (abs(vWet.x - ${TANK.x.toFixed(3)}) < ${(TANK.wide / 2).toFixed(3)} && abs(vWet.z - ${TANK.z.toFixed(3)}) < ${(TANK.deep / 2).toFixed(3)}) {
        float off = abs(vWet.y - ${TANK.surface.toFixed(4)});
        float soft = max(fwidth(vWet.y), 0.0004);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.85, 0.97, 1.0), 0.85 * (1.0 - smoothstep(0.0011, 0.0011 + soft, off)));
      }`);
  };
  material.customProgramCacheKey = () => 'wet-line';
  return material;
}

const tinted = (geometry: THREE.BufferGeometry, colour: number): THREE.BufferGeometry => {
  const made = geometry.index ? geometry.toNonIndexed() : geometry;
  const { r, g, b } = new THREE.Color(colour);
  made.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: made.getAttribute('position').count }, () => [r, g, b]).flat(), 3));
  made.deleteAttribute('uv');
  return made;
};
const lathe = (profile: readonly (readonly [number, number])[], around = 40) => new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), around);
/** A group with one mesh in it, which throws a shadow. */
function thing(name: string, mesh: THREE.Mesh): THREE.Group {
  const group = new THREE.Group();
  group.name = name;
  mesh.castShadow = true;
  mesh.raycast = () => undefined;
  group.add(mesh);
  return group;
}

export function createMaterials({ paint, bumps, env }: Pictures) {
  const painted = (name: string, roughness: number, metalness = 0, bump = 1, shine = 0.7) => wetLine(new THREE.MeshStandardMaterial({
    name, map: paint, normalMap: bumps, normalScale: new THREE.Vector2(bump, bump), roughness, metalness, envMap: env, envMapIntensity: shine, color: paint ? 0xffffff : 0xb98050,
  }));
  const made = (name: string, options: THREE.MeshStandardMaterialParameters) => wetLine(new THREE.MeshStandardMaterial({ name, envMap: env, envMapIntensity: 0.9, ...options }));
  return {
    wood: painted('Wood', 0.6), iron: painted('Iron', 0.42, 0.55, 1, 1.4), brick: painted('Brick', 0.92), melon: painted('Melon', 0.3, 0, 0.6), bark: painted('Bark', 0.95),
    clay: painted('Clay', 0.8, 0, 0.8),
    steel: made('Steel', { color: 0xe2e6ec, roughness: 0.4, metalness: 0.32, side: THREE.DoubleSide, envMapIntensity: 0.6 }),
    nail: made('NailIron', { color: 0x6b727c, roughness: 0.4, metalness: 0.75, envMapIntensity: 1.3 }),
    brass: made('Brass', { color: 0xf0a42c, roughness: 0.32, metalness: 0.62, envMapIntensity: 0.9, side: THREE.DoubleSide }),
    colours: made('Colours', { vertexColors: true, roughness: 0.42 }),
    bangle: made('BangleGlass', { vertexColors: true, roughness: 0.12, envMapIntensity: 1.2 }),
    petals: made('Petals', { vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.5 }),
    water: new THREE.MeshStandardMaterial({ name: 'WaterBlock', color: 0x2f9fe6, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.62, envMap: env, envMapIntensity: 1.5, side: THREE.DoubleSide, depthWrite: false }),
  };
}
export type Materials = ReturnType<typeof createMaterials>;

/** A piece of the Blender kit, or a plain shape when that did not load. */
export type Piece = (name: string) => THREE.BufferGeometry | null;
export const kitThing = (name: string, geometry: THREE.BufferGeometry | null, spare: () => THREE.BufferGeometry, material: THREE.Material) => thing(name, new THREE.Mesh(geometry ?? spare(), material));

/** A six-sided yellow pencil with a wooden point. It lies along x. */
export function createPencil(materials: Materials): THREE.Group {
  const [r, long] = [0.0065, 0.236];
  const along = (from: number, to: number, a: number, b: number, sides: number, colour: number) =>
    tinted(new THREE.CylinderGeometry(b, a, to - from, sides).rotateZ(-Math.PI / 2).translate((from + to) / 2, 0, 0), colour);
  const half = long / 2;
  const geometry = mergeGeometries([
    along(-half, -half + 0.014, r * 0.98, r * 0.98, 24, 0xd8232f), along(-half + 0.014, -half + 0.021, r * 1.05, r * 1.05, 24, 0xd9dde2),
    along(-half + 0.021, half - 0.028, r, r, 6, 0xf2b90f), along(half - 0.028, half - 0.008, r, 0.0024, 24, 0xe6be8a), along(half - 0.008, half, 0.0024, 0.0004, 16, 0x2b2b33),
  ])!;
  return thing('Pencil', new THREE.Mesh(geometry, materials.colours));
}
/** A red glass bangle with gold dots. It lies flat. */
export function createBangle(materials: Materials): THREE.Group {
  const ring = tinted(new THREE.TorusGeometry(0.0412, 0.0045, 14, 72).rotateX(Math.PI / 2), 0xd0112f);
  const dots = Array.from({ length: 26 }, (_, i) => {
    const a = (i / 26) * Math.PI * 2;
    return tinted(new THREE.SphereGeometry(0.0014, 6, 5).translate(Math.cos(a) * 0.0457, 0.0005, Math.sin(a) * 0.0457), 0xffd76a);
  });
  return thing('Bangle', new THREE.Mesh(mergeGeometries([ring, ...dots])!, materials.bangle));
}
/** An iron nail. It lies along x, the head at the right. */
export function createNail(materials: Materials): THREE.Group {
  const s = 1.3;
  return thing('Nail', new THREE.Mesh(lathe([[0, 0], [0.0022, 0.009], [0.0022, 0.088], [0.0062, 0.089], [0.0062, 0.0915], [0, 0.092]].map(([x, y]) => [x! * s, y! * s] as const), 18).rotateZ(-Math.PI / 2).translate(-0.06, 0, 0), materials.nail));
}
/** An old iron key. It lies flat along x. */
export function createKey(materials: Materials): THREE.Group {
  const geometry = mergeGeometries([
    new THREE.TorusGeometry(0.019, 0.0046, 12, 40).rotateX(Math.PI / 2).scale(1.15, 1, 1).translate(-0.045, 0, 0),
    new THREE.CylinderGeometry(0.0046, 0.0046, 0.085, 16).rotateZ(Math.PI / 2).translate(0.018, 0, 0),
    new THREE.CylinderGeometry(0.0066, 0.0066, 0.006, 16).rotateZ(Math.PI / 2).translate(-0.02, 0, 0),
    new THREE.BoxGeometry(0.0085, 0.006, 0.022).translate(0.055, 0, 0.013), new THREE.BoxGeometry(0.0085, 0.006, 0.017).translate(0.04, 0, 0.0105),
  ].map(one => { const made = one.index ? one.toNonIndexed() : one; return made; }))!;
  return thing('Key', new THREE.Mesh(geometry, materials.nail));
}

/** The steel bowl, with the water that can stand in it. Its middle is the bottom of the bowl. */
export const BOWL = { r: 0.115, h: 0.075, t: 0.0024 } as const;
export function createBowl(materials: Materials) {
  const { r, h, t } = BOWL;
  const curve = (size: number, up: number) => Array.from({ length: 19 }, (_, i): [number, number] => {
    if (i < 5) return [(size * 0.6 * i) / 4, up];
    const a = ((i - 4) / 14) * (Math.PI / 2);
    return [size * (0.6 + 0.4 * Math.sin(a)), up + (h - up) * (1 - Math.cos(a))];
  });
  const object = thing('Bowl', new THREE.Mesh(lathe([...curve(r, 0), [r + 0.003, h + 0.0012], [r + 0.0005, h + 0.0032], ...curve(r - t, t).reverse()], 72), materials.steel));
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2f9fe6, roughness: 0.05, transparent: true, opacity: 0.72, envMap: materials.steel.envMap, envMapIntensity: 1.2, depthWrite: false }));
  water.raycast = () => undefined;
  water.renderOrder = 3;
  object.add(water);
  return {
    object,
    /** 0 is full of air, 1 is full of water. */
    fill(share: number) {
      water.visible = share > 0.01;
      const level = t + (h - t * 2) * share;
      const a = Math.acos(THREE.MathUtils.clamp(1 - (level - t) / (h - t), 0, 1));
      water.position.y = level;
      water.scale.setScalar((r - t) * (0.6 + 0.4 * Math.sin(a)) * 0.995);
    },
  };
}
/** A small brass pot that pours, and its stream. The lip is at the origin; it leans to the left. */
export function createPot(materials: Materials) {
  const object = new THREE.Group();
  const pot = new THREE.Group();
  const shape: [number, number][] = [[0, 0], [0.03, 0], [0.036, 0.006], [0.056, 0.03], [0.058, 0.052], [0.044, 0.078], [0.034, 0.09], [0.036, 0.1], [0.05, 0.11], [0.0485, 0.1115], [0.034, 0.101], [0.032, 0.09], [0.042, 0.077], [0.055, 0.052], [0.053, 0.031], [0.034, 0.008], [0, 0.004]];
  const body = new THREE.Mesh(lathe(shape, 48).translate(0.05, -0.11, 0), materials.brass);
  body.castShadow = true;
  pot.add(body);
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0048, 1, 14, 1, true).translate(0, -0.5, 0), new THREE.MeshStandardMaterial({ color: 0x8fd4f5, roughness: 0.05, transparent: true, opacity: 0.72, envMap: materials.steel.envMap, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide }));
  stream.position.set(-0.004, 0.002, 0);
  stream.renderOrder = 8;
  object.add(pot, stream);
  object.traverse(node => { node.raycast = () => undefined; });
  return {
    object,
    /** How far it leans, 0 to 1, and how long the stream is, in metres. */
    pour(lean: number, long: number) { pot.rotation.z = lean * 1.75; stream.visible = long > 0.01; stream.scale.y = Math.max(0.01, long); },
  };
}

/** The balance. `tilt` in degrees; above 0 the right pan goes down. */
export function createBalance(materials: Materials) {
  const group = new THREE.Group();
  const { x, z, post, arm, hang } = BALANCE;
  const top = new THREE.Vector3(x, TABLE + post, z + 0.03);
  const still = mergeGeometries([
    lathe([[0.15, 0], [0.15, 0.018], [0.1, 0.034], [0.035, 0.05], [0.022, 0.09], [0.016, 0.09], [0.016, post - 0.05], [0.026, post - 0.03], [0.026, post + 0.01], [0.01, post + 0.03], [0.018, post + 0.06], [0, post + 0.085]], 56).translate(x, TABLE, z),
    new THREE.CylinderGeometry(0.02, 0.02, 0.05, 28).rotateX(Math.PI / 2).translate(top.x, top.y + 0.018, top.z),
  ])!;
  const beam = new THREE.Mesh(mergeGeometries([
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-arm, 0], [-arm / 2, 0.018], [0, 0.03], [arm / 2, 0.018], [arm, 0]].map(([a, b]) => new THREE.Vector3(a, b, 0))), 40, 0.011, 12),
    new THREE.SphereGeometry(0.017, 20, 14).translate(-arm, 0, 0), new THREE.SphereGeometry(0.017, 20, 14).translate(arm, 0, 0),
  ])!, materials.brass);
  beam.position.copy(top);
  const chain = (i: number) => {
    const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
    const end = new THREE.Vector3(0.14 * Math.cos(a), 0.03 - hang, 0.14 * Math.sin(a));
    const rod = new THREE.CylinderGeometry(0.0026, 0.0026, end.length(), 8);
    return rod.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().normalize())).translate(end.x / 2, end.y / 2, end.z / 2);
  };
  const pan = mergeGeometries([
    lathe([[0, 0], [0.08, 0.002], [0.125, 0.012], [0.142, 0.03], [0.146, 0.03], [0.128, 0.008], [0.08, -0.003], [0, -0.005]], 56).translate(0, -hang, 0), chain(0), chain(1), chain(2),
  ])!;
  const pans = [new THREE.Mesh(pan, materials.brass), new THREE.Mesh(pan, materials.brass)] as const;
  group.add(new THREE.Mesh(still, materials.brass), beam, ...pans);
  group.traverse(node => { node.raycast = () => undefined; node.castShadow = true; });
  const hook = (side: number, tilt: number) => new THREE.Vector3(top.x + Math.cos(tilt) * arm * side, top.y - Math.sin(tilt) * arm * side, top.z);
  const lean = (degrees: number) => {
    const tilt = THREE.MathUtils.degToRad(degrees);
    beam.rotation.z = -tilt;
    pans[0].position.copy(hook(-1, tilt));
    pans[1].position.copy(hook(1, tilt));
  };
  lean(0);
  return { group, lean, /** Where a block stands in a pan. */ inPan: (side: 0 | 1) => pans[side].position.clone().add(new THREE.Vector3(0, -hang + BLOCK / 2 + 0.002, 0)) };
}

/** One lump of clay that can be pressed from a ball into a boat. Its middle is the middle of the ball, or a little over the bottom of the boat. */
export const BOAT = { r: 0.095, long: 1.55, h: 0.062, t: 0.011 } as const;
export function createClay(materials: Materials, tile: THREE.BufferGeometry | null) {
  const [rows, around] = [56, 72];
  const wobble = (a: number, b: number) => Math.sin(a * 3 + b * 2.1) * 0.5 + Math.sin(a * 5 - b * 3.7 + 1) * 0.3 + Math.sin(a * 2 + b * 5.3 + 2) * 0.2;
  const ball = (u: number, a: number): THREE.Vector3 => {
    const t = Math.PI * u;
    const r = 0.056 * (1 + 0.022 * wobble(a, t * 2));
    return new THREE.Vector3(r * Math.sin(t) * Math.cos(a), -r * Math.cos(t), r * Math.sin(t) * Math.sin(a));
  };
  /** A bowl of this size: up the outside, over the edge, and down the inside. */
  const bowl = (r: number, h: number, t: number, long: number, low: number) => (u: number, a: number): THREE.Vector3 => {
    const wall = (s: number, size: number, from: number): [number, number] => {
      if (s < 0.4) return [(size * 0.62 * s) / 0.4, from];
      const q = ((s - 0.4) / 0.6) * (Math.PI / 2);
      return [size * (0.62 + 0.38 * Math.sin(q)), from + (h - from) * (1 - Math.cos(q))];
    };
    let [x, y] = [0, 0];
    if (u < 0.46) [x, y] = wall(u / 0.46, r, 0);
    else if (u > 0.54) [x, y] = wall((1 - u) / 0.46, r - t, t);
    else { const q = ((u - 0.46) / 0.08) * Math.PI; x = r - t / 2 + (Math.cos(q) * t) / 2; y = h + Math.sin(q) * t * 0.4; }
    const k = 1 + 0.025 * wobble(a, y * 40);
    const end = long > 1 ? Math.abs(Math.cos(a)) : 0;
    return new THREE.Vector3(x * k * long * (1 + 0.1 * end ** 6) * Math.cos(a), low + y + 0.012 * end ** 4 * (y / h), x * k * Math.sin(a));
  };
  const shapes = [ball, bowl(0.066, 0.05, 0.026, 1.06, -0.05), bowl(0.083, 0.06, 0.017, 1.25, -0.052), bowl(BOAT.r, BOAT.h, BOAT.t, BOAT.long, -0.054)]
    .map(shape => Array.from({ length: (rows + 1) * around }, (_, i) => shape(Math.floor(i / around) / rows, ((i % around) / around) * Math.PI * 2)));
  const geometry = new THREE.BufferGeometry();
  const place = new THREE.Float32BufferAttribute(new Float32Array((rows + 1) * around * 3), 3);
  geometry.setAttribute('position', place);
  // Its part of the painted picture, mirrored half way round so that there is no seam.
  const frame = new THREE.Box2(new THREE.Vector2(0, 0), new THREE.Vector2(1, 1));
  const marks = tile?.getAttribute('uv');
  if (marks) { frame.makeEmpty(); for (let i = 0; i < marks.count; i += 1) frame.expandByPoint(new THREE.Vector2(marks.getX(i), marks.getY(i))); }
  frame.expandByScalar(-0.006);
  const uv: number[] = [];
  for (let i = 0; i < (rows + 1) * around; i += 1) {
    const [u, v] = [1 - Math.abs(((i % around) / around) * 2 - 1), Math.floor(i / around) / rows];
    uv.push(THREE.MathUtils.lerp(frame.min.x, frame.max.x, u), THREE.MathUtils.lerp(frame.min.y, frame.max.y, v));
  }
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const faces: number[] = [];
  for (let r = 0; r < rows; r += 1) for (let c = 0; c < around; c += 1) {
    const [a, b, d, e] = [r * around + c, r * around + ((c + 1) % around), (r + 1) * around + c, (r + 1) * around + ((c + 1) % around)];
    faces.push(a, d, b, b, d, e);
  }
  geometry.setIndex(faces);
  let shown = -1;
  const press = (amount: number) => {
    const now = THREE.MathUtils.clamp(amount, 0, shapes.length - 1);
    if (Math.abs(now - shown) < 1e-4) return;
    shown = now;
    const from = Math.min(shapes.length - 2, Math.floor(now));
    const [a, b, share] = [shapes[from]!, shapes[from + 1]!, now - from];
    const at = new THREE.Vector3();
    for (let i = 0; i < a.length; i += 1) { at.lerpVectors(a[i]!, b[i]!, share); place.setXYZ(i, at.x, at.y, at.z); }
    place.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  };
  press(0);
  return { object: thing('Clay', new THREE.Mesh(geometry, materials.clay)), /** 0 is a ball, 3 is a boat. */ press };
}

/** A flat pink arrow with a white edge. It starts at the origin and points up or down. */
export function createPush(long: number, up: boolean): THREE.Group {
  const shape = (e: number) => {
    const [w, h, head, l] = [0.016 + e, 0.042 + e * 2, 0.055, long + e * 1.7];
    const neck = long - head - e;
    const s = new THREE.Shape();
    s.moveTo(-w, -e); s.lineTo(w, -e); s.lineTo(w, neck); s.lineTo(h, neck); s.lineTo(0, l); s.lineTo(-h, neck); s.lineTo(-w, neck); s.closePath();
    return new THREE.ShapeGeometry(s);
  };
  const group = new THREE.Group();
  const layer = (e: number, colour: number, z: number, order: number) => {
    const mesh = new THREE.Mesh(shape(e), new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide, toneMapped: false, transparent: true, depthTest: false }));
    mesh.position.z = z;
    mesh.renderOrder = order;
    mesh.raycast = () => undefined;
    return mesh;
  };
  group.add(layer(0.007, 0xffffff, 0, 30), layer(0, 0xff2e93, 0.002, 31));
  if (!up) group.rotation.z = Math.PI;
  return group;
}

/** Bubbles that rise, and drops that fly up from a splash. */
export function createBits(most = 64) {
  const bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe8f8ff, roughness: 0.1, transparent: true, opacity: 0.62, emissive: 0x6fb6d8, emissiveIntensity: 0.35, depthWrite: false }), most);
  bubbles.frustumCulled = false;
  bubbles.renderOrder = 3;
  bubbles.raycast = () => undefined;
  const all = Array.from({ length: most }, () => ({ at: new THREE.Vector3(), way: new THREE.Vector3(), size: 0, left: 0, drop: false }));
  const matrix = new THREE.Matrix4();
  let [next, seed] = [0, 5];
  const chance = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const add = (at: THREE.Vector3, way: THREE.Vector3, size: number, left: number, drop: boolean) => {
    const one = all[next]!;
    next = (next + 1) % most;
    one.at.copy(at); one.way.copy(way); Object.assign(one, { size, left, drop });
  };
  bubbles.count = 0;
  return {
    object: bubbles,
    clear() { for (const one of all) one.left = 0; },
    bubble(at: THREE.Vector3, wide: number) {
      add(at.clone().add(new THREE.Vector3((chance() - 0.5) * wide, 0, (chance() - 0.5) * wide)), new THREE.Vector3((chance() - 0.5) * 0.03, 0.14 + chance() * 0.1, 0), 0.002 + chance() * 0.005, 6, false);
    },
    splash(at: THREE.Vector3, strength: number) {
      for (let i = 0; i < Math.round(6 + 12 * strength); i += 1) {
        const a = chance() * Math.PI * 2;
        const out = (0.1 + chance() * 0.25) * (0.5 + strength * 0.5);
        add(new THREE.Vector3(at.x + Math.cos(a) * 0.03, TANK.surface + 0.004, at.z + Math.sin(a) * 0.03), new THREE.Vector3(Math.cos(a) * out, 0.45 + chance() * 0.55 * strength, Math.sin(a) * out * 0.6), 0.0018 + chance() * 0.0032, 2, true);
      }
    },
    update(dt: number) {
      let shown = 0;
      for (const one of all) {
        if (one.left <= 0) continue;
        one.left -= dt;
        if (one.drop) { one.way.y -= 4.2 * dt; if (one.at.y < TANK.surface && one.way.y < 0) one.left = 0; } else if (one.at.y > TANK.surface - one.size) one.left = 0;
        one.at.addScaledVector(one.way, dt);
        // Drops never fly through the glass.
        one.at.z = THREE.MathUtils.clamp(one.at.z, TANK.z - TANK.deep / 2 + 0.02, TANK.z + TANK.deep / 2 - 0.02);
        if (one.left <= 0) continue;
        bubbles.setMatrixAt(shown, matrix.makeScale(one.size, one.size, one.size).setPosition(one.at));
        shown += 1;
      }
      bubbles.count = shown;
      bubbles.visible = shown > 0;
      bubbles.instanceMatrix.needsUpdate = true;
    },
  };
}
