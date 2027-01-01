/**
 * The living worlds, drawn by the graphics card. Everything moves and nothing is a flat picture that blurs, so the child can come as near as they like.
 * `LOOPS` is how fine the detail is: fewer on a device that cannot keep up.
 */
export const GLOBE = /* glsl */`
varying vec3 vAt; varying vec3 vNormal; varying vec3 vWorld; varying vec2 vUv; varying vec3 vSun; varying vec3 vSunIn;
uniform vec3 uSunAt;
void main() {
  vAt = normalize(position);
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vSun = normalize(uSunAt - modelMatrix[3].xyz);
  vSunIn = normalize(transpose(mat3(modelMatrix)) * vSun);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const TOOLS = /* glsl */`
precision highp sampler3D;
uniform sampler3D uNoise; uniform float uTime; uniform float uFill;
varying vec3 vAt; varying vec3 vNormal; varying vec3 vWorld; varying vec2 vUv; varying vec3 vSun; varying vec3 vSunIn;
float bumps(vec3 p) { return texture(uNoise, p).r * 2.0 - 1.0; }
float clouds(vec3 p) { float size = 0.55, sum = 0.0; for (int i = 0; i < LOOPS; i++) { sum += size * bumps(p); p = p * 2.07 + 0.173; size *= 0.52; } return sum; }
float ridges(vec3 p) { float size = 0.55, sum = 0.0; for (int i = 0; i < LOOPS; i++) { sum += size * (1.0 - abs(bumps(p)) * 2.2); p = p * 2.03 + 0.31; size *= 0.5; } return sum; }
vec3 about(vec3 p, vec3 axis, float turn) { float c = cos(turn), s = sin(turn); return p * c + cross(axis, p) * s + axis * dot(axis, p) * (1.0 - c); }
vec3 turned(vec3 p, float turn) { float c = cos(turn), s = sin(turn); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
float chance(float n) { return fract(sin(n * 127.1) * 43758.5453); }
vec3 anywhere(float n) { float z = chance(n) * 2.0 - 1.0, a = chance(n + 7.3) * 6.2832, r = sqrt(1.0 - z * z); return vec3(r * cos(a), z, r * sin(a)); }
/** Daylight, soft where day meets night. */
float lit(float d) { return max(smoothstep(-0.1, 0.16, d) * (0.34 + 0.66 * max(d, 0.0)), uFill * (0.75 + 0.25 * d)); }
float day(vec3 normal) { return lit(dot(normal, vSun)); }
/** Two copies of a moving pattern, each fading out before it has been pulled too far. */
#define FLOW(rate, call) { float a0 = fract(uTime * rate), a1 = fract(uTime * rate + 0.5); result = mix(call(p, a0 - 0.5, floor(uTime * rate)), call(p, a1 - 0.5, floor(uTime * rate + 0.5) + 0.5), abs(a0 * 2.0 - 1.0)); }
`;
const END = /* glsl */`
#include <colorspace_fragment>
`;

/** Boiling gas: bright grains with dark lanes, spots, and a redder edge. */
export const SUN_FIRE = /* glsl */`${TOOLS}
float boil(vec3 p, float a, float n) {
  vec3 q = p + vec3(bumps(p * 0.7 + n * 0.37), bumps(p * 0.7 + 0.4 + n * 0.37), bumps(p * 0.7 + 0.8)) * 0.09 * (1.0 + a * 2.0);
  return ridges(q * 2.3 + vec3(0.0, n * 0.61 + a * 0.05, 0.0)) * 0.62 + ridges(q * 0.55 + n * 0.23) * 0.5;
}
void main() {
  vec3 p = turned(vAt, uTime * 0.006);
  float result; FLOW(0.11, boil)
  float wide = clouds(p * 0.42 + uTime * 0.004);
  float belt = smoothstep(0.62, 0.3, abs(p.y));
  float spot = smoothstep(0.5, 0.66, (bumps(p * 0.95 + 0.21) + 0.45 * bumps(p * 0.27 + 0.6)) * belt + clouds(p * 1.9) * 0.13);
  float heat = clamp(result * 0.7 + wide * 0.42 + 0.14, 0.0, 1.0);
  float edge = max(dot(normalize(cameraPosition - vWorld), vNormal), 0.0);
  heat *= mix(0.55, 1.0, pow(edge, 0.55));
  heat *= 1.0 - spot * 0.72;
  vec3 tint = mix(vec3(0.22, 0.008, 0.0), vec3(0.86, 0.10, 0.003), smoothstep(0.02, 0.34, heat));
  tint = mix(tint, vec3(1.0, 0.36, 0.015), smoothstep(0.3, 0.58, heat));
  tint = mix(tint, vec3(1.0, 0.80, 0.24), smoothstep(0.58, 0.92, heat));
  tint += vec3(1.0, 0.22, 0.02) * pow(1.0 - edge, 3.0) * 0.5;
  gl_FragColor = vec4(tint, 1.0);${END}}`;

/** Planets of gas: bands that slide past each other, and storms that turn. */
export const GAS = /* glsl */`${TOOLS}
uniform sampler2D uBands;
uniform vec4 uFlow;   // how far the bands slide, how many streams, how stretched, how wavy
uniform vec4 uLook;   // curls, streaks, chevron, haze
uniform vec4 uStorm[3];  // where, and how wide
uniform vec4 uStormTint[3]; // colour, and how much of it
uniform vec3 uStormShape; // how flat, how fast it turns, whether white clouds fly over
uniform vec3 uAir;
uniform float uRingShade; uniform vec3 uAxis;
float stream(float y) { return sin(y * uFlow.y) + 0.5 * sin(y * uFlow.y * 2.3 + 1.3); }
float stormNear(vec3 p, int i, out vec2 at) {
  vec3 c = uStorm[i].xyz;
  vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), c)), north = cross(c, east);
  at = vec2(dot(p, east), dot(p, north) * uStormShape.x) / uStorm[i].w;
  return dot(p, c) > 0.0 ? length(at) : 9.0;
}
vec3 gas(vec3 p, float a, float n) {
  vec2 at; vec4 mark = vec4(0.0); float calm = 1.0;
  vec3 q = p; float lift = 0.0;
  for (int i = 0; i < 3; i++) {
    if (uStorm[i].w <= 0.0) continue;
    float r = stormNear(p, i, at);
    float inside = exp(-r * r * 1.1);
    q = about(q, uStorm[i].xyz, (a * 2.0) * uStormShape.y * exp(-r * r * 1.6));
    calm *= 1.0 - smoothstep(1.7, 0.7, r);
    // The bands part to let the storm through.
    lift += at.y / (abs(at.y) + 0.35) * exp(-pow(r - 1.05, 2.0) * 5.0) * uStorm[i].w * 0.34;
    vec2 twist = vec2(at.x * cos(a * uStormShape.y * 2.0) - at.y * sin(a * uStormShape.y * 2.0), at.x * sin(a * uStormShape.y * 2.0) + at.y * cos(a * uStormShape.y * 2.0));
    float curl = clouds(vec3(twist * 0.5, n * 0.3 + float(i))) * 0.9 + 0.34 * sin(r * 13.0 - atan(at.y, at.x) * 2.0 + uTime * uStormShape.y * 0.25);
    float body = smoothstep(1.06, 0.84, r + curl * 0.1);
    float collar = smoothstep(1.6, 1.05, r + curl * 0.45) * (1.0 - body) * clamp(0.55 + curl * 1.4, 0.0, 1.0);
    vec3 tint = uStormTint[i].rgb * (1.0 + curl * 0.55) * (0.78 + 0.42 * smoothstep(0.1, 0.9, r));
    mark = mix(mark, vec4(tint, uStormTint[i].a), body);
    mark = mix(mark, vec4(mix(uStormTint[i].rgb, vec3(0.95, 0.86, 0.74), 0.8), uStormTint[i].a * 0.6), collar * 0.85);
  }
  float y = p.y + lift;
  q = turned(q, stream(y) * a * uFlow.x * calm + uLook.z * abs(p.y));
  vec3 s = vec3(q.x, q.y * uFlow.z, q.z) + n * 0.37;
  float wide = clouds(s * 0.34);
  float curls = clouds(s * 1.15 + vec3(wide * 0.55, wide * 0.3, -wide * 0.4) + uTime * 0.006);
  float fine = clouds(vec3(q.x * 2.6, q.y * uFlow.z * 3.4, q.z * 2.6) + curls * 0.5);
  float b = y + wide * uFlow.w + curls * uLook.x * (0.4 + 0.6 * abs(cos(y * uFlow.y)));
  vec3 tint = texture2D(uBands, vec2(0.5, b * 0.5 + 0.5)).rgb;
  tint *= 1.0 + (curls * 0.8 + fine * 0.9) * uLook.y;
  if (uStormShape.z > 0.0) {
    // High white ice clouds, drawn out by the wind.
    float wisps = clouds(vec3(q.x * 0.5, p.y * 4.6, q.z * 0.5) + n * 0.37 + 0.6);
    tint = mix(tint, vec3(0.93, 0.97, 1.0), smoothstep(0.3, 0.6, wisps + bumps(vec3(q.x, q.y * 2.0, q.z) * 0.32 + 0.3) * 0.5) * uStormShape.z);
  }
  return mix(tint, mark.rgb, mark.a);
}
void main() {
  vec3 p = vAt; vec3 result;
  FLOW(0.045, gas)
  float light = day(vNormal);
  if (uRingShade > 0.0) {
    // The rings keep sunlight off a strip of Saturn.
    float along = dot(uAxis, vSun), up = dot(uAxis, vNormal);
    float t = -up / along;
    if (t > 0.0) { float r = length(vNormal + vSun * t); light *= 1.0 - 0.72 * smoothstep(1.24, 1.5, r) * smoothstep(2.27, 2.2, r) * (1.0 - 0.8 * smoothstep(0.045, 0.0, abs(r - 1.99))); }
  }
  float edge = max(dot(normalize(cameraPosition - vWorld), vNormal), 0.0);
  vec3 tint = result * (light * 1.22 + 0.025);
  tint = mix(tint, uAir * light, pow(1.0 - edge, 2.6) * uLook.w);
  // Lightning on the night side of the giants.
  if (uStormShape.y > 3.0) for (float i = 0.0; i < 3.0; i++) {
    float beat = floor(uTime * 0.9 + i * 0.37), t = fract(uTime * 0.9 + i * 0.37);
    vec3 hit = anywhere(beat * 3.1 + i * 17.0);
    float near = exp(-dot(p - hit, p - hit) * 420.0) * (0.5 + clouds(p * 5.0));
    tint += vec3(0.75, 0.82, 1.0) * max(near, 0.0) * step(t, 0.32) * step(0.35, fract(t * 11.0)) * (1.0 - smoothstep(-0.05, 0.1, dot(vNormal, vSun))) * 2.2;
  }
  gl_FragColor = vec4(tint, 1.0);${END}}`;

const BUMP = /* glsl */`
float hills(vec3 p) { return 0.5 * bumps(p) + 0.27 * bumps(p * 2.1 + 0.3) + 0.15 * bumps(p * 4.3 + 0.6) + HIGH * 0.09 * bumps(p * 9.1 + 0.1); }
/** Daylight on ground with hills and holes: \`much\` is how high they are, \`p\` how close together. */
float relief(float scale, float much) {
  vec3 p = vAt * scale; float e = 0.006, h = hills(p);
  vec3 slope = vec3(hills(p + vec3(e, 0.0, 0.0)), hills(p + vec3(0.0, e, 0.0)), hills(p + vec3(0.0, 0.0, e))) - h;
  slope = slope / e * 0.04;
  return dot(normalize(vAt - much * (slope - vAt * dot(slope, vAt))), vSunIn);
}`;
/** Mercury: bare rock, craters, and a side the Sun bakes until the ground itself glows with heat. */
export const MERCURY = /* glsl */`${TOOLS}${BUMP}
uniform sampler2D uMap; uniform sampler2D uMasks; uniform float uSize; uniform float uHot;
void main() {
  vec3 rock = texture2D(uMap, vUv).rgb;
  float grain = clouds(vAt * 1.3);
  float high = texture2D(uMasks, vUv).b * 1.3 + grain * 0.2;
  float sun = dot(vNormal, vSun);
  vec3 tint = rock * (1.0 + grain * 0.35) * (lit(relief(0.75, 0.42)) * 1.5 + 0.02);
  float waves = clouds(vAt * 0.5 + vec3(0.0, -uTime * 0.016, 0.0)) + 0.4 * bumps(vAt * 1.3 + uTime * 0.03);
  float heat = smoothstep(0.12, 0.98, sun + waves * 0.32) * uHot;
  vec3 glow = mix(vec3(0.75, 0.05, 0.0), vec3(1.0, 0.42, 0.04), smoothstep(0.35, 1.0, heat + waves * 0.15));
  tint = mix(tint, glow * (0.35 + high * 0.9), heat * 0.42 * smoothstep(0.1, 0.75, high + waves * 0.3));
  // The dark side is icy cold.
  tint += vec3(0.05, 0.11, 0.30) * smoothstep(0.05, -0.5, sun) * (0.35 + high * 0.5) * uHot;
  gl_FragColor = vec4(tint, 1.0);${END}}`;

/** Earth: sea that shines, clouds that drift, hurricanes that turn, and city lights and lightning at night. */
export const EARTH = /* glsl */`${TOOLS}${BUMP}
uniform sampler2D uMap; uniform sampler2D uLights; uniform float uSize; uniform vec4 uStorm[3]; uniform float uMark;
float cover(vec3 p, out float eye) {
  vec3 q = p; float swirl = 0.0; eye = 0.0;
  for (int i = 0; i < 3; i++) {
    vec3 c = uStorm[i].xyz; float side = sign(c.y);
    vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), c)), north = cross(c, east);
    vec2 at = vec2(dot(p, east), dot(p, north)) / uStorm[i].w;
    float r = dot(p, c) > 0.0 ? length(at) : 9.0;
    if (r < 2.4) {
      // Anticlockwise in the north, clockwise in the south.
      float turn = atan(at.y, at.x) * side;
      float arms = 0.5 + 0.5 * sin(turn * 2.0 - log(r + 0.05) * 5.2 - uTime * 0.7);
      float torn = clouds(vec3(at * 0.5, float(i) * 0.3) + vec3(0.0, 0.0, uTime * 0.01));
      float body = smoothstep(1.35, 0.25, r + torn * 0.5) * mix(1.0, arms, smoothstep(0.2, 0.75, r));
      swirl = max(swirl, body * smoothstep(0.045, 0.12, r));
      eye = max(eye, smoothstep(1.7, 0.8, r));
    }
  }
  q = turned(q, -uTime * 0.008);
  vec3 bent = q + vec3(bumps(q * 0.5), bumps(q * 0.5 + 0.3), bumps(q * 0.5 + 0.6)) * 0.05;
  // Large fields of weather, made of many small soft clouds.
  float field = bumps(vec3(bent.x, bent.y * 1.8, bent.z) * 0.4 + uTime * 0.0012);
  float puffs = clouds(vec3(bent.x, bent.y * 1.5, bent.z) * 1.9 + uTime * 0.002);
  float sheet = smoothstep(0.12, 0.72, field * 0.75 + puffs * 0.95 + 0.06 * cos(p.y * 9.0)) * 0.9;
  return max(sheet * (1.0 - eye * 0.85), swirl);
}
void main() {
  vec3 land = texture2D(uMap, vUv).rgb;
  // Real city lights in red, the sea in green.
  vec3 known = texture2D(uLights, vUv).rgb;
  float sea = smoothstep(0.35, 0.65, known.g);
  float eye, other;
  float cloud = cover(vAt, eye);
  float shade = cover(normalize(vAt + vSunIn * 0.02), other);
  vec3 look = normalize(cameraPosition - vWorld);
  float light = lit(mix(relief(1.1, cloud * 0.16), dot(vAt, vSunIn), 1.0 - cloud)), sun = dot(vNormal, vSun);
  vec3 ground = land;
  float shine = pow(max(dot(reflect(-vSun, normalize(vNormal + bumps(vAt * 6.0 + uTime * 0.02) * 0.02)), look), 0.0), 46.0) * sea;
  vec3 tint = ground * light * 1.28 * (1.0 - shade * 0.35) + vec3(1.0, 0.95, 0.82) * shine * 0.3 * (1.0 - cloud);
  tint = mix(tint, vec3(0.97, 0.98, 1.0) * (light * 1.12 + 0.012), cloud * 0.95);
  float night = smoothstep(0.06, -0.16, sun);
  tint += vec3(1.0, 0.68, 0.32) * (known.r * 0.5 + known.r * known.r * 1.5) * night * (1.0 - cloud * 0.75);
  for (float i = 0.0; i < 4.0; i++) {
    float beat = floor(uTime * 1.1 + i * 0.27), t = fract(uTime * 1.1 + i * 0.27);
    vec3 hit = anywhere(beat * 2.3 + i * 11.0); hit = normalize(vec3(hit.x, hit.y * 0.5, hit.z));
    tint += vec3(0.72, 0.8, 1.0) * exp(-dot(vAt - hit, vAt - hit) * 700.0) * (0.25 + cloud) * step(t, 0.3) * step(0.4, fract(t * 13.0)) * night * 2.4;
  }
  float rim = pow(1.0 - max(dot(look, vNormal), 0.0), 3.2);
  tint = mix(tint, vec3(0.22, 0.52, 1.0) * (light + 0.03), rim * 0.8);
  gl_FragColor = vec4(tint, 1.0);${END}}`;

/** Mars: rust, ice at the poles, and a great dust storm that rolls across. */
export const MARS = /* glsl */`${TOOLS}${BUMP}
uniform sampler2D uMap; uniform float uSize;
void main() {
  vec3 land = texture2D(uMap, vUv).rgb;
  float grain = clouds(vAt * 1.2);
  float light = lit(relief(0.8, 0.36));
  vec3 tint = land * (1.0 + grain * 0.4);
  vec3 wind = turned(vAt, uTime * 0.03);
  vec3 bent = wind + vec3(bumps(wind * 0.6 + uTime * 0.008), bumps(wind * 0.6 + 0.5), bumps(wind * 0.6 + 0.2)) * 0.2;
  float where = smoothstep(0.0, 0.34, bumps(wind * 0.24 + 0.12) + 0.10 * cos(vAt.y * 5.0));
  float dust = where * smoothstep(-0.18, 0.42, clouds(vec3(bent.x, bent.y * 1.5, bent.z) * 0.7) + 0.12);
  tint = mix(tint, vec3(0.94, 0.62, 0.36) * (0.82 + clouds(bent * 0.9) * 0.8), dust * 0.86);
  gl_FragColor = vec4(tint * (light * 1.32 + 0.022), 1.0);${END}}`;

/** Light caught by the air round a globe; for Mercury, heat that rises from the hot side. Drawn on a slightly larger ball. */
export const AIR = /* glsl */`${TOOLS}
uniform vec3 uTint; uniform float uThick; uniform float uRise; uniform float uSize; uniform vec3 uMiddle; uniform float uInner;
void main() {
  vec3 look = normalize(vWorld - cameraPosition);
  vec3 to = uMiddle - cameraPosition;
  vec3 nearest = cameraPosition + look * dot(to, look) - uMiddle;
  float b = length(nearest) / uSize;
  float outside = exp(-max(b - 1.0, 0.0) / uThick) * smoothstep(1.0 + uThick * 5.0, 1.0 + uThick * 3.0, b);
  float glow = b > 1.0 ? outside : uInner * pow(b, 9.0);
  vec3 n = normalize(nearest);
  float light = smoothstep(-0.25, 0.5, dot(n, vSun));
  if (uRise > 0.0) {
    float flames = bumps(n * (b * 1.5 - uTime * 0.05) + n * 0.6) + 0.5 * bumps(n * (b * 3.5 - uTime * 0.12) + 0.4);
    glow *= clamp(0.62 + flames * 1.7, 0.0, 1.6);
    light = smoothstep(-0.1, 0.55, dot(n, vSun));
  }
  gl_FragColor = vec4(uTint * glow * light, 1.0);${END}}`;

/** The Sun's wide glow, on a card that always faces the child. */
export const CORONA = /* glsl */`
precision highp sampler3D; uniform sampler3D uNoise; uniform float uTime; varying vec2 vOn;
float bumps(vec3 p) { return texture(uNoise, p).r * 2.0 - 1.0; }
void main() {
  float d = length(vOn); vec2 way = vOn / max(d, 0.001);
  float rays = bumps(vec3(way * 0.55, d * 0.10 - uTime * 0.012)) + 0.6 * bumps(vec3(way * 1.5, d * 0.16 - uTime * 0.02 + 0.5));
  float flames = bumps(vec3(way * 3.4, d * 1.3 - uTime * 0.09)) + 0.6 * bumps(vec3(way * 7.5, d * 2.2 - uTime * 0.16));
  float near = exp(-max(d - 1.0, 0.0) * 15.0) * (0.95 + flames * 1.2);
  float wide = exp(-max(d - 1.0, 0.0) * 2.5) * (0.40 + rays * 0.42);
  float fade = smoothstep(2.9, 1.6, d);
  vec3 tint = vec3(1.0, 0.30, 0.03) * max(near, 0.0) + vec3(0.92, 0.27, 0.035) * max(wide, 0.0) * fade;
  float cover = clamp(max(near, 0.0) + max(wide, 0.0) * fade * 0.9, 0.0, 1.0) * step(0.93, d);
  gl_FragColor = vec4(tint * step(0.93, d), cover);${END}}`;
export const CARD = /* glsl */`
varying vec2 vOn; uniform float uReach;
void main() {
  vOn = position.xy * uReach;
  vec3 middle = modelMatrix[3].xyz; float size = length(modelMatrix[0].xyz);
  vec3 ahead = normalize(cameraPosition - middle), right = normalize(cross(vec3(0.0, 1.0, 0.0), ahead)), up = cross(ahead, right);
  // From near by the edge of a ball is seen wider than it is.
  float far = length(cameraPosition - middle) / size; float wider = far / sqrt(max(far * far - 1.0, 0.05));
  gl_Position = projectionMatrix * viewMatrix * vec4(middle + (right * position.x + up * position.y) * uReach * size * wider, 1.0);
}`;
/** Great loops of hot gas that stand on the Sun. */
export const LOOP = /* glsl */`
precision highp sampler3D; uniform sampler3D uNoise; uniform float uTime; varying vec2 vUv; varying float vSeed;
float bumps(vec3 p) { return texture(uNoise, p).r * 2.0 - 1.0; }
void main() {
  float along = vUv.x, round = abs(sin(vUv.y * 6.2832));
  float flow = bumps(vec3(along * 1.5 - uTime * 0.05, vUv.y * 2.0, vSeed)) + 0.6 * bumps(vec3(along * 4.0 - uTime * 0.12, vUv.y * 4.0, vSeed + 0.4));
  float life = smoothstep(0.0, 0.25, fract(uTime * 0.035 + vSeed * 3.7)) * smoothstep(1.0, 0.7, fract(uTime * 0.035 + vSeed * 3.7));
  float strength = clamp(0.35 + flow * 1.5, 0.0, 1.0) * life * smoothstep(0.0, 0.06, along) * smoothstep(1.0, 0.94, along);
  gl_FragColor = vec4(mix(vec3(0.85, 0.06, 0.01), vec3(1.0, 0.5, 0.08), strength) * strength, strength);${END}}`;
export const LOOP_AT = /* glsl */`
attribute float seed; varying vec2 vUv; varying float vSeed;
void main() { vUv = uv; vSeed = seed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** Gas thrown up that falls back. */
export const SPARK_AT = /* glsl */`
attribute vec3 away; attribute vec4 dice; uniform float uTime; uniform float uDots; varying float vGlow;
void main() {
  float t = fract(uTime * (0.05 + dice.x * 0.05) + dice.y);
  vec3 at = normalize(position + away * (t - 0.5) * 0.5) * (0.99 + (0.14 + dice.z * 0.28) * 4.0 * t * (1.0 - t));
  vGlow = smoothstep(0.0, 0.1, t) * smoothstep(1.0, 0.55, t);
  vec4 eye = modelViewMatrix * vec4(at, 1.0);
  gl_Position = projectionMatrix * eye;
  gl_PointSize = clamp(uDots * (0.5 + dice.w) / -eye.z, 1.0, 9.0);
}`;
export const SPARK = /* glsl */`
varying float vGlow; uniform vec3 uTint;
void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(uTint * smoothstep(1.0, 0.1, r) * vGlow, 1.0);${END}}`;
/** A thin stream of hot specks that blows from the Sun past Mercury. */
export const WIND_AT = /* glsl */`
attribute vec4 dice; uniform float uTime; uniform float uDots; varying float vGlow; uniform vec3 uWay; uniform vec3 uAside; uniform vec3 uUp;
void main() {
  float t = fract(uTime * (0.10 + dice.x * 0.06) + dice.y);
  float turn = dice.z * 6.2832, r = sqrt(dice.w) * 2.0;
  float along = mix(-3.4, 3.2, t);
  // It flows round the ball, not through it.
  float push = sqrt(r * r + max(0.0, 1.25 - along * along * 0.5) * exp(-r * 0.8));
  vec3 at = uWay * along + (uAside * cos(turn) + uUp * sin(turn)) * push;
  vGlow = smoothstep(0.0, 0.2, t) * smoothstep(1.0, 0.6, t);
  vec4 eye = viewMatrix * vec4(modelMatrix[3].xyz + at * length(modelMatrix[0].xyz), 1.0);
  gl_Position = projectionMatrix * eye; gl_PointSize = clamp(uDots / -eye.z, 1.0, 5.0);
}`;

/** Saturn's rings: thousands of thin bands of ice and rock, each at its own speed, with Saturn's shadow across them. */
export const RING = /* glsl */`${TOOLS}
uniform vec3 uMiddle; uniform float uSize; uniform vec2 uSpan; uniform float uFaint;
float thick(float r) {
  float c = smoothstep(1.24, 1.30, r) * (1.0 - smoothstep(1.50, 1.53, r)) * 0.30;
  float b = smoothstep(1.50, 1.56, r) * (1.0 - smoothstep(1.94, 1.95, r)) * 0.96;
  float a = smoothstep(2.02, 2.035, r) * (1.0 - smoothstep(2.25, 2.27, r)) * 0.72 * (1.0 - exp(-pow((r - 2.214) / 0.004, 2.0)));
  return c + b + a;
}
void main() {
  vec3 from = vWorld - uMiddle; float r = length(from) / uSize;
  float fine = bumps(vec3(r * 5.3, 0.3, 0.7)) + 0.7 * bumps(vec3(r * 17.0, 0.1, 0.2)) + 0.5 * bumps(vec3(r * 47.0, 0.6, 0.4));
  float much = uFaint > 0.0 ? uFaint * smoothstep(0.0, 0.5, fine + 0.35) : thick(r) * clamp(0.86 + fine * 0.42, 0.0, 1.1);
  float turn = atan(vAt.y, vAt.x) - uTime * 0.16 * pow(r, -1.5);
  float clumps = bumps(vec3(cos(turn), sin(turn), r * 2.0) * 3.0) + bumps(vec3(cos(turn), sin(turn), r * 5.0) * 7.0);
  vec3 tint = mix(vec3(0.46, 0.33, 0.20), vec3(0.93, 0.79, 0.55), clamp(0.5 + fine * 0.5 + (r - 1.6) * 0.2, 0.0, 1.0)) * (1.0 + clumps * 0.13);
  float along = dot(from, vSun) / uSize;
  float shadow = along < 0.0 ? smoothstep(0.985, 1.015, sqrt(max(r * r - along * along, 0.0))) : 1.0;
  gl_FragColor = vec4(tint * (0.05 + 1.02 * shadow), clamp(much, 0.0, 1.0));${END}}`;
/** Loose blocks, each on its own orbit: near Saturn they go round in the rings, and far off they are the asteroids. */
const ROCKS = /* glsl */`precision highp sampler3D; uniform sampler3D uNoise; uniform float uRough;
float lumps(vec3 p) { return textureLod(uNoise, p, 0.0).r * 2.0 - 1.0; }
/** How far the ground is from the middle of a rock. Every rock reads another part of the noise, so no two are alike. */
float ground(vec3 way, float seed) {
  vec3 p = way * 0.085 + fract(seed * vec3(13.7, 7.3, 29.1));
  float big = lumps(p) * 0.85, small = lumps(p * 2.7 + 0.31) * 0.34;
  float pit = lumps(p * 1.9 + 0.63);
  return max(0.45, 1.0 + (big + small - smoothstep(0.12, 0.42, pit) * 0.26) * uRough);
}
`;
export const BLOCKS_AT = /* glsl */`${ROCKS}
attribute vec4 dice; attribute float size; uniform float uTime; uniform float uPace; uniform vec3 uSunAt; uniform float uShade;
varying vec3 vWay; varying vec3 vFace; varying vec3 vSunTo; varying vec2 vOwn;
void main() {
  float turn = dice.y + uTime * uPace * pow(dice.x, -1.5), tumble = uTime * (dice.w - 0.5) * 1.6 + dice.w * 40.0;
  vec3 middle = vec3(dice.x * cos(turn), dice.z, -dice.x * sin(turn));
  // Longer one way than the other, as broken rocks are.
  vec3 shape = vec3(0.72 + 0.62 * fract(dice.w * 37.0), 0.62 + 0.5 * fract(dice.w * 71.0), 0.78 + 0.5 * fract(dice.w * 53.0));
  vec3 way = normalize(position), one = normalize(cross(way, vec3(0.31, 0.87, 0.38))), two = cross(way, one);
  vec3 here = way * ground(way, dice.w), a = normalize(way + one * 0.16), b = normalize(way + two * 0.16);
  vec3 face = normalize(cross(a * ground(a, dice.w) * shape - here * shape, b * ground(b, dice.w) * shape - here * shape));
  face *= sign(dot(face, way));
  // It tumbles about a line of its own.
  vec3 about = normalize(vec3(fract(dice.w * 17.0) - 0.5, 0.7, fract(dice.w * 29.0) - 0.5));
  float c = cos(tumble), s = sin(tumble);
  mat3 spin = mat3(c + about.x * about.x * (1.0 - c), about.y * about.x * (1.0 - c) + about.z * s, about.z * about.x * (1.0 - c) - about.y * s,
    about.x * about.y * (1.0 - c) - about.z * s, c + about.y * about.y * (1.0 - c), about.z * about.y * (1.0 - c) + about.x * s,
    about.x * about.z * (1.0 - c) + about.y * s, about.y * about.z * (1.0 - c) - about.x * s, c + about.z * about.z * (1.0 - c));
  vec4 world = modelMatrix * vec4(middle + spin * (here * shape) * size, 1.0);
  vec3 sun = normalize(uSunAt - world.xyz), from = mat3(modelMatrix) * middle / length(modelMatrix[0].xyz);
  float along = dot(from, sun), shadow = uShade > 0.0 && along < 0.0 ? smoothstep(0.97, 1.03, sqrt(max(dot(from, from) - along * along, 0.0))) : 1.0;
  vWay = way; vFace = face; vOwn = vec2(dice.w, shadow);
  // Sunlight as the rock itself sees it while it tumbles.
  vSunTo = transpose(spin) * (transpose(mat3(modelMatrix)) * sun);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
/** Stone with grain, pits and lighter dust, lit by the Sun. */
export const ROCK = /* glsl */`precision highp sampler3D; uniform sampler3D uNoise; uniform vec3 uColour; uniform float uShade;
varying vec3 vWay; varying vec3 vFace; varying vec3 vSunTo; varying vec2 vOwn;
float rough(vec3 p) { return (texture(uNoise, p * 0.55).r + 0.55 * texture(uNoise, p * 1.35 + 0.2).r + 0.3 * texture(uNoise, p * 3.1 + 0.7).r) - 0.92; }
void main() {
  vec3 way = normalize(vWay), p = way + fract(vOwn.x * vec3(91.0, 47.0, 23.0));
  float e = 0.02, h = rough(p);
  vec3 slope = vec3(rough(p + vec3(e, 0.0, 0.0)) - h, rough(p + vec3(0.0, e, 0.0)) - h, rough(p + vec3(0.0, 0.0, e)) - h) / e;
  vec3 face = normalize(normalize(vFace) - (slope - way * dot(slope, way)) * 0.085);
  float pit = smoothstep(0.58, 0.68, texture(uNoise, p * 0.38 + 0.4).r);
  float light = max(dot(face, normalize(vSunTo)), 0.0) * vOwn.y;
  // Some rocks are greyer, some browner.
  vec3 stone = mix(uColour, vec3(dot(uColour, vec3(0.33))), 0.6 * fract(vOwn.x * 61.0)) * (0.62 + 0.6 * fract(vOwn.x * 97.0));
  stone *= (0.92 + h * 0.55) * (1.0 - pit * 0.3);
  // The ice of a ring is bright and lights itself up; a rock far from everything has a dark side.
  gl_FragColor = vec4(stone * mix(0.13 + 1.5 * light, (0.35 + 1.1 * light) * (0.25 + 0.75 * vOwn.y), uShade), 1.0);${END}}`;

/** Dust devils: the tornadoes of Mars. */
export const DEVIL_AT = /* glsl */`
attribute float seed; attribute vec3 foot; uniform float uTime; varying vec2 vUv; varying float vSeed; varying float vLight; uniform vec3 uSunAt;
void main() {
  vUv = uv; vSeed = seed;
  vec3 side = normalize(cross(foot, vec3(0.31, 0.9, 0.2)));
  float bend = sin(uTime * 0.7 + seed * 20.0 + uv.y * 3.0) * 0.045 * uv.y * uv.y;
  vec3 world = (modelMatrix * vec4(position + side * bend, 1.0)).xyz;
  vLight = smoothstep(-0.15, 0.3, dot(normalize(mat3(modelMatrix) * foot), normalize(uSunAt - modelMatrix[3].xyz)));
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;
export const DEVIL = /* glsl */`
precision highp sampler3D; uniform sampler3D uNoise; uniform float uTime; varying vec2 vUv; varying float vSeed; varying float vLight;
void main() {
  float turn = vUv.x + vUv.y * 0.9 - uTime * 0.55;
  float a = turn * 6.2832;
  float dust = texture(uNoise, vec3(cos(a) * 0.16, sin(a) * 0.16, vUv.y * 0.5 - uTime * 0.05 + vSeed)).r + 0.5 * texture(uNoise, vec3(cos(a) * 0.5, sin(a) * 0.5, vUv.y * 1.7 - uTime * 0.13)).r - 0.75;
  float alpha = clamp(0.55 + dust * 2.2, 0.0, 1.0) * smoothstep(1.0, 0.72, vUv.y) * smoothstep(0.0, 0.04, vUv.y);
  gl_FragColor = vec4(vec3(1.0, 0.72, 0.46) * (0.75 + dust * 0.9) * vLight, alpha * 0.85 * smoothstep(0.05, 0.4, vLight));${END}}`;

/** Shooting stars: specks of space dust that burn up high in Earth's air. */
export const METEOR_AT = /* glsl */`
attribute vec3 corner; uniform float uTime; varying vec2 vOn; varying float vGlow; uniform vec3 uFrom; uniform vec3 uSunAt;
float chance(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void main() {
  float pace = 0.28 + chance(corner.z) * 0.2, beat = floor(uTime * pace + chance(corner.z + 3.0)), t = fract(uTime * pace + chance(corner.z + 3.0));
  float n = beat * 7.7 + corner.z * 31.0;
  vec3 middle = modelMatrix[3].xyz; float size = length(modelMatrix[0].xyz);
  vec3 sun = normalize(uSunAt - middle), look = normalize(uFrom - middle);
  // On the night side that the child can see.
  vec3 foot = normalize(look * 0.75 - sun * 0.9 + vec3(chance(n) - 0.5, chance(n + 1.0) - 0.5, chance(n + 2.0) - 0.5) * 1.5);
  vec3 way = normalize(cross(foot, vec3(chance(n + 4.0) - 0.5, chance(n + 5.0) + 0.2, chance(n + 6.0) - 0.5)));
  float go = t * 2.6, tail = max(0.0, go - corner.x * 0.5);
  vec3 at = middle + normalize(foot + way * min(tail, 1.0) * 0.5) * (1.055 - 0.035 * min(tail, 1.0)) * size;
  vec3 aside = normalize(cross(way, cameraPosition - at));
  at += aside * corner.y * size * 0.0048 * (1.0 - corner.x * 0.9);
  vOn = corner.xy; vGlow = smoothstep(0.0, 0.1, go) * smoothstep(1.35, 0.9, go) * smoothstep(0.12, -0.1, dot(foot, sun));
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`;
export const METEOR = /* glsl */`
varying vec2 vOn; varying float vGlow;
void main() { gl_FragColor = vec4(mix(vec3(1.0, 0.95, 0.85), vec3(0.35, 0.75, 1.0), vOn.x) * pow(1.0 - vOn.x, 1.6) * smoothstep(0.0, 0.05, vOn.x) * pow(1.0 - abs(vOn.y), 1.5) * 1.5 * vGlow, 1.0);${END}}`;
/** A comet: its tail always points away from the Sun. */
export const COMET_AT = /* glsl */`
varying vec2 vOn; uniform vec3 uSunAt;
void main() {
  vOn = vec2(position.x, position.y);
  vec3 head = modelMatrix[3].xyz; float size = length(modelMatrix[0].xyz);
  vec3 way = normalize(head - uSunAt), aside = normalize(cross(way, cameraPosition - head));
  float along = position.x * 1.06 - 0.06;
  gl_Position = projectionMatrix * viewMatrix * vec4(head + way * along * size + aside * position.y * size * (0.035 + 0.15 * position.x), 1.0);
}`;
export const COMET = /* glsl */`
precision highp sampler3D; uniform sampler3D uNoise; uniform float uTime; varying vec2 vOn;
void main() {
  float x = vOn.x, y = abs(vOn.y);
  float streaks = texture(uNoise, vec3(x * 0.5 - uTime * 0.06, vOn.y * 1.3, 0.3)).r + 0.5 * texture(uNoise, vec3(x * 1.3 - uTime * 0.13, vOn.y * 3.0, 0.7)).r;
  float tail = pow(1.0 - x, 1.7) * pow(1.0 - y, 1.5) * (0.35 + streaks * 0.7) * smoothstep(0.0, 0.08, x);
  float head = exp(-(pow((x - 0.0566) * 42.0, 2.0) + pow(y * 2.2, 2.0)) * 1.4);
  gl_FragColor = vec4(vec3(0.35, 0.68, 1.0) * tail + vec3(0.9, 0.97, 1.0) * head, 1.0);${END}}`;

/** Orbits as lines that look equally thin from anywhere. */
export const LINE_AT = /* glsl */`
attribute vec2 side; uniform float uWide; uniform vec2 uPage; varying float vFade; varying float vWhich; varying float vAlong;
void main() {
  vec4 a = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vec4 b = projectionMatrix * modelViewMatrix * vec4(position + normalize(vec3(-position.z, 0.0, position.x)) * 2.0, 1.0);
  vec2 way = normalize((b.xy / b.w - a.xy / a.w) * uPage + 1e-6);
  a.xy += vec2(-way.y, way.x) / uPage * side.x * uWide * a.w;
  float far = length((modelViewMatrix * vec4(position, 1.0)).xyz);
  vFade = smoothstep(25.0, 130.0, far); vWhich = side.y; vAlong = atan(-position.z, position.x);
  gl_Position = a;
}`;
export const LINE = /* glsl */`
uniform vec3 uTint; uniform float uStrong; uniform float uOnly; uniform float uLit; varying float vFade; varying float vWhich; varying float vAlong;
void main() {
  float mine = 1.0 - step(0.5, abs(vWhich - uOnly));
  float show = uOnly < 0.0 ? step(vWhich, uLit + 0.5) * uStrong : mine;
  if (show * vFade < 0.01) discard;
  gl_FragColor = vec4(uTint, show * vFade);${END}}`;
export const SKY = /* glsl */`
uniform sampler2D uMap; varying vec2 vUv;
void main() { vec3 c = texture2D(uMap, vUv).rgb; gl_FragColor = vec4(c, 1.0);${END}}`;
export const SKY_AT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; vec4 at = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = at.xyww; }`;
export const STARS_AT = /* glsl */`
attribute vec2 dice; uniform float uDots; varying vec3 vTint;
void main() {
  vec4 at = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
  gl_Position = at.xyww; gl_PointSize = uDots * (1.0 + 2.6 * pow(dice.x, 9.0));
  vTint = mix(vec3(1.0, 0.80, 0.62), vec3(0.72, 0.85, 1.0), dice.y) * (0.22 + 0.9 * pow(dice.x, 3.0));
}`;
export const STARS = /* glsl */`varying vec3 vTint; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vTint * smoothstep(1.0, 0.2, r), 1.0);${END}}`;
