import * as THREE from 'three';

type Pen = CanvasRenderingContext2D;
/** Draws on a texture, or gives null where there is no page to draw on, as in the unit tests. */
export function painted(wide: number, tall: number, draw: (pen: Pen) => void): THREE.Texture | null {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  const pen = canvas?.getContext('2d');
  if (!canvas || !pen) return null;
  [canvas.width, canvas.height] = [wide, tall];
  draw(pen);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

const [INK, SUN, BLUE, SKIN, RED, GREEN] = ['#10172E', '#FFC300', '#3D57C8', '#E9A36B', '#D8342B', '#1FA84A'];
const box = (pen: Pen, colour: string, x: number, y: number, w: number, h: number, r = 8) => { pen.fillStyle = colour; pen.beginPath(); pen.roundRect(x, y, w, h, r); pen.fill(); };
const dot = (pen: Pen, colour: string, x: number, y: number, r: number) => { pen.fillStyle = colour; pen.beginPath(); pen.arc(x, y, r, 0, Math.PI * 2); pen.fill(); };
const shape = (pen: Pen, colour: string, ...points: readonly (readonly [number, number])[]) => { pen.fillStyle = colour; pen.beginPath(); for (const [x, y] of points) pen.lineTo(x, y); pen.fill(); };
const screen = (pen: Pen, x: number, glow: string) => { box(pen, INK, x, 60, 120, 90); box(pen, glow, x + 9, 69, 102, 72, 3); box(pen, INK, x + 48, 150, 24, 26, 2); box(pen, INK, x + 24, 172, 72, 12, 4); };

/** Simple pictures of four habits, readable without words. */
const HABITS: Record<string, (pen: Pen) => void> = {
  lamp(pen) {
    shape(pen, '#FFE98A', [92, 82], [152, 82], [236, 196], [40, 196]);
    box(pen, BLUE, 26, 206, 74, 12, 5); box(pen, BLUE, 56, 62, 10, 148, 4); box(pen, BLUE, 56, 56, 70, 10, 4); shape(pen, BLUE, [104, 50], [140, 50], [164, 86], [80, 86]);
    shape(pen, RED, [104, 176], [168, 190], [168, 222], [104, 208]); shape(pen, RED, [232, 176], [168, 190], [168, 222], [232, 208]);
    shape(pen, '#FFFFFF', [112, 170], [168, 184], [168, 212], [112, 198]); shape(pen, '#FFFFFF', [224, 170], [168, 184], [168, 212], [224, 198]);
  },
  close(pen) {
    screen(pen, 122, '#7CE7FF');
    dot(pen, SKIN, 78, 104, 52); dot(pen, INK, 60, 70, 34); dot(pen, SKIN, 86, 104, 42); dot(pen, SKIN, 130, 112, 10); dot(pen, INK, 108, 96, 7); box(pen, BLUE, 34, 160, 76, 66, 20);
  },
  sun(pen) {
    for (let i = 0; i < 12; i += 1) { pen.save(); pen.translate(174, 82); pen.rotate((i * Math.PI) / 6); box(pen, '#FF8A1A', 50, -5, 22, 10, 5); pen.restore(); }
    dot(pen, SUN, 174, 82, 42);
    pen.fillStyle = '#FFFFFF'; pen.strokeStyle = INK; pen.lineWidth = 8; pen.beginPath(); pen.moveTo(18, 184); pen.quadraticCurveTo(74, 128, 130, 184); pen.quadraticCurveTo(74, 236, 18, 184); pen.fill(); pen.stroke();
    dot(pen, BLUE, 80, 180, 22); dot(pen, INK, 84, 176, 11);
  },
  rest(pen) {
    screen(pen, 18, '#46506E');
    dot(pen, GREEN, 196, 78, 38); dot(pen, GREEN, 172, 104, 28); dot(pen, GREEN, 220, 104, 28); box(pen, '#8A4B22', 189, 118, 14, 50, 3);
    dot(pen, SUN, 128, 40, 18); dot(pen, SKIN, 168, 158, 15); box(pen, RED, 153, 174, 30, 40, 10); box(pen, INK, 155, 208, 9, 28, 4); box(pen, INK, 172, 208, 9, 28, 4); box(pen, SKIN, 134, 164, 26, 8, 4); box(pen, SKIN, 176, 164, 26, 8, 4);
  },
};
/** A habit's picture, or one big letter. */
export const faceOf = (face: string) => painted(256, 256, pen => {
  pen.fillStyle = '#FBF8F0';
  pen.fillRect(0, 0, 256, 256);
  if (HABITS[face]) { HABITS[face]!(pen); return; }
  pen.fillStyle = INK;
  pen.font = '900 220px Nunito, "Trebuchet MS", sans-serif';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillText(face, 128, 140);
});

/** A half-circle protractor of clear plastic, with 0 at the normal, because angles of light are measured from there. */
export const PROTRACTOR = { wide: 0.5, tall: 0.262, radius: 0.232 } as const;
export const protractorFace = () => painted(1536, 805, pen => {
  const k = 1536 / PROTRACTOR.wide;
  const r = PROTRACTOR.radius * k;
  pen.translate(768, 803);
  pen.fillStyle = 'rgba(205, 226, 255, .2)';
  pen.strokeStyle = '#DDE8FF';
  pen.lineWidth = 6;
  pen.beginPath(); pen.arc(0, 0, r, Math.PI, 0); pen.closePath(); pen.fill(); pen.stroke();
  pen.fillStyle = '#FFFFFF';
  pen.font = '900 50px Nunito, "Trebuchet MS", sans-serif';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  for (let degrees = -90; degrees <= 90; degrees += 5) {
    const a = (degrees * Math.PI) / 180;
    const big = degrees % 10 === 0;
    pen.lineWidth = big ? 6 : 4;
    pen.beginPath(); pen.moveTo(Math.sin(a) * r, -Math.cos(a) * r); pen.lineTo(Math.sin(a) * (r - (big ? 44 : 26)), -Math.cos(a) * (r - (big ? 44 : 26))); pen.stroke();
    if (big && Math.abs(degrees) < 90) { pen.save(); pen.translate(Math.sin(a) * (r - 78), -Math.cos(a) * (r - 78)); pen.rotate(a); pen.fillText(String(Math.abs(degrees)), 0, 0); pen.restore(); }
  }
  pen.setLineDash([26, 18]);
  pen.lineWidth = 9;
  pen.strokeStyle = '#FFFFFF';
  pen.beginPath(); pen.moveTo(0, -8); pen.lineTo(0, -(r - 116)); pen.stroke();
});
