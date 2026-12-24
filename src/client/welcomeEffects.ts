import type { WelcomeEffectName } from '../shared/subreddit';

export const WELCOME_BURST_MS = 2800;

type Mode = 'burst' | 'ambient' | 'preview';

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const COMMON = `
precision mediump float;
varying vec2 vUv;
uniform vec2 uRes;
uniform float uTime;
uniform float uProgress;
uniform float uMode;
uniform float uHasScene;
uniform sampler2D uScene;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = p * 2.07 + vec2(1.9, 8.4);
    a *= 0.5;
  }
  return v;
}

float edgeMask(vec2 uv) {
  vec2 e = min(uv, 1.0 - uv);
  return 1.0 - smoothstep(0.0, 0.16, min(e.x, e.y));
}

vec3 sampleScene(vec2 uv) {
  vec2 suv = clamp(uv, 0.001, 0.999);
  return texture2D(uScene, vec2(suv.x, 1.0 - suv.y)).rgb;
}

void timing(out float burst, out float fade) {
  burst = uMode < 0.5 ? smoothstep(0.0, 0.14, uProgress) : (uMode > 1.5 ? 0.72 : 0.4);
  fade = uMode < 0.5 ? 1.0 - smoothstep(0.78, 1.0, uProgress) : 1.0;
}
`;

const FIRE_FRAG = `${COMMON}
vec3 blackbody(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c = mix(vec3(0.015, 0.0, 0.0), vec3(0.42, 0.012, 0.0), smoothstep(0.0, 0.18, t));
  c = mix(c, vec3(0.86, 0.07, 0.0), smoothstep(0.14, 0.34, t));
  c = mix(c, vec3(1.0, 0.32, 0.02), smoothstep(0.3, 0.52, t));
  c = mix(c, vec3(1.0, 0.64, 0.1), smoothstep(0.48, 0.7, t));
  c = mix(c, vec3(1.0, 0.9, 0.48), smoothstep(0.66, 0.86, t));
  c = mix(c, vec3(1.0, 0.98, 0.92), smoothstep(0.84, 1.0, t));
  return c;
}

void main() {
  float burst;
  float fade;
  timing(burst, fade);
  vec2 uv = vUv;
  float idle = step(0.5, uMode) * step(uMode, 1.5);
  float reach = idle > 0.5 ? 0.26 : mix(0.42, 0.9, burst);
  float speed = mix(1.55, 0.52, idle);

  vec2 flow = vec2(uv.x * 3.4, uv.y * 2.15 - uTime * speed);
  vec2 warp = vec2(noise(flow), noise(flow + vec2(5.2, 1.3)));
  vec2 warp2 = vec2(
    noise(flow + 3.2 * warp + vec2(1.7, -uTime * 0.22)),
    noise(flow + 3.2 * warp + vec2(8.1, 2.6))
  );
  float n = fbm3(flow + 3.4 * warp2);
  float tongues = noise(vec2(flow.x * 1.7, flow.y * 0.62) + warp2 * 1.8);
  float height = uv.y / max(reach, 0.05);
  float lick = (n - 0.48) * 0.78 + (tongues - 0.5) * 0.34;
  float body = 1.0 - smoothstep(0.02, 1.08, height + lick);
  float density = body * smoothstep(0.18, 0.74, n * 0.62 + tongues * 0.38 + (1.0 - height) * 0.28);
  float side = edgeMask(uv) * (1.0 - smoothstep(0.0, 0.7, uv.y)) * smoothstep(0.38, 0.8, n) * burst;
  density = max(density, side * 0.7);
  float core = pow(max(density, 0.0), 1.55) * (1.0 - smoothstep(0.0, 0.48, height)) * smoothstep(0.42, 0.78, n);
  float temp = clamp(density * 0.38 + core * 0.78 + tongues * 0.05, 0.0, 1.0);
  vec3 fireCol = blackbody(temp);
  fireCol += vec3(1.0, 0.55, 0.12) * pow(core, 2.1) * 0.55;
  float fireA = clamp(density * 0.92 + core * 0.12, 0.0, 0.96) * fade;

  vec2 heatUv = vec2(uv.x * 8.5, uv.y * 5.2 - uTime * 2.4);
  vec2 shimmer = vec2(noise(heatUv) - 0.5, noise(heatUv + 4.7) - 0.5);
  shimmer += vec2(noise(heatUv * 2.1 + 2.2) - 0.5, noise(heatUv * 2.1 + 6.1) - 0.5) * 0.45;
  float heat = (1.0 - smoothstep(0.0, reach + 0.22, uv.y)) * burst;
  shimmer *= mix(0.028, 0.008, idle) * heat;

  vec3 col = fireCol;
  float alpha = fireA;
  if (uHasScene > 0.5 && idle < 0.5) {
    vec3 scene = sampleScene(uv + shimmer);
    col = mix(scene, fireCol, fireA);
    col += vec3(1.0, 0.28, 0.04) * heat * 0.08 * fade;
    alpha = max(fade, fireA);
  }

  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float seed = hash(vec2(fi, 3.3));
    float life = fract(seed * 1.7 + uTime * (0.22 + seed * 0.28));
    vec2 ep = vec2(0.06 + hash(vec2(fi, 7.4)) * 0.88, 0.01 + life * mix(0.38, 0.92, burst));
    ep.x += sin(uTime * 2.4 + fi * 1.7) * 0.028;
    vec2 d = (uv - ep) * vec2(uRes.x / max(uRes.y, 1.0), 1.0);
    float streak = exp(-pow(d.x * 92.0, 2.0) - pow((d.y + 0.07) * mix(11.0, 18.0, idle), 2.0));
    float ember = streak * (1.0 - life) * burst * fade * (0.45 + seed * 0.55);
    col += blackbody(0.58 + seed * 0.36) * ember * 1.7;
    alpha = max(alpha, ember);
  }

  float edge = edgeMask(uv) * (0.12 + 0.42 * burst) * fade;
  float flicker = 0.72 + 0.28 * noise(vec2(uTime * 3.1, uv.y * 4.2));
  col += vec3(1.0, 0.36, 0.06) * edge * flicker;
  alpha = max(alpha, edge * 0.42);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

const WATER_FRAG = `${COMMON}
float caustic(vec2 uv, float t) {
  vec2 p = uv * vec2(8.4, 10.2);
  float v = 0.0;
  v += sin(p.x * 1.7 + t + sin(p.y * 1.35 - t * 0.85));
  v += sin(p.y * 2.05 - t * 0.72 + sin(p.x * 1.2 + t * 0.58));
  v += sin((p.x + p.y) * 1.42 + t * 0.4);
  v += sin((p.x - p.y) * 1.85 - t * 0.5);
  float web = pow(clamp(0.52 + 0.16 * v, 0.0, 1.0), 7.0);
  float n = noise(p * 0.55 + vec2(t * 0.12, -t * 0.09));
  return web * smoothstep(0.22, 0.8, n);
}

