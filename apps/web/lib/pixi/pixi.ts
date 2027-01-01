/**
 * Pixi, the XR School guide robot, at runtime: one model moved between the PixiSpot_* empties of a lab.
 * pixi.glb holds Pixi_Body and one Face_<expression> mesh per face (design language 5.5: body + one face =
 * 4 draws). Pixi turns to the viewer by yaw only, bobs gently and pulses its face while it speaks.
 */
import * as THREE from 'three';
import { disposeObjectTree, type GlbAssetLoader } from '../world-builder/glbAssets';

export type PixiFace = 'happy' | 'curious' | 'careful';
export const PIXI_FACES: readonly PixiFace[] = ['happy', 'curious', 'careful'];
export const PIXI_MODEL_URL = '/models/pixi/pixi.glb';

export interface Pixi {
  readonly root: THREE.Object3D;
  /** Move to a PixiSpot; the face defaults to the spot's `face` extra. */
  placeAt(spot: THREE.Object3D, face?: PixiFace): void;
  setFace(face: PixiFace): void;
  setSpeaking(speaking: boolean): void;
  /** Yaw-only facing toward `viewer` (world space), bob, move and speaking pulse. */
  update(dt: number, viewer: THREE.Vector3): void;
  dispose(): void;
}

const BOB_AMPLITUDE = 0.015;
const BOB_PERIOD = 2.4;
const MOVE_SECONDS = 0.6;
const FADE_SECONDS = 0.3;
const PULSE_HZ = 4;
const PULSE_SCALE = 0.06;

const isFace = (value: unknown): value is PixiFace => PIXI_FACES.includes(value as PixiFace);
const ease = (t: number) => t * t * (3 - 2 * t);

/** Offline stand-in with the same node names, so a lab still has a guide when the GLB fails to load. */
function fallbackPixi(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 14), new THREE.MeshStandardMaterial({ color: 0x1b2a4a, name: 'MAT_VC_Matte' }));
  body.name = 'Pixi_Body';
  group.add(body);
  const glow = new THREE.MeshBasicMaterial({ color: 0x5ee7ff, name: 'MAT_VC_Glow' });
  for (const face of PIXI_FACES) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.06), glow);
    mesh.name = `Face_${face}`;
    mesh.position.z = 0.145;
    group.add(mesh);
  }
  return group;
}

export async function createPixi(
  parent: THREE.Object3D,
  assets: GlbAssetLoader,
  options: { reducedMotion: boolean; onDiagnostic?: (message: string) => void },
): Promise<Pixi> {
  const model = await assets.loadOrFallback(PIXI_MODEL_URL, fallbackPixi, options.onDiagnostic);

  // Glow parts are unlit vertex colour, as in the Combustion scene.
  let unlit: THREE.MeshBasicMaterial | null = null;
  model.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material) || mesh.material.name !== 'MAT_VC_Glow') return;
    if (mesh.material instanceof THREE.MeshBasicMaterial && mesh.material.vertexColors) return;
    const original = mesh.material;
    unlit ??= new THREE.MeshBasicMaterial({ vertexColors: true, name: 'MAT_VC_Glow' });
    mesh.material = unlit;
    original.dispose();
  });

  const root = new THREE.Group();
  root.name = 'Pixi';
  const inner = new THREE.Group();
  inner.add(model);
  root.add(inner);
  parent.add(root);

  const faces = new Map<PixiFace, { mesh: THREE.Object3D; base: THREE.Vector3 }>();
  for (const face of PIXI_FACES) {
    const mesh = model.getObjectByName(`Face_${face}`);
    if (mesh) faces.set(face, { mesh, base: mesh.scale.clone() });
    else options.onDiagnostic?.(`pixi: missing node Face_${face}`);
  }

  const materials = new Map<THREE.Material, { opacity: number; transparent: boolean }>();
  model.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!materials.has(material)) materials.set(material, { opacity: material.opacity, transparent: material.transparent });
    }
  });
  const setOpacity = (alpha: number) => {
    for (const [material, original] of materials) {
      material.opacity = original.opacity * alpha;
      material.transparent = original.transparent || alpha < 1;
    }
  };

  let face: PixiFace = 'happy';
  let placed = false;
  let move: { from: THREE.Vector3; to: THREE.Vector3; t: number; duration: number } | null = null;
  let clock = 0;
  let speaking = false;
  let speakClock = 0;

  const setFace = (next: PixiFace) => {
    face = next;
    for (const [id, entry] of faces) {
      entry.mesh.visible = id === next;
      entry.mesh.scale.copy(entry.base);
    }
  };
  setFace('happy');

  const localPositionOf = (spot: THREE.Object3D) => {
    parent.updateWorldMatrix(true, false);
    return parent.worldToLocal(spot.getWorldPosition(new THREE.Vector3()));
  };

  return {
    root,
    placeAt(spot, nextFace) {
      const spotFace = spot.userData?.face;
      setFace(nextFace ?? (isFace(spotFace) ? spotFace : face));
      const to = localPositionOf(spot);
      // Across a very large place, such as space, Pixi is simply there and does not shoot across it.
      if (!placed || root.position.distanceTo(to) > 12) {
        placed = true;
        move = null;
        root.position.copy(to);
        return;
      }
      move = { from: root.position.clone(), to, t: 0, duration: options.reducedMotion ? FADE_SECONDS : MOVE_SECONDS };
    },
    setFace,
    setSpeaking(next) {
      if (next && !speaking) speakClock = 0;
      speaking = next;
    },
    update(dt, viewer) {
      clock += dt;
      if (move) {
        move.t = Math.min(move.duration, move.t + dt);
        const progress = move.t / move.duration;
        if (options.reducedMotion) {
          // Cross-fade: fade out where Pixi is, appear at the new spot, fade in.
          root.position.copy(progress < 0.5 ? move.from : move.to);
          setOpacity(Math.abs(1 - 2 * progress));
        } else {
          root.position.lerpVectors(move.from, move.to, ease(progress));
        }
        if (move.t >= move.duration) {
          root.position.copy(move.to);
          setOpacity(1);
          move = null;
        }
      }

      inner.position.y = options.reducedMotion ? 0 : BOB_AMPLITUDE * Math.sin((2 * Math.PI * clock) / BOB_PERIOD);

      parent.updateWorldMatrix(true, false);
      const target = parent.worldToLocal(viewer.clone());
      const dx = target.x - root.position.x;
      const dz = target.z - root.position.z;
      if (dx * dx + dz * dz > 1e-8) root.rotation.set(0, Math.atan2(dx, dz), 0);

      const entry = faces.get(face);
      if (entry) {
        let pulse = 1;
        if (speaking) {
          speakClock += dt;
          pulse = 1 + (PULSE_SCALE / 2) * (1 - Math.cos(2 * Math.PI * PULSE_HZ * speakClock));
        }
        entry.mesh.scale.copy(entry.base).multiplyScalar(pulse);
      }
    },
    dispose() {
      root.removeFromParent();
      disposeObjectTree(root);
    },
  };
}
