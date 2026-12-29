/**
 * Reflections a Quest can afford. Nothing here draws the scene again each frame (the ready-made three.js mirror does):
 *   still water     a flipped copy of the shore, seen through a see-through surface
 *   curved mirror   one all-round picture taken from the mirror, looked up by the true curved surface
 * Both are worked out separately for each eye, so depth looks right.
 */
import * as THREE from 'three';

/** Mirrors `parts` in the plane y = 0. Shares their geometry and materials, which must be unlit and double-sided. */
export function createLakeReflection(parts: readonly THREE.Object3D[]) {
  const object = new THREE.Group();
  object.name = 'lake-reflection';
  object.scale.y = -1;
  for (const part of parts) object.add(part.clone());
  object.traverse(node => { node.raycast = () => undefined; });
  return { object, dispose: () => object.removeFromParent() };
}

/** Water that shows more reflection the flatter you look across it, and more of its own blue looking down. */
export function createWaterMaterial(colour: THREE.ColorRepresentation = 0x0f5f80): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { colour: { value: new THREE.Color(colour) } },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform vec3 colour;
      varying vec3 vWorld;
      void main() {
        float down = abs(normalize(cameraPosition - vWorld).y);
        gl_FragColor = vec4(colour, 0.14 + 0.62 * smoothstep(0.0, 0.8, down));
        #include <colorspace_fragment>
      }`,
  });
}

/** One all-round picture of the place, taken again on arrival at each stop and shared by everything shiny there. */
export function createSurroundings(size = 512) {
  const target = new THREE.WebGLCubeRenderTarget(size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const eye = new THREE.CubeCamera(0.3, 800, target);
  return {
    texture: target.texture,
    capture(renderer: THREE.WebGLRenderer, scene: THREE.Scene, from: THREE.Vector3, hide: readonly THREE.Object3D[]) {
      const shown = hide.map(node => [node, node.visible] as const);
      for (const [node] of shown) node.visible = false;
      eye.position.copy(from);
      eye.updateMatrixWorld(true);
      eye.update(renderer, scene);
      for (const [node, visible] of shown) node.visible = visible;
    },
    dispose: () => target.dispose(),
  };
}

/** A round cap cut from a sphere, facing +z, for a mirror that bulges out. */
export function convexCap({ curvature, radius }: { curvature: number; radius: number }): THREE.BufferGeometry {
  return new THREE.SphereGeometry(curvature, 48, 20, 0, Math.PI * 2, 0, Math.asin(radius / curvature))
    .rotateX(Math.PI / 2).translate(0, 0, -curvature);
}

const WORLD_VERTEX = `
  varying vec3 vWorld;
  varying vec3 vCentre;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vCentre = modelMatrix[3].xyz;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;

/** A clear water drop, for a sphere of radius 1: light is followed in and out with Snell's law, so it really turns the view over. */
export function createDropMaterial(surroundings: THREE.CubeTexture, sun: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { surroundings: { value: surroundings }, sun: { value: sun } },
    vertexShader: `
      varying vec3 vWorld;
      varying vec3 vCentre;
      varying float vRadius;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vCentre = modelMatrix[3].xyz;
        vRadius = length(modelMatrix[0].xyz);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform samplerCube surroundings;
      uniform vec3 sun;
      varying vec3 vWorld;
      varying vec3 vCentre;
      varying float vRadius;
      void main() {
        vec3 d = normalize(vWorld - cameraPosition);
        // Meet the true sphere, not the flat faces that stand in for it.
        vec3 from = (cameraPosition - vCentre) / vRadius;
        float b = dot(from, d);
        float h = max(0.0, b * b - dot(from, from) + 1.0);
        vec3 n = normalize(from + d * (-b - sqrt(h)));
        vec3 inside = refract(d, n, 1.0 / 1.333);
        vec3 far = n - inside * 2.0 * dot(n, inside);
        vec3 outside = refract(inside, -far, 1.333);
        vec3 through = textureCube(surroundings, dot(outside, outside) > 0.0 ? outside : reflect(inside, -far)).rgb;
        float facing = 1.0 - max(0.0, dot(-d, n));
        float shine = 0.02 + 0.98 * pow(facing, 5.0);
        vec3 bounced = reflect(d, n);
        vec3 colour = mix(through, textureCube(surroundings, bounced).rgb, shine);
        colour += vec3(1.0, 0.96, 0.85) * smoothstep(0.992, 0.998, dot(bounced, sun));
        gl_FragColor = vec4(colour * (1.0 - 0.35 * smoothstep(0.75, 1.0, facing)), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** A lens thinner in the middle: it spreads light, so the view through it is smaller, and still the right way up. */
export function createSpreadingLensMaterial(surroundings: THREE.CubeTexture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { surroundings: { value: surroundings } },
    vertexShader: WORLD_VERTEX,
    fragmentShader: `
      uniform samplerCube surroundings;
      varying vec3 vWorld;
      varying vec3 vCentre;
      varying vec2 vUv;
      void main() {
        vec3 axis = normalize(vCentre - cameraPosition);
        vec3 d = normalize(vWorld - cameraPosition);
        vec3 spread = axis + (d / dot(d, axis) - axis) * 2.6;
        vec3 colour = textureCube(surroundings, spread).rgb;
        gl_FragColor = vec4(colour * 0.96 + 0.05 * smoothstep(0.35, 0.5, length(vUv - 0.5)), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Coloured beads seen between three mirrors: one small wedge, folded over and over. */
export function createKaleidoscopeMaterial(colours: readonly string[]): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { turn: { value: 0 }, colours: { value: colours.map(colour => new THREE.Color(colour)) } },
    vertexShader: WORLD_VERTEX,
    fragmentShader: `
      uniform float turn;
      uniform vec3 colours[7];
      varying vec2 vUv;
      vec2 at(int i) {
        float f = float(i);
        return vec2(0.34 + 0.27 * sin(f * 2.4 + turn), 0.14 + 0.13 * cos(f * 1.7 + turn * 1.3)) + 0.33 * vec2(mod(f, 3.0) / 3.0, 0.0);
      }
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float wedge = 3.14159265 / 6.0;
        float a = abs(mod(atan(p.y, p.x), 2.0 * wedge) - wedge);
        vec2 q = r * vec2(cos(a), sin(a));
        vec3 colour = vec3(0.02, 0.01, 0.06);
        for (int i = 0; i < 7; i++) {
          float bead = length(q - at(i));
          float size = 0.10 + 0.02 * float(i);
          colour = mix(colour, colours[i], 1.0 - smoothstep(size - 0.012, size, bead));
          colour += 0.35 * (1.0 - smoothstep(0.0, 0.03, abs(bead - size * 0.55)));
        }
        gl_FragColor = vec4(colour, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