float dropSdf(vec2 p, float rad) {
  vec2 q = p / max(rad, 0.0001);
  q.y *= 0.86;
  float body = length(q) - 0.7;
  float tip = length(vec2(q.x * 1.85, q.y - 0.62)) - 0.26;
  float d = min(body, tip);
  d = max(d, -1.02 - q.y);
  return d * rad;
}

void main() {
  float burst;
  float fade;
  timing(burst, fade);
  vec2 uv = vUv;
  vec2 aspect = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
  vec2 p = (uv - vec2(0.5, 0.52)) * aspect;
  float r = length(p);
  float idle = step(0.5, uMode) * step(uMode, 1.5);

  float wave = 0.0;
  vec2 rippleDir = vec2(0.0);
  for (int i = 0; i < 3; i++) {
    float age = max(0.0, uProgress - 0.03 - float(i) * 0.12);
    float ring = r - age * 0.7;
    float crest = exp(-ring * ring * 340.0) * exp(-age * 1.05) * burst * (1.0 - idle);
    wave += crest;
    rippleDir += normalize(p + 0.0001) * crest;
  }

  vec2 flow = vec2(
    noise(uv * 4.2 + vec2(uTime * 0.08, -uTime * 0.05)),
    noise(uv * 4.2 + vec2(-uTime * 0.06, uTime * 0.05) + 3.8)
  ) - 0.5;
  vec2 disp = flow * mix(0.028, 0.006, idle) + rippleDir * 0.04 + vec2(wave * 0.012, -wave * 0.01);

  vec3 col = vec3(0.0);
  float alpha = 0.0;
  float caus = caustic(uv + flow * 0.28, uTime * 0.62);
  float idleDisp = mix(1.0, 0.28, idle);

  if (uHasScene > 0.5 && idle < 0.5) {
    vec2 sceneDisp = disp * idleDisp;
    vec3 refracted = sampleScene(uv + sceneDisp);
    col = refracted;
    col += vec3(0.78, 0.92, 1.0) * caus * mix(0.34, 0.16, idle) * fade;
    col += vec3(0.9, 0.96, 1.0) * wave * 0.28 * fade;
    alpha = fade;
  } else if (idle > 0.5) {
    col = vec3(0.72, 0.9, 1.0) * caus * 0.16 * fade;
    alpha = caus * 0.12 * fade;
  } else {
    col = vec3(0.7, 0.88, 1.0) * caus * mix(0.28, 0.18, idle) * fade;
    alpha = caus * mix(0.22, 0.14, idle) * fade;
  }

  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float seed = hash(vec2(fi, 4.4));
    vec2 dp = vec2(
      mix(0.1, 0.9, hash(vec2(fi, 1.2))),
      fract(seed * 0.63 + uTime * (0.01 + seed * 0.012) + fi * 0.27)
    );
    dp.x += sin(uTime * 0.32 + fi * 1.4) * 0.01;
    if (idle > 0.5) dp.x = mix(dp.x, dp.x < 0.5 ? 0.08 : 0.92, 0.78);
    vec2 d = (uv - dp) * aspect;
    float rad = mix(0.018, 0.03, seed);
    float sd = dropSdf(d, rad);
    float drop = 1.0 - smoothstep(-0.001, 0.002, sd);
    float rr = length(d);
    float zn = sqrt(max(rad * rad * 0.72 - rr * rr, 0.0));
    vec3 N = normalize(vec3(d.x, d.y, zn + 0.0001));
    vec2 refrUv = uv - N.xy * (0.055 + 0.04 * N.z);
    vec3 behind = uHasScene > 0.5 ? sampleScene(uv) : col;
    vec3 refr = uHasScene > 0.5 ? sampleScene(refrUv) : behind;
    if (drop < 0.01) continue;
    float fres = pow(1.0 - clamp(N.z, 0.0, 1.0), 3.2);
    vec2 specOff = d - vec2(-rad * 0.28, rad * 0.32);
    float spec = exp(-dot(specOff, specOff) / max(rad * rad * 0.018, 0.00001));
    float spec2 = exp(-dot(d - vec2(rad * 0.16, -rad * 0.1), d - vec2(rad * 0.16, -rad * 0.1)) / max(rad * rad * 0.05, 0.00001));
    vec3 litRefr = refr + (col - behind);
    vec3 dropCol = mix(col, litRefr, idle > 0.5 ? 0.0 : 0.78);
    dropCol += vec3(0.86, 0.94, 1.0) * fres * mix(0.42, 0.32, idle);
    dropCol += vec3(1.0) * spec * 0.95;
    dropCol += vec3(0.78, 0.9, 1.0) * spec2 * 0.18;
    float dropA = drop * fade * mix(0.88, 0.42, idle);
    col = mix(col, dropCol, dropA);
    alpha = max(alpha, dropA * mix(1.0, 0.55, idle));
  }

  float edge = edgeMask(uv) * (0.03 + 0.07 * burst) * fade;
  col += vec3(0.72, 0.88, 1.0) * edge * 0.12;
  alpha = max(alpha, edge * 0.08);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

