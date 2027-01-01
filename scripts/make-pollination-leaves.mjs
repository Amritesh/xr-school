#!/usr/bin/env node
// Paints the leafy sprays that the trees and bushes of Plant Pollination are hung with (apps/web/lib/pollen/foliage.ts).
// Drawn from sums, no photographs. Red is how light a leaf is, green is where there is a leaf. Usage: node scripts/make-pollination-leaves.mjs
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const out = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'apps/web/public/models/plant-pollination');
const SIDE = 512;
let seed = 11;
const chance = () => { seed = (seed * 16807) % 2147483647; return (seed % 10000) / 10000; };
const shade = light => `rgb(${Math.round(255 * Math.min(1, Math.max(0, light)))},255,0)`;

/** One leaf from its stalk at 0,0 along +x. `tooth` cuts small teeth into the edge. */
function leaf({ x, y, turn, long, wide, light, tooth = 0, widest = 0.42 }) {
  const steps = 26;
  const half = t => wide * Math.sin(Math.PI * t ** (Math.log(0.5) / Math.log(widest))) ** 0.9 * (1 + tooth * (((t * 11) % 1) - 0.5));
  const bend = t => long * 0.07 * Math.sin(Math.PI * t);
  const side = s => Array.from({ length: steps + 1 }, (_, i) => { const t = i / steps; return `${(t * long).toFixed(1)},${(bend(t) + s * half(t)).toFixed(1)}`; });
  const middle = Array.from({ length: steps + 1 }, (_, i) => `${((i / steps) * long).toFixed(1)},${bend(i / steps).toFixed(1)}`);
  const veins = [];
  for (let t = 0.14; t < 0.86; t += 0.12) for (const s of [-1, 1]) veins.push(`M${t * long} ${bend(t)} Q${(t + 0.1) * long} ${bend(t) + s * half(t + 0.08) * 0.5} ${(t + 0.16) * long} ${bend(t + 0.16) + s * half(Math.min(1, t + 0.16)) * 0.86}`);
  return `<g transform="translate(${x} ${y}) rotate(${turn})">
    <polygon points="${[...side(-1), ...side(1).reverse()].join(' ')}" fill="${shade(light - 0.3)}" stroke="${shade(light - 0.34)}" stroke-width="2.5"/>
    <polygon points="${[...side(-0.93), ...[...middle].reverse()].join(' ')}" fill="${shade(light + 0.07)}"/>
    <polygon points="${[...side(0.93), ...[...middle].reverse()].join(' ')}" fill="${shade(light - 0.08)}"/>
    <path d="${veins.join(' ')}" fill="none" stroke="${shade(light + 0.17)}" stroke-width="${wide * 0.045 + 0.5}"/>
    <polyline points="${middle.join(' ')}" fill="none" stroke="${shade(light + 0.3)}" stroke-width="${wide * 0.09 + 0.8}"/></g>`;
}
const twig = (points, wide) => `<path d="${points}" fill="none" stroke="${shade(0.3)}" stroke-width="${wide}" stroke-linecap="round"/>`;
/** Narrow leaves along some uneven twigs, as on a mango or a neem tree, with sky between them: dark ones behind, light ones in front. */
function tree() {
  const [behind, front] = [[], []];
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * Math.PI * 2 + 0.5 * chance();
    const r = 95 + 75 * chance();
    const at = t => [256 + Math.cos(a + 0.25 * t) * r * t, 256 + Math.sin(a + 0.25 * t) * r * t];
    behind.push(twig(`M256 256 L${at(1).join(' ')}`, 5));
    for (let k = 0; k < 7; k += 1) {
      const t = 0.3 + k * 0.117;
      const [x, y] = at(t);
      const turn = ((a + (k === 6 ? 0 : (k % 2 ? 1 : -1) * (0.95 - 0.35 * t)) + 0.4 * (chance() - 0.5)) * 180) / Math.PI;
      (k % 3 === 0 ? behind : front).push(leaf({ x, y, turn, long: 66 + 26 * chance(), wide: 12 + 4 * chance(), light: (k % 3 === 0 ? 0.32 : 0.48) + 0.22 * chance(), widest: 0.4 }));
    }
  }
  return [...behind, ...front].join('');
}
/** Broad toothed leaves one after the other along a stem, as on a hibiscus. The stem comes in from the left. */
function bush() {
  const parts = [twig('M6 262 Q200 250 400 258', 7)];
  const at = [[50, -1], [95, 1], [150, -1], [205, 1], [262, -1], [312, 1], [350, -1], [372, 1], [388, 0]];
  at.forEach(([x, side], i) => parts.push(leaf({ x, y: 258, turn: side * (58 - i * 3) + (chance() - 0.5) * 16, long: (side ? 190 - i * 8 : 118) , wide: side ? 58 - i * 2.5 : 36, light: 0.42 + 0.03 * i + 0.1 * chance(), tooth: 0.11, widest: 0.38 })));
  return parts.join('');
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIDE * 2}" height="${SIDE}"><rect width="100%" height="100%" fill="#000"/>
  <svg width="${SIDE}" height="${SIDE}">${tree()}</svg><svg x="${SIDE}" width="${SIDE}" height="${SIDE}">${bush()}</svg></svg>`;
const name = 'leaf-sprays.webp';
const bytes = await sharp(Buffer.from(svg)).webp({ quality: 88, smartSubsample: true }).toBuffer();
await writeFile(join(out, name), bytes);
const list = join(out, 'SOURCES.json');
const entry = { file: name, source: 'scripts/make-pollination-leaves.mjs', author: 'XR School project', license: 'XR-School-original', modifications: 'Painted from sums; no photographs', bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
const entries = JSON.parse(await readFile(list, 'utf8')).filter(({ file }) => file !== name);
await writeFile(list, `${JSON.stringify([...entries, entry].sort((a, b) => a.file.localeCompare(b.file)), null, 2)}\n`);
console.log(name, bytes.length);
