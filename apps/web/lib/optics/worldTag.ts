import * as THREE from 'three';

/** Angle in is yellow and angle out is blue everywhere: on the water, on the tags and on the results board. */
export const ANGLE_IN = '#FFC300';
export const ANGLE_OUT = '#00D9FF';

/**
 * A small label for science, such as an angle, that stays the same size to the eye. It is drawn in the world and not on
 * the page because a page is not visible inside a headset.
 */
export function createWorldTag(colour: string) {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  if (canvas) [canvas.width, canvas.height] = [512, 128];
  const texture = canvas ? new THREE.CanvasTexture(canvas) : null;
  if (texture) texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, depthTest: false, depthWrite: false, transparent: true, toneMapped: false });
  const object = new THREE.Sprite(material);
  object.renderOrder = 20;
  object.raycast = () => undefined;
  let shown = '';
  return {
    object,
    setText(text: string) {
      if (text === shown) return;
      shown = text;
      const pen = canvas?.getContext('2d');
      if (!canvas || !pen || !texture) return;
      pen.clearRect(0, 0, canvas.width, canvas.height);
      pen.font = '900 68px Nunito, "Trebuchet MS", sans-serif';
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      const width = Math.min(500, pen.measureText(text).width + 56);
      pen.fillStyle = '#160A33';
      pen.beginPath();
      pen.roundRect(256 - width / 2, 10, width, 108, 28);
      pen.fill();
      pen.fillStyle = colour;
      pen.beginPath();
      pen.roundRect(256 - width / 2 + 7, 17, width - 14, 94, 22);
      pen.fill();
      pen.fillStyle = '#160A33';
      pen.fillText(text, 256, 68, 470);
      texture.needsUpdate = true;
    },
    /** Call each frame: keeps the tag the same size at any distance. */
    face(viewer: THREE.Vector3, size = 0.052) {
      const height = object.position.distanceTo(viewer) * size;
      object.scale.set(height * 4, height, 1);
    },
    dispose() {
      object.removeFromParent();
      texture?.dispose();
      material.dispose();
    },
  };
}
export type WorldTag = ReturnType<typeof createWorldTag>;