const PETALS_FRAG = `${COMMON}
float petalSdf(vec2 q) {
  vec2 p = q;
  float bend = 0.08 * p.y * p.y;
  p.x -= bend;
  p.x = abs(p.x);
  float along = clamp((p.y + 0.52) / 1.02, 0.0, 1.0);
  float width = 0.34 * sin(along * 3.14159) * (0.72 + 0.28 * along);
  width = max(width, 0.02);
  float body = p.x - width;
  float ends = max(-p.y - 0.52, p.y - 0.5);
  float d = max(body, ends);
  float notch = length(vec2(p.x * 1.6, p.y - 0.46)) - 0.11;
  d = max(d, -notch);
  return d;
}

void main() {
  float burst;
  float fade;
  timing(burst, fade);
  vec2 uv = vUv;
  vec2 aspect = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
  vec3 col = vec3(0.0);
  float alpha = 0.0;
  float idle = step(0.5, uMode) * step(uMode, 1.5);
  float count = idle > 0.5 ? 4.0 : 6.0;

  for (int i = 0; i < 6; i++) {
    if (float(i) >= count) break;
    float fi = float(i);
    float seed = hash(vec2(fi, 5.5));
    float depth = hash(vec2(fi, 9.1));
    float fall = 0.03 + seed * 0.028;
    float y = 1.18 - fract(seed + uTime * fall * (0.5 + depth * 0.6)) * 1.4;
    if (uMode < 0.5) {
      float age = clamp(uProgress * 1.35, 0.0, 1.0);
      y = mix(0.52, y, smoothstep(0.0, 0.55, age));
    }
    float drift = sin(uTime * (0.26 + seed * 0.34) + fi * 1.2) * (0.07 + depth * 0.05);
    drift += sin(uTime * 0.11 + fi * 0.8) * 0.03;
    float x = hash(vec2(fi, 2.2)) + drift;
    if (uMode < 0.5) x = mix(0.5, x, smoothstep(0.0, 0.4, uProgress));
    x = fract(x);
    vec2 p = (uv - vec2(x, y)) * aspect;
    float scale = mix(0.07, 0.16, depth) * mix(1.0, 1.08, burst);
    if (dot(p, p) > scale * scale * 2.8) continue;

    float yaw = uTime * (0.7 + seed * 1.15) + fi * 1.05;
    float pitch = uTime * (0.48 + seed * 0.7) + fi * 0.55;
    float flutter = sin(uTime * (1.6 + seed) + fi) * 0.18;
    float roll = sin(uTime * (0.36 + seed * 0.22) + fi) * 0.9 + fi * 0.28 + flutter;
    float cs = cos(roll);
    float sn = sin(roll);
    vec2 rp = vec2(cs * p.x - sn * p.y, sn * p.x + cs * p.y);
    float sx = mix(0.12, 1.0, abs(cos(yaw)));
    float sy = mix(0.38, 1.0, abs(cos(pitch)));
    rp.x /= max(sx, 0.12);
    rp.y /= max(sy, 0.2);
    vec2 q = rp / scale;
    float sd = petalSdf(q);
    float blur = mix(0.045, 0.008, depth);
    float mask = 1.0 - smoothstep(-blur, blur * 1.2, sd);
    if (mask < 0.012) continue;

    float facing = sx * sy;
    float back = step(0.0, -cos(yaw));
    float curl = 0.22 * sin(q.y * 3.2 + yaw);
    vec3 nrm = normalize(vec3(q.x * 0.7 + curl, 0.22 + q.y * 0.34, 0.82 * facing + 0.14));
    vec3 light = normalize(vec3(-0.28, 0.78, 0.56));
    float ndotl = clamp(dot(nrm, light), 0.0, 1.0);
    float shade = 0.18 + 0.82 * ndotl;
    shade *= 0.38 + 0.62 * facing;
    shade *= 0.74 + 0.26 * smoothstep(-0.4, 0.4, q.y);
    float sss = max(0.0, 1.0 - abs(q.x) * 1.6) * 0.16 * facing;
    float vein = exp(-abs(q.x) * 22.0) * smoothstep(-0.46, 0.28, q.y) * 0.28;
    vec3 front = mix(vec3(0.72, 0.28, 0.4), vec3(0.99, 0.86, 0.88), shade);
    front = mix(front, vec3(1.0, 0.95, 0.94), shade * shade * 0.38 + sss);
    front -= vec3(0.18, 0.08, 0.1) * vein * facing;
    vec3 rear = mix(vec3(0.46, 0.14, 0.26), vec3(0.82, 0.48, 0.56), shade);
    vec3 petalCol = mix(front, rear, back);
    float rim = (1.0 - smoothstep(-0.04, 0.04, sd)) * (1.0 - facing) * 0.28;
    petalCol += vec3(1.0, 0.9, 0.9) * rim;
    petalCol *= 0.82 + 0.18 * depth;
    petalCol *= 0.9 + 0.1 * noise(q * 7.0 + fi);

    float shadow = (1.0 - smoothstep(-blur * 2.6, blur * 3.0, sd + 0.08)) * 0.14 * depth * fade;
    col = mix(col, vec3(0.08, 0.03, 0.05), shadow * (1.0 - alpha));
    alpha = max(alpha, shadow * 0.5);
    float a = mask * mix(0.42, 0.97, depth) * fade * mix(0.8, 1.0, burst);
    col = mix(col, petalCol, a);
    alpha = max(alpha, a);
  }

  float edge = edgeMask(uv) * 0.05 * fade * burst;
  col += vec3(1.0, 0.84, 0.88) * edge;
  alpha = max(alpha, edge * 0.28);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

const LIGHT_FRAG = `${COMMON}
void main() {
  float burst;
  float fade;
  timing(burst, fade);
  vec2 uv = vUv;
  vec2 aspect = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
  float idle = step(0.5, uMode) * step(uMode, 1.5);
  vec2 src = vec2(0.5 + sin(uTime * 0.24) * mix(0.18, 0.08, idle), 1.06);
  if (uMode < 0.5) src.x = mix(0.14, 0.86, clamp(uProgress, 0.0, 1.0));
  vec2 delta = (uv - src) * aspect;
  float dist = length(delta);
  float angle = atan(delta.y, delta.x);

  float dens = 0.0;
  vec2 rp = uv;
  vec2 stepv = (src - uv) / 6.0;
  for (int i = 0; i < 6; i++) {
    rp += stepv;
    dens += 0.35 + 0.65 * noise(rp * 4.1 + vec2(uTime * 0.028, -uTime * 0.02));
  }
  dens /= 6.0;

  float shafts = pow(max(0.0, cos(angle * 6.0 + uTime * 0.05)), 14.0);
  shafts += pow(max(0.0, cos(angle * 11.0 - uTime * 0.04 + 0.6)), 18.0) * 0.48;
  shafts += pow(max(0.0, cos(angle * 3.5 + 0.8)), 9.0) * 0.22;
  float shaft = shafts * dens * pow(max(0.0, 1.0 - dist * 0.58), 1.25);
  float bloom = exp(-dist * 2.1) * 0.7 + exp(-dist * 7.4) * 0.55 + exp(-dist * 18.0) * 0.42;
  bloom *= 0.42 + 0.5 * burst;
  float halo = pow(max(0.0, 1.0 - dist * 1.02), 3.4) * 0.2;
  vec3 warm = vec3(1.0, 0.94, 0.76);
  vec3 col = warm * shaft * mix(0.95, 0.58, idle) + vec3(1.0, 0.97, 0.9) * (bloom + halo);
  col.r += bloom * 0.04;
  col.b += shaft * 0.03;
  float alpha = clamp(shaft * 0.72 + bloom * 0.5 + halo, 0.0, 0.88) * fade;

  vec2 grid = floor(uv * uRes / 1.35);
  float dustHash = hash(grid + floor(uTime * 1.1));
  float dust = step(0.9936, dustHash) * (0.22 + 0.78 * hash(grid + 4.2));
  dust *= 0.35 + 0.65 * noise(uv * 12.0 + uTime * 0.14);
  dust *= 0.25 + 0.75 * max(shaft, bloom * 0.4);
  col += vec3(1.0, 0.96, 0.86) * dust * 0.95 * fade;
  alpha = max(alpha, dust * 0.55 * fade);

  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    float seed = hash(vec2(fi, 6.6));
    vec2 mp = vec2(
      fract(hash(vec2(fi, 1.8)) + sin(uTime * 0.07 + fi) * 0.035),
      fract(hash(vec2(fi, 3.1)) - uTime * (0.006 + seed * 0.01))
    );
    vec2 d = (uv - mp) * aspect;
    float mote = exp(-dot(d, d) * mix(22000.0, 9000.0, seed));
    float twinkle = 0.25 + 0.75 * abs(sin(uTime * (1.2 + seed * 2.0) + fi));
    float a = mote * twinkle * 0.62 * fade * (0.3 + 0.7 * max(shaft, bloom * 0.35));
    col += vec3(1.0, 0.97, 0.88) * a;
    alpha = max(alpha, a);
  }

  float edge = edgeMask(uv) * (0.08 + 0.14 * burst) * fade;
  col += vec3(1.0, 0.91, 0.68) * edge;
  alpha = max(alpha, edge * 0.26);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

