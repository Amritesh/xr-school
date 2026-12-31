#!/usr/bin/env node
// Paints the one shared picture for everything that is close to the child in Plant Pollination, and packs the close-up
// models. Run after build_pollination_garden.py --kit --closeups. Usage: node scripts/make-pollination-closeups.mjs
// Everything is made from sums, no photographs. Writes close-ups.webp, close-ups-bumps.webp, half-size copies and ground-grain.webp.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'apps/web/public/models/plant-pollination');
const SIZE = 2048;
const EDGE = 5;
/** Left, top, width, height, as shares of the picture. The same numbers are in scripts/blender/export_pollination_closeups.py. */
const ATLAS = { soil: [0, 0, 0.5, 0.5], leaf: [0, 0.5, 0.5, 0.5], pumpkin: [0.5, 0, 0.25, 0.5], petal: [0.75, 0, 0.25, 0.5], red: [0.5, 0.5, 0.25, 0.5], brick: [0.75, 0.5, 0.25, 0.125], white: [0.75, 0.75, 0.25, 0.25] };

const NOISE = `
  float hh(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float nn(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
    return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z); }
  vec3 h3(vec3 p){ return fract(sin(vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6))))*43758.5453); }
  vec2 ww(vec3 x){ vec3 i=floor(x), f=fract(x); vec2 b=vec2(9.,0.); for(int a=-1;a<=1;a++)for(int c=-1;c<=1;c++)for(int e=-1;e<=1;e++){ vec3 g=vec3(a,c,e), o=h3(i+g); float d=length(g+o-f); if(d<b.x) b=vec2(d,o.x); } return b; }
  float dots(vec3 p, float size, float few){ vec2 w=ww(p); return step(few, w.y) * smoothstep(size, size*.35, w.x); }
  float ff(vec3 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*nn(p); p=p*2.07+9.1; a*=.5; } return s; }`;
