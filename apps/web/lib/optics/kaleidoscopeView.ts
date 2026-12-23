import * as THREE from 'three';

/** The view down a kaleidoscope: the same few beads folded into twelve mirror pieces, as two mirrors at 30 degrees do. */
export function createKaleidoscopeMaterial(colours: readonly string[]): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { turn: { value: 0 }, colours: { value: colours.map(colour => new THREE.Color(colour)) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float turn;
      uniform vec3 colours[7];
      varying vec2 vUv;
      vec2 at(int i) {
        float f = float(i);
        return vec2(0.34 + 0.27 * sin(f * 2.4 + turn), 0.14 + 0.13 * cos(f * 1.7 + turn * 1.3)) + 0.33 * vec2(mod(f, 3.0) / 3.0, 0.0);
      }
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float wedge = 3.14159265 / 6.0;
        float a = abs(mod(atan(p.y, p.x), 2.0 * wedge) - wedge);
        vec2 q = r * vec2(cos(a), sin(a));
        vec3 colour = vec3(0.02, 0.01, 0.06);
        for (int i = 0; i < 7; i++) {
          float bead = length(q - at(i));
          float size = 0.10 + 0.02 * float(i);
          colour = mix(colour, colours[i], 1.0 - smoothstep(size - 0.012, size, bead));
          colour += 0.35 * (1.0 - smoothstep(0.0, 0.03, abs(bead - size * 0.55)));
        }
        gl_FragColor = vec4(colour, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