const FRAGMENTS: Record<WelcomeEffectName, string> = {
  fire: FIRE_FRAG,
  water: WATER_FRAG,
  petals: PETALS_FRAG,
  light: LIGHT_FRAG,
};

const compile = (gl: WebGLRenderingContext, type: number, source: string) => {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn('Welcome effect shader failed', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
};

const roundRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) => {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
};

const captureScene = (canvas: HTMLCanvasElement) => {
  const host = canvas.closest('.intro, .menu, .effect-preview, .effect-tile__stage');
  if (!(host instanceof HTMLElement)) return null;
  try {
    const buffer = document.createElement('canvas');
    buffer.width = Math.max(2, Math.round(canvas.clientWidth || host.clientWidth));
    buffer.height = Math.max(2, Math.round(canvas.clientHeight || host.clientHeight));
    const ctx = buffer.getContext('2d');
    if (!ctx) return null;
    const hostBox = canvas.getBoundingClientRect();
    if (hostBox.width < 2 || hostBox.height < 2) return null;

    if (host.classList.contains('menu')) {
      const menuWash = ctx.createLinearGradient(0, 0, buffer.width, buffer.height);
      menuWash.addColorStop(0, '#070014');
      menuWash.addColorStop(0.38, '#101447');
      menuWash.addColorStop(0.7, '#071d32');
      menuWash.addColorStop(1, '#16051f');
      ctx.fillStyle = menuWash;
      ctx.fillRect(0, 0, buffer.width, buffer.height);
      const shade = ctx.createLinearGradient(0, 0, 0, buffer.height);
      shade.addColorStop(0, 'rgba(0, 0, 0, 0.18)');
      shade.addColorStop(1, 'rgba(0, 0, 0, 0.72)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, buffer.width, buffer.height);
    } else {
      const fill = getComputedStyle(host).backgroundColor;
      ctx.fillStyle = fill && fill !== 'rgba(0, 0, 0, 0)' ? fill : '#12081f';
      ctx.fillRect(0, 0, buffer.width, buffer.height);
    }

    const mapBox = (box: DOMRect) => ({
      x: ((box.left - hostBox.left) / hostBox.width) * buffer.width,
      y: ((box.top - hostBox.top) / hostBox.height) * buffer.height,
      w: (box.width / hostBox.width) * buffer.width,
      h: (box.height / hostBox.height) * buffer.height,
    });

    const drawCover = (image: HTMLImageElement, box: { x: number; y: number; w: number; h: number }) => {
      const imageRatio = image.naturalWidth / Math.max(image.naturalHeight, 1);
      const boxRatio = box.w / Math.max(box.h, 1);
      let sx = 0;
      let sy = 0;
      let sw = image.naturalWidth;
      let sh = image.naturalHeight;
      if (imageRatio > boxRatio) {
        sw = image.naturalHeight * boxRatio;
        sx = (image.naturalWidth - sw) / 2;
      } else {
        sh = image.naturalWidth / Math.max(boxRatio, 0.001);
        sy = (image.naturalHeight - sh) / 2;
      }
      ctx.drawImage(image, sx, sy, sw, sh, box.x, box.y, box.w, box.h);
    };

    host.querySelectorAll('img').forEach((node) => {
      if (!(node instanceof HTMLImageElement) || !node.complete || node.naturalWidth === 0) return;
      const box = mapBox(node.getBoundingClientRect());
      try {
        if (node.classList.contains('intro__media') || node.classList.contains('menu__custom-background')) {
          drawCover(node, box);
        } else if (node.classList.contains('intro__icon')) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(box.x + box.w / 2, box.y + box.h / 2, Math.min(box.w, box.h) / 2, 0, Math.PI * 2);
          ctx.clip();
          drawCover(node, box);
          ctx.restore();
        } else {
          ctx.drawImage(node, box.x, box.y, box.w, box.h);
        }
      } catch {
        // Cross-origin media can taint the capture canvas.
      }
    });

    host.querySelectorAll('.portal-button').forEach((button) => {
      if (!(button instanceof HTMLElement)) return;
      const box = mapBox(button.getBoundingClientRect());
      ctx.save();
      roundRect(ctx, box.x, box.y, box.w, box.h, Math.min(box.w, box.h) * 0.18);
      ctx.clip();
      ctx.fillStyle = 'rgba(16, 38, 58, 0.72)';
      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.restore();
    });

    const monogram = host.querySelector('.intro__icon-monogram');
    const shell = host.querySelector('.intro__icon-shell');
    if (shell instanceof HTMLElement) {
      const box = mapBox(shell.getBoundingClientRect());
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      const radius = Math.min(box.w, box.h) / 2;
      if (monogram && !host.querySelector('.intro__icon')) {
        const gradient = ctx.createLinearGradient(box.x, box.y, box.x + box.w, box.y + box.h);
        gradient.addColorStop(0, '#8fd4ff');
        gradient.addColorStop(0.54, '#6d63ff');
        gradient.addColorStop(1, '#1b1640');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 ${Math.max(18, radius * 0.72)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(monogram.textContent ?? '', cx, cy + 1);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.46)';
      ctx.lineWidth = Math.max(2, radius * 0.03);
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    const drawLabel = (selector: string, align: CanvasTextAlign = 'center') => {
      host.querySelectorAll(selector).forEach((node) => {
        if (!(node instanceof HTMLElement)) return;
        const text = node.textContent?.replace(/\s+/g, ' ').trim();
        if (!text) return;
        const box = mapBox(node.getBoundingClientRect());
        const style = getComputedStyle(node);
        const size = Math.max(10, Number.parseFloat(style.fontSize) * (buffer.width / Math.max(hostBox.width, 1)));
        ctx.fillStyle = style.color || '#f8f6ff';
        ctx.font = `${style.fontWeight || 600} ${size}px ${style.fontFamily || 'Inter, sans-serif'}`;
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        const x = align === 'left' ? box.x : box.x + box.w / 2;
        ctx.fillText(text, x, box.y + box.h / 2, box.w);
      });
    };
    host.querySelectorAll('.intro__title-letter').forEach((node) => {
      if (!(node instanceof HTMLElement)) return;
      const text = node.textContent ?? '';
      if (!text) return;
      const box = mapBox(node.getBoundingClientRect());
      const style = getComputedStyle(node);
      const size = Math.max(10, Number.parseFloat(style.fontSize) * (buffer.width / Math.max(hostBox.width, 1)));
      ctx.fillStyle = style.color || '#f8f6ff';
      ctx.font = `${style.fontWeight || 700} ${size}px ${style.fontFamily || 'Inter, sans-serif'}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, box.x + box.w / 2, box.y + box.h / 2, Math.max(box.w, size));
    });
    drawLabel('.menu__eyebrow');
    drawLabel('.menu__title');
    drawLabel('.menu__empty');
    drawLabel('.portal-button__label', 'left');

    return buffer;
  } catch {
    return null;
  }
};

let webglSlowCache: boolean | null = null;

const webglTooSlow = () => {
  if (webglSlowCache !== null) return webglSlowCache;
  try {
    const probe = document.createElement('canvas');
    probe.width = 256;
    probe.height = 256;
    const gl = probe.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false });
    if (!gl) {
      webglSlowCache = true;
      return true;
    }
    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, `${COMMON}
void main() {
  float n = fbm(vUv * 8.0) + fbm(vUv * 17.0 + 3.1);
  gl_FragColor = vec4(n, n, n, 1.0);
}
`);
    if (!vs || !fs) {
      webglSlowCache = true;
      return true;
    }
    const program = gl.createProgram();
    if (!program) {
      webglSlowCache = true;
      return true;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      webglSlowCache = true;
      return true;
    }
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'aPos');
    gl.useProgram(program);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(gl.getUniformLocation(program, 'uRes'), 256, 256);
    gl.uniform1f(gl.getUniformLocation(program, 'uTime'), 0.4);
    gl.uniform1f(gl.getUniformLocation(program, 'uProgress'), 0.2);
    gl.uniform1f(gl.getUniformLocation(program, 'uMode'), 0);
    gl.uniform1f(gl.getUniformLocation(program, 'uHasScene'), 0);
    gl.viewport(0, 0, 256, 256);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.finish();
    const started = performance.now();
    for (let i = 0; i < 4; i += 1) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.finish();
    const elapsed = performance.now() - started;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    webglSlowCache = elapsed > 12;
    return webglSlowCache;
  } catch {
    webglSlowCache = true;
    return true;
  }
};

const startWebGLEffect = (
  canvas: HTMLCanvasElement,
  effect: WelcomeEffectName,
  mode: Mode,
  onDone?: () => void,
) => {
  const gl = canvas.getContext('webgl', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
  });
  if (!gl) return null;

  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENTS[effect]);
  if (!vs || !fs) return null;
  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Welcome effect program failed', gl.getProgramInfoLog(program));
    return null;
  }

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, 'aPos');
  const uRes = gl.getUniformLocation(program, 'uRes');
  const uTime = gl.getUniformLocation(program, 'uTime');
  const uProgress = gl.getUniformLocation(program, 'uProgress');
  const uMode = gl.getUniformLocation(program, 'uMode');
  const uHasScene = gl.getUniformLocation(program, 'uHasScene');
  const uScene = gl.getUniformLocation(program, 'uScene');
  const texture = gl.createTexture();
  const needsScene = effect === 'fire' || effect === 'water';

  let frame = 0;
  let running = true;
  let hidden = document.hidden;
  let started = performance.now();
  let pausedAt = 0;
  let hasScene = 0;
  let sceneTries = 0;
  const pixelCap = Math.min(window.devicePixelRatio || 1, 1.25);
  let renderScale = 1;
  let frameEma = 16.7;
  let lastFrame = performance.now();

  const resize = () => {
    const parent = canvas.parentElement;
    const width = Math.max(1, parent?.clientWidth ?? canvas.clientWidth);
    const height = Math.max(1, parent?.clientHeight ?? canvas.clientHeight);
    const dpr = mode === 'preview' ? 1 : pixelCap * renderScale;
    const pixelWidth = Math.max(2, Math.floor(width * dpr));
    const pixelHeight = Math.max(2, Math.floor(height * dpr));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
  };

  const uploadScene = () => {
    const shot = needsScene ? captureScene(canvas) : null;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (!shot) {
      hasScene = 0;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([12, 24, 40, 255]));
      return;
    }
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, shot);
      hasScene = 1;
    } catch {
      hasScene = 0;
    }
  };

  resize();
  uploadScene();

  const tick = (now: number) => {
    if (!running) return;
    if (hidden) {
      frame = requestAnimationFrame(tick);
      return;
    }
    const dt = now - lastFrame;
    lastFrame = now;
    if (dt > 0 && dt < 400) frameEma = frameEma * 0.78 + Math.min(dt, 48) * 0.22;
    if (mode !== 'preview') {
      const minScale = Math.min(1, 0.52 / pixelCap);
      if (frameEma > 17.8 && renderScale > minScale) renderScale = Math.max(minScale, renderScale * 0.88);
      else if (frameEma < 14.8 && renderScale < 1) renderScale = Math.min(1, renderScale * 1.05);
    }
    resize();
    if (needsScene && sceneTries < 10 && (hasScene === 0 || sceneTries < 3)) {
      sceneTries += 1;
      uploadScene();
    }
    const elapsed = now - started;
    const progress = mode === 'burst' ? Math.min(1, elapsed / WELCOME_BURST_MS) : (elapsed % 4200) / 4200;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(uScene, 0);
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, elapsed / 1000);
    gl.uniform1f(uProgress, progress);
    gl.uniform1f(uMode, mode === 'burst' ? 0 : mode === 'ambient' ? 1 : 2);
    gl.uniform1f(uHasScene, hasScene);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    if (mode === 'burst' && elapsed >= WELCOME_BURST_MS) {
      running = false;
      gl.clear(gl.COLOR_BUFFER_BIT);
      onDone?.();
      return;
    }
    frame = requestAnimationFrame(tick);
  };

  const onVisibility = () => {
    hidden = document.hidden;
    if (hidden) pausedAt = performance.now();
    else if (pausedAt) {
      started += performance.now() - pausedAt;
      pausedAt = 0;
    }
  };
  const onResize = () => {
    resize();
    uploadScene();
  };

  frame = requestAnimationFrame(tick);
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibility);

  return () => {
    running = false;
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVisibility);
    gl.deleteTexture(texture);
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
  };
};

const startCanvasFallback = (
  canvas: HTMLCanvasElement,
  effect: WelcomeEffectName,
  mode: Mode,
  onDone?: () => void,
) => {
  const context = canvas.getContext('2d', { alpha: true });
  if (!context) {
    onDone?.();
    return () => undefined;
  }

  let frame = 0;
  let running = true;
  let started = performance.now();
  let shot: HTMLCanvasElement | null = null;

  const resize = () => {
    const parent = canvas.parentElement;
    const width = Math.max(1, parent?.clientWidth ?? canvas.clientWidth);
    const height = Math.max(1, parent?.clientHeight ?? canvas.clientHeight);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }
    return { width, height };
  };

  const tick = (now: number) => {
    if (!running) return;
    const { width, height } = resize();
    const elapsed = now - started;
    const progress = mode === 'burst' ? Math.min(1, elapsed / WELCOME_BURST_MS) : (elapsed % 4200) / 4200;
    const fade = mode === 'burst' ? 1 - Math.max(0, (progress - 0.76) / 0.24) : 1;
    const burst = mode === 'burst' ? Math.min(1, progress / 0.16) : mode === 'preview' ? 0.7 : 0.42;
    context.clearRect(0, 0, width, height);
    if (!shot && (effect === 'fire' || effect === 'water')) shot = captureScene(canvas);

    if (effect === 'fire') {
      if (shot) {
        context.save();
        context.globalAlpha = 0.28 * fade;
        for (let y = Math.floor(height * 0.28); y < height; y += 3) {
          const dx = Math.sin(y * 0.05 + elapsed / 180) * 3.2 * burst;
          context.drawImage(shot, 0, y, width, 3, dx, y, width, 3);
        }
        context.restore();
      }
      const glow = context.createLinearGradient(0, height, 0, height * (mode === 'ambient' ? 0.78 : 0.22));
      glow.addColorStop(0, `rgba(255, 236, 170, ${0.72 * fade})`);
      glow.addColorStop(0.18, `rgba(255, 122, 18, ${0.55 * fade})`);
      glow.addColorStop(0.48, `rgba(168, 22, 0, ${0.28 * fade})`);
      glow.addColorStop(1, 'rgba(20, 0, 0, 0)');
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);
      for (let i = 0; i < 8; i += 1) {
        const x = ((i * 53 + elapsed * 0.03) % (width + 20)) - 10;
        const y = height - ((elapsed * (0.04 + i * 0.004) + i * 40) % (height * 0.55));
        context.fillStyle = `rgba(255, ${160 + i * 8}, 60, ${0.55 * fade})`;
        context.fillRect(x, y, 1.4, 7);
      }
    } else if (effect === 'water') {
      if (shot) {
        for (let y = 0; y < height; y += 2) {
          const dx = Math.sin(y * 0.035 + elapsed / 240) * (4 + 5 * burst) * fade;
          context.drawImage(shot, 0, y, width, 2, dx, y, width, 2);
        }
      }
      context.strokeStyle = `rgba(210, 236, 255, ${0.22 * fade})`;
      context.lineWidth = 1.2;
      for (let i = 0; i < 3; i += 1) {
        const radius = ((progress * 0.7 + i * 0.16) % 0.9) * Math.max(width, height) * 0.55;
        context.beginPath();
        context.ellipse(width * 0.5, height * 0.54, radius, radius * 0.92, 0, 0, Math.PI * 2);
        context.stroke();
      }
      for (let i = 0; i < 4; i += 1) {
        const x = width * (0.12 + i * 0.24);
        const y = ((elapsed * 0.028 + i * 110) % (height + 30)) - 10;
        if (shot) {
          context.save();
          context.beginPath();
          context.moveTo(x, y - 8);
          context.bezierCurveTo(x + 5.4, y - 1.5, x + 5, y + 5.5, x, y + 6.4);
          context.bezierCurveTo(x - 5, y + 5.5, x - 5.4, y - 1.5, x, y - 8);
          context.clip();
          context.drawImage(shot, x - 10, y - 10, 20, 20, x - 7, y - 8, 14, 16);
          context.restore();
        }
        context.strokeStyle = `rgba(230, 244, 255, ${0.55 * fade})`;
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(x, y - 8);
        context.bezierCurveTo(x + 5.4, y - 1.5, x + 5, y + 5.5, x, y + 6.4);
        context.bezierCurveTo(x - 5, y + 5.5, x - 5.4, y - 1.5, x, y - 8);
        context.stroke();
        context.fillStyle = `rgba(255,255,255,${0.92 * fade})`;
        context.fillRect(x - 2.1, y - 3.2, 1.6, 1.6);
      }
    } else if (effect === 'petals') {
      for (let i = 0; i < 10; i += 1) {
        const depth = (i % 5) / 4;
        const x = ((i * 67 + elapsed * 0.035 + Math.sin(elapsed / 700 + i) * 18) % (width + 40)) - 20;
        const y = ((i * 91 + elapsed * (0.04 + depth * 0.02)) % (height + 40)) - 20;
        const tumble = elapsed / 420 + i;
        const flutter = 0.25 + 0.75 * Math.abs(Math.cos(tumble));
        context.save();
        context.translate(x, y);
        context.rotate(Math.sin(elapsed / 800 + i) * 0.8);
        context.scale(flutter, 1);
        context.globalAlpha = (0.28 + depth * 0.6) * fade;
        const gradient = context.createLinearGradient(0, -12, 0, 12);
        gradient.addColorStop(0, '#ffd0dc');
        gradient.addColorStop(1, '#b43a62');
        context.fillStyle = gradient;
        context.beginPath();
        context.moveTo(0, -11);
        context.bezierCurveTo(8, -8, 9, 6, 0, 12);
        context.bezierCurveTo(-9, 6, -8, -8, 0, -11);
        context.fill();
        context.restore();
      }
    } else {
      const x = width * (mode === 'burst' ? progress : 0.5 + Math.sin(elapsed / 1800) * 0.12);
      const bloom = context.createRadialGradient(x, 0, 8, x, height * 0.2, height * 0.7);
      bloom.addColorStop(0, `rgba(255, 244, 214, ${0.42 * fade})`);
      bloom.addColorStop(0.35, `rgba(255, 220, 150, ${0.16 * fade})`);
      bloom.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = bloom;
      context.fillRect(0, 0, width, height);
      context.save();
      context.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 7; i += 1) {
        const ang = -Math.PI / 2 + (i - 3) * 0.18 + Math.sin(elapsed / 1400) * 0.04;
        context.strokeStyle = `rgba(255, 236, 190, ${0.12 * fade})`;
        context.lineWidth = 18 - i;
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x + Math.cos(ang) * height, Math.sin(ang) * height + height);
        context.stroke();
      }
      context.restore();
      context.fillStyle = `rgba(255, 248, 230, ${0.55 * fade})`;
      for (let i = 0; i < 28; i += 1) {
        const dx = ((i * 47 + elapsed * 0.012) % width);
        const dy = ((i * 89 + elapsed * 0.018) % height);
        context.fillRect(dx, dy, 1.1, 1.1);
      }
    }

    if (mode === 'burst' && elapsed >= WELCOME_BURST_MS) {
      running = false;
      context.clearRect(0, 0, width, height);
      onDone?.();
      return;
    }
    frame = requestAnimationFrame(tick);
  };

  frame = requestAnimationFrame(tick);
  return () => {
    running = false;
    cancelAnimationFrame(frame);
  };
};

export const startWelcomeEffect = (
  canvas: HTMLCanvasElement,
  effect: WelcomeEffectName,
  mode: Mode,
  onDone?: () => void,
) => {
  if (webglTooSlow()) return startCanvasFallback(canvas, effect, mode, onDone);

  let webglCleanup: (() => void) | null = null;
  try {
    webglCleanup = startWebGLEffect(canvas, effect, mode, onDone);
  } catch (error) {
    console.warn('Welcome effect WebGL startup failed; using Canvas 2D.', error);
  }
  if (webglCleanup) return webglCleanup;

  // Once getContext('webgl') succeeds, the same canvas cannot switch to 2D.
  // Use a sibling canvas for the fallback if shader compilation or linking
  // fails after the WebGL context has been acquired.
  const parent = canvas.parentElement;
  if (!parent) return startCanvasFallback(canvas, effect, mode, onDone);
  const fallbackCanvas = document.createElement('canvas');
  fallbackCanvas.className = canvas.className;
  fallbackCanvas.setAttribute('aria-hidden', 'true');
  Object.assign(fallbackCanvas.style, {
    position: 'absolute',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
  });
  parent.appendChild(fallbackCanvas);
  const fallbackCleanup = startCanvasFallback(fallbackCanvas, effect, mode, onDone);
  return () => {
    fallbackCleanup();
    fallbackCanvas.remove();
  };
};

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
