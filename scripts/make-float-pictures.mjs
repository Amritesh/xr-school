#!/usr/bin/env node
// Turns the pictures of light from scripts/blender/build-float-kit.sh into small files for the app, and records where they come from.
import { createHash } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const from = process.argv[2] ?? 'tmp/float-kit';
const to = 'apps/web/public/models/float-or-sink';
const FILES = [
  ['near', 'near/near.png', 1, 84], ['near-small', 'near/near.png', 0.5, 82], ['ground', 'ground/ground.png', 1, 76], ['far', 'far/far.png', 1, 80], ['far-small', 'far/far.png', 0.5, 80],
  ['things', 'things/things.png', 1, 86], ['things-bumps', 'things/things-bumps.png', 0.5, 90],
];
const register = JSON.parse(readFileSync(join(to, 'SOURCES.json'), 'utf8')).filter(({ file }) => file.endsWith('.glb'));
for (const [name, source, scale, quality] of FILES) {
  const picture = sharp(join(from, source), { limitInputPixels: false }).removeAlpha();
  const { width, height } = await picture.metadata();
  const file = `${name}.webp`;
  await picture.resize(Math.round(width * scale), Math.round(height * scale)).webp({ quality, smartSubsample: true }).toFile(join(to, file));
  const bytes = readFileSync(join(to, file));
  register.push({
    file, source: 'scripts/blender/export_float_kit.py', author: 'XR School project', license: 'XR-School-original',
    modifications: 'Pictures of our own Blender scene; no photographs', bytes: statSync(join(to, file)).size, sha256: createHash('sha256').update(bytes).digest('hex'),
  });
  console.log(file, Math.round(bytes.length / 1024), 'KB');
}
register.sort((a, b) => a.file.localeCompare(b.file));
writeFileSync(join(to, 'SOURCES.json'), `${JSON.stringify(register, null, 2)}\n`);
