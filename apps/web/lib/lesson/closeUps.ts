/**
 * The light realistic look, for any chapter. What stands far away keeps the garden's simple baked paint. What the child
 * looks at closely is swapped for a finer copy, and all of those copies share one picture and one material.
 *
 * COLOR_0 of a close-up model is a tint. Its alpha says how it takes light: below .5 it is solid and alpha * 2 is the
 * roughness; from .5 on it is thin (a leaf, a petal), and (alpha - .5) * 2 is how much sun comes through.
 */
import * as THREE from 'three';
import type { GlbAssetLoader } from '../world-builder/glbAssets';

/** 0: everything. 1: no fine bumps and no sky shine. 2: the simple garden only. */
export type LookLevel = 0 | 1 | 2;
export interface CloseUpFiles { readonly models: string; readonly picture: string; readonly smallPicture: string; readonly bumps: string }
/** A large thing with a finer copy, shown while the child is near. */
export interface NearThing { readonly simple: THREE.Object3D; readonly fine: string; readonly at: THREE.Vector3 }
export interface CloseUpOptions {
  readonly renderer: THREE.WebGLRenderer;
  readonly assets: GlbAssetLoader;
  readonly files: CloseUpFiles;
  readonly sun: THREE.DirectionalLight;
  readonly onDiagnostic?: (message: string) => void;
}

/** Metres from the child at which the finer copy comes, and goes again. */
const [COMES, GOES] = [5.8, 6.4];
/** The simple things are lit for a softer sun, so the fine ones take it a little stronger. */
const SUN_GAIN = 1.72;

/** A phone or a small machine gets the half-size picture, and starts without the bumps. */
export function startingLook(memory: number | undefined, phone: boolean): { level: LookLevel; small: boolean } {
  const small = phone || (memory !== undefined && memory <= 4);
  return { level: small ? 1 : 0, small };
}

/** Watches how long pictures take. When they stay slow for two seconds, it says so once and starts counting again. */
export function createSlowWatch(limit = 1 / 32) {
  let [usual, slow, rest] = [0, 0, 3];
  return (dt: number): boolean => {
    // One long pause is loading or another window, not a slow device.
    if (dt > 0.25) return false;
    if (rest > 0) { rest -= dt; return false; }
    usual = usual === 0 ? dt : usual + (dt - usual) * 0.1;
    slow = usual > limit ? slow + dt : 0;
    if (slow < 2) return false;
    [usual, slow, rest] = [0, 0, 3];
    return true;
  };
}

