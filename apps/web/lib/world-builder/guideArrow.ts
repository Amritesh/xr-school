import * as THREE from 'three';

/** The yellow "do this next" arrow, as in the Combustion and Electric Current labs. */
export const GUIDE_ARROW_COLOUR = 0xffd23f;

export interface GuideArrowOptions {
  reducedMotion: boolean;
  /** Overall size: 1 is a 14 cm arrow for table-top labs; outdoor scenes use more. */
  size?: number;
  /** Gap between the target's top and the arrow tip, in metres. */
  lift?: number;
}

/**
 * A bobbing arrow that hovers over one target at a time, drawn over everything so
 * the object it points at can never hide it. Point it at nothing to hide it; it
 * also hides while its target is hidden.
 */
export function createGuideArrow({ reducedMotion, size = 1.2, lift = 0.05 }: GuideArrowOptions) {
  const material = new THREE.MeshBasicMaterial({ color: GUIDE_ARROW_COLOUR, depthTest: false, transparent: true });
  const headGeometry = new THREE.ConeGeometry(0.035, 0.07, 16);
  const shaftGeometry = new THREE.CylinderGeometry(0.012, 0.012, 0.07, 8);
  const head = new THREE.Mesh(headGeometry, material);
  head.rotation.x = Math.PI;
  head.position.y = 0.035;
  const shaft = new THREE.Mesh(shaftGeometry, material);
  shaft.position.y = 0.105;
  const object = new THREE.Group();
  object.name = 'guide-arrow';
  object.add(head, shaft);
  for (const part of [head, shaft]) {
    part.renderOrder = 999;
    part.raycast = () => undefined;
  }
  object.scale.setScalar(size);
  object.visible = false;

  const box = new THREE.Box3();
  const centre = new THREE.Vector3();
  let target: THREE.Object3D | null = null;
  let time = 0;

  const shown = (node: THREE.Object3D | null): boolean => {
    for (let at = node; at; at = at.parent) if (!at.visible) return false;
    return node !== null;
  };

  function place() {
    if (!target || !shown(target)) {
      object.visible = false;
      return;
    }
    target.updateWorldMatrix(true, true);
    box.setFromObject(target);
    if (box.isEmpty()) target.getWorldPosition(centre);
    else box.getCenter(centre);
    const top = box.isEmpty() ? centre.y : box.max.y;
    const bob = reducedMotion ? 0 : 0.03 * size * (0.5 + 0.5 * Math.sin(time * 4));
    const local = object.parent ? object.parent.worldToLocal(centre.setY(top + lift + bob)) : centre.setY(top + lift + bob);
    object.position.copy(local);
    object.visible = true;
  }

  return {
    object,
    /** Point at this object, or at nothing. */
    point(next: THREE.Object3D | null) {
      target = next;
      place();
    },
    update(dt: number) {
      time += dt;
      place();
    },
    /** Where the arrow is now, for tests and screenshots. */
    state: () => ({ visible: object.visible, position: object.position.clone() }),
    dispose() {
      object.removeFromParent();
      headGeometry.dispose();
      shaftGeometry.dispose();
      material.dispose();
    },
  };
}

export type GuideArrow = ReturnType<typeof createGuideArrow>;