/** p is the place on the thing in metres, c its colour, vv where it is on its part of the picture. `tint` and `deep` give each its strength. */
const RECIPES = {
  leaf: {
    at: [[-0.21, 0, -0.21], [0.42, 0, 0], [0, 0, 0.42]], tint: [1.12, 1.25, 0.5], deep: 1,
    helpers: `float vein(vec3 p){ float a = atan(p.z, p.x), r = length(p.xz), d = 9.; for (int k=-2;k<=2;k++){ float e = abs(mod(a - float(k)*1.05 + 3.14159, 6.28318) - 3.14159); d = min(d, e); }
        float w = d * r, main1 = exp(-pow(w / (.0014 + .0012*(1.-r/.17)), 2.)), side = pow(max(0., cos((r - w*.85) * 330.)), 24.) * smoothstep(.001,.006,w) * (1.-smoothstep(.035,.06,w)); return max(main1, side * .55); }
      float net(vec3 p){ vec3 q = p * 420.; return nn(q)*.65 + nn(q*1.9+4.)*.35; }`,
    height: '-.0016*vein(p) + .0011*net(p) + .0012*ff(p*60.)',
    paint: 'float v = vein(p); c = mix(vec3(.035,.115,.022), vec3(.10,.235,.035), .47+.45*ff(p*38.+4.)); c = mix(c, vec3(.36,.47,.16), v*.62); c = mix(c, vec3(.42,.36,.06), .18 * smoothstep(.09,.17,length(p.xz)) * smoothstep(.45,.65,ff(p*55.))); c *= .82 + .36*net(p);',
  },
  pumpkin: {
    model: 'Paint_Pumpkin', tint: [1, 1, 1], deep: 1, height: '.0016*ff(p*42.) + .0005*ff(p*260.) - .0010*dots(p*70., .22, .86)',
    paint: `float s = ff(p*24.), rib = smoothstep(.20,.42,c.g); c = mix(vec3(.62,.105,.003), vec3(1.0,.30,.012), rib*.75 + .45*(s-.4)); c = mix(c, vec3(1.0,.50,.12), .55*dots(p*150., .30, .55)); c = mix(c, vec3(.95,.42,.07), .35*dots(p*70., .5, .7));
      c = mix(c, vec3(.36,.30,.04), smoothstep(.75,1.,p.y/.26) * smoothstep(.35,.62,s)*.5); c = mix(c, vec3(.17,.09,.045), smoothstep(.075,.0,p.y)*smoothstep(.3,.6,ff(p*40.))*.8);`,
  },
  petal: {
    model: 'Paint_Petal', tint: [1.25, 1.05, 0.45], deep: 0.45, helpers: 'float pv(vec3 p){ float a = atan(p.z,p.x); return pow(.5+.5*cos(a*55. + 1.4*nn(p*60.)), 7.); }',
    height: '.0006*pv(p)*smoothstep(.01,.03,length(p.xz)) + .0005*ff(p*170.)',
    paint: 'float q = length(p.xz); c = mix(vec3(.80,.24,.004), vec3(.95,.53,.018), smoothstep(.012,.06,q)); c = mix(c, vec3(.62,.30,.01), pv(p)*.42*(1.-smoothstep(.05,.085,q))); c *= .88+.24*ff(p*90.);',
  },
  red: {
    model: 'Paint_Red', tint: [1, 0.3, 0.32], deep: 0.28,
    helpers: 'float sv(vec2 u){ float s = abs(u.y*2.-1.); return pow(.5+.5*cos(s*27. + 2.*sin(u.x*5.) ), 9.) * smoothstep(.04,.25,u.x); } float fv(vec2 u, vec3 p){ return pow(.5+.5*cos((u.y*2.-1.)*95. + u.x*16.*sign(u.y-.5) + 2.*nn(p*300.)), 6.); }',
    height: '-.00022*sv(vv) - .00007*fv(vv,p) + .00016*ff(p*420.)',
    paint: 'float a = sv(vv), b = fv(vv,p), e = smoothstep(.34,.06,vv.x); c = mix(vec3(.80,.012,.028), vec3(.95,.060,.060), smoothstep(.45,1.,vv.x)*.8); c = mix(c, vec3(.16,.002,.020), e); c = mix(c, vec3(.42,.004,.022), .55*a*(1.-smoothstep(.75,1.,vv.x))); c *= .86 + .22*ff(p*700.) - .10*b;',
  },
  soil: {
    at: [[0.5, 0.11, -4.6], [2.8, 0, 0], [0, 0, 2.2]], tint: [1.15, 0.86, 0.62], deep: 1,
    helpers: 'float lumps(vec3 p){ vec3 q = p + .012*vec3(nn(p*30.),nn(p*30.+5.),nn(p*30.+9.)); float a = ww(q*26.).x, b = ww(q*70.).x; return .024*ff(p*11.) + .013*(1.-a*a) + .006*(1.-b*b) + .0022*ff(p*260.); }', height: 'lumps(p)',
    paint: 'float h = lumps(p), b = ww(p*70.).y; c = mix(vec3(.040,.019,.009), vec3(.175,.090,.045), smoothstep(.014,.034,h)); c *= .75+.5*b; c *= mix(1.1,.66,smoothstep(.42,.66,ff(p*3.1+5.)));',
  },
  brick: {
    at: [[-0.11, 0.02, -0.05], [0.225, 0, 0], [0, 0, 0.105]], tint: [0.95, 0.86, 0.8], deep: 1, height: '.0026*ff(p*60.) + .0010*ff(p*330.) - .0050*dots(p*46.+3., .34, .66) - .0022*dots(p*130.+5., .36, .5)',
    paint: 'float a = ff(p*34.+7.); c = mix(vec3(.27,.060,.030), vec3(.50,.150,.070), .35+.6*(a-.25)); c *= .82+.4*ff(p*170.); c = mix(c, vec3(.56,.44,.34), .45*smoothstep(.56,.80,ff(p*13.+3.)));',
  },
};
const GRAIN = 'float a = ff(p*7.), b = ff(p*26.), d = nn(p*vec3(60.,1.,24.)); float e = smoothstep(.30,.62,a), k = smoothstep(.34,.60,b); vec2 st = ww(vec3(p.x*30.,0.,p.z*30.)); c = vec3(clamp(.10 + .42*e*k + .30*k*d + .22*step(.8,st.y)*smoothstep(.4,.2,st.x), 0., 1.));';

