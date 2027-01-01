import * as THREE from 'three';

/** Soft random bumps in a cube that repeats without a seam. The clouds, flames and storms of every world are made from it. */
export function cubeNoise(side = 64, cells = 8): Uint8Array<ArrayBuffer> {
  let seed = 20270101;
  const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ways = new Float32Array(cells ** 3 * 3);
  for (let i = 0; i < cells ** 3; i += 1) {
    const [z, turn] = [random() * 2 - 1, random() * Math.PI * 2];
    const flat = Math.sqrt(1 - z * z);
    ways.set([flat * Math.cos(turn), flat * Math.sin(turn), z], i * 3);
  }
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const out = new Uint8Array(new ArrayBuffer(side ** 3));
  for (let z = 0; z < side; z += 1) for (let y = 0; y < side; y += 1) for (let x = 0; x < side; x += 1) {
    const [px, py, pz] = [(x / side) * cells, (y / side) * cells, (z / side) * cells];
    const [ix, iy, iz] = [Math.floor(px), Math.floor(py), Math.floor(pz)];
    const [fx, fy, fz] = [px - ix, py - iy, pz - iz];
    const [u, v, w] = [fade(fx), fade(fy), fade(fz)];
    let sum = 0;
    for (let c = 0; c < 8; c += 1) {
      const [a, b, d] = [c & 1, (c >> 1) & 1, c >> 2];
      const at = (((iz + d) % cells) * cells * cells + ((iy + b) % cells) * cells + ((ix + a) % cells)) * 3;
      const dot = ways[at]! * (fx - a) + ways[at + 1]! * (fy - b) + ways[at + 2]! * (fz - d);
      sum += dot * (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w);
    }
    out[z * side * side + y * side + x] = Math.max(0, Math.min(255, Math.round((sum * 0.95 + 0.5) * 255)));
  }
  return out;
}
export function noiseTexture(): THREE.Data3DTexture {
  const side = 64;
  const texture = new THREE.Data3DTexture(cubeNoise(side), side, side, side);
  Object.assign(texture, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, unpackAlignment: 1, needsUpdate: true });
  return texture;
}
