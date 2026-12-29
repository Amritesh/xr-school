import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
export const flatWay = (camera: THREE.Object3D) => {
  const way = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  return Math.atan2(-way.x, -way.z);
};

/** A child whose body has turned this far has a new front. */
const BODY_TURNED = THREE.MathUtils.degToRad(75);
/** The front of the child's room, in radians: where they faced on putting the headset on, until their body has clearly turned. */
export function roomFront(body: number, before: number | null): number {
  if (before === null) return body;
  return Math.abs(Math.atan2(Math.sin(body - before), Math.cos(body - before))) > BODY_TURNED ? body : before;
}

/** Moves the child, wherever they really stand in their room, onto a place where the front of their room faces `yaw`. */
export function standAt(rig: THREE.Object3D, camera: THREE.Object3D, floor: THREE.Vector3, yaw: number, front = flatWay(camera)) {
  rig.rotation.set(0, yaw - front, 0);
  const head = new THREE.Vector3(camera.position.x, 0, camera.position.z).applyAxisAngle(UP, rig.rotation.y);
  rig.position.copy(floor).sub(head);
  rig.updateMatrixWorld(true);
}

/** Turns the child on the spot, about their own head and not the middle of their room. */
export function turnOnSpot(rig: THREE.Object3D, camera: THREE.Object3D, radians: number) {
  const head = new THREE.Vector3(camera.position.x, 0, camera.position.z);
  rig.position.add(head.clone().applyAxisAngle(UP, rig.rotation.y)).sub(head.applyAxisAngle(UP, rig.rotation.y + radians));
  rig.rotation.y += radians;
  rig.updateMatrixWorld(true);
}