const TYPES = { js: 'text/javascript', html: 'text/html', glb: 'model/gltf-binary' };
const page = `<!doctype html><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
<script type="module">import * as THREE from 'three'; import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'; window.THREE = THREE; window.models = (await new GLTFLoader().loadAsync('/tmp/pollination-kit/close-ups-paint.glb')).scene; document.title = 'ready';</script>`;
const browser = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const tab = await browser.newPage();
tab.on('console', message => { if (message.type() === 'error') console.error(message.text()); });
tab.on('pageerror', error => console.error(String(error)));
await tab.route('http://paint.test/**', async route => {
  const file = decodeURIComponent(new URL(route.request().url()).pathname).slice(1);
  try { await route.fulfill(file === '' ? { body: page, contentType: 'text/html' } : { body: await readFile(join(root, file)), contentType: TYPES[file.split('.').pop()] ?? 'application/octet-stream' }); } catch { await route.fulfill({ status: 404, body: '' }); }
});
await tab.goto('http://paint.test/');
await tab.waitForFunction(() => document.title === 'ready', null, { timeout: 60_000 });

/** One picture: `parts` is [recipe, box] and the shapes are drawn flat, each at its own place. */
const draw = (mode, size, parts) => tab.evaluate(async ({ mode, size, parts, NOISE, EDGE }) => {
  const { THREE } = window;
  window.renderer ??= new THREE.WebGLRenderer();
  const { renderer } = window;
  const target = new THREE.WebGLRenderTarget(size, size, { colorSpace: mode === 'colour' ? THREE.SRGBColorSpace : THREE.NoColorSpace });
  renderer.setRenderTarget(target);
  renderer.setClearColor(mode === 'colour' ? new THREE.Color(1, 1, 1) : new THREE.Color().setRGB(0.5, 0.5, 1), 1);
  renderer.clear();
  renderer.autoClear = false;
  for (const [recipe, box] of parts) {
    const inner = [box[0] + EDGE / size, box[1] + EDGE / size, box[2] - (2 * EDGE) / size, box[3] - (2 * EDGE) / size];
    let geometry;
    if (recipe.model) geometry = window.models.getObjectByName(recipe.model).geometry;
    else {
      const [from, right, down] = recipe.at;
      const corners = [[0, 0], [1, 0], [0, 1], [1, 1]];
      geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap(([u, v]) => from.map((x, i) => x + right[i] * u + down[i] * v)), 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(corners.flatMap(([u, v]) => [inner[0] + u * inner[2], inner[1] + v * inner[3]]), 2));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array(16).fill(1), 4));
      geometry.setIndex([0, 1, 2, 2, 1, 3]);
    }
    const material = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, depthTest: false, uniforms: { inner: { value: new THREE.Vector4(...inner) }, tint: { value: new THREE.Vector3(...recipe.tint) } },
      vertexShader: 'attribute vec4 color; varying vec3 vP; varying vec3 vC; varying vec2 vU; void main(){ vP = position; vC = color.rgb; vU = uv; gl_Position = vec4(uv*2.-1., 0., 1.); }',
      fragmentShader: `varying vec3 vP; varying vec3 vC; varying vec2 vU; uniform vec4 inner; uniform vec3 tint; ${NOISE}${recipe.helpers ?? ''}
        void main(){ vec3 p = vP, c = vC; vec2 vv = (vU - inner.xy) / inner.zw; float bump = ${recipe.height ?? '0.'};
          ${mode === 'colour' ? `${recipe.paint} gl_FragColor = linearToOutputTexel(vec4(clamp(c*tint,0.,1.),1.));`
    : `vec2 s = vec2(dFdx(bump)/max(length(dFdx(vP)),1e-6), dFdy(bump)/max(length(dFdy(vP)),1e-6)); vec3 n = normalize(vec3(-clamp(s,-1.6,1.6),1.)); gl_FragColor = vec4(normalize(vec3(n.xy*float(${recipe.deep}), n.z))*.5+.5, 1.);`} }`,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    renderer.render(new THREE.Scene().add(mesh), new THREE.Camera());
  }
  renderer.autoClear = true;
  const pixels = new Uint8Array(size * size * 4);
  renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
  target.dispose();
  let text = '';
  for (let i = 0; i < pixels.length; i += 32768) text += String.fromCharCode(...pixels.subarray(i, i + 32768));
  return btoa(text);
}, { mode, size, parts, NOISE, EDGE }).then(text => Buffer.from(text, 'base64'));