/** The sky as a tiny picture, for the shine on leaves and pumpkins. */
function skyShine(renderer: THREE.WebGLRenderer, sun: THREE.Vector3): THREE.WebGLRenderTarget {
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { sun: { value: sun } },
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d; uniform vec3 sun; void main() { vec3 v = normalize(d);
      vec3 c = v.y > 0.0 ? mix(vec3(.72,.84,.93), vec3(.16,.36,.72), pow(v.y, .55)) : mix(vec3(.62,.72,.6), vec3(.13,.17,.06), smoothstep(0.0, .12, -v.y));
      gl_FragColor = vec4(c + vec3(1.0,.9,.7) * 12.0 * smoothstep(.985, .999, dot(v, sun)), 1.0); }`,
  }));
  const maker = new THREE.PMREMGenerator(renderer);
  const made = maker.fromScene(new THREE.Scene().add(dome), 0, 0.1, 100);
  maker.dispose();
  dome.geometry.dispose();
  dome.material.dispose();
  return made;
}

/** The one material of every close-up thing. */
function closeMaterial(level: 0 | 1, map: THREE.Texture, normalMap: THREE.Texture | null, envMap: THREE.Texture | null): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ name: `MAT_CloseUp_${level}`, map, normalMap: level === 0 ? normalMap : null, envMap: level === 0 ? envMap : null, envMapIntensity: 0.55, vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  material.onBeforeCompile = shader => {
    const lights = THREE.ShaderChunk.lights_fragment_begin
      .replace('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= ${SUN_GAIN};`)
      // With the sky picture the plain sky light would count twice.
      .replace('irradiance += getHemisphereLightIrradiance', level === 0 ? 'irradiance += 0.0 * getHemisphereLightIrradiance' : 'irradiance += 0.8 * getHemisphereLightIrradiance');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat thin = step(.5, vColor.a); diffuseColor.a = 1.0;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(vColor.a * 2.0, .74, thin);')
      .replace('#include <lights_fragment_begin>', lights)
      .replace('#include <opaque_fragment>', `#if NUM_DIR_LIGHTS > 0
        outgoingLight += pow(diffuseColor.rgb, vec3(.85)) * vec3(1.05, 1.0, .55) * max(0.0, dot(-normal, directionalLights[0].direction)) * thin * (vColor.a - .5) * 2.2;
        #endif
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `close-up-${level}`;
  return material;
}

/** Baked paint, a little calmer, so that near things stand out. The ground also gets a fine grain from one small picture. */
export function calm(material: THREE.MeshBasicMaterial, grain?: THREE.Texture): THREE.MeshBasicMaterial {
  material.onBeforeCompile = shader => {
    if (grain) {
      shader.uniforms.grain = { value: grain };
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround; uniform sampler2D grain;');
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight = mix(vec3(dot(outgoingLight, vec3(.3,.6,.1))), outgoingLight, .94) * vec3(1.03,.95,.88);
      ${grain ? `float fine = texture2D(grain, vGround * .8).r, broad = texture2D(grain, vGround * .17 + .3).r, green = smoothstep(0.0, .12, outgoingLight.g - outgoingLight.r);
      outgoingLight *= mix(vec3(1.0), vec3(1.08,.72,.50), green) * (.45 + 1.1 * fine + .75 * broad);
      outgoingLight = mix(outgoingLight, outgoingLight * vec3(1.35,.92,.75), green * smoothstep(.45, .7, broad));` : ''}
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `calm-${Boolean(grain)}`;
  return material;
}

interface Swap { readonly mesh: THREE.Mesh; readonly name: string; readonly simple: { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[]; matrix: THREE.Matrix4 } }

export function createCloseUps({ renderer, assets, files, sun, onDiagnostic }: CloseUpOptions) {
  const group = new THREE.Group();
  group.name = 'close-ups';
  const swaps: Swap[] = [];
  const near: { thing: NearThing; fine: THREE.Mesh; on: boolean }[] = [];
  const models = new Map<string, THREE.Mesh>();
  const textures: THREE.Texture[] = [];
  let shine: THREE.WebGLRenderTarget | null = null;
  let materials: readonly [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] | null = null;
  let level: LookLevel = 2;
  let gone = false;

  const place = (mesh: THREE.Mesh, matrix: THREE.Matrix4) => matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
  function dress({ mesh, name, simple }: Swap) {
    const model = level < 2 ? models.get(name) : undefined;
    mesh.geometry = model ? model.geometry : simple.geometry;
    mesh.material = model ? materials![level as 0 | 1] : simple.material;
    mesh.receiveShadow = Boolean(model);
    place(mesh, model ? model.matrix : simple.matrix);
  }
  function setLevel(next: LookLevel) {
    if (!materials || next === level) return;
    level = next;
    swaps.forEach(dress);
    for (const one of near) { one.on = false; one.fine.visible = false; one.thing.simple.visible = true; if (next < 2) one.fine.material = materials[next as 0 | 1]; }
  }
  const picture = async (url: string, colour: boolean) => {
    const texture = await new THREE.TextureLoader().loadAsync(url);
    texture.flipY = false;
    texture.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.anisotropy = 4;
    textures.push(texture);
    return texture;
  };

  return {
    group,
    get level() { return level; },
    setLevel,
    /** One slow spell: a step simpler. */
    lighten() { if (level < 2) setLevel((level + 1) as LookLevel); },
    /** This small thing gets its finer copy when that is ready. */
    swap(name: string, mesh: THREE.Mesh) {
      mesh.updateMatrix();
      const one: Swap = { mesh, name, simple: { geometry: mesh.geometry, material: mesh.material, matrix: mesh.matrix.clone() } };
      swaps.push(one);
      if (materials) dress(one);
    },
    /** Gets everything while the child already sees the simple garden, then changes over in one go. */
    async load(things: readonly NearThing[], start: { level: LookLevel; small: boolean }, scene: THREE.Scene, camera: THREE.Camera): Promise<boolean> {
      if (start.level === 2) return false;
      try {
        const [loaded, map, bumps] = await Promise.all([assets.load(files.models), picture(start.small ? files.smallPicture : files.picture, true), start.small ? null : picture(files.bumps, false)]);
        if (gone) { textures.forEach(texture => texture.dispose()); return false; }
        loaded.updateMatrixWorld(true);
        const found: THREE.Mesh[] = [];
        loaded.traverse(node => { if ((node as THREE.Mesh).isMesh) found.push(node as THREE.Mesh); });
        for (const mesh of found) {
          mesh.matrix.copy(mesh.matrixWorld);
          place(mesh, mesh.matrix);
          (mesh.material as THREE.Material).dispose();
          mesh.raycast = () => undefined;
          models.set(mesh.name || mesh.parent?.name || '', mesh);
        }
        if (start.level === 0) shine = skyShine(renderer, sun.position.clone().sub(sun.target.position).normalize());
        materials = [closeMaterial(0, map, bumps, shine?.texture ?? null), closeMaterial(1, map, null, null)];
        for (const thing of things) {
          const fine = models.get(thing.fine);
          if (!fine) { onDiagnostic?.(`close-ups: missing ${thing.fine}`); continue; }
          fine.castShadow = fine.receiveShadow = true;
          fine.material = materials[start.level];
          fine.visible = true;
          group.add(fine);
          near.push({ thing, fine, on: false });
        }
        // The graphics card gets ready before anything is shown, so the change does not make a hitch.
        await renderer.compileAsync(group, camera, scene);
        if (gone) return false;
        textures.forEach(texture => renderer.initTexture(texture));
        // The beds stand still, so their shadow is drawn once.
        renderer.shadowMap.needsUpdate = true;
        setLevel(start.level);
        for (const one of near) { one.on = true; one.fine.visible = true; one.thing.simple.visible = false; }
        return true;
      } catch (error) {
        console.info(`The simple scenery stays: ${error instanceof Error ? error.message : String(error)}`);
        return false;
      }
    },
    /** Shows the finer copy of whatever the child is near, and the simple one of the rest. */
    update(eye: THREE.Vector3) {
      // Everything stays on show for the one picture in which the shadow is drawn.
      if (level === 2 || renderer.shadowMap.needsUpdate) return;
      for (const one of near) {
        const away = Math.hypot(eye.x - one.thing.at.x, eye.z - one.thing.at.z);
        one.on = away < (one.on ? GOES : COMES);
        one.fine.visible = one.on;
        one.thing.simple.visible = !one.on;
      }
    },
    dispose() {
      gone = true;
      level = 2;
      for (const model of models.values()) model.geometry.dispose();
      for (const texture of textures) texture.dispose();
      materials?.forEach(material => material.dispose());
      shine?.dispose();
      for (const { mesh, simple } of swaps) { mesh.geometry = simple.geometry; mesh.material = simple.material; }
    },
  };
}
export type CloseUps = ReturnType<typeof createCloseUps>;
