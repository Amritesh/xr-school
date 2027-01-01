import * as THREE from 'three';
import { fitWork, type Area, type Seen } from './lessonLayout';

/**
 * The camera of a flat screen, for any chapter: it zooms out, slides the picture and, where that is not enough, steps back
 * until everything the step is about is in the part of the lesson no panel covers.
 */
type Place = readonly [x: number, y: number, z: number];
export interface LessonView {
  /** Changes with every step or stage. Within one step the camera follows a new window size at once; to a new step it glides. */
  readonly step: string;
  /** World places that must stay clear: the corners of what the child looks at or handles. None fills the clear part as usual. */
  readonly work: readonly Place[];
  /** The usual lens, in degrees up and down. */
  readonly wide?: number;
  /** Metres the camera may step back when the widest lens is not enough. */
  readonly back?: number;
}
/** Pixels for each metre a metre ahead, the pixel looked straight at, and how far the camera has stepped back. */
interface Framing { readonly scale: number; readonly x: number; readonly y: number; readonly back: number }

const GLIDE_SECONDS = 0.5;
/** The widest lens; wider than this the edges stretch, so the camera steps back instead. */
const WIDEST = 100;

export function createLessonCamera(camera: THREE.PerspectiveCamera, lesson: HTMLElement, { reducedMotion = false } = {}) {
  const from = new THREE.Vector3();
  const way = new THREE.Vector3(0, 0, -1);
  /** Where the camera faces before the child looks round. */
  const base = new THREE.Euler(0, 0, 0, 'YXZ');
  let clear: Area | null = null;
  let framing: Framing | null = null;
  let glide: { from: Framing; to: Framing; t: number } | null = null;
  let [framed, step] = ['', ''];

  const set = (now: Framing) => {
    const [w, h] = [lesson.clientWidth, lesson.clientHeight];
    framing = now;
    camera.position.copy(from).addScaledVector(way, -now.back);
    camera.aspect = w / h;
    camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(h / 2 / now.scale));
    // Slides the picture under the page. Pointing and dragging follow, since they use the same lens.
    camera.setViewOffset(w, h, w / 2 - now.x, h / 2 - now.y, w, h);
  };
  const fitted = ({ work, wide = 56, back: most = 0 }: LessonView): Framing => {
    const [w, h] = [lesson.clientWidth, lesson.clientHeight];
    const inverse = new THREE.Matrix4().compose(from, new THREE.Quaternion().setFromEuler(base), new THREE.Vector3(1, 1, 1)).invert();
    const places = work.map(place => new THREE.Vector3(...place).applyMatrix4(inverse));
    const scaleFor = (degrees: number) => h / 2 / Math.tan(THREE.MathUtils.degToRad(degrees / 2));
    // In a very large place, such as space, it steps back in larger steps.
    for (let back = 0; ; back += most > 20 ? most / 80 : 0.05) {
      const shot = fitWork(places.map(({ x, y, z }): Seen => [x / (back - z), y / (back - z)]), clear ?? { left: 0, right: w, top: 0, bottom: h }, scaleFor(wide), scaleFor(WIDEST));
      if (shot.fits || back >= most) return { scale: shot.scale, x: shot.middle[0], y: shot.middle[1], back };
    }
  };

  return {
    base,
    /** Stands the camera somewhere, looking at a place. Call `frame` with `jump` after it. */
    stand(at: Place, to: Place) {
      from.set(...at);
      camera.position.copy(from);
      camera.lookAt(...to);
      base.setFromQuaternion(camera.quaternion, 'YXZ');
      camera.getWorldDirection(way);
    },
    /** The part no panel covers, from LessonGlass `onClearArea`; null when there are no panels. */
    setClear(area: Area | null) { clear = area; },
    /** Call every frame outside VR. It only works anything out when the step, the window or the clear part has changed. */
    frame(view: LessonView, jump = false) {
      const key = JSON.stringify([view.step, view.work, lesson.clientWidth, lesson.clientHeight, clear]);
      if (key === framed && !jump) return;
      const sameStep = step === view.step;
      [framed, step] = [key, view.step];
      const to = fitted(view);
      if (jump || sameStep || reducedMotion || !framing) { glide = null; set(to); } else glide = { from: framing, to, t: 0 };
    },
    update(dt: number) {
      if (!glide) return;
      const { from: a, to: b } = glide;
      glide.t = Math.min(1, glide.t + dt / GLIDE_SECONDS);
      const share = THREE.MathUtils.smoothstep(glide.t, 0, 1);
      const mix = (key: keyof Framing) => THREE.MathUtils.lerp(a[key], b[key], share);
      set({ scale: mix('scale'), x: mix('x'), y: mix('y'), back: mix('back') });
      if (glide.t === 1) glide = null;
    },
    get moving() { return glide !== null; },
    /** Call when VR starts: a headset has its own two lenses. */
    release() { glide = null; camera.clearViewOffset(); },
  };
}
export type LessonCamera = ReturnType<typeof createLessonCamera>;
