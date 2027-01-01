import * as THREE from 'three';
import { GLOW, hasRecord, leadOf, popShown, readingMs, unitOf, type Lead, type LessonLayout } from '../lesson-layout/lessonLayout';
import { drawFittedText } from './screenSafeTextPanel';

/**
 * The shared lesson layout in a headset: two see-through boards that stand in the world, left and right of the work and
 * turned to the child. Left is what to do; right is your turn. Over the work, the short pop-up. Three draw calls.
 * What the child holds or reaches for passes in front of them.
 */
const [W, H] = [900, 1080];
const [WIDTH, HEIGHT] = [0.66, 0.792];
const TINTS = { outdoors: '12, 58, 54', classroom: '44, 26, 88', space: '8, 20, 54' } as const;
const INK = { text: '#F6FFF2', night: '#160A33', yellow: '#FFC300', purple: '#7A2CFF', line: 'rgba(255, 255, 255, 0.4)', soft: 'rgba(255, 255, 255, 0.08)' } as const;
const TONES = { good: ['rgba(15, 74, 53, 0.9)', '#A6FFCF', '✓ '], bad: ['rgba(90, 18, 48, 0.9)', '#FFD0D4', '✕ '], info: ['rgba(0, 0, 0, 0.28)', '#F6FFF2', ''] } as const;

/** These wait for the child to answer Yes before they do anything. */
export type Asking = 'restart' | 'exit' | null;
interface Area { readonly id: string; readonly x: number; readonly y: number; readonly w: number; readonly h: number }
type Pen = CanvasRenderingContext2D;
export interface BoardPlace {
  /** Degrees to the left and to the right of the way the child faces. */
  readonly left: number; readonly right: number;
  readonly far: number;
  /** Metres above the eyes. */
  readonly up?: number;
  /** The pop-up over the work: degrees up from the eyes, and to the right. */
  readonly note?: { readonly up: number; readonly aside?: number; readonly far?: number; /** Degrees higher for the lowest eyes. */ readonly rise?: number };
}
/** Where the parts of a guided left board are: the task from the top, then the answers, what came of them, and how to go on. */
const TASK = { quiet: 470, answers: 404, result: 728, nav: 872, tools: 996 } as const;
type Rect = readonly [x: number, y: number, w: number, h: number];
/** The pop-up is a strip of its own. */
const NOTE_H = 210;
const NOTE_FAR = 1.5;

function createBoard(scene: THREE.Scene, name: string, tall = H) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [W, tall];
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, (HEIGHT * tall) / H), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
  mesh.name = name;
  mesh.renderOrder = 70;
  mesh.visible = false;
  scene.add(mesh);
  /** `from` and `to`: the part of the board there is glass on. */
  return { mesh, texture, pen: canvas.getContext('2d'), areas: [] as Area[], heading: 0, from: 0, to: tall };
}
type Board = ReturnType<typeof createBoard>;

