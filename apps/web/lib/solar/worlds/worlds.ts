import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BELT, onOrbit, PLANETS, placeOf, RINGS, SPACE, SPOTS, spotYaw, SUN, WORLDS, type PlanetId, type WorldId } from '../solarSpace';
import { noiseTexture } from './noise';
import * as GL from './shaders';

const PICTURES = '/models/solar-system';
const radians = THREE.MathUtils.degToRad;
/** A place on a globe, as a direction from its middle. East is anticlockwise from the north. */
export const onGlobe = (north: number, east: number) => new THREE.Vector3(Math.cos(radians(north)) * Math.cos(radians(east)), Math.sin(radians(north)), -Math.cos(radians(north)) * Math.sin(radians(east)));

/** The bands of a gas planet from its south pole to its north pole: how far up, and the colour there. */
type Band = readonly [up: number, colour: number];
function bandPicture(bands: readonly Band[]): THREE.DataTexture {
  const high = 512;
  const data = new Uint8Array(new ArrayBuffer(high * 4));
  const [a, b] = [new THREE.Color(), new THREE.Color()];
  for (let i = 0; i < high; i += 1) {
    const at = (i / (high - 1)) * 2 - 1;
    const k = Math.max(1, bands.findIndex(([up]) => up >= at));
    const [[low, from], [top, to]] = [bands[k - 1]!, bands[k]!];
    // Mixed as light, kept as the screen shows it: eight bits are then enough for the dark colours too.
    const mix = a.set(from).lerp(b.set(to), THREE.MathUtils.smoothstep(at, low, top)).convertLinearToSRGB();
    data.set([mix.r * 255, mix.g * 255, mix.b * 255, 255], i * 4);
  }
  const texture = new THREE.DataTexture(data, 1, high);
  Object.assign(texture, { colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true });
  return texture;
}
const at = (north: number) => Math.sin(radians(north));
const BANDS = {
  jupiter: [[-1, 0x7d7472], [at(-62), 0x94857b], [at(-50), 0xb9a48f], [at(-43), 0x9c7a5f], [at(-38), 0xe3cfb4], [at(-31), 0xe8d9c3], [at(-27), 0xcdb093], [at(-20), 0x8f4a2c], [at(-13), 0xa95a33], [at(-8), 0xe9d6bb], [at(-2), 0xf4ead8], [at(5), 0xeddcc2], [at(8), 0xb4673a], [at(14), 0x9a4a28], [at(18), 0xc88d62], [at(23), 0xecdcc4], [at(29), 0xb88a66], [at(34), 0xdcc4a6], [at(45), 0xa98c76], [at(58), 0x8f8179], [1, 0x6f686c]],
  saturn: [[-1, 0xa08a62], [at(-55), 0xc2a878], [at(-38), 0xe0c48e], [at(-24), 0xcfae78], [at(-12), 0xf0dbae], [at(3), 0xf7e8c4], [at(14), 0xe6c994], [at(26), 0xd0ae76], [at(38), 0xe2c892], [at(52), 0xbfa678], [at(66), 0xa99a78], [1, 0x8e8a78]],
  uranus: [[-1, 0x4fb4c6], [at(-40), 0x5cc0d0], [at(0), 0x6fcdd9], [at(38), 0x86dae2], [at(62), 0xa6e8ea], [1, 0xc4f2f0]],
  neptune: [[-1, 0x2647a8], [at(-55), 0x2f5ccb], [at(-34), 0x2448b8], [at(-16), 0x3a72e0], [at(4), 0x4683ec], [at(24), 0x2f60d2], [at(46), 0x3a6fdc], [at(66), 0x274bb0], [1, 0x1f3c96]],
  venus: [[-1, 0x9a6a30], [at(-60), 0xbd8840], [at(-30), 0xe0b468], [at(-8), 0xc8924a], [at(6), 0xe8c27c], [at(28), 0xc48c44], [at(58), 0xb67e3a], [1, 0x946228]],
} as const satisfies Record<string, readonly Band[]>;