/** Every part runs on over its own edge, so small copies of the picture do not mix the parts. */
function runOn(pixels) {
  for (const [name, box] of Object.entries(ATLAS)) {
    if (name === 'white') continue;
    const [x0, y0, w, h] = box.map(share => Math.round(share * SIZE));
    const hold = (value, low, size) => Math.min(Math.max(value, low + EDGE + 1), low + size - EDGE - 2);
    for (let y = y0; y < y0 + h; y += 1) for (let x = x0; x < x0 + w; x += 1) {
      const [fromX, fromY] = [hold(x, x0, w), hold(y, y0, h)];
      if (fromX !== x || fromY !== y) pixels.copyWithin((y * SIZE + x) * 4, (fromY * SIZE + fromX) * 4, (fromY * SIZE + fromX) * 4 + 4);
    }
  }
  return pixels;
}
const parts = Object.entries(RECIPES).map(([name, recipe]) => [recipe, ATLAS[name]]);
const files = [];
async function save(file, pixels, size, to, quality) {
  await sharp(pixels, { raw: { width: size, height: size, channels: 4 } }).removeAlpha().resize(to, to).webp({ quality, smartSubsample: true }).toFile(join(out, file));
  files.push(file);
}
const colour = runOn(await draw('colour', SIZE, parts));
const bumps = runOn(await draw('bumps', SIZE, parts));
await save('close-ups.webp', colour, SIZE, 2048, 82);
await save('close-ups-bumps.webp', bumps, SIZE, 1024, 88);
await save('close-ups-small.webp', colour, SIZE, 1024, 80);
await save('ground-grain.webp', await draw('colour', 512, [[{ at: [[0, 0, 0], [1, 0, 0], [0, 0, 1]], tint: [1, 1, 1], paint: GRAIN }, [-EDGE / 512, -EDGE / 512, 1 + (2 * EDGE) / 512, 1 + (2 * EDGE) / 512]]]), 512, 512, 80);
await browser.close();

const packed = spawnSync('node', ['scripts/optimize-model.mjs', 'tmp/pollination-kit/close-ups.glb', 'close-ups', '--group', 'plant-pollination', '--source', '"scripts/blender/export_pollination_closeups.py"',
  '--author', '"XR School project"', '--license', 'XR-School-original', '--modifications', '"Original procedural close-up models; meshopt compression"'], { cwd: root, shell: true, stdio: 'inherit' });
if (packed.status !== 0) process.exit(packed.status ?? 1);
const register = join(out, 'SOURCES.json');
const sources = JSON.parse(await readFile(register, 'utf8'));
for (const file of files) {
  const bytes = await readFile(join(out, file));
  const entry = { file, source: 'scripts/make-pollination-closeups.mjs', author: 'XR School project', license: 'XR-School-original', modifications: 'Painted from sums; no photographs', bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  const at = sources.findIndex(one => one.file === file);
  if (at < 0) sources.push(entry); else sources[at] = entry;
  console.log(file, `${Math.round((await stat(join(out, file))).size / 1024)} KB`);
}
await writeFile(register, `${JSON.stringify(sources, null, 2)}\n`);
