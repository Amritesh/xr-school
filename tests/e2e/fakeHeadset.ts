import type { Page } from '@playwright/test';

/**
 * A stand-in headset with one right-hand controller, so the real VR code runs in a normal browser: two eyes side by
 * side, head and hand in room metres. It finds broken VR code. It says nothing about comfort or speed on a Quest.
 */
export async function addFakeHeadset(page: Page) {
  await page.addInitScript(() => {
    type P = [number, number, number];
    const world = { head: [0, 1.45, 0] as P, hand: [0.15, 1.1, -0.2] as P, aim: [0, 1, -3] as P, gaze: [0, -0.12, -1] as P };
    /** Column-major matrix at `from`, with -z pointing at `to`. */
    const look = (from: P, to: P) => {
      const unit = (v: P): P => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
      const cross = (a: P, b: P): P => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const z = unit([from[0] - to[0], from[1] - to[1], from[2] - to[2]]);
      const x = unit(cross([0, 1, 0], z));
      const y = cross(z, x);
      return new Float32Array([...x, 0, ...y, 0, ...z, 0, ...from, 1]);
    };
    const [near, far, f] = [0.05, 900, 1];
    const lens = new Float32Array([f, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
    const source = {
      handedness: 'right', targetRayMode: 'tracked-pointer', targetRaySpace: {}, gripSpace: {}, profiles: ['oculus-touch-v3'], hand: null,
      gamepad: { axes: [0, 0, 0, 0], buttons: Array.from({ length: 7 }, () => ({ pressed: false, value: 0 })), hapticActuators: [] },
    };
    class Session extends EventTarget {
      renderState: Record<string, unknown> = {};
      inputSources = [source];
      ended = false;
      frame(views: object[] = []) {
        return {
          session: this,
          getViewerPose: () => ({ views }),
          getPose: () => ({ transform: { matrix: look(world.hand, world.aim) } }),
        };
      }
      updateRenderState(next: object) { Object.assign(this.renderState, next); }
      requestReferenceSpace() { return Promise.resolve(new EventTarget()); }
      requestAnimationFrame(callback: (time: number, frame: object) => void) {
        return window.requestAnimationFrame(time => {
          if (this.ended) return;
          const views = [-0.032, 0.032].map((offset, index) => {
            const at: P = [world.head[0] + offset, world.head[1], world.head[2]];
            return { eye: index ? 'right' : 'left', index, projectionMatrix: lens, transform: { matrix: look(at, [at[0] + world.gaze[0], at[1] + world.gaze[1], at[2] + world.gaze[2]]) } };
          });
          callback(time, this.frame(views));
        });
      }
      cancelAnimationFrame(id: number) { window.cancelAnimationFrame(id); }
      end() { this.ended = true; this.dispatchEvent(new Event('end')); return Promise.resolve(); }
    }
    let session: Session | null = null;
    class Layer {
      framebuffer = undefined;
      framebufferWidth = 1440;
      framebufferHeight = 720;
      getViewport(view: { index: number }) { return { x: view.index * 720, y: 0, width: 720, height: 720 }; }
    }
    Object.assign(window, {
      XRWebGLLayer: Layer,
      fakeHeadset: {
        point(aim: P, hand?: P) { world.aim = aim; if (hand) world.hand = hand; },
        gaze(way: P) { world.gaze = way; },
        send(type: string) { session!.dispatchEvent(Object.assign(new Event(type), { inputSource: source, frame: session!.frame() })); },
      },
    });
    WebGL2RenderingContext.prototype.makeXRCompatible = () => Promise.resolve();
    Object.defineProperty(navigator, 'xr', {
      configurable: true,
      value: Object.assign(new EventTarget(), {
        isSessionSupported: async () => true,
        requestSession: async () => {
          session = new Session();
          setTimeout(() => session!.dispatchEvent(Object.assign(new Event('inputsourceschange'), { added: [source], removed: [] })), 200);
          return session;
        },
      }),
    });
  });
  const run = (method: 'point' | 'send' | 'gaze', ...args: unknown[]) => page.evaluate(
    ([name, values]) => (window as unknown as { fakeHeadset: Record<string, (...a: unknown[]) => void> }).fakeHeadset[name as string]!(...(values as unknown[])),
    [method, args] as const,
  );
  const settle = () => page.waitForTimeout(120);
  type P = [number, number, number];
  return {
    async point(aim: P, hand?: P) { await run('point', aim, hand); await settle(); },
    /** Turns the head to look this way. */
    async gaze(way: P) { await run('gaze', way); await settle(); },
    async press() { await run('send', 'selectstart'); await settle(); },
    async letGo() { await run('send', 'select'); await run('send', 'selectend'); await settle(); },
  };
}
