import * as THREE from 'three';
import type { LightStage } from '../lightLesson';
import { BRAILLE, COLOURS } from './setups';

type Pen = CanvasRenderingContext2D;
type P = readonly [number, number];
const [WHITE, LIGHT] = ['#F6F1E6', '#FFD23F'];
const lines = (pen: Pen, colour: string, ...paths: readonly (readonly P[])[]) => {
  pen.strokeStyle = colour;
  for (const path of paths) {
    pen.beginPath();
    path.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)));
    pen.stroke();
  }
};
/** A line of light with an arrow head at its end. */
const ray = (pen: Pen, ...points: readonly P[]) => {
  lines(pen, LIGHT, points);
  const [[ax, ay], [bx, by]] = points.slice(-2) as [P, P];
  const angle = Math.atan2(by - ay, bx - ax);
  lines(pen, LIGHT, [0.45, -0.45].map(turn => [bx - Math.cos(angle + turn) * 20, by - Math.sin(angle + turn) * 20] as P).flatMap((tip, i) => (i ? [tip] : [tip, [bx, by] as P])));
};
const box = (x: number, y: number, w: number, h: number): P[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
const tree = (x: number, y: number, h: number): P[] => [[x, y], [x, y - h * 0.3], [x - h * 0.28, y - h * 0.3], [x, y - h], [x + h * 0.28, y - h * 0.3], [x, y - h * 0.3]];

/** One simple drawing for each rule, as on the boards in the owner's reference pictures. No words. */
const DRAWINGS: Partial<Record<LightStage, (pen: Pen) => void>> = {
  travel(pen) {
    lines(pen, WHITE, box(20, 100, 60, 40), ...[170, 260, 350].flatMap(x => [[[x, 40], [x, 105]], [[x, 135], [x, 200]]] as P[][]), [[470, 40], [470, 200]]);
    ray(pen, [84, 120], [462, 120]);
  },
  sheets(pen) {
    lines(pen, WHITE, box(80, 40, 16, 160), box(250, 40, 16, 160), box(420, 40, 16, 160));
    for (let y = 56; y < 200; y += 18) lines(pen, WHITE, [[250, y], [266, y - 12]], [[420, y], [436, y - 12]], [[420, y - 12], [436, y]]);
    ray(pen, [20, 120], [165, 120]);
    lines(pen, LIGHT, [[190, 120], [250, 120]]);
    for (const y of [50, 95, 145, 190]) ray(pen, [266, 120], [335, y]);
    ray(pen, [360, 120], [416, 120]);
  },
  shadow(pen) {
    lines(pen, WHITE, box(20, 105, 50, 30), [[210, 90], [210, 150]], [[470, 20], [470, 220]]);
    lines(pen, LIGHT, [[72, 120], [470, 34]], [[72, 120], [470, 206]]);
    pen.fillStyle = '#5B6794';
    pen.beginPath();
    for (const [x, y] of [[212, 91], [464, 36], [464, 204], [212, 149]] as P[]) pen.lineTo(x, y);
    pen.fill();
  },
  pinhole(pen) {
    lines(pen, WHITE, tree(70, 210, 180), [[250, 40], [250, 112]], [[250, 128], [250, 200]], [[250, 40], [450, 40], [450, 200], [250, 200]]);
    pen.save();
    pen.translate(0, 240);
    pen.scale(1, -1);
    lines(pen, WHITE, tree(425, 170, 100));
    pen.restore();
    ray(pen, [74, 32], [250, 120], [420, 168]);
    ray(pen, [74, 208], [250, 120], [420, 72]);
  },
  reflect(pen) {
    lines(pen, WHITE, [[110, 190], [410, 190]], ...Array.from({ length: 12 }, (_, i): P[] => [[122 + i * 25, 192], [108 + i * 25, 210]]));
    ray(pen, [90, 40], [260, 186]);
    ray(pen, [260, 186], [430, 40]);
  },
  law(pen) {
    lines(pen, WHITE, [[90, 200], [430, 200]]);
    pen.setLineDash([14, 12]);
    lines(pen, WHITE, [[260, 200], [260, 30]]);
    pen.setLineDash([]);
    ray(pen, [120, 40], [260, 196]);
    ray(pen, [260, 196], [400, 40]);
    for (const [from, to] of [[-2.3, -1.57], [-1.57, -0.84]] as const) { pen.strokeStyle = WHITE; pen.beginPath(); pen.arc(260, 200, 74, from, to); pen.stroke(); }
    pen.fillStyle = WHITE;
    pen.font = '900 40px Nunito, "Trebuchet MS", sans-serif';
    pen.fillText('i', 212, 112);
    pen.fillText('r', 292, 112);
  },
  surfaces(pen) {
    lines(pen, WHITE, [[20, 200], [230, 200]], Array.from({ length: 12 }, (_, i): P => [285 + i * 19, i % 2 ? 186 : 204]));
    for (const x of [0, 40, 80]) { lines(pen, LIGHT, [[20 + x, 90], [90 + x, 196]]); ray(pen, [90 + x, 196], [150 + x, 100]); }
    lines(pen, LIGHT, [[300, 80], [385, 186]]);
    for (const [x, y] of [[310, 140], [365, 70], [430, 70], [480, 140]] as P[]) ray(pen, [385, 186], [x, y]);
  },
  many(pen) {
    lines(pen, WHITE, [[60, 210], [130, 60], [200, 210]]);
    pen.fillStyle = LIGHT;
    for (const [x, y] of [[130, 170], [62, 110], [198, 110], [92, 44], [168, 44]] as P[]) { pen.beginPath(); pen.arc(x, y, 12, 0, 7); pen.fill(); }
    pen.strokeStyle = WHITE;
    pen.beginPath(); pen.arc(380, 122, 88, 0, 7); pen.stroke();
    COLOURS.forEach(({ tint }, n) => { for (let i = 0; i < 6; i += 1) { const a = (i * Math.PI) / 3 + n * 0.42; pen.fillStyle = tint; pen.beginPath(); pen.arc(380 + Math.cos(a) * (22 + n * 9), 122 + Math.sin(a) * (22 + n * 9), 8, 0, 7); pen.fill(); } });
  },
  colours(pen) {
    lines(pen, WHITE, [[210, 50], [290, 190], [130, 190], [210, 50]], [[470, 40], [470, 225]]);
    ray(pen, [20, 170], [168, 124]);
    COLOURS.forEach(({ tint }, i) => lines(pen, tint, [[250, 120], [464, 62 + i * 25]]));
  },
  eye(pen) {
    pen.strokeStyle = WHITE;
    pen.beginPath(); pen.arc(300, 120, 96, -2.75, 2.75); pen.stroke();
    pen.beginPath(); pen.arc(232, 120, 42, 1.95, 4.33); pen.stroke();
    pen.beginPath(); pen.ellipse(238, 120, 12, 32, 0, 0, 7); pen.stroke();
    lines(pen, WHITE, [[394, 108], [470, 116]], [[392, 134], [470, 138]], [[214, 66], [214, 102]], [[214, 138], [214, 174]]);
    lines(pen, LIGHT, [[30, 120], [200, 102], [238, 100], [392, 120]], [[30, 120], [200, 138], [238, 140], [392, 120]]);
  },
  care(pen) {
    pen.font = '900 62px Nunito, "Trebuchet MS", sans-serif';
    pen.textAlign = 'center';
    Object.entries(BRAILLE).forEach(([letter, dots], i) => {
      const x = 56 + i * 100;
      pen.fillStyle = WHITE;
      pen.fillText(letter, x, 66);
      for (let dot = 1; dot <= 6; dot += 1) {
        pen.beginPath();
        pen.arc(x + (dot > 3 ? 15 : -15), 104 + ((dot - 1) % 3) * 36, dots.includes(dot) ? 12 : 4, 0, 7);
        pen.fillStyle = dots.includes(dot) ? LIGHT : '#5B6794';
        pen.fill();
      }
    });
    pen.textAlign = 'start';
  },
};

/** A chalk drawing on the board behind a bench: blank until the child has found the rule. */
export function drawChalk() {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  if (canvas) [canvas.width, canvas.height] = [512, 240];
  const map = canvas ? new THREE.CanvasTexture(canvas) : null;
  if (map) map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map, transparent: true });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.234), material);
  let shown: LightStage | null = null;
  mesh.visible = false;
  return {
    mesh,
    show(stage: LightStage | null) {
      mesh.visible = Boolean(map && stage && DRAWINGS[stage]);
      if (stage === shown || !mesh.visible) return;
      shown = stage;
      const pen = canvas!.getContext('2d');
      if (!pen) return;
      pen.clearRect(0, 0, 512, 240);
      pen.lineWidth = 6;
      pen.lineCap = pen.lineJoin = 'round';
      DRAWINGS[stage!]!(pen);
      map!.needsUpdate = true;
    },
    dispose() { map?.dispose(); material.dispose(); mesh.geometry.dispose(); },
  };
}