export function createLessonBoards(scene: THREE.Scene) {
  const [left, right] = [createBoard(scene, 'board-what-to-do'), createBoard(scene, 'board-your-turn')];
  const boards = [left, right];
  const note = createBoard(scene, 'board-pop-up', NOTE_H);
  // What to do now can always be read: no light ray, arrow or thing in the hand crosses it.
  note.mesh.material.depthTest = false;
  note.mesh.renderOrder = 1000;
  let drawn = '';
  let over = '';
  let now: { layout: LessonLayout; asking: Asking } | null = null;
  let on = false;
  // ---- a guided lesson: what leads now has a bright edge that beats softly. One mesh, so one more draw call.
  const glow = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: INK.yellow, transparent: true, depthWrite: false }));
  glow.name = 'board-glow';
  glow.visible = false;
  glow.raycast = () => undefined;
  let lead: Lead | null = null;
  let glowing = '';
  /** When the words now shown came up, and when the child last did something: for reading time and for the beat. */
  let [wordsAt, actedAt] = [0, 0];
  let words = '';
  const caster = new THREE.Raycaster();

  const box = (pen: Pen, x: number, y: number, w: number, h: number, r: number, fill: string, edge?: string, wide = 4) => {
    pen.beginPath();
    pen.roundRect(x, y, w, h, r);
    pen.fillStyle = fill;
    pen.fill();
    if (edge) { pen.strokeStyle = edge; pen.lineWidth = wide; pen.stroke(); }
  };
  const text = (pen: Pen, words: string, y: number, height: number, big: number, { color = INK.text as string, weight = 800, lines = 3, x = 40, width = W - 80, align = 'left' as 'left' | 'center' | 'right', middle = false } = {}) =>
    drawFittedText(pen, words, { x, y, width, height, color, fontWeight: weight, maxFontSize: big, minFontSize: 30, maxLines: lines, align, verticalAlign: middle ? 'middle' : 'top' });
  /** Clears a board and lays its glass: a plain dark tint, since a live blur would cost too much on a headset. */
  function glass(board: Board, tint: LessonLayout['tint']): Pen | null {
    const { pen } = board;
    board.areas = [];
    if (!pen) return null;
    pen.clearRect(0, 0, W, H);
    box(pen, 3, 3, W - 6, H - 6, 48, `rgba(${TINTS[tint]}, 0.8)`, 'rgba(255, 255, 255, 0.45)');
    return pen;
  }
  function button(board: Board, pen: Pen, id: string, label: string, [x, y, w, h]: readonly [number, number, number, number], { on = true, fill = INK.soft as string, edge = INK.line as string, color = INK.text as string, note = '', big = 40, wide = 4, left: start = false } = {}) {
    const hot = on && over === id;
    if (on) board.areas.push({ id, x, y, w, h });
    box(pen, x, y, w, h, 24, hot ? INK.yellow : on ? fill : 'rgba(0, 0, 0, 0.12)', hot ? '#FFFFFF' : on ? edge : 'rgba(255, 255, 255, 0.18)', on ? wide : 4);
    const ink = hot ? INK.night : on ? color : 'rgba(246, 255, 242, 0.72)';
    // In a low button the amount stands beside the name, clear of the level under them.
    if (note && h < 100) {
      text(pen, label, y + 4, h - 20, big, { color: ink, weight: 900, lines: 1, x: x + 26, width: w * 0.42, middle: true });
      text(pen, note, y + 4, h - 20, 36, { color: ink, lines: 1, x: x + w * 0.46, width: w * 0.54 - 26, align: 'right', middle: true });
      return;
    }
    text(pen, label, y + 6, (note ? h * 0.56 : h - 12), big, { color: ink, weight: 900, lines: note ? 1 : 2, x: x + (start ? 26 : 10), width: w - (start ? 52 : 20), align: start ? 'left' : 'center', middle: true });
    if (note) text(pen, note, y + h * 0.56, h * 0.4, 34, { color: ink, lines: 1, x: x + 26, width: w - 52, middle: true });
  }

  /** The whole task on one board, in the order it is done: question, answers, what came of it, Go on. */
  function drawTask({ layout, asking }: NonNullable<typeof now>) {
    const { pen } = left;
    left.areas = [];
    if (!pen) return;
    pen.clearRect(0, 0, W, H);
    const { kind, settled, host, next } = layout;
    const byHand = kind === 'do' && (!layout.pressInVr || settled);
    // With the work in hand the board is only as tall as its question, and quieter than the pop-up.
    left.from = byHand ? TASK.quiet : 0;
    const quiet = lead === 'pop';
    box(pen, 3, left.from + 3, W - 6, H - left.from - 6, 48, quiet ? 'rgba(20, 34, 36, 0.74)' : `rgba(${TINTS[layout.tint]}, 0.88)`, quiet ? 'rgba(255, 255, 255, 0.28)' : 'rgba(255, 255, 255, 0.5)');
    const ask = layout.aim ?? layout.question;
    if (byHand) text(pen, ask, TASK.quiet + 34, settled && host.said ? 104 : 200, 52, { weight: 900, lines: 3, middle: true });
    else {
      text(pen, `${unitOf(layout)} ${layout.stop + 1} of ${layout.stops.length}  ·  ${kind === 'do' ? layout.chapter : layout.question}`, 26, 76, 36, { lines: 2, middle: true });
      const parts = layout.phases.length;
      const wide = (W - 80 - (parts - 1) * 10) / parts;
      layout.phases.forEach((_, i) => box(pen, 40 + i * (wide + 10), 112, wide, 12, 6, i < layout.phase ? INK.text : i === layout.phase ? INK.yellow : INK.line));
      // Without answers to pick, the words have their room as well.
      text(pen, kind === 'do' ? ask : layout.instruction, 142, (layout.choices.length > 0 && kind !== 'done' ? TASK.answers : TASK.result - 40) - 160, 54, { weight: 900, lines: 7, middle: kind === 'choice' });
      if (layout.beat && layout.beat.of > 1) {
        const long = (W - 80 - (layout.beat.of - 1) * 12) / layout.beat.of;
        for (let i = 0; i < layout.beat.of; i += 1) box(pen, 40 + i * (long + 12), TASK.result - 26, long, 14, 7, i <= layout.beat.now ? INK.yellow : INK.line);
      }
    }
    if (!byHand && !(kind === 'do' && settled)) {
      const { choices } = layout;
      // Four and more stand two by two.
      const across = choices.length > 3 ? 2 : 1;
      const [wide, tall] = [(W - 80 - (across - 1) * 14) / across, choices.length > 4 ? 92 : 94];
      const top = kind === 'done' ? TASK.result - tall - 24 : TASK.answers;
      choices.forEach(({ id, label, short, state, disabled }, i) => {
        const at: Rect = [40 + (i % across) * (wide + 14), top + Math.floor(i / across) * (tall + 12), wide, tall];
        const tone = state === 'good' || state === 'bad' ? TONES[state] : null;
        const say = (tone?.[2] ?? '') + (across > 1 ? short ?? label : label);
        if (disabled && state) {
          box(pen, ...at, 24, tone?.[0] ?? INK.soft, tone?.[1] ?? INK.yellow);
          text(pen, say, at[1] + 6, tall - 12, 42, { color: tone?.[1] ?? INK.text, weight: 900, lines: 2, x: at[0] + 26, width: wide - 52, middle: true });
        } else button(left, pen, id === 'again' ? 'again' : `answer:${id}`, say, at, { on: !disabled && !asking, left: true, big: 42, ...(tone && { fill: tone[0], edge: tone[1], color: tone[1] }) });
      });
    }
    if (host.said && (kind !== 'do' || settled || layout.pressInVr)) {
      const [fill, ink, mark] = TONES[host.tone];
      const top = byHand ? TASK.quiet + 146 : TASK.result;
      box(pen, 26, top, W - 52, TASK.nav - 16 - top, 28, fill, ink);
      text(pen, mark + host.words, top + 8, TASK.nav - 32 - top, 44, { color: ink, lines: 4, x: 54, width: W - 108, middle: true });
    }
    button(left, pen, 'nav:back', 'Back', [40, TASK.nav, 270, 108], { on: layout.back && !asking });
    if (next) button(left, pen, next.help ? 'nav:help' : 'nav:next', lead === 'next' ? `${next.label}  →` : next.label, [330, TASK.nav, 530, 108], { on: next.on && !asking, fill: next.help ? INK.yellow : INK.purple, edge: '#FFFFFF', color: next.help ? INK.night : '#FFFFFF', big: 48 });
    button(left, pen, 'nav:restart', 'Restart', [40, TASK.tools, 396, 66], { big: 34, wide: 2 });
    button(left, pen, 'nav:exit', 'Leave VR', [464, TASK.tools, 396, 66], { big: 34, wide: 2 });
  }
  /** What there is to look back at, on a board no taller than that. */
  function drawRecord({ layout }: NonNullable<typeof now>) {
    const { pen } = right;
    right.areas = [];
    if (!pen) return;
    pen.clearRect(0, 0, W, H);
    if (!hasRecord(layout)) return;
    const { notes, meter, markers } = layout;
    const row = 96;
    const high = 40 + (meter ? 100 : 0) + (notes ? 70 + notes.rows.length * row : 0) + markers.length * 60 + 20;
    right.from = Math.max(0, (H - high) / 2);
    right.to = right.from + high;
    box(pen, 3, right.from + 3, W - 6, high - 6, 48, 'rgba(20, 34, 36, 0.74)', 'rgba(255, 255, 255, 0.28)');
    let y = right.from + 32;
    if (meter) {
      text(pen, meter.label, y, 44, 34, { lines: 1, width: 420, middle: true });
      text(pen, meter.value, y, 44, 38, { weight: 900, lines: 1, x: 460, width: W - 500, align: 'right', middle: true });
      box(pen, 40, y + 52, W - 80, 18, 9, INK.line);
      let x = 40;
      for (const { share, colour } of meter.parts) { const long = Math.min(W - 40 - x, share * (W - 80)); if (long > 1) box(pen, x, y + 52, long, 18, Math.min(9, long / 2), colour); x += long; }
      y += 100;
    }
    if (notes) {
      text(pen, 'My notes', y, 54, 44, { weight: 900, lines: 1 });
      notes.columns?.forEach(({ name, colour }, i) => { box(pen, 560 + i * 160, y + 14, 22, 22, 11, colour); text(pen, name, y, 52, 36, { weight: 900, lines: 1, x: 592 + i * 160, width: 118 }); });
      y += 66;
      for (const { label, values } of notes.rows) {
        box(pen, 40, y, W - 80, 2, 1, INK.line);
        text(pen, label, y + 6, row - 10, 40, { lines: 2, width: notes.columns ? 500 : 370, middle: true });
        if (notes.columns && values.length > 0) values.forEach((value, i) => text(pen, value, y + 6, row - 10, 44, { weight: 900, lines: 1, x: 560 + i * 160, width: 150, middle: true }));
        else text(pen, values.join(', ') || 'Not yet', y + 6, row - 10, 40, { weight: values.length > 0 ? 900 : 700, lines: 2, x: notes.columns ? 560 : 426, width: W - (notes.columns ? 600 : 466), middle: true });
        y += row;
      }
    }
    for (const { colour, label } of markers) { box(pen, 48, y + 14, 28, 28, 14, colour); text(pen, label, y, 56, 36, { lines: 1, x: 112, width: W - 160, middle: true }); y += 60; }
  }
  /** Lays the bright edge round what leads now. */
  function placeGlow() {
    const { layout, asking } = now!;
    const board = lead === 'pop' ? note : left;
    const rect: Rect | null = !lead || asking ? null : lead === 'pop' ? [5, 5, W - 10, NOTE_H - 10] : lead === 'card' ? [3, left.from + 3, W - 6, H - left.from - 6] : [330, TASK.nav, 530, 108];
    const key = JSON.stringify([rect, lead, layout.guided]);
    if (key === glowing) return;
    glowing = key;
    glow.removeFromParent();
    if (!rect) return;
    const metres = WIDTH / W;
    const tall = lead === 'pop' ? NOTE_H : H;
    const [x, y, w, h] = [(rect[0] - W / 2) * metres, (tall / 2 - rect[1] - rect[3]) * metres, rect[2] * metres, rect[3] * metres];
    const round = (path: THREE.Path, out: number, r: number) => {
      const [a, b, c, d] = [x - out, y - out, x + w + out, y + h + out];
      path.moveTo(a + r, b).lineTo(c - r, b).quadraticCurveTo(c, b, c, b + r).lineTo(c, d - r).quadraticCurveTo(c, d, c - r, d).lineTo(a + r, d).quadraticCurveTo(a, d, a, d - r).lineTo(a, b + r).quadraticCurveTo(a, b, a + r, b);
    };
    const [edge, corner] = [14 * metres, (lead === 'next' ? 26 : 48) * metres];
    const shape = new THREE.Shape();
    round(shape, edge, corner + edge);
    const hole = new THREE.Path();
    round(hole, 0, corner);
    shape.holes.push(hole);
    glow.geometry.dispose();
    glow.geometry = new THREE.ShapeGeometry(shape, 6);
    glow.position.z = 0.001;
    glow.material.depthTest = board !== note;
    glow.renderOrder = board.mesh.renderOrder + 1;
    board.mesh.add(glow);
  }
  /** Which boards are there now: a guided lesson shows only those with something to say. */
  function showBoards() {
    const guided = now?.layout.guided === true;
    left.mesh.visible = on;
    right.mesh.visible = on && (!guided || (hasRecord(now!.layout) && !now!.asking));
    note.mesh.visible = on && (!guided || (popShown(now!.layout) && !now!.asking));
    glow.visible = on && guided;
  }
  function drawLeft({ layout, asking }: NonNullable<typeof now>) {
    left.from = 0;
    if (layout.guided && !asking) { drawTask({ layout, asking }); return; }
    const pen = glass(left, layout.tint);
    if (!pen) return;
    text(pen, `${layout.chapter}  ·  ${unitOf(layout)} ${layout.stop + 1} of ${layout.stops.length}`, 34, 44, 34, { lines: 1 });
    if (asking) {
      text(pen, asking === 'restart' ? `Start again from ${unitOf(layout)} 1?` : 'Leave VR?', 150, 130, 58, { weight: 900, lines: 2 });
      text(pen, asking === 'restart' ? 'Everything you have done will be cleared.' : 'Your place is kept. You can come back in from the page.', 300, 170, 44);
      button(left, pen, 'no', 'No, keep going', [40, 540, W - 80, 130], { fill: INK.purple, edge: '#FFFFFF', color: '#FFFFFF', big: 46 });
      button(left, pen, 'yes', asking === 'restart' ? 'Yes, start again' : 'Yes, leave VR', [40, 700, W - 80, 130], { big: 46 });
      return;
    }
    text(pen, layout.question, 88, 118, 50, { weight: 900, lines: 2 });
    const parts = layout.phases.length;
    const wide = (W - 80 - (parts - 1) * 10) / parts;
    layout.phases.forEach((_, i) => box(pen, 40 + i * (wide + 10), 218, wide, 12, 6, i < layout.phase ? INK.text : i === layout.phase ? INK.yellow : INK.line));
    if (parts > 0) text(pen, layout.phases[layout.phase] ? `${layout.phase + 1}. ${layout.phases[layout.phase]}` : 'Finished', 242, 46, 38, { weight: 900, lines: 1 });
    text(pen, layout.instruction, parts > 0 ? 300 : 230, parts > 0 ? 316 : 386, 50, { weight: 900, lines: 7 });
    const [fill, ink, mark] = TONES[layout.host.tone];
    box(pen, 26, 634, W - 52, 292, 28, fill, layout.host.said ? ink : undefined);
    // Pixi's face, small and flat.
    const oval = (x: number, y: number, rx: number, ry: number, colour: string, from = 0, to = Math.PI * 2) => { pen.fillStyle = colour; pen.beginPath(); pen.ellipse(x, y, rx, ry, 0, from, to); pen.fill(); };
    oval(78, 780, 34, 34, INK.yellow);
    oval(78, 768, 34, 24, INK.purple, Math.PI, Math.PI * 2);
    oval(78, 782, 27, 19, INK.night);
    for (const x of [67, 89]) oval(x, 780, 6, 9, '#FFFFFF');
    text(pen, mark + layout.host.words, 650, 260, 44, { color: ink, lines: 6, x: 128, width: W - 172, middle: true });
    button(left, pen, 'nav:restart', 'Restart', [40, 950, 396, 96], { big: 38 });
    button(left, pen, 'nav:exit', 'Leave VR', [464, 950, 396, 96], { big: 38 });
  }

  function drawRight({ layout, asking }: NonNullable<typeof now>) {
    [right.from, right.to] = [0, H];
    if (layout.guided) { drawRecord({ layout, asking }); return; }
    const pen = glass(right, layout.tint);
    if (!pen) return;
    text(pen, layout.turn, 36, 116, 52, { weight: 900, lines: 2, middle: true });
    let y = 172;
    if (layout.meter) {
      const { label, value, parts } = layout.meter;
      text(pen, label, y, 44, 34, { lines: 1, width: 420, middle: true });
      text(pen, value, y, 44, 38, { weight: 900, lines: 1, x: 460, width: W - 500, align: 'right', middle: true });
      box(pen, 40, y + 52, W - 80, 18, 9, INK.line);
      let x = 40;
      for (const { share, colour } of parts) { const long = Math.min(W - 40 - x, share * (W - 80)); if (long > 1) box(pen, x, y + 52, long, 18, Math.min(9, long / 2), colour); x += long; }
      y += 92;
    }
    if (layout.beat) {
      const wide = (W - 80 - (layout.beat.of - 1) * 12) / layout.beat.of;
      for (let i = 0; i < layout.beat.of; i += 1) box(pen, 40 + i * (wide + 12), y, wide, 14, 7, i <= layout.beat.now ? INK.yellow : INK.line);
      y += 44;
    }
    // By hand there is nothing to press here, so the notes have the room.
    if (layout.kind !== 'do' || layout.pressInVr) {
      // Six buttons are set closer than three.
      const tall = layout.choices.length > 4 ? 88 : 112;
      for (const { id, label, note, state, disabled, fill } of layout.choices) {
        const tone = state === 'good' || state === 'bad' ? TONES[state] : null;
        if (disabled && state) {
          box(pen, 40, y, W - 80, tall, 24, tone?.[0] ?? INK.soft, tone?.[1] ?? INK.yellow);
          text(pen, (tone?.[2] ?? '') + label, y + 6, tall - 12, 42, { color: tone?.[1] ?? INK.text, weight: 900, lines: 2, x: 66, width: W - 132, middle: true });
        } else button(right, pen, id === 'again' ? 'again' : `answer:${id}`, (tone?.[2] ?? '') + label, [40, y, W - 80, tall], { on: !disabled && !asking, note, left: true, big: 42, ...(state === 'held' && { fill: INK.yellow, edge: '#FFFFFF', color: INK.night }), ...(tone && { fill: tone[0], edge: tone[1], color: tone[1] }) });
        if (fill) box(pen, 52, y + tall - 12, Math.max(8, Math.min(1, fill) * (W - 104)), 8, 4, state === 'held' ? INK.night : INK.yellow);
        y += tall + 14;
      }
    }
    // With six buttons there may be no room for the notes; they are back in the next step.
    if (layout.notes && (832 - y) / layout.notes.rows.length >= 52) {
      const { columns, rows } = layout.notes;
      y += 14;
      text(pen, 'My notes', y, 48, 38, { weight: 900, lines: 1 });
      columns?.forEach(({ name, colour }, i) => { box(pen, 560 + i * 160, y + 12, 22, 22, 11, colour); text(pen, name, y, 48, 36, { weight: 900, lines: 1, x: 592 + i * 160, width: 118 }); });
      y += 54;
      const tall = Math.min(columns ? 96 : 88, (900 - y) / rows.length);
      for (const { label, values, detail } of rows) {
        box(pen, 40, y, W - 80, 2, 1, INK.line);
        if (columns) {
          text(pen, label, y + 6, detail ? tall * 0.5 : tall - 10, 36, { lines: 1, width: 500, middle: true });
          if (detail) text(pen, detail, y + tall * 0.52, tall * 0.42, 32, { lines: 1, width: 500, middle: true });
          if (values.length === 0) text(pen, 'Not yet', y + 6, tall - 10, 34, { lines: 1, x: 560, width: 300, middle: true });
          values.forEach((value, i) => text(pen, value, y + 6, tall - 10, 44, { weight: 900, lines: 1, x: 560 + i * 160, width: 150, middle: true }));
        } else {
          text(pen, label, y + 6, tall - 10, 36, { lines: 2, width: 390, middle: true });
          text(pen, values.join(', ') || 'Not yet', y + 6, tall - 10, 36, { weight: values.length > 0 ? 900 : 700, lines: 2, x: 446, width: W - 486, middle: true });
        }
        y += tall;
      }
    } else if (layout.kind === 'do' && !layout.notes && !layout.pressInVr) { text(pen, 'Your notes will show here.', y + 10, 60, 38, { lines: 1 }); y += 70; }
    // What the markers in the scene mean, where there is room below the rest.
    if (y + 40 + layout.markers.length * 54 < 920) {
      y += 26;
      for (const { shape, colour, label } of layout.markers) {
        pen.strokeStyle = colour;
        pen.lineWidth = shape === 'ray' ? 14 : 8;
        pen.lineCap = pen.lineJoin = 'round';
        pen.beginPath();
        if (shape === 'ring') pen.arc(64, y + 24, 17, 0, Math.PI * 2);
        else if (shape === 'ray') { pen.moveTo(44, y + 24); pen.lineTo(84, y + 24); }
        else { pen.moveTo(64, y + 4); pen.lineTo(64, y + 42); pen.moveTo(49, y + 28); pen.lineTo(64, y + 43); pen.lineTo(79, y + 28); }
        pen.stroke();
        text(pen, label, y, 48, 36, { lines: 1, x: 112, width: W - 160, middle: true });
        y += 54;
      }
    }
    button(right, pen, 'nav:back', 'Back', [40, 930, 270, 116], { on: layout.back && !asking });
    if (layout.next) {
      const { label, on, help } = layout.next;
      button(right, pen, help ? 'nav:help' : 'nav:next', label, [330, 930, 530, 116], { on: on && !asking, fill: help ? INK.yellow : INK.purple, edge: help ? '#FFFFFF' : INK.yellow, wide: 9, color: help ? INK.night : '#FFFFFF', big: 48 });
    }
  }
  function drawNote({ layout: { guide, tint }, asking }: NonNullable<typeof now>) {
    const { pen } = note;
    if (!pen) return;
    pen.clearRect(0, 0, W, NOTE_H);
    if (asking) return;
    const quiet = lead !== null && lead !== 'pop';
    box(pen, 5, 5, W - 10, NOTE_H - 10, 44, quiet ? 'rgba(20, 34, 36, 0.74)' : `rgba(${TINTS[tint]}, 0.86)`, quiet ? 'rgba(255, 255, 255, 0.28)' : INK.yellow, quiet ? 4 : 8);
    if (quiet) { text(pen, guide.now, 22, NOTE_H - 44, 56, { weight: 900, lines: 1, align: 'center', middle: true }); return; }
    text(pen, guide.now, 22, guide.how ? 92 : NOTE_H - 44, 64, { weight: 900, lines: 1, align: 'center', middle: true });
    if (guide.how) text(pen, guide.how, 122, 62, 44, { lines: 1, align: 'center', middle: true });
  }
  function draw() {
    if (!now) return;
    drawLeft(now);
    drawRight(now);
    drawNote(now);
    if (now.layout.guided) placeGlow();
    showBoards();
    for (const { texture } of [...boards, note]) texture.needsUpdate = true;
  }

  /** What this pointing line is on: how far away, and which button if any. */
  function hit(ray: THREE.Ray): { distance: number; button: string | null } | null {
    caster.ray.copy(ray);
    let best: { distance: number; button: string | null } | null = null;
    for (const { mesh, areas, from, to } of boards) {
      if (!mesh.visible) continue;
      const [found] = caster.intersectObject(mesh, false);
      if (!found?.uv || (best && best.distance < found.distance)) continue;
      const [x, y] = [found.uv.x * W, (1 - found.uv.y) * H];
      if (y < from || y > to) continue; // there is no glass here
      best = { distance: found.distance, button: areas.find(a => x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h)?.id ?? null };
    }
    return best;
  }

  return {
    hit,
    show(shown: boolean) { on = shown; showBoards(); },
    /** Which way each board stands, in degrees clockwise from north. */
    headings: () => boards.map(({ heading }) => heading),
    /** Call it every frame in a guided lesson, so that the glow can beat. `still` for reduced motion. */
    setContent(layout: LessonLayout, asking: Asking, still = false) {
      const time = performance.now();
      const saying = `${layout.step} ${layout.instruction} ${layout.guide.now}`;
      if (saying !== words) { words = saying; wordsAt = actedAt = time; }
      const leads = layout.guided ? leadOf(layout, time - wordsAt > readingMs(`${layout.step} ${layout.instruction}`)) : null;
      if (leads !== lead) actedAt = time;
      lead = leads;
      if (lead) {
        const since = (time - actedAt) / 1000;
        const long = GLOW.beat * GLOW.beats;
        // A few beats, then steady; the same again after a while with nothing done.
        const at = since < long ? since : (since - GLOW.idle) % (GLOW.idle + long);
        const beats = !still && at >= 0 && at < long;
        glow.material.opacity = beats ? 0.72 + 0.28 * Math.cos((at / GLOW.beat) * Math.PI * 2) : 1;
      }
      const key = JSON.stringify([layout, asking, lead]);
      if (key === drawn) return;
      drawn = key;
      now = { layout, asking };
      draw();
    },
    /** What leads now, for tests; null in a chapter that is not guided. */
    lead: () => (glow.visible && glow.parent ? lead : null),
    /** True when the pointer has come onto another button. */
    hover(id: string | null): boolean {
      if ((id ?? '') === over) return false;
      over = id ?? '';
      actedAt = performance.now();
      draw();
      return over !== '';
    },
    /** The middle of a button in the world, for tests. */
    buttonAt(id: string): THREE.Vector3 | null {
      for (const { mesh, areas } of boards) {
        const area = areas.find(a => a.id === id);
        if (!area) continue;
        mesh.updateWorldMatrix(true, false);
        return new THREE.Vector3(((area.x + area.w / 2) / W - 0.5) * WIDTH, (0.5 - (area.y + area.h / 2) / H) * HEIGHT, 0).applyMatrix4(mesh.matrixWorld);
      }
      return null;
    },
    /** Stands the boards on both sides of the work, square to the child. */
    place(eye: THREE.Vector3, facing: number, { left: toLeft, right: toRight, far, up = -0.08, note: over = { up: 24 } }: BoardPlace) {
      for (const [board, aside] of [[left, -toLeft], [right, toRight]] as const) {
        board.heading = facing + aside;
        const angle = THREE.MathUtils.degToRad(board.heading);
        board.mesh.position.set(eye.x + Math.sin(angle) * far, eye.y + up, eye.z - Math.cos(angle) * far);
        board.mesh.lookAt(eye);
        // Further away they are larger, so that the words look the same size.
        board.mesh.scale.setScalar(Math.max(1, far / 1.25));
      }
      this.placeNote(eye, facing + (over.aside ?? 0), over.up, over.far);
    },
    /** Hangs the pop-up over the work, or over where the child is to look. */
    placeNote(eye: THREE.Vector3, heading: number, up: number, far = NOTE_FAR) {
      note.heading = heading;
      const [turn, rise] = [THREE.MathUtils.degToRad(heading), THREE.MathUtils.degToRad(up)];
      note.mesh.position.set(Math.sin(turn) * Math.cos(rise), Math.sin(rise), -Math.cos(turn) * Math.cos(rise)).multiplyScalar(far).add(eye);
      // Nearer it is smaller, so that the words look the same size.
      note.mesh.scale.setScalar(far / NOTE_FAR);
      note.mesh.lookAt(eye);
    },
    noteHeading: () => note.heading,
    note: note.mesh,
    meshes: boards.map(({ mesh }) => mesh),
    dispose() { glow.removeFromParent(); glow.geometry.dispose(); glow.material.dispose(); for (const { mesh, texture } of [...boards, note]) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); texture.dispose(); } },
  };
}
export type LessonBoards = ReturnType<typeof createLessonBoards>;
