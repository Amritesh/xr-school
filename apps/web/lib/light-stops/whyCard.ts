import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createLightRays } from '../optics/lightRays';
import type { Vec3 } from '../optics/rays';
import { flat } from './parts';

/** A flat drawing on a dark card that stands in the air and is never hidden. x to the right, y up, in metres. */
export function createWhyCard(width: number, height: number) {
  const object = new THREE.Group();
  const solid = { depthTest: false, transparent: true } as const;
  const textures: THREE.Texture[] = [];
  const add = (geometry: THREE.BufferGeometry, colour: number, order: number, parent: THREE.Object3D = object) => {
    const mesh = new THREE.Mesh(geometry, flat(colour, solid));
    mesh.renderOrder = order;
    parent.add(mesh);
    return mesh;
  };
  const board = (w: number, h: number, r: number) => {
    const shape = new THREE.Shape();
    shape.moveTo(-w + r, -h).lineTo(w - r, -h).absarc(w - r, -h + r, r, -Math.PI / 2, 0).lineTo(w, h - r).absarc(w - r, h - r, r, 0, Math.PI / 2)
      .lineTo(-w + r, h).absarc(-w + r, h - r, r, Math.PI / 2, Math.PI).lineTo(-w, -h + r).absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5);
    return new THREE.ShapeGeometry(shape, 8);
  };
  const ground = [add(board(width / 2 + 0.012, height / 2 + 0.012, 0.07), 0xffffff, 39), add(board(width / 2, height / 2, 0.06), 0x0b1b3a, 40)];
  const polygon = (points: readonly (readonly number[])[]) => new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))));
  return {
    object, add, polygon,
    /** Makes one painted piece of parts that always show together, lowest first, to save drawing. */
    bake(parts: readonly ReturnType<typeof add>[], order: number, parent: THREE.Object3D = object) {
      const pieces = [...parts].sort((a, b) => a.renderOrder - b.renderOrder).map(({ geometry, material }) => {
        const piece = geometry.index ? geometry.toNonIndexed() : geometry.clone();
        const { count } = piece.getAttribute('position');
        const { r, g, b } = material.color;
        piece.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, (_, i) => [r, g, b][i % 3]!), 3));
        return piece;
      });
      for (const part of parts) { part.removeFromParent(); part.geometry.dispose(); part.material.dispose(); }
      const mesh = add(mergeGeometries(pieces)!, 0xffffff, order, parent);
      mesh.material.vertexColors = true;
      return mesh;
    },
    /** The card itself, to bake with what is painted on it. */
    ground,
    group(order?: number) { const own = new THREE.Group(); if (order) own.renderOrder = order; object.add(own); return own; },
    /** Printed letters, as on a sign. `flip` paints them reversed. */
    print(words: string, w: number, h: number, { ink = '#160A33', paper = '#FFFFFF', flip = false } = {}, order = 45) {
      const mesh = add(new THREE.PlaneGeometry(w, h), 0xffffff, order);
      const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
      if (!canvas) return mesh;
      [canvas.width, canvas.height] = [Math.round((512 * Math.min(1, w / h / 4)) || 128), 128];
      if (w / h > 4) canvas.width = Math.round((128 * w) / h);
      const pen = canvas.getContext('2d')!;
      if (paper) { pen.fillStyle = paper; pen.fillRect(0, 0, canvas.width, canvas.height); }
      pen.translate(canvas.width / 2, 70);
      if (flip) pen.scale(-1, 1);
      pen.fillStyle = ink;
      pen.font = '900 104px Nunito, "Trebuchet MS", sans-serif';
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      pen.fillText(words, 0, 0, canvas.width - 24);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      textures.push(map);
      mesh.material.map = map;
      return mesh;
    },
    /** An eye that looks along +x, to be turned. */
    eye(size = 1, order = 48) {
      const own = new THREE.Group();
      this.bake([add(new THREE.CircleGeometry(0.05 * size, 28).scale(1, 0.64, 1), 0xffffff, order, own), add(new THREE.CircleGeometry(0.024 * size, 24).translate(0.013 * size, 0, 0), 0x160a33, order + 1, own)], order, own);
      object.add(own);
      return own;
    },
    rays(pieces: number, radius = 0.006, gap = 0.16) {
      const rays = createLightRays({ pieces, radius, arrows: 50, gap });
      rays.object.traverse(node => {
        node.renderOrder += 44;
        const { material } = node as THREE.Mesh;
        if (material) Object.assign(material, solid);
      });
      object.add(rays.object);
      return rays;
    },
    dispose() { for (const map of textures) map.dispose(); },
  };
}

export type Flat = readonly [number, number];
export const flatPoint = ([x, y]: Flat): Vec3 => [x, y, 0];

/** The part of a polygon inside an upright box. */
export function clipToBox(points: readonly Flat[], [left, low, right, high]: readonly [number, number, number, number]): Flat[] {
  const sides: readonly (readonly [0 | 1, number, 1 | -1])[] = [[0, left, 1], [0, right, -1], [1, low, 1], [1, high, -1]];
  return sides.reduce<Flat[]>((shape, [axis, edge, sign]) => {
    const inside = (p: Flat) => (p[axis] - edge) * sign >= 0;
    return shape.flatMap((p, i): Flat[] => {
      const q = shape[(i + 1) % shape.length]!;
      const share = (edge - p[axis]) / (q[axis] - p[axis]);
      const cross: Flat = [p[0] + (q[0] - p[0]) * share, p[1] + (q[1] - p[1]) * share];
      return [...(inside(p) ? [p] : []), ...(inside(p) !== inside(q) ? [cross] : [])];
    });
  }, [...points]);
}
