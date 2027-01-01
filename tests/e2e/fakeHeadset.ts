import type { Page } from '@playwright/test';

/**
 * A stand-in headset with two controllers, so the real VR code runs in a normal browser: two eyes side by side, and
 * hands with a place and a wrist, in room metres. It finds broken VR code. It says nothing about comfort, how things
 * feel in the hand, or speed on a Quest.
 */
export type Side = 'left' | 'right';
export interface HandPose { readonly p: readonly number[]; readonly q: readonly number[] }

interface InPage {
  place(side: Side, pose: HandPose): void;
  travel(side: Side, poses: readonly HandPose[], ms: number): Promise<void>;
  head(at: readonly number[], yaw: number): void;
  send(type: string, side: Side): void;
  stick(side: Side, x: number, y: number): void;
  button(side: Side, index: number, on: boolean): void;
  lose(side: Side, lost: boolean): void;
  unplug(side: Side): void;
  plug(side: Side): void;
  recentre(): void;
  status(): { ended: boolean | null; ends: number; pulses: Record<Side, number> };
}

export async function addFakeHeadset(page: Page) {
  await page.addInitScript(() => {
    type Q = readonly number[];
    /** Column-major matrix of a place and a turn. */
    const matrix = ([x, y, z]: Q, [a, b, c, w]: Q) => {
      const [X, Y, Z, W] = [a!, b!, c!, w!];
      return new Float32Array([
        1 - 2 * (Y * Y + Z * Z), 2 * (X * Y + Z * W), 2 * (X * Z - Y * W), 0, 2 * (X * Y - Z * W), 1 - 2 * (X * X + Z * Z), 2 * (Y * Z + X * W), 0,
        2 * (X * Z + Y * W), 2 * (Y * Z - X * W), 1 - 2 * (X * X + Y * Y), 0, x!, y!, z!, 1,
      ]);
    };
    const level = (yaw: number, pitch: number): number[] => {
      const [sy, cy, sp, cp] = [Math.sin(yaw / 2), Math.cos(yaw / 2), Math.sin(pitch / 2), Math.cos(pitch / 2)];
      return [cy * sp, sy * cp, -sy * sp, cy * cp];
    };
    const pulses = { left: 0, right: 0 };
    const make = (handedness: Side, x: number) => ({
      pose: { p: [x, 1.05, -0.2], q: [0, 0, 0, 1] } as { p: Q; q: Q }, lost: false,
      source: {
        handedness, targetRayMode: 'tracked-pointer', targetRaySpace: { side: handedness }, gripSpace: { side: handedness }, profiles: ['oculus-touch-v3'], hand: null,
        gamepad: {
          axes: [0, 0, 0, 0], buttons: Array.from({ length: 7 }, () => ({ pressed: false, value: 0 })),
          hapticActuators: [{ pulse: () => { pulses[handedness] += 1; return Promise.resolve(true); } }],
        },
      },
    });
    type Side = 'left' | 'right';
    const hands = { right: make('right', 0.2), left: make('left', -0.2) };
    const head = { at: [0, 1.5, 0] as Q, yaw: 0 };
    /** As a real headset does, it draws as far as the app asks for. */
    const lensFor = (near: number, far: number) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
    let space: EventTarget | null = null;
    let ends = 0;
    class Session extends EventTarget {
      renderState: Record<string, unknown> = {};
      inputSources: object[] = [hands.right.source, hands.left.source];
      ended = false;
      visibilityState = 'visible';
      frame(views: object[] = []) {
        return {
          session: this,
          getViewerPose: () => ({ views }),
          getPose: (where: { side: Side }) => (hands[where.side].lost ? null : { transform: { matrix: matrix(hands[where.side].pose.p, hands[where.side].pose.q) } }),
        };
      }
      updateRenderState(next: object) { Object.assign(this.renderState, next); }
      requestReferenceSpace() { space = new EventTarget(); return Promise.resolve(space); }
      requestAnimationFrame(callback: (time: number, frame: object) => void) {
        return window.requestAnimationFrame(time => {
          if (this.ended) return;
          const lens = lensFor(Number(this.renderState.depthNear ?? 0.05), Number(this.renderState.depthFar ?? 900));
          const turn = level(head.yaw, -0.12);
          const views = [-0.032, 0.032].map((offset, index) => ({
            eye: index ? 'right' : 'left', index, projectionMatrix: lens,
            transform: { matrix: matrix([head.at[0]! + offset * Math.cos(head.yaw), head.at[1]!, head.at[2]! - offset * Math.sin(head.yaw)], turn) },
          }));
          callback(time, this.frame(views));
        });
      }
      cancelAnimationFrame(id: number) { window.cancelAnimationFrame(id); }
      end() { this.ended = true; ends += 1; this.dispatchEvent(new Event('end')); return Promise.resolve(); }
    }
    let session: Session | null = null;
    class Layer {
      framebuffer = undefined;
      framebufferWidth = 1440;
      framebufferHeight = 720;
      getViewport(view: { index: number }) { return { x: view.index * 720, y: 0, width: 720, height: 720 }; }
    }
    const changed = (added: object[], removed: object[]) => session!.dispatchEvent(Object.assign(new Event('inputsourceschange'), { added, removed }));
    const fake = {
      place(side: Side, pose: { p: Q; q: Q }) { hands[side].pose = pose; },
      /** Moves a hand smoothly through some poses, a little each frame, as a real one does. */
      travel(side: Side, poses: readonly { p: Q; q: Q }[], ms: number) {
        const all = [hands[side].pose, ...poses];
        return new Promise<void>(done => {
          const from = performance.now();
          const tick = () => {
            const s = Math.min(1, (performance.now() - from) / ms) * (all.length - 1);
            const i = Math.min(all.length - 2, Math.floor(s));
            const [a, b, k] = [all[i]!, all[i + 1]!, s - i];
            const sign = a.q.reduce((sum, v, j) => sum + v * b.q[j]!, 0) < 0 ? -1 : 1;
            const q = a.q.map((v, j) => v * (1 - k) + b.q[j]! * k * sign);
            const long = Math.hypot(...q);
            hands[side].pose = { p: a.p.map((v, j) => v * (1 - k) + b.p[j]! * k), q: q.map(v => v / long) };
            if (s >= all.length - 1) done(); else window.requestAnimationFrame(tick);
          };
          tick();
        });
      },
      head(at: Q, yaw: number) { head.at = at; head.yaw = yaw; },
      send(type: string, side: Side) { if (session && !session.ended) session.dispatchEvent(Object.assign(new Event(type), { inputSource: hands[side].source, frame: session.frame() })); },
      stick(side: Side, x: number, y: number) { hands[side].source.gamepad.axes = [0, 0, x, y]; },
      button(side: Side, index: number, on: boolean) { hands[side].source.gamepad.buttons[index] = { pressed: on, value: on ? 1 : 0 }; },
      lose(side: Side, lost: boolean) { hands[side].lost = lost; },
      unplug(side: Side) { session!.inputSources = session!.inputSources.filter(one => one !== hands[side].source); changed([], [hands[side].source]); },
      plug(side: Side) { session!.inputSources = [...session!.inputSources, hands[side].source]; changed([hands[side].source], []); },
      recentre() { space?.dispatchEvent(new Event('reset')); },
      status: () => ({ ended: session?.ended ?? null, ends, pulses: { ...pulses } }),
    };
    Object.assign(window, { XRWebGLLayer: Layer, fakeHeadset: fake });
    WebGL2RenderingContext.prototype.makeXRCompatible = () => Promise.resolve();
    Object.defineProperty(navigator, 'xr', {
      configurable: true,
      value: Object.assign(new EventTarget(), {
        isSessionSupported: async () => true,
        requestSession: async () => {
          session = new Session();
          setTimeout(() => changed([hands.right.source, hands.left.source], []), 200);
          return session;
        },
      }),
    });
  });
  return <K extends keyof InPage>(method: K, ...args: Parameters<InPage[K]>) => page.evaluate(
    ([name, values]) => (window as unknown as { fakeHeadset: Record<string, (...a: unknown[]) => unknown> }).fakeHeadset[name as string]!(...(values as unknown[])),
    [method, args] as const,
  ) as Promise<Awaited<ReturnType<InPage[K]>>>;
}
