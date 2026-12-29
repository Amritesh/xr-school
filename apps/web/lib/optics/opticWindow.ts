import * as THREE from 'three';
import { imageMatrix, imageOf, type Optic } from './images';
import type { Vec3 } from './rays';

/**
 * A mirror or lens that shows a true, live picture, sharp and right for each eye, without drawing the scene twice.
 *   the glass     draws the far view and marks its own pixels
 *   the clearing  pushes the marked pixels to the back, so nothing real behind the glass hides the picture
 *   the copies    the things worth seeing, put where the glass puts their image, drawn only on marked pixels
 */
export interface Seen { readonly thing: THREE.Object3D; /** Its middle, from its own origin. */ readonly middle?: Vec3 }

const BACKDROP = {
  vertexShader: 'varying vec3 vAt; varying vec3 vLocal; void main() { vLocal = position; vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `
    uniform samplerCube surroundings; uniform vec3 centre; uniform vec3 towards; uniform float power; uniform float lens; uniform vec3 tint; uniform float rim;
    varying vec3 vAt; varying vec3 vLocal;
    void main() {
      vec3 d = normalize(vAt - cameraPosition);
      vec3 h = vAt - centre; h -= towards * dot(h, towards);
      float along = dot(d, towards);
      /* A thin mirror or lens turns the light by an amount that grows with the distance from its middle. */
      vec3 out_ = (lens > 0.5 ? d : d - 2.0 * along * towards) / max(abs(along), 0.12) - h * power;
      vec3 colour = textureCube(surroundings, out_).rgb;
      float edge = smoothstep(rim * 0.86, rim, length(vLocal.xy));
      gl_FragColor = vec4(mix(colour * tint, vec3(1.0), 0.10) * (1.0 - 0.45 * edge * lens), 1.0);
      #include <colorspace_fragment>
    }`,
};

export function createOpticWindow({ surroundings, shape, rim = 1, tint = 0xf2f6ff }: {
  surroundings: THREE.CubeTexture; /** Flat, facing +z. */ shape: THREE.BufferGeometry; rim?: number; tint?: number;
}) {
  const glassGroup = new THREE.Group();
  const uniforms = {
    surroundings: { value: surroundings }, centre: { value: new THREE.Vector3() }, towards: { value: new THREE.Vector3(0, 0, 1) },
    power: { value: 0 }, lens: { value: 0 }, tint: { value: new THREE.Color(tint) }, rim: { value: rim },
  };
  const glass = new THREE.Mesh(shape, new THREE.ShaderMaterial({
    ...BACKDROP, uniforms, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp,
  }));
  const clearing = new THREE.Mesh(shape, new THREE.ShaderMaterial({
    colorWrite: false, depthFunc: THREE.AlwaysDepth, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc,
    vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }',
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
  }));
  glass.renderOrder = 20;
  clearing.renderOrder = 21;
  glassGroup.add(glass, clearing);
  const copies = new THREE.Group();
  copies.matrixAutoUpdate = false;
  const materials: THREE.Material[] = [];
  const inGlass = (material: THREE.Material) => {
    const own = material.clone();
    Object.assign(own, { side: THREE.DoubleSide, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc });
    materials.push(own);
    return own;
  };
  let seen: { source: THREE.Object3D; copy: THREE.Object3D; middle: THREE.Vector3; pairs: [THREE.Object3D, THREE.Object3D][] }[] = [];
  const list = (root: THREE.Object3D) => { const all: THREE.Object3D[] = []; root.traverse(node => all.push(node)); return all; };
  const at = new THREE.Vector3();

  return {
    glass: glassGroup,
    copies,
    /** The things that can be seen in the glass. Their light and place are copied each frame. */
    look(things: readonly Seen[]) {
      copies.clear();
      for (const material of materials.splice(0)) material.dispose();
      seen = things.map(({ thing, middle = [0, 0, 0] }) => {
        const copy = thing.clone();
        const [from, to] = [list(thing), list(copy)];
        copy.traverse(node => {
          // Every part is placed by hand below, also when it moves on its own.
          node.matrixAutoUpdate = node.matrixWorldAutoUpdate = false;
          const mesh = node as THREE.Mesh;
          mesh.raycast = () => undefined;
          mesh.frustumCulled = false;
          mesh.renderOrder = 22 + Math.max(0, mesh.renderOrder) * 0.01;
          if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(inGlass) : inGlass(mesh.material);
        });
        copies.add(copy);
        return { source: thing, copy, middle: new THREE.Vector3(...middle), pairs: from.map((node, i) => [node, to[i]!]) };
      });
    },
    /** Call each frame, after the things have moved. */
    update(next: Optic) {
      uniforms.centre.value.set(...next.centre);
      uniforms.towards.value.set(...next.towards);
      uniforms.power.value = next.power;
      uniforms.lens.value = next.kind === 'lens' ? 1 : 0;
      const matrix = new THREE.Matrix4();
      for (const { source, copy, middle, pairs } of seen) {
        source.updateWorldMatrix(true, true);
        const distance = at.copy(middle).applyMatrix4(source.matrixWorld).sub(uniforms.centre.value).dot(uniforms.towards.value);
        let shown = distance > 0.015;
        for (let node: THREE.Object3D | null = source; node; node = node.parent) shown &&= node.visible;
        copy.visible = shown;
        if (!shown) continue;
        matrix.set(...(imageMatrix(next, distance) as Parameters<THREE.Matrix4['set']>));
        for (const [from, to] of pairs) { to.matrixWorld.multiplyMatrices(matrix, from.matrixWorld); if (from !== source) to.visible = from.visible; }
      }
    },
    dispose() {
      for (const material of [...materials, glass.material, clearing.material]) material.dispose();
      shape.dispose();
      glassGroup.removeFromParent();
      copies.removeFromParent();
    },
  };
}
export type OpticWindow = ReturnType<typeof createOpticWindow>;

/** The place on the glass where an eye sees the image of a thing, or null if it cannot. */
export function crossing(optic: Optic, eye: Vec3, thing: Vec3): Vec3 | null {
  const n = optic.towards;
  const dot = (v: Vec3) => (v[0] - optic.centre[0]) * n[0] + (v[1] - optic.centre[1]) * n[1] + (v[2] - optic.centre[2]) * n[2];
  if (dot(thing) <= 0 || dot(eye) * (optic.kind === 'mirror' ? 1 : -1) <= 0) return null;
  const image = imageOf(optic, thing);
  const [a, b] = [dot(eye), dot(image)];
  if (Math.abs(a - b) < 1e-6) return null;
  const k = a / (a - b);
  return [0, 1, 2].map(i => eye[i]! + (image[i]! - eye[i]!) * k) as unknown as Vec3;
}

/** How far from the middle of the glass that place is, in metres. */
export function seenAt(optic: Optic, eye: Vec3, thing: Vec3): number | null {
  const at = crossing(optic, eye, thing);
  return at && Math.hypot(at[0] - optic.centre[0], at[1] - optic.centre[1], at[2] - optic.centre[2]);
}