interface Storm { readonly north: number; readonly east: number; readonly wide: number; readonly tint?: number; readonly much?: number }
/** The spots worth a name tag, and where they are. */
export const STORMS = {
  jupiter: [{ north: -22, east: 0, wide: 0.27, tint: 0xb23a1e, much: 0.94 }, { north: -34, east: 40, wide: 0.09, tint: 0xf6ead8, much: 0.9 }, { north: -34, east: -38, wide: 0.075, tint: 0xf6ead8, much: 0.9 }],
  neptune: [{ north: -21, east: 0, wide: 0.22, tint: 0x14266e, much: 0.85 }, { north: -42, east: 52, wide: 0.07, tint: 0xeef6ff, much: 0.9 }],
  saturn: [], uranus: [], venus: [],
  /** Hurricanes, where they are really met: the Bay of Bengal, the Atlantic and the south Indian Ocean. */
  // Over the open sea, where such storms grow, so that every land can be recognised.
  earth: [{ north: -13, east: 84, wide: 0.14 }, { north: 24, east: -52, wide: 0.13 }, { north: 19, east: 148, wide: 0.12 }],
} as const satisfies Record<string, readonly Storm[]>;
/** Places the lesson points at, in the world's own frame. */
export const FEATURES = { spot: onGlobe(-22, 0), darkSpot: onGlobe(-21, 0), storm: onGlobe(-13, 84), india: onGlobe(22, 78), devil: onGlobe(6, 20), pole: new THREE.Vector3(0, 1, 0) } as const;
const DEVILS: readonly (readonly [north: number, east: number, high: number])[] = [[6, 20, 0.24], [20, 48, 0.17], [-16, -4, 0.19], [32, 8, 0.15], [-8, 66, 0.2], [-30, 40, 0.16], [12, -40, 0.2], [-12, 160, 0.2]];

/** Any numbers, always the same ones. */
const dice = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const many = (count: number, size: number, make: (i: number) => readonly number[]) => new THREE.Float32BufferAttribute(Array.from({ length: count }, (_, i) => make(i)).flat(), size);
const quiet = <T extends THREE.Object3D>(object: T): T => { object.raycast = () => undefined; return object; };

export type Fineness = 0 | 1 | 2;
const LOOPS: Readonly<Record<Fineness, number>> = { 0: 2, 1: 3, 2: 5 };

export function createWorlds(root: THREE.Group, { pictures = true }: { /** Off in the unit tests, which have no graphics card. */ readonly pictures?: boolean } = {}) {
  const noise = noiseTexture();
  const textures: THREE.Texture[] = [noise];
  const time = { value: 0 };
  const shared = { uNoise: { value: noise }, uTime: time, /** Light on the night sides, when the whole system is on show. */ uFill: { value: 0 }, uSunAt: { value: new THREE.Vector3() } };
  const dots = { value: 1000 };
  const loader = new THREE.TextureLoader();
  const waits: Promise<unknown>[] = [];
  const picture = (name: string, colour = true) => {
    let texture = new THREE.Texture();
    if (pictures) waits.push(new Promise<void>(done => { texture = loader.load(`${PICTURES}/${name}.webp`, () => done(), undefined, () => done()); }));
    if (colour) texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.wrapS = THREE.RepeatWrapping;
    textures.push(texture);
    return texture;
  };
  const materials: THREE.ShaderMaterial[] = [];
  let fine: Fineness = 2;
  const shader = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) => {
    const material = new THREE.ShaderMaterial({ vertexShader: GL.GLOBE, fragmentShader, uniforms: { ...shared, ...uniforms }, defines: { LOOPS: LOOPS[fine], HIGH: fine === 2 ? '1.0' : '0.0' }, ...extra });
    materials.push(material);
    return material;
  };
  const glow = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;
  /** Light that also hides what is behind it, so that fire stays orange in front of a blue sky. */
  const flame = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
  const ball = new THREE.SphereGeometry(1, 96, 56);
  const shell = new THREE.SphereGeometry(1, 48, 28);

  // ---------------------------------------------------------------- the sky
  const sky = quiet(new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), shader(GL.SKY, { uMap: { value: picture('sky') } }, { vertexShader: GL.SKY_AT, side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth })));
  sky.rotation.set(0.35, radians(150), 0.2);
  const roll = dice(77);
  const starAt = many(2600, 3, () => { const v = new THREE.Vector3(roll() - 0.5, roll() - 0.5, roll() - 0.5); while (v.lengthSq() > 0.25) v.set(roll() - 0.5, roll() - 0.5, roll() - 0.5); return v.normalize().toArray(); });
  const starDots = { value: 1.6 };
  const stars = quiet(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', starAt).setAttribute('dice', many(2600, 2, () => [roll(), roll()])), shader(GL.STARS, { uDots: starDots }, { ...glow, vertexShader: GL.STARS_AT })));
  for (const far of [sky, stars]) far.frustumCulled = false;
  sky.renderOrder = 5;
  stars.renderOrder = -5;
  root.add(sky, stars);

  // ---------------------------------------------------------------- the Sun
  const sun = new THREE.Group();
  sun.scale.setScalar(SUN.size);
  const fire = quiet(new THREE.Mesh(ball, shader(GL.SUN_FIRE, {})));
  const corona = quiet(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader(GL.CORONA, { uReach: { value: 3 } }, { ...flame, vertexShader: GL.CARD })));
  corona.frustumCulled = false;
  const loops = quiet(new THREE.Mesh(mergeGeometries(Array.from({ length: 26 }, (_, i) => {
    const size = 0.05 + roll() * 0.13;
    const loop = new THREE.TorusGeometry(size, size * 0.13, 8, 36, Math.PI);
    const foot = new THREE.Vector3(roll() - 0.5, (roll() - 0.5) * 0.9, roll() - 0.5).normalize();
    loop.applyMatrix4(new THREE.Matrix4().compose(foot.clone().multiplyScalar(0.99), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), foot).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), roll() * 6.28)), new THREE.Vector3(1, 1 + roll() * 0.6, 1)));
    return loop.setAttribute('seed', many(loop.getAttribute('position').count, 1, () => [i / 26]));
  }))!, shader(GL.LOOP, {}, { ...flame, vertexShader: GL.LOOP_AT, side: THREE.DoubleSide })));
  const feet = Array.from({ length: 9 }, () => new THREE.Vector3(roll() - 0.5, (roll() - 0.5) * 0.9, roll() - 0.5).normalize());
  const SPARKS = 1100;
  const sparks = quiet(new THREE.Points(new THREE.BufferGeometry()
    .setAttribute('position', many(SPARKS, 3, i => feet[i % 9]!.clone().add(new THREE.Vector3(roll() - 0.5, roll() - 0.5, roll() - 0.5).multiplyScalar(0.12)).normalize().toArray()))
    .setAttribute('away', many(SPARKS, 3, i => feet[(i + 4) % 9]!.clone().cross(feet[i % 9]!).normalize().addScalar((roll() - 0.5) * 0.4).toArray()))
    .setAttribute('dice', many(SPARKS, 4, () => [roll(), roll(), roll() * roll(), roll()])), shader(GL.SPARK, { uDots: dots, uTint: { value: new THREE.Color(0xff8a2a) } }, { ...glow, vertexShader: GL.SPARK_AT })));
  sparks.frustumCulled = loops.frustumCulled = false;
  sun.add(fire, corona, loops, sparks);
  root.add(sun);

  // ---------------------------------------------------------------- the planets
  interface World {
    readonly id: PlanetId; readonly lean: THREE.Group; readonly globe: THREE.Mesh;
    /** Drawn only when the child is near. */
    readonly near: THREE.Object3D[];
    readonly always: THREE.Object3D[];
    readonly middle: { value: THREE.Vector3 }; readonly size: { value: number }; readonly axis: { value: THREE.Vector3 };
  }
  const storms = (list: readonly Storm[]) => ({
    uStorm: { value: [0, 1, 2].map(i => { const s = list[i]; return s ? new THREE.Vector4(...onGlobe(s.north, s.east).toArray(), s.wide) : new THREE.Vector4(0, 0, 0, 0); }) },
    uStormTint: { value: [0, 1, 2].map(i => { const c = new THREE.Color(list[i]?.tint ?? 0xffffff); return new THREE.Vector4(c.r, c.g, c.b, list[i]?.much ?? 0); }) },
  });
  type Four = readonly [number, number, number, number];
  const GASES: Readonly<Record<keyof typeof BANDS, { flow: Four; look: Four; storm: readonly [number, number, number]; air: number }>> = {
    jupiter: { flow: [0.62, 21, 3.4, 0.055], look: [0.12, 0.5, 0, 0.5], storm: [1.75, 5.2, 0], air: 0xd8b48c },
    saturn: { flow: [0.5, 15, 4.6, 0.03], look: [0.03, 0.2, 0, 0.5], storm: [1.6, 3.2, 0], air: 0xf0d8a0 },
    uranus: { flow: [0.3, 7, 3, 0.03], look: [0.03, 0.26, 0, 0.5], storm: [1.6, 0, 0.55], air: 0x9fe8f0 },
    neptune: { flow: [1.15, 8, 3.6, 0.09], look: [0.07, 0.34, 0, 0.7], storm: [1.7, 3.6, 0.9], air: 0x8fc0ff },
    venus: { flow: [0.42, 4, 1.7, 0.24], look: [0.2, 0.55, -1.5, 0.45], storm: [1.6, 0, 0], air: 0xf0cc84 },
  };
  const maps = { earth: picture('earth'), mercury: picture('mercury'), mars: picture('mars'), masks: picture('masks', false), lights: picture('earth-lights', false) };
  const surface = (id: PlanetId, size: { value: number }, axis: { value: THREE.Vector3 }): THREE.ShaderMaterial => {
    if (id === 'mercury') return shader(GL.MERCURY, { uMap: { value: maps.mercury }, uMasks: { value: maps.masks }, uSize: size, uHot: { value: 1 } });
    if (id === 'earth') return shader(GL.EARTH, { uMap: { value: maps.earth }, uLights: { value: maps.lights }, uSize: size, uStorm: storms(STORMS.earth).uStorm, uMark: { value: 0 } });
    if (id === 'mars') return shader(GL.MARS, { uMap: { value: maps.mars }, uSize: size });
    const { flow, look, storm, air } = GASES[id];
    const bands = bandPicture(BANDS[id]);
    textures.push(bands);
    return shader(GL.GAS, {
      uBands: { value: bands }, ...storms(STORMS[id]), uFlow: { value: new THREE.Vector4(...flow) }, uLook: { value: new THREE.Vector4(...look) }, uStormShape: { value: new THREE.Vector3(...storm) },
      uAir: { value: new THREE.Color(air) }, uRingShade: { value: id === 'saturn' ? 1 : 0 }, uAxis: axis,
    });
  };
  /** Colour, how thick, how much over the face of the globe; heat that rises, for Mercury. */
  const AIRS: Readonly<Partial<Record<PlanetId, readonly [tint: number, thick: number, inner: number, rise?: number]>>> = {
    mercury: [0xff5a14, 0.05, 0.5, 1], venus: [0xffc46a, 0.014, 0.1], earth: [0x4aa0ff, 0.02, 0.42], mars: [0xff9a62, 0.014, 0.22], uranus: [0xa8f4ff, 0.014, 0.18], neptune: [0x4f8cff, 0.018, 0.3],
  };
  // Large rocks are round enough to be shaped; small ones are only a few dots on the page.
  const [pebble, boulder] = [new THREE.IcosahedronGeometry(1, 1), new THREE.IcosahedronGeometry(1, 4)];
  /** Many small blocks in one draw. */
  const blocks = (count: number, [from, to]: readonly [number, number], flat: number, size: () => number, colour: number, pace: number, shade: boolean, block: THREE.BufferGeometry = pebble) => {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', block.getAttribute('position'));
    geometry.instanceCount = count;
    geometry.setAttribute('dice', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: count }, () => [Math.sqrt(from * from + roll() * (to * to - from * from)), roll() * 6.2832, (roll() - 0.5) * flat, roll()]).flat()), 4));
    geometry.setAttribute('size', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: count }, size)), 1));
    const mesh = quiet(new THREE.Mesh(geometry, shader(GL.ROCK, { uRough: { value: 1 }, uPace: { value: pace }, uColour: { value: new THREE.Color(colour) }, uShade: { value: shade ? 1 : 0 } }, { vertexShader: GL.BLOCKS_AT })));
    mesh.frustumCulled = false;
    return mesh;
  };
  const axles: Partial<Record<PlanetId, THREE.Mesh>> = {};
  const worlds = Object.fromEntries(PLANETS.map((id): [PlanetId, World] => {
    const planet = SPACE[id];
    const [middle, size, axis] = [{ value: new THREE.Vector3(...placeOf(id)) }, { value: planet.size }, { value: new THREE.Vector3(0, 1, 0) }];
    const lean = new THREE.Group();
    lean.name = id;
    lean.position.copy(middle.value);
    // Away from the Sun's side, so that the lean itself is seen.
    lean.rotation.z = -radians(planet.tilt);
    // Uranus is turned so that the child sees it lie on its side.
    if (id === 'uranus') lean.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spotYaw(SPOTS.uranus) + 0.62));
    const globe = quiet(new THREE.Mesh(ball, surface(id, size, axis)));
    lean.add(globe);
    const [near, always]: [THREE.Object3D[], THREE.Object3D[]] = [[], []];
    const air = AIRS[id];
    if (air) {
      const [tint, thick, inner, rise = 0] = air;
      const mesh = quiet(new THREE.Mesh(shell, shader(GL.AIR, { uTint: { value: new THREE.Color(tint) }, uThick: { value: thick }, uInner: { value: inner }, uRise: { value: rise }, uSize: size, uMiddle: middle }, glow)));
      mesh.scale.setScalar((1 + thick * 5) * 1.01);
      near.push(mesh);
    }
    if (id === 'saturn' || id === 'uranus') {
      const span = id === 'saturn' ? [RINGS.from, RINGS.to] as const : [1.95, 2.0] as const;
      const ring = quiet(new THREE.Mesh(new THREE.RingGeometry(...span, 160, 1), shader(GL.RING, { uMiddle: middle, uSize: size, uSpan: { value: new THREE.Vector2(...span) }, uFaint: { value: id === 'saturn' ? 0 : 0.4 } }, { side: THREE.DoubleSide, transparent: true, depthWrite: false })));
      ring.rotation.x = -Math.PI / 2;
      always.push(ring);
      if (id === 'saturn') near.push(blocks(900, [1.53, 2.24], 0.012, () => 0.0035 + roll() ** 3 * 0.011, 0xf0e2c4, 0.16, true));
    }
    if (id === 'earth') {
      // The line it spins about, out of both ends.
      const ends = mergeGeometries([1, -1].map(end => new THREE.CylinderGeometry(0.014, 0.014, 0.34, 10).translate(0, end * 1.16, 0)))!;
      const axle = quiet(new THREE.Mesh(ends, new THREE.MeshBasicMaterial({ color: 0xffffff })));
      axle.name = 'axle';
      lean.add(axle);
      axles[id] = axle;
    }
    if (id === 'mercury') {
      const way = new THREE.Vector3(...placeOf(id)).normalize();
      const wind = quiet(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', many(700, 3, () => [0, 0, 0])).setAttribute('dice', many(700, 4, () => [roll(), roll(), roll(), roll()])), shader(GL.SPARK, {
        uDots: { value: 0 }, uTint: { value: new THREE.Color(0xffb054) }, uWay: { value: way }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uAside: { value: new THREE.Vector3(0, 1, 0).cross(way) },
      }, { ...glow, vertexShader: GL.WIND_AT })));
      wind.frustumCulled = false;
      (wind.material as THREE.ShaderMaterial).uniforms.uDots = dots;
      near.push(wind);
    }
    if (id === 'mars') {
      const funnels = DEVILS.map(([north, east, high], i) => {
        const foot = onGlobe(north, east);
        const funnel = new THREE.CylinderGeometry(high * 0.2, high * 0.035, high, 20, 10, true).translate(0, high / 2, 0);
        funnel.applyMatrix4(new THREE.Matrix4().compose(foot.clone().multiplyScalar(0.995), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), foot), new THREE.Vector3(1, 1, 1)));
        const count = funnel.getAttribute('position').count;
        return funnel.setAttribute('seed', many(count, 1, () => [i / 8])).setAttribute('foot', many(count, 3, () => foot.toArray()));
      });
      const devils = quiet(new THREE.Mesh(mergeGeometries(funnels)!, shader(GL.DEVIL, {}, { vertexShader: GL.DEVIL_AT, side: THREE.DoubleSide, transparent: true, depthWrite: false })));
      globe.add(devils);
      near.push(devils);
    }
    if (id === 'earth') {
      const streak = Array.from({ length: 9 }, (_, i) => [[0, -1, i], [1, -1, i], [0, 1, i], [0, 1, i], [1, -1, i], [1, 1, i]]).flat();
      const meteors = quiet(new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', many(streak.length, 3, () => [0, 0, 0])).setAttribute('corner', many(streak.length, 3, i => streak[i]!)), shader(GL.METEOR, { uFrom: { value: new THREE.Vector3() } }, { ...glow, vertexShader: GL.METEOR_AT, side: THREE.DoubleSide })));
      meteors.frustumCulled = false;
      meteors.name = 'meteors';
      near.push(meteors);
    }
    for (const one of [...near.filter(({ parent }) => !parent), ...always]) lean.add(one);
    root.add(lean);
    return [id, { id, lean, globe, near, always, middle, size, axis }];
  })) as Record<PlanetId, World>;
  const moon = quiet(new THREE.Mesh(shell, shader(GL.MERCURY, { uMap: { value: maps.mercury }, uMasks: { value: maps.masks }, uSize: { value: 3 }, uHot: { value: 0 } })));
  root.add(moon);

  // ---------------------------------------------------------------- asteroids, a comet and the orbits
  const belt = new THREE.Group();
  belt.add(blocks(780, [BELT.from, BELT.to], 14, () => 0.3 + roll() ** 3 * 0.8, 0xa88462, 90, false), blocks(110, [BELT.from, BELT.to], 14, () => 1.2 + roll() ** 2 * 2.6, 0xa88462, 90, false, boulder));
  root.add(belt);
  const strip = new THREE.PlaneGeometry(1, 2, 24, 6).translate(0.5, 0, 0);
  const comet = quiet(new THREE.Mesh(strip, shader(GL.COMET, {}, { ...glow, vertexShader: GL.COMET_AT, side: THREE.DoubleSide })));
  comet.frustumCulled = false;
  comet.scale.setScalar(330);
  root.add(comet);
  const rings = PLANETS.map((id, which) => {
    const parts = 220;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', many((parts + 1) * 2, 3, i => onOrbit(SPACE[id].far, (Math.floor(i / 2) / parts) * 360)));
    geometry.setAttribute('side', many((parts + 1) * 2, 2, i => [i % 2 ? 1 : -1, which]));
    geometry.setIndex(Array.from({ length: parts }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3]).flat());
    return geometry;
  });
  const lineLook = { uWide: { value: 1.5 }, uPage: { value: new THREE.Vector2(700, 450) }, uTint: { value: new THREE.Color(0x9fb0ff) }, uStrong: { value: 0.7 }, uOnly: { value: -1 }, uLit: { value: 8 } };
  const lines = quiet(new THREE.Mesh(mergeGeometries(rings)!, shader(GL.LINE, lineLook, { vertexShader: GL.LINE_AT, transparent: true, depthWrite: false, side: THREE.DoubleSide })));
  lines.frustumCulled = false;
  root.add(lines);
  for (const geometry of rings) geometry.dispose();

  const scratch = new THREE.Vector3();
  const sizes = Object.fromEntries(PLANETS.map(id => [id, SPACE[id].shown])) as Record<PlanetId, number>;
  /** How far round each planet has gone from where it waits, in degrees. */
  const gone = Object.fromEntries(PLANETS.map(id => [id, 0])) as Record<PlanetId, number>;
  const spins = Object.fromEntries(PLANETS.map((id, i) => [id, i * 1.3])) as Record<PlanetId, number>;
  const moved: Partial<Record<PlanetId, THREE.Vector3>> = {};

  return {
    ready: Promise.all(waits),
    /** Uncovers a place on a world, such as the red storm, in the world's own frame. */
    spotOn(id: PlanetId, way: THREE.Vector3, out = 1) { const { globe } = worlds[id]; globe.updateWorldMatrix(true, false); return globe.localToWorld(way.clone().multiplyScalar(out)); },
    middleOf: (id: WorldId) => (id === 'sun' ? sun.position.clone() : worlds[id].lean.position.clone()),
    moonAt: () => moon.position.clone(),
    sizeNow: (id: WorldId) => (id === 'sun' ? SUN.size : sizes[id]),
    /** Turns a world so that this place on it faces someone. `past` is how many degrees it has still to turn to get there. */
    face(id: PlanetId, way: THREE.Vector3, viewer: THREE.Vector3, past = 0) {
      const { lean } = worlds[id];
      lean.updateWorldMatrix(true, false);
      const to = lean.worldToLocal(scratch.copy(viewer));
      spins[id] = Math.atan2(-to.z, to.x) - Math.atan2(-way.z, way.x) - radians(past) * Math.sign(SPACE[id].spin);
    },
    /** Puts a planet somewhere else, or back on its own orbit. */
    put(id: PlanetId, place: THREE.Vector3 | null) { if (place) moved[id] = place.clone(); else delete moved[id]; },
    spins,
    /** Shows the line that Earth spins about. */
    showAxles(on: boolean) { for (const axle of Object.values(axles)) axle.visible = on; },
    /** Everything at once where it belongs, for a child who arrives without a flight. */
    settle(mode: 'system' | 'visit' | 'orbit') { for (const id of PLANETS) { gone[id] = 0; sizes[id] = mode === 'visit' ? SPACE[id].size : SPACE[id].shown; } },
    /** How fine the detail is. */
    setFine(next: Fineness) {
      if (fine === next) return;
      fine = next;
      for (const material of materials) { Object.assign(material.defines, { LOOPS: LOOPS[next], HIGH: next === 2 ? '1.0' : '0.0' }); material.needsUpdate = true; }
    },
    get fine() { return fine; },
    update(dt: number, view: {
      readonly eye: THREE.Vector3; readonly page: readonly [wide: number, high: number]; readonly lens: number;
      /** `system`: all worlds, large. `visit`: their own sizes. `orbit`: only the Sun and Earth. */
      readonly mode: 'system' | 'visit' | 'orbit'; readonly at: WorldId | null;
      /** How many planets have their orbits lit; all of them when left out. */
      readonly lit?: number;
      /** Earth's whole orbit as a line, when only the Sun and Earth are there. */
      readonly ring?: boolean;
      /** Seconds that Mercury takes to go round; 0 while the planets wait. */
      readonly lap: number; readonly turning: number; readonly calm: boolean;
    }) {
      time.value += dt * (view.calm ? 0.35 : 1);
      const ease = 1 - Math.exp(-dt * 3.2);
      shared.uFill.value += ((view.mode === 'visit' ? 0 : 0.3) - shared.uFill.value) * ease;
      dots.value = view.page[1] * view.lens * (view.at === 'sun' || view.mode !== 'visit' ? 1.1 : 0.09);
      starDots.value = Math.max(1.5, view.page[1] / 560);
      lineLook.uPage.value.set(view.page[0] / 2, view.page[1] / 2);
      lineLook.uOnly.value = view.mode === 'orbit' ? 2 : -1;
      lines.visible = view.mode !== 'orbit' || view.ring !== false;
      lineLook.uLit.value = view.lit ?? 8;
      lineLook.uStrong.value = THREE.MathUtils.lerp(lineLook.uStrong.value, view.mode === 'system' ? 0.75 : 0.14, ease);
      lineLook.uWide.value = view.mode === 'orbit' ? 2.2 : 1.5;
      for (const id of PLANETS) {
        const { lean, globe, near, always, middle, size, axis } = worlds[id];
        const planet = SPACE[id];
        const want = view.mode === 'visit' ? planet.size : view.mode === 'orbit' && id !== 'earth' ? 0.01 : planet.shown;
        sizes[id] += (want - sizes[id]) * ease;
        if (view.lap > 0) gone[id] += (360 * dt * SPACE.mercury.year) / planet.year / view.lap;
        else { gone[id] = ((gone[id] + 180) % 360) - 180; gone[id] *= 1 - ease; }
        lean.position.set(...onOrbit(planet.far, planet.angle + gone[id]));
        if (moved[id]) lean.position.copy(moved[id]);
        lean.scale.setScalar(sizes[id]);
        lean.visible = sizes[id] > 0.2;
        spins[id] += ((Math.PI * 2 * dt) / planet.spin) * view.turning;
        globe.rotation.y = spins[id];
        middle.value.copy(lean.position);
        size.value = sizes[id];
        axis.value.set(0, 1, 0).applyQuaternion(lean.quaternion);
        const close = lean.position.distanceTo(view.eye) < sizes[id] * 11;
        for (const one of near) one.visible = close;
        for (const one of always) one.visible = lean.visible;
      }
      const meteors = worlds.earth.near.find(({ name }) => name === 'meteors') as THREE.Mesh;
      (meteors.material as THREE.ShaderMaterial).uniforms.uFrom!.value.copy(view.eye);
      const month = time.value * 0.05 + 2.1;
      moon.scale.setScalar(sizes.earth * 0.27);
      moon.position.copy(worlds.earth.lean.position).add(scratch.set(Math.cos(month), 0.12, -Math.sin(month)).multiplyScalar(sizes.earth * 2.9));
      moon.visible = view.mode === 'visit';
      belt.visible = comet.visible = view.mode !== 'orbit';
      const trip = time.value * 0.012 + 1.15;
      comet.position.set(560 * Math.cos(trip) - 120, 190 + 60 * Math.sin(trip), -470 * Math.sin(trip) - 60);
      sparks.visible = loops.visible = view.eye.length() < 1100;
    },
    dispose() {
      for (const texture of textures) texture.dispose();
      for (const material of materials) material.dispose();
      for (const axle of Object.values(axles)) (axle.material as THREE.Material).dispose();
      root.traverse(node => { (node as THREE.Mesh).geometry?.dispose?.(); });
    },
  };
}
export type Worlds = ReturnType<typeof createWorlds>;
export { WORLDS };
